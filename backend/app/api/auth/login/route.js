const { runHandler } = require("../../../../lib/nextAdapter");
const { loginUser } = require("../../../../controllers/authController");

export async function POST(request, context) {
  return runHandler(loginUser, request, context); // controllers/authController.js:368
}

export async function OPTIONS(request, context) {
  return runHandler(() => {}, request, context);
}
