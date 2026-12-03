const User = require("../models/User");
const Complaint = require("../models/Complaint");
const { getIsConnected } = require("../config/db");
const { getAutoBlockFakeUsersEnabled } = require("../lib/systemSettings");
const { invalidateUserAndDeptCaches, invalidateCachePrefix } = require("../lib/redisCache");

const FAKE_COMPLAINT_AUTO_BLOCK_THRESHOLD = 3;

const CONFIRMED_VALID_STATUSES = new Set([
  "Accepted and Assigned",
  "In Progress",
  "Resolved",
  "RESOLVED_AWAITING_FEEDBACK",
  "Closed",
]);

function isCitizenRole(role) {
  if (!role) return true;
  const r = String(role).toLowerCase().trim();
  return r === "client" || r === "citizen";
}

/**
 * Determines whether a complaint counts as a fake / invalid / abusive submission.
 * Handles edge cases:
 *  - Excludes merged duplicate child complaints (already consolidated)
 *  - Excludes harmless duplicate-merge rejections unless flagged fake/non-civic
 *  - Clears AI flags if a human officer already verified/confirmed or progressed it
 */
function isFakeComplaint(c) {
  if (!c || c.isMerged) return false;

  const isDuplicateMergeOnly =
    c.aiFlag === "Duplicate Complaint" ||
    /duplicate of an existing/i.test(c.rejectionReason || "");

  if (c.status === "Rejected") {
    return !isDuplicateMergeOnly;
  }

  // If a human officer already confirmed, assigned, progressed, or resolved it,
  // do not penalize initial AI warnings as fake.
  if (CONFIRMED_VALID_STATUSES.has(c.status) || c.aiFlag === "Verified & Confirmed by Officer") {
    return false;
  }

  const aiVal = c.aiValidation || {};
  const imgCls = c.imageClassification || aiVal.imageClassification || null;

  if (aiVal.isValidCivic === false) return true;

  if (
    imgCls &&
    imgCls.detected &&
    (imgCls.matchesComplaint === false || imgCls.category === "Unrelated / Non-Civic")
  ) {
    return true;
  }

  const relevanceText = `${aiVal.imageRelevance || ""} ${c.evidenceAnalysis?.imageIntegrity || ""}`;
  if (/synthetic|unrelated|inappropriate|mismatch/i.test(relevanceText)) {
    return true;
  }

  if (typeof c.authenticityScore === "number" && c.authenticityScore < 45 && Boolean(c.image)) {
    return true;
  }

  return false;
}

/**
 * Computes per-citizen activity metrics and activity category.
 */
function computeCitizenMetrics(user, complaintsForUser = []) {
  const validList = Array.isArray(complaintsForUser)
    ? complaintsForUser.filter((c) => c && !c.isMerged)
    : [];

  let fakeComplaints = 0;
  let resolvedComplaints = 0;
  let rejectedComplaints = 0;
  let activeComplaints = 0;
  let lastComplaintAt = null;

  for (const c of validList) {
    const fake = isFakeComplaint(c);
    if (fake) fakeComplaints++;
    if (c.status === "Rejected") rejectedComplaints++;

    const isResolved =
      ["Resolved", "Closed", "RESOLVED_AWAITING_FEEDBACK"].includes(c.status) ||
      (c.isClosed === true && c.status !== "Rejected");
    if (isResolved) resolvedComplaints++;

    if (!c.isClosed && !isResolved && c.status !== "Rejected") {
      activeComplaints++;
    }

    if (c.createdAt) {
      const ts = new Date(c.createdAt).getTime();
      if (!Number.isNaN(ts) && (!lastComplaintAt || ts > new Date(lastComplaintAt).getTime())) {
        lastComplaintAt = c.createdAt;
      }
    }
  }

  const totalComplaints = validList.length;
  const legitimateComplaints = Math.max(0, totalComplaints - fakeComplaints);
  const exceedsFakeThreshold = fakeComplaints >= FAKE_COMPLAINT_AUTO_BLOCK_THRESHOLD;
  const isBlocked = Boolean(user?.isSuspended);

  let activityCategory = "inactive";
  let activityLabel = "Inactive / New";

  if (isBlocked) {
    activityCategory = "blocked";
    activityLabel = "Blocked";
  } else if (fakeComplaints >= FAKE_COMPLAINT_AUTO_BLOCK_THRESHOLD) {
    activityCategory = "high_risk";
    activityLabel = "High Risk (Fake >=3)";
  } else if (fakeComplaints >= 1) {
    activityCategory = "watchlist";
    activityLabel = "Watchlist (Flagged)";
  } else if (totalComplaints >= 3) {
    activityCategory = "highly_active";
    activityLabel = "Highly Active";
  } else if (totalComplaints >= 1) {
    activityCategory = "active";
    activityLabel = "Active Citizen";
  }

  return {
    totalComplaints,
    activeComplaints,
    resolvedComplaints,
    rejectedComplaints,
    fakeComplaints,
    legitimateComplaints,
    lastComplaintAt,
    exceedsFakeThreshold,
    activityCategory,
    activityLabel,
  };
}

