const test = require("node:test");
const assert = require("node:assert/strict");
const { submitComplaint, getMyComplaints, getComplaintById } = require("../controllers/complaintController");
const {
  mergeComplaints,
  getAllComplaints,
  getAdminSettings,
  updateAdminSettings,
} = require("../controllers/adminController");
const { getAssignedComplaints } = require("../controllers/officerController");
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

test("Officer merge & Admin Auto-Merge ON/OFF consolidate same complaints under one ID for both citizens", async (t) => {
  await setAutoMergeEnabled(false);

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

  await t.test("Officer can merge duplicate complaints in their department when Auto-Merge is OFF", async () => {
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

    // Water officer merges duplicates in their department
    const mergeRes = mockRes();
    await mergeComplaints(
      {
        user: waterOfficer,
        body: { autoMerge: true },
      },
      mergeRes
    );
    assert.equal(mergeRes.statusCode, 200);
    assert.ok(mergeRes.body.mergedCount >= 1);

    const myResA = mockRes();
    await getMyComplaints({ user: citizenA, query: { all: "true" } }, myResA);
    const foundA = myResA.body.find((c) => String(c._id) === String(compA._id));
    assert.ok(foundA, "Primary citizen must see merged complaint");

    const myResB = mockRes();
    await getMyComplaints({ user: citizenB, query: { all: "true" } }, myResB);
    const foundB = myResB.body.find((c) => String(c._id) === String(compA._id));
    assert.ok(foundB, "Second citizen must see the primary complaint");
    assert.equal(foundB.complaintNumber, foundA.complaintNumber);

    const detailB = mockRes();
    await getComplaintById({ user: citizenB, params: { id: compB._id } }, detailB);
    assert.equal(detailB.statusCode, 200);
    assert.equal(detailB.body._id, compA._id);
    assert.equal(detailB.body.complaintNumber, foundA.complaintNumber);

    const adminListRes = mockRes();
    await getAllComplaints({ user: adminUser, query: { all: "true" } }, adminListRes);
    assert.equal(adminListRes.body.filter((c) => c.location === uniqueLoc).length, 1);

    const offListRes = mockRes();
    await getAssignedComplaints({ user: waterOfficer, query: {} }, offListRes);
    assert.equal(offListRes.body.filter((c) => c.location === uniqueLoc).length, 1);
  });

  await t.test("Admin Dashboard Auto-Merge ON automatically merges incoming duplicate complaints", async () => {
    const toggleOnRes = mockRes();
    await updateAdminSettings({ user: adminUser, body: { autoMergeEnabled: true } }, toggleOnRes);
    assert.equal(toggleOnRes.statusCode, 200);
    assert.equal(toggleOnRes.body.autoMergeEnabled, true);

    const getRes = mockRes();
    await getAdminSettings({ user: adminUser }, getRes);
    assert.equal(getRes.body.autoMergeEnabled, true);

    const uniqueLoc2 = `AutoMerge Gate-${Date.now()}, Phagwara`;

    const res1 = mockRes();
    await submitComplaint(
      {
        user: citizenA,
        body: {
          title: "water leakage",
          description: "Water leaking heavily from broken main line.",
          category: "Water Supply Department",
          location: uniqueLoc2,
          image: "",
        },
      },
      res1
    );
    assert.equal(res1.statusCode, 201);
    const first = res1.body;

    const res2 = mockRes();
    await submitComplaint(
      {
        user: citizenB,
        body: {
          title: "Water pipeline broken",
          description: "Pipeline burst and water leaking on the street.",
          category: "Water Supply Department",
          location: uniqueLoc2,
          image: "",
        },
      },
      res2
    );
    assert.equal(res2.statusCode, 201);
    assert.equal(res2.body._id, first._id);
    assert.equal(res2.body.complaintNumber, first.complaintNumber);

    const myB = mockRes();
    await getMyComplaints({ user: citizenB, query: { all: "true" } }, myB);
    const matchB = myB.body.find((c) => String(c._id) === String(first._id));
    assert.ok(matchB, "Second citizen should see the auto-merged complaint under the same ID");

    // Reset back to OFF cleanly
    const toggleOffRes = mockRes();
    await updateAdminSettings({ user: adminUser, body: { autoMergeEnabled: false } }, toggleOffRes);
    assert.equal(toggleOffRes.statusCode, 200);
    assert.equal(toggleOffRes.body.autoMergeEnabled, false);
  });

  await t.test("Auto-Merge merges same pothole in same area, but NEVER merges different issues or different areas", async () => {
    try {
      await updateAdminSettings({ user: adminUser, body: { autoMergeEnabled: true } }, mockRes());

      const sharedCampusBase = `Campus Link Road, Law Gate-${Date.now()}, Phagwara, Punjab, 144411`;
      const sharedCoords = { lat: 31.25641, lng: 75.70496 };
      const farCoords = { lat: 31.272, lng: 75.725 };

      // 1. Citizen A reports a pothole in Area 1
      const potholeResA = mockRes();
      await submitComplaint(
        {
          user: citizenA,
          body: {
            title: "Deep pothole on main road",
            description: "Dangerous deep pothole near hostel gate causing accidents.",
            category: "Roads & Infrastructure",
            location: `${sharedCampusBase} — Near Gate 1`,
            coordinates: sharedCoords,
            image: "",
          },
        },
        potholeResA
      );
      assert.equal(potholeResA.statusCode, 201);
      const potholeA = potholeResA.body;

      // 2. Citizen B reports a DIFFERENT issue (broken footpath) at the EXACT SAME area & coords -> MUST NOT merge
      const footpathRes = mockRes();
      await submitComplaint(
        {
          user: citizenB,
          body: {
            title: "Broken footpath pavement",
            description: "Pedestrian footpath tiles are damaged near hostel gate.",
            category: "Roads & Infrastructure",
            location: `${sharedCampusBase} — Near Gate 1`,
            coordinates: sharedCoords,
            image: "",
          },
        },
        footpathRes
      );
      assert.equal(footpathRes.statusCode, 201);
      assert.notEqual(footpathRes.body._id, potholeA._id, "Different issue type in same area must NOT merge");

      // 3. Citizen B reports a pothole at a DIFFERENT landmark / gate -> MUST NOT merge
      const farLandmarkRes = mockRes();
      await submitComplaint(
        {
          user: citizenB,
          body: {
            title: "Deep pothole near gate 3",
            description: "Large pothole blocking vehicles.",
            category: "Roads & Infrastructure",
            location: `${sharedCampusBase} — Near Gate 3`,
            coordinates: sharedCoords,
            image: "",
          },
        },
        farLandmarkRes
      );
      assert.equal(farLandmarkRes.statusCode, 201);
      assert.notEqual(farLandmarkRes.body._id, potholeA._id, "Different landmark must NOT merge");

      // 4. Citizen B reports a pothole at far GPS coordinates even with similar address text -> MUST NOT merge
      const farGpsRes = mockRes();
      await submitComplaint(
        {
          user: citizenB,
          body: {
            title: "Big pothole on main road",
            description: "Deep pothole causing traffic jam.",
            category: "Roads & Infrastructure",
            location: sharedCampusBase,
            coordinates: farCoords,
            image: "",
          },
        },
        farGpsRes
      );
      assert.equal(farGpsRes.statusCode, 201);
      assert.notEqual(farGpsRes.body._id, potholeA._id, "Distant GPS coordinates (>250m) must NOT merge");

      // 5. Citizen B submits the SAME pothole complaint at the SAME area -> SHOULD auto-merge into potholeA
      const potholeResB = mockRes();
      await submitComplaint(
        {
          user: citizenB,
          body: {
            title: "Huge pothole crater near Gate 1",
            description: "Deep pothole on road needs urgent filling.",
            category: "Roads & Infrastructure",
            location: `${sharedCampusBase} — Near Gate 1`,
            coordinates: { lat: 31.25645, lng: 75.70499 },
            image: "",
          },
        },
        potholeResB
      );
      assert.equal(potholeResB.statusCode, 201);
      assert.equal(potholeResB.body._id, potholeA._id, "Same pothole in same area must auto-merge");
      assert.ok(potholeResB.body.autoMergedFrom, "Auto-merge response must include the merged incoming complaint ID");
      assert.notEqual(
        potholeResB.body.autoMergedFrom,
        potholeA.complaintNumber,
        "Merged incoming report ID must be distinct from the primary complaint ID"
      );
      assert.equal(potholeResB.body.autoMergedInto, potholeA.complaintNumber);
      assert.ok(
        Array.isArray(potholeResB.body.mergedReports) &&
          potholeResB.body.mergedReports.some((r) => r.originalComplaintNumber === potholeResB.body.autoMergedFrom),
        "mergedReports must retain the original incoming complaint ID"
      );
    } finally {
      await updateAdminSettings({ user: adminUser, body: { autoMergeEnabled: false } }, mockRes());
    }
  });
});
