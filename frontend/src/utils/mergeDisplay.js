/**
 * Extracts merged complaint IDs, contributor citizens, and formatted display labels for a complaint record.
 */
export function getMergedComplaintInfo(complaint) {
  if (!complaint) {
    return {
      primaryId: "",
      mergedIds: [],
      reports: [],
      contributors: [],
      hasMerged: false,
      totalCount: 1,
      badgeLabel: "",
    };
  }

  const primaryId =
    complaint.complaintNumber ||
    (complaint._id ? `#GRV-${String(complaint._id).slice(-5).toUpperCase()}` : "");

  const reports = Array.isArray(complaint.mergedReports) ? complaint.mergedReports : [];
  const coCitizens = Array.isArray(complaint.coCitizens) ? complaint.coCitizens : [];
  const coCount = coCitizens.length;
  const totalCount = Math.max(1 + reports.length, 1 + coCount);
  const hasMerged = reports.length > 0 || coCount > 0;

  const mergedIds = [
    ...new Set(
      reports
        .map((r) => String(r?.originalComplaintNumber || "").trim())
        .filter((id) => id && id !== primaryId)
    ),
  ];

  const contributors = [];
  if (hasMerged) {
    contributors.push({
      isPrimary: true,
      complaintId: primaryId,
      citizenName: complaint.citizen?.name || "Primary Citizen",
      citizenEmail: complaint.citizen?.email || "",
      title: complaint.title || "",
    });

    const seenCitizenKeys = new Set();
    if (complaint.citizen?._id) seenCitizenKeys.add(String(complaint.citizen._id));
    if (complaint.citizen?.email) seenCitizenKeys.add(complaint.citizen.email.toLowerCase());

    reports.forEach((rep) => {
      const repCid = rep?.citizen?._id || rep?.citizen;
      if (repCid) seenCitizenKeys.add(String(repCid));
      if (rep?.citizenEmail) seenCitizenKeys.add(String(rep.citizenEmail).toLowerCase());

      const repOrigId = String(rep?.originalComplaintNumber || "").trim();
      contributors.push({
        isPrimary: false,
        complaintId: repOrigId && repOrigId !== primaryId ? repOrigId : "Auto-Merged",
        citizenName: rep?.citizenName || rep?.citizen?.name || "Citizen",
        citizenEmail: rep?.citizenEmail || rep?.citizen?.email || "",
        title: rep?.title || complaint.title || "",
      });
    });

    coCitizens.forEach((co) => {
      const coId = co && typeof co === "object" ? co._id : co;
      const coEmail = co && typeof co === "object" ? co.email : "";
      const coName = co && typeof co === "object" ? co.name : "";
      if ((coId && seenCitizenKeys.has(String(coId))) || (coEmail && seenCitizenKeys.has(coEmail.toLowerCase()))) {
        return;
      }
      if (coId) seenCitizenKeys.add(String(coId));
      contributors.push({
        isPrimary: false,
        complaintId: "Auto-Merged",
        citizenName: coName || "Citizen",
        citizenEmail: coEmail || "",
        title: complaint.title || "",
      });
    });
  }

  let badgeLabel = "";
  if (mergedIds.length > 0) {
    badgeLabel = `Merged with ${mergedIds.join(", ")}`;
  } else if (hasMerged) {
    badgeLabel = `Merged (${totalCount} Citizens)`;
  }

  return {
    primaryId,
    mergedIds,
    reports,
    contributors,
    hasMerged,
    totalCount,
    badgeLabel,
  };
}
