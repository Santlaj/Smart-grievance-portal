const mongoose = require("mongoose");
const Complaint = require("../models/Complaint");
const Department = require("../models/Department");
const User = require("../models/User");
const { getIsConnected } = require("../config/db");
const { createNotification } = require("./notificationController");
const { inMemoryUsers } = require("./authController");
const { validateCivicComplaint } = require("../utils/aiComplaintValidator");
const { assertOwnedUpload, getImageDataUrl, isStorageKey } = require("../lib/cloudinaryStorage");
const { getOrSetCache, invalidateComplaintCaches } = require("../lib/redisCache");
const { inMemoryComplaints, persistComplaints } = require("../lib/inMemoryStore");
const { detectLanguage, translateComplaint } = require("../utils/translationService");
const { getAutoMergeEnabled } = require("../lib/systemSettings");
const {
  areSameComplaints,
  findSameUserActiveDuplicate,
} = require("../utils/complaintMerge");

const buildDuplicateActiveResponse = (existing) => {
  const code =
    existing.complaintNumber ||
    `#GRV-${String(existing._id || "").slice(-5).toUpperCase()}`;
  return {
    code: "DUPLICATE_ACTIVE_COMPLAINT",
    message: `You already submitted a matching complaint (${code}, status: "${existing.status}") that is still unresolved. You can submit the same complaint again only after it is resolved.`,
    existingComplaint: {
      _id: existing._id,
      complaintNumber: code,
      title: existing.title,
      status: existing.status,
      location: existing.location,
      createdAt: existing.createdAt,
    },
  };
};
const { autoBlockCitizenIfEligible } = require("../utils/citizenActivity");

// Helper to check citizen ownership matching either user._id or email
const isCitizenMatch = (citizenField, user) => {
  if (!user) return false;
  const userId = String(user._id || "");
  const userEmail = user.email ? user.email.toLowerCase() : "";
  const citizenId = String(citizenField?._id || citizenField || "");
  const citizenEmail = citizenField?.email ? citizenField.email.toLowerCase() : "";
  return (
    (userId && citizenId && userId === citizenId) ||
    (userEmail && citizenEmail && userEmail === citizenEmail)
  );
};

const isComplaintOwnedByCitizen = (complaint, user) => {
  if (!complaint || !user) return false;
  if (isCitizenMatch(complaint.citizen, user)) return true;
  if (Array.isArray(complaint.coCitizens)) {
    return complaint.coCitizens.some((co) => isCitizenMatch(co, user));
  }
  return false;
};

// Helper to resolve Department model ID for a department name or keyword
async function resolveDepartment(deptName) {
  const rawName = (deptName || "").trim();
  const cleanName = !rawName || /^other\/unclear$/i.test(rawName) ? "Other Civic Issue" : rawName;
  const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // 1. Exact case-insensitive match, then loose substring match
  let record = await Department.findOne({
    departmentName: { $regex: new RegExp(`^${escapeRegex(cleanName)}$`, "i") },
  });
  if (!record) {
    record = await Department.findOne({
      departmentName: { $regex: new RegExp(escapeRegex(cleanName), "i") },
    });
  }

  if (!record) {
    // 2. Keyword fallback matching canonical department names
    let search = null;
    if (/road|pothole|footpath|asphalt|crater/i.test(cleanName)) search = /road/i;
    else if (/water|leak|pipeline|drain|sewer|jal/i.test(cleanName)) search = /water/i;
    else if (/garbage|trash|sanitation|waste|swachh/i.test(cleanName)) search = /sanitat/i;
    else if (/electric|power|light|wire|pole|short\s*circuit/i.test(cleanName)) search = /electr/i;
    else if (/safety|hazard|danger|collapse/i.test(cleanName)) search = /safety/i;
    else if (/other|general|misc/i.test(cleanName)) search = /other/i;

    if (search) {
      record = await Department.findOne({ departmentName: search });
    }
  }

  if (!record) {
    try {
      record = await Department.create({
        departmentName: cleanName,
        description: `${cleanName} Civic Redressal Queue`,
      });
    } catch (err) {
      if (err?.code === 11000) {
        record = await Department.findOne({
          departmentName: { $regex: new RegExp(`^${escapeRegex(cleanName)}$`, "i") },
        });
      }
      if (!record) throw err;
    }
  }

  return record;
}

