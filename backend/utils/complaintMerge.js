const { computeHammingDistance } = require("./aiVisionAnalyzer");

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "near", "from", "that", "this", "there", "here",
  "have", "has", "been", "very", "area", "issue", "problem", "complaint", "please",
  "road", "street", "sector", "block", "ward",
]);

const ISSUE_SYNONYM_GROUPS = [
  ["water", "leak", "leakage", "leaking", "pipe", "pipeline", "tap", "supply", "burst"],
  ["pothole", "potholes", "crater", "asphalt", "tar", "damaged", "broken"],
  ["garbage", "trash", "waste", "dump", "dumpster", "dustbin", "overflow", "overflowing", "dirty"],
  ["electricity", "power", "outage", "blackout", "wire", "cable", "spark", "short", "circuit", "streetlight", "light"],
  ["sewage", "drain", "drainage", "gutter", "sewer", "stagnant", "manhole"],
];

function getDepartmentDivision(complaint) {
  const deptName =
    typeof complaint?.department === "object"
      ? complaint.department?.departmentName
      : complaint?.department || complaint?.category || "";
  const lower = String(deptName).toLowerCase();
  if (lower.includes("road") || lower.includes("infra") || lower.includes("pothole")) return "roads";
  if (lower.includes("water") || lower.includes("jal")) return "water";
  if (lower.includes("sanitat") || lower.includes("garbage") || lower.includes("waste")) return "sanitation";
  if (lower.includes("electr") || lower.includes("power")) return "electricity";
  if (lower.includes("safety") || lower.includes("hazard")) return "safety";
  return lower.trim() || "general";
}

function normalizeWords(text = "") {
  return String(text)
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

function expandIssueGroups(words) {
  const groups = new Set();
  for (const word of words) {
    ISSUE_SYNONYM_GROUPS.forEach((group, idx) => {
      if (group.some((token) => word.includes(token) || token.includes(word))) {
        groups.add(`group_${idx}`);
      }
    });
  }
  return groups;
}

function isSameLocation(locA = "", locB = "", coordsA = null, coordsB = null) {
  const a = String(locA || "").trim().toLowerCase();
  const b = String(locB || "").trim().toLowerCase();

  if (a && b && a !== "not specified" && b !== "not specified") {
    if (a === b || a.includes(b) || b.includes(a)) {
      return true;
    }
    const tokensA = new Set(a.replace(/[^\w\s]/g, " ").split(/\s+/).filter((t) => t.length >= 3));
    const tokensB = new Set(b.replace(/[^\w\s]/g, " ").split(/\s+/).filter((t) => t.length >= 3));
    if (tokensA.size > 0 && tokensB.size > 0) {
      let overlap = 0;
      for (const t of tokensA) {
        if (tokensB.has(t)) overlap++;
      }
      const ratio = overlap / Math.min(tokensA.size, tokensB.size);
      if (ratio >= 0.7) return true;
    }
  }

  if (
    coordsA?.lat != null &&
    coordsA?.lng != null &&
    coordsB?.lat != null &&
    coordsB?.lng != null
  ) {
    const dLat = Math.abs(Number(coordsA.lat) - Number(coordsB.lat));
    const dLng = Math.abs(Number(coordsA.lng) - Number(coordsB.lng));
    // Roughly ~250m bounding box
    if (dLat <= 0.0025 && dLng <= 0.0025) {
      return true;
    }
  }

  return false;
}

function areSameComplaints(a, b) {
  if (!a || !b || String(a._id) === String(b._id)) return false;
  if (a.isMerged || b.isMerged || a.isClosed || b.isClosed || a.status === "Closed" || b.status === "Closed") {
    return false;
  }

  const divA = getDepartmentDivision(a);
  const divB = getDepartmentDivision(b);
  if (divA !== divB) return false;

  const sameLoc = isSameLocation(a.location, b.location, a.coordinates, b.coordinates);
  if (!sameLoc) return false;

  const wordsA = normalizeWords(`${a.title || ""} ${a.description || ""}`);
  const wordsB = normalizeWords(`${b.title || ""} ${b.description || ""}`);
  const setA = new Set(wordsA);
  const setB = new Set(wordsB);

  let directOverlap = 0;
  for (const w of setA) {
    if (setB.has(w)) directOverlap++;
  }
  const unionSize = setA.size + setB.size - directOverlap;
  const jaccard = unionSize > 0 ? directOverlap / unionSize : 0;

  const groupsA = expandIssueGroups(wordsA);
  const groupsB = expandIssueGroups(wordsB);
  let sharedGroup = false;
  for (const g of groupsA) {
    if (groupsB.has(g)) {
      sharedGroup = true;
      break;
    }
  }

  const hashA = a.evidenceAnalysis?.dHash;
  const hashB = b.evidenceAnalysis?.dHash;
  const imageMatch = Boolean(hashA && hashB && computeHammingDistance(hashA, hashB) <= 8);

  return jaccard >= 0.35 || sharedGroup || imageMatch;
}

function findDuplicateGroups(complaints = []) {
  const active = (Array.isArray(complaints) ? complaints : [])
    .filter((c) => c && !c.isMerged && !c.isClosed && c.status !== "Closed" && c.status !== "Rejected")
    .sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));

  const visited = new Set();
  const groups = [];

  for (let i = 0; i < active.length; i++) {
    const primary = active[i];
    const pId = String(primary._id);
    if (visited.has(pId)) continue;

    const duplicates = [];
    for (let j = i + 1; j < active.length; j++) {
      const candidate = active[j];
      const cId = String(candidate._id);
      if (visited.has(cId)) continue;
      if (areSameComplaints(primary, candidate)) {
        duplicates.push(candidate);
        visited.add(cId);
      }
    }

    if (duplicates.length > 0) {
      visited.add(pId);
      groups.push({ primary, duplicates });
    }
  }

  return groups;
}

module.exports = {
  getDepartmentDivision,
  isSameLocation,
  areSameComplaints,
  findDuplicateGroups,
};
