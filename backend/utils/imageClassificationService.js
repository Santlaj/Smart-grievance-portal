/**
 * Gemini Vision Image Classification Service
 * Analyzes citizen evidence images using Gemini 2.5 Flash to identify visible civic issues
 * (potholes, garbage piles, water leakage, broken streetlights, etc.) and verify whether
 * the uploaded image matches the citizen's reported complaint.
 */

const VALID_CIVIC_CATEGORIES = [
  "Roads & Infrastructure",
  "Water Supply & Drainage",
  "Sanitation & Waste Management",
  "Electricity & Power",
  "Public Safety & Hazards",
  "Unrelated / Non-Civic",
];

function extractBase64FromDataUrl(dataUrl) {
  const match = String(dataUrl || "").match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const base64Data = match[2].replace(/\s+/g, "");
  if (!base64Data) return null;
  return { mimeType, base64Data };
}

async function resolveImagePayload(image, fetchImpl) {
  if (!image || typeof image !== "string") return null;
  const trimmed = image.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("data:image/")) {
    return extractBase64FromDataUrl(trimmed);
  }

  if (/^https?:\/\//i.test(trimmed)) {
    const res = await fetchImpl(trimmed, {
      method: "GET",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const rawType = (res.headers?.get?.("content-type") || "image/jpeg").split(";")[0].trim().toLowerCase();
    const mimeType = rawType.startsWith("image/") ? rawType : "image/jpeg";
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) return null;
    return {
      mimeType,
      base64Data: buffer.toString("base64"),
    };
  }

  return null;
}

function normalizeCategoryLabel(rawCategory = "") {
  const lower = String(rawCategory || "").toLowerCase();
  if (!lower) return "Unrelated / Non-Civic";
  if (lower.includes("unrelated") || lower.includes("non-civic") || lower.includes("selfie") || lower.includes("meme")) {
    return "Unrelated / Non-Civic";
  }
  if (lower.includes("road") || lower.includes("pothole") || lower.includes("asphalt") || lower.includes("footpath")) {
    return "Roads & Infrastructure";
  }
  if (lower.includes("water") || lower.includes("pipe") || lower.includes("leak") || lower.includes("drain")) {
    return "Water Supply & Drainage";
  }
  if (lower.includes("sanit") || lower.includes("garbage") || lower.includes("trash") || lower.includes("waste") || lower.includes("sew")) {
    return "Sanitation & Waste Management";
  }
  if (lower.includes("electr") || lower.includes("power") || lower.includes("light") || lower.includes("wire") || lower.includes("pole")) {
    return "Electricity & Power";
  }
  if (lower.includes("safety") || lower.includes("hazard") || lower.includes("manhole") || lower.includes("tree") || lower.includes("collapse")) {
    return "Public Safety & Hazards";
  }
  const exact = VALID_CIVIC_CATEGORIES.find((c) => c.toLowerCase() === lower.trim());
  return exact || String(rawCategory).trim();
}

function parseJsonResponseText(rawText = "") {
  const cleaned = String(rawText || "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function unavailableResult(reason = "Vision analysis unavailable") {
  return {
    detected: false,
    category: "Unverified",
    objects: [],
    confidence: 0,
    description: "",
    matchesComplaint: null,
    provider: "unavailable",
    reason,
    analyzedAt: new Date().toISOString(),
  };
}

const DEFAULT_GEMINI_VISION_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite-preview",
  "gemini-flash-latest",
  "gemini-3-flash-preview",
];

function getVisionModels(overrideModel) {
  const envModel = (overrideModel || process.env.GEMINI_VISION_MODEL || "").trim();
  if (!envModel) return DEFAULT_GEMINI_VISION_MODELS;
  return [envModel, ...DEFAULT_GEMINI_VISION_MODELS.filter((m) => m !== envModel)];
}

/**
 * Classify uploaded civic complaint image via Gemini Vision.
 */
