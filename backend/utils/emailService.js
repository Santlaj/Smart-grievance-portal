const net = require("node:net");
const tls = require("node:tls");
const { randomUUID } = require("node:crypto");

const SMTP_TIMEOUT_MS = 15000;

function getEmailConfig() {
  const resendApiKey = (process.env.RESEND_API_KEY || "").trim();
  const smtpHost = (process.env.SMTP_HOST || "smtp.gmail.com").trim();
  const smtpPort = Number(process.env.SMTP_PORT) || 465;
  const smtpUser = (process.env.SMTP_USER || "").trim();
  let smtpPass = (process.env.SMTP_PASS || "").trim();

  // Gmail App Passwords are often copied in 4-char space-separated groups
  if (smtpHost.includes("gmail") && /^[a-z]{4}(\s[a-z]{4}){3}$/i.test(smtpPass)) {
    smtpPass = smtpPass.replace(/\s+/g, "");
  }

  const fromEmail = (process.env.EMAIL_FROM || smtpUser || "").trim();

  if (resendApiKey && fromEmail) {
    return { provider: "resend", resendApiKey, fromEmail };
  }
  if (smtpUser && smtpPass) {
    const secure = process.env.SMTP_SECURE
      ? process.env.SMTP_SECURE.toLowerCase() === "true"
      : smtpPort === 465;
    return {
      provider: "smtp",
      smtpHost,
      smtpPort,
      secure,
      smtpUser,
      smtpPass,
      fromEmail: fromEmail || smtpUser,
    };
  }
  return null;
}

function createSmtpReader(socket) {
  let buffer = "";
  let pending = null;

  const tryResolve = () => {
    if (!pending) return;

    let searchFrom = 0;
    const collected = [];
    while (true) {
      const nlIdx = buffer.indexOf("\n", searchFrom);
      if (nlIdx === -1) return;

      const rawLine = buffer.slice(searchFrom, nlIdx).replace(/\r$/, "");
      searchFrom = nlIdx + 1;
      if (!rawLine) continue;

      collected.push(rawLine);
      // Final line of SMTP reply has space after 3-digit status code (e.g. "250 OK")
      if (/^\d{3}\s/.test(rawLine)) {
        buffer = buffer.slice(searchFrom);
        const { resolve, timer } = pending;
        pending = null;
        clearTimeout(timer);
        resolve({
          code: Number(rawLine.slice(0, 3)),
          text: collected.join("\n"),
        });
        return;
      }
    }
  };

  socket.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    tryResolve();
  });

  const readResponse = () =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending = null;
        reject(new Error("SMTP server response timed out."));
      }, SMTP_TIMEOUT_MS);

      pending = { resolve, reject, timer };
      tryResolve();
    });

  const failPending = (err) => {
    if (pending) {
      clearTimeout(pending.timer);
      const { reject } = pending;
      pending = null;
      reject(err);
    }
  };

  return { readResponse, failPending };
}

async function sendCommand(socket, reader, command, expectedCodes) {
  if (command !== null) {
    socket.write(`${command}\r\n`);
  }
  const res = await reader.readResponse();
  if (!expectedCodes.includes(res.code)) {
    throw new Error(`SMTP error (${res.code}): ${res.text}`);
  }
  return res;
}

function openSmtpSocket(host, port, secure) {
  return new Promise((resolve, reject) => {
    const conn = secure
      ? tls.connect({ host, port, servername: host })
      : net.createConnection({ host, port });

    const timer = setTimeout(() => {
      conn.destroy();
      reject(new Error("SMTP connection timed out."));
    }, SMTP_TIMEOUT_MS);

    const onError = (err) => {
      clearTimeout(timer);
      conn.destroy();
      reject(err);
    };

    conn.once("error", onError);
    conn.once(secure ? "secureConnect" : "connect", () => {
      clearTimeout(timer);
      conn.removeListener("error", onError);
      resolve(conn);
    });
  });
}

function upgradeToTls(socket, host) {
  return new Promise((resolve, reject) => {
    const tlsSocket = tls.connect({ socket, servername: host });
    const timer = setTimeout(() => {
      tlsSocket.destroy();
      reject(new Error("SMTP STARTTLS handshake timed out."));
    }, SMTP_TIMEOUT_MS);

    tlsSocket.once("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    tlsSocket.once("secureConnect", () => {
      clearTimeout(timer);
      resolve(tlsSocket);
    });
  });
}

