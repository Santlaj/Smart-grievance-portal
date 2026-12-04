import React, { useState, useEffect, useRef } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Upload,
  Sparkles,
  MapPin,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Check,
  Image as ImageIcon,
  X,
  Compass,
  FileText,
  Building2,
  Save,
  Plus,
  LocateFixed,
} from "lucide-react";
import { toast } from "sonner";
import CitizenLayout from "../../components/citizen/CitizenLayout";
import { Button } from "../../components/ui/Button";
import { Input, Textarea, Label } from "../../components/ui/Input";
import complaintService from "../../services/complaintService";
import departmentService from "../../services/departmentService";
import aiReviewService from "../../services/aiReviewService";
import { uploadEvidence } from "../../services/uploadService";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { reverseGeocodeCoords } from "../../utils/location";
import LocationPinMap from "../../components/citizen/LocationPinMap";

const DEFAULT_CATEGORIES = [
  "Roads & Infrastructure",
  "Sanitation & Waste Management",
  "Water Supply & Drainage",
  "Electricity & Power",
  "Public Health & Safety",
  "Other Civic Issue",
];

const DRAFT_STORAGE_KEY = "raiseComplaintDraft";

export function RaiseComplaint() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { setSelectedLocation } = useAuth();
  const { t, formatNumber } = useLanguage();
  const fileInputRef = useRef(null);

  const hasPrefillParams = Boolean(
    searchParams.get("title") ||
      searchParams.get("description") ||
      searchParams.get("category") ||
      searchParams.get("department")
  );

  const [departments, setDepartments] = useState([]);
  const [formData, setFormData] = useState(() => {
    let savedDraft = null;
    if (!hasPrefillParams) {
      try {
        const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
        if (raw) savedDraft = JSON.parse(raw);
      } catch {
        savedDraft = null;
      }
    }

    return {
      title: searchParams.get("title") || savedDraft?.title || "",
      description: searchParams.get("description") || savedDraft?.description || "",
      category: searchParams.get("category") || savedDraft?.category || "",
      department:
        searchParams.get("department") ||
        searchParams.get("category") ||
        savedDraft?.department ||
        "",
      location: savedDraft?.location || "",
      landmark: savedDraft?.landmark || "",
    };
  });

  // Sync draft pre-fill params when navigating to /citizen/raise with a new draft while already mounted
  useEffect(() => {
    const titleParam = searchParams.get("title");
    const descParam = searchParams.get("description");
    const catParam = searchParams.get("category");
    const deptParam = searchParams.get("department");

    if (titleParam || descParam || catParam || deptParam) {
      setFormData((prev) => ({
        ...prev,
        ...(titleParam ? { title: titleParam } : {}),
        ...(descParam ? { description: descParam } : {}),
        ...(catParam ? { category: catParam } : {}),
        ...(deptParam || catParam ? { department: deptParam || catParam } : {}),
      }));
    }
  }, [searchParams]);

  const [imagePreview, setImagePreview] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [imageFileMeta, setImageFileMeta] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [detectingLoc, setDetectingLoc] = useState(false);
  const [resolvingPin, setResolvingPin] = useState(false);
  const [anchorCoordinates, setAnchorCoordinates] = useState(null);
  const [coordinates, setCoordinates] = useState(null);
  const [showLocationPermissionModal, setShowLocationPermissionModal] = useState(false);
  const [locationBlockedMessage, setLocationBlockedMessage] = useState(false);

  // AI category suggestion
  const [aiCategory, setAiCategory] = useState(null);
  const [visionResult, setVisionResult] = useState(null);
  const [checkingVision, setCheckingVision] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [createdComplaint, setCreatedComplaint] = useState(null);
  const [duplicateBlockError, setDuplicateBlockError] = useState(null);

  useEffect(() => {
    setDuplicateBlockError(null);
  }, [formData.title, formData.description, formData.category, formData.location, formData.landmark]);

  useEffect(() => {
    departmentService
      .getDepartments()
      .then((data) => {
        if (Array.isArray(data)) setDepartments(data);
      })
      .catch(() => {});
  }, []);

  const categoryOptions =
    departments.length > 0
      ? [...departments.map((d) => d.departmentName), "Other Civic Issue"]
      : DEFAULT_CATEGORIES;

  // Run dynamic AI Categorization as citizen types
  useEffect(() => {
    const text = `${formData.title} ${formData.description}`.trim();
    if (text.length >= 6) {
      const cat = aiReviewService.suggestCategory(text);
      setAiCategory(cat);

      if (!formData.category && cat?.suggestedCategory) {
        setFormData((prev) => ({
          ...prev,
          category: cat.suggestedCategory,
          department: cat.suggestedCategory,
        }));
      }
    } else {
      setAiCategory(null);
    }
  }, [formData.title, formData.description]);

  const applyAiCategory = (catName) => {
    setFormData((prev) => ({
      ...prev,
      category: catName,
      department: catName,
    }));
    toast.success(t('Category set to "{{category}}"', { category: t(catName) }));
  };

  const downscaleDataUrl = (dataUrl) =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 768;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || maxDim) * scale));
        const h = Math.max(1, Math.round((img.height || maxDim) * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(dataUrl);
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL("image/jpeg", 0.78));
        } catch {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });

  const runVisionCheck = async (dataUrl) => {
    if (!dataUrl) return;
    setCheckingVision(true);
    try {
      const compactImage = await downscaleDataUrl(dataUrl);
      const res = await aiReviewService.classifyEvidenceImage({
        image: compactImage,
        title: formData.title,
        description: formData.description,
        category: formData.category || aiCategory?.suggestedCategory || "",
      });
      setVisionResult(res);
      if (res?.detected && res?.matchesComplaint === false) {
        toast.warning(t("Photo may not match your reported complaint category. Review the AI Vision note below."));
      }
    } catch {
      setVisionResult(null);
    } finally {
      setCheckingVision(false);
    }
  };

  const processFile = (file) => {
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error(t("Please upload an image file (JPEG, PNG, or WebP)"));
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      toast.error(t("File size must be under 15MB"));
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setImagePreview(reader.result);
      setImageFile(file);
      setImageFileMeta({
        name: file.name,
        size: (file.size / (1024 * 1024)).toFixed(2) + " MB",
      });
      setVisionResult(null);
      toast.success(t("Photo evidence loaded successfully"));
      runVisionCheck(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleImageChange = (e) => {
    const file = e.target.files?.[0];
    processFile(file);
    e.target.value = "";
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const fetchGpsLocation = (silent = false, fromRetryButton = false) => {
    if (!navigator.geolocation) {
      if (!silent) toast.error(t("Geolocation is not supported by your browser."));
      return;
    }
    setDetectingLoc(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        const gpsPoint = { lat: latitude, lng: longitude };
        setAnchorCoordinates(gpsPoint);
        setCoordinates(gpsPoint);
        setShowLocationPermissionModal(false);
        setLocationBlockedMessage(false);

        const fallbackCoords = `Lat: ${latitude.toFixed(5)}, Long: ${longitude.toFixed(5)} (GPS Location)`;
        const resolvedAddress = await reverseGeocodeCoords(latitude, longitude, true);
        const finalLocation = resolvedAddress || fallbackCoords;

        setFormData((prev) => ({
          ...prev,
          location: finalLocation,
        }));
        if (resolvedAddress) {
          setSelectedLocation(resolvedAddress);
        }
        setDetectingLoc(false);
        if (!silent) {
          toast.success(
            resolvedAddress
              ? t("Pinned GPS location: {{address}}", { address: resolvedAddress })
              : t("GPS coordinates pinned! Drag the pin on the map if needed.")
          );
        }
      },
      (err) => {
        setDetectingLoc(false);
        if (err?.code === 1) {
          setShowLocationPermissionModal(true);
          if (fromRetryButton) {
            setLocationBlockedMessage(true);
          }
          return;
        }
        if (!silent) {
          toast.error(t("Unable to retrieve your GPS location. Please enable device location and try again."));
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  useEffect(() => {
    fetchGpsLocation(true);

    let permStatus = null;
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "geolocation" })
        .then((status) => {
          permStatus = status;
          status.onchange = () => {
            if (status.state === "granted") {
              setShowLocationPermissionModal(false);
              setLocationBlockedMessage(false);
              fetchGpsLocation(false);
            } else if (status.state === "denied") {
              setShowLocationPermissionModal(true);
            }
          };
        })
        .catch(() => {});
    }

    return () => {
      if (permStatus) {
        permStatus.onchange = null;
      }
    };
  }, []);

  const handleMapPinChange = async (lat, lng) => {
    setCoordinates({ lat, lng });
    setResolvingPin(true);
    const resolvedAddress = await reverseGeocodeCoords(lat, lng, true);
    setResolvingPin(false);
    const nextLocation =
      resolvedAddress || `Lat: ${lat.toFixed(5)}, Long: ${lng.toFixed(5)} (Pinned Location)`;
    setFormData((prev) => ({
      ...prev,
      location: nextLocation,
    }));
  };

  const handleMapOutOfRange = (reason) => {
    if (reason === "missing-anchor") {
      setShowLocationPermissionModal(true);
    }
  };

  const handleSaveDraft = () => {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(formData));
      toast.success(t("Draft saved! Your details will stay ready when you return."));
    } catch {
      toast.error(t("Could not save draft locally."));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.title.trim()) return toast.error(t("Please enter a title for the grievance"));
    if (!formData.description.trim()) return toast.error(t("Please provide a detailed description"));
    if (!formData.location.trim()) {
      setShowLocationPermissionModal(true);
      return toast.error(t("Please allow location access to detect your current GPS coordinates."));
    }

    const fullLocation = formData.landmark.trim()
      ? `${formData.location.trim()} — Near ${formData.landmark.trim()}`
      : formData.location.trim();

    setSubmitting(true);
    setDuplicateBlockError(null);
    try {
      const payload = {
        title: formData.title.trim(),
        description: formData.description.trim(),
        category: formData.category || aiCategory?.suggestedCategory || "Roads & Infrastructure",
        department: formData.department || formData.category || "Roads & Infrastructure",
        location: fullLocation,
        coordinates:
          coordinates && Number.isFinite(coordinates.lat) && Number.isFinite(coordinates.lng)
            ? { lat: Number(coordinates.lat.toFixed(6)), lng: Number(coordinates.lng.toFixed(6)) }
            : null,
      };
      if (imageFile) {
        Object.assign(payload, await uploadEvidence(imageFile, "evidence"));
      }

      const result = await complaintService.submitComplaint(payload);
      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // ignore
      }
      toast.success(t("Grievance submitted and auto-routed successfully!"));
      setCreatedComplaint(result);
    } catch (err) {
      const data = err.response?.data;
      if (err.response?.status === 409 && data?.code === "DUPLICATE_ACTIVE_COMPLAINT") {
        setDuplicateBlockError(data);
      }
      const msg = data?.message || err.message || t("Failed to submit grievance");
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  // Compute progress steps
  const step1Done = Boolean(formData.title.trim() && formData.description.trim() && formData.category);
  const step2Done = Boolean(imagePreview);
  const step3Done = Boolean(formData.location.trim());
  const currentStep = !step1Done ? 1 : !step2Done ? 2 : 3;

  // Success Confirmation State
  if (createdComplaint) {
    const code = createdComplaint.complaintNumber || `#GRV-${createdComplaint._id?.slice(-5).toUpperCase()}`;
    return (
      <CitizenLayout>
        <div className="max-w-2xl mx-auto rounded-3xl border border-slate-200 bg-white p-8 sm:p-10 shadow-sm text-center space-y-6 animate-in fade-in zoom-in-95">
          <div className="mx-auto grid h-20 w-20 place-items-center rounded-3xl bg-emerald-50 text-emerald-600 shadow-sm">
            <CheckCircle2 className="h-10 w-10" />
          </div>

          <div className="space-y-2">
            <span className={`inline-block rounded-full px-3 py-1 text-xs font-bold ${
              createdComplaint.autoMergedInto
                ? "bg-purple-50 text-purple-700 border border-purple-200"
                : "bg-blue-50 text-blue-700"
            }`}>
              {createdComplaint.autoMergedInto
                ? t("Auto-Merged with {{id}}", { id: createdComplaint.autoMergedInto })
                : t("Complaint Registered")}
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-[#0B1736]">
              {createdComplaint.autoMergedInto
                ? t("Merged with Existing Grievance {{id}}", { id: createdComplaint.autoMergedInto })
                : t("Grievance Successfully Filed!")}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
              {createdComplaint.autoMergedInto
                ? t("Your complaint ({{from}}) matches an existing active report in the same area ({{into}}), so both are merged under shared ID {{into}}.", { from: createdComplaint.autoMergedFrom, into: createdComplaint.autoMergedInto })
                : t("Your issue has been recorded in the civic registry, automatically categorized, and routed to the responsible department queue for officer acceptance.")}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-5 text-left text-xs space-y-3">
            {createdComplaint.autoMergedInto ? (
              <>
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="font-semibold text-slate-500">{t("Merged Into / Shared ID:")}</span>
                  <span className="font-black text-purple-700 text-sm">{createdComplaint.autoMergedInto}</span>
                </div>
                {createdComplaint.autoMergedFrom && (
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-500">{t("Your Report ID:")}</span>
                    <span className="font-bold text-blue-700">{createdComplaint.autoMergedFrom}</span>
                  </div>
                )}
              </>
            ) : (
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <span className="font-semibold text-slate-500">{t("Tracking Reference ID:")}</span>
                <span className="font-black text-blue-700 text-sm">{code}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-500">{t("Subject:")}</span>
              <span className="font-bold text-[#0B1736]">{createdComplaint.title}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-500">{t("Assigned Department:")}</span>
              <span className="font-bold text-slate-700">
                {t(createdComplaint.department?.departmentName || createdComplaint.category)}
              </span>
            </div>
            {createdComplaint.imageClassification?.detected && (
              <div
                className={`rounded-xl border p-3 text-[11px] space-y-1 ${
                  createdComplaint.imageClassification.matchesComplaint === false
                    ? "border-rose-200 bg-rose-50 text-rose-800"
                    : "border-emerald-200 bg-emerald-50 text-emerald-800"
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span>
                    {t("AI Vision:")}{" "}
                    {createdComplaint.imageClassification.matchesComplaint === false
                      ? t("Image Mismatch Flagged (Manual Review)")
                      : t("Photo Verified")}
                  </span>
                  {createdComplaint.imageClassification.confidence ? (
                    <span>{formatNumber(Math.round(createdComplaint.imageClassification.confidence * 100))}%</span>
                  ) : null}
                </div>
                {createdComplaint.imageClassification.objects?.length > 0 && (
                  <p>
                    <strong>{t("Detected:")}</strong> {createdComplaint.imageClassification.objects.join(", ")} (
                    {t(createdComplaint.imageClassification.category)})
                  </p>
                )}
                {createdComplaint.imageClassification.description && (
                  <p>{createdComplaint.imageClassification.description}</p>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Button asChild variant="hero" size="lg" className="flex-1">
              <Link to={`/citizen/complaints/${createdComplaint._id}`}>
                {t("View Timeline & Details")} <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button
              variant="outline"
              size="lg"
              onClick={() => {
                setCreatedComplaint(null);
                setFormData({
                  title: "",
                  description: "",
                  category: "",
                  department: "",
                  location: "",
                  landmark: "",
                });
                setAnchorCoordinates(null);
                setCoordinates(null);
                setImagePreview(null);
                setImageFile(null);
                setImageFileMeta(null);
                setVisionResult(null);
                fetchGpsLocation(true);
              }}
              className="flex-1"
            >
              {t("Report Another Problem")}
            </Button>
          </div>
        </div>
      </CitizenLayout>
    );
  }

  return (
    <CitizenLayout>
      <div className="max-w-6xl mx-auto space-y-5 pb-20">
        {/* ================= HEADER + 3-STEP PROGRESS BAR ================= */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0B1736] tracking-tight">
                {t("Report a Civic Grievance")}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                {t("Provide details, photographic evidence, and location. Our AI categorizes the problem and routes it to the designated department.")}
              </p>
            </div>
            <span className="self-start sm:self-center rounded-full bg-blue-50 border border-blue-200 px-3.5 py-1 text-xs font-bold text-blue-700 shrink-0">
              {t("Step {{current}} of 3", { current: formatNumber(currentStep) })}
            </span>
          </div>

          {/* Horizontal Step Stepper */}
          <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-3.5 shadow-2xs">
            <div className="grid grid-cols-3 gap-2 items-center">
              {[
                { num: 1, label: t("Problem Details"), done: step1Done },
                { num: 2, label: t("Photographic Evidence"), done: step2Done },
                { num: 3, label: t("Location & Submit"), done: step3Done && step1Done },
              ].map((s, idx) => {
                const isActive = currentStep === s.num;
                return (
                  <div key={s.num} className="relative flex flex-col items-center text-center">
                    {idx < 2 && (
                      <div
                        className={`hidden sm:block absolute top-3.5 left-[calc(50%+18px)] right-[calc(-50%+18px)] h-0.5 ${
                          s.done ? "bg-blue-600" : "bg-slate-200"
                        }`}
                      />
                    )}
                    <span
                      className={`relative z-10 grid h-7 w-7 place-items-center rounded-full text-xs font-bold transition-all ${
                        s.done
                          ? "bg-emerald-600 text-white shadow-2xs"
                          : isActive
                          ? "bg-blue-600 text-white ring-4 ring-blue-100"
                          : "bg-slate-100 text-slate-500 border border-slate-200"
                      }`}
                    >
                      {s.done ? <Check className="h-3.5 w-3.5" /> : s.num}
                    </span>
                    <span
                      className={`mt-1.5 text-[11px] font-semibold ${
                        s.done
                          ? "text-emerald-700"
                          : isActive
                          ? "text-blue-700 font-bold"
                          : "text-slate-400"
                      }`}
                    >
                      {s.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* ================= ROW 1: BALANCED DETAILS + EVIDENCE ================= */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* LEFT (7 cols): 1. Problem Details */}
            <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-2xs flex flex-col justify-between space-y-4">
              <div className="space-y-4">
                <div className="flex items-start gap-3 border-b border-slate-100 pb-3">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 border border-blue-100 text-blue-600 shrink-0">
                    <FileText className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="text-base font-extrabold text-[#0B1736] leading-tight">
                      {t("1. Problem Details")}
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {t("Describe the civic issue clearly for automated triage.")}
                    </p>
                  </div>
                </div>

                {/* Title */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                      {t("Grievance Title *")}
                    </Label>
                    <span className="text-[11px] font-medium text-slate-400">
                      {formatNumber(formData.title.length)}/{formatNumber(150)}
                    </span>
                  </div>
                  <Input
                    maxLength={150}
                    placeholder={t("e.g. Large pothole near Sector 14 signal")}
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    required
                  />
                </div>

                {/* Description */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                      {t("Detailed Description *")}
                    </Label>
                    <span className="text-[11px] font-medium text-slate-400">
                      {formatNumber(formData.description.length)}/{formatNumber(1000)}
                    </span>
                  </div>
                  <Textarea
                    rows={4}
                    maxLength={1000}
                    placeholder={t("Describe the severity, duration, hazards caused, or any nearby landmarks...")}
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    required
                  />
                </div>

                {/* Category Select */}
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                    {t("Department / Category *")}
                  </Label>
                  <select
                    value={formData.category}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        category: e.target.value,
                        department: e.target.value,
                      })
                    }
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-600"
                    required
                  >
                    <option value="">{t("Select civic category")}</option>
                    {categoryOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {t(cat)}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-400">
                    {t("Priority level is automatically assigned from issue severity during triage.")}
                  </p>
                </div>
              </div>

              {/* Compact AI Department Suggestion Strip */}
              <div className="rounded-xl border border-blue-200/80 bg-blue-50/70 px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-slate-700">
                  <Sparkles className="h-4 w-4 text-blue-600 shrink-0" />
                  {aiCategory ? (
                    <span>
                      {t("Suggested route:")} <strong className="text-slate-900">{t(aiCategory.suggestedCategory)}</strong>{" "}
                      <span className="text-slate-500">({formatNumber(aiCategory.confidence)}%)</span>
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      {t("AI department recommendation activates as you describe the issue.")}
                    </span>
                  )}
                </div>
                {aiCategory && (
                  <button
                    type="button"
                    onClick={() => applyAiCategory(aiCategory.suggestedCategory)}
                    className="inline-flex items-center gap-1 rounded-lg bg-white border border-blue-200 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-600 hover:text-white transition-colors cursor-pointer"
                  >
                    <Building2 className="h-3 w-3" />
                    <span>{t("Apply")}</span>
                  </button>
                )}
              </div>
            </div>

            {/* RIGHT (5 cols): 2. Photographic Evidence */}
            <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-2xs flex flex-col justify-between space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="flex items-start gap-3">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 border border-blue-100 text-blue-600 shrink-0">
                    <ImageIcon className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="text-base font-extrabold text-[#0B1736] leading-tight">
                      {t("2. Photographic Evidence")}
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {t("Upload a clear photo for faster verification.")}
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-medium text-slate-400 shrink-0">
                  {t("Max 15MB")}
                </span>
              </div>

              {/* Balanced Dropzone */}
              <div
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                className={`relative flex-1 min-h-[200px] flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition-all ${
                  dragActive
                    ? "border-blue-600 bg-blue-50/60"
                    : "border-slate-200 bg-slate-50/60 hover:bg-slate-50 hover:border-slate-300"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageChange}
                  className="hidden"
                />
                <div className="flex flex-col items-center gap-2.5">
                  <div className="grid h-11 w-11 place-items-center rounded-2xl bg-blue-50 text-blue-600 border border-blue-100">
                    <Upload className="h-5 w-5" />
                  </div>
                  <div className="flex flex-col items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <span>{t("Drag & drop an image here")}</span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-1.5 text-xs font-bold shadow-2xs transition cursor-pointer"
                    >
                      {t("Browse Files")}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {t("JPG, PNG, WebP • Up to 15 MB")}
                  </p>
                </div>
              </div>

              {/* Thumbnail + Verification Status Strip */}
              {imagePreview ? (
                <div className="space-y-2.5 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2">
                      <div className="relative h-12 w-16 rounded-xl overflow-hidden border border-slate-200 bg-slate-900 shrink-0">
                        <img
                          src={imagePreview}
                          alt={t("Uploaded evidence preview")}
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setImagePreview(null);
                            setImageFile(null);
                            setImageFileMeta(null);
                            setVisionResult(null);
                          }}
                          className="absolute top-0.5 right-0.5 rounded-full bg-black/75 p-0.5 text-white hover:bg-black cursor-pointer"
                          title={t("Remove photo")}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="h-12 px-2.5 rounded-xl border border-dashed border-slate-300 hover:border-blue-400 bg-slate-50 text-[11px] font-semibold text-slate-600 hover:text-blue-600 transition cursor-pointer flex items-center gap-1"
                      >
                        <Plus className="h-3 w-3" />
                        <span>{t("Replace")}</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800 flex-1 min-w-[140px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-bold text-emerald-900 leading-tight">{t("Attached")}</p>
                          <p className="text-[10px] text-emerald-700 truncate">
                            {imageFileMeta?.size}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={checkingVision}
                        onClick={() => runVisionCheck(imagePreview)}
                        className="shrink-0 rounded-lg bg-white border border-emerald-200 px-2 py-1 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 cursor-pointer"
                      >
                        {checkingVision ? t("Checking...") : t("Re-check")}
                      </button>
                    </div>
                  </div>

                  {checkingVision && (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-[11px] font-medium text-blue-800 flex items-center gap-2">
                      <Sparkles className="h-3.5 w-3.5 text-blue-600 animate-pulse shrink-0" />
                      <span>{t("Verifying photo contents with Gemini Vision AI...")}</span>
                    </div>
                  )}

                  {!checkingVision && visionResult && (visionResult.detected || visionResult.isSynthetic || visionResult.matchesComplaint === false) && (
                    <div
                      className={`rounded-xl border p-3 text-[11px] space-y-1 ${
                        visionResult.matchesComplaint === false
                          ? "border-rose-200 bg-rose-50 text-rose-900"
                          : "border-emerald-200 bg-emerald-50 text-emerald-900"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-bold">
                        <span className="inline-flex items-center gap-1.5">
                          {visionResult.matchesComplaint === false ? (
                            <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                          )}
                          <span>
                            {visionResult.matchesComplaint === false
                              ? t("Wrong / Mismatched Photo Detected")
                              : t("Photo Verified ({{pct}}%)", { pct: formatNumber(Math.round((visionResult.confidence || 0.85) * 100)) })}
                          </span>
                        </span>
                        {visionResult.category && visionResult.category !== "Unverified" && (
                          <span className="text-[10px] font-bold opacity-80">{t(visionResult.category)}</span>
                        )}
                      </div>
                      {visionResult.objects?.length > 0 && (
                        <p>
                          <strong>{t("Detected in Photo:")}</strong> {visionResult.objects.join(", ")}
                        </p>
                      )}
                      {(visionResult.description || visionResult.forensicReasons?.[0]) && (
                        <p className="opacity-90 leading-snug">
                          {visionResult.description || visionResult.forensicReasons?.[0]}
                        </p>
                      )}
                      {visionResult.matchesComplaint === false && (
                        <p className="font-semibold text-rose-700 pt-0.5">
                          {t('This photo does not appear to match your "{{category}}" issue. Please upload the correct photo or it will be flagged for Manual Review.', { category: t(formData.category || formData.title || "reported") })}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-slate-400 text-center">
                  {t("Optional, but recommended for instant AI authenticity check.")}
                </p>
              )}
            </div>
          </div>

          {/* ================= ROW 2: FULL-WIDTH INCIDENT LOCATION ================= */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 border border-blue-100 text-blue-600 shrink-0">
                  <MapPin className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-base font-extrabold text-[#0B1736] leading-tight">
                    {t("3. Incident Location")}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {t("Auto-detected via GPS; adjust pin anywhere within the 100m blue radius.")}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fetchGpsLocation(false)}
                disabled={detectingLoc}
                className="gap-1.5 text-xs text-blue-700 h-9 shrink-0"
              >
                <Compass className={`h-3.5 w-3.5 ${detectingLoc ? "animate-spin" : ""}`} />
                <span>{detectingLoc ? t("Detecting GPS…") : t("Use GPS Coordinates")}</span>
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-8 space-y-1">
                <Label className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                  {t("Fetched Address *")}
                </Label>
                <Input
                  placeholder={t("Allow location access or click 'Use GPS Coordinates' to detect…")}
                  value={formData.location}
                  readOnly
                  className="h-10 text-xs bg-slate-50 text-slate-800 cursor-default focus-visible:ring-0"
                  required
                />
              </div>
              <div className="sm:col-span-4 space-y-1">
                <Label className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                  {t("Landmark (Optional)")}
                </Label>
                <Input
                  placeholder={t("e.g. Near Pillar 128")}
                  value={formData.landmark}
                  onChange={(e) => setFormData({ ...formData, landmark: e.target.value })}
                  className="h-10 text-xs"
                />
              </div>
            </div>

            <LocationPinMap
              anchorCoordinates={anchorCoordinates}
              coordinates={coordinates}
              onPinChange={handleMapPinChange}
              onOutOfRange={handleMapOutOfRange}
              resolving={resolvingPin || detectingLoc}
              heightClassName="h-72 sm:h-80"
            />
          </div>

          {/* ================= ROW 3: DISCLAIMER, DUPLICATE LIMIT ALERT & SUBMISSION BAR ================= */}
          {duplicateBlockError?.existingComplaint && (
            <div className="rounded-2xl border-2 border-rose-300 bg-rose-50 px-5 py-4 text-xs text-rose-950 shadow-xs space-y-2.5 animate-in fade-in">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-extrabold text-sm text-rose-900">
                      {t("Duplicate Unresolved Complaint Blocked ({{id}})", { id: duplicateBlockError.existingComplaint.complaintNumber })}
                    </p>
                    <p className="leading-relaxed text-rose-800">
                      {duplicateBlockError.message}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDuplicateBlockError(null)}
                  aria-label={t("Dismiss duplicate complaint alert")}
                  className="rounded-full p-1 text-rose-500 hover:bg-rose-100 cursor-pointer shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-white px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="font-bold text-slate-900 truncate max-w-[240px]">
                    {duplicateBlockError.existingComplaint.title}
                  </span>
                  <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                    {t(duplicateBlockError.existingComplaint.status)}
                  </span>
                </div>
                {duplicateBlockError.existingComplaint._id && (
                  <Link
                    to={`/citizen/complaints/${duplicateBlockError.existingComplaint._id}`}
                    className="inline-flex items-center gap-1 font-extrabold text-rose-700 hover:text-rose-900 underline"
                  >
                    <span>{t("Track Existing Complaint")}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-5 py-3.5 text-xs text-amber-950 flex items-start gap-2.5 shadow-2xs">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="font-bold">{t("Disclaimer:")}</strong> {t("Submitting a false, misleading, or wrong grievance or providing an inaccurate location is strictly prohibited and may result in")}{" "}
              <strong className="font-bold">{t("account suspension or a permanent ban")}</strong>.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white border border-slate-200/80 px-5 py-3.5 sm:pr-48 shadow-2xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate("/citizen/dashboard")}
                className="h-9 px-4 text-xs"
              >
                {t("Cancel")}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleSaveDraft}
                className="h-9 px-4 text-xs gap-1.5"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{t("Save as Draft")}</span>
              </Button>
            </div>

            <Button
              type="submit"
              disabled={submitting}
              className="h-9 px-5 bg-[#0E1B38] hover:bg-[#162544] text-white text-xs font-bold rounded-xl shadow-xs gap-1.5 cursor-pointer self-start sm:self-auto"
            >
              <span>{submitting ? t("Submitting & Auto-Routing…") : t("Submit Complaint")}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </form>
      </div>

      {/* Location Permission Popup Modal */}
      {showLocationPermissionModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="allow-location-title"
          className="fixed inset-0 z-[9990] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-in fade-in duration-200"
        >
          <div className="relative w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <button
              type="button"
              onClick={() => setShowLocationPermissionModal(false)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
              aria-label={t("Close location permission dialog")}
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-start gap-3.5 pr-6">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-blue-50 text-blue-600 border border-blue-100">
                <LocateFixed className="h-5 w-5" />
              </div>
              <div>
                <h3 id="allow-location-title" className="text-base font-extrabold text-[#0B1736]">
                  {t("Allow Location Access")}
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  {t("Location permission is blocked in your browser. Please allow location access so we can detect your position and lock the incident pin within 100 meters.")}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-1.5">
              <p className="font-bold text-slate-900">{t("How to allow location:")}</p>
              <ol className="list-decimal pl-4 space-y-1">
                <li>{t("Click the site settings / lock icon in your browser's address bar.")}</li>
                <li>
                  {t("Set Location permission to Allow.")}
                </li>
                <li>
                  {t("Click Retry Location Access below.")}
                </li>
              </ol>
            </div>

            {locationBlockedMessage && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {t("Location is still blocked by your browser. Please enable Location in the address bar settings first, then click Retry.")}
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowLocationPermissionModal(false)}
              >
                {t("Dismiss")}
              </Button>
              <Button
                type="button"
                variant="hero"
                size="sm"
                disabled={detectingLoc}
                onClick={() => fetchGpsLocation(false, true)}
                className="gap-1.5"
              >
                <Compass className={`h-3.5 w-3.5 ${detectingLoc ? "animate-spin" : ""}`} />
                <span>{detectingLoc ? t("Checking Location…") : t("Retry Location Access")}</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </CitizenLayout>
  );
}

export default RaiseComplaint;
