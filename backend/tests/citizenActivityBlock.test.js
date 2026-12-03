const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const { getAllUsers, toggleCitizenBlockStatus, replyToBlockedAppeal, updateAdminSettings } = require("../controllers/adminController");
const { loginUser, getBlockedStatus, submitBlockedAppeal, inMemoryUsers } = require("../controllers/authController");
const { submitComplaint } = require("../controllers/complaintController");
const { inMemoryComplaints } = require("../lib/inMemoryStore");
const { setAutoBlockFakeUsersEnabled } = require("../lib/systemSettings");

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test("Citizen Users section excludes officers & admins, categorizes activity, handles manual block/unblock & >=3 fake auto-block", async (t) => {
  await setAutoBlockFakeUsersEnabled(false);

  const testCitizenThresholdId = "669999000000000000000001";
  const testCitizenWatchlistId = "669999000000000000000002";
  const testCitizenValidId = "669999000000000000000003";
  const officerId = "660000000000000000000002";

  const realPasswordHash = bcrypt.hashSync("password123", 4);

  const spamCitizen = {
    _id: testCitizenThresholdId,
    name: "Spam Reporter",
    email: `spam_${Date.now()}@example.com`,
    passwordHash: realPasswordHash,
    role: "client",
    isSuspended: false,
    blockedReason: "",
    blockedBy: "",
    blockedAt: null,
    fakeComplaintsBaseline: 0,
    blockedAppeals: [],
    createdAt: new Date().toISOString(),
  };

  const watchlistCitizen = {
    _id: testCitizenWatchlistId,
    name: "Two Fake Citizen",
    email: `watch_${Date.now()}@example.com`,
    passwordHash: realPasswordHash,
    role: "client",
    isSuspended: false,
    blockedReason: "",
    blockedBy: "",
    blockedAt: null,
    fakeComplaintsBaseline: 0,
    blockedAppeals: [],
    createdAt: new Date().toISOString(),
  };

  const validCitizen = {
    _id: testCitizenValidId,
    name: "Genuine Citizen",
    email: `genuine_${Date.now()}@example.com`,
    passwordHash: realPasswordHash,
    role: "citizen",
    isSuspended: false,
    blockedReason: "",
    blockedBy: "",
    blockedAt: null,
    fakeComplaintsBaseline: 0,
    blockedAppeals: [],
    createdAt: new Date().toISOString(),
  };

  inMemoryUsers.push(spamCitizen, watchlistCitizen, validCitizen);

  const addedComplaints = [];
  // Exactly 3 fake/rejected complaints -> meets >=3 threshold
  for (let i = 0; i < 3; i++) {
    addedComplaints.push({
      _id: `comp_fake3_test_${i}_${Date.now()}`,
      complaintNumber: `GRVF${i}`,
      title: `Fake submission ${i}`,
      description: "Unrelated test photo",
      category: "Roads & Infrastructure",
      citizen: { _id: testCitizenThresholdId, name: spamCitizen.name, email: spamCitizen.email },
      status: "Rejected",
      isClosed: true,
      rejectionReason: "Submitted unrelated cartoon photo",
      aiFlag: "Rejected: Unrelated photo",
      createdAt: new Date().toISOString(),
    });
  }
  // Exactly 2 fake/rejected complaints -> below 3 threshold (should NOT auto-block)
  for (let i = 0; i < 2; i++) {
    addedComplaints.push({
      _id: `comp_fake2_test_${i}_${Date.now()}`,
      complaintNumber: `GRVW${i}`,
      title: `Watchlist submission ${i}`,
      description: "Unrelated test photo",
      category: "Roads & Infrastructure",
      citizen: { _id: testCitizenWatchlistId, name: watchlistCitizen.name, email: watchlistCitizen.email },
      status: "Rejected",
      isClosed: true,
      rejectionReason: "Invalid image",
      aiFlag: "Rejected: Invalid image",
      createdAt: new Date().toISOString(),
    });
  }
  // 3 valid resolved complaints for validCitizen
  for (let i = 0; i < 3; i++) {
    addedComplaints.push({
      _id: `comp_valid_test_${i}_${Date.now()}`,
      complaintNumber: `GRVV${i}`,
      title: `Valid road repair ${i}`,
      description: "Large pothole near main market",
      category: "Roads & Infrastructure",
      citizen: { _id: testCitizenValidId, name: validCitizen.name, email: validCitizen.email },
      status: "Resolved",
      isClosed: true,
      createdAt: new Date().toISOString(),
    });
  }
  // Harmless merged child should not inflate counts
  addedComplaints.push({
    _id: `comp_merged_child_${Date.now()}`,
    complaintNumber: "GRVM1",
    title: "Merged copy",
    citizen: { _id: testCitizenValidId, name: validCitizen.name, email: validCitizen.email },
    status: "Rejected",
    isMerged: true,
    createdAt: new Date().toISOString(),
  });

  inMemoryComplaints.push(...addedComplaints);

  t.after(async () => {
    await setAutoBlockFakeUsersEnabled(false);
    for (const cid of [testCitizenThresholdId, testCitizenWatchlistId, testCitizenValidId]) {
      const idx = inMemoryUsers.findIndex((u) => String(u._id) === cid);
      if (idx !== -1) inMemoryUsers.splice(idx, 1);
    }
    const removeIds = new Set(addedComplaints.map((c) => c._id));
    for (let i = inMemoryComplaints.length - 1; i >= 0; i--) {
      if (removeIds.has(inMemoryComplaints[i]._id)) {
        inMemoryComplaints.splice(i, 1);
      }
    }
  });

  // 1. Admin users?role=citizen excludes officers & admins and categorizes citizens properly
  const dirRes = makeRes();
  await getAllUsers({ query: { role: "citizen" } }, dirRes);
  assert.equal(dirRes.statusCode, 200);
  assert.equal(dirRes.body.fakeComplaintThreshold, 3);

  const directory = dirRes.body.users;
  assert.equal(
    directory.some((u) => u.role === "officer" || u.role === "admin"),
    false,
    "Officers and admins must be excluded from Citizens Users section"
  );

  const spamEntry = directory.find((u) => String(u._id) === testCitizenThresholdId);
  const watchEntry = directory.find((u) => String(u._id) === testCitizenWatchlistId);
  const validEntry = directory.find((u) => String(u._id) === testCitizenValidId);

  assert.equal(spamEntry.fakeComplaints, 3);
  assert.equal(spamEntry.exceedsFakeThreshold, true);
  assert.equal(spamEntry.activityCategory, "high_risk");

  assert.equal(watchEntry.fakeComplaints, 2);
  assert.equal(watchEntry.exceedsFakeThreshold, false);
  assert.equal(watchEntry.activityCategory, "watchlist");

  assert.equal(validEntry.totalComplaints, 3);
  assert.equal(validEntry.fakeComplaints, 0);
  assert.equal(validEntry.activityCategory, "highly_active");

  // 2. Officer cannot be blocked through citizen block endpoint
  const officerBlockRes = makeRes();
  await toggleCitizenBlockStatus(
    { params: { id: officerId }, body: { block: true, reason: "test" } },
    officerBlockRes
  );
  assert.equal(officerBlockRes.statusCode, 400);

  // 3. Toggling Auto-Block ON retroactively blocks spamCitizen (3 fake >=3), while keeping 2-fake and valid citizens unblocked
  const toggleOnRes = makeRes();
  await updateAdminSettings({ body: { autoBlockFakeUsersEnabled: true } }, toggleOnRes);
  assert.equal(toggleOnRes.statusCode, 200);
  assert.equal(toggleOnRes.body.autoBlockFakeUsersEnabled, true);
  assert.equal(toggleOnRes.body.fakeComplaintThreshold, 3);
  assert.equal(spamCitizen.isSuspended, true);
  assert.equal(spamCitizen.blockedBy, "auto");
  assert.equal(watchlistCitizen.isSuspended, false);
  assert.equal(validCitizen.isSuspended, false);

  // 4. Blocked citizen cannot submit new complaints (403)
  const submitBlockedRes = makeRes();
  await submitComplaint(
    {
      user: spamCitizen,
      body: { title: "Pothole", description: "Main road pothole", category: "Roads & Infrastructure" },
    },
    submitBlockedRes
  );
  assert.equal(submitBlockedRes.statusCode, 403);

  // 5. Blocked citizen receives citizen-specific block message + appealToken ONLY with valid password
  const wrongPwRes = makeRes();
  await loginUser(
    { body: { email: spamCitizen.email, password: "wrongpassword" } },
    wrongPwRes
  );
  assert.equal(wrongPwRes.statusCode, 401);
  assert.equal(wrongPwRes.body.appealToken, undefined);

  const loginBlockedRes = makeRes();
  await loginUser(
    { body: { email: spamCitizen.email, password: "password123" } },
    loginBlockedRes
  );
  assert.equal(loginBlockedRes.statusCode, 403);
  assert.equal(loginBlockedRes.body.code, "ACCOUNT_BLOCKED");
  assert.ok(loginBlockedRes.body.appealToken);
  assert.match(loginBlockedRes.body.message, /citizen account has been blocked/i);

  const appealToken = loginBlockedRes.body.appealToken;

  // 5b. Unverified visitor gets isBlocked: false; verified blocked citizen sees blocked status & can submit appeal
  const anonStatusRes = makeRes();
  await getBlockedStatus({ headers: {} }, anonStatusRes);
  assert.equal(anonStatusRes.body.isBlocked, false);

  const validStatusRes = makeRes();
  await getBlockedStatus({ headers: { "x-appeal-token": appealToken } }, validStatusRes);
  assert.equal(validStatusRes.body.isBlocked, true);

  const shortAppealRes = makeRes();
  await submitBlockedAppeal(
    { headers: { "x-appeal-token": appealToken }, body: { subject: "Unblock", message: "a" } },
    shortAppealRes
  );
  assert.equal(shortAppealRes.statusCode, 400);

  const goodAppealRes = makeRes();
  await submitBlockedAppeal(
    {
      headers: { "x-appeal-token": appealToken },
      body: {
        subject: "False Positive Evidence Flag",
        message: "My camera had wrong metadata, all 3 complaints are real potholes on Ward 4 road.",
        contactPhone: "+91 9811100000",
      },
    },
    goodAppealRes
  );
  assert.equal(goodAppealRes.statusCode, 201);
  assert.equal(goodAppealRes.body.blockedAppeals.length, 1);

  // Admin sees citizen appeal inside Users directory and can reply & send standalone WhatsApp-style follow-ups
  const dirAfterAppealRes = makeRes();
  await getAllUsers({ query: { role: "citizen" } }, dirAfterAppealRes);
  const spamWithAppeal = dirAfterAppealRes.body.users.find((u) => String(u._id) === testCitizenThresholdId);
  assert.equal(spamWithAppeal.blockedAppeals.length, 1);
  assert.equal(spamWithAppeal.pendingAppealsCount, 1);

  const replyRes = makeRes();
  await replyToBlockedAppeal(
    {
      params: { id: testCitizenThresholdId },
      body: { appealId: goodAppealRes.body.appeal._id, adminReply: "Reviewing photo logs now", status: "Reviewed" },
    },
    replyRes
  );
  assert.equal(replyRes.statusCode, 200);
  assert.equal(replyRes.body.blockedAppeals[0].adminReply, "Reviewing photo logs now");
  assert.equal(replyRes.body.blockedAppeals[0].status, "Reviewed");

  const followupRes = makeRes();
  await replyToBlockedAppeal(
    {
      params: { id: testCitizenThresholdId },
      body: { adminReply: "Please confirm ward number too.", status: "Reviewed", asNewMessage: true },
    },
    followupRes
  );
  assert.equal(followupRes.statusCode, 200);
  assert.equal(followupRes.body.blockedAppeals.length, 2);
  assert.equal(followupRes.body.blockedAppeals[0].sender, "admin");
  assert.equal(followupRes.body.blockedAppeals[0].message, "Please confirm ward number too.");

  // 6. Admin manual Unblock restores citizen, resolves appeals, hides Home blocked box & prevents immediate re-block
  const unblockRes = makeRes();
  await toggleCitizenBlockStatus(
    { params: { id: testCitizenThresholdId }, body: { block: false } },
    unblockRes
  );
  assert.equal(unblockRes.statusCode, 200);
  assert.equal(spamCitizen.isSuspended, false);
  assert.equal(spamCitizen.fakeComplaintsBaseline, 3);
  assert.equal(spamCitizen.blockedAppeals[0].status, "Resolved");

  const statusAfterUnblockRes = makeRes();
  await getBlockedStatus({ headers: { "x-appeal-token": appealToken } }, statusAfterUnblockRes);
  assert.equal(statusAfterUnblockRes.body.isBlocked, false);

  const reSweepRes = makeRes();
  await updateAdminSettings({ body: { autoBlockFakeUsersEnabled: true } }, reSweepRes);
  assert.equal(spamCitizen.isSuspended, false);

  // 7. Watchlist citizen manually blocked then unblocked at 2 fake keeps baseline=0 so reaching 3 later will auto-block
  const watchBlockRes = makeRes();
  await toggleCitizenBlockStatus(
    { params: { id: testCitizenWatchlistId }, body: { block: true, reason: "Manual warning block" } },
    watchBlockRes
  );
  assert.equal(watchlistCitizen.isSuspended, true);
  const watchUnblockRes = makeRes();
  await toggleCitizenBlockStatus(
    { params: { id: testCitizenWatchlistId }, body: { block: false } },
    watchUnblockRes
  );
  assert.equal(watchlistCitizen.isSuspended, false);
  assert.equal(watchlistCitizen.fakeComplaintsBaseline, 0);
});
