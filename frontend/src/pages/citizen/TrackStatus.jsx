import React, { useState, useEffect, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Search,
  Compass,
  Clock,
  Building2,
  MapPin,
  Calendar,
  AlertCircle,
  Sparkles,
  ArrowRight,
  PhoneCall,
  Check,
  X,
  Printer,
  AlertTriangle,
  GitMerge,
} from "lucide-react";
import CitizenLayout from "../../components/citizen/CitizenLayout";
import { useLanguage } from "../../context/LanguageContext";
import { Button } from "../../components/ui/Button";
import { Badge } from "../../components/ui/Input";
import complaintService from "../../services/complaintService";
import departmentService from "../../services/departmentService";
import { ComplaintReceiptModal } from "../../components/citizen/ComplaintReceiptModal";
import { getMergedComplaintInfo } from "../../utils/mergeDisplay";
import { resolveDepartmentTheme } from "../../utils/departmentTheme";

function getCardStatusShort(status = "") {
  if (status === "Submitted — Awaiting Validation") return "Awaiting Validation";
  if (status === "Accepted and Assigned") return "Assigned";
  if (status === "RESOLVED_AWAITING_FEEDBACK") return "Resolved";
  return status || "Pending";
}

function getCardStageLabel(c) {
  if (!c) return "Submitted";
  if (c.status === "Rejected") return "Final Decision";
  if (["Resolved", "RESOLVED_AWAITING_FEEDBACK", "Closed"].includes(c.status) || c.isClosed) {
    return "Resolved";
  }
  if (c.status === "In Progress" || c.status === "Reopened") return "Field Action";
  if (c.status === "Assigned" || c.status === "Accepted and Assigned" || c.assignedOfficer) {
    return "Officer Assigned";
  }
  return "Under Review";
}

function getCompactStatusPillCls(status = "") {
  if (status === "Rejected") return "bg-rose-50 text-rose-600 border-rose-200";
  if (status === "Resolved" || status === "RESOLVED_AWAITING_FEEDBACK" || status === "Closed") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (status === "Assigned" || status === "Accepted and Assigned") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (status === "In Progress" || status === "Reopened") {
    return "bg-sky-50 text-sky-700 border-sky-200";
  }
  return "bg-amber-50 text-amber-700 border-amber-200";
}

