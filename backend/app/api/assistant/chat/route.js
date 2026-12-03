const { runHandler } = require("../../../../lib/nextAdapter");
const { chatWithCivicSaathi } = require("../../../../controllers/assistantController");

export async function POST(request, context) {
  // Require authenticated portal user so pre-login guests cannot invoke assistant endpoints
  return runHandler(chatWithCivicSaathi, request, context, { protect: true }); // controllers/assistantController.js:955
}

export async function GET(request, context) {
  return runHandler(chatWithCivicSaathi, request, context, { protect: true }); // controllers/assistantController.js:955
}

export async function OPTIONS(request, context) {
  return runHandler(() => {}, request, context);
}
