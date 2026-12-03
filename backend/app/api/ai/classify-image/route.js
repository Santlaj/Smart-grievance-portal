const { runHandler } = require("../../../../lib/nextAdapter");
const { classifyEvidencePreview } = require("../../../../controllers/visionController");

export async function POST(request, context) {
  return runHandler(classifyEvidencePreview, request, context, { protect: true }); // controllers/visionController.js:8
}

export async function OPTIONS(request, context) {
  return runHandler(() => {}, request, context);
}