export function TrackStatus() {
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();
  const { t, formatDate } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const [complaints, setComplaints] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [trackingInput, setTrackingInput] = useState("");
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [photoModal, setPhotoModal] = useState(null);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);

  useEffect(() => {
    departmentService
      .getDepartments()
      .then((list) => {
        if (Array.isArray(list)) setDepartments(list);
      })
      .catch(() => {});

    async function loadComplaints() {
      try {
        const data = await complaintService.getMyComplaints({ all: "true" });
        if (Array.isArray(data)) {
          setComplaints(data);

          const qId = searchParams.get("id") || searchParams.get("search");
          if (qId) {
            const normalizedQ = qId.replace(/^#/, "").toLowerCase();
            const found = data.find(
              (c) =>
                c._id === qId ||
                c.complaintNumber?.replace(/^#/, "").toLowerCase() === normalizedQ
            );
            if (found) {
              setSelectedComplaint(found);
              setTrackingInput(found.complaintNumber || `#GRV-${found._id.slice(-5).toUpperCase()}`);
            } else {
              setSelectedComplaint(null);
              setTrackingInput(qId);
            }
          } else if (data.length > 0) {
            setSelectedComplaint(data[0]);
            setTrackingInput(data[0].complaintNumber || `#GRV-${data[0]._id.slice(-5).toUpperCase()}`);
          }
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadComplaints();
  }, [searchParams]);

  const handleTrackSubmit = (e) => {
    e.preventDefault();
    if (!trackingInput.trim()) return;

    const query = trackingInput.trim().toLowerCase();
    const found = complaints.find((c) => {
      const code = (c.complaintNumber || `#GRV-${c._id.slice(-5).toUpperCase()}`).toLowerCase();
      return (
        code.includes(query) ||
        c._id.toLowerCase().includes(query) ||
        c.title?.toLowerCase().includes(query)
      );
    });

    setSelectedComplaint(found || null);
  };

  const selectGrievance = (c) => {
    setSelectedComplaint(c);
    setTrackingInput(c.complaintNumber || `#GRV-${c._id.slice(-5).toUpperCase()}`);
  };

  // Build up to 3 recent grievance cards, always keeping an explicitly searched selection visible
  const recentCards = useMemo(() => {
    if (complaints.length <= 3) return complaints;
    const top3 = complaints.slice(0, 3);
    if (selectedComplaint && !top3.some((c) => String(c._id) === String(selectedComplaint._id))) {
      return [selectedComplaint, ...complaints.slice(0, 2)];
    }
    return top3;
  }, [complaints, selectedComplaint]);

  // Milestone timeline calculation
  const status = selectedComplaint?.status;
  const isRejected = status === "Rejected";
  const isNeedsInfo = status === "Needs More Information";
  const isUnderReview = status === "Under Manual Review";
  const isResolved =
    !isRejected &&
    (status === "Resolved" ||
      status === "RESOLVED_AWAITING_FEEDBACK" ||
      status === "Closed" ||
      Boolean(selectedComplaint?.isClosed));
  const isInProgress =
    !isRejected && (status === "In Progress" || status === "Reopened" || isResolved);
  const isAssigned =
    !isRejected &&
    (status === "Assigned" ||
      status === "Accepted and Assigned" ||
      Boolean(selectedComplaint?.assignedOfficer) ||
      isInProgress);

  const trackingCode = selectedComplaint
    ? selectedComplaint.complaintNumber || `#GRV-${selectedComplaint._id.slice(-5).toUpperCase()}`
    : "";

  return (
    <CitizenLayout>
      <div className="space-y-5 w-full min-w-0">
        {/* 1. CLEAN PAGE HEADER */}
        <div>
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-purple-100 text-purple-600 border border-purple-200/70 shadow-2xs">
              <Compass className="h-4 w-4" />
            </span>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {t("track_hero_title", "Live Grievance Tracker")}
            </h1>
          </div>
          <p className="text-xs sm:text-[13px] text-slate-500 mt-1">
            {t(
              "track_hero_subtitle",
              "Track real-time milestone progress, department routing, field officer inspections, and resolution evidence for your complaints."
            )}
          </p>
        </div>

        {/* 2. SEARCH BAR CARD */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3 shadow-xs">
          <form onSubmit={handleTrackSubmit} className="flex flex-col sm:flex-row gap-2.5 items-stretch">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={trackingInput}
                onChange={(e) => setTrackingInput(e.target.value)}
                placeholder={t("track_search_placeholder")}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-4 text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 transition"
              />
            </div>
            <Button
              type="submit"
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs px-5 h-10 rounded-xl shadow-xs cursor-pointer gap-2 shrink-0"
            >
              <Compass className="h-4 w-4" />
              <span>{t("btn_track_now")}</span>
            </Button>
          </form>

          {/* Quick Select Chips from Citizen's Reported Complaints */}
          {complaints.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                {t("track_quick_select", "Quick Select from your complaints:")}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {complaints.map((c) => {
                  const code = c.complaintNumber || `#GRV-${c._id.slice(-5).toUpperCase()}`;
                  const isSelected = selectedComplaint?._id === c._id;

                  return (
                    <button
                      key={c._id}
                      type="button"
                      onClick={() => selectGrievance(c)}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border ${
                        isSelected
                          ? "bg-blue-50 text-blue-800 border-blue-300 shadow-2xs font-extrabold"
                          : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900"
                      }`}
                    >
                      <span>{code}</span>
                      <span className="text-slate-400 font-normal truncate max-w-[120px]">
                        {c.title}
                      </span>
                      <Badge variant={c.status} className="text-[10px] px-1.5 py-0.2">
                        {t(c.status)}
                      </Badge>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* 3. RECENTLY TRACKED GRIEVANCES CARDS */}
        {recentCards.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-xs space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-blue-50 text-blue-600 border border-blue-100 mt-0.5">
                  <Clock className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">
                    Recently Tracked Grievances
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Quickly access your complaint tracking updates.
                  </p>
                </div>
              </div>

              <Link
                to="/citizen/complaints"
                className="text-xs font-bold text-slate-700 hover:text-blue-700 inline-flex items-center gap-1 shrink-0 pt-1"
              >
                <span>View All</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {recentCards.map((c) => {
                const code = c.complaintNumber || `#GRV-${c._id.slice(-5).toUpperCase()}`;
                const isSelected = selectedComplaint?._id === c._id;
                const deptName = c.department?.departmentName || c.category || "Municipal Dept";
                const deptTheme = resolveDepartmentTheme(deptName);
                const DeptIcon = deptTheme.icon;
                const shortStatus = getCardStatusShort(c.status);
                const stageLabel = getCardStageLabel(c);

                return (
                  <button
                    key={c._id}
                    type="button"
                    onClick={() => selectGrievance(c)}
                    className={`w-full text-left rounded-2xl p-3.5 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                      isSelected
                        ? "border-2 border-blue-500 bg-blue-50/25 shadow-xs"
                        : "border border-slate-200/90 bg-white hover:border-blue-300 hover:bg-slate-50/50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border ${deptTheme.iconWrapClass}`}
                        >
                          <DeptIcon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <span className="font-sans text-xs font-extrabold text-slate-900 block leading-tight">
                            {code}
                          </span>
                          <span className="text-[11px] text-slate-500 truncate block mt-0.5 max-w-[140px]">
                            {c.title}
                          </span>
                        </div>
                      </div>

                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getCompactStatusPillCls(
                          c.status
                        )}`}
                      >
                        {shortStatus}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[10px] text-slate-500">
                      <span className="truncate flex items-center gap-1 min-w-0">
                        <MapPin className="h-3 w-3 text-slate-400 shrink-0" />
                        <span className="truncate font-medium text-slate-600">{deptName}</span>
                        <span className="text-slate-300">|</span>
                        <span className="shrink-0 text-slate-500">{stageLabel}</span>
                      </span>
                      <ArrowRight
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isSelected ? "text-blue-600" : "text-slate-400"
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 4. ACTIVE TRACKING RESULT & VISUAL STEPPER */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">
            Loading live grievance milestones…
          </div>
        ) : selectedComplaint ? (
          <div className="grid gap-5 grid-cols-1 lg:grid-cols-12 items-start">
            {/* Left: 4-Stage Live Milestone Stepper */}
            <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-5">
              {/* Grievance Summary Header */}
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base sm:text-lg font-extrabold text-blue-700">
                      {trackingCode}
                    </span>
                    <Badge variant={selectedComplaint.status}>{t(selectedComplaint.status)}</Badge>
                    <Badge variant={selectedComplaint.priority}>
                      {t(selectedComplaint.priority)}
                    </Badge>
                  </div>
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                    {selectedComplaint.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <MapPin className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                      <span>{selectedComplaint.location}</span>
                    </span>
                    <span>&bull;</span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span>{new Date(selectedComplaint.createdAt).toLocaleDateString("en-IN")}</span>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      <span>{formatDate(selectedComplaint.createdAt)}</span>
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsReceiptOpen(true)}
                    className="rounded-xl font-bold text-xs gap-1.5 bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-300 cursor-pointer shadow-2xs"
                  >
                    <Printer className="h-3.5 w-3.5 text-blue-700" />
                    <span>{t("btn_official_receipt", "Official Receipt")}</span>
                  </Button>

                  <Button asChild variant="outline" size="sm" className="rounded-xl font-bold text-xs">
                    <Link to={`/citizen/complaints/${selectedComplaint._id}`}>
                      <span>{t("btn_full_details", "Full Details")}</span>
                      <ArrowRight className="h-3 w-3 ml-1" />
                    </Link>
                  </Button>
                </div>
              </div>

              {/* Rejected Grievance Notice */}
              {isRejected && (
                <div className="p-3.5 rounded-2xl bg-rose-50/80 border border-rose-200 text-rose-900 flex items-start gap-2.5 text-xs">
                  <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-extrabold text-rose-950 block">Grievance Rejected</span>
                    <span className="text-rose-800">
                      Reason: &ldquo;
                      {selectedComplaint.rejectionReason ||
                        selectedComplaint.remarks ||
                        "Complaint did not pass verification requirements."}
                      &rdquo;
                    <span className="font-extrabold text-rose-950 block">
                      {t("Grievance Rejected")}
                    </span>
                    <span className="text-rose-800">
                      {t("Reason")}: &ldquo;{selectedComplaint.rejectionReason || selectedComplaint.remarks || t("Complaint did not pass verification requirements.")}&rdquo;
                    </span>
                  </div>
                </div>
              )}

              {/* Re-opened Grievance Notice */}
              {selectedComplaint.reopenedAt && (
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2.5 text-xs">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-extrabold text-amber-950 block">
                      {t("Grievance Re-Opened for Investigation")}
                    </span>
                    <span className="text-amber-800">
                      Reason: &ldquo;{selectedComplaint.reopenReason}&rdquo; (Re-opened on{" "}
                      {new Date(selectedComplaint.reopenedAt).toLocaleDateString("en-IN")})
                      {t("Reason")}: &ldquo;{selectedComplaint.reopenReason}&rdquo; ({t("Re-opened on {{date}}", { date: formatDate(selectedComplaint.reopenedAt) })})
                    </span>
                  </div>
                </div>
              )}

              {/* 4-Stage Milestone Stepper */}
              <div className="space-y-4 pt-1">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {t("track_milestone_timeline", "Resolution Milestone Timeline")}
                </h3>

                <div className="relative pl-6 space-y-5 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-slate-200">
                  {/* Stage 1: Grievance Submitted */}
                  <div className="relative flex items-start gap-4">
                    <div className="absolute -left-6 mt-0.5 grid h-5 w-5 place-items-center rounded-full bg-emerald-600 text-white shadow-xs">
                      <Check className="h-3 w-3 stroke-[3]" />
                    </div>
                    <div className="flex-1 bg-slate-50/70 rounded-2xl border border-slate-200/80 p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-xs text-slate-900">
                          {t("Stage 1: Grievance Submitted")}
                        </span>
                        <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-200">
                          Completed
                        <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                          {t("Completed")}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {t("Citizen complaint registered in Central Municipal Database with GPS coordinates and photographic evidence.")}
                      </p>
                      {selectedComplaint.image && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => setPhotoModal(selectedComplaint.image)}
                            className="inline-flex items-center gap-2 p-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 transition cursor-pointer text-[11px] font-bold text-blue-700"
                          >
                            <img
                              src={selectedComplaint.image}
                              alt={t("Complaint Evidence")}
                              className="h-10 w-10 rounded-lg object-cover"
                            />
                            <span>{t("View Submitted Evidence ↗")}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Stage 2: AI Verification & Dept Routing */}
                  <div className="relative flex items-start gap-4">
                    <div
                      className={`absolute -left-6 mt-0.5 grid h-5 w-5 place-items-center rounded-full text-white shadow-xs ${
                        isRejected
                          ? "bg-rose-600"
                          : isAssigned
                          ? "bg-emerald-600"
                          : isNeedsInfo || isUnderReview
                          ? "bg-amber-500"
                          : "bg-blue-600"
                      }`}
                    >
                      {isRejected ? (
                        <X className="h-3 w-3 stroke-[3]" />
                      ) : isAssigned ? (
                        <Check className="h-3 w-3 stroke-[3]" />
                      ) : isNeedsInfo || isUnderReview ? (
                        <AlertCircle className="h-3 w-3" />
                      ) : (
                        <Sparkles className="h-3 w-3" />
                      )}
                    </div>
                    <div className="flex-1 bg-slate-50/70 rounded-2xl border border-slate-200/80 p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-xs text-slate-900">
                          Stage 2: AI Verification &amp; Department Routing
                          {t("Stage 2: AI Verification & Department Routing")}
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border ${
                            isRejected
                              ? "text-rose-700 bg-rose-50 border-rose-200"
                              : isAssigned
                              ? "text-emerald-700 bg-emerald-50 border-emerald-200"
                              : isNeedsInfo || isUnderReview
                              ? "text-amber-700 bg-amber-50 border-amber-200"
                              : "text-blue-700 bg-blue-50 border-blue-200"
                          }`}
                        >
                          {isRejected
                            ? t("Rejected")
                            : isAssigned
                            ? t("Routed")
                            : isNeedsInfo
                            ? t("Action Required")
                            : isUnderReview
                            ? t("Under Review")
                            : t("In Progress")}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {isRejected ? (
                          <>
                            {t("Rejected during verification/review. Reason:")}{" "}
                            <strong className="text-rose-700">
                              {selectedComplaint.rejectionReason ||
                                selectedComplaint.remarks ||
                                t("Did not meet verification requirements.")}
                            </strong>
                          </>
                        ) : (
                          <>
                            {t("Categorized under")}{" "}
                            <strong className="text-slate-900">
                              {t(selectedComplaint.category || "Municipal Redressal")}
                            </strong>
                            . {t("Auto-assigned to")}{" "}
                            <strong className="text-blue-700">
                              {t(selectedComplaint.department?.departmentName || "Civic Services Department")}
                            </strong>
                            .{" "}
                            {isUnderReview
                              ? t("Flagged for manual officer review before dispatch.")
                              : isNeedsInfo
                              ? t("Awaiting clarification details from citizen.")
                              : t("Duplicate & spam prevention verification passed.")}
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Stage 3: Officer Assigned & Field Investigation */}
                  <div className="relative flex items-start gap-4">
                    <div
                      className={`absolute -left-6 mt-0.5 grid h-5 w-5 place-items-center rounded-full text-white shadow-xs ${
                        isRejected
                          ? "bg-slate-300"
                          : isResolved
                          ? "bg-emerald-600"
                          : isInProgress || isAssigned
                          ? "bg-blue-600"
                          : "bg-slate-300"
                      }`}
                    >
                      {isResolved ? (
                        <Check className="h-3 w-3 stroke-[3]" />
                      ) : (
                        <Building2 className="h-3 w-3" />
                      )}
                    </div>
                    <div className="flex-1 bg-slate-50/70 rounded-2xl border border-slate-200/80 p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-xs text-slate-900">
                          Stage 3: Field Inspection &amp; Officer Assignment
                          {t("Stage 3: Field Inspection & Officer Assignment")}
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border ${
                            isRejected
                              ? "text-slate-500 bg-slate-100 border-slate-200"
                              : isResolved
                              ? "text-emerald-700 bg-emerald-50 border-emerald-200"
                              : isInProgress
                              ? "text-amber-700 bg-amber-50 border-amber-200"
                              : isAssigned
                              ? "text-blue-700 bg-blue-50 border-blue-200"
                              : "text-slate-500 bg-slate-100 border-slate-200"
                          }`}
                        >
                          {isRejected
                            ? t("Cancelled")
                            : isResolved
                            ? t("Inspected")
                            : isInProgress
                            ? t("Active Inspection")
                            : isAssigned
                            ? t("Assigned")
                            : t("Queued")}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {isRejected
                          ? t("Field inspection was not scheduled because this grievance was rejected.")
                          : isInProgress
                          ? t("Municipal field team is conducting on-site inspection and remedial civic action.")
                          : isAssigned
                          ? t("Assigned to department officer; field inspection scheduled.")
                          : t("Awaiting field officer dispatch schedule.")}
                      </p>
                      {selectedComplaint.remarks && (
                        <div className="p-3 bg-white rounded-xl border border-slate-200 text-xs">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block mb-0.5">
                            {t("Official Officer Remarks:")}
                          </span>
                          <p className="text-slate-800 font-medium">{selectedComplaint.remarks}</p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Stage 4: Resolution & Verification */}
                  <div className="relative flex items-start gap-4">
                    <div
                      className={`absolute -left-6 mt-0.5 grid h-5 w-5 place-items-center rounded-full text-white shadow-xs ${
                        isRejected
                          ? "bg-rose-600"
                          : isResolved
                          ? "bg-emerald-600"
                          : "bg-slate-300"
                      }`}
                    >
                      {isRejected ? (
                        <X className="h-3 w-3 stroke-[3]" />
                      ) : isResolved ? (
                        <Check className="h-3 w-3 stroke-[3]" />
                      ) : (
                        <Clock className="h-3 w-3" />
                      )}
                    </div>
                    <div className="flex-1 bg-slate-50/70 rounded-2xl border border-slate-200/80 p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-xs text-slate-900">
                          Stage 4: Resolution &amp; Closure
                          {t("Stage 4: Resolution & Closure")}
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border ${
                            isRejected
                              ? "text-rose-700 bg-rose-50 border-rose-200"
                              : isResolved
                              ? "text-emerald-700 bg-emerald-50 border-emerald-200"
                              : "text-slate-500 bg-slate-100 border-slate-200"
                          }`}
                        >
                          {isRejected
                            ? t("Closed (Rejected)")
                            : status === "Closed" || selectedComplaint?.isClosed
                            ? t("Closed")
                            : isResolved
                            ? t("Resolved")
                            : t("Pending")}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {isRejected
                          ? t("This grievance has been closed as rejected and will not proceed to field resolution.")
                          : isResolved
                          ? t("Grievance has been fully resolved on-site and closed with official photo verification.")
                          : t("Resolution pending on-site repair and photographic closure documentation.")}
                      </p>
                      {selectedComplaint.resolutionImage && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => setPhotoModal(selectedComplaint.resolutionImage)}
                            className="inline-flex items-center gap-2 p-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 transition cursor-pointer text-[11px] font-bold text-emerald-800"
                          >
                            <img
                              src={selectedComplaint.resolutionImage}
                              alt={t("Official Resolution Evidence")}
                              className="h-10 w-10 rounded-lg object-cover"
                            />
                            <span>{t("View Resolution Photo ↗")}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Department Details & Escalation */}
            <div className="lg:col-span-4 space-y-5">
              {/* Department Jurisdiction Card */}
              <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <Building2 className="h-4 w-4 text-blue-700" />
                  <h3 className="font-extrabold text-slate-900 text-sm">
                    {t("Department Jurisdiction")}
                  </h3>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <span className="text-slate-400 font-bold uppercase text-[10px] block">
                      {t("Responsible Department")}
                    </span>
                    <p className="font-extrabold text-slate-900 mt-0.5">
                      {selectedComplaint.department?.departmentName || "Municipal Redressal"}
                    <p className="font-black text-slate-900 mt-0.5">
                      {t(selectedComplaint.department?.departmentName || "Municipal Redressal")}
                    </p>
                  </div>

                  <div>
                    <span className="text-slate-400 font-bold uppercase text-[10px] block">
                      {t("Civic Problem Category")}
                    </span>
                    <p className="font-bold text-blue-700 mt-0.5">
                      {t(selectedComplaint.category || "General")}
                    </p>
                  </div>

                  {selectedComplaint.assignedOfficer?.name && (
                    <div>
                      <span className="text-slate-400 font-bold uppercase text-[10px] block">
                        {t("Assigned Officer")}
                      </span>
                      <p className="font-bold text-slate-800 mt-0.5">
                        {selectedComplaint.assignedOfficer.name}
                      </p>
                    </div>
                  )}

                  {(() => {
                    const trackMerge = getMergedComplaintInfo(selectedComplaint);
                    if (!trackMerge.hasMerged) return null;
                    return (
                      <div className="rounded-xl border border-purple-200 bg-purple-50/70 p-3 space-y-1.5">
                        <span className="text-purple-700 font-bold uppercase text-[10px] inline-flex items-center gap-1">
                          <GitMerge className="h-3 w-3" />
                          <span>{t("Merged Citizen Complaints")}</span>
                        </span>
                        <p className="font-bold text-purple-900 mt-0.5">{trackMerge.badgeLabel}</p>
                        <div className="space-y-1 pt-1">
                          {trackMerge.contributors.map((entry, idx) => (
                            <p key={idx} className="text-[11px] text-slate-700">
                              <strong className={entry.isPrimary ? "text-blue-700" : "text-purple-700"}>
                                {entry.complaintId}
                              </strong>
                              {" — "}
                              {entry.citizenName}
                            </p>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  <div>
                    <span className="text-slate-400 font-bold uppercase text-[10px] block">
                      {t("Resolution SLA Benchmark")}
                    </span>
                    <p className="font-bold text-emerald-700 mt-0.5">
                      {selectedComplaint.department?.slaLabel ||
                        departments.find(
                          (d) =>
                            String(d._id) ===
                              String(selectedComplaint.department?._id || selectedComplaint.department) ||
                            d.departmentName === selectedComplaint.department?.departmentName
                        )?.slaLabel ||
                        "Within 48 hours"}
                        t("Standard Municipal SLA")}
                    </p>
                  </div>
                </div>
              </div>

              {/* Citizen Hotline Card */}
              <div className="bg-blue-50/70 rounded-2xl border border-blue-100 p-5 shadow-xs space-y-3 text-xs">
                <div className="flex items-center gap-2">
                  <PhoneCall className="h-4 w-4 text-blue-700" />
                  <h4 className="font-extrabold text-blue-950">{t("Need Urgent Escalation?")}</h4>
                </div>
                <p className="text-blue-700 leading-relaxed text-[11px]">
                  {t("If this issue poses an immediate life-safety hazard, call the Central Municipal Helpline directly.")}
                </p>
                <div className="pt-1">
                  <a
                    href="tel:1800112233"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-700 text-white font-bold text-xs hover:bg-blue-800 transition"
                  >
                    <span>{t("Call 1800-11-2233")}</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Empty Search Result / No Complaints State */
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-4 max-w-lg mx-auto">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-slate-100 text-slate-400">
              <Compass className="h-7 w-7" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 text-base">
                {trackingInput
                  ? t("track_not_found_title", "No Grievance Found")
                  : t("track_empty_title", "No Grievance Selected")}
              </h3>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                {trackingInput
                  ? `Could not find any complaint matching "${trackingInput}". Please check the Tracking ID or select from your reported grievances.`
                  : t(
                      "track_empty_desc",
                      "Enter a valid Tracking ID above to view the live milestone resolution stepper."
                    )}
                  ? t('Could not find any complaint matching "{{id}}". Please check the Tracking ID or select from your reported grievances.', { id: trackingInput })
                  : t("track_empty_desc", "Enter a valid Tracking ID above to view the live milestone resolution stepper.")}
              </p>
            </div>
            <div className="pt-2">
              <Button asChild className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl">
                <Link to="/citizen/raise">
                  {t("btn_report_new_grievance", "Report New Grievance →")}
                </Link>
              </Button>
            </div>
          </div>
        )}

        {/* Lightbox Modal for Photo Inspection */}
        {photoModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
            <div className="relative max-w-4xl max-h-[90vh] w-full bg-slate-900 rounded-3xl p-4 shadow-2xl flex flex-col items-center">
              <button
                type="button"
                onClick={() => setPhotoModal(null)}
                className="absolute top-4 right-4 z-10 rounded-full bg-white/20 hover:bg-white/40 p-2 text-white transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
              <div className="overflow-auto max-h-[82vh] w-full flex items-center justify-center">
                <img
                  src={photoModal}
                  alt="Evidence"
                  className="max-h-[80vh] w-auto rounded-xl object-contain"
                />
              </div>
            </div>
          </div>
        )}

        {/* Printable Official Receipt Slip */}
        <ComplaintReceiptModal
          complaint={selectedComplaint}
          isOpen={isReceiptOpen}
          onClose={() => setIsReceiptOpen(false)}
        />
      </div>
    </CitizenLayout>
  );
}

export default TrackStatus;