async function classifyComplaintImage(
  { image = "", title = "", description = "", category = "" } = {},
  options = {}
) {
  const isTestEnv = process.env.NODE_ENV === "test" || Boolean(process.env.NODE_TEST_CONTEXT);
  if (isTestEnv && !options.fetchImpl && !options.apiKey) {
    return unavailableResult("Skipped live Gemini Vision network call during unit test");
  }

  const apiKey = options.apiKey !== undefined ? options.apiKey : process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return unavailableResult("GEMINI_API_KEY is not configured");
  }

  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    return unavailableResult("Fetch API unavailable");
  }

  try {
    const payload = await resolveImagePayload(image, fetchImpl);
    if (!payload) {
      return unavailableResult("No decodable image payload available for Gemini Vision");
    }

    const prompt = [
      "You are a municipal civic grievance image inspector.",
      "Inspect the attached image carefully, identify ALL visible physical scenes/objects, and determine whether the photo genuinely matches the citizen's reported issue across ANY civic category (Roads/Potholes/Footpaths, Water Supply/Pipeline Leaks, Sanitation/Garbage/Drainage, Electricity/Streetlights/Wires, Public Safety/Open Manholes/Fallen Trees).",
      `Citizen Report Title: "${String(title || "").slice(0, 160)}"`,
      `Citizen Report Description: "${String(description || "").slice(0, 400)}"`,
      `Citizen Selected Category: "${String(category || "Not specified").slice(0, 80)}"`,
      "",
      "Respond ONLY with valid JSON (no markdown fences) matching this exact structure:",
      '{',
      '  "detected": true,',
      '  "category": "Roads & Infrastructure | Water Supply & Drainage | Sanitation & Waste Management | Electricity & Power | Public Safety & Hazards | Unrelated / Non-Civic",',
      '  "objects": ["Pothole"],',
      '  "confidence": 0.94,',
      '  "description": "One concise sentence describing what is visible in the image.",',
      '  "matchesComplaint": true',
      '}',
      "Strict verification rules:",
      "- Inspect what is ACTUALLY in the photo first, regardless of what the citizen wrote.",
      "- Set matchesComplaint to false if the photo shows a selfie, person/portrait, indoor room/furniture/electronics, sky/garden/fantasy artwork, document screenshot, blank image, OR a clean street with no defect.",
      "- Set matchesComplaint to false if the reported defect and photo clearly disagree (e.g., report claims a pothole/road defect but the image shows garbage bags, electrical wires, water pipe, or an unrelated scene; or report claims water leakage but the image shows only dry asphalt or trash).",
      "- Only set matchesComplaint to true when the visible objects clearly support the reported civic category AND described issue.",
      "- Keep confidence between 0 and 1.",
    ].join("\n");

    const requestBody = JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inline_data: {
                mime_type: payload.mimeType,
                data: payload.base64Data,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 350,
        responseMimeType: "application/json",
      },
    });

    const modelsToTry = options.fetchImpl ? [getVisionModels(options.model)[0]] : getVisionModels(options.model);
    let response = null;
    let activeModel = modelsToTry[0];

    for (const modelName of modelsToTry) {
      activeModel = modelName;
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;
      response = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(8000),
        body: requestBody,
      });

      if (response.ok) break;
      if (![404, 429, 503].includes(response.status)) break;
    }

    if (!response || !response.ok) {
      return unavailableResult(`Gemini Vision HTTP ${response?.status || "error"}`);
    }

    const apiJson = await response.json();
    const rawText = apiJson?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const parsed = parseJsonResponseText(rawText);
    if (!parsed || typeof parsed !== "object") {
      return unavailableResult("Invalid JSON returned by Gemini Vision");
    }

    const rawConfidence = Number(parsed.confidence);
    const normalizedConfidence = Number.isFinite(rawConfidence)
      ? Math.max(0, Math.min(1, rawConfidence > 1 ? rawConfidence / 100 : rawConfidence))
      : 0.75;

    const normalizedObjects = Array.isArray(parsed.objects)
      ? parsed.objects.map((item) => String(item || "").trim()).filter(Boolean).slice(0, 8)
      : [];

    const normalizedDescription = String(parsed.description || "").trim().slice(0, 300);
    const normalizedCategory = normalizeCategoryLabel(parsed.category);
    const hasSceneContent =
      Boolean(normalizedDescription) ||
      normalizedObjects.length > 0 ||
      Boolean(parsed.detected);

    const matchesComplaint =
      normalizedCategory === "Unrelated / Non-Civic"
        ? false
        : typeof parsed.matchesComplaint === "boolean"
        ? parsed.matchesComplaint
        : Boolean(parsed.detected);

    return {
      detected: hasSceneContent,
      category: normalizedCategory,
      objects: normalizedObjects,
      confidence: Number(normalizedConfidence.toFixed(2)),
      description: normalizedDescription,
      matchesComplaint,
      provider: activeModel,
      analyzedAt: new Date().toISOString(),
    };
  } catch (err) {
    console.warn("Gemini Vision classification failed, preserving heuristic forensics:", err.message);
    return unavailableResult(err.message);
  }
}

module.exports = {
  classifyComplaintImage,
  normalizeCategoryLabel,
  VALID_CIVIC_CATEGORIES,
};
