const { runHandler } = require("../../../../lib/nextAdapter");
const { getAnnouncements, createAnnouncement } = require("../../../../controllers/announcementController");

export async function GET(request, context) {
  return runHandler(getAnnouncements, request, context); // controllers/announcementController.js:234
}

export async function POST(request, context) {
  return runHandler(createAnnouncement, request, context, { protect: true, role: "admin" }); // controllers/announcementController.js:55
}
