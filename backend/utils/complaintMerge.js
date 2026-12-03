const { computeHammingDistance } = require("./aiVisionAnalyzer");

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "near", "from", "that", "this", "there", "here",
  "have", "has", "been", "very", "area", "issue", "problem", "complaint", "please",
  "causing", "needs", "urgent", "immediately", "kindly", "facing", "since", "days",
  "main", "people", "public", "citizen", "department", "municipal", "authority",
  "road", "street", "sector", "block", "ward",
]);

const SPECIFIC_ISSUE_TYPES = {
  pothole: /\b(potholes?|craters?|road\s+pits?|sunken\s+road|cave[\s-]?in)\b/i,
  footpath: /\b(footpaths?|sidewalks?|pavements?|curbs?|walkways?)\b/i,
  road_divider: /\b(dividers?|medians?|guardrails?|railings?|barricades?|speed[\s-]?breakers?)\b/i,
  road_surface: /\b(asphalt|bitumen|tar\s+road|unpaved\s+road|road\s+collapse|road\s+crack(?:ed|s)?)\b/i,
  water_leak: /\b(leaks?|leaking|leakage|bursts?|seepage|broken\s+(?:water\s+)?pipe(?:line)?s?|pipe(?:line)?s?\s+broken|broken\s+main\s+line)\b/i,
  water_supply: /\b(no\s+water|water\s+cut|water\s+shortage|low\s+pressure|scarcity|dry\s+taps?)\b/i,
  water_quality: /\b(contaminated|dirty\s+water|muddy|foul\s+smell|impure|polluted\s+water)\b/i,
  garbage: /\b(garbage|trash|waste|dump(?:ster)?s?|dustbins?|litter|rubbish)\b/i,
  drainage: /\b(drains?|drainage|sewers?|sewage|gutters?|culverts?|water[\s-]?logging|clogged)\b/i,
  manhole: /\b(manholes?|open\s+pit|missing\s+cover)\b/i,
  streetlight: /\b(street[\s-]?lights?|lamp[\s-]?posts?|street\s+lamps?|pole\s+lights?)\b/i,
  power_outage: /\b(power\s+outages?|blackouts?|power\s+cuts?|no\s+electricity|no\s+power|voltage|transformers?)\b/i,
  live_wire: /\b(hanging\s+wires?|live\s+wires?|sparking|short\s+circuits?|loose\s+cables?|exposed\s+wires?)\b/i,
  fallen_tree: /\b(fallen\s+trees?|tree\s+fell|broken\s+branch(?:es)?|uprooted\s+tree)\b/i,
  traffic_signal: /\b(traffic\s+signals?|traffic\s+lights?)\b/i,
};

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

function detectIssueTypes(text = "") {
  const matched = new Set();
  for (const [typeKey, pattern] of Object.entries(SPECIFIC_ISSUE_TYPES)) {
    if (pattern.test(text)) {
      matched.add(typeKey);
    }
  }
  return matched;
}

