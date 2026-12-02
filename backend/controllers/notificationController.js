const Notification = require("../models/Notification");
const { getIsConnected } = require("../config/db");
const { getOrSetCache, deleteCacheKey } = require("../lib/redisCache");

let inMemoryNotifications = [];

// Get User Notifications (filters out expired broadcast notices)
const getNotifications = async (req, res) => {
  try {
    const now = new Date();
    if (getIsConnected()) {
      const { data } = await getOrSetCache(`notifications:${req.user._id}`, 20, async () => {
        return Notification.find({
          user: req.user._id,
          $or: [
            { expiresAt: { $exists: false } },
            { expiresAt: null },
            { expiresAt: { $gt: now } },
          ],
        })
          .sort({ createdAt: -1 })
          .limit(30)
          .lean();
      });
      return res.status(200).json(data);
    }

    const myNotes = inMemoryNotifications.filter((n) => {
      if (String(n.user?._id || n.user) !== String(req.user._id)) return false;
      if (n.expiresAt && new Date(n.expiresAt).getTime() <= Date.now()) return false;
      return true;
    });
    res.status(200).json(myNotes);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Mark Notification as Read
const markAsRead = async (req, res) => {
  try {
    const mongoose = require("mongoose");
    if (getIsConnected() && mongoose.Types.ObjectId.isValid(req.params.id)) {
      const note = await Notification.findOneAndUpdate(
        { _id: req.params.id, user: req.user._id },
        { isRead: true },
        { new: true }
      );
      if (note) {
        await deleteCacheKey(`notifications:${req.user._id}`);
        return res.status(200).json(note);
      }
    }

    const note = inMemoryNotifications.find(
      (n) => String(n._id) === String(req.params.id) && String(n.user?._id || n.user) === String(req.user._id)
    );
    if (note) {
      note.isRead = true;
      return res.status(200).json(note);
    }

    res.status(404).json({ message: "Notification not found" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Mark All as Read
const markAllAsRead = async (req, res) => {
  try {
    if (getIsConnected()) {
      await Notification.updateMany({ user: req.user._id, isRead: false }, { isRead: true });
      await deleteCacheKey(`notifications:${req.user._id}`);
      return res.status(200).json({ message: "All notifications marked as read" });
    }

    inMemoryNotifications.forEach((n) => {
      if (String(n.user?._id || n.user) === String(req.user._id)) {
        n.isRead = true;
      }
    });

    res.status(200).json({ message: "All notifications marked as read" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Helper: Create Notification
const createNotification = async ({ userId, message, type = "Complaint", expiresAt = null, announcementId = null }) => {
  try {
    if (getIsConnected()) {
      const note = await Notification.create({
        user: userId,
        message,
        type,
        expiresAt,
        announcement: announcementId,
      });
      await deleteCacheKey(`notifications:${userId}`);
      return note;
    }

    const newNote = {
      _id: "notif_" + Date.now(),
      user: userId,
      message,
      type,
      expiresAt,
      announcement: announcementId,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    inMemoryNotifications.unshift(newNote);
    return newNote;
  } catch (err) {
    console.error("Notification creation error", err);
    return null;
  }
};

module.exports = {
  getNotifications,
  markAsRead,
  markAllAsRead,
  createNotification,
  inMemoryNotifications,
};