/**
 * Builds the citizens-only Users section payload (excludes officers and admins).
 */
function buildCitizenDirectoryPayload(users = [], complaints = [], autoBlockFakeUsersEnabled = false) {
  const nonMergedComplaints = Array.isArray(complaints)
    ? complaints.filter((c) => c && !c.isMerged)
    : [];

  // Index complaints by citizen ID and fallback email for fast lookup
  const complaintsByCitizenId = new Map();
  for (const c of nonMergedComplaints) {
    const cid = String(c.citizen?._id || c.citizen || "");
    if (!cid) continue;
    if (!complaintsByCitizenId.has(cid)) complaintsByCitizenId.set(cid, []);
    complaintsByCitizenId.get(cid).push(c);
  }

  const citizensOnly = (Array.isArray(users) ? users : []).filter((u) => u && isCitizenRole(u.role));

  const categoryCounts = {
    all: 0,
    high_risk: 0,
    watchlist: 0,
    highly_active: 0,
    active: 0,
    inactive: 0,
    blocked: 0,
  };

  let thresholdExceededCount = 0;
  let totalFakeComplaintsAcrossCitizens = 0;
  let pendingAppealsCount = 0;
  let usersWithAppealsCount = 0;

  const enriched = citizensOnly.map((u) => {
    const uid = String(u._id || "");
    const userComplaints = complaintsByCitizenId.get(uid) || [];
    const activity = computeCitizenMetrics(u, userComplaints);
    const blockedAppeals = Array.isArray(u.blockedAppeals) ? u.blockedAppeals : [];
    const userPendingAppeals = blockedAppeals.filter((a) => a.status === "Pending").length;

    categoryCounts.all++;
    if (Object.prototype.hasOwnProperty.call(categoryCounts, activity.activityCategory)) {
      categoryCounts[activity.activityCategory]++;
    }
    if (activity.exceedsFakeThreshold) thresholdExceededCount++;
    totalFakeComplaintsAcrossCitizens += activity.fakeComplaints;
    pendingAppealsCount += userPendingAppeals;
    if (blockedAppeals.length > 0) usersWithAppealsCount++;

    return {
      _id: u._id,
      name: u.name || "Citizen",
      email: u.email,
      phone: u.phone || "",
      address: u.address || "",
      role: "citizen",
      createdAt: u.createdAt || null,
      isSuspended: Boolean(u.isSuspended),
      blockedReason: u.blockedReason || "",
      blockedAt: u.blockedAt || null,
      blockedBy: u.blockedBy || "",
      fakeComplaintsBaseline: Number(u.fakeComplaintsBaseline || 0),
      blockedAppeals,
      pendingAppealsCount: userPendingAppeals,
      ...activity,
    };
  });

  // Sort pending appeals, threshold offenders & active users cleanly
  enriched.sort((a, b) => {
    if ((b.pendingAppealsCount || 0) !== (a.pendingAppealsCount || 0)) {
      return (b.pendingAppealsCount || 0) - (a.pendingAppealsCount || 0);
    }
    if (a.exceedsFakeThreshold !== b.exceedsFakeThreshold) {
      return a.exceedsFakeThreshold ? -1 : 1;
    }
    if (b.fakeComplaints !== a.fakeComplaints) {
      return b.fakeComplaints - a.fakeComplaints;
    }
    if (a.isSuspended !== b.isSuspended) {
      return a.isSuspended ? -1 : 1;
    }
    if (b.totalComplaints !== a.totalComplaints) {
      return b.totalComplaints - a.totalComplaints;
    }
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });

  return {
    users: enriched,
    summary: {
      totalCitizens: enriched.length,
      categoryCounts,
      thresholdExceededCount,
      totalFakeComplaintsAcrossCitizens,
      pendingAppealsCount,
      usersWithAppealsCount,
    },
    autoBlockFakeUsersEnabled: Boolean(autoBlockFakeUsersEnabled),
    fakeComplaintThreshold: FAKE_COMPLAINT_AUTO_BLOCK_THRESHOLD,
  };
}

