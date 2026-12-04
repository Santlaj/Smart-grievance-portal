export function buildAppealChatMessages(blockedAppeals) {
  if (!Array.isArray(blockedAppeals) || blockedAppeals.length === 0) return [];

  // Process oldest entries first so same-timestamp Citizen -> Admin pairs keep natural order
  const chronologicalEntries = [...blockedAppeals].sort(
    (a, b) => new Date(a?.createdAt || 0).getTime() - new Date(b?.createdAt || 0).getTime()
  );

  const bubbles = [];
  chronologicalEntries.forEach((entry, idx) => {
    if (!entry) return;
    const baseId = entry._id || `msg_${idx}`;
    const isAdminDirect = entry.sender === "admin";

    if (isAdminDirect) {
      if (entry.message) {
        bubbles.push({
          id: String(baseId),
          from: "admin",
          subject: entry.subject || "Admin Message",
          text: entry.message,
          phone: "",
          time: entry.reviewedAt || entry.createdAt || null,
          status: entry.status || "Reviewed",
          order: bubbles.length,
        });
      }
      return;
    }

    if (entry.message) {
      bubbles.push({
        id: String(baseId),
        from: "citizen",
        subject: entry.subject || "Account Unblock Request",
        text: entry.message,
        phone: entry.contactPhone || "",
        time: entry.createdAt || null,
        status: entry.status || "Pending",
        order: bubbles.length,
      });
    }

    if (entry.adminReply) {
      bubbles.push({
        id: `${baseId}_reply`,
        from: "admin",
        subject: "Admin Reply",
        text: entry.adminReply,
        phone: "",
        time: entry.reviewedAt || entry.createdAt || null,
        status: entry.status || "Reviewed",
        order: bubbles.length,
      });
    }
  });

  return bubbles.sort((a, b) => {
    const diff = new Date(a.time || 0).getTime() - new Date(b.time || 0).getTime();
    return diff !== 0 ? diff : a.order - b.order;
  });
}

const LOCALE_MAP = {
  en: "en-IN",
  hi: "hi-IN",
  pa: "pa-IN",
  bn: "bn-IN",
  ta: "ta-IN",
  te: "te-IN",
  mr: "mr-IN",
  gu: "gu-IN",
};

export function getActiveLocale(lang) {
  try {
    const active =
      lang ||
      localStorage.getItem("app_language") ||
      localStorage.getItem("smart_grievance_portal_lang") ||
      "en";
    return LOCALE_MAP[active] || "en-IN";
  } catch {
    return "en-IN";
  }
}

export function formatChatTime(isoString, lang) {
  if (!isoString) return "";
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleTimeString(getActiveLocale(lang), { hour: "numeric", minute: "2-digit" });
}