// ====================== Submit Complaint (with Server AI Validation & Routing) ======================
const submitComplaint = async (req, res) => {
  try {
    if (req.user?.isSuspended) {
      return res.status(403).json({
        message: req.user.blockedReason
          ? `Your account has been blocked: ${req.user.blockedReason}`
          : "Your citizen account has been blocked by administration due to excessive fake or invalid complaints.",
      });
    }

    const { title, description, category, department, location, coordinates, priority, image = "" } = req.body;
    const validCoordinates =
      coordinates &&
      typeof coordinates === "object" &&
      Number.isFinite(Number(coordinates.lat)) &&
      Number.isFinite(Number(coordinates.lng)) &&
      Math.abs(Number(coordinates.lat)) <= 90 &&
      Math.abs(Number(coordinates.lng)) <= 180
        ? { lat: Number(coordinates.lat), lng: Number(coordinates.lng) }
        : undefined;

    if (typeof title !== "string" || typeof description !== "string" || !title.trim() || !description.trim()) {
      return res.status(400).json({ message: "Title and description are required." });
    }
    if (typeof image !== "string") {
      return res.status(400).json({ message: "Image must be an uploaded image reference." });
    }
    if (title.length > 200 || description.length > 10000 || (location && (typeof location !== "string" || location.length > 500))) {
      return res.status(400).json({ message: "Complaint fields exceed the allowed length." });
    }

    let imageForAnalysis = image;
    if (req.body.imageKey) {
      await assertOwnedUpload({
        userId: req.user._id,
        role: req.user.role,
        key: req.body.imageKey,
        purpose: "evidence",
      });
      imageForAnalysis = await getImageDataUrl(req.body.imageKey);
    } else if (process.env.NODE_ENV === "production" && typeof image === "string" && image.startsWith("data:image/")) {
      return res.status(400).json({ message: "Upload complaint images through the evidence upload endpoint." });
    } else if (isStorageKey(image)) {
      return res.status(400).json({ message: "Submit the uploaded image using the imageKey field." });
    }
    const storedImage = req.body.imageKey || image;

    if (getIsConnected()) {
      // 1. Run real server-side AI validation (authenticity, text classification, image relevance, political/non-civic filter)
      // Cross-user duplicate warnings are suppressed so different citizens are not notified about another user's report.
      const aiValidation = await validateCivicComplaint(
        { title, description, category, department, location, coordinates: validCoordinates, image: imageForAnalysis },
        Complaint,
        { citizenId: req.user._id, suppressCrossUserDuplicateWarning: true }
      );

      // 2. Resolve target department based on AI recommendation or requested department
      const aiDept = aiValidation.recommendedDepartment;
      const targetDeptName =
        aiDept && aiDept !== "Other/Unclear"
          ? aiDept
          : department || category || "Other Civic Issue";
      const departmentRecord = await resolveDepartment(targetDeptName);

      // 2b. Enforce per-user unresolved duplicate complaint limit (ONLY blocks the same citizen until resolved)
      const candidatePreview = {
        _id: "pending_new",
        title: title.trim(),
        description: description.trim(),
        category: aiValidation.detectedCategory || category || "General",
        department: departmentRecord,
        location: location || "Not specified",
        coordinates: validCoordinates,
        evidenceAnalysis: aiValidation.evidenceAnalysis,
        imageClassification: aiValidation.imageClassification || null,
      };

      const ownUnresolved = await Complaint.find({
        isMerged: { $ne: true },
        isClosed: { $ne: true },
        status: { $nin: ["Resolved", "RESOLVED_AWAITING_FEEDBACK", "Closed", "Rejected"] },
        $or: [
          { citizen: req.user._id },
          { coCitizens: req.user._id },
          { "mergedReports.citizen": req.user._id },
        ],
      })
        .populate("department", "departmentName")
        .sort({ createdAt: -1 })
        .lean();

      const sameUserDup = findSameUserActiveDuplicate(ownUnresolved, req.user._id, candidatePreview);
      if (sameUserDup) {
        return res.status(409).json(buildDuplicateActiveResponse(sameUserDup));
      }

      // 3. Do not auto-assign a specific officer at submission time (multiple officers may cover different sectors).
      // Instead, queue the complaint in the department and notify active officers in matching department divisions.
      let matchingDeptIds = [departmentRecord._id];
      const dTitle = departmentRecord.departmentName || "";
      let officerSearchRegex = null;
      if (/road|infra|pothole/i.test(dTitle)) officerSearchRegex = /road/i;
      else if (/water|drain|pipeline/i.test(dTitle)) officerSearchRegex = /water/i;
      else if (/sanitat|waste|garbage/i.test(dTitle)) officerSearchRegex = /sanitat/i;
      else if (/electr|power/i.test(dTitle)) officerSearchRegex = /electr/i;
      else if (/safety|hazard/i.test(dTitle)) officerSearchRegex = /safety/i;

      if (officerSearchRegex) {
        const matchingDepts = await Department.find({ departmentName: officerSearchRegex }).select("_id");
        if (matchingDepts.length > 0) {
          matchingDeptIds = matchingDepts.map((d) => d._id);
        }
      }

      const departmentOfficers = await User.find({
        role: "officer",
        department: { $in: matchingDeptIds },
        isActive: { $ne: false },
      }).select("_id name email");

      // 4. Initial status derived from AI validation workflow rules without pre-assigning an officer:
      // Valid -> Submitted — Awaiting Validation (queued for an officer in the department to accept)
      // Low confidence / Flagged / Possible Duplicate -> Under Manual Review
      // Vague/Missing info -> Needs More Information
      let initialStatus = aiValidation.status || "Submitted — Awaiting Validation";
      if (initialStatus === "Accepted and Assigned") {
        initialStatus = "Submitted — Awaiting Validation";
      }

      const complaintNumber = `GRV${Math.floor(100 + Math.random() * 900)}`;

      // Auto-Merge if enabled in Admin Dashboard settings
      if (await getAutoMergeEnabled()) {
        const activeCandidates = await Complaint.find({
          isMerged: { $ne: true },
          isClosed: { $ne: true },
          status: { $nin: ["Closed", "Rejected"] },
        })
          .populate("citizen", "name email")
          .populate("department", "departmentName")
          .sort({ createdAt: 1 });

        const duplicateCandidate = {
          _id: "pending_new",
          title: title.trim(),
          description: description.trim(),
          category: aiValidation.detectedCategory || category || "General",
          department: departmentRecord,
          location: location || "Not specified",
          coordinates: validCoordinates,
          evidenceAnalysis: aiValidation.evidenceAnalysis,
          imageClassification: aiValidation.imageClassification || null,
        };

        const existingMatch = activeCandidates.find((c) => areSameComplaints(c, duplicateCandidate));
        if (existingMatch) {
          const primaryCode = existingMatch.complaintNumber || `#GRV-${String(existingMatch._id).slice(-5).toUpperCase()}`;
          let incomingCode = complaintNumber;
          while (incomingCode === primaryCode) {
            incomingCode = `GRV${Math.floor(100 + Math.random() * 900)}`;
          }

          existingMatch.coCitizens = Array.isArray(existingMatch.coCitizens) ? existingMatch.coCitizens : [];
          const primaryOwnerId = String(existingMatch.citizen?._id || existingMatch.citizen || "");
          if (
            String(req.user._id) !== primaryOwnerId &&
            !existingMatch.coCitizens.some((co) => String(co?._id || co) === String(req.user._id))
          ) {
            existingMatch.coCitizens.push(req.user._id);
          }

          existingMatch.mergedReports = Array.isArray(existingMatch.mergedReports) ? existingMatch.mergedReports : [];
          existingMatch.mergedReports.push({
            originalComplaintNumber: incomingCode,
            citizen: req.user._id,
            citizenName: req.user.name || "Citizen",
            citizenEmail: req.user.email || "",
            title: title.trim(),
            description: description.trim(),
            submittedAt: new Date(),
          });

          existingMatch.timeline = Array.isArray(existingMatch.timeline) ? existingMatch.timeline : [];
          existingMatch.timeline.push({
            title: `Auto-Merged ${incomingCode} with ${primaryCode}`,
            timestamp: new Date(),
            description: `${req.user.name || "A citizen"} submitted matching grievance ${incomingCode} ("${title.trim()}"). Auto-merged with ${primaryCode}.`,
            completed: true,
          });

          await existingMatch.save();
          await invalidateComplaintCaches(existingMatch._id);

          await createNotification({
            userId: req.user._id,
            message: `Your grievance #${incomingCode} ("${title.trim()}") was submitted with status "${existingMatch.status}". Routed to ${departmentRecord.departmentName}.`,
            type: "Complaint",
          });
          if (existingMatch.assignedOfficer) {
            await createNotification({
              userId: existingMatch.assignedOfficer,
              message: `New citizen grievance ${incomingCode} matched and was auto-merged with ${primaryCode}.`,
              type: "Complaint",
            });
          }

          const populatedMatch = await Complaint.findById(existingMatch._id)
            .populate("citizen", "name email")
            .populate({ path: "coCitizens", select: "name email", strictPopulate: false })
            .populate("department", "departmentName slaHours slaLabel")
            .populate("assignedOfficer", "name email");

          const responsePayload = populatedMatch
            ? typeof populatedMatch.toObject === "function"
              ? populatedMatch.toObject()
              : populatedMatch
            : existingMatch;

          return res.status(201).json({
            ...responsePayload,
            autoMergedFrom: incomingCode,
            autoMergedInto: primaryCode,
          });
        }
      }

      // Multilingual script detection & automated English translation pipeline
      const detectedLanguage = detectLanguage(`${title} ${description}`);
      const citizenPreferredLang = req.body.language || req.user?.preferredLanguage || detectedLanguage || "en";
      let translatedTitle = title.trim();
      let translatedDescription = description.trim();
      let translationStatus = "original";
      const translationsMap = new Map();

      if (detectedLanguage !== "en") {
        try {
          const tRes = await translateComplaint(
            { title: title.trim(), description: description.trim(), originalLanguage: detectedLanguage },
            "en"
          );
          translatedTitle = tRes.translatedTitle || title.trim();
          translatedDescription = tRes.translatedDescription || description.trim();
          translationStatus = "translated";
          translationsMap.set("en", {
            title: translatedTitle,
            description: translatedDescription,
          });
        } catch (tErr) {
          console.warn("Complaint auto-translation failed:", tErr);
          translationStatus = "failed";
        }
      }

      const complaint = await Complaint.create({
        complaintNumber,
        title: title.trim(),
        description: description.trim(),
        originalLanguage: detectedLanguage,
        citizenPreferredLanguage: citizenPreferredLang,
        translatedTitle,
        translatedDescription,
        translations: translationsMap,
        translationStatus,
        remarksTranslations: new Map(),
        category: aiValidation.detectedCategory || category || "General",
        department: departmentRecord._id,
        assignedOfficer: null,
        location: location || "Not specified",
        ...(validCoordinates ? { coordinates: validCoordinates } : {}),
        priority: aiValidation.priority || "Medium",
        image: storedImage,
        evidenceAnalysis: aiValidation.evidenceAnalysis,
        imageClassification: aiValidation.imageClassification || null,
        citizen: req.user._id,
        status: initialStatus,
        isClosed: false,
        aiFlag: aiValidation.warnings?.length > 0 ? aiValidation.warnings[0] : "Verified Civic Complaint",
        authenticityScore: aiValidation.authenticityScore ?? 0,
        aiValidation,
        analysisReasons: aiValidation.warnings || [],
        timeline: [
          {
            title: "Complaint Submitted",
            timestamp: new Date().toISOString(),
            description: `Citizen submitted grievance. Initial AI triage completed.`,
            completed: true,
          },
          {
            title: `AI Classification & Validation (${aiValidation.classificationConfidence}% Confidence)`,
            timestamp: new Date().toISOString(),
            description: `Categorized under "${aiValidation.detectedCategory}". Recommended department: "${departmentRecord.departmentName}". ${aiValidation.explanation}`,
            completed: true,
          },
          ...(initialStatus === "Needs More Information"
            ? [
                {
                  title: "Action Required: Citizen Details Needed",
                  timestamp: new Date().toISOString(),
                  description: aiValidation.explanation || "Complaint lacks sufficient details to initiate action.",
                  completed: false,
                },
              ]
            : initialStatus === "Under Manual Review"
            ? [
                {
                  title: "Queued for Manual Officer Review",
                  timestamp: new Date().toISOString(),
                  description: `Sent to ${departmentRecord.departmentName} manual verification queue. ${aiValidation.explanation || ""}`.trim(),
                  completed: false,
                },
              ]
            : [
                {
                  title: `Queued in ${departmentRecord.departmentName}`,
                  timestamp: new Date().toISOString(),
                  description: `Sent to ${departmentRecord.departmentName} queue for officer acceptance.`,
                  completed: false,
                },
              ]),
        ],
      });

      // Notify citizen of submission and current status
      await createNotification({
        userId: req.user._id,
        message: `Your grievance #${complaint.complaintNumber} ("${complaint.title}") was submitted with status "${complaint.status}". Routed to ${departmentRecord.departmentName}.`,
        type: "Complaint",
      });

      // Notify officers in the matching department division that a new complaint awaits acceptance
      for (const officer of departmentOfficers) {
        await createNotification({
          userId: officer._id,
          message: `New grievance queued: #${complaint.complaintNumber} ("${complaint.title}") under ${departmentRecord.departmentName}.`,
          type: "Complaint",
        });
      }

      // Notify admins when a Critical complaint or Manual Review escalation arrives
      if (complaint.priority === "Critical" || complaint.status === "Under Manual Review") {
        const admins = await User.find({ role: "admin" }).select("_id").lean();
        for (const adm of admins) {
          await createNotification({
            userId: adm._id,
            message: `[${complaint.priority}] Grievance #${complaint.complaintNumber} ("${complaint.title}") routed to ${departmentRecord.departmentName} (${complaint.status}).`,
            type: "Complaint",
          });
        }
      }

      await invalidateComplaintCaches(complaint._id);
      const autoBlockResult = await autoBlockCitizenIfEligible(req.user?._id);
      const populated = await Complaint.findById(complaint._id)
        .populate("citizen", "name email")
        .populate("department", "departmentName slaHours slaLabel")
        .populate("assignedOfficer", "name email");
      const out = populated ? populated.toObject() : { ...complaint.toObject() };
      if (autoBlockResult?.blocked) {
        out.autoBlockedAccount = true;
        out.autoBlockedReason = autoBlockResult.reason;
      }
      return res.status(201).json(out);
    }

    // In-memory fallback
    const aiValidation = await validateCivicComplaint(
      { title, description, category, department, location, coordinates: validCoordinates, image: imageForAnalysis },
      inMemoryComplaints,
      { citizenId: req.user._id, suppressCrossUserDuplicateWarning: true }
    );

    const targetDeptName = aiValidation.recommendedDepartment || department || category || "Roads & Infrastructure";
    let matchedDeptName = "Other Civic Issue";
    if (/road|pothole|footpath/i.test(targetDeptName)) matchedDeptName = "Roads & Infrastructure";
    else if (/water|leak|pipeline|drain/i.test(targetDeptName)) matchedDeptName = "Water Supply Department";
    else if (/garbage|trash|sanitation|waste/i.test(targetDeptName)) matchedDeptName = "Sanitation Department";
    else if (/electric|power|light|wire/i.test(targetDeptName)) matchedDeptName = "Electricity Department";
    else if (/safety|hazard|danger|collapse/i.test(targetDeptName)) matchedDeptName = "Public Safety Department";

    const initialStatus =
      aiValidation.status && aiValidation.status !== "Accepted and Assigned"
        ? aiValidation.status
        : "Submitted — Awaiting Validation";

    const inMemDetectedLang = detectLanguage(`${title} ${description}`);
    const inMemCitizenLang = req.body.language || req.user?.preferredLanguage || inMemDetectedLang || "en";
    let inMemTransTitle = title.trim();
    let inMemTransDesc = description.trim();
    let inMemTransStatus = "original";
    const inMemTranslations = {};

    if (inMemDetectedLang !== "en") {
      try {
        const inMemTRes = await translateComplaint(
          { title: title.trim(), description: description.trim(), originalLanguage: inMemDetectedLang },
          "en"
        );
        inMemTransTitle = inMemTRes.translatedTitle || title.trim();
        inMemTransDesc = inMemTRes.translatedDescription || description.trim();
        inMemTransStatus = "translated";
        inMemTranslations.en = {
          title: inMemTransTitle,
          description: inMemTransDesc,
        };
      } catch (err) {
        inMemTransStatus = "failed";
      }
    }

    const newComplaint = {
      _id: "comp_" + Date.now(),
      complaintNumber: `GRV${Math.floor(100 + Math.random() * 900)}`,
      title: title.trim(),
      description: description.trim(),
      originalLanguage: inMemDetectedLang,
      citizenPreferredLanguage: inMemCitizenLang,
      translatedTitle: inMemTransTitle,
      translatedDescription: inMemTransDesc,
      translations: inMemTranslations,
      translationStatus: inMemTransStatus,
      remarksTranslations: {},
      category: aiValidation.detectedCategory || category || "General",
      department: {
        _id: "dept_" + matchedDeptName.toLowerCase().replace(/[^a-z0-9]/g, "_"),
        departmentName: matchedDeptName,
      },
      citizen: { _id: req.user._id, name: req.user.name, email: req.user.email },
      assignedOfficer: null,
      location: location || "Not specified",
      ...(validCoordinates ? { coordinates: validCoordinates } : {}),
      priority: aiValidation.priority || "Medium",
      status: initialStatus,
      isClosed: false,
      image: storedImage,
      evidenceAnalysis: aiValidation.evidenceAnalysis,
      imageClassification: aiValidation.imageClassification || null,
      aiFlag: aiValidation.warnings?.length > 0 ? aiValidation.warnings[0] : "Verified Civic Complaint",
      authenticityScore: aiValidation.authenticityScore || 90,
      aiValidation,
      analysisReasons: aiValidation.warnings || [],
      timeline: [
        {
          title: "Complaint Submitted",
          timestamp: new Date().toISOString(),
          description: "Citizen submitted grievance. Initial AI triage completed.",
          completed: true,
        },
        {
          title: `AI Classification & Validation (${aiValidation.classificationConfidence}% Confidence)`,
          timestamp: new Date().toISOString(),
          description: `Categorized under "${aiValidation.detectedCategory}". Recommended department: "${matchedDeptName}". ${aiValidation.explanation}`,
          completed: true,
        },
        ...(initialStatus === "Needs More Information"
          ? [
              {
                title: "Action Required: Citizen Details Needed",
                timestamp: new Date().toISOString(),
                description: aiValidation.explanation || "Complaint lacks sufficient details to initiate action.",
                completed: false,
              },
            ]
          : [
              {
                title: `Queued in ${matchedDeptName}`,
                timestamp: new Date().toISOString(),
                description: `Sent to ${matchedDeptName} queue for officer acceptance.`,
                completed: false,
              },
            ]),
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const sameUserMemDup = findSameUserActiveDuplicate(
      inMemoryComplaints,
      req.user._id,
      newComplaint
    );
    if (sameUserMemDup) {
      return res.status(409).json(buildDuplicateActiveResponse(sameUserMemDup));
    }

    if (await getAutoMergeEnabled()) {
      const existingMemMatch = inMemoryComplaints.find(
        (c) =>
          !c.isMerged &&
          !c.isClosed &&
          c.status !== "Closed" &&
          c.status !== "Rejected" &&
          areSameComplaints(c, newComplaint)
      );

      if (existingMemMatch) {
        const primaryCode =
          existingMemMatch.complaintNumber || `#GRV-${String(existingMemMatch._id).slice(-5).toUpperCase()}`;
        let incomingCode = newComplaint.complaintNumber;
        while (incomingCode === primaryCode) {
          incomingCode = `GRV${Math.floor(100 + Math.random() * 900)}`;
        }

        existingMemMatch.coCitizens = Array.isArray(existingMemMatch.coCitizens) ? existingMemMatch.coCitizens : [];
        const primaryOwnerId = String(existingMemMatch.citizen?._id || existingMemMatch.citizen || "");
        if (
          String(req.user._id) !== primaryOwnerId &&
          !existingMemMatch.coCitizens.some((co) => String(co?._id || co) === String(req.user._id))
        ) {
          existingMemMatch.coCitizens.push({
            _id: req.user._id,
            name: req.user.name,
            email: req.user.email,
          });
        }

        existingMemMatch.mergedReports = Array.isArray(existingMemMatch.mergedReports)
          ? existingMemMatch.mergedReports
          : [];
        existingMemMatch.mergedReports.push({
          originalComplaintNumber: incomingCode,
          citizen: req.user._id,
          citizenName: req.user.name || "Citizen",
          citizenEmail: req.user.email || "",
          title: newComplaint.title,
          description: newComplaint.description,
          submittedAt: new Date().toISOString(),
        });

        existingMemMatch.timeline = Array.isArray(existingMemMatch.timeline) ? existingMemMatch.timeline : [];
        existingMemMatch.timeline.push({
          title: `Auto-Merged ${incomingCode} with ${primaryCode}`,
          timestamp: new Date().toISOString(),
          description: `${req.user.name || "A citizen"} submitted matching grievance ${incomingCode} ("${newComplaint.title}"). Auto-merged with ${primaryCode}.`,
          completed: true,
        });

        persistComplaints();
        await createNotification({
          userId: req.user._id,
          message: `Your grievance #${incomingCode} ("${newComplaint.title}") was submitted with status "${existingMemMatch.status}". Routed to ${matchedDeptName}.`,
          type: "Complaint",
        });

        return res.status(201).json({
          ...existingMemMatch,
          autoMergedFrom: incomingCode,
          autoMergedInto: primaryCode,
        });
      }
    }

    inMemoryComplaints.unshift(newComplaint);
    persistComplaints();
    await invalidateComplaintCaches(newComplaint._id);
    const memAutoBlock = await autoBlockCitizenIfEligible(req.user?._id);
    if (memAutoBlock?.blocked) {
      return res.status(201).json({
        ...newComplaint,
        autoBlockedAccount: true,
        autoBlockedReason: memAutoBlock.reason,
      });
    }
    return res.status(201).json(newComplaint);
  } catch (error) {
    console.error("Submit Complaint Error:", error);
    res.status(500).json({ message: error.message || "Failed to submit complaint" });
  }
};

// ====================== Get Citizen Complaints (Active vs Closed History) ======================
const getMyComplaints = async (req, res) => {
  try {
    const { history, all } = req.query;

    if (getIsConnected()) {
      const cacheKey = `complaints:my:${req.user._id}:${history === "true"}:${all === "true"}`;
      const { data } = await getOrSetCache(cacheKey, 45, async () => {
        const andConditions = [
          { isMerged: { $ne: true } },
          { $or: [{ citizen: req.user._id }, { coCitizens: req.user._id }] },
        ];

        if (history === "true") {
          andConditions.push({
            $or: [{ isClosed: true }, { status: "Closed" }, { status: "Rejected" }],
          });
        } else if (all !== "true") {
          andConditions.push({
            $or: [
              { isClosed: { $ne: true }, status: { $ne: "Closed" } },
              { status: "Rejected" },
            ],
          });
        }

        return Complaint.find({ $and: andConditions })
          .populate("citizen", "name email")
          .populate({ path: "coCitizens", select: "name email", strictPopulate: false })
          .populate("department", "departmentName")
          .populate("assignedOfficer", "name email")
          .sort({ createdAt: -1 })
          .lean();
      });

      return res.status(200).json(data);
    }

    let myItems = inMemoryComplaints.filter(
      (c) => !c.isMerged && isComplaintOwnedByCitizen(c, req.user)
    );

    if (history === "true") {
      myItems = myItems.filter(
        (c) => c.isClosed === true || c.status === "Closed" || c.status === "Rejected"
      );
    } else if (all !== "true") {
      myItems = myItems.filter(
        (c) => (c.isClosed !== true && c.status !== "Closed") || c.status === "Rejected"
      );
    }

    myItems.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    res.status(200).json(myItems);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ====================== Get Complaint By ID ======================
const getComplaintById = async (req, res) => {
  try {
    let complaint = null;
    if (getIsConnected() && mongoose.Types.ObjectId.isValid(req.params.id)) {
      const { data } = await getOrSetCache(`complaint:${req.params.id}`, 45, async () => {
        let doc = await Complaint.findById(req.params.id)
          .populate("citizen", "name email")
          .populate({ path: "coCitizens", select: "name email", strictPopulate: false })
          .populate("department", "departmentName slaHours slaLabel")
          .populate("assignedOfficer", "name email")
          .lean();
        if (doc && doc.isMerged && doc.mergedInto) {
          const primaryDoc = await Complaint.findById(doc.mergedInto)
            .populate("citizen", "name email")
            .populate({ path: "coCitizens", select: "name email", strictPopulate: false })
            .populate("department", "departmentName slaHours slaLabel")
            .populate("assignedOfficer", "name email")
            .lean();
          if (primaryDoc) doc = primaryDoc;
        }
        return doc;
      });
      complaint = data;
    } else {
      complaint = inMemoryComplaints.find(
        (c) => String(c._id) === String(req.params.id) || (!c.isMerged && String(c.complaintNumber || "").toLowerCase() === String(req.params.id).toLowerCase())
      );
      if (complaint && complaint.isMerged && complaint.mergedInto) {
        const primaryMem = inMemoryComplaints.find((c) => String(c._id) === String(complaint.mergedInto));
        if (primaryMem) complaint = primaryMem;
      }
    }

    if (!complaint) {
      return res.status(404).json({ message: "Complaint not found" });
    }

    // Role-based authorization: officers & admins can view assigned / permitted;
    // Citizens can view complaints they filed or co-filed (via merged duplicates).
    const isOfficer = req.user.role === "officer" || req.user.role === "admin";
    if (!isOfficer && !isComplaintOwnedByCitizen(complaint, req.user)) {
      return res.status(403).json({
        message: "Access denied. Citizens can only view complaints they are authorized to access.",
      });
    }

    return res.status(200).json(complaint);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ====================== Citizen Confirm Resolution & Satisfaction (Close vs Reopen) ======================
const confirmSatisfaction = async (req, res) => {
  try {
    const { id } = req.params;
    const { satisfied, feedbackRating, feedbackComment, reopenReason } = req.body;

    if (satisfied === undefined || satisfied === null) {
      return res.status(400).json({ message: "Please specify whether you are satisfied with the resolution." });
    }

    const isSatisfied = Boolean(satisfied);

    let complaint = null;
    if (getIsConnected() && mongoose.Types.ObjectId.isValid(id)) {
      complaint = await Complaint.findById(id);
    }

    if (complaint) {
      if (!isComplaintOwnedByCitizen(complaint, req.user)) {
        return res.status(403).json({ message: "Unauthorized: You can only confirm satisfaction for your own complaints." });
      }

      complaint.timeline = complaint.timeline || [];

      if (isSatisfied) {
        // Satisfied -> Mark Closed, archive record, remove from active dashboard
        complaint.status = "Closed";
        complaint.isClosed = true;
        complaint.closedAt = new Date();
        complaint.citizenSatisfaction = {
          confirmed: true,
          satisfied: true,
          feedbackRating: Number(feedbackRating) || 5,
          feedbackComment: (feedbackComment || "").trim(),
          confirmedAt: new Date(),
        };

        if (feedbackRating) {
          complaint.feedback = {
            rating: Number(feedbackRating) || 5,
            comment: (feedbackComment || "").trim(),
            submittedAt: new Date(),
          };
        }

        complaint.timeline.push({
          title: `Citizen Satisfied — Complaint Officially Closed (${Number(feedbackRating) || 5} Stars)`,
          timestamp: new Date().toISOString(),
          description: feedbackComment
            ? `Citizen confirmed resolution satisfaction: "${feedbackComment.trim()}". Grievance has been archived into Closed History.`
            : "Citizen confirmed satisfactory resolution. Grievance closed and archived.",
          completed: true,
        });

        await complaint.save();

        if (complaint.assignedOfficer) {
          await createNotification({
            userId: complaint.assignedOfficer,
            message: `Citizen confirmed satisfaction for grievance #${complaint.complaintNumber}. Status is now CLOSED.`,
            type: "Complaint",
          });
        }

        await invalidateComplaintCaches(complaint._id);
        const populated = await Complaint.findById(complaint._id)
          .populate("citizen", "name email")
          .populate("department", "departmentName slaHours slaLabel")
          .populate("assignedOfficer", "name email");

        return res.status(200).json({
          message: "Satisfaction confirmed. Grievance successfully closed and moved to Complaint History.",
          complaint: populated || complaint,
        });
      } else {
        // Not satisfied -> Reopen grievance, return to department active queue
        if (!reopenReason && !feedbackComment) {
          return res.status(400).json({ message: "Please provide a reason why you are not satisfied so the officer can address it." });
        }

        const reasonText = (reopenReason || feedbackComment || "").trim();

        complaint.status = "Reopened";
        complaint.isClosed = false;
        complaint.closedAt = null;
        complaint.reopenedAt = new Date();
        complaint.reopenReason = reasonText;
        complaint.citizenSatisfaction = {
          confirmed: true,
          satisfied: false,
          feedbackRating: Number(feedbackRating) || 1,
          feedbackComment: reasonText,
          confirmedAt: new Date(),
        };

        complaint.timeline.push({
          title: "Grievance Reopened by Citizen — Unsatisfied with Resolution",
          timestamp: new Date().toISOString(),
          description: `Citizen noted: "${reasonText}". Complaint returned to active department queue for rectification.`,
          completed: false,
        });

        await complaint.save();

        if (complaint.assignedOfficer) {
          await createNotification({
            userId: complaint.assignedOfficer,
            message: `ACTION REQUIRED: Grievance #${complaint.complaintNumber} was REOPENED by citizen. Reason: ${reasonText}`,
            type: "Complaint",
          });
        }

        const admins = await User.find({ role: "admin" }).select("_id").lean();
        for (const adm of admins) {
          await createNotification({
            userId: adm._id,
            message: `ESCALATION: Grievance #${complaint.complaintNumber} ("${complaint.title}") was reopened by citizen. Reason: ${reasonText}`,
            type: "Complaint",
          });
        }

        await invalidateComplaintCaches(complaint._id);
        const populated = await Complaint.findById(complaint._id)
          .populate("citizen", "name email")
          .populate("department", "departmentName slaHours slaLabel")
          .populate("assignedOfficer", "name email");

        return res.status(200).json({
          message: "Grievance reopened and returned to active department queue for further action.",
          complaint: populated || complaint,
        });
      }
    }

    // In-memory fallback
    const item = inMemoryComplaints.find((c) => String(c._id) === String(id));
    if (!item) return res.status(404).json({ message: "Complaint not found." });
    if (!isComplaintOwnedByCitizen(item, req.user)) {
      return res.status(403).json({ message: "Unauthorized: You can only confirm satisfaction for your own complaints." });
    }

    if (isSatisfied) {
      item.status = "Closed";
      item.isClosed = true;
      item.closedAt = new Date().toISOString();
      item.citizenSatisfaction = {
        confirmed: true,
        satisfied: true,
        feedbackRating: Number(feedbackRating) || 5,
        feedbackComment: (feedbackComment || "").trim(),
        confirmedAt: new Date().toISOString(),
      };
      item.feedback = {
        rating: Number(feedbackRating) || 5,
        comment: (feedbackComment || "").trim(),
        submittedAt: new Date().toISOString(),
      };
      item.timeline = item.timeline || [];
      item.timeline.push({
        title: "Citizen Satisfied — Complaint Officially Closed",
        timestamp: new Date().toISOString(),
        description: "Citizen confirmed satisfaction.",
        completed: true,
      });
      persistComplaints();
      return res.status(200).json({ message: "Complaint closed successfully.", complaint: item });
    } else {
      const reasonText = (reopenReason || feedbackComment || "Reopened by citizen").trim();
      item.status = "Reopened";
      item.isClosed = false;
      item.reopenedAt = new Date().toISOString();
      item.reopenReason = reasonText;
      item.timeline = item.timeline || [];
      item.timeline.push({
        title: "Grievance Reopened by Citizen",
        timestamp: new Date().toISOString(),
        description: reasonText,
        completed: false,
      });
      persistComplaints();
      return res.status(200).json({ message: "Complaint reopened successfully.", complaint: item });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ====================== Citizen Provide More Information ======================
const provideMoreInfo = async (req, res) => {
  try {
    const { id } = req.params;
    const { additionalDetails, image } = req.body;

    if (!additionalDetails || !additionalDetails.trim()) {
      return res.status(400).json({ message: "Please provide the requested details." });
    }

    if (image && isStorageKey(image)) {
      await assertOwnedUpload({
        userId: req.user._id,
        role: req.user.role,
        key: image,
        purpose: "evidence",
      });
    } else if (image && process.env.NODE_ENV === "production") {
      return res.status(400).json({ message: "Upload evidence images through the evidence upload endpoint." });
    }

    let complaint = null;
    if (getIsConnected() && mongoose.Types.ObjectId.isValid(id)) {
      complaint = await Complaint.findById(id);
    }

    if (complaint) {
      if (!isComplaintOwnedByCitizen(complaint, req.user)) {
        return res.status(403).json({ message: "Unauthorized." });
      }

      complaint.description = `${complaint.description}\n\n[Citizen Additional Information]: ${additionalDetails.trim()}`;
      if (image) complaint.image = image;

      // Status moves from Needs More Information to Under Manual Review
      complaint.status = "Under Manual Review";
      complaint.moreInfoRequested = complaint.moreInfoRequested || {};
      complaint.moreInfoRequested.citizenResponse = additionalDetails.trim();
      complaint.moreInfoRequested.respondedAt = new Date();

      complaint.timeline = complaint.timeline || [];
      complaint.timeline.push({
        title: "Additional Information Provided by Citizen",
        timestamp: new Date().toISOString(),
        description: `Citizen details: "${additionalDetails.trim()}". Queued for officer re-verification.`,
        completed: true,
      });

      await complaint.save();

      if (complaint.assignedOfficer) {
        await createNotification({
          userId: complaint.assignedOfficer,
          message: `Citizen provided required details for grievance #${complaint.complaintNumber}. Now awaiting your review.`,
          type: "Complaint",
        });
      }

      await invalidateComplaintCaches(complaint._id);
      const populated = await Complaint.findById(complaint._id)
        .populate("citizen", "name email")
        .populate("department", "departmentName slaHours slaLabel")
        .populate("assignedOfficer", "name email");

      return res.status(200).json({ message: "Information submitted successfully. Status updated to Under Manual Review.", complaint: populated || complaint });
    }

    const item = inMemoryComplaints.find((c) => String(c._id) === String(id));
    if (item) {
      if (!isComplaintOwnedByCitizen(item, req.user)) {
        return res.status(403).json({ message: "Unauthorized." });
      }
      item.description = `${item.description}\n\n[Citizen Additional Information]: ${additionalDetails.trim()}`;
      item.status = "Under Manual Review";
      item.moreInfoRequested = {
        ...(item.moreInfoRequested || {}),
        requested: false,
        citizenResponse: additionalDetails.trim(),
        respondedAt: new Date().toISOString(),
      };
      item.timeline = item.timeline || [];
      item.timeline.push({
        title: "Additional Information Provided by Citizen",
        timestamp: new Date().toISOString(),
        description: additionalDetails.trim(),
        completed: true,
      });
      persistComplaints();
      return res.status(200).json({ message: "Information submitted.", complaint: item });
    }

    res.status(404).json({ message: "Complaint not found." });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ====================== Delete Complaint ======================
const deleteComplaint = async (req, res) => {
  try {
    let complaint = null;
    if (getIsConnected() && mongoose.Types.ObjectId.isValid(req.params.id)) {
      complaint = await Complaint.findById(req.params.id);
    }

    if (complaint) {
      if (!isCitizenMatch(complaint.citizen, req.user)) {
        return res.status(403).json({ message: "Unauthorized to delete this complaint." });
      }
      if (complaint.isClosed || complaint.status === "Closed") {
        return res.status(400).json({ message: "Closed complaints are preserved in official archive and cannot be deleted." });
      }
      await complaint.deleteOne();
      await invalidateComplaintCaches(req.params.id);
      return res.status(200).json({ message: "Complaint deleted successfully" });
    }

    const complaintItem = inMemoryComplaints.find((c) => String(c._id) === String(req.params.id));
    if (!complaintItem) return res.status(404).json({ message: "Complaint not found" });
    if (!isCitizenMatch(complaintItem.citizen, req.user)) {
      return res.status(403).json({ message: "Unauthorized to delete this complaint." });
    }
    if (complaintItem.isClosed || complaintItem.status === "Closed") {
      return res.status(400).json({ message: "Closed complaints are preserved in official archive and cannot be deleted." });
    }
    const delIdx = inMemoryComplaints.findIndex((c) => String(c._id) === String(req.params.id));
    if (delIdx !== -1) {
      inMemoryComplaints.splice(delIdx, 1);
      persistComplaints();
    }
    return res.status(200).json({ message: "Complaint deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ====================== Submit Citizen Feedback & Star Rating ======================
const submitFeedback = async (req, res) => {
  try {
    const { rating, comment } = req.body;
    const parsedRating = Number(rating);
    if (!parsedRating || parsedRating < 1 || parsedRating > 5) {
      return res.status(400).json({ message: "Rating must be between 1 and 5 stars" });
    }

    let complaint = null;
    if (getIsConnected() && mongoose.Types.ObjectId.isValid(req.params.id)) {
      complaint = await Complaint.findById(req.params.id);
    }

    if (complaint) {
      if (!isComplaintOwnedByCitizen(complaint, req.user)) {
        return res.status(403).json({ message: "Unauthorized to submit feedback on this complaint" });
      }

      complaint.feedback = {
        rating: parsedRating,
        comment: comment ? comment.trim() : "",
        submittedAt: new Date(),
      };

      complaint.timeline = complaint.timeline || [];
      complaint.timeline.push({
        title: `Citizen Feedback Submitted (${parsedRating} / 5 Stars)`,
        timestamp: new Date().toISOString(),
        description: comment ? `Citizen review: "${comment.trim()}"` : `Rated ${parsedRating} stars by citizen.`,
        completed: true,
      });

      await complaint.save();

      if (complaint.assignedOfficer) {
        await createNotification({
          userId: complaint.assignedOfficer,
          message: `Citizen submitted a ${parsedRating}-star rating for grievance #${complaint.complaintNumber}.`,
          type: "Complaint",
        });
      }

      await invalidateComplaintCaches(complaint._id);

      return res.status(200).json({ message: "Citizen rating submitted successfully", feedback: complaint.feedback });
    }

    const item = inMemoryComplaints.find((c) => String(c._id) === String(req.params.id));
    if (item) {
      if (!isComplaintOwnedByCitizen(item, req.user)) {
        return res.status(403).json({ message: "Unauthorized to submit feedback on this complaint" });
      }
      item.feedback = {
        rating: parsedRating,
        comment: comment ? comment.trim() : "",
        submittedAt: new Date().toISOString(),
      };
      item.timeline = item.timeline || [];
      item.timeline.push({
        title: `Citizen Feedback Submitted (${parsedRating} / 5 Stars)`,
        timestamp: new Date().toISOString(),
        description: comment ? `Citizen review: "${comment.trim()}"` : `Rated ${parsedRating} stars by citizen.`,
        completed: true,
      });
      persistComplaints();
      return res.status(200).json({ message: "Citizen rating submitted successfully", feedback: item.feedback });
    }

    res.status(404).json({ message: "Complaint not found" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ====================== Re-open Grievance ======================
const reopenComplaint = async (req, res) => {
  try {
    const { reason } = req.body;
    if (!reason || !reason.trim()) {
      return res.status(400).json({ message: "Please specify the reason for re-opening this grievance" });
    }

    let complaint = null;
    if (getIsConnected() && mongoose.Types.ObjectId.isValid(req.params.id)) {
      complaint = await Complaint.findById(req.params.id);
    }

    if (complaint) {
      if (!isComplaintOwnedByCitizen(complaint, req.user)) {
        return res.status(403).json({ message: "Unauthorized to re-open this complaint" });
      }

      complaint.status = "Reopened";
      complaint.isClosed = false;
      complaint.closedAt = null;
      complaint.reopenedAt = new Date();
      complaint.reopenReason = reason.trim();
      complaint.aiFlag = "Re-opened by Citizen: Re-investigation Needed";

      complaint.timeline = complaint.timeline || [];
      complaint.timeline.push({
        title: "Grievance Re-opened by Citizen",
        timestamp: new Date().toISOString(),
        description: `Citizen requested re-examination: "${reason.trim()}". Status reverted to active department queue.`,
        completed: false,
      });

      await complaint.save();

      if (complaint.assignedOfficer) {
        await createNotification({
          userId: complaint.assignedOfficer,
          message: `URGENT: Grievance #${complaint.complaintNumber} has been re-opened by citizen. Reason: ${reason.trim()}`,
          type: "Complaint",
        });
      }

      await invalidateComplaintCaches(complaint._id);
      const populated = await Complaint.findById(complaint._id)
        .populate("citizen", "name email")
        .populate("department", "departmentName slaHours slaLabel")
        .populate("assignedOfficer", "name email");

      return res.status(200).json({ message: "Grievance re-opened successfully", complaint: populated || complaint });
    }

    const item = inMemoryComplaints.find((c) => String(c._id) === String(req.params.id));
    if (item) {
      if (!isComplaintOwnedByCitizen(item, req.user)) {
        return res.status(403).json({ message: "Unauthorized to re-open this complaint" });
      }
      item.status = "Reopened";
      item.isClosed = false;
      item.reopenedAt = new Date().toISOString();
      item.reopenReason = reason.trim();
      item.aiFlag = "Re-opened by Citizen: Re-investigation Needed";
      item.timeline = item.timeline || [];
      item.timeline.push({
        title: "Grievance Re-opened by Citizen",
        timestamp: new Date().toISOString(),
        description: `Citizen requested re-examination: "${reason.trim()}"`,
        completed: false,
      });
      persistComplaints();
      return res.status(200).json({ message: "Grievance re-opened successfully", complaint: item });
    }

    res.status(404).json({ message: "Complaint not found" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  submitComplaint,
  getMyComplaints,
  getComplaintById,
  deleteComplaint,
  submitFeedback,
  reopenComplaint,
  confirmSatisfaction,
  provideMoreInfo,
  inMemoryComplaints,
};
