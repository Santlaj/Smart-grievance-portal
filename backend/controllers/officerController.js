const Complaint = require("../models/Complaint");
const User = require("../models/User");
const Department = require("../models/Department");
const mongoose = require("mongoose");
const { getIsConnected } = require("../config/db");
const { inMemoryComplaints, persistComplaints } = require("../lib/inMemoryStore");
const { createNotification } = require("./notificationController");
const { assertOwnedUpload, isStorageKey } = require("../lib/cloudinaryStorage");
const { getOrSetCache, invalidateComplaintCaches, invalidateUserAndDeptCaches } = require("../lib/redisCache");
const { translateText } = require("../utils/translationService");
const { autoBlockCitizenIfEligible } = require("../utils/citizenActivity");

// Helper to resolve Department model ID for a department name or keyword
async function resolveDepartment(deptName) {
  if (!deptName) deptName = "Other/Unclear";

  const cleanName = deptName.trim();
  // 1. Exact or loose substring regex match
  let record = await Department.findOne({
    departmentName: { $regex: new RegExp(cleanName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") },
  });

  if (!record) {
    // 2. Keyword fallback matching canonical department names
    let search = null;
    if (/road|pothole|footpath|asphalt|crater/i.test(cleanName)) search = /road/i;
    else if (/water|leak|pipeline|drain|sewer|jal/i.test(cleanName)) search = /water/i;
    else if (/garbage|trash|sanitation|waste|swachh/i.test(cleanName)) search = /sanitat/i;
    else if (/electric|power|light|wire|pole/i.test(cleanName)) search = /electr/i;
    else if (/safety|hazard|danger|collapse/i.test(cleanName)) search = /safety/i;

    if (search) {
      record = await Department.findOne({ departmentName: search });
    }
  }

  if (!record) {
    record = await Department.create({
      departmentName: cleanName === "Other/Unclear" ? "Other Civic Issue" : cleanName,
      description: `${cleanName} Civic Redressal Queue`,
    });
  }

  return record;
}

// Helper to collect all Department ObjectIds matching an officer's division
async function getOfficerDivisionDepartmentIds(officer) {
  if (!officer?.department) return [];
  const deptIds = [officer.department];

  const deptRecord = await Department.findById(officer.department);
  const deptTitle = deptRecord?.departmentName || "";

  let searchRegex = null;
  if (/road|infra|pothole|asphalt/i.test(deptTitle)) searchRegex = /road/i;
  else if (/water|drain|pipeline|jal/i.test(deptTitle)) searchRegex = /water/i;
  else if (/sanitat|waste|garbage/i.test(deptTitle)) searchRegex = /sanitat/i;
  else if (/electr|power|light/i.test(deptTitle)) searchRegex = /electr/i;
  else if (/safety|hazard|danger/i.test(deptTitle)) searchRegex = /safety/i;

  if (searchRegex) {
    const matching = await Department.find({ departmentName: searchRegex }).select("_id");
    matching.forEach((m) => {
      if (!deptIds.some((id) => String(id) === String(m._id))) {
        deptIds.push(m._id);
      }
    });
  }

  return deptIds;
}

// ====================== Get Active Department & Assigned Complaints ======================
const getAssignedComplaints = async (req, res) => {
  try {
    const isSupervisorOrAdmin = req.user.role === "admin";

    if (getIsConnected()) {
      const officer = isSupervisorOrAdmin ? null : await User.findById(req.user._id).select("department").lean();
      const cacheKey = `officer:assigned:${req.user.role}:${req.user._id}:${officer?.department || "none"}`;

      const { data } = await getOrSetCache(cacheKey, 45, async () => {
        let query = {
          isMerged: { $ne: true },
          isClosed: { $ne: true },
          status: { $nin: ["Closed", "Rejected"] },
        };

        if (!isSupervisorOrAdmin) {
          const divisionDeptIds = await getOfficerDivisionDepartmentIds(officer);
          query.$or = [
            { department: { $in: divisionDeptIds } },
            { assignedOfficer: req.user._id },
          ];
        }

        return Complaint.find(query)
          .populate("citizen", "name email")
          .populate({ path: "coCitizens", select: "name email", strictPopulate: false })
          .populate("department", "departmentName")
          .populate("assignedOfficer", "name email")
          .sort({ createdAt: -1 })
          .lean();
      });

      return res.status(200).json(data);
    }

    // In-memory fallback
    const officerId = String(req.user._id);
    const officerEmail = String(req.user.email || "").toLowerCase();
    const officerDept = req.user.department;
    const assigned = inMemoryComplaints.filter((c) => {
      if (c.isMerged || c.isClosed || c.status === "Closed" || c.status === "Rejected") return false;
      if (isSupervisorOrAdmin) return true;

      const assignedId = String(c.assignedOfficer?._id || c.assignedOfficer || "");
      const assignedEmail = String(c.assignedOfficer?.email || "").toLowerCase();
      if (assignedId && (assignedId === officerId || assignedEmail === officerEmail)) {
        return true;
      }

      const cDeptName = typeof c.department === "object" ? c.department?.departmentName : c.department;
      if (officerDept && cDeptName) {
        const d1 = String(cDeptName).toLowerCase();
        const d2 = String(officerDept).toLowerCase();
        if (d1.includes(d2.split(" ")[0]) || d2.includes(d1.split(" ")[0])) {
          return true;
        }
      }
      return assignedId === officerId;
    });

    res.status(200).json(assigned);
  } catch (error) {
    console.error("Get Assigned Complaints Error:", error);
    res.status(500).json({ message: error.message });
  }
};

// ====================== Get Closed History / Resolved Archive ======================
const getClosedHistory = async (req, res) => {
  try {
    const isSupervisorOrAdmin = req.user.role === "admin";

    if (getIsConnected()) {
      const officer = isSupervisorOrAdmin ? null : await User.findById(req.user._id).select("department").lean();
      const cacheKey = `officer:closed:${req.user.role}:${officer?.department || req.user._id}`;

      const { data } = await getOrSetCache(cacheKey, 45, async () => {
        let query = {
          isMerged: { $ne: true },
          $or: [{ isClosed: true }, { status: "Closed" }, { status: "Rejected" }],
        };

        if (!isSupervisorOrAdmin) {
          const divisionDeptIds = await getOfficerDivisionDepartmentIds(officer);
          query.$and = [
            { isMerged: { $ne: true } },
            { $or: [{ isClosed: true }, { status: "Closed" }, { status: "Rejected" }] },
            {
              $or: [
                { department: { $in: divisionDeptIds } },
                { assignedOfficer: req.user._id },
              ],
            },
          ];
          delete query.$or;
          delete query.isMerged;
        }

        return Complaint.find(query)
          .populate("citizen", "name email")
          .populate({ path: "coCitizens", select: "name email", strictPopulate: false })
          .populate("department", "departmentName")
          .populate("assignedOfficer", "name email")
          .sort({ closedAt: -1, updatedAt: -1 })
          .lean();
      });

      return res.status(200).json(data);
    }

    const officerId = String(req.user._id);
    const officerDept = req.user.department;
    const closed = inMemoryComplaints.filter((c) => {
      if (c.isMerged || (!c.isClosed && c.status !== "Closed" && c.status !== "Rejected")) return false;
      if (isSupervisorOrAdmin) return true;
      const cDeptName = typeof c.department === "object" ? c.department?.departmentName : c.department;
      if (officerDept) {
        return (
          cDeptName &&
          (cDeptName.toLowerCase().includes(officerDept.toLowerCase().split(" ")[0]) ||
            officerDept.toLowerCase().includes(cDeptName.toLowerCase().split(" ")[0]))
        );
      }
      return String(c.assignedOfficer?._id || c.assignedOfficer) === officerId;
    });
    res.status(200).json(closed);
  } catch (error) {
    console.error("Get Closed History Error:", error);
    res.status(500).json({ message: error.message });
  }
};

// ====================== Update Complaint Status & Officer AI Review Actions ======================
const updateComplaintStatus = async (req, res) => {
  try {
    const {
      status,
      remarks,
      resolutionImage,
      aiAction,          // 'confirm' | 'correct_category' | 'request_info' | 'mark_duplicate' | 'reject' | 'resolve'
      correctedCategory,
      correctedDepartment,
      rejectionReason,
      infoRequestReason,
      duplicateNote,
    } = req.body;

    if (resolutionImage && isStorageKey(resolutionImage)) {
      await assertOwnedUpload({
        userId: req.user._id,
        role: req.user.role,
        key: resolutionImage,
        purpose: "resolution",
      });
    } else if (resolutionImage && process.env.NODE_ENV === "production") {
      return res.status(400).json({ message: "Upload resolution images through the evidence upload endpoint." });
    }

    if (getIsConnected() && mongoose.Types.ObjectId.isValid(req.params.id)) {
      const complaint = await Complaint.findById(req.params.id)
        .populate("department", "departmentName")
        .populate("assignedOfficer", "name email");

      if (complaint) {
        if (req.user.role !== "admin") {
          const officer = await User.findById(req.user._id).select("department");
          const assignedOfficerId = complaint.assignedOfficer?._id || complaint.assignedOfficer;
          const complaintDepartmentId = complaint.department?._id || complaint.department;
          const allowedDeptIds = await getOfficerDivisionDepartmentIds(officer);
          const hasDepartmentAccess = allowedDeptIds.some(
            (id) => String(id) === String(complaintDepartmentId)
          );
          if (String(assignedOfficerId || "") !== String(req.user._id) && !hasDepartmentAccess) {
            return res.status(403).json({ message: "You may only update complaints assigned to you or your department." });
          }
        }

        if (complaint.isClosed || complaint.status === "Closed" || complaint.status === "Rejected") {
          return res.status(400).json({ message: "This complaint is already closed and cannot be modified." });
        }

      complaint.timeline = complaint.timeline || [];

      // 1. Handle Officer AI Review Center Actions
      if (aiAction === "confirm") {
        // Confirm complaint authenticity & routing
        complaint.status = "Accepted and Assigned";
        complaint.aiFlag = "Verified & Confirmed by Officer";
        complaint.assignedOfficer = req.user._id;
        if (complaint.aiValidation) {
          complaint.aiValidation.recommendedAction = "Confirmed by Officer";
        }
        complaint.timeline.push({
          title: "Officer Confirmed & Assigned",
          timestamp: new Date().toISOString(),
          description: remarks || `Officer verified AI validation and accepted complaint for field resolution.`,
          completed: true,
        });
      } else if (aiAction === "correct_category") {
        // Correct Category and Re-route Department
        const newCat = (correctedCategory || complaint.category || "General").trim();
        const newDeptName = (correctedDepartment || newCat).trim();
        const newDept = await resolveDepartment(newDeptName);

        complaint.category = newCat;
        complaint.department = newDept._id;
        complaint.status = "Submitted — Awaiting Validation";
        complaint.aiFlag = `Re-routed to ${newDept.departmentName}`;
        complaint.assignedOfficer = null;

        complaint.timeline.push({
          title: `Category Corrected & Re-routed to ${newDept.departmentName}`,
          timestamp: new Date().toISOString(),
          description: remarks || `Officer reclassified category to "${newCat}" and routed complaint to ${newDept.departmentName}.`,
          completed: true,
        });
      } else if (aiAction === "request_info") {
        // Request More Information from citizen
        const reqReason = (infoRequestReason || remarks || "Please provide clearer photographic evidence or more exact location.").trim();
        complaint.status = "Needs More Information";
        complaint.aiFlag = "Needs More Information from Citizen";
        if (!complaint.assignedOfficer) {
          complaint.assignedOfficer = req.user._id;
        }
        complaint.moreInfoRequested = {
          requested: true,
          requestedAt: new Date(),
          reason: reqReason,
          citizenResponse: "",
          respondedAt: null,
        };
        complaint.timeline.push({
          title: "Officer Requested More Information",
          timestamp: new Date().toISOString(),
          description: reqReason,
          completed: false,
        });
      } else if (aiAction === "mark_duplicate") {
        // Mark Possible Duplicate
        const dupNote = (duplicateNote || remarks || "Officer flagged grievance as a possible duplicate complaint for joint review.").trim();
        complaint.status = "Under Manual Review";
        complaint.aiFlag = "Flagged: Potential Duplicate Under Investigation";
        if (complaint.aiValidation) {
          complaint.aiValidation.isPossibleDuplicate = true;
          complaint.aiValidation.warnings = [...(complaint.aiValidation.warnings || []), dupNote];
        }
        complaint.timeline.push({
          title: "Flagged as Possible Duplicate",
          timestamp: new Date().toISOString(),
          description: dupNote,
          completed: false,
        });
      } else if (aiAction === "reject") {
        // Reject with clear reason and close from active queues
        const reason = (rejectionReason || remarks || "Complaint does not meet actionable civic criteria.").trim();
        complaint.status = "Rejected";
        complaint.isClosed = true;
        complaint.closedAt = new Date();
        complaint.rejectionReason = reason;
        complaint.remarks = reason;
        complaint.aiFlag = `Rejected: ${reason}`;
        if (!complaint.assignedOfficer) {
          complaint.assignedOfficer = req.user._id;
        }
        complaint.timeline.push({
          title: "Complaint Rejected & Closed",
          timestamp: new Date().toISOString(),
          description: reason,
          completed: true,
        });
      } else if (status === "Resolved" || aiAction === "resolve") {
        // Resolve Complaint -> prompt citizen satisfaction
        complaint.status = "Resolved";
        if (!complaint.assignedOfficer) {
          complaint.assignedOfficer = req.user._id;
        }
        complaint.resolutionDetails = {
          remarks: (remarks || "Grievance resolved by department personnel.").trim(),
          resolutionImage: resolutionImage || "",
          resolvedAt: new Date(),
          resolvedBy: req.user._id,
        };
        if (resolutionImage) complaint.resolutionImage = resolutionImage;
        if (remarks) complaint.remarks = remarks;

        complaint.timeline.push({
          title: "Work Completed — Awaiting Citizen Confirmation",
          timestamp: new Date().toISOString(),
          description: remarks || "Officer marked work completed and submitted resolution proof. Awaiting citizen satisfaction sign-off.",
          completed: true,
        });
      } else if (status) {
        // Standard status change (e.g. In Progress, Rejected, Needs More Information)
        complaint.status = status;
        if (remarks !== undefined) complaint.remarks = remarks;
        if (resolutionImage) complaint.resolutionImage = resolutionImage;
        if (status === "Rejected") {
          const reason = (rejectionReason || remarks || "Rejected by municipal officer after verification.").trim();
          complaint.rejectionReason = reason;
          complaint.remarks = reason;
          complaint.isClosed = true;
          complaint.closedAt = new Date();
          complaint.aiFlag = `Rejected: ${reason}`;
        } else if (status === "Needs More Information") {
          complaint.moreInfoRequested = {
            requested: true,
            requestedAt: new Date(),
            reason: (infoRequestReason || remarks || "Please provide clearer evidence or location details.").trim(),
          };
        }

        if (!complaint.assignedOfficer) {
          complaint.assignedOfficer = req.user._id;
        }

        complaint.timeline.push({
          title: `Status Updated to "${status}"`,
          timestamp: new Date().toISOString(),
          description:
            status === "Rejected"
              ? complaint.rejectionReason
              : remarks || `Officer status update: ${status}`,
          completed: status === "Resolved" || status === "Rejected",
        });
      }

      // Auto-translate officer remarks into citizen's preferred language
      const effectiveRemarks = remarks || complaint.remarks;
      if (effectiveRemarks && typeof effectiveRemarks === "string" && effectiveRemarks.trim()) {
        const citizenLang = complaint.citizenPreferredLanguage || complaint.originalLanguage || "en";
        if (citizenLang && citizenLang !== "en") {
          try {
            const translatedRemark = await translateText(effectiveRemarks.trim(), citizenLang, "en");
            if (!complaint.remarksTranslations) {
              complaint.remarksTranslations = new Map();
            }
            complaint.remarksTranslations.set(citizenLang, translatedRemark);
          } catch (tErr) {
            console.warn("Auto-translating officer remark failed:", tErr);
          }
        }
      }

      await complaint.save();
      await invalidateComplaintCaches(complaint._id);
      if (aiAction === "correct_category") {
        await invalidateUserAndDeptCaches();
      }
      if (complaint.status === "Rejected" && complaint.citizen) {
        await autoBlockCitizenIfEligible(complaint.citizen._id || complaint.citizen);
      }

      // Notify primary and co-citizens of the update
      const notifyIds = new Set();
      if (complaint.citizen) notifyIds.add(String(complaint.citizen._id || complaint.citizen));
      if (Array.isArray(complaint.coCitizens)) {
        complaint.coCitizens.forEach((co) => {
          if (co) notifyIds.add(String(co._id || co));
        });
      }
      if (notifyIds.size > 0) {
        let notifMsg = `Update on grievance #${complaint.complaintNumber}: Status is now "${complaint.status}".`;
        if (complaint.status === "Resolved") {
          notifMsg = `Grievance #${complaint.complaintNumber} has been marked Resolved. Please confirm your satisfaction to close or reopen.`;
        } else if (complaint.status === "Needs More Information") {
          notifMsg = `ACTION NEEDED: Officer requested more details for grievance #${complaint.complaintNumber}. Reason: ${complaint.moreInfoRequested?.reason}`;
        } else if (complaint.status === "Rejected") {
          notifMsg = `Grievance #${complaint.complaintNumber} was rejected. Reason: ${complaint.rejectionReason}`;
        }

        for (const uid of notifyIds) {
          await createNotification({
            userId: uid,
            message: notifMsg,
            type: "Complaint",
          });
        }
      }

      // Notify target officer & admins when department is re-routed or complaint is escalated/rejected
      if (aiAction === "correct_category" && complaint.assignedOfficer) {
        const targetId = complaint.assignedOfficer._id || complaint.assignedOfficer;
        if (String(targetId) !== String(req.user._id)) {
          await createNotification({
            userId: targetId,
            message: `Transferred grievance #${complaint.complaintNumber} ("${complaint.title}") routed to your department.`,
            type: "Complaint",
          });
        }
      }
      if (req.user.role !== "admin" && ["Under Manual Review", "Rejected"].includes(complaint.status)) {
        const admins = await User.find({ role: "admin" }).select("_id").lean();
        for (const adm of admins) {
          await createNotification({
            userId: adm._id,
            message: `Officer ${req.user.name} updated #${complaint.complaintNumber} to "${complaint.status}".`,
            type: "Complaint",
          });
        }
      }

      const populated = await Complaint.findById(complaint._id)
        .populate("citizen", "name email")
        .populate({ path: "coCitizens", select: "name email", strictPopulate: false })
        .populate("department", "departmentName slaHours slaLabel")
        .populate("assignedOfficer", "name email");

      return res.status(200).json({
        message: "Complaint updated successfully",
        complaint: populated || complaint,
      });
    }
  }

    // In-memory fallback
    const item = inMemoryComplaints.find(
      (c) =>
        String(c._id) === String(req.params.id) ||
        String(c.complaintNumber || "").toLowerCase() === String(req.params.id).toLowerCase()
    );

    if (item) {
      if (req.user.role !== "admin") {
        const offDept =
          typeof req.user.department === "object"
            ? req.user.department?.departmentName
            : req.user.department;
        const itemDept =
          typeof item.department === "object" ? item.department?.departmentName : item.department;
        const assignedOffId = item.assignedOfficer?._id || item.assignedOfficer;
        const sameDept =
          offDept &&
          itemDept &&
          (itemDept.toLowerCase().includes(offDept.toLowerCase().split(" ")[0]) ||
            offDept.toLowerCase().includes(itemDept.toLowerCase().split(" ")[0]));
        if (String(assignedOffId || "") !== String(req.user._id) && !sameDept) {
          return res.status(403).json({ message: "You may only update complaints assigned to you or your department." });
        }
      }

      if (item.isClosed || item.status === "Closed" || item.status === "Rejected") {
        return res.status(400).json({ message: "This complaint is already closed and cannot be modified." });
      }

      if (status) item.status = status;
      if (remarks !== undefined) {
        item.remarks = remarks;
        const citizenLang = item.citizenPreferredLanguage || item.originalLanguage || "en";
        if (citizenLang && citizenLang !== "en") {
          try {
            const translatedRemark = await translateText(remarks.trim(), citizenLang, "en");
            item.remarksTranslations = item.remarksTranslations || {};
            item.remarksTranslations[citizenLang] = translatedRemark;
          } catch {}
        }
      }
      if (resolutionImage) item.resolutionImage = resolutionImage;

      item.timeline = item.timeline || [];

      if (aiAction === "confirm") {
        item.status = "Accepted and Assigned";
        item.aiFlag = "Verified & Confirmed by Officer";
        item.assignedOfficer = { _id: req.user._id, name: req.user.name, email: req.user.email };
        item.timeline.push({
          title: "Officer Confirmed & Assigned",
          timestamp: new Date().toISOString(),
          description: remarks || "Officer verified AI validation and accepted complaint for field resolution.",
          completed: true,
        });
      } else if (aiAction === "correct_category") {
        const newCat = (correctedCategory || item.category || "General").trim();
        const newDeptName = (correctedDepartment || newCat).trim();
        item.category = newCat;
        item.department = { _id: item.department?._id || newDeptName, departmentName: newDeptName };
        item.status = "Submitted — Awaiting Validation";
        item.aiFlag = "Category Corrected & Routed by Officer";
        item.assignedOfficer = null;
        item.timeline.push({
          title: `Re-routed to ${newDeptName}`,
          timestamp: new Date().toISOString(),
          description: `Officer corrected classification to "${newCat}" and routed to ${newDeptName}.`,
          completed: true,
        });
      } else if (aiAction === "mark_duplicate") {
        item.status = "Rejected";
        item.isClosed = true;
        item.closedAt = new Date().toISOString();
        item.rejectionReason = (rejectionReason || remarks || "Marked as duplicate of an existing municipal complaint.").trim();
        item.remarks = item.rejectionReason;
        item.aiFlag = "Duplicate Complaint";
        if (!item.assignedOfficer) {
          item.assignedOfficer = { _id: req.user._id, name: req.user.name, email: req.user.email };
        }
        item.timeline.push({
          title: "Marked as Duplicate & Closed",
          timestamp: new Date().toISOString(),
          description: item.rejectionReason,
          completed: true,
        });
      } else if (aiAction === "reject" || status === "Rejected") {
        item.status = "Rejected";
        item.isClosed = true;
        item.closedAt = new Date().toISOString();
        item.rejectionReason = (rejectionReason || remarks || "Rejected by officer").trim();
        item.remarks = item.rejectionReason;
        item.aiFlag = `Rejected: ${item.rejectionReason}`;
        if (!item.assignedOfficer) {
          item.assignedOfficer = { _id: req.user._id, name: req.user.name, email: req.user.email };
        }
        item.timeline.push({
          title: "Complaint Rejected & Closed",
          timestamp: new Date().toISOString(),
          description: item.rejectionReason,
          completed: true,
        });
      } else if (status === "Resolved" || aiAction === "resolve") {
        item.status = "Resolved";
        if (!item.assignedOfficer) {
          item.assignedOfficer = { _id: req.user._id, name: req.user.name, email: req.user.email };
        }
        item.resolutionDetails = {
          remarks: remarks || "Grievance resolved by department personnel.",
          resolutionImage: resolutionImage || "",
          resolvedAt: new Date().toISOString(),
          resolvedBy: req.user._id,
        };
        item.timeline.push({
          title: "Work Completed — Awaiting Citizen Confirmation",
          timestamp: new Date().toISOString(),
          description: remarks || "Officer marked work completed. Awaiting citizen confirmation.",
          completed: true,
        });
      } else if (status === "Needs More Information" || aiAction === "request_info") {
        item.status = "Needs More Information";
        if (!item.assignedOfficer) {
          item.assignedOfficer = { _id: req.user._id, name: req.user.name, email: req.user.email };
        }
        item.aiFlag = "Needs More Information from Citizen";
        item.moreInfoRequested = {
          requested: true,
          requestedAt: new Date().toISOString(),
          reason: infoRequestReason || remarks || "Please provide clearer photographic evidence or more exact location.",
        };
        item.timeline.push({
          title: "Officer Requested More Information",
          timestamp: new Date().toISOString(),
          description: remarks || "Please provide clearer details.",
          completed: false,
        });
      } else if (status) {
        item.status = status;
        if (!item.assignedOfficer) {
          item.assignedOfficer = { _id: req.user._id, name: req.user.name, email: req.user.email };
        }
        item.timeline.push({
          title: `Status Updated to "${status}"`,
          timestamp: new Date().toISOString(),
          description: remarks || `Officer status update: ${status}`,
          completed: status === "Resolved",
        });
      }

      persistComplaints();
      await invalidateComplaintCaches(item._id);
      if (item.status === "Rejected" && item.citizen) {
        await autoBlockCitizenIfEligible(item.citizen._id || item.citizen);
      }
      const memNotifyIds = new Set();
      if (item.citizen) memNotifyIds.add(String(item.citizen._id || item.citizen));
      if (Array.isArray(item.coCitizens)) {
        item.coCitizens.forEach((co) => {
          if (co) memNotifyIds.add(String(co._id || co));
        });
      }
      for (const uid of memNotifyIds) {
        await createNotification({
          userId: uid,
          message:
            item.status === "Rejected"
              ? `Grievance #${item.complaintNumber} was rejected. Reason: ${item.rejectionReason}`
              : item.status === "Resolved"
              ? `Grievance #${item.complaintNumber} has been marked Resolved. Please confirm your satisfaction to close or reopen.`
              : `Update on grievance #${item.complaintNumber}: Status is now "${item.status}".`,
          type: "Complaint",
        });
      }
      return res.status(200).json({ message: "Complaint updated successfully", complaint: item });
    }

    res.status(404).json({ message: "Complaint not found" });
  } catch (error) {
    console.error("Update Complaint Status Error:", error);
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  getAssignedComplaints,
  getClosedHistory,
  updateComplaintStatus,
};
