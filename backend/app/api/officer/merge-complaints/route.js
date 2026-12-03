const { runHandler } = require("../../../../lib/nextAdapter");
const { getDuplicateSuggestions, mergeComplaints } = require("../../../../controllers/adminController");

export async function GET(request, context) {
  return runHandler(getDuplicateSuggestions, request, context, { protect: true, role: "officer" }); // controllers/adminController.js:1029
}

export async function POST(request, context) {
  return runHandler(mergeComplaints, request, context, { protect: true, role: "officer" }); // controllers/adminController.js:1075
}