async function applyAutoBlockToCitizen({ userDoc, memUser, fakeComplaints }) {
  const { persistUsers } = require("../controllers/authController");
  const { createNotification } = require("../controllers/notificationController");

  const reason = `Auto-blocked: ${fakeComplaints} fake/invalid complaints reached limit of ${FAKE_COMPLAINT_AUTO_BLOCK_THRESHOLD}`;
  const now = new Date();
  let userId = userDoc?._id || memUser?._id;
  let userName = userDoc?.name || memUser?.name || "Citizen";

  if (userDoc) {
    await User.findByIdAndUpdate(
      userDoc._id,
      {
        $set: {
          isSuspended: true,
          blockedReason: reason,
          blockedBy: "auto",
          blockedAt: now,
        },
      },
      { new: true, strict: false }
    );
  }

  if (memUser) {
    memUser.isSuspended = true;
    memUser.blockedReason = reason;
    memUser.blockedBy = "auto";
    memUser.blockedAt = now.toISOString();
    persistUsers();
  }

  await Promise.all([
    invalidateUserAndDeptCaches(),
    invalidateCachePrefix("admin:users:citizens"),
  ]);

  try {
    if (userId) {
      await createNotification({
        userId,
        message: `Your account has been automatically blocked after ${fakeComplaints} fake or invalid complaints (limit: ${FAKE_COMPLAINT_AUTO_BLOCK_THRESHOLD}).`,
        type: "System",
      });
    }
    if (getIsConnected()) {
      const admins = await User.find({ role: "admin" }).select("_id").lean();
      for (const adm of admins) {
        await createNotification({
          userId: adm._id,
          message: `Auto-Block triggered for citizen "${userName}" (${fakeComplaints} fake/invalid complaints).`,
          type: "System",
        });
      }
    } else {
      const { inMemoryUsers } = require("../controllers/authController");
      for (const adm of inMemoryUsers.filter((u) => u.role === "admin")) {
        await createNotification({
          userId: adm._id,
          message: `Auto-Block triggered for citizen "${userName}" (${fakeComplaints} fake/invalid complaints).`,
          type: "System",
        });
      }
    }
  } catch {
    // non-fatal notification failure
  }

  return { blocked: true, userId, fakeComplaints, reason };
}

/**
 * Evaluates a single citizen against the Auto-Block (>=3 fake complaints) policy.
 */