function hasValidCoords(coords) {
  if (!coords || typeof coords !== "object") return false;
  const lat = Number(coords.lat);
  const lng = Number(coords.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
}

function haversineMeters(c1, c2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(Number(c2.lat) - Number(c1.lat));
  const dLng = toRad(Number(c2.lng) - Number(c1.lng));
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(Number(c1.lat))) *
      Math.cos(toRad(Number(c2.lat))) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function extractUnitIds(text = "") {
  const units = new Map();
  const aliasMap = { sec: "sector", blk: "block", st: "street" };
  const regex = /\b(sector|sec|block|blk|gate|ward|phase|street|st|lane|house|hostel|tower|plot|pillar)\s*[#:-]?\s*([a-z0-9]+)\b/gi;
  let match;
  while ((match = regex.exec(String(text))) !== null) {
    const rawKey = match[1].toLowerCase();
    const key = aliasMap[rawKey] || rawKey;
    const val = match[2].toLowerCase();
    if (!units.has(key)) units.set(key, new Set());
    units.get(key).add(val);
  }
  return units;
}

function haveConflictingUnitIds(textA = "", textB = "") {
  const unitsA = extractUnitIds(textA);
  const unitsB = extractUnitIds(textB);
  for (const [key, valsA] of unitsA.entries()) {
    const valsB = unitsB.get(key);
    if (!valsB || valsB.size === 0) continue;
    let shared = false;
    for (const v of valsA) {
      if (valsB.has(v)) {
        shared = true;
        break;
      }
    }
    if (!shared) return true;
  }
  return false;
}

function splitLocationAndLandmark(loc = "") {
  const parts = String(loc || "").split(/\s*[—–-]+\s*near\s+/i);
  return {
    base: (parts[0] || "").trim().toLowerCase(),
    landmark: (parts[1] || "").trim().toLowerCase(),
  };
}

function isSameLocation(locA = "", locB = "", coordsA = null, coordsB = null) {
  const rawA = String(locA || "").trim().toLowerCase();
  const rawB = String(locB || "").trim().toLowerCase();

  const { base: baseA, landmark: lmA } = splitLocationAndLandmark(rawA);
  const { base: baseB, landmark: lmB } = splitLocationAndLandmark(rawB);

  if (haveConflictingUnitIds(rawA, rawB)) {
    return false;
  }

  // If both complaints explicitly include a landmark suffix, verify landmarks do not refer to different spots
  if (lmA && lmB) {
    if (haveConflictingUnitIds(lmA, lmB)) {
      return false;
    }
    const genericLandmarkWords = new Set([
      "near", "gate", "block", "sector", "ward", "phase", "street", "road",
      "lane", "house", "hostel", "tower", "plot", "pillar", "opposite", "opp",
      "behind", "front", "side", "main", "corner",
    ]);
    const tokenizeLandmark = (lm) =>
      new Set(
        lm
          .replace(/[^\w\s]/g, " ")
          .split(/\s+/)
          .filter((t) => t.length >= 1 && !genericLandmarkWords.has(t))
      );
    const lmTokensA = tokenizeLandmark(lmA);
    const lmTokensB = tokenizeLandmark(lmB);
    if (lmTokensA.size > 0 && lmTokensB.size > 0) {
      let lmOverlap = 0;
      for (const t of lmTokensA) {
        if (lmTokensB.has(t)) lmOverlap++;
      }
      if (lmOverlap === 0) return false;
    }
  }

  // When both have valid GPS coordinates, distance check is authoritative (within ~250m radius)
  if (hasValidCoords(coordsA) && hasValidCoords(coordsB)) {
    return haversineMeters(coordsA, coordsB) <= 250;
  }

  if (!baseA || !baseB || baseA === "not specified" || baseB === "not specified") {
    return false;
  }

  if (baseA === baseB) {
    return true;
  }

  const tokensA = new Set(baseA.replace(/[^\w\s]/g, " ").split(/\s+/).filter((t) => t.length >= 3));
  const tokensB = new Set(baseB.replace(/[^\w\s]/g, " ").split(/\s+/).filter((t) => t.length >= 3));
  if (tokensA.size === 0 || tokensB.size === 0) {
    return false;
  }

  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap++;
  }
  const union = tokensA.size + tokensB.size - overlap;
  const jaccard = union > 0 ? overlap / union : 0;
  return overlap >= 2 && jaccard >= 0.7;
}

function areSameComplaints(a, b) {
  if (!a || !b || String(a._id) === String(b._id)) return false;
  if (
    a.isMerged ||
    b.isMerged ||
    a.isClosed ||
    b.isClosed ||
    a.status === "Closed" ||
    b.status === "Closed" ||
    a.status === "Rejected" ||
    b.status === "Rejected"
  ) {
    return false;
  }

  const divA = getDepartmentDivision(a);
  const divB = getDepartmentDivision(b);
  if (divA !== divB) return false;

  const sameLoc = isSameLocation(a.location, b.location, a.coordinates, b.coordinates);
  if (!sameLoc) return false;

  const textA = `${a.title || ""} ${a.description || ""}`;
  const textB = `${b.title || ""} ${b.description || ""}`;

  // Also guard if location unit IDs differ inside title/description (e.g. "pothole at Gate 1" vs "pothole at Gate 3")
  if (haveConflictingUnitIds(textA, textB)) {
    return false;
  }

  const typesA = detectIssueTypes(textA);
  const typesB = detectIssueTypes(textB);

  if (typesA.size > 0 && typesB.size > 0) {
    let sharedType = false;
    for (const t of typesA) {
      if (typesB.has(t)) {
        sharedType = true;
        break;
      }
    }
    // Distinct recognized civic issues in the same area (e.g. pothole vs footpath, leak vs no supply) must NOT merge
    return sharedType;
  }

  const wordsA = normalizeWords(textA);
  const wordsB = normalizeWords(textB);
  const setA = new Set(wordsA);
  const setB = new Set(wordsB);

  let directOverlap = 0;
  for (const w of setA) {
    if (setB.has(w)) directOverlap++;
  }
  const unionSize = setA.size + setB.size - directOverlap;
  const jaccard = unionSize > 0 ? directOverlap / unionSize : 0;

  const hashA = a.evidenceAnalysis?.dHash;
  const hashB = b.evidenceAnalysis?.dHash;
  const imageMatch = Boolean(hashA && hashB && computeHammingDistance(hashA, hashB) <= 8);

  const clsA = a.imageClassification || a.aiValidation?.imageClassification;
  const clsB = b.imageClassification || b.aiValidation?.imageClassification;
  let sharedVisionObject = false;
  if (clsA?.detected && clsB?.detected) {
    const objsA = new Set((clsA.objects || []).map((o) => String(o).toLowerCase().trim()).filter(Boolean));
    const objsB = new Set((clsB.objects || []).map((o) => String(o).toLowerCase().trim()).filter(Boolean));
    for (const o of objsA) {
      if (objsB.has(o)) {
        sharedVisionObject = true;
        break;
      }
    }
    if (objsA.size > 0 && objsB.size > 0 && !sharedVisionObject && jaccard < 0.35) {
      return false;
    }
  }

  if (typesA.size > 0 || typesB.size > 0) {
    // One complaint specifies a clear issue subtype and the other uses custom wording
    return (
      (directOverlap >= 2 && (jaccard >= 0.45 || (imageMatch && jaccard >= 0.25))) ||
      (sharedVisionObject && jaccard >= 0.2)
    );
  }

  return (
    (directOverlap >= 2 && (jaccard >= 0.45 || (imageMatch && jaccard >= 0.2))) ||
    (sharedVisionObject && jaccard >= 0.25)
  );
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

const RESOLVED_OR_TERMINAL_STATUSES = new Set([
  "Resolved",
  "RESOLVED_AWAITING_FEEDBACK",
  "Closed",
  "Rejected",
]);

function isUnresolvedComplaint(complaint) {
  if (!complaint || complaint.isMerged || complaint.isClosed) return false;
  return !RESOLVED_OR_TERMINAL_STATUSES.has(complaint.status);
}

function complaintBelongsToUser(complaint, userId) {
  if (!complaint || !userId) return false;
  const uid = String(userId);
  const ownerId = String(complaint.citizen?._id || complaint.citizen || "");
  if (ownerId && ownerId === uid) return true;

  if (
    Array.isArray(complaint.coCitizens) &&
    complaint.coCitizens.some((co) => String(co?._id || co || "") === uid)
  ) {
    return true;
  }

  if (
    Array.isArray(complaint.mergedReports) &&
    complaint.mergedReports.some((rep) => String(rep?.citizen?._id || rep?.citizen || "") === uid)
  ) {
    return true;
  }

  return false;
}

function hasConflictingLocations(a = {}, b = {}) {
  const rawLocA = String(a.location || "").trim().toLowerCase();
  const rawLocB = String(b.location || "").trim().toLowerCase();
  const textA = `${a.title || ""} ${a.description || ""}`;
  const textB = `${b.title || ""} ${b.description || ""}`;

  if (haveConflictingUnitIds(rawLocA, rawLocB) || haveConflictingUnitIds(textA, textB)) {
    return true;
  }

  const coordsA = a.coordinates;
  const coordsB = b.coordinates;
  if (hasValidCoords(coordsA) && hasValidCoords(coordsB)) {
    if (haversineMeters(coordsA, coordsB) > 500) {
      return true;
    }
  }

  const { base: baseA } = splitLocationAndLandmark(rawLocA);
  const { base: baseB } = splitLocationAndLandmark(rawLocB);
  if (
    baseA &&
    baseB &&
    baseA !== "not specified" &&
    baseB !== "not specified" &&
    baseA !== baseB
  ) {
    const tokensA = new Set(baseA.replace(/[^\w\s]/g, " ").split(/\s+/).filter((t) => t.length >= 3));
    const tokensB = new Set(baseB.replace(/[^\w\s]/g, " ").split(/\s+/).filter((t) => t.length >= 3));
    if (tokensA.size > 0 && tokensB.size > 0) {
      let sharedLocTokens = 0;
      for (const t of tokensA) {
        if (tokensB.has(t)) sharedLocTokens++;
      }
      if (sharedLocTokens === 0) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Checks whether an incoming complaint by the SAME user duplicates one of their
 * existing unresolved complaints.
 */
function isSameUserUnresolvedDuplicate(existing, incoming) {
  if (!isUnresolvedComplaint(existing) || !incoming) return false;
  if (String(existing._id) === String(incoming._id)) return false;

  // Standard cross-field match (division + location + issue type / text / dHash)
  if (areSameComplaints(existing, incoming)) {
    return true;
  }

  if (hasConflictingLocations(existing, incoming)) {
    return false;
  }

  const normTitleA = String(existing.title || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  const normTitleB = String(incoming.title || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

  const divA = getDepartmentDivision(existing);
  const divB = getDepartmentDivision(incoming);
  const sameDivision = divA === divB || divA === "general" || divB === "general";

  // Same exact normalized title (even if address formatting differs slightly)
  if (normTitleA && normTitleB && normTitleA === normTitleB && sameDivision) {
    return true;
  }

  const textA = `${existing.title || ""} ${existing.description || ""}`;
  const textB = `${incoming.title || ""} ${incoming.description || ""}`;

  // If both identify distinct civic issue types (e.g. pothole vs footpath), allow both
  const typesA = detectIssueTypes(textA);
  const typesB = detectIssueTypes(textB);
  if (typesA.size > 0 && typesB.size > 0) {
    let sharedType = false;
    for (const t of typesA) {
      if (typesB.has(t)) {
        sharedType = true;
        break;
      }
    }
    if (!sharedType) return false;
  }

  const wordsA = normalizeWords(textA);
  const wordsB = normalizeWords(textB);
  const setA = new Set(wordsA);
  const setB = new Set(wordsB);

  let overlap = 0;
  for (const w of setA) {
    if (setB.has(w)) overlap++;
  }
  const unionSize = setA.size + setB.size - overlap;
  const jaccard = unionSize > 0 ? overlap / unionSize : 0;

  if (sameDivision && overlap >= 3 && jaccard >= 0.6) {
    return true;
  }

  // Same uploaded photo evidence (perceptual hash) for the same issue/division
  const hashA = existing.evidenceAnalysis?.dHash;
  const hashB = incoming.evidenceAnalysis?.dHash;
  if (hashA && hashB && computeHammingDistance(hashA, hashB) <= 6 && sameDivision) {
    return true;
  }

  return false;
}

function findSameUserActiveDuplicate(complaints = [], userId, incomingCandidate) {
  if (!userId || !incomingCandidate) return null;
  const sorted = (Array.isArray(complaints) ? complaints : [])
    .filter((c) => isUnresolvedComplaint(c) && complaintBelongsToUser(c, userId))
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

  return sorted.find((c) => isSameUserUnresolvedDuplicate(c, incomingCandidate)) || null;
}

module.exports = {
  getDepartmentDivision,
  detectIssueTypes,
  isSameLocation,
  areSameComplaints,
  findDuplicateGroups,
  isUnresolvedComplaint,
  complaintBelongsToUser,
  isSameUserUnresolvedDuplicate,
  findSameUserActiveDuplicate,
};
