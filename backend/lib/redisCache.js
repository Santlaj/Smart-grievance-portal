const net = require("node:net");
const tls = require("node:tls");

const KEY_PREFIX = "sg:";
const COMMAND_TIMEOUT_MS = 3000;
const MAX_FALLBACK_ENTRIES = 500;

const fallbackStore = new Map();

let redisSocket = null;
let connectPromise = null;
let readBuffer = Buffer.alloc(0);
let pendingQueue = [];
let lastRedisError = null;
let redisReady = false;

function getRedisConfig() {
  const redisUrl = (process.env.REDIS_URL || "").trim();
  const upstashUrl = (process.env.UPSTASH_REDIS_REST_URL || "").trim();
  const upstashToken = (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();

  if (upstashUrl && upstashToken) {
    return { mode: "upstash", upstashUrl: upstashUrl.replace(/\/$/, ""), upstashToken };
  }
  if (redisUrl) {
    return { mode: "redis", redisUrl };
  }
  return { mode: "memory" };
}

function encodeRespCommand(args) {
  const parts = [Buffer.from(`*${args.length}\r\n`, "utf8")];
  for (const arg of args) {
    const buf = Buffer.from(String(arg), "utf8");
    parts.push(Buffer.from(`$${buf.length}\r\n`, "utf8"));
    parts.push(buf);
    parts.push(Buffer.from("\r\n", "utf8"));
  }
  return Buffer.concat(parts);
}

function parseRespValue(buffer, offset = 0) {
  if (offset >= buffer.length) return null;

  const prefix = String.fromCharCode(buffer[offset]);
  const lineEnd = buffer.indexOf("\r\n", offset);
  if (lineEnd === -1) return null;

  const header = buffer.toString("utf8", offset + 1, lineEnd);
  let nextOffset = lineEnd + 2;

  if (prefix === "+") {
    return { value: header, nextOffset };
  }
  if (prefix === "-") {
    return { error: new Error(header), nextOffset };
  }
  if (prefix === ":") {
    return { value: Number(header), nextOffset };
  }
  if (prefix === "$") {
    const len = Number(header);
    if (len === -1) return { value: null, nextOffset };
    if (buffer.length < nextOffset + len + 2) return null;
    const str = buffer.toString("utf8", nextOffset, nextOffset + len);
    return { value: str, nextOffset: nextOffset + len + 2 };
  }
  if (prefix === "*") {
    const count = Number(header);
    if (count === -1) return { value: null, nextOffset };
    const items = [];
    for (let i = 0; i < count; i++) {
      const parsed = parseRespValue(buffer, nextOffset);
      if (!parsed) return null;
      if (parsed.error) return { error: parsed.error, nextOffset: parsed.nextOffset };
      items.push(parsed.value);
      nextOffset = parsed.nextOffset;
    }
    return { value: items, nextOffset };
  }

  return { error: new Error(`Unexpected RESP prefix: ${prefix}`), nextOffset };
}

function resetSocket(err) {
  redisReady = false;
  if (err) lastRedisError = err.message;
  const queued = pendingQueue;
  pendingQueue = [];
  for (const item of queued) {
    clearTimeout(item.timer);
    item.reject(err || new Error("Redis connection closed"));
  }
  if (redisSocket) {
    redisSocket.removeAllListeners();
    redisSocket.destroy();
    redisSocket = null;
  }
  readBuffer = Buffer.alloc(0);
  connectPromise = null;
}

function handleSocketData(chunk) {
  readBuffer = Buffer.concat([readBuffer, chunk]);
  while (pendingQueue.length > 0) {
    const parsed = parseRespValue(readBuffer, 0);
    if (!parsed) break;
    readBuffer = readBuffer.subarray(parsed.nextOffset);
    const current = pendingQueue.shift();
    clearTimeout(current.timer);
    if (parsed.error) current.reject(parsed.error);
    else current.resolve(parsed.value);
  }
}

function sendRawCommand(socket, args) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const idx = pendingQueue.findIndex((p) => p.resolve === resolve);
      if (idx !== -1) pendingQueue.splice(idx, 1);
      reject(new Error("Redis command timeout"));
    }, COMMAND_TIMEOUT_MS);

    pendingQueue.push({ resolve, reject, timer });
    socket.write(encodeRespCommand(args));
  });
}

