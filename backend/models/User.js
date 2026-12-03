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

    blockedReason: {
      type: String,
      default: "",
    },

    blockedAt: {
      type: Date,
      default: null,
    },

    blockedBy: {
      type: String,
      enum: ["", "admin", "auto"],
      default: "",
    },

    fakeComplaintsBaseline: {
      type: Number,
      default: 0,
    },

    blockedAppeals: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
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

// Ensure Next.js HMR reloads the schema when moderation fields are updated
if (
  mongoose.models.User &&
  (!mongoose.models.User.schema.path("blockedAppeals") ||
    !mongoose.models.User.schema.path("blockedReason") ||
    !mongoose.models.User.schema.path("blockedBy") ||
    !mongoose.models.User.schema.path("blockedAt") ||
    !mongoose.models.User.schema.path("fakeComplaintsBaseline"))
) {
  mongoose.deleteModel("User");
}

module.exports = mongoose.models.User || mongoose.model("User", userSchema);