const test = require("node:test");
const assert = require("node:assert/strict");
const { classifyComplaintImage } = require("../utils/imageClassificationService");
const { validateCivicComplaint } = require("../utils/aiComplaintValidator");
const { classifyEvidencePreview } = require("../controllers/visionController");

const SAMPLE_DATA_URL =
  "data:image/jpeg;base64," + Buffer.alloc(1200, 110).toString("base64");

test("Gemini Vision Image Classification returns structured objects & confidence", async () => {
  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  detected: true,
                  category: "Road Damage",
                  objects: ["Pothole"],
                  confidence: 0.94,
                  description: "A large pothole is visible on the road.",
                  matchesComplaint: true,
                }),
              },
            ],
          },
        },
      ],
    }),
  });

  const result = await classifyComplaintImage(
    {
      image: SAMPLE_DATA_URL,
      title: "Deep pothole on main road",
      description: "Severe pothole causing traffic slowdown near Ward 4.",
      category: "Roads & Infrastructure",
    },
    { apiKey: "test-gemini-key", fetchImpl: mockFetch }
  );

  assert.equal(result.detected, true);
  assert.equal(result.category, "Roads & Infrastructure");
  assert.deepEqual(result.objects, ["Pothole"]);
  assert.equal(result.confidence, 0.94);
  assert.equal(result.description, "A large pothole is visible on the road.");
  assert.equal(result.matchesComplaint, true);
  assert.equal(result.provider, "gemini-3.5-flash-lite");
});

test("AI Complaint Validator integrates Gemini Vision match and preserves forensics", async () => {
  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  detected: true,
                  category: "Roads & Infrastructure",
                  objects: ["Pothole", "Damaged Asphalt"],
                  confidence: 0.92,
                  description: "Large pothole visible on the asphalt street.",
                  matchesComplaint: true,
                }),
              },
            ],
          },
        },
      ],
    }),
  });

  const validation = await validateCivicComplaint(
    {
      title: "Large pothole on Sector 14 road",
      description: "Dangerous pothole filled with water after rain.",
      category: "Roads & Infrastructure",
      location: "Sector 14 Main Road",
      image: SAMPLE_DATA_URL,
    },
    [],
    { visionOptions: { apiKey: "test-gemini-key", fetchImpl: mockFetch } }
  );

  assert.equal(validation.recommendedDepartment, "Roads Department");
  assert.equal(validation.imageRelevance, "Verified Civic Evidence (AI Vision Confirmed)");
  assert.equal(validation.imageClassification.detected, true);
  assert.deepEqual(validation.imageClassification.objects, ["Pothole", "Damaged Asphalt"]);
  assert.deepEqual(validation.evidenceAnalysis.detectedObjects, ["Pothole", "Damaged Asphalt"]);
});

test("AI Complaint Validator flags unrelated image detected by Gemini Vision for Manual Review", async () => {
  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  detected: true,
                  category: "Unrelated / Non-Civic",
                  objects: ["Indoor Ceiling Fan"],
                  confidence: 0.95,
                  description: "Photo shows an indoor room ceiling fan, not an outdoor road.",
                  matchesComplaint: false,
                }),
              },
            ],
          },
        },
      ],
    }),
  });

  const validation = await validateCivicComplaint(
    {
      title: "Deep pothole near main market",
      description: "Road surface damaged near the bus stand.",
      category: "Roads & Infrastructure",
      location: "Main Market Road",
      image: SAMPLE_DATA_URL,
    },
    [],
    { visionOptions: { apiKey: "test-gemini-key", fetchImpl: mockFetch } }
  );

  assert.equal(validation.status, "Under Manual Review");
  assert.equal(validation.imageRelevance, "Image Mismatch (Unrelated Photo Detected)");
  assert.ok(
    validation.warnings.some((w) => w.includes("AI Vision Mismatch") && w.includes("Indoor Ceiling Fan"))
  );
});

test("Gemini Vision gracefully falls back when API key is missing or HTTP fails", async () => {
  const noKey = await classifyComplaintImage(
    { image: SAMPLE_DATA_URL, title: "Garbage pile", category: "Sanitation" },
    { apiKey: "" }
  );
  assert.equal(noKey.detected, false);
  assert.equal(noKey.provider, "unavailable");

  const failedHttp = await classifyComplaintImage(
    { image: SAMPLE_DATA_URL, title: "Garbage pile", category: "Sanitation" },
    {
      apiKey: "test-gemini-key",
      fetchImpl: async () => ({ ok: false, status: 503 }),
    }
  );
  assert.equal(failedHttp.detected, false);
  assert.equal(failedHttp.provider, "unavailable");
});

test("Gemini Vision normalizes non-civic scene when model returns detected:false", async () => {
  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  detected: false,
                  category: "Unrelated / Non-Civic",
                  objects: ["Solid green image"],
                  confidence: 1,
                  description: "The image is a solid green color with no civic defect.",
                  matchesComplaint: false,
                }),
              },
            ],
          },
        },
      ],
    }),
  });

  const result = await classifyComplaintImage(
    { image: SAMPLE_DATA_URL, title: "pothole", category: "Roads & Infrastructure" },
    { apiKey: "test-gemini-key", fetchImpl: mockFetch }
  );
  assert.equal(result.detected, true);
  assert.equal(result.matchesComplaint, false);
  assert.equal(result.category, "Unrelated / Non-Civic");
});

test("classifyEvidencePreview endpoint validates missing image and returns structured preview result", async () => {
  const resBad = {
    statusCode: 200,
    body: null,
    status(c) { this.statusCode = c; return this; },
    json(d) { this.body = d; return this; },
  };
  await classifyEvidencePreview({ body: {} }, resBad);
  assert.equal(resBad.statusCode, 400);

  const resOk = {
    statusCode: 200,
    body: null,
    status(c) { this.statusCode = c; return this; },
    json(d) { this.body = d; return this; },
  };
  await classifyEvidencePreview(
    {
      body: {
        image: SAMPLE_DATA_URL,
        title: "Deep pothole",
        description: "Pothole on main street",
        category: "Roads & Infrastructure",
      },
    },
    resOk
  );
  assert.equal(resOk.statusCode, 200);
  assert.ok("detected" in resOk.body);
  assert.ok(Array.isArray(resOk.body.forensicReasons));
});
