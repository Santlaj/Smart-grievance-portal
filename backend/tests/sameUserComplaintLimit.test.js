const test = require("node:test");
const assert = require("node:assert/strict");
const { submitComplaint } = require("../controllers/complaintController");
const { updateComplaintStatus } = require("../controllers/officerController");
const { getNotifications } = require("../controllers/notificationController");
const { setAutoMergeEnabled } = require("../lib/systemSettings");

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
}

test("Per-user complaint limit blocks same user until resolved, but allows & never notifies different users", async () => {
  await setAutoMergeEnabled(false);

  const stamp = Date.now();
  const citizenA = {
    _id: `cit_limit_a_${stamp}`,
    name: "User Alpha",
    email: `alpha.limit.${stamp}@example.com`,
    role: "client",
  };
  const citizenB = {
    _id: `cit_limit_b_${stamp}`,
    name: "User Beta",
    email: `beta.limit.${stamp}@example.com`,
    role: "client",
  };
  const waterOfficer = {
    _id: "660000000000000000000003",
    name: "Priya Verma",
    email: "officer.water@example.com",
    role: "officer",
    department: "Water Supply Department",
  };

  const sharedLocation = `Limit Sector-9 Road-${stamp}, Mohali`;
  const sharedCoords = { lat: 30.7046, lng: 76.7179 };

  // 1. User A submits complaint
  const firstRes = mockRes();
  await submitComplaint(
    {
      user: citizenA,
      body: {
        title: "Major water pipeline burst on main road",
        description: "Continuous water leakage flooding Sector-9 main road near park.",
        category: "Water Supply & Drainage",
        location: sharedLocation,
        coordinates: sharedCoords,
        image: "",
      },
    },
    firstRes
  );
  assert.equal(firstRes.statusCode, 201);
  const compA = firstRes.body;

  // 2. Same User A tries submitting the same issue again while unresolved -> BLOCKED (409)
  const sameUserDupRes = mockRes();
  await submitComplaint(
    {
      user: citizenA,
      body: {
        title: "Water pipeline leaking on main road",
        description: "Same water leak flooding Sector-9 main road, please fix soon.",
        category: "Water Supply & Drainage",
        location: sharedLocation,
        coordinates: sharedCoords,
        image: "",
      },
    },
    sameUserDupRes
  );
  assert.equal(sameUserDupRes.statusCode, 409);
  assert.equal(sameUserDupRes.body.code, "DUPLICATE_ACTIVE_COMPLAINT");
  assert.equal(sameUserDupRes.body.existingComplaint._id, compA._id);

  // Even when Auto-Merge is ON, Same User A cannot submit their own duplicate again while unresolved
  await setAutoMergeEnabled(true);
  const sameUserAutoMergeTry = mockRes();
  await submitComplaint(
    {
      user: citizenA,
      body: {
        title: "Major water pipeline burst on main road",
        description: "Re-submitting same pipeline leak issue.",
        category: "Water Supply & Drainage",
        location: sharedLocation,
        coordinates: sharedCoords,
        image: "",
      },
    },
    sameUserAutoMergeTry
  );
  assert.equal(sameUserAutoMergeTry.statusCode, 409);
  await setAutoMergeEnabled(false);

  // 3. Same User A submits a genuinely different complaint -> ALLOWED (201)
  const diffIssueRes = mockRes();
  await submitComplaint(
    {
      user: citizenA,
      body: {
        title: "Broken streetlight pole near market",
        description: "Streetlights on Sector-9 market lane are off for 3 nights.",
        category: "Electricity & Power",
        location: `Limit Sector-9 Market-${stamp}, Mohali`,
        image: "",
      },
    },
    diffIssueRes
  );
  assert.equal(diffIssueRes.statusCode, 201);

  // 4. Different User B submits the exact same complaint as User A -> ALLOWED & NO duplicate notification/flag!
  const beforeNotifRes = mockRes();
  await getNotifications({ user: citizenB }, beforeNotifRes);
  const beforeNotifCountB = Array.isArray(beforeNotifRes.body) ? beforeNotifRes.body.length : 0;

  const diffUserRes = mockRes();
  await submitComplaint(
    {
      user: citizenB,
      body: {
        title: "Major water pipeline burst on main road",
        description: "Continuous water leakage flooding Sector-9 main road near park.",
        category: "Water Supply & Drainage",
        location: sharedLocation,
        coordinates: sharedCoords,
        image: "",
      },
    },
    diffUserRes
  );
  assert.equal(diffUserRes.statusCode, 201);
  assert.notEqual(diffUserRes.body._id, compA._id);
  assert.equal(diffUserRes.body.aiValidation?.isPossibleDuplicate, false);
  assert.ok(!/duplicate/i.test(diffUserRes.body.aiFlag || ""), "Different user must not receive duplicate aiFlag");

  const afterNotifRes = mockRes();
  await getNotifications({ user: citizenB }, afterNotifRes);
  const newNotifsB = (Array.isArray(afterNotifRes.body) ? afterNotifRes.body : []).slice(beforeNotifCountB);
  assert.ok(
    !newNotifsB.some((n) => /duplicate|matched existing|already/i.test(n.message || "")),
    "Different user must not receive any duplicate notification"
  );

  // 5. Officer resolves User A's complaint -> now User A CAN submit the same complaint again!
  const resolveRes = mockRes();
  await updateComplaintStatus(
    {
      user: waterOfficer,
      params: { id: compA._id },
      body: { status: "Resolved", remarks: "Pipeline repaired and tested." },
    },
    resolveRes
  );
  assert.equal(resolveRes.statusCode, 200);
  assert.equal(resolveRes.body.complaint.status, "Resolved");

  const afterResolvedRes = mockRes();
  await submitComplaint(
    {
      user: citizenA,
      body: {
        title: "Major water pipeline burst on main road",
        description: "Continuous water leakage flooding Sector-9 main road near park.",
        category: "Water Supply & Drainage",
        location: sharedLocation,
        coordinates: sharedCoords,
        image: "",
      },
    },
    afterResolvedRes
  );
  assert.equal(afterResolvedRes.statusCode, 201);
  assert.notEqual(afterResolvedRes.body._id, compA._id);
});
