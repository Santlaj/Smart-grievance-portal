const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { getCorsHeaders } = require("../lib/cors");
const { validateCivicComplaint, DEPARTMENT_TAXONOMY } = require("../utils/aiComplaintValidator");
const generateToken = require("../utils/generateToken");
const {
  encodeRespCommand,
  parseRespValue,
  getOrSetCache,
  invalidateCachePrefix,
} = require("../lib/redisCache");

test("CORS origin headers resolver", () => {
  const origin = "http://localhost:8080";
  const headers = getCorsHeaders(origin);
  assert.equal(headers["Access-Control-Allow-Origin"], origin);
  assert.ok(headers["Access-Control-Allow-Methods"].includes("POST"));
  assert.ok(headers["Access-Control-Allow-Methods"].includes("OPTIONS"));
  assert.ok(headers["Access-Control-Allow-Headers"].includes("Content-Type"));
  assert.ok(headers["Access-Control-Allow-Headers"].includes("Authorization"));
  assert.ok(headers["Access-Control-Allow-Headers"].includes("X-App-Language"));
  assert.equal(headers["Access-Control-Allow-Credentials"], "true");
});

test("Department taxonomy has essential civic departments", () => {
  assert.ok(DEPARTMENT_TAXONOMY["Roads Department"]);
  assert.ok(DEPARTMENT_TAXONOMY["Water Supply"]);
  assert.ok(DEPARTMENT_TAXONOMY["Sanitation"]);
  assert.ok(DEPARTMENT_TAXONOMY["Electricity"]);
  assert.ok(DEPARTMENT_TAXONOMY["Public Safety"]);
});

test("AI Complaint Validator classifies pothole to Roads Department", async () => {
  const result = await validateCivicComplaint({
    title: "Deep dangerous pothole on main avenue",
    description: "The road has broken tar and asphalt with a crater causing major traffic bottlenecks.",
    category: "Roads & Infrastructure",
    location: "Main Street, Ward 4",
  });

  assert.equal(result.isValidCivic, true);
  assert.equal(result.recommendedDepartment, "Roads Department");
  assert.ok(result.classificationConfidence >= 75);
});

test("AI Complaint Validator flags non-civic political slogans", async () => {
  const result = await validateCivicComplaint({
    title: "Election rally campaign vote for party",
    description: "Political party rally slogans shouting in the street vote for election.",
    category: "Other Civic Issue",
    location: "City Square",
  });

  assert.equal(result.isValidCivic, false);
  assert.equal(result.status, "Under Manual Review");
  assert.ok(result.warnings.some((w) => w.toLowerCase().includes("political") || w.toLowerCase().includes("non-civic")));
});

test("JWT token generator produces verifiable token", () => {
  const userId = "660000000000000000000001";
  const token = generateToken(userId);
  assert.ok(typeof token === "string" && token.length > 20);

  const secret = process.env.JWT_SECRET || "smart_grievance_production_jwt_secret_key_2026_super_secure_random_seed_9876543210";
  const decoded = jwt.verify(token, secret);
  assert.equal(decoded.id, userId);
});

test("Redis cache RESP codec and fallback TTL invalidation", async () => {
  const encoded = encodeRespCommand(["SET", "sg:test", "hello", "EX", "30"]);
  assert.equal(
    encoded.toString("utf8"),
    "*5\r\n$3\r\nSET\r\n$7\r\nsg:test\r\n$5\r\nhello\r\n$2\r\nEX\r\n$2\r\n30\r\n"
  );

  const scanReply = Buffer.from("*2\r\n$1\r\n0\r\n*2\r\n$6\r\nsg:one\r\n$6\r\nsg:two\r\n", "utf8");
  const parsed = parseRespValue(scanReply);
  assert.deepEqual(parsed.value, ["0", ["sg:one", "sg:two"]]);

  let calls = 0;
  const first = await getOrSetCache("unit:sample", 60, async () => {
    calls += 1;
    return { count: calls };
  });
  const second = await getOrSetCache("unit:sample", 60, async () => {
    calls += 1;
    return { count: calls };
  });
  assert.equal(first.cacheHit, false);
  assert.equal(second.cacheHit, true);
  assert.equal(second.data.count, 1);

  await invalidateCachePrefix("unit:");
  const third = await getOrSetCache("unit:sample", 60, async () => {
    calls += 1;
    return { count: calls };
  });
  assert.equal(third.cacheHit, false);
  assert.equal(third.data.count, 2);
});

