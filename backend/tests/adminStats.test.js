const test = require("node:test");
const assert = require("node:assert/strict");
const { getAdminStats } = require("../controllers/adminController");
const { inMemoryUsers } = require("../controllers/authController");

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

test("getAdminStats includes registered user counts (totalUsers, totalCitizens, totalOfficers)", async () => {
  const req = {};
  const res = makeRes();
  await getAdminStats(req, res);

  assert.equal(res.statusCode, 200);
  assert.ok(res.body && res.body.summary, "Expected summary in admin stats");

  const expectedTotal = inMemoryUsers.length;
  const expectedCitizens = inMemoryUsers.filter(
    (u) => u.role === "citizen" || u.role === "client"
  ).length;
  const expectedOfficers = inMemoryUsers.filter((u) => u.role === "officer").length;

  assert.equal(res.body.summary.totalUsers, expectedTotal);
  assert.equal(res.body.summary.totalCitizens, expectedCitizens);
  assert.equal(res.body.summary.totalOfficers, expectedOfficers);
});