async function getConnectedSocket(redisUrl) {
  if (redisSocket && redisReady && !redisSocket.destroyed) {
    return redisSocket;
  }
  if (connectPromise) return connectPromise;

  connectPromise = (async () => {
    const parsedUrl = new URL(redisUrl);
    const isTls = parsedUrl.protocol === "rediss:";
    const host = parsedUrl.hostname || "127.0.0.1";
    const port = Number(parsedUrl.port) || 6379;
    const username = parsedUrl.username ? decodeURIComponent(parsedUrl.username) : "";
    const password = parsedUrl.password ? decodeURIComponent(parsedUrl.password) : "";
    const dbIndex =
      parsedUrl.pathname && parsedUrl.pathname.length > 1
        ? Number(parsedUrl.pathname.slice(1))
        : 0;

    const socket = await new Promise((resolve, reject) => {
      const conn = isTls
        ? tls.connect({ host, port, servername: host })
        : net.createConnection({ host, port });

      const onError = (err) => {
        conn.destroy();
        reject(err);
      };

      conn.setTimeout(COMMAND_TIMEOUT_MS, () => {
        onError(new Error("Redis connection timeout"));
      });

      conn.once("error", onError);
      conn.once(isTls ? "secureConnect" : "connect", () => {
        conn.removeListener("error", onError);
        conn.setTimeout(0);
        resolve(conn);
      });
    });

    socket.on("data", handleSocketData);
    socket.on("error", (err) => resetSocket(err));
    socket.on("close", () => resetSocket());
    redisSocket = socket;

    if (password) {
      const authArgs = username && username !== "default"
        ? ["AUTH", username, password]
        : ["AUTH", password];
      await sendRawCommand(socket, authArgs);
    }
    if (Number.isInteger(dbIndex) && dbIndex > 0) {
      await sendRawCommand(socket, ["SELECT", String(dbIndex)]);
    }

    redisReady = true;
    lastRedisError = null;
    connectPromise = null;
    return socket;
  })().catch((err) => {
    resetSocket(err);
    throw err;
  });

  return connectPromise;
}

