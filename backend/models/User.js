const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    password: {
      type: String,
      required: true,
    },

    phone: {
      type: String,
      required: false,
    },

    address: {
      type: String,
      required: false,
    },

    role: {
      type: String,
      enum: ["client", "officer", "admin"],
      default: "client",
    },

    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Department",
      default: null,
    },

    isSuspended: {
      type: Boolean,
      default: false,
    },

    preferredLanguage: {
      type: String,
      enum: ["en", "hi", "pa", "bn", "ta", "te", "mr", "gu"],
      default: "en",
    },

    notificationPreferences: {
      type: Object,
      default: () => ({}),
    },

    privacySettings: {
      type: Object,
      default: () => ({}),
    },

    resetPasswordOtp: {
      type: String,
      default: null,
    },

    resetPasswordExpires: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.models.User || mongoose.model("User", userSchema);