import React, { useState, useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Upload,
  Sparkles,
  MapPin,
  Tag,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Image as ImageIcon,
  X,
  Compass,
  Clock,
  ShieldCheck,
  FileText,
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
  "Water Supply Department",
  "Sanitation Department",
  "Electricity Department",
  "Public Safety Department",
  "Other Civic Issue",
];

export function RaiseComplaint() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { setSelectedLocation } = useAuth();
  const { t } = useLanguage();
  const [departments, setDepartments] = useState([]);
  const [formData, setFormData] = useState({
    title: searchParams.get("title") || "",
    description: searchParams.get("description") || "",
    category: searchParams.get("category") || "",
    department: searchParams.get("department") || searchParams.get("category") || "",
    location: "",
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

  // Run dynamic AI Categorization as citizen types
  useEffect(() => {
    const text = `${formData.title} ${formData.description}`.trim();
    if (text.length >= 6) {
      const cat = aiReviewService.suggestCategory(text);
      setAiCategory(cat);

      // Auto-set category if not manually chosen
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
    toast.success(`Category set to "${catName}"`);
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.title.trim()) return toast.error("Please enter a title for the grievance");
    if (!formData.description.trim()) return toast.error("Please provide a detailed description");
    if (!formData.location.trim()) {
      setShowLocationPermissionModal(true);
      return toast.error("Please allow location access to detect your current GPS coordinates.");
    }

    setSubmitting(true);
    try {
      const payload = {
        title: formData.title.trim(),
        description: formData.description.trim(),
        category: formData.category || aiCategory?.suggestedCategory || "Roads & Infrastructure",
        department: formData.department || formData.category || "Roads & Infrastructure",
        location: formData.location.trim(),
        coordinates:
          coordinates && Number.isFinite(coordinates.lat) && Number.isFinite(coordinates.lng)
            ? { lat: Number(coordinates.lat.toFixed(6)), lng: Number(coordinates.lng.toFixed(6)) }
            : null,
      };
      if (imageFile) {
        Object.assign(payload, await uploadEvidence(imageFile, "evidence"));
      }

      const result = await complaintService.submitComplaint(payload);
      toast.success("Grievance submitted and auto-routed successfully!");
      setCreatedComplaint(result);
    } catch (err) {
      const msg = err.response?.data?.message || err.message || "Failed to submit grievance";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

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
                {createdComplaint.department?.departmentName ||
                  departments.find((d) => String(d._id) === String(createdComplaint.department))?.departmentName ||
                  createdComplaint.category}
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
                });
                setAnchorCoordinates(null);
                setCoordinates(null);
                setImagePreview(null);
                fetchGpsLocation(true);
                setImageFileMeta(null);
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
      <div className="max-w-4xl mx-auto space-y-8">
        <div>
          <h1 className="text-3xl font-black text-[#0B1736]">Report a Civic Grievance</h1>
          <p className="text-sm text-slate-500 mt-1">
            Provide details, photographic evidence, and location. Our AI categorizes the problem and routes it to the designated department.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-8">
          {/* Section 1: Issue Details */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs space-y-5">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <FileText className="h-5 w-5 text-blue-600" />
              <h2 className="text-base font-extrabold text-[#0B1736]">1. Problem Details</h2>
            </div>

            <div className="space-y-1.5">
              <Label>Grievance Title *</Label>
              <Input
                placeholder="e.g. Large crater and pothole near Sector 14 signal"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Detailed Description *</Label>
              <Textarea
                rows={4}
                placeholder="Describe the severity, duration, hazards caused, or any specific landmarks nearby..."
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                required
              />
            </div>

            {/* AI Assistant Insight Pill */}
            {aiCategory && (
              <div className="rounded-2xl border border-blue-100 bg-blue-50/60 p-4 space-y-2.5 text-xs animate-in fade-in">
                <div className="flex items-center gap-2 font-bold text-blue-900">
                  <Sparkles className="h-4 w-4 text-blue-600" />
                  <span>Suggested Department</span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-slate-600">Recommended routing:</span>
                  <button
                    type="button"
                    onClick={() => applyAiCategory(aiCategory.suggestedCategory)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 text-white px-2.5 py-1 font-bold shadow-xs hover:bg-blue-700 cursor-pointer"
                  >
                    <Tag className="h-3 w-3" />
                    <span>{aiCategory.suggestedCategory}</span>
                    <span className="text-[10px] opacity-80">({aiCategory.confidence}%)</span>
                  </button>
                </div>
              </div>
            )}

            {/* Department Category Dropdown */}
            <div className="pt-2">
              <div className="space-y-1.5">
                <Label>Department / Category *</Label>
                <select
                  value={formData.category}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      category: e.target.value,
                      department: e.target.value,
                    })
                  }
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-blue-600"
                  required
                >
                  <option value="">Select civic category</option>
                  {categoryOptions.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400">
                  Priority level is automatically assigned from issue severity during triage.
                </p>
              </div>
            </div>
          </div>

          {/* Section 2: Photographic Evidence Upload */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <ImageIcon className="h-5 w-5 text-blue-600" />
                <h2 className="text-base font-extrabold text-[#0B1736]">2. Photographic Evidence</h2>
              </div>
              <span className="text-xs text-slate-400">JPG, PNG, WebP up to 15MB</span>
            </div>

            <p className="text-xs text-slate-500">
              Clear photos enable AI image inspection and help officers verify on-site conditions before dispatching repair crews.
            </p>

            {imagePreview ? (
              <div className="space-y-3">
                <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 max-h-80 flex items-center justify-center">
                  <img
                    src={imagePreview}
                    alt="Uploaded evidence preview"
                    className="max-h-80 w-auto object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setImagePreview(null);
                      setImageFile(null);
                      setImageFileMeta(null);
                    }}
                    className="absolute top-3 right-3 rounded-full bg-black/70 p-2 text-white hover:bg-black transition-colors cursor-pointer"
                    title="Remove Photo"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border">
                  <span className="font-semibold truncate">Attached: {imageFileMeta?.name}</span>
                  <span className="text-slate-400 shrink-0">{imageFileMeta?.size}</span>
                </div>
              </div>
            ) : (
              <div
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                className={`relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-all ${
                  dragActive
                    ? "border-blue-600 bg-blue-50/50"
                    : "border-slate-300 bg-slate-50/50 hover:bg-slate-50 hover:border-slate-400"
                }`}
              >
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-blue-50 text-blue-600 mb-3 shadow-xs">
                  <Upload className="h-6 w-6" />
                </div>
                <p className="text-sm font-bold text-[#0B1736]">
                  Click to browse photo or drag & drop here
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  High-resolution photo of the pothole, garbage, or leak
                </p>

                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageChange}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
              </div>
            )}
          </div>

          {/* Section 3: Reported Location */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <MapPin className="h-5 w-5 text-blue-600" />
                <h2 className="text-base font-extrabold text-[#0B1736]">3. Incident Location</h2>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fetchGpsLocation(false)}
                disabled={detectingLoc}
                className="gap-1.5 text-xs text-blue-700"
              >
                <Compass className={`h-3.5 w-3.5 ${detectingLoc ? "animate-spin" : ""}`} />
                <span>{detectingLoc ? "Detecting GPS…" : "Use GPS Coordinates"}</span>
              </Button>
            </div>

            <div className="space-y-1.5">
              <Label>Fetched Address *</Label>
              <Input
                placeholder="Allow location access or click 'Use GPS Coordinates' to detect…"
                value={formData.location}
                readOnly
                className="bg-slate-50 text-slate-800 cursor-default focus-visible:ring-0"
                required
              />
            </div>

            <LocationPinMap
              anchorCoordinates={anchorCoordinates}
              coordinates={coordinates}
              onPinChange={handleMapPinChange}
              onOutOfRange={handleMapOutOfRange}
              resolving={resolvingPin || detectingLoc}
            />
          </div>

          {/* Submission Bar & Citizen Accountability Disclaimer */}
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-5 py-3.5 text-xs text-amber-950 flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="font-bold">Disclaimer:</strong> Submitting a false, misleading, or wrong grievance or providing an inaccurate location is strictly prohibited and may result in <strong className="font-bold">account suspension or a permanent ban</strong>.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl bg-white border border-slate-200 p-5 shadow-xs">
            <p className="text-xs text-slate-500">
              All submissions and GPS coordinates are logged for verification.
            </p>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate("/citizen/dashboard")}
                className="flex-1 sm:flex-initial"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="hero"
                size="lg"
                disabled={submitting}
                className="flex-1 sm:flex-initial shadow-md"
              >
                {submitting ? "Submitting & Auto-Routing…" : "Submit Complaint"} <ArrowRight className="h-4 w-4" />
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
                <li>Set <strong className="font-semibold">Location</strong> permission to <strong className="font-semibold">Allow</strong>.</li>
                <li>Click <strong className="font-semibold">Retry Location Access</strong> below.</li>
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