async function autoBlockCitizenIfEligible(citizenId) {
  if (!citizenId) return { blocked: false };
  const enabled = await getAutoBlockFakeUsersEnabled();
  if (!enabled) return { blocked: false };

  const cid = String(citizenId?._id || citizenId);
  const { inMemoryUsers } = require("../controllers/authController");
  const { inMemoryComplaints } = require("../lib/inMemoryStore");

  if (getIsConnected()) {
    const userDoc = await User.findById(cid);
    if (!userDoc || !isCitizenRole(userDoc.role) || userDoc.isSuspended) {
      return { blocked: false };
    }
    const complaints = await Complaint.find({ citizen: userDoc._id, isMerged: { $ne: true } }).lean();
    const { fakeComplaints } = computeCitizenMetrics(userDoc, complaints);
    const baseline = Number(userDoc.fakeComplaintsBaseline || 0);
    if (fakeComplaints >= FAKE_COMPLAINT_AUTO_BLOCK_THRESHOLD && fakeComplaints > baseline) {
      const memUser = inMemoryUsers.find(
        (u) => String(u._id) === cid || (userDoc.email && u.email?.toLowerCase() === userDoc.email.toLowerCase())
      );
      return applyAutoBlockToCitizen({ userDoc, memUser, fakeComplaints });
    }
    return { blocked: false, fakeComplaints };
  }

  const memUser = inMemoryUsers.find((u) => String(u._id) === cid);
  if (!memUser || !isCitizenRole(memUser.role) || memUser.isSuspended) {
    return { blocked: false };
  }
  const userComplaints = inMemoryComplaints.filter(
    (c) => !c.isMerged && String(c.citizen?._id || c.citizen || "") === cid
  );
  const { fakeComplaints } = computeCitizenMetrics(memUser, userComplaints);
  const baseline = Number(memUser.fakeComplaintsBaseline || 0);
  if (fakeComplaints >= FAKE_COMPLAINT_AUTO_BLOCK_THRESHOLD && fakeComplaints > baseline) {
    return applyAutoBlockToCitizen({ memUser, fakeComplaints });
  }
  return { blocked: false, fakeComplaints };
}

/**
 * Sweeps all non-blocked citizens when Auto-Block is enabled by Admin.
 */
async function sweepAutoBlockCitizens() {
  const { inMemoryUsers } = require("../controllers/authController");
  const { inMemoryComplaints } = require("../lib/inMemoryStore");
  const blockedUsers = [];

  if (getIsConnected()) {
    const [allUsers, allComplaints] = await Promise.all([
      User.find({ role: { $in: ["client", "citizen"] } }),
      Complaint.find({ isMerged: { $ne: true } }).lean(),
    ]);

    const byCitizen = new Map();
    for (const c of allComplaints) {
      const cid = String(c.citizen?._id || c.citizen || "");
      if (!cid) continue;
      if (!byCitizen.has(cid)) byCitizen.set(cid, []);
      byCitizen.get(cid).push(c);
    }

    for (const userDoc of allUsers) {
      if (userDoc.isSuspended) continue;
      const cid = String(userDoc._id);
      const { fakeComplaints } = computeCitizenMetrics(userDoc, byCitizen.get(cid) || []);
      const baseline = Number(userDoc.fakeComplaintsBaseline || 0);
      if (fakeComplaints >= FAKE_COMPLAINT_AUTO_BLOCK_THRESHOLD && fakeComplaints > baseline) {
        const memUser = inMemoryUsers.find(
          (u) => String(u._id) === cid || (userDoc.email && u.email?.toLowerCase() === userDoc.email.toLowerCase())
        );
        const res = await applyAutoBlockToCitizen({ userDoc, memUser, fakeComplaints });
        if (res.blocked) blockedUsers.push(res);
      }
    }
    return blockedUsers;
  }

  for (const memUser of inMemoryUsers) {
    if (!isCitizenRole(memUser.role) || memUser.isSuspended) continue;
    const cid = String(memUser._id);
    const userComplaints = inMemoryComplaints.filter(
      (c) => !c.isMerged && String(c.citizen?._id || c.citizen || "") === cid
    );
    const { fakeComplaints } = computeCitizenMetrics(memUser, userComplaints);
    const baseline = Number(memUser.fakeComplaintsBaseline || 0);
    if (fakeComplaints >= FAKE_COMPLAINT_AUTO_BLOCK_THRESHOLD && fakeComplaints > baseline) {
      const res = await applyAutoBlockToCitizen({ memUser, fakeComplaints });
      if (res.blocked) blockedUsers.push(res);
    }
  }
  return blockedUsers;
}

module.exports = {
  FAKE_COMPLAINT_AUTO_BLOCK_THRESHOLD,
  isCitizenRole,
  isFakeComplaint,
  computeCitizenMetrics,
  buildCitizenDirectoryPayload,
  autoBlockCitizenIfEligible,
  sweepAutoBlockCitizens,
};
