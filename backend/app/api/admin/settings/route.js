const { runHandler } = require("../../../../lib/nextAdapter");
const { getAdminSettings, updateAdminSettings } = require("../../../../controllers/adminController");

export async function GET(request, context) {
  return runHandler(getAdminSettings, request, context, { protect: true, role: "admin" });
}

export async function PUT(request, context) {
  return runHandler(updateAdminSettings, request, context, { protect: true, role: "admin" });
}
