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
  Lock,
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
      priority: searchParams.get("priority") || savedDraft?.priority || "Medium",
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

  // AI category & priority suggestions
  const [aiCategory, setAiCategory] = useState(null);
  const [aiPriority, setAiPriority] = useState(null);

  const [submitting, setSubmitting] = useState(false);
  const [createdComplaint, setCreatedComplaint] = useState(null);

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

  // Run dynamic AI Categorization and Priority suggestion as citizen types
  useEffect(() => {
    const text = `${formData.title} ${formData.description}`.trim();
    if (text.length >= 6) {
      const cat = aiReviewService.suggestCategory(text);
      const prio = aiReviewService.recommendPriority(formData.title, formData.description);
      setAiCategory(cat);
      setAiPriority(prio);

      if (!formData.category && cat?.suggestedCategory) {
        setFormData((prev) => ({
          ...prev,
          category: cat.suggestedCategory,
          department: cat.suggestedCategory,
        }));
      }
    } else {
      setAiCategory(null);
      setAiPriority(null);
    }
  }, [formData.title, formData.description]);

  const applyAiCategory = (catName) => {
    setFormData((prev) => ({
      ...prev,
      category: catName,
      department: catName,
    }));
    toast.success(`Category set to "${catName}"`);
  };

  const applyAiPriority = (prioName) => {
    setFormData((prev) => ({
      ...prev,
      priority: prioName,
    }));
    toast.success(`Priority updated to "${prioName}"`);
  };

  const processFile = (file) => {
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file (JPEG, PNG, or WebP)");
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      toast.error("File size must be under 15MB");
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
      toast.success("Photo evidence loaded successfully");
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
      if (!silent) toast.error("Geolocation is not supported by your browser.");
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
              ? `Pinned GPS location: ${resolvedAddress}`
              : "GPS coordinates pinned! Drag the pin on the map if needed."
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
          toast.error("Unable to retrieve your GPS location. Please enable device location and try again.");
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
      toast.success("Draft saved! Your details will stay ready when you return.");
    } catch {
      toast.error("Could not save draft locally.");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.title.trim()) return toast.error("Please enter a title for the grievance");
    if (!formData.description.trim()) return toast.error("Please provide a detailed description");
    if (!formData.location.trim()) {
      setShowLocationPermissionModal(true);
      return toast.error("Please allow location access to detect your current GPS coordinates.");
    }

    const fullLocation = formData.landmark.trim()
      ? `${formData.location.trim()} — Near ${formData.landmark.trim()}`
      : formData.location.trim();

    setSubmitting(true);
    try {
      const payload = {
        title: formData.title.trim(),
        description: formData.description.trim(),
        category: formData.category || aiCategory?.suggestedCategory || "Roads & Infrastructure",
        department: formData.department || formData.category || "Roads & Infrastructure",
        location: fullLocation,
        priority: formData.priority || aiPriority?.priority || "Medium",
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
      toast.success("Grievance submitted and auto-routed successfully!");
      setCreatedComplaint(result);
    } catch (err) {
      const msg = err.response?.data?.message || err.message || "Failed to submit grievance";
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
            <span className="inline-block rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
              Complaint Registered
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-[#0B1736]">
              Grievance Successfully Filed!
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
              Your issue has been recorded in the civic registry, automatically categorized, and routed to the responsible department officer.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-5 text-left text-xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <span className="font-semibold text-slate-500">Tracking Reference ID:</span>
              <span className="font-black text-blue-700 text-sm">{code}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-500">Subject:</span>
              <span className="font-bold text-[#0B1736]">{createdComplaint.title}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-500">Assigned Department:</span>
              <span className="font-bold text-slate-700">
                {createdComplaint.department?.departmentName || createdComplaint.category}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-500">Public Priority Level:</span>
              <span className="font-bold text-slate-700">{createdComplaint.priority}</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Button asChild variant="hero" size="lg" className="flex-1">
              <Link to={`/citizen/complaints/${createdComplaint._id}`}>
                View Timeline & Details <ArrowRight className="h-4 w-4" />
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
                  priority: "Medium",
                });
                setAnchorCoordinates(null);
                setCoordinates(null);
                setImagePreview(null);
                setImageFile(null);
                setImageFileMeta(null);
                fetchGpsLocation(true);
              }}
              className="flex-1"
            >
              Report Another Problem
            </Button>
          </div>
        </div>
      </CitizenLayout>
    );
  }

  return (
    <CitizenLayout>
      <div className="max-w-6xl mx-auto space-y-5">
        {/* ================= HEADER + 3-STEP PROGRESS BAR ================= */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0B1736] tracking-tight">
                Report a Civic Grievance
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Provide details, photographic evidence, and location. Our AI categorizes the problem and routes it to the designated department.
              </p>
            </div>
            <span className="self-start sm:self-center rounded-full bg-blue-50 border border-blue-200 px-3.5 py-1 text-xs font-bold text-blue-700 shrink-0">
              Step {currentStep} of 3
            </span>
          </div>

          {/* Horizontal Step Stepper */}
          <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-3.5 shadow-2xs">
            <div className="grid grid-cols-3 gap-2 items-center">
              {[
                { num: 1, label: "Problem Details", done: step1Done },
                { num: 2, label: "Photographic Evidence", done: step2Done },
                { num: 3, label: "Location & Submit", done: step3Done && step1Done },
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
          {/* ================= 2-COLUMN MAIN FORM GRID ================= */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT COLUMN: 1. Problem Details + Disclaimer */}
            <div className="lg:col-span-6 flex flex-col gap-5">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-2xs flex flex-col space-y-4">
                <div className="space-y-4">
                <div className="flex items-start gap-3 border-b border-slate-100 pb-3">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 border border-blue-100 text-blue-600 shrink-0">
                    <FileText className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="text-base font-extrabold text-[#0B1736] leading-tight">
                      1. Problem Details
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Tell us what problem you noticed.
                    </p>
                  </div>
                </div>

                {/* Title */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                      Grievance Title *
                    </Label>
                    <span className="text-[11px] font-medium text-slate-400">
                      {formData.title.length}/150
                    </span>
                  </div>
                  <Input
                    maxLength={150}
                    placeholder="e.g. Large pothole near Sector 14 signal"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    required
                  />
                </div>

                {/* Description */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                      Detailed Description *
                    </Label>
                    <span className="text-[11px] font-medium text-slate-400">
                      {formData.description.length}/1000
                    </span>
                  </div>
                  <Textarea
                    rows={5}
                    maxLength={1000}
                    placeholder="Describe the severity, duration, hazards caused, or any nearby landmarks..."
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    required
                  />
                </div>

                {/* Category & Priority Row */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                      Department / Category *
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
                      <option value="">Select civic category</option>
                      {categoryOptions.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                      Public Priority Level *
                    </Label>
                    <select
                      value={formData.priority}
                      onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="Low">Low (Routine maintenance)</option>
                      <option value="Medium">Medium (Standard timeline)</option>
                      <option value="High">High (Impacting traffic / hygiene)</option>
                      <option value="Critical">Critical (Immediate safety hazard)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* AI Department Recommendation Card */}
              <div className="rounded-xl border border-blue-200/80 bg-blue-50/70 p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <Sparkles className="h-4 w-4 text-blue-600 shrink-0" />
                    <span>AI Department Recommendation</span>
                  </div>
                  <span className="rounded-md bg-white border border-blue-200 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                    AI Powered
                  </span>
                </div>

                {aiCategory || aiPriority ? (
                  <div className="space-y-2">
                    <p className="text-[11px] text-slate-600">
                      Based on your complaint description, our AI recommends the following:
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {aiCategory && (
                        <button
                          type="button"
                          onClick={() => applyAiCategory(aiCategory.suggestedCategory)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-blue-200 px-2.5 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-600 hover:text-white transition-colors cursor-pointer shadow-2xs"
                        >
                          <Building2 className="h-3.5 w-3.5" />
                          <span>{aiCategory.suggestedCategory}</span>
                          <span className="text-[10px] opacity-80">({aiCategory.confidence}%)</span>
                        </button>
                      )}
                      {aiPriority && (
                        <button
                          type="button"
                          onClick={() => applyAiPriority(aiPriority.priority)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white cursor-pointer shadow-2xs ${
                            aiPriority.priority === "Critical"
                              ? "bg-rose-600 hover:bg-rose-700"
                              : aiPriority.priority === "High"
                              ? "bg-amber-600 hover:bg-amber-700"
                              : "bg-blue-600 hover:bg-blue-700"
                          }`}
                        >
                          <AlertTriangle className="h-3 w-3" />
                          <span>{aiPriority.priority} Priority</span>
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Click a chip to apply, or change the department manually if needed.
                    </p>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Start typing your title and description above to receive instant AI department routing and priority suggestions.
                  </p>
                )}
              </div>
              </div>

              {/* Accountability Disclaimer */}
              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-5 py-3.5 text-xs text-amber-950 flex items-start gap-2.5 shadow-2xs">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong className="font-bold">Disclaimer:</strong> Submitting a false, misleading, or wrong grievance or providing an inaccurate location is strictly prohibited and may result in{" "}
                  <strong className="font-bold">account suspension or a permanent ban</strong>.
                </p>
              </div>
            </div>

            {/* RIGHT COLUMN: 2. Photographic Evidence + 3. Location Details */}
            <div className="lg:col-span-6 flex flex-col gap-5">
              {/* CARD 2: Photographic Evidence */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-2xs space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex items-start gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 border border-blue-100 text-blue-600 shrink-0">
                      <ImageIcon className="h-4 w-4" />
                    </span>
                    <div>
                      <h2 className="text-base font-extrabold text-[#0B1736] leading-tight">
                        2. Photographic Evidence
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Upload clear photos to help verify the issue.
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-slate-400 shrink-0">
                    Max 15MB
                  </span>
                </div>

                {/* Compact Drag & Drop Box */}
                <div
                  onDragEnter={handleDrag}
                  onDragLeave={handleDrag}
                  onDragOver={handleDrag}
                  onDrop={handleDrop}
                  className={`relative rounded-xl border-2 border-dashed px-4 py-5 text-center transition-all ${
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
                  <div className="flex flex-col items-center gap-2">
                    <Upload className="h-6 w-6 text-blue-600" />
                    <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-semibold text-slate-700">
                      <span>Drag &amp; drop an image here or</span>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 text-xs font-bold shadow-2xs transition cursor-pointer"
                      >
                        Browse Files
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      JPG, PNG, WebP • Up to 15 MB each
                    </p>
                  </div>
                </div>

                {/* Thumbnail + Verification Status Strip */}
                {imagePreview && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2.5">
                      <div className="relative h-14 w-20 rounded-xl overflow-hidden border border-slate-200 bg-slate-900 shrink-0">
                        <img
                          src={imagePreview}
                          alt="Uploaded evidence preview"
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setImagePreview(null);
                            setImageFile(null);
                            setImageFileMeta(null);
                          }}
                          className="absolute top-1 right-1 rounded-full bg-black/75 p-1 text-white hover:bg-black cursor-pointer"
                          title="Remove photo"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="h-14 w-16 rounded-xl border-2 border-dashed border-slate-200 hover:border-blue-400 bg-slate-50/70 hover:bg-blue-50/40 flex flex-col items-center justify-center text-[10px] font-semibold text-slate-500 hover:text-blue-600 transition cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5 mb-0.5" />
                        <span>Replace</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 flex-1 min-w-[180px]">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-bold text-emerald-900 leading-tight">Image Attached</p>
                        <p className="text-[10px] text-emerald-700 truncate">
                          {imageFileMeta?.name} • {imageFileMeta?.size}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* CARD 3: Location Details (Live GPS + Interactive Leaflet Pin Map) */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-2xs space-y-4 flex-1">
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex items-start gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 border border-blue-100 text-blue-600 shrink-0">
                      <MapPin className="h-4 w-4" />
                    </span>
                    <div>
                      <h2 className="text-base font-extrabold text-[#0B1736] leading-tight">
                        3. Location Details
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Auto-detected via GPS; drag pin within 100m if needed.
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fetchGpsLocation(false)}
                    disabled={detectingLoc}
                    className="gap-1.5 text-xs text-blue-700 h-8 shrink-0"
                  >
                    <Compass className={`h-3.5 w-3.5 ${detectingLoc ? "animate-spin" : ""}`} />
                    <span>{detectingLoc ? "Detecting…" : "Use GPS"}</span>
                  </Button>
                </div>

                {/* Fetched Address & Optional Landmark + Lat/Lng */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-7 space-y-1">
                    <Label className="text-[11px] font-bold text-slate-600">
                      Fetched Address *
                    </Label>
                    <Input
                      placeholder="Allow location access or click 'Use GPS' to detect…"
                      value={formData.location}
                      readOnly
                      className="h-9 text-xs bg-slate-50 text-slate-800 cursor-default focus-visible:ring-0"
                      required
                    />
                  </div>
                  <div className="sm:col-span-5 space-y-1">
                    <Label className="text-[11px] font-bold text-slate-600">
                      Landmark (Optional)
                    </Label>
                    <Input
                      placeholder="e.g. Near Pillar 128"
                      value={formData.landmark}
                      onChange={(e) => setFormData({ ...formData, landmark: e.target.value })}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-slate-500">Latitude</Label>
                    <Input
                      readOnly
                      value={coordinates?.lat ? coordinates.lat.toFixed(5) : "Pending GPS"}
                      className="h-8 text-xs font-mono bg-slate-50 text-slate-600 cursor-default"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-slate-500">Longitude</Label>
                    <Input
                      readOnly
                      value={coordinates?.lng ? coordinates.lng.toFixed(5) : "Pending GPS"}
                      className="h-8 text-xs font-mono bg-slate-50 text-slate-600 cursor-default"
                    />
                  </div>
                </div>

                <LocationPinMap
                  anchorCoordinates={anchorCoordinates}
                  coordinates={coordinates}
                  onPinChange={handleMapPinChange}
                  onOutOfRange={handleMapOutOfRange}
                  resolving={resolvingPin || detectingLoc}
                  heightClassName="h-56 sm:h-60"
                />
              </div>
            </div>
          </div>

          {/* ================= BOTTOM SUBMISSION BAR ================= */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-2xl bg-white border border-slate-200/80 px-5 py-3.5 shadow-2xs">
            <p className="text-xs text-slate-500 flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <span>All submissions and GPS coordinates are logged for verification.</span>
            </p>

            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate("/citizen/dashboard")}
                className="h-9 px-4 text-xs"
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleSaveDraft}
                className="h-9 px-4 text-xs gap-1.5"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save as Draft</span>
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="h-9 px-5 bg-[#0E1B38] hover:bg-[#162544] text-white text-xs font-bold rounded-xl shadow-xs gap-1.5 cursor-pointer"
              >
                <span>{submitting ? "Submitting & Auto-Routing…" : "Submit Complaint"}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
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
              aria-label="Close location permission dialog"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-start gap-3.5 pr-6">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-blue-50 text-blue-600 border border-blue-100">
                <LocateFixed className="h-5 w-5" />
              </div>
              <div>
                <h3 id="allow-location-title" className="text-base font-extrabold text-[#0B1736]">
                  Allow Location Access
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Location permission is blocked in your browser. Please allow location access so we can detect your position and lock the incident pin within 100 meters.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-1.5">
              <p className="font-bold text-slate-900">How to allow location:</p>
              <ol className="list-decimal pl-4 space-y-1">
                <li>Click the site settings / lock icon in your browser&apos;s address bar.</li>
                <li>
                  Set <strong className="font-semibold">Location</strong> permission to{" "}
                  <strong className="font-semibold">Allow</strong>.
                </li>
                <li>
                  Click <strong className="font-semibold">Retry Location Access</strong> below.
                </li>
              </ol>
            </div>

            {locationBlockedMessage && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                Location is still blocked by your browser. Please enable Location in the address bar settings first, then click Retry.
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowLocationPermissionModal(false)}
              >
                Dismiss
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
                <span>{detectingLoc ? "Checking Location…" : "Retry Location Access"}</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </CitizenLayout>
  );
}

export default RaiseComplaint;
