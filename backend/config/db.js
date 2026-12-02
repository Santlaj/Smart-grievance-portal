const mongoose = require("mongoose");

let isMongoConnected = false;
let connectionPromise = null;
let lastDevFailureAt = 0;
const DEV_RETRY_COOLDOWN_MS = 30000;

const connectDB = async () => {
  if (mongoose.connection.readyState === 1) {
    isMongoConnected = true;
    return;
  }
  if (
    process.env.NODE_ENV !== "production" &&
    lastDevFailureAt &&
    Date.now() - lastDevFailureAt < DEV_RETRY_COOLDOWN_MS
  ) {
    return;
  }
  try {
    if (mongoose.connection.readyState === 2) {
      await (connectionPromise || mongoose.connection.asPromise());
      isMongoConnected = mongoose.connection.readyState === 1;
      connectionPromise = null;
      return;
    }

    let mongoUri = (process.env.MONGO_URI || "").trim();
    if (mongoUri.startsWith("MONGO_URI=")) {
      mongoUri = mongoUri.replace(/^MONGO_URI=/, "").trim();
    }
    mongoUri = mongoUri.replace(/^["']/, "").replace(/["']$/, "").trim();

    if (!mongoUri) {
      throw new Error("MONGO_URI must be configured.");
    }

    const defaultTimeout = process.env.NODE_ENV === "production" ? 10000 : 4000;
    connectionPromise = connectionPromise || mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: Number(process.env.MONGO_SERVER_SELECTION_TIMEOUT_MS) || defaultTimeout,
    });
    const conn = await connectionPromise;

    isMongoConnected = true;
    lastDevFailureAt = 0;
    connectionPromise = null;
    console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    isMongoConnected = false;
    connectionPromise = null;
    if (process.env.NODE_ENV === "production") {
      console.error("MongoDB connection failed:", error.message);
      throw new Error(`MongoDB connection failed: ${error.message}`, { cause: error });
    }

    lastDevFailureAt = Date.now();
    console.warn(`⚠️ MongoDB is unavailable (${error.message}); development fallback is active.`);
  }
};

const getIsConnected = () => isMongoConnected && mongoose.connection.readyState === 1;

module.exports = connectDB;
module.exports.getIsConnected = getIsConnected;
