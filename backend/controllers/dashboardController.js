const Complaint = require("../models/Complaint");
const User = require("../models/User");
const Department = require("../models/Department");
const { getIsConnected } = require("../config/db");
const { getOrSetCache } = require("../lib/redisCache");
const { inMemoryComplaints } = require("./complaintController");
const { inMemoryUsers } = require("./authController");
const { inMemoryDepartments } = require("./departmentController");

// Citizen Dashboard
const citizenDashboard = async (req, res) => {
  try {
    const citizenId = req.user._id;

    if (getIsConnected()) {
      const { data } = await getOrSetCache(`dashboard:citizen:${citizenId}`, 45, async () => {
        const ownerScope = {
          isMerged: { $ne: true },
          $or: [{ citizen: citizenId }, { coCitizens: citizenId }],
        };
        const activeFilter = {
          ...ownerScope,
          isClosed: { $ne: true },
          status: { $ne: "Closed" },
        };

        const [
          totalActiveComplaints,
          pending,
          assigned,
          resolvedAwaitingConfirm,
          closedCount,
          rejectedCount,
        ] = await Promise.all([
          Complaint.countDocuments(activeFilter),
          Complaint.countDocuments({
            ...activeFilter,
            status: { $in: ["Pending", "Submitted — Awaiting Validation", "Needs More Information", "Under Manual Review"] },
          }),
          Complaint.countDocuments({
            ...activeFilter,
            status: { $in: ["Assigned", "Accepted and Assigned", "In Progress", "Reopened"] },
          }),
          Complaint.countDocuments({
            ...activeFilter,
            status: { $in: ["Resolved", "RESOLVED_AWAITING_FEEDBACK"] },
          }),
          Complaint.countDocuments({
            $and: [
              ownerScope,
              { $or: [{ isClosed: true }, { status: "Closed" }] },
            ],
          }),
          Complaint.countDocuments({
            ...ownerScope,
            status: "Rejected",
          }),
        ]);

        return {
          totalComplaints: totalActiveComplaints,
          pending,
          assigned,
          resolved: resolvedAwaitingConfirm,
          closed: closedCount,
          rejected: rejectedCount,
        };
      });

      return res.json(data);
    }

    // Dynamic calculation from session complaints
    const myComplaints = inMemoryComplaints.filter((c) => {
      if (c.isMerged) return false;
      if (String(c.citizen?._id || c.citizen) === String(citizenId)) return true;
      return Array.isArray(c.coCitizens) && c.coCitizens.some((co) => String(co?._id || co) === String(citizenId));
    });
    const active = myComplaints.filter((c) => !c.isClosed && c.status !== "Closed");

    res.json({
      totalComplaints: active.length,
      pending: active.filter((c) => ["Pending", "Submitted — Awaiting Validation", "Needs More Information", "Under Manual Review"].includes(c.status)).length,
      assigned: active.filter((c) => ["Assigned", "Accepted and Assigned", "In Progress", "Reopened"].includes(c.status)).length,
      resolved: active.filter((c) => ["Resolved", "RESOLVED_AWAITING_FEEDBACK"].includes(c.status)).length,
      closed: myComplaints.filter((c) => c.isClosed || c.status === "Closed").length,
      rejected: myComplaints.filter((c) => c.status === "Rejected").length,
    });
  } catch (error) {
    res.json({
      totalComplaints: 0,
      pending: 0,
      assigned: 0,
      resolved: 0,
      closed: 0,
      rejected: 0,
    });
  }
};

