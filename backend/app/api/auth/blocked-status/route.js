const { runHandler } = require("../../../../lib/nextAdapter");
const { getBlockedStatus } = require("../../../../controllers/authController");

export async function GET(request, context) {
  return runHandler(getBlockedStatus, request, context); // controllers/authController.js:929
}
