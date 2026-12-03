const jwt = require("jsonwebtoken");

const DEFAULT_DEV_SECRET = "smart_grievance_production_jwt_secret_key_2026_super_secure_random_seed_9876543210";

function getJwtSecret() {
  const isProduction = process.env.NODE_ENV === "production";
  const secret = process.env.JWT_SECRET || (!isProduction ? DEFAULT_DEV_SECRET : "");
  if (!secret || (isProduction && secret.length < 32)) {
    throw new Error("JWT_SECRET must be set to a random value of at least 32 characters.");
  }
  return secret;
}

const generateToken = (id) => {
  return jwt.sign({ id }, getJwtSecret(), {
    expiresIn: "7d",
  });
};

const generateAppealToken = (id) => {
  return jwt.sign({ id: String(id), purpose: "blocked_appeal" }, getJwtSecret(), {
    expiresIn: "4h",
  });
};

const verifyAppealToken = (token) => {
  if (!token || typeof token !== "string") return null;
  try {
    const decoded = jwt.verify(token.trim(), getJwtSecret());
    if (!decoded || decoded.purpose !== "blocked_appeal" || !decoded.id) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
};

generateToken.generateAppealToken = generateAppealToken;
generateToken.verifyAppealToken = verifyAppealToken;

module.exports = generateToken;