// Officer Dashboard
const officerDashboard = async (req, res) => {
  try {
    const officerId = req.user._id;

    if (getIsConnected()) {
      const { data } = await getOrSetCache(`dashboard:officer:${req.user.role}:${officerId}`, 45, async () => {
        const officer = await User.findById(officerId);
        const isSupervisorOrAdmin = req.user.role === "admin";

        let query = {
          isMerged: { $ne: true },
          isClosed: { $ne: true },
          status: { $ne: "Closed" },
        };

        if (!isSupervisorOrAdmin) {
          const conditions = [{ assignedOfficer: officerId }];
          if (officer?.department) {
            conditions.push({ department: officer.department });
          }
          query.$and = [{ $or: conditions }];
        }

        let closedQuery = {
          isMerged: { $ne: true },
          $or: [{ isClosed: true }, { status: "Closed" }],
        };
        if (!isSupervisorOrAdmin) {
          const conditions = [{ assignedOfficer: officerId }];
          if (officer?.department) conditions.push({ department: officer.department });
          closedQuery.$and = [{ $or: conditions }];
        }

        const [totalActiveAssigned, pending, inProgress, resolved, closed] = await Promise.all([
          Complaint.countDocuments(query),
          Complaint.countDocuments({
            ...query,
            status: { $in: ["Pending", "Submitted — Awaiting Validation", "Needs More Information", "Under Manual Review"] },
          }),
          Complaint.countDocuments({
            ...query,
            status: { $in: ["Assigned", "Accepted and Assigned", "In Progress", "Reopened"] },
          }),
          Complaint.countDocuments({
            ...query,
            status: { $in: ["Resolved", "RESOLVED_AWAITING_FEEDBACK"] },
          }),
          Complaint.countDocuments(closedQuery),
        ]);

        return {
          assigned: totalActiveAssigned,
          totalComplaints: totalActiveAssigned,
          pending,
          inProgress,
          resolved,
          closed,
        };
      });

      return res.json(data);
    }

    // In-memory
    const officer = inMemoryUsers.find((u) => String(u._id) === String(officerId)) || req.user;
    const offDeptName = typeof officer?.department === "object"
      ? officer?.department?.departmentName
      : officer?.department;
    const isScopedMatch = (c) => {
      if (String(c.assignedOfficer?._id || c.assignedOfficer) === String(officerId)) return true;
      if (officer?.role === "admin") return true;
      const cDept = typeof c.department === "object" ? c.department?.departmentName : c.department;
      if (!c.assignedOfficer && offDeptName && cDept) {
        const a = offDeptName.toLowerCase().split(" ")[0];
        const b = cDept.toLowerCase().split(" ")[0];
        return cDept.toLowerCase().includes(a) || offDeptName.toLowerCase().includes(b);
      }
      return false;
    };

    const assignedComplaints = inMemoryComplaints.filter((c) => {
      if (c.isMerged || c.isClosed || c.status === "Closed") return false;
      return isScopedMatch(c);
    });
    const closedComplaintsCount = inMemoryComplaints.filter(
      (c) => !c.isMerged && (c.isClosed || c.status === "Closed") && isScopedMatch(c)
    ).length;

    const resolved = assignedComplaints.filter((c) => ["Resolved", "RESOLVED_AWAITING_FEEDBACK"].includes(c.status)).length;
    const inProgress = assignedComplaints.filter((c) => ["In Progress", "Accepted and Assigned", "Reopened"].includes(c.status)).length;
    const pending = assignedComplaints.filter((c) => ["Pending", "Submitted — Awaiting Validation", "Under Manual Review", "Needs More Information"].includes(c.status)).length;

    res.json({
      assigned: assignedComplaints.length,
      totalComplaints: assignedComplaints.length,
      pending,
      inProgress,
      resolved,
      closed: closedComplaintsCount,
    });
  } catch (error) {
    res.json({
      assigned: 0,
      totalComplaints: 0,
      pending: 0,
      inProgress: 0,
      resolved: 0,
      closed: 0,
    });
  }
};

// Admin Dashboard
const adminDashboard = async (req, res) => {
  try {
    if (getIsConnected()) {
      const { data } = await getOrSetCache("dashboard:admin", 45, async () => {
        const [totalUsers, totalComplaints, closedComplaints, departments, resolved, pending, officers] =
          await Promise.all([
            User.countDocuments(),
            Complaint.countDocuments({
              isMerged: { $ne: true },
              isClosed: { $ne: true },
              status: { $ne: "Closed" },
            }),
            Complaint.countDocuments({
              isMerged: { $ne: true },
              $or: [{ isClosed: true }, { status: "Closed" }],
            }),
            Department.countDocuments(),
            Complaint.countDocuments({
              isMerged: { $ne: true },
              status: { $in: ["Resolved", "RESOLVED_AWAITING_FEEDBACK"] },
              isClosed: { $ne: true },
            }),
            Complaint.countDocuments({
              isMerged: { $ne: true },
              status: { $in: ["Pending", "Submitted — Awaiting Validation", "Needs More Information", "Under Manual Review"] },
              isClosed: { $ne: true },
            }),
            User.countDocuments({ role: "officer" }),
          ]);

        return {
          totalUsers,
          totalComplaints,
          closedComplaints,
          departments,
          resolved,
          pending,
          officers,
        };
      });

      return res.json(data);
    }

    const active = inMemoryComplaints.filter((c) => !c.isMerged && !c.isClosed && c.status !== "Closed");

    res.json({
      totalUsers: inMemoryUsers.length,
      totalComplaints: active.length,
      closedComplaints: inMemoryComplaints.filter((c) => !c.isMerged && (c.isClosed || c.status === "Closed")).length,
      departments: (inMemoryDepartments || []).length,
      resolved: active.filter((c) => ["Resolved", "RESOLVED_AWAITING_FEEDBACK"].includes(c.status)).length,
      pending: active.filter((c) => ["Pending", "Submitted — Awaiting Validation", "Needs More Information", "Under Manual Review"].includes(c.status)).length,
      officers: inMemoryUsers.filter((u) => u.role === "officer").length,
    });
  } catch (error) {
    res.json({
      totalUsers: 0,
      totalComplaints: 0,
      closedComplaints: 0,
      departments: 0,
      resolved: 0,
      pending: 0,
      officers: 0,
    });
  }
};

module.exports = {
  citizenDashboard,
  officerDashboard,
  adminDashboard,
};
