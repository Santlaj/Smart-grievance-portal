const test = require("node:test");
const assert = require("node:assert/strict");
const { submitComplaint, getMyComplaints, getComplaintById } = require("../controllers/complaintController");
const { mergeComplaints, getAllComplaints } = require("../controllers/adminController");
const { getAssignedComplaints } = require("../controllers/officerController");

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

test("Admin auto-merge consolidates same complaints under one ID visible to both citizens", async () => {
  const citizenA = {
    _id: "cit_merge_a_" + Date.now(),
    name: "Citizen Alpha",
    email: "alpha.merge@example.com",
    role: "client",
  };
  const citizenB = {
    _id: "cit_merge_b_" + Date.now(),
    name: "Citizen Beta",
    email: "beta.merge@example.com",
    role: "client",
  };
  const adminUser = {
    _id: "adm_merge_1",
    name: "Admin",
    email: "admin@example.com",
    role: "admin",
  };
  const waterOfficer = {
    _id: "660000000000000000000003",
    name: "Priya Verma",
    email: "officer.water@example.com",
    role: "officer",
    department: "Water Supply Department",
  };

  const uniqueLoc = `Law Gate Block-${Date.now()}, Phagwara`;

  const resA = mockRes();
  await submitComplaint(
    {
      user: citizenA,
      body: {
        title: "water leakage",
        description: "Continuous water leakage flooding the main road near hostel gate.",
        category: "Water Supply Department",
        location: uniqueLoc,
        image: "",
      },
    },
    resA
  );
  assert.equal(resA.statusCode, 201);
  const compA = resA.body;

  // Ensure distinct timestamp ordering
  await new Promise((r) => setTimeout(r, 15));

  const resB = mockRes();
  await submitComplaint(
    {
      user: citizenB,
      body: {
        title: "Water pipeline broken",
        description: "Main water pipeline broken near hostel gate causing flooding.",
        category: "Water Supply Department",
        location: uniqueLoc,
        image: "",
      },
    },
    resB
  );
  assert.equal(resB.statusCode, 201);
  const compB = resB.body;
  assert.notEqual(compA._id, compB._id);

  // Admin runs auto-merge
  const mergeRes = mockRes();
  await mergeComplaints(
    {
      user: adminUser,
      body: { autoMerge: true },
    },
    mergeRes
  );
  assert.equal(mergeRes.statusCode, 200);
  assert.ok(mergeRes.body.mergedCount >= 1);

  // Citizen A and Citizen B both see the same primary complaintNumber in getMyComplaints
  const myResA = mockRes();
  await getMyComplaints({ user: citizenA, query: { all: "true" } }, myResA);
  const foundA = myResA.body.find((c) => String(c._id) === String(compA._id));
  assert.ok(foundA, "Primary citizen must see merged complaint");

  const myResB = mockRes();
  await getMyComplaints({ user: citizenB, query: { all: "true" } }, myResB);
  assert.equal(myResB.body.length, 1, "Second citizen should see the single merged complaint");
  assert.equal(myResB.body[0]._id, compA._id);
  assert.equal(myResB.body[0].complaintNumber, foundA.complaintNumber);

  // Second citizen can also open it by either primary ID or old duplicate ID
  const detailB = mockRes();
  await getComplaintById({ user: citizenB, params: { id: compB._id } }, detailB);
  assert.equal(detailB.statusCode, 200);
  assert.equal(detailB.body._id, compA._id);
  assert.equal(detailB.body.complaintNumber, foundA.complaintNumber);

  // Admin & Officer queues only show the single merged complaint, not the duplicate shell
  const adminListRes = mockRes();
  await getAllComplaints({ user: adminUser, query: { all: "true" } }, adminListRes);
  const adminMatches = adminListRes.body.filter((c) => c.location === uniqueLoc);
  assert.equal(adminMatches.length, 1);

  const offListRes = mockRes();
  await getAssignedComplaints({ user: waterOfficer, query: {} }, offListRes);
  const offMatches = offListRes.body.filter((c) => c.location === uniqueLoc);
  assert.equal(offMatches.length, 1);
});
