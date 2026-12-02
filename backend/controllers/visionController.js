const { classifyComplaintImage } = require("../utils/imageClassificationService");
const { analyzeCivicImage } = require("../utils/aiVisionAnalyzer");

/**
 * POST /api/ai/classify-image
 * Runs Gemini Vision + forensic inspection on a complaint evidence photo before/during submission.
 */
const classifyEvidencePreview = async (req, res) => {
  try {
    const { image, title = "", description = "", category = "" } = req.body || {};
    if (!image || typeof image !== "string") {
      return res.status(400).json({ message: "An uploaded image payload or URL is required." });
    }

    const [classification, forensic] = await Promise.all([
      classifyComplaintImage({ image, title, description, category }),
      Promise.resolve(analyzeCivicImage(image, category, title)),
    ]);

    const syntheticFlag = Boolean(forensic?.isSynthetic);
    const hasVisionResult = Boolean(
      classification?.detected ||
      (classification?.provider && classification.provider !== "unavailable")
    );
    const matchesComplaint = syntheticFlag
      ? false
      : hasVisionResult
      ? classification.matchesComplaint
      : forensic?.isInappropriateOrUnrelated
      ? false
      : null;

    return res.status(200).json({
      ...classification,
      matchesComplaint,
      isSynthetic: syntheticFlag,
      forensicReasons: forensic?.reasons || [],
    });
  } catch (error) {
    console.error("Vision classify error:", error);
    return res.status(500).json({ message: "Could not inspect image at this time." });
  }
};

module.exports = {
  classifyEvidencePreview,
};
