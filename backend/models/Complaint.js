const mongoose = require("mongoose");

const complaintSchema = new mongoose.Schema(
  {
    complaintNumber: {
      type: String,
      default: function () {
        return `GRV${Math.floor(10000 + Math.random() * 90000)}`;
      },
    },

    title: {
      type: String,
      required: true,
    },

    description: {
      type: String,
      required: true,
    },

    category: {
      type: String,
      required: true,
    },

    citizen: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    coCitizens: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    isMerged: {
      type: Boolean,
      default: false,
      index: true,
    },

    mergedInto: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Complaint",
      default: null,
    },

    mergedReports: [
      {
        originalComplaintNumber: { type: String, default: "" },
        citizen: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
        citizenName: { type: String, default: "" },
        citizenEmail: { type: String, default: "" },
        title: { type: String, default: "" },
        description: { type: String, default: "" },
        submittedAt: { type: Date, default: Date.now },
      },
    ],

    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Department",
      required: true,
    },

    assignedOfficer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    status: {
      type: String,
      enum: [
        "Draft",
        "Submitted — Awaiting Validation",
        "Needs More Information",
        "Under Manual Review",
        "Accepted and Assigned",
        "In Progress",
        "Resolved",
        "RESOLVED_AWAITING_FEEDBACK",
        "Closed",
        "Reopened",
        "Rejected",
        // Backward-compatibility legacy statuses:
        "Pending",
        "Assigned",
      ],
      default: "Submitted — Awaiting Validation",
    },

    isClosed: {
      type: Boolean,
      default: false,
      index: true,
    },

    closedAt: {
      type: Date,
      default: null,
    },

    priority: {
      type: String,
      enum: ["Low", "Medium", "High", "Critical"],
      default: "Medium",
    },

    originalLanguage: {
      type: String,
      default: "en",
    },

    citizenPreferredLanguage: {
      type: String,
      default: "en",
    },

    translatedTitle: {
      type: String,
      default: "",
    },

    translatedDescription: {
      type: String,
      default: "",
    },

    translations: {
      type: Map,
      of: {
        title: String,
        description: String,
      },
      default: () => new Map(),
    },

    translationStatus: {
      type: String,
      enum: ["original", "translated", "failed", "pending"],
      default: "original",
    },

    remarksTranslations: {
      type: Map,
      of: String,
      default: () => new Map(),
    },

    image: {
      type: String,
      default: "",
    },

    resolutionImage: {
      type: String,
      default: "",
    },

    location: {
      type: String,
      required: true,
    },

    coordinates: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
    },

    remarks: {
      type: String,
      default: "",
    },

    rejectionReason: {
      type: String,
      default: "",
    },

    aiFlag: {
      type: String,
      default: "Clean",
    },

    authenticityScore: {
      type: Number,
      default: null,
    },

    evidenceAnalysis: {
      type: Object,
      default: () => ({
        imageIntegrity: "Pending Verification",
        confidence: "Pending",
        duplicateRisk: "Pending",
      }),
    },

    aiValidation: {
      type: Object,
      default: null,
    },

    imageClassification: {
      type: Object,
      default: null,
    },

    citizenSatisfaction: {
      type: Object,
      default: () => ({
        confirmed: false,
        satisfied: null,
        feedbackRating: 0,
        feedbackComment: "",
        confirmedAt: null,
      }),
    },

    moreInfoRequested: {
      type: Object,
      default: () => ({
        requested: false,
        requestedAt: null,
        reason: "",
        citizenResponse: "",
        respondedAt: null,
      }),
    },

    resolutionDetails: {
      type: Object,
      default: () => ({
        remarks: "",
        resolutionImage: "",
        resolvedAt: null,
        resolvedBy: null,
      }),
    },

    feedback: {
      rating: { type: Number, default: 0 },
      comment: { type: String, default: "" },
      submittedAt: { type: Date, default: null },
    },

    reopenedAt: {
      type: Date,
      default: null,
    },

    reopenReason: {
      type: String,
      default: "",
    },

    analysisReasons: {
      type: [String],
      default: [],
    },

    timeline: [
      {
        title: { type: String, required: true },
        timestamp: { type: Date, default: Date.now },
        description: { type: String, default: "" },
        completed: { type: Boolean, default: false },
      },
    ],
  },
  {
    timestamps: true,
    strict: false,
    strictPopulate: false,
  }
);

complaintSchema.index({ citizen: 1, createdAt: -1 });
complaintSchema.index({ department: 1, isClosed: 1, status: 1, createdAt: -1 });
complaintSchema.index({ assignedOfficer: 1, isClosed: 1, status: 1, createdAt: -1 });

if (process.env.NODE_ENV !== "production" && mongoose.models.Complaint) {
  delete mongoose.models.Complaint;
}
module.exports = mongoose.models.Complaint || mongoose.model("Complaint", complaintSchema);
