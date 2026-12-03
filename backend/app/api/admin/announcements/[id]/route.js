const { runHandler } = require("../../../../../lib/nextAdapter");
const { updateAnnouncement, deleteAnnouncement } = require("../../../../../controllers/announcementController");

export async function PUT(request, context) {
  return runHandler(updateAnnouncement, request, context, { protect: true, role: "admin" }); // controllers/announcementController.js:386
}

export async function DELETE(request, context) {
  return runHandler(deleteAnnouncement, request, context, { protect: true, role: "admin" }); // controllers/announcementController.js:425
}
