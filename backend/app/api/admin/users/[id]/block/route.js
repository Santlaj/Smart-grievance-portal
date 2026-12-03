const { runHandler } = require("../../../../../../lib/nextAdapter");
const { toggleCitizenBlockStatus } = require("../../../../../../controllers/adminController");

export async function PUT(request, context) {
  return runHandler(toggleCitizenBlockStatus, request, context, { protect: true, role: "admin" }); // controllers/adminController.js:468
}
