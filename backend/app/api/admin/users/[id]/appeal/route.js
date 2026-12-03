const { runHandler } = require("../../../../../../lib/nextAdapter");
const { replyToBlockedAppeal } = require("../../../../../../controllers/adminController");

export async function PUT(request, context) {
  return runHandler(replyToBlockedAppeal, request, context, { protect: true, role: "admin" }); // controllers/adminController.js:634
}
