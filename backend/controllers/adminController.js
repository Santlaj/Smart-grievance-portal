const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Complaint = require("../models/Complaint");
const User = require("../models/User");
const Department = require("../models/Department");
const Announcement = require("../models/Announcement");
const { getIsConnected } = require("../config/db");
const { inMemoryComplaints, persistComplaints } = require("../lib/inMemoryStore");
const { inMemoryUsers } = require("./authController");
const { inMemoryDepartments } = require("./departmentController");
const { createNotification } = require("./notificationController");
const { findDuplicateGroups, getDepartmentDivision } = require("../utils/complaintMerge");
const { getAutoMergeEnabled, setAutoMergeEnabled } = require("../lib/systemSettings");
const {
  getCache,
  setCache,
  getOrSetCache,
  invalidateComplaintCaches,
  invalidateUserAndDeptCaches,
  invalidateAnnouncementCaches,
} = require("../lib/redisCache");

// ====================== Get Admin Performance & Department Analytics ======================
const getAdminStats = async (req, res) => {
  try {
    const dbConnected = getIsConnected();
    if (dbConnected) {
      const cached = await getCache("admin:stats");
      if (cached) {
        return res.status(200).json(cached);
      }
    }

    let complaints = [];
    let users = [];
    let departments = [];

    if (dbConnected) {
      [complaints, users, departments] = await Promise.all([
        Complaint.find({ isMerged: { $ne: true } })
          .populate("department", "departmentName")
          .populate("assignedOfficer", "name email department")
          .populate("citizen", "name email")
          .sort({ createdAt: -1 })
          .lean(),
        User.find().select("-password").populate("department", "departmentName").lean(),
        Department.find().lean(),
      ]);
    } else {
      complaints = inMemoryComplaints.filter((c) => !c.isMerged);
      users = inMemoryUsers.map(({ passwordHash, ...rest }) => rest);
      departments = inMemoryDepartments && inMemoryDepartments.length > 0 ? [...inMemoryDepartments] : [];
    }

    const totalComplaints = complaints.length;
    const resolvedCount = complaints.filter(
      (c) => ["Resolved", "Closed", "RESOLVED_AWAITING_FEEDBACK"].includes(c.status) || c.isClosed
    ).length;
    const inProgressCount = complaints.filter(
      (c) => ["In Progress", "Assigned", "Accepted and Assigned", "Reopened"].includes(c.status) && !c.isClosed
    ).length;
    const pendingCount = complaints.filter(
      (c) => ["Pending", "Submitted — Awaiting Validation", "Under Manual Review", "Needs More Information"].includes(c.status) && !c.isClosed
    ).length;
    const rejectedCount = complaints.filter((c) => c.status === "Rejected").length;

    // Filter officers
    const officers = users.filter((u) => u.role === "officer");

    // Deduplicate departments by canonical division (Roads, Water, Sanitation, Electricity, Safety)
    const seenDivisions = new Set();
    const uniqueDepartments = [];

    const getDivKey = (name = "") => {
      const lower = name.toLowerCase();
      if (lower.includes("road") || lower.includes("infra") || lower.includes("pothole")) return "roads";
      if (lower.includes("water") || lower.includes("drain") || lower.includes("jal")) return "water";
      if (lower.includes("sanitat") || lower.includes("garbage") || lower.includes("waste")) return "sanitation";
      if (lower.includes("electr") || lower.includes("power") || lower.includes("light")) return "electricity";
      if (lower.includes("safety") || lower.includes("hazard") || lower.includes("danger")) return "safety";
      return lower;
    };

    // Prioritize canonical departments containing '&' or 'Supply'
    const sortedDepts = [...departments].sort((a, b) => {
      const aCanon = a.departmentName.includes("&") || a.departmentName.includes("Supply");
      const bCanon = b.departmentName.includes("&") || b.departmentName.includes("Supply");
      return (bCanon ? 1 : 0) - (aCanon ? 1 : 0);
    });

    for (const d of sortedDepts) {
      const key = getDivKey(d.departmentName);
      if (!seenDivisions.has(key)) {
        seenDivisions.add(key);
        uniqueDepartments.push(d);
      }
    }

    // Per-department stats
    const deptStats = uniqueDepartments.map((d) => {
      const deptName = d.departmentName;
      const deptComplaints = complaints.filter((c) => {
        const cDept = typeof c.department === "object" ? c.department?.departmentName : c.department;
        return cDept && (
          cDept.toLowerCase().includes(deptName.toLowerCase().split(" ")[0]) ||
          deptName.toLowerCase().includes(cDept.toLowerCase().split(" ")[0])
        );
      });

      const resolved = deptComplaints.filter(
        (c) => ["Resolved", "Closed", "RESOLVED_AWAITING_FEEDBACK"].includes(c.status) || c.isClosed
      ).length;
      const inProgress = deptComplaints.filter(
        (c) => ["In Progress", "Assigned", "Accepted and Assigned", "Reopened"].includes(c.status) && !c.isClosed
      ).length;
      const pending = deptComplaints.filter(
        (c) => ["Pending", "Submitted — Awaiting Validation", "Under Manual Review", "Needs More Information"].includes(c.status) && !c.isClosed
      ).length;

      const deptOfficers = officers.filter((o) => {
        const oDept = typeof o.department === "object" ? o.department?.departmentName : o.department;
        return oDept && (
          oDept.toLowerCase().includes(deptName.toLowerCase().split(" ")[0]) ||
          deptName.toLowerCase().includes(oDept.toLowerCase().split(" ")[0])
        );
      });

      return {
        _id: d._id,
        departmentName: deptName,
        description: d.description,
        slaHours: d.slaHours || 48,
        slaLabel: d.slaLabel || "Within 48 hours",
        total: deptComplaints.length,
        resolved,
        inProgress,
        pending,
        resolutionRate: deptComplaints.length > 0 ? Math.round((resolved / deptComplaints.length) * 100) : 0,
        officers: deptOfficers.map((o) => ({ _id: o._id, name: o.name, email: o.email, phone: o.phone || "" })),
      };
    });

    // Officer Performance Leaderboard & Workload
    const officerStats = officers.map((off) => {
      const offId = String(off._id);
      const offDept = typeof off.department === "object" ? off.department?.departmentName : off.department;

      const offComplaints = complaints.filter((c) => {
        const cOffId = c.assignedOfficer?._id ? String(c.assignedOfficer._id) : String(c.assignedOfficer || "");
        return cOffId === offId;
      });

      const resolved = offComplaints.filter(
        (c) => ["Resolved", "Closed", "RESOLVED_AWAITING_FEEDBACK"].includes(c.status) || c.isClosed
      ).length;
      const inProgress = offComplaints.filter(
        (c) => ["In Progress", "Assigned", "Accepted and Assigned", "Reopened"].includes(c.status) && !c.isClosed
      ).length;
      const pending = offComplaints.filter(
        (c) => ["Pending", "Submitted — Awaiting Validation", "Under Manual Review", "Needs More Information"].includes(c.status) && !c.isClosed
      ).length;

      const rated = offComplaints.filter((c) => c.feedback?.rating || c.citizenSatisfaction?.feedbackRating);
      const totalStars = rated.reduce((acc, c) => acc + (c.feedback?.rating || c.citizenSatisfaction?.feedbackRating || 0), 0);
      const avgRating = rated.length > 0 ? (totalStars / rated.length).toFixed(1) : null;

      return {
        _id: off._id,
        name: off.name,
        email: off.email,
        phone: off.phone || "",
        address: off.address || "",
        department: offDept || "Unassigned",
        isSuspended: !!off.isSuspended,
        totalCases: offComplaints.length,
        resolvedCases: resolved,
        inProgressCases: inProgress,
        pendingCases: pending,
        resolutionRate: offComplaints.length > 0 ? Math.round((resolved / offComplaints.length) * 100) : 0,
        avgRating,
      };
    });

    const payload = {
      summary: {
        totalComplaints,
        resolvedCount,
        inProgressCount,
        pendingCount,
        rejectedCount,
        overallResolutionRate: totalComplaints > 0 ? Math.round((resolvedCount / totalComplaints) * 100) : 0,
        totalDepartments: departments.length,
        totalOfficers: officers.length,
      },
      departmentBreakdown: deptStats,
      officerPerformance: officerStats,
      recentGrievances: complaints.slice(0, 10),
    };

    if (dbConnected) {
      await setCache("admin:stats", payload, 45);
    }

    return res.status(200).json(payload);
  } catch (error) {
    console.error("Admin stats error:", error);
    res.status(500).json({ message: error.message });
  }
};