function buildMimeMessage({ from, to, subject, html, text }) {
  const safeSubject = String(subject).replace(/[\r\n]+/g, " ").trim();
  const safeTo = String(to).replace(/[\r\n<>]+/g, "").trim();
  const safeFrom = String(from).replace(/[\r\n]+/g, " ").trim();
  const domain = (safeFrom.split("@")[1] || "smartgrievance.local").replace(/[^a-zA-Z0-9.-]/g, "");
  const messageId = `<${randomUUID()}@${domain}>`;
  const boundary = `----=_Part_${randomUUID().replace(/-/g, "")}`;

  const body = [
    `From: Smart Grievance Portal <${safeFrom}>`,
    `To: <${safeTo}>`,
    `Subject: ${safeSubject}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${messageId}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    text,
    "",
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    html,
    "",
    `--${boundary}--`,
  ].join("\r\n");

  // Dot-stuff lines beginning with "." per RFC 5321
  return body.replace(/^\./gm, "..");
}

async function sendViaSmtp(cfg, { to, subject, html, text }) {
  let socket = await openSmtpSocket(cfg.smtpHost, cfg.smtpPort, cfg.secure);
  let reader = createSmtpReader(socket);

  const onSocketError = (err) => reader.failPending(err);
  socket.on("error", onSocketError);

  try {
    await sendCommand(socket, reader, null, [220]);
    await sendCommand(socket, reader, "EHLO smart-grievance-portal", [250]);

    if (!cfg.secure) {
      await sendCommand(socket, reader, "STARTTLS", [220]);
      socket.removeListener("error", onSocketError);
      socket = await upgradeToTls(socket, cfg.smtpHost);
      reader = createSmtpReader(socket);
      socket.on("error", (err) => reader.failPending(err));
      await sendCommand(socket, reader, "EHLO smart-grievance-portal", [250]);
    }

    await sendCommand(socket, reader, "AUTH LOGIN", [334]);
    await sendCommand(socket, reader, Buffer.from(cfg.smtpUser, "utf8").toString("base64"), [334]);
    await sendCommand(socket, reader, Buffer.from(cfg.smtpPass, "utf8").toString("base64"), [235]);

    await sendCommand(socket, reader, `MAIL FROM:<${cfg.fromEmail}>`, [250]);
    await sendCommand(socket, reader, `RCPT TO:<${to}>`, [250, 251]);
    await sendCommand(socket, reader, "DATA", [354]);

    const mime = buildMimeMessage({ from: cfg.fromEmail, to, subject, html, text });
    await sendCommand(socket, reader, `${mime}\r\n.`, [250]);

    try {
      await sendCommand(socket, reader, "QUIT", [221]);
    } catch {
      // ignore QUIT close timing
    }
  } finally {
    socket.destroy();
  }
}

async function sendViaResend(cfg, { to, subject, html, text }) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: `Smart Grievance Portal <${cfg.fromEmail}>`,
      to: [to],
      subject,
      html,
      text,
    }),
    signal: AbortSignal.timeout(SMTP_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Resend API error (${res.status}): ${errText}`);
  }
}

async function sendPasswordResetEmail({ to, otp, name }) {
  const cfg = getEmailConfig();
  if (!cfg) {
    return { sent: false, reason: "NOT_CONFIGURED" };
  }

  const safeName = String(name || "Citizen").replace(/[<>&"]/g, "");
  const subject = "Smart Grievance Portal — Password Reset Verification Code";
  const text = [
    `Hello ${safeName},`,
    "",
    `Your 6-digit password reset verification code is: ${otp}`,
    "",
    "This code expires in 15 minutes. If you did not request a password reset, please ignore this email.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; color: #0f172a;">
      <h2 style="margin: 0 0 12px; color: #0e1b38;">Password Reset Verification</h2>
      <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.5;">Hello ${safeName},</p>
      <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.5;">Use the 6-digit verification code below to reset your Smart Grievance Portal password:</p>
      <div style="background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 10px; padding: 16px; text-align: center; margin: 20px 0;">
        <span style="font-family: monospace; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #1d4ed8;">${otp}</span>
      </div>
      <p style="margin: 0; font-size: 12px; color: #475569;">This code is valid for 15 minutes. If you did not request this, you can safely ignore this email.</p>
    </div>
  `;

  if (cfg.provider === "resend") {
    await sendViaResend(cfg, { to, subject, html, text });
  } else {
    await sendViaSmtp(cfg, { to, subject, html, text });
  }

  return { sent: true, provider: cfg.provider };
}

module.exports = {
  getEmailConfig,
  sendPasswordResetEmail,
};
