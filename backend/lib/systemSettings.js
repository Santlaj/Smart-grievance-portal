const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { getIsConnected } = require("../config/db");

const SETTINGS_FILE = path.join(__dirname, "..", "data", "systemSettings.json");

const systemSettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    value: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

const SystemSetting =
  mongoose.models.SystemSetting || mongoose.model("SystemSetting", systemSettingSchema);

let inMemorySettings = {
  autoMergeEnabled: false,
  autoBlockFakeUsersEnabled: false,
};

function isTestProcess() {
  return process.env.NODE_ENV === "test" || Boolean(process.env.NODE_TEST_CONTEXT);
}

function readDiskSettings() {
  if (isTestProcess()) return null;
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
      if (parsed && typeof parsed === "object") {
        return {
          autoMergeEnabled: Boolean(parsed.autoMergeEnabled),
          autoBlockFakeUsersEnabled: Boolean(parsed.autoBlockFakeUsersEnabled),
        };
      }
    }
  } catch {
    // ignore corrupt/missing file
  }
  return null;
}

function writeDiskSettings(next) {
  if (isTestProcess()) return;
  try {
    const current = readDiskSettings() || { ...inMemorySettings };
    const merged = {
      autoMergeEnabled:
        typeof next.autoMergeEnabled === "boolean"
          ? next.autoMergeEnabled
          : Boolean(current.autoMergeEnabled),
      autoBlockFakeUsersEnabled:
        typeof next.autoBlockFakeUsersEnabled === "boolean"
          ? next.autoBlockFakeUsersEnabled
          : Boolean(current.autoBlockFakeUsersEnabled),
    };
    const dir = path.dirname(SETTINGS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(merged, null, 2), "utf8");
  } catch {
    // ignore read-only filesystem errors
  }
}

async function getBooleanSetting(key) {
  if (getIsConnected()) {
    try {
      const doc = await SystemSetting.findOne({ key }).lean();
      if (doc && typeof doc.value === "boolean") {
        inMemorySettings[key] = doc.value;
        return doc.value;
      }
    } catch {
      // fall back to disk/memory
    }
  }

  const disk = readDiskSettings();
  if (disk && typeof disk[key] === "boolean") {
    inMemorySettings[key] = Boolean(disk[key]);
  }
  return Boolean(inMemorySettings[key]);
}

async function setBooleanSetting(key, enabled) {
  const value = Boolean(enabled);
  inMemorySettings[key] = value;

  if (getIsConnected()) {
    await SystemSetting.findOneAndUpdate(
      { key },
      { key, value },
      { upsert: true, new: true }
    );
  }

  writeDiskSettings({ [key]: value });
  return value;
}

async function getAutoMergeEnabled() {
  return getBooleanSetting("autoMergeEnabled");
}

async function setAutoMergeEnabled(enabled) {
  return setBooleanSetting("autoMergeEnabled", enabled);
}

async function getAutoBlockFakeUsersEnabled() {
  return getBooleanSetting("autoBlockFakeUsersEnabled");
}

async function setAutoBlockFakeUsersEnabled(enabled) {
  return setBooleanSetting("autoBlockFakeUsersEnabled", enabled);
}

async function getSystemSettings() {
  const [autoMergeEnabled, autoBlockFakeUsersEnabled] = await Promise.all([
    getAutoMergeEnabled(),
    getAutoBlockFakeUsersEnabled(),
  ]);
  return { autoMergeEnabled, autoBlockFakeUsersEnabled };
}

module.exports = {
  getAutoMergeEnabled,
  setAutoMergeEnabled,
  getAutoBlockFakeUsersEnabled,
  setAutoBlockFakeUsersEnabled,
  getSystemSettings,
};