// ====================== Assign Officer ======================
const assignOfficer = async (req, res) => {
  try {
    const { complaintId, officerId } = req.body;
    if (!complaintId || !officerId) {
      return res.status(400).json({ message: "complaintId and officerId are required" });
    }

    if (getIsConnected() && mongoose.Types.ObjectId.isValid(complaintId)) {
      if (!mongoose.Types.ObjectId.isValid(officerId)) {
        return res.status(400).json({ message: "Invalid officer ID" });
      }
      const [complaint, officer] = await Promise.all([
        Complaint.findById(complaintId),
        User.findById(officerId).populate("department", "departmentName"),
      ]);
      if (!complaint) {
        return res.status(404).json({ message: "Complaint not found" });
      }
      if (!officer || officer.role !== "officer") {
        return res.status(404).json({ message: "Target officer not found" });
      }

      complaint.assignedOfficer = officer._id;
      if (officer.department?._id) {
        complaint.department = officer.department._id;
      }
      complaint.status = "Accepted and Assigned";
      complaint.timeline = complaint.timeline || [];
      complaint.timeline.push({
        title: `Assigned to ${officer.name}`,
        timestamp: new Date(),
        description: `Central Admin assigned grievance to ${officer.name} (${officer.department?.departmentName || "Department Officer"}).`,
        completed: true,
      });
      await complaint.save();
      await invalidateComplaintCaches(complaint._id);

      const tracking = complaint.complaintNumber || `#GRV-${String(complaint._id).slice(-5).toUpperCase()}`;
      await createNotification({
        userId: officer._id,
        message: `New Grievance #${tracking} ("${complaint.title}") has been assigned to you by Central Administration.`,
        type: "Complaint",
      });
      if (complaint.citizen) {
        await createNotification({
          userId: complaint.citizen,
          message: `Your grievance #${tracking} ("${complaint.title}") has been assigned to ${officer.name}.`,
          type: "Complaint",
        });
      }
      if (Array.isArray(complaint.coCitizens)) {
        for (const coId of complaint.coCitizens) {
          if (String(coId) !== String(complaint.citizen)) {
            await createNotification({
              userId: coId,
              message: `Your merged grievance #${tracking} ("${complaint.title}") has been assigned to ${officer.name}.`,
              type: "Complaint",
            });
          }
        }
      }

      const populated = await Complaint.findById(complaint._id)
        .populate("citizen", "name email phone address")
        .populate("department", "departmentName slaHours slaLabel")
        .populate("assignedOfficer", "name email phone");

      return res.status(200).json({
        message: "Officer assigned successfully",
        complaint: populated,
      });
    }

    const item = inMemoryComplaints.find((c) => String(c._id) === String(complaintId));
    if (item) {
      const officer = inMemoryUsers.find((u) => String(u._id) === String(officerId));
      if (!officer) {
        return res.status(404).json({ message: "Target officer not found" });
      }
      item.assignedOfficer = { _id: officer._id, name: officer.name, email: officer.email };
      if (officer.department) {
        item.department = {
          _id: item.department?._id || officer.department,
          departmentName: officer.department,
        };
      }
      item.status = "Accepted and Assigned";
      item.timeline = item.timeline || [];
      item.timeline.push({
        title: `Assigned to ${officer.name}`,
        timestamp: new Date().toISOString(),
        description: `Central Admin assigned grievance to ${officer.name} (${officer.department || "Department Officer"}).`,
        completed: true,
      });
      persistComplaints();
      const tracking = item.complaintNumber || `#GRV-${String(item._id).slice(-5).toUpperCase()}`;
      await createNotification({
        userId: officer._id,
        message: `New Grievance #${tracking} ("${item.title}") has been assigned to you by Central Administration.`,
        type: "Complaint",
      });
      return res.status(200).json({
        message: "Officer assigned successfully",
        complaint: item,
      });
    }

    res.status(404).json({ message: "Complaint not found" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ====================== Get All Complaints ======================
const getAllComplaints = async (req, res) => {
  try {
    const { history, active } = req.query;

    if (getIsConnected()) {
      const cacheKey = `admin:complaints:${history === "true"}:${active === "true"}`;
      const { data } = await getOrSetCache(cacheKey, 45, async () => {
        let filter = { isMerged: { $ne: true } };
        if (history === "true") {
          filter.$or = [{ isClosed: true }, { status: "Closed" }];
        } else if (active === "true") {
          filter.isClosed = { $ne: true };
          filter.status = { $ne: "Closed" };
        }

        return Complaint.find(filter)
          .populate("citizen", "name email")
          .populate({ path: "coCitizens", select: "name email", strictPopulate: false })
          .populate("department", "departmentName")
          .populate("assignedOfficer", "name email")
          .sort({ createdAt: -1 })
          .lean();
      });

      return res.status(200).json(data);
    }

    let items = inMemoryComplaints.filter((c) => !c.isMerged);
    if (history === "true") {
      items = items.filter((c) => c.isClosed || c.status === "Closed");
    } else if (active === "true") {
      items = items.filter((c) => !c.isClosed && c.status !== "Closed");
    }

    res.status(200).json(items);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ====================== Get All Users ======================
const getAllUsers = async (req, res) => {
  try {
    if (getIsConnected()) {
      const { data } = await getOrSetCache("admin:users", 60, async () => {
        return User.find().select("-password").populate("department", "departmentName").lean();
      });
      return res.status(200).json(data);
    }

    const sanitized = inMemoryUsers.map(({ passwordHash, ...rest }) => rest);
    res.status(200).json(sanitized);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const DEPT_KEYWORD_RULES = [
  [/road|pothole|footpath|infra/i, /road/i],
  [/water|leak|pipeline|drain/i, /water/i],
  [/garbage|trash|sanitation|waste/i, /sanitat/i],
  [/electric|power|light|wire/i, /electr/i],
  [/safety|hazard|danger|collapse/i, /safety/i],
];

async function resolveDepartmentRecord(department, departmentId, createIfMissing = false) {
  const idCandidate = departmentId || (typeof department === "string" && /^[0-9a-fA-F]{24}$/.test(department.trim()) ? department.trim() : null);
  if (idCandidate && /^[0-9a-fA-F]{24}$/.test(String(idCandidate))) {
    const byId = await Department.findById(idCandidate);
    if (byId) return byId;
  }

  const cleanName = typeof department === "string" ? department.trim() : "";
  if (!cleanName) return null;

  let record = await Department.findOne({
    departmentName: { $regex: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i") },
  });

  if (!record) {
    for (const [inputRegex, dbRegex] of DEPT_KEYWORD_RULES) {
      if (inputRegex.test(cleanName)) {
        record = await Department.findOne({ departmentName: dbRegex });
        if (record) break;
      }
    }
  }

  if (!record && createIfMissing) {
    record = await Department.create({
      departmentName: cleanName,
      description: `${cleanName} Civic Redressal Queue`,
      isActive: true,
    });
  }

  return record;
}

// ====================== Create Officer ======================
const createOfficer = async (req, res) => {
  try {
    const { name, email, password, phone = "", address = "", department, departmentId } = req.body;

    if (!name || !name.trim() || !email || !email.trim() || !password || password.length < 6) {
      return res.status(400).json({ message: "Name, email, and a password of at least 6 characters are required" });
    }
    if (!department && !departmentId) {
      return res.status(400).json({ message: "Department is required" });
    }

    const cleanEmail = email.trim().toLowerCase();

    if (getIsConnected()) {
      const userExists = await User.findOne({ email: cleanEmail });
      if (userExists) {
        return res.status(400).json({ message: "User already exists with this email" });
      }

      const deptRecord = await resolveDepartmentRecord(department, departmentId, true);
      if (!deptRecord) {
        return res.status(400).json({ message: "Valid department is required" });
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      const officer = await User.create({
        name: name.trim(),
        email: cleanEmail,
        password: hashedPassword,
        phone: String(phone).trim(),
        address: String(address).trim(),
        department: deptRecord._id,
        role: "officer",
      });

      if (!deptRecord.headOfficer) {
        deptRecord.headOfficer = officer._id;
        await deptRecord.save();
      }

      await invalidateUserAndDeptCaches();

      return res.status(201).json({
        message: "Officer created successfully",
        officer: {
          _id: officer._id,
          name: officer.name,
          email: officer.email,
          role: officer.role,
          department: deptRecord.departmentName,
        },
      });
    }

    const memExists = inMemoryUsers.some((u) => u.email.toLowerCase() === cleanEmail);
    if (memExists) {
      return res.status(400).json({ message: "User already exists with this email" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const deptName = typeof department === "string" && department.trim() ? department.trim() : "General Department";
    const newOfficer = {
      _id: "officer_" + Date.now(),
      name: name.trim(),
      email: cleanEmail,
      passwordHash: hashedPassword,
      phone: String(phone).trim(),
      address: String(address).trim(),
      department: deptName,
      role: "officer",
    };
    inMemoryUsers.push(newOfficer);

    res.status(201).json({
      message: "Officer created successfully",
      officer: {
        _id: newOfficer._id,
        name: newOfficer.name,
        email: newOfficer.email,
        role: newOfficer.role,
        department: newOfficer.department,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ====================== Announcements & Officer Directives ======================
let inMemoryAnnouncements = [];

const createAnnouncement = async (req, res) => {
  try {
    const {
      title,
      message,
      category,
      priority = "High",
      targetAudience = "all_officers", // 'all_officers' | 'department_officers' | 'citizens'
      targetDepartment,
      targetDepartmentName = "",
      directiveType = "Official Memo",
      deadlineDate,
      targetWard = "All Wards",
    } = req.body;

    if (!title || !title.trim() || !message || !message.trim()) {
      return res.status(400).json({ message: "Title and message are required." });
    }

    let deptId = null;
    let deptName = (targetDepartmentName || "").trim();

    if (targetAudience === "department_officers" && (targetDepartment || targetDepartmentName)) {
      if (getIsConnected()) {
        const queryOr = [];
        if (targetDepartment && String(targetDepartment).match(/^[0-9a-fA-F]{24}$/)) {
          queryOr.push({ _id: targetDepartment });
        }
        if (targetDepartmentName) {
          queryOr.push({ departmentName: new RegExp(`^${targetDepartmentName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i") });
        }
        if (queryOr.length > 0) {
          const dRecord = await Department.findOne({ $or: queryOr });
          if (dRecord) {
            deptId = dRecord._id;
            deptName = dRecord.departmentName;
          }
        }
      }
    }

    if (getIsConnected()) {
      const announcement = await Announcement.create({
        title: title.trim(),
        message: message.trim(),
        category: category || deptName || "Official Notice",
        priority: priority || "High",
        targetAudience,
        targetDepartment: deptId,
        targetDepartmentName: deptName,
        directiveType,
        deadlineDate: deadlineDate || null,
        targetWard,
        createdBy: req.user._id,
      });

      // Dispatch Notifications to target recipients
      try {
        if (targetAudience === "department_officers" && deptId) {
          const officers = await User.find({ role: "officer", department: deptId });
          for (const off of officers) {
            await createNotification({
              userId: off._id,
              message: `📋 [Admin Directive — ${directiveType}]: "${title.trim()}" issued to ${deptName}.`,
              type: "Announcement",
            });
          }
        } else if (targetAudience === "all_officers") {
          const allOfficers = await User.find({ role: "officer" });
          for (const off of allOfficers) {
            await createNotification({
              userId: off._id,
              message: `🏛️ [All-Hands Admin Directive]: "${title.trim()}". ${message.slice(0, 80)}…`,
              type: "Announcement",
            });
          }
        } else if (targetAudience === "citizens") {
          const citizens = await User.find({ role: "client" }).limit(50);
          for (const c of citizens) {
            await createNotification({
              userId: c._id,
              message: `📢 [Public Civic Notice]: ${title.trim()} - ${message.slice(0, 100)}`,
              type: "Announcement",
            });
          }
        }
      } catch (notifErr) {
        console.error("Notice notification dispatch error:", notifErr);
      }

      await invalidateAnnouncementCaches();
      return res.status(201).json(announcement);
    }

    // In-Memory Fallback
    const ann = {
      _id: "ann_" + Date.now(),
      title: title.trim(),
      message: message.trim(),
      category: category || deptName || "Official Notice",
      priority: priority || "High",
      targetAudience,
      targetDepartment: deptId,
      targetDepartmentName: deptName,
      directiveType,
      deadlineDate: deadlineDate || null,
      targetWard,
      createdAt: new Date().toISOString(),
    };
    inMemoryAnnouncements.unshift(ann);

    // In-memory notifications dispatch
    try {
      if (targetAudience === "department_officers" && deptName) {
        const officers = inMemoryUsers.filter(
          (u) => u.role === "officer" && u.department && (
            u.department.toLowerCase().includes(deptName.toLowerCase().split(" ")[0]) ||
            deptName.toLowerCase().includes(u.department.toLowerCase().split(" ")[0])
          )
        );
        for (const off of officers) {
          await createNotification({
            userId: off._id,
            message: `📋 [Admin Directive — ${directiveType}]: "${title.trim()}" issued to ${deptName}.`,
            type: "Announcement",
          });
        }
      } else if (targetAudience === "all_officers") {
        const allOfficers = inMemoryUsers.filter((u) => u.role === "officer");
        for (const off of allOfficers) {
          await createNotification({
            userId: off._id,
            message: `🏛️ [All-Hands Admin Directive]: "${title.trim()}".`,
            type: "Announcement",
          });
        }
      }
    } catch {
      // ignore
    }

    res.status(201).json(ann);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const getAnnouncements = async (req, res) => {
  try {
    const userRole = req.user?.role;
    const userDept =
      typeof req.user?.department === "object"
        ? req.user?.department?.departmentName
        : req.user?.department;
    const audienceQuery = req.query.audience; // optional filter

    if (getIsConnected()) {
      let query = {};

      if (audienceQuery) {
        query.targetAudience = audienceQuery;
      } else if (userRole === "client") {
        // Citizens ONLY see public citizen announcements
        query.$or = [
          { targetAudience: "citizens" },
          { targetAudience: "all" },
          { targetAudience: { $exists: false } },
        ];
      } else if (userRole === "officer") {
        // Officers see:
        // 1. All-hands officer directives
        // 2. Directives specifically for their department
        // 3. Public civic notices
        const officerConditions = [
          { targetAudience: "all_officers" },
          { targetAudience: "all" },
          { targetAudience: "citizens" },
          { targetAudience: { $exists: false } },
        ];
        if (userDept) {
          officerConditions.push({
            targetAudience: "department_officers",
            targetDepartmentName: { $regex: new RegExp(userDept.split(" ")[0], "i") },
          });
        }
        query.$or = officerConditions;
      }
      // Admins (role === 'admin') see ALL announcements & directives without filter!

      const cacheKey = `announcements:admin:${userRole || "anon"}:${userDept || "none"}:${audienceQuery || "all"}`;
      const { data } = await getOrSetCache(cacheKey, 60, async () => {
        return Announcement.find(query).sort({ createdAt: -1 }).lean();
      });
      return res.status(200).json(data);
    }

    // In-memory fallback filtering
    let items = [...inMemoryAnnouncements];
    if (audienceQuery) {
      items = items.filter((a) => a.targetAudience === audienceQuery);
    } else if (userRole === "client") {
      items = items.filter((a) => !a.targetAudience || a.targetAudience === "citizens" || a.targetAudience === "all");
    } else if (userRole === "officer") {
      items = items.filter((a) => {
        if (!a.targetAudience || a.targetAudience === "all_officers" || a.targetAudience === "all" || a.targetAudience === "citizens") return true;
        if (a.targetAudience === "department_officers" && userDept && a.targetDepartmentName) {
          return a.targetDepartmentName.toLowerCase().includes(userDept.toLowerCase().split(" ")[0]) ||
                 userDept.toLowerCase().includes(a.targetDepartmentName.toLowerCase().split(" ")[0]);
        }
        return false;
      });
    }

    res.status(200).json(items);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const updateAnnouncement = async (req, res) => {
  try {
    const { title, message } = req.body;
    if (getIsConnected()) {
      const announcement = await Announcement.findById(req.params.id);
      if (announcement) {
        announcement.title = title || announcement.title;
        announcement.message = message || announcement.message;
        await announcement.save();
        await invalidateAnnouncementCaches();
        return res.status(200).json({ message: "Announcement updated", announcement });
      }
    }

    const item = inMemoryAnnouncements.find((a) => a._id === req.params.id);
    if (item) {
      item.title = title || item.title;
      item.message = message || item.message;
      return res.status(200).json({ message: "Announcement updated", announcement: item });
    }
    res.status(404).json({ message: "Announcement not found" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const deleteAnnouncement = async (req, res) => {
  try {
    if (getIsConnected()) {
      const announcement = await Announcement.findById(req.params.id);
      if (announcement) {
        await announcement.deleteOne();
        await invalidateAnnouncementCaches();
        return res.status(200).json({ message: "Announcement deleted" });
      }
    }

    inMemoryAnnouncements = inMemoryAnnouncements.filter((a) => a._id !== req.params.id);
    res.status(200).json({ message: "Announcement deleted" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ====================== Update Officer (Transfer Department, Suspend, Reset Password) ======================
const updateOfficer = async (req, res) => {
  try {
    const officerId = req.params?.id || req.body?.officerId;
    const { department, departmentId, isSuspended, newPassword, name, phone, address } = req.body;

    if (!officerId) {
      return res.status(400).json({ message: "Officer ID is required" });
    }

    if (getIsConnected()) {
      if (!mongoose.Types.ObjectId.isValid(officerId)) {
        return res.status(404).json({ message: "Officer not found" });
      }
      const officer = await User.findById(officerId);
      if (!officer) return res.status(404).json({ message: "Officer not found" });

      const resolvedDept = await resolveDepartmentRecord(department, departmentId, false);
      if (resolvedDept) {
        officer.department = resolvedDept._id;
      }

      if (typeof isSuspended === "boolean") {
        officer.isSuspended = isSuspended;
      }
      if (newPassword && newPassword.length >= 6) {
        officer.password = await bcrypt.hash(newPassword, 10);
      }
      if (name) officer.name = name.trim();
      if (phone !== undefined) officer.phone = phone.trim();
      if (address !== undefined) officer.address = address.trim();

      await officer.save();
      await invalidateUserAndDeptCaches();
      const updated = await User.findById(officerId).select("-password").populate("department", "departmentName");
      return res.status(200).json({ message: "Officer updated successfully", officer: updated });
    }

    // In-memory fallback
    const mem = inMemoryUsers.find((u) => String(u._id) === String(officerId));
    if (!mem) return res.status(404).json({ message: "Officer not found" });

    if (department) mem.department = department;
    if (typeof isSuspended === "boolean") mem.isSuspended = isSuspended;
    if (newPassword && newPassword.length >= 6) {
      mem.passwordHash = await bcrypt.hash(newPassword, 10);
    }
    if (name) mem.name = name.trim();
    if (phone !== undefined) mem.phone = phone.trim();
    if (address !== undefined) mem.address = address.trim();

    const { passwordHash, ...safeOfficer } = mem;
    res.status(200).json({ message: "Officer updated successfully", officer: safeOfficer });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const deleteOfficer = async (req, res) => {
  try {
    const officerId = req.params?.id;
    if (getIsConnected() && mongoose.Types.ObjectId.isValid(officerId)) {
      const officer = await User.findById(officerId);
      if (officer) {
        await officer.deleteOne();
        await invalidateUserAndDeptCaches();
        return res.status(200).json({ message: "Officer decommissioned successfully" });
      }
    }
    const idx = inMemoryUsers.findIndex((u) => String(u._id) === String(officerId));
    if (idx !== -1) {
      inMemoryUsers.splice(idx, 1);
      return res.status(200).json({ message: "Officer decommissioned successfully" });
    }
    res.status(404).json({ message: "Officer not found" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ====================== Duplicate Detection & Merge Complaints ======================
async function mergePairInMongo(primary, duplicate) {
  if (!primary || !duplicate || String(primary._id) === String(duplicate._id)) {
    return null;
  }

  const primaryCode = primary.complaintNumber || `#GRV-${String(primary._id).slice(-5).toUpperCase()}`;
  const dupCode = duplicate.complaintNumber || `#GRV-${String(duplicate._id).slice(-5).toUpperCase()}`;

  primary.coCitizens = Array.isArray(primary.coCitizens) ? primary.coCitizens : [];
  const primaryOwnerId = String(primary.citizen?._id || primary.citizen || "");

  const addCoCitizen = (cid) => {
    const idStr = String(cid?._id || cid || "");
    if (!idStr || idStr === primaryOwnerId) return;
    if (!primary.coCitizens.some((existing) => String(existing?._id || existing) === idStr)) {
      primary.coCitizens.push(cid?._id || cid);
    }
  };

  if (duplicate.citizen) addCoCitizen(duplicate.citizen);
  if (Array.isArray(duplicate.coCitizens)) {
    duplicate.coCitizens.forEach(addCoCitizen);
  }

  primary.mergedReports = Array.isArray(primary.mergedReports) ? primary.mergedReports : [];
  primary.mergedReports.push({
    originalComplaintNumber: dupCode,
    citizen: duplicate.citizen?._id || duplicate.citizen || null,
    citizenName: duplicate.citizen?.name || "Citizen",
    citizenEmail: duplicate.citizen?.email || "",
    title: duplicate.title,
    description: duplicate.description,
    submittedAt: duplicate.createdAt || new Date(),
  });
  if (Array.isArray(duplicate.mergedReports) && duplicate.mergedReports.length > 0) {
    primary.mergedReports.push(...duplicate.mergedReports);
  }

  primary.timeline = Array.isArray(primary.timeline) ? primary.timeline : [];
  primary.timeline.push({
    title: `Merged Duplicate Complaint (${dupCode} → ${primaryCode})`,
    timestamp: new Date(),
    description: `Admin merged duplicate grievance ${dupCode} ("${duplicate.title}") into ${primaryCode}. Both citizens can now track updates under ${primaryCode}.`,
    completed: true,
  });

  // If primary had been held in Under Manual Review solely due to duplicate warning and has an officer, normalize flag
  if (primary.aiValidation?.isPossibleDuplicate) {
    primary.aiValidation.isPossibleDuplicate = false;
  }

  await primary.save();

  duplicate.complaintNumber = primaryCode;
  duplicate.isMerged = true;
  duplicate.mergedInto = primary._id;
  duplicate.isClosed = true;
  duplicate.closedAt = new Date();
  duplicate.timeline = Array.isArray(duplicate.timeline) ? duplicate.timeline : [];
  duplicate.timeline.push({
    title: `Merged into ${primaryCode}`,
    timestamp: new Date(),
    description: `Consolidated with primary grievance ${primaryCode}.`,
    completed: true,
  });
  await duplicate.save();

  const dupCitizenId = duplicate.citizen?._id || duplicate.citizen;
  if (dupCitizenId) {
    await createNotification({
      userId: dupCitizenId,
      message: `Your grievance ${dupCode} ("${duplicate.title}") was merged with matching complaint ${primaryCode}. Track joint resolution under ${primaryCode}.`,
      type: "Complaint",
    });
  }
  const priCitizenId = primary.citizen?._id || primary.citizen;
  if (priCitizenId && String(priCitizenId) !== String(dupCitizenId)) {
    await createNotification({
      userId: priCitizenId,
      message: `A matching citizen grievance (${dupCode}) was merged into your complaint ${primaryCode}.`,
      type: "Complaint",
    });
  }

  await invalidateComplaintCaches(primary._id);
  await invalidateComplaintCaches(duplicate._id);

  return { primaryId: primary._id, primaryCode, mergedCode: dupCode };
}

function mergePairInMemory(primary, duplicate) {
  if (!primary || !duplicate || String(primary._id) === String(duplicate._id)) {
    return null;
  }

  const primaryCode = primary.complaintNumber || `#GRV-${String(primary._id).slice(-5).toUpperCase()}`;
  const dupCode = duplicate.complaintNumber || `#GRV-${String(duplicate._id).slice(-5).toUpperCase()}`;

  primary.coCitizens = Array.isArray(primary.coCitizens) ? primary.coCitizens : [];
  const primaryOwnerId = String(primary.citizen?._id || primary.citizen || "");

  const addCoCitizen = (cit) => {
    if (!cit) return;
    const idStr = String(cit?._id || cit || "");
    if (!idStr || idStr === primaryOwnerId) return;
    if (!primary.coCitizens.some((existing) => String(existing?._id || existing) === idStr)) {
      primary.coCitizens.push(
        typeof cit === "object" ? { _id: cit._id, name: cit.name, email: cit.email } : cit
      );
    }
  };

  addCoCitizen(duplicate.citizen);
  if (Array.isArray(duplicate.coCitizens)) {
    duplicate.coCitizens.forEach(addCoCitizen);
  }

  primary.mergedReports = Array.isArray(primary.mergedReports) ? primary.mergedReports : [];
  primary.mergedReports.push({
    originalComplaintNumber: dupCode,
    citizen: duplicate.citizen?._id || duplicate.citizen || null,
    citizenName: duplicate.citizen?.name || "Citizen",
    citizenEmail: duplicate.citizen?.email || "",
    title: duplicate.title,
    description: duplicate.description,
    submittedAt: duplicate.createdAt || new Date().toISOString(),
  });
  if (Array.isArray(duplicate.mergedReports) && duplicate.mergedReports.length > 0) {
    primary.mergedReports.push(...duplicate.mergedReports);
  }

  primary.timeline = Array.isArray(primary.timeline) ? primary.timeline : [];
  primary.timeline.push({
    title: `Merged Duplicate Complaint (${dupCode} → ${primaryCode})`,
    timestamp: new Date().toISOString(),
    description: `Admin merged duplicate grievance ${dupCode} ("${duplicate.title}") into ${primaryCode}. Both citizens can now track updates under ${primaryCode}.`,
    completed: true,
  });

  if (primary.aiValidation?.isPossibleDuplicate) {
    primary.aiValidation.isPossibleDuplicate = false;
  }

  duplicate.complaintNumber = primaryCode;
  duplicate.isMerged = true;
  duplicate.mergedInto = primary._id;
  duplicate.isClosed = true;
  duplicate.closedAt = new Date().toISOString();
  duplicate.timeline = Array.isArray(duplicate.timeline) ? duplicate.timeline : [];
  duplicate.timeline.push({
    title: `Merged into ${primaryCode}`,
    timestamp: new Date().toISOString(),
    description: `Consolidated with primary grievance ${primaryCode}.`,
    completed: true,
  });

  return { primaryId: primary._id, primaryCode, mergedCode: dupCode };
}

function filterListByOfficerScope(list, user) {
  if (!user || user.role === "admin") return list;
  const userDeptName =
    typeof user.department === "object" ? user.department?.departmentName : user.department;
  if (!userDeptName) return list;
  const officerDivision = getDepartmentDivision({ department: userDeptName });
  return list.filter((c) => getDepartmentDivision(c) === officerDivision);
}

const getDuplicateSuggestions = async (req, res) => {
  try {
    let activeList = [];
    if (getIsConnected()) {
      activeList = await Complaint.find({
        isMerged: { $ne: true },
        isClosed: { $ne: true },
        status: { $nin: ["Closed", "Rejected"] },
      })
        .populate("citizen", "name email")
        .populate("department", "departmentName")
        .sort({ createdAt: 1 })
        .lean();
    } else {
      activeList = inMemoryComplaints.filter(
        (c) => !c.isMerged && !c.isClosed && c.status !== "Closed" && c.status !== "Rejected"
      );
    }

    const scopedList = filterListByOfficerScope(activeList, req.user);
    const groups = findDuplicateGroups(scopedList).map((g) => ({
      primary: {
        _id: g.primary._id,
        complaintNumber: g.primary.complaintNumber,
        title: g.primary.title,
        location: g.primary.location,
        citizenName: g.primary.citizen?.name || "Citizen",
        department: typeof g.primary.department === "object" ? g.primary.department?.departmentName : g.primary.department,
        createdAt: g.primary.createdAt,
      },
      duplicates: g.duplicates.map((d) => ({
        _id: d._id,
        complaintNumber: d.complaintNumber,
        title: d.title,
        location: d.location,
        citizenName: d.citizen?.name || "Citizen",
        createdAt: d.createdAt,
      })),
    }));

    return res.status(200).json({ groups });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const mergeComplaints = async (req, res) => {
  try {
    const { primaryId, duplicateId, autoMerge } = req.body || {};

    if (getIsConnected()) {
      if (autoMerge) {
        const activeList = await Complaint.find({
          isMerged: { $ne: true },
          isClosed: { $ne: true },
          status: { $nin: ["Closed", "Rejected"] },
        })
          .populate("citizen", "name email")
          .populate("department", "departmentName")
          .sort({ createdAt: 1 });

        const scopedList = filterListByOfficerScope(activeList, req.user);
        const groups = findDuplicateGroups(scopedList);
        const merged = [];

        for (const group of groups) {
          for (const dup of group.duplicates) {
            const result = await mergePairInMongo(group.primary, dup);
            if (result) merged.push(result);
          }
        }

        return res.status(200).json({
          message:
            merged.length > 0
              ? `Auto-merged ${merged.length} duplicate complaint${merged.length === 1 ? "" : "s"} under shared tracking IDs.`
              : "No matching duplicate complaints found to merge.",
          mergedCount: merged.length,
          merged,
        });
      }

      if (!primaryId || !duplicateId || String(primaryId) === String(duplicateId)) {
        return res.status(400).json({ message: "Two distinct complaint IDs (primaryId and duplicateId) are required." });
      }
      if (!mongoose.Types.ObjectId.isValid(primaryId) || !mongoose.Types.ObjectId.isValid(duplicateId)) {
        return res.status(400).json({ message: "Invalid complaint ID." });
      }

      const [primary, duplicate] = await Promise.all([
        Complaint.findById(primaryId).populate("citizen", "name email"),
        Complaint.findById(duplicateId).populate("citizen", "name email"),
      ]);

      if (!primary || !duplicate) {
        return res.status(404).json({ message: "One or both complaints were not found." });
      }
      if (primary.isMerged || duplicate.isMerged) {
        return res.status(400).json({ message: "One of the selected complaints has already been merged." });
      }

      const result = await mergePairInMongo(primary, duplicate);
      const populated = await Complaint.findById(primary._id)
        .populate("citizen", "name email")
        .populate({ path: "coCitizens", select: "name email", strictPopulate: false })
        .populate("department", "departmentName")
        .populate("assignedOfficer", "name email");

      return res.status(200).json({
        message: `Merged ${result.mergedCode} into ${result.primaryCode}. Both citizens can now view ${result.primaryCode}.`,
        mergedCount: 1,
        merged: [result],
        complaint: populated,
      });
    }

    // In-memory fallback
    if (autoMerge) {
      const scopedMemList = filterListByOfficerScope(inMemoryComplaints, req.user);
      const groups = findDuplicateGroups(scopedMemList);
      const merged = [];
      for (const group of groups) {
        for (const dup of group.duplicates) {
          const result = mergePairInMemory(group.primary, dup);
          if (result) merged.push(result);
        }
      }
      if (merged.length > 0) {
        persistComplaints();
      }
      return res.status(200).json({
        message:
          merged.length > 0
            ? `Auto-merged ${merged.length} duplicate complaint${merged.length === 1 ? "" : "s"} under shared tracking IDs.`
            : "No matching duplicate complaints found to merge.",
        mergedCount: merged.length,
        merged,
      });
    }

    if (!primaryId || !duplicateId || String(primaryId) === String(duplicateId)) {
      return res.status(400).json({ message: "Two distinct complaint IDs (primaryId and duplicateId) are required." });
    }

    const primary = inMemoryComplaints.find((c) => String(c._id) === String(primaryId));
    const duplicate = inMemoryComplaints.find((c) => String(c._id) === String(duplicateId));
    if (!primary || !duplicate) {
      return res.status(404).json({ message: "One or both complaints were not found." });
    }
    if (primary.isMerged || duplicate.isMerged) {
      return res.status(400).json({ message: "One of the selected complaints has already been merged." });
    }

    const result = mergePairInMemory(primary, duplicate);
    persistComplaints();

    return res.status(200).json({
      message: `Merged ${result.mergedCode} into ${result.primaryCode}. Both citizens can now view ${result.primaryCode}.`,
      mergedCount: 1,
      merged: [result],
      complaint: primary,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message || "Failed to merge complaints." });
  }
};

// ====================== System Settings (Auto-Merge Toggle) ======================
const getAdminSettings = async (req, res) => {
  try {
    const autoMergeEnabled = await getAutoMergeEnabled();
    return res.status(200).json({ autoMergeEnabled });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const updateAdminSettings = async (req, res) => {
  try {
    const { autoMergeEnabled } = req.body || {};
    if (typeof autoMergeEnabled !== "boolean") {
      return res.status(400).json({ message: "autoMergeEnabled boolean is required." });
    }

    const updatedValue = await setAutoMergeEnabled(autoMergeEnabled);
    let mergedCount = 0;

    if (updatedValue) {
      if (getIsConnected()) {
        const activeList = await Complaint.find({
          isMerged: { $ne: true },
          isClosed: { $ne: true },
          status: { $nin: ["Closed", "Rejected"] },
        })
          .populate("citizen", "name email")
          .populate("department", "departmentName")
          .sort({ createdAt: 1 });

        const groups = findDuplicateGroups(activeList);
        for (const group of groups) {
          for (const dup of group.duplicates) {
            const result = await mergePairInMongo(group.primary, dup);
            if (result) mergedCount++;
          }
        }
      } else {
        const groups = findDuplicateGroups(inMemoryComplaints);
        for (const group of groups) {
          for (const dup of group.duplicates) {
            const result = mergePairInMemory(group.primary, dup);
            if (result) mergedCount++;
          }
        }
        if (mergedCount > 0) persistComplaints();
      }
    }

    return res.status(200).json({
      autoMergeEnabled: updatedValue,
      mergedCount,
      message: updatedValue
        ? mergedCount > 0
          ? `Auto-Merge enabled. Merged ${mergedCount} existing duplicate complaint${mergedCount === 1 ? "" : "s"}.`
          : "Auto-Merge enabled for incoming duplicate complaints."
        : "Auto-Merge disabled. Officers will review and merge duplicates manually.",
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

module.exports = {
  getAdminStats,
  assignOfficer,
  getAllComplaints,
  getDuplicateSuggestions,
  mergeComplaints,
  getAdminSettings,
  updateAdminSettings,
  getAllUsers,
  createOfficer,
  updateOfficer,
  deleteOfficer,
  createAnnouncement,
  getAnnouncements,
  updateAnnouncement,
  deleteAnnouncement,
};
