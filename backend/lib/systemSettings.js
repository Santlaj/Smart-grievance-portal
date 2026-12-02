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
        return { autoMergeEnabled: Boolean(parsed.autoMergeEnabled) };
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
    const dir = path.dirname(SETTINGS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(next, null, 2), "utf8");
  } catch {
    // ignore read-only filesystem errors
  }
}

async function getAutoMergeEnabled() {
  if (getIsConnected()) {
    try {
      const doc = await SystemSetting.findOne({ key: "autoMergeEnabled" }).lean();
      if (doc && typeof doc.value === "boolean") {
        inMemorySettings.autoMergeEnabled = doc.value;
        return doc.value;
      }
    } catch {
      // fall back to disk/memory
    }
  }

  const disk = readDiskSettings();
  if (disk) {
    inMemorySettings.autoMergeEnabled = Boolean(disk.autoMergeEnabled);
  }
  return Boolean(inMemorySettings.autoMergeEnabled);
}

async function setAutoMergeEnabled(enabled) {
  const value = Boolean(enabled);
  inMemorySettings.autoMergeEnabled = value;

  if (getIsConnected()) {
    await SystemSetting.findOneAndUpdate(
      { key: "autoMergeEnabled" },
      { key: "autoMergeEnabled", value },
      { upsert: true, new: true }
    );
  }

  writeDiskSettings({ autoMergeEnabled: value });
  return value;
}

module.exports = {
  getAutoMergeEnabled,
  setAutoMergeEnabled,
};
