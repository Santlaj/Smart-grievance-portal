const { runHandler } = require("../../../../lib/nextAdapter");
const { submitBlockedAppeal } = require("../../../../controllers/authController");

export async function POST(request, context) {
  return runHandler(submitBlockedAppeal, request, context); // controllers/authController.js:986
}