async function runRedisCommand(args) {
  const cfg = getRedisConfig();
  if (cfg.mode === "upstash") {
    const res = await fetch(cfg.upstashUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.upstashToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(COMMAND_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Upstash HTTP ${res.status}`);
    const payload = await res.json();
    if (payload.error) throw new Error(payload.error);
    return payload.result;
  }

  if (cfg.mode === "redis") {
    const socket = await getConnectedSocket(cfg.redisUrl);
    return sendRawCommand(socket, args);
  }

  return null;
}

function getFallback(fullKey) {
  const entry = fallbackStore.get(fullKey);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    fallbackStore.delete(fullKey);
    return null;
  }
  return entry.value;
}

function setFallback(fullKey, value, ttlSeconds) {
  if (fallbackStore.size >= MAX_FALLBACK_ENTRIES) {
    const firstKey = fallbackStore.keys().next().value;
    if (firstKey) fallbackStore.delete(firstKey);
  }
  fallbackStore.set(fullKey, {
    value,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
}

async function getCache(key) {
  const fullKey = `${KEY_PREFIX}${key}`;
  const cfg = getRedisConfig();

  if (cfg.mode !== "memory") {
    try {
      const raw = await runRedisCommand(["GET", fullKey]);
      if (raw === null || raw === undefined) return null;
      return JSON.parse(raw);
    } catch (err) {
      lastRedisError = err.message;
    }
  }

  return getFallback(fullKey);
}

async function setCache(key, value, ttlSeconds = 45) {
  if (value === undefined) return;
  const fullKey = `${KEY_PREFIX}${key}`;
  const serialized = JSON.stringify(value);
  setFallback(fullKey, JSON.parse(serialized), ttlSeconds);

  const cfg = getRedisConfig();
  if (cfg.mode !== "memory") {
    try {
      await runRedisCommand(["SET", fullKey, serialized, "EX", String(ttlSeconds)]);
    } catch (err) {
      lastRedisError = err.message;
    }
  }
}

async function deleteCacheKey(key) {
  const fullKey = `${KEY_PREFIX}${key}`;
  fallbackStore.delete(fullKey);

  const cfg = getRedisConfig();
  if (cfg.mode !== "memory") {
    try {
      await runRedisCommand(["DEL", fullKey]);
    } catch (err) {
      lastRedisError = err.message;
    }
  }
}

async function invalidateCachePrefix(prefix) {
  const fullPrefix = `${KEY_PREFIX}${prefix}`;
  for (const key of fallbackStore.keys()) {
    if (key.startsWith(fullPrefix)) {
      fallbackStore.delete(key);
    }
  }

  const cfg = getRedisConfig();
  if (cfg.mode !== "memory") {
    try {
      let cursor = "0";
      do {
        const res = await runRedisCommand(["SCAN", cursor, "MATCH", `${fullPrefix}*`, "COUNT", "100"]);
        cursor = Array.isArray(res) ? String(res[0]) : "0";
        const keys = Array.isArray(res) && Array.isArray(res[1]) ? res[1] : [];
        if (keys.length > 0) {
          await runRedisCommand(["DEL", ...keys]);
        }
      } while (cursor !== "0");
    } catch (err) {
      lastRedisError = err.message;
    }
  }
}

async function getOrSetCache(key, ttlSeconds, fetcher) {
  const cached = await getCache(key);
  if (cached !== null) {
    return { data: cached, cacheHit: true };
  }

  const fresh = await fetcher();
  if (fresh !== undefined && fresh !== null) {
    await setCache(key, fresh, ttlSeconds);
  }
  return { data: fresh, cacheHit: false };
}

async function invalidateComplaintCaches(complaintId) {
  const tasks = [
    invalidateCachePrefix("complaints:my:"),
    invalidateCachePrefix("officer:"),
    invalidateCachePrefix("admin:stats"),
    invalidateCachePrefix("admin:complaints:"),
    invalidateCachePrefix("admin:users:citizens"),
    invalidateCachePrefix("dashboard:"),
  ];
  if (complaintId) {
    tasks.push(deleteCacheKey(`complaint:${complaintId}`));
  }
  await Promise.all(tasks);
}

async function invalidateUserAndDeptCaches() {
  await Promise.all([
    invalidateCachePrefix("departments:"),
    invalidateCachePrefix("admin:users"),
    invalidateCachePrefix("admin:stats"),
    invalidateCachePrefix("officer:"),
    invalidateCachePrefix("dashboard:"),
  ]);
}

async function invalidateAnnouncementCaches() {
  await Promise.all([
    invalidateCachePrefix("announcements:"),
    invalidateCachePrefix("notifications:"),
  ]);
}

async function getCacheHealth() {
  const cfg = getRedisConfig();
  if (cfg.mode === "memory") {
    return { provider: "memory-fallback", connected: true };
  }
  try {
    const pong = await runRedisCommand(["PING"]);
    return { provider: cfg.mode, connected: pong === "PONG" };
  } catch (err) {
    return { provider: cfg.mode, connected: false, error: err.message || lastRedisError };
  }
}

module.exports = {
  encodeRespCommand,
  parseRespValue,
  getCache,
  setCache,
  deleteCacheKey,
  invalidateCachePrefix,
  getOrSetCache,
  invalidateComplaintCaches,
  invalidateUserAndDeptCaches,
  invalidateAnnouncementCaches,
  getCacheHealth,
};
