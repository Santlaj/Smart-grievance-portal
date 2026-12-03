const test = require("node:test");
const assert = require("node:assert/strict");
const { submitComplaint, getMyComplaints, getComplaintById } = require("../controllers/complaintController");
const { updateComplaintStatus, getAssignedComplaints, getClosedHistory } = require("../controllers/officerController");

function mockRes() {
  const res = {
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
  return res;
}

test("Complaint Lifecycle & Persistence: Submit, View, Update without disappearing", async (t) => {
  const citizenUser = {
    _id: "660000000000000000000001",
    name: "Ramesh Sharma",
    email: "citizen@example.com",
    role: "client",
  };

  const roadsOfficer = {
    _id: "660000000000000000000002",
    name: "Rajesh Sharma",
    email: "officer.roads@example.com",
    role: "officer",
    department: "Roads & Infrastructure",
  };

  let createdId = null;

  await t.test("citizen can submit a new complaint", async () => {
    const req = {
      user: citizenUser,
      body: {
        title: `Bridge Approach Road Potholes ${Date.now()}`,
        description: "Large deep potholes near the new bridge approach crossroad",
        category: "Roads & Infrastructure",
        location: `Sector 89 Bridge Crossroad ${Date.now()}`,
        priority: "High",
        image: "",
      },
    };
    const res = mockRes();
    await submitComplaint(req, res);
    assert.equal(res.statusCode, 201);
    assert.ok(res.body._id);
    assert.equal(res.body.assignedOfficer, null, "Complaint must not auto-assign an officer on submission");
    assert.ok(
      !(res.body.timeline || []).some((step) => /^Accepted & Assigned to/i.test(step.title || "")),
      "Initial timeline must not show an officer as already assigned"
    );
    createdId = res.body._id;
  });

  await t.test("complaint does not disappear and is returned in getMyComplaints", async () => {
    const req = {
      user: citizenUser,
      query: { all: "true" },
    };
    const res = mockRes();
    await getMyComplaints(req, res);
    assert.equal(res.statusCode, 200);
    assert.ok(Array.isArray(res.body));
    const found = res.body.find((c) => String(c._id) === String(createdId));
    assert.ok(found, "Newly submitted complaint must be present in citizen list");
  });

  await t.test("complaint can be retrieved by ID directly", async () => {
    const req = {
      user: citizenUser,
      params: { id: createdId },
    };
    const res = mockRes();
    await getComplaintById(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body._id, createdId);
  });

  await t.test("designated roads officer can update the complaint status without 404", async () => {
    const req = {
      user: roadsOfficer,
      params: { id: createdId },
      body: {
        status: "Needs More Information",
        remarks: "done",
      },
    };
    const res = mockRes();
    await updateComplaintStatus(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.complaint.status, "Needs More Information");
    assert.equal(res.body.complaint.remarks, "done");
    assert.equal(res.body.complaint.assignedOfficer?.name, roadsOfficer.name);
  });

  await t.test("user's exact active complaint from screenshot can be updated without 404", async () => {
    const targetScreenshotId = "comp_1794833375043";
    const req = {
      user: roadsOfficer,
      params: { id: targetScreenshotId },
      body: {
        status: "Needs More Information",
        remarks: "done",
      },
    };
    const res = mockRes();
    await updateComplaintStatus(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.complaint._id, targetScreenshotId);
    assert.equal(res.body.complaint.status, "Needs More Information");
    assert.equal(res.body.complaint.remarks, "done");
  });

  await t.test("rejecting a complaint closes it with reason, removes it from active queues, and moves it to history", async () => {
    const rejectReason = "Uploaded photo is an unrelated lantern illustration.";
    const rejectRes = mockRes();
    await updateComplaintStatus(
      {
        user: roadsOfficer,
        params: { id: createdId },
        body: {
          status: "Rejected",
          aiAction: "reject",
          rejectionReason: rejectReason,
          remarks: rejectReason,
        },
      },
      rejectRes
    );
    assert.equal(rejectRes.statusCode, 200);
    assert.equal(rejectRes.body.complaint.status, "Rejected");
    assert.equal(rejectRes.body.complaint.isClosed, true);
    assert.ok(rejectRes.body.complaint.closedAt);
    assert.equal(rejectRes.body.complaint.rejectionReason, rejectReason);

    const activeOfficerRes = mockRes();
    await getAssignedComplaints({ user: roadsOfficer }, activeOfficerRes);
    assert.ok(
      !activeOfficerRes.body.some((c) => String(c._id) === String(createdId)),
      "Rejected complaint must not remain in officer Active Queue"
    );

    const closedOfficerRes = mockRes();
    await getClosedHistory({ user: roadsOfficer }, closedOfficerRes);
    assert.ok(
      closedOfficerRes.body.some((c) => String(c._id) === String(createdId) && c.rejectionReason === rejectReason),
      "Rejected complaint must appear in officer Closed History with rejection reason"
    );

    const activeCitizenRes = mockRes();
    await getMyComplaints({ user: citizenUser, query: { history: "false" } }, activeCitizenRes);
    assert.ok(
      activeCitizenRes.body.some((c) => String(c._id) === String(createdId) && c.rejectionReason === rejectReason),
      "Rejected complaint must remain visible in citizen My Complaints with rejection reason"
    );

    const historyCitizenRes = mockRes();
    await getMyComplaints({ user: citizenUser, query: { history: "true" } }, historyCitizenRes);
    assert.ok(
      historyCitizenRes.body.some((c) => String(c._id) === String(createdId) && c.rejectionReason === rejectReason),
      "Rejected complaint must appear in citizen history with rejection reason"
    );

    const lockedUpdateRes = mockRes();
    await updateComplaintStatus(
      {
        user: roadsOfficer,
        params: { id: createdId },
        body: { status: "In Progress", remarks: "Trying to reopen" },
      },
      lockedUpdateRes
    );
    assert.equal(lockedUpdateRes.statusCode, 400);
  });
});
