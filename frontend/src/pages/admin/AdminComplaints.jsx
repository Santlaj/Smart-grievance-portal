import React, { useEffect, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import {
  Search,
  Filter,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Building2,
  Users,
  UserCheck,
  MapPin,
  Calendar,
  X,
  ExternalLink,
  RefreshCw,
  ArrowRight,
  ShieldAlert,
  ArrowLeft,
  ChevronDown,
  GitMerge,
  Printer,
  Star,
  Shield,
  Check,
  ZoomIn,
} from "lucide-react";
import { toast } from "sonner";
import AdminLayout from "../../components/admin/AdminLayout";
import ComplaintReceiptModal from "../../components/citizen/ComplaintReceiptModal";
import ComplaintLocationView from "../../components/ComplaintLocationView";
import { Button } from "../../components/ui/Button";
import { Badge, Input, Label } from "../../components/ui/Input";
import { useLanguage } from "../../context/LanguageContext";
import adminService from "../../services/adminService";
import departmentService from "../../services/departmentService";
import { getMergedComplaintInfo } from "../../utils/mergeDisplay";

export function AdminComplaints() {
  const { t, formatDate, formatDateTime, formatNumber } = useLanguage();
  const [searchParams] = useSearchParams();
  const queryDept = searchParams.get("dept") || "All";
  const queryOfficer = searchParams.get("officer") || "";

  const [loading, setLoading] = useState(true);
  const [complaints, setComplaints] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [search, setSearch] = useState(
    searchParams.get("id") || searchParams.get("search") || queryOfficer || ""
  );
  const [selectedDept, setSelectedDept] = useState(queryDept);
  const [selectedStatus, setSelectedStatus] = useState("All");
  const [selectedPriority, setSelectedPriority] = useState("All");

  // Reassignment, Inspection & Citizen Report Modal State
  const [inspectModal, setInspectModal] = useState(null);
  const [receiptComplaint, setReceiptComplaint] = useState(null);
  const [activeZoomImage, setActiveZoomImage] = useState(null);
  const [reassignModal, setReassignModal] = useState(null); // complaint object
  const [targetOfficerId, setTargetOfficerId] = useState("");
  const [reassigning, setReassigning] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [compData, usersData, deptData] = await Promise.all([
        adminService.getAllComplaints({ all: "true" }),
        adminService.getUsers(),
        departmentService.getDepartments().catch(() => []),
      ]);

      if (Array.isArray(compData)) {
        setComplaints(compData);
        const targetId = searchParams.get("id");
        if (targetId) {
          const found = compData.find(
            (c) =>
              String(c._id) === String(targetId) ||
              String(c.complaintNumber || "").toLowerCase() === String(targetId).toLowerCase()
          );
          if (found) setInspectModal(found);
        }
      }
      if (Array.isArray(usersData)) {
        setOfficers(usersData.filter((u) => u.role === "officer" && !u.isSuspended));
      }
      if (Array.isArray(deptData)) {
        setDepartments(deptData);
      }
    } catch {
      toast.error(t("Failed to load grievances."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    const targetId = searchParams.get("id");
    if (targetId && complaints.length > 0) {
      const found = complaints.find(
        (c) =>
          String(c._id) === String(targetId) ||
          String(c.complaintNumber || "").toLowerCase() === String(targetId).toLowerCase()
      );
      if (found) setInspectModal(found);
    }
  }, [searchParams, complaints]);

  const getDeptLabel = (dept) =>
    dept && typeof dept === "object" ? dept.departmentName || "" : String(dept || "");

  const getOfficerLabel = (officer) =>
    officer && typeof officer === "object" ? officer.name || "" : String(officer || "");

  const filteredComplaints = complaints.filter((c) => {
    const code = c.complaintNumber || `#GRV-${String(c._id || "").slice(-5).toUpperCase()}`;
    const deptName = getDeptLabel(c.department).toLowerCase();
    const officerName = getOfficerLabel(c.assignedOfficer).toLowerCase();
    const citizenName = String(c.citizen?.name || "").toLowerCase();
    const q = String(search || "").toLowerCase();

    const matchesSearch =
      String(c.title || "").toLowerCase().includes(q) ||
      String(c.location || "").toLowerCase().includes(q) ||
      String(c.category || "").toLowerCase().includes(q) ||
      code.toLowerCase().includes(q) ||
      officerName.includes(q) ||
      citizenName.includes(q);

    const matchesDept =
      selectedDept === "All" ||
      deptName.includes(String(selectedDept || "").toLowerCase().split(" ")[0]);

    const matchesStatus = selectedStatus === "All" || c.status === selectedStatus;
    const matchesPriority = selectedPriority === "All" || c.priority === selectedPriority;

    return matchesSearch && matchesDept && matchesStatus && matchesPriority;
  });

  const handleReassign = async (e) => {
    e.preventDefault();
    if (!reassignModal || !targetOfficerId) return;
    setReassigning(true);
    try {
      await adminService.assignOfficer({
        complaintId: reassignModal._id,
        officerId: targetOfficerId,
      });
      toast.success(t("Officer reassigned successfully!"));
      setReassignModal(null);
      setTargetOfficerId("");
      await loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || t("Failed to reassign officer."));
    } finally {
      setReassigning(false);
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Banner */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {t("All Complaints")}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 max-w-xl">
              {t("View grievances across all departments and assign or reassign officers.")}
            </p>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={loadAll}
            disabled={loading}
            className="font-semibold rounded-xl text-xs shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            <span>{t("Refresh")}</span>
          </Button>
        </div>

        {/* Filter Controls */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex flex-col md:flex-row items-center justify-between gap-3">
            <div className="relative flex-1 w-full">
              <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("Search #GRV code, issue title, citizen name, locality, or officer…")}
                className="h-9 w-full pl-9 pr-3 text-xs rounded-xl border border-slate-200 bg-slate-50 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs w-full md:w-auto">
              <select
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold focus:ring-2 focus:ring-blue-600"
              >
                <option value="All">{t("All Departments")}</option>
                {departments.map((dept) => (
                  <option key={dept._id} value={dept.departmentName}>
                    {t(dept.departmentName)}
                  </option>
                ))}
              </select>

              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold focus:ring-2 focus:ring-blue-600"
              >
                <option value="All">{t("All Statuses")}</option>
                <option value="Submitted — Awaiting Validation">{t("Awaiting Validation")}</option>
                <option value="Accepted and Assigned">{t("Accepted & Assigned")}</option>
                <option value="In Progress">{t("In Progress")}</option>
                <option value="Under Manual Review">{t("Under Manual Review")}</option>
                <option value="Needs More Information">{t("Needs More Information")}</option>
                <option value="Resolved">{t("Resolved")}</option>
                <option value="RESOLVED_AWAITING_FEEDBACK">{t("Awaiting Confirmation")}</option>
                <option value="Closed">{t("Closed")}</option>
                <option value="Reopened">{t("Reopened")}</option>
                <option value="Rejected">{t("Rejected")}</option>
              </select>

              <select
                value={selectedPriority}
                onChange={(e) => setSelectedPriority(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold focus:ring-2 focus:ring-blue-600"
              >
                <option value="All">{t("All Priorities")}</option>
                <option value="Critical">{t("Critical")}</option>
                <option value="High">{t("High")}</option>
                <option value="Medium">{t("Medium")}</option>
                <option value="Low">{t("Low")}</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
            <span>
              {t("Showing")} <strong className="text-slate-900">{formatNumber(filteredComplaints.length)}</strong> {t("of")}{" "}
              {formatNumber(complaints.length)} {t("grievances")}
            </span>
            {(selectedDept !== "All" || selectedStatus !== "All" || selectedPriority !== "All" || search) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedDept("All");
                  setSelectedStatus("All");
                  setSelectedPriority("All");
                  setSearch("");
                }}
                className="text-purple-600 font-bold hover:underline"
              >
                {t("Reset Filters")}
              </button>
            )}
          </div>
        </div>

        {/* Complaints Cards Grid */}
        {filteredComplaints.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 bg-white py-12 px-6 text-center text-xs text-slate-400 shadow-xs">
            {t("No complaints match the specified filter criteria.")}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredComplaints.map((c) => {
              const deptName = getDeptLabel(c.department) || "General";
              const officerName = getOfficerLabel(c.assignedOfficer) || null;
              const code = c.complaintNumber || `#GRV-${String(c._id || "").slice(-5).toUpperCase()}`;
              const mergeInfo = getMergedComplaintInfo(c);

              return (
                <div
                  key={c._id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:shadow-md hover:border-slate-300 transition-all flex flex-col justify-between gap-4 text-xs"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-blue-700 text-sm">{code}</span>
                        {mergeInfo.hasMerged && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 text-[10px] font-bold">
                            <GitMerge className="h-3 w-3" />
                            <span>{mergeInfo.badgeLabel}</span>
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={c.priority}>{t(c.priority)}</Badge>
                        <Badge variant={c.status}>{t(c.status)}</Badge>
                      </div>
                    </div>

                    <div>
                      <h3 className="font-extrabold text-sm text-slate-900 leading-snug">
                        {c.title}
                      </h3>
                      {c.location && (
                        <p className="text-[11px] text-slate-500 flex items-start gap-1 mt-1">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400 mt-0.5" />
                          <span className="line-clamp-2">{c.location}</span>
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 space-y-1.5 text-[11px] text-slate-600">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-800">{t(deptName)}</span>
                        <span>
                          {officerName ? (
                            <span className="font-bold text-slate-800 inline-flex items-center gap-1">
                              <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                              <span>{officerName}</span>
                            </span>
                          ) : (
                            <span className="text-amber-600 font-bold bg-amber-50 px-2 py-0.5 rounded-md text-[10px] border border-amber-200">
                              {t("Queue Unassigned")}
                            </span>
                          )}
                        </span>
                      </div>
                      <p className="text-slate-500 truncate">
                        {t("Citizen:")} <strong className="text-slate-800">{c.citizen?.name || t("Citizen")}</strong>
                        {c.citizen?.email ? <span className="text-slate-400"> ({c.citizen.email})</span> : null}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setReceiptComplaint(c)}
                      className={`inline-flex items-center gap-1 font-semibold text-xs px-3 py-1.5 rounded-lg transition cursor-pointer ${
                        ["Resolved", "Closed", "RESOLVED_AWAITING_FEEDBACK"].includes(c.status) || (c.isClosed && c.status !== "Rejected")
                          ? "text-emerald-800 hover:text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200"
                          : "text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200"
                      }`}
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>
                        {["Resolved", "Closed", "RESOLVED_AWAITING_FEEDBACK"].includes(c.status) || (c.isClosed && c.status !== "Rejected")
                          ? t("Citizen Report")
                          : t("Receipt")}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectModal(c)}
                      className="font-semibold text-xs text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-lg transition cursor-pointer"
                    >
                      {t("Inspect")}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReassignModal(c);
                        setTargetOfficerId(c.assignedOfficer?._id || "");
                      }}
                      className="font-semibold text-xs text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg transition cursor-pointer"
                    >
                      {t("Reassign")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Modal: Inspect Complaint & Pinpoint Map */}
        {inspectModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
            <div className="relative max-w-2xl w-full max-h-[90vh] overflow-y-auto bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-start justify-between gap-3 border-b pb-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-blue-700">
                      {inspectModal.complaintNumber || `#GRV-${String(inspectModal._id).slice(-5).toUpperCase()}`}
                    </span>
                    <Badge variant={inspectModal.priority}>{t(inspectModal.priority)}</Badge>
                    <Badge variant={inspectModal.status}>{t(inspectModal.status)}</Badge>
                  </div>
                  <h3 className="font-extrabold text-slate-900 text-base leading-snug">
                    {inspectModal.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectModal(null)}
                  className="rounded-full bg-slate-100 p-1.5 text-slate-500 hover:bg-slate-200 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="text-xs text-slate-700 leading-relaxed bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                {inspectModal.description}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-0.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400">{t("Citizen")}</span>
                  <p className="font-bold text-slate-900">{inspectModal.citizen?.name || t("Citizen")}</p>
                  <p className="text-slate-500">{inspectModal.citizen?.email || ""}</p>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-0.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400">{t("Department & Officer")}</span>
                  <p className="font-bold text-slate-900">
                    {t(
                      typeof inspectModal.department === "object"
                        ? inspectModal.department?.departmentName
                        : inspectModal.department || "General"
                    )}
                  </p>
                  <p className="text-slate-500">
                    {inspectModal.assignedOfficer?.name || t("Unassigned")}
                  </p>
                </div>
              </div>

              <ComplaintLocationView
                coordinates={inspectModal.coordinates}
                location={inspectModal.location}
                heightClass="h-44"
              />

              {(() => {
                const inspectMerge = getMergedComplaintInfo(inspectModal);
                if (!inspectMerge.hasMerged) return null;
                return (
                  <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-3.5 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-extrabold text-purple-900">
                      <span className="inline-flex items-center gap-1.5">
                        <GitMerge className="h-3.5 w-3.5 text-purple-600" />
                        <span>{inspectMerge.badgeLabel}</span>
                      </span>
                      <span className="text-[10px] font-bold text-purple-700">
                        {t("Shared ID:")} {inspectMerge.primaryId}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {inspectMerge.contributors.map((entry, idx) => (
                        <div key={idx} className="rounded-lg bg-white border border-purple-100 p-2.5 text-[11px]">
                          <p className="font-bold text-slate-900">
                            <span className={entry.isPrimary ? "text-blue-700" : "text-purple-700"}>
                              {entry.complaintId}
                            </span>
                            {" — "}
                            {entry.citizenName}
                            <span className="ml-1.5 text-[10px] font-semibold text-slate-500">
                              ({entry.isPrimary ? t("Primary") : `${t("Merged into")} ${inspectMerge.primaryId}`})
                            </span>
                          </p>
                          <p className="text-slate-500">
                            {entry.title}{entry.citizenEmail ? ` • ${entry.citizenEmail}` : ""}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {(() => {
                const isRejected = inspectModal.status === "Rejected";
                const isClosed = (inspectModal.isClosed === true || inspectModal.status === "Closed") && !isRejected;
                const isResolved =
                  ["Resolved", "Closed", "RESOLVED_AWAITING_FEEDBACK"].includes(inspectModal.status) || isClosed;
                const resolutionPhoto =
                  inspectModal.resolutionImage || inspectModal.resolutionDetails?.resolutionImage || "";
                const officialRemarks =
                  inspectModal.remarks || inspectModal.resolutionDetails?.remarks || "";
                const resolvedAt =
                  inspectModal.resolvedAt ||
                  inspectModal.resolutionDetails?.resolvedAt ||
                  inspectModal.closedAt ||
                  null;
                const feedbackRating =
                  inspectModal.feedback?.rating ||
                  inspectModal.citizenSatisfaction?.feedbackRating ||
                  0;
                const feedbackComment =
                  inspectModal.feedback?.comment ||
                  inspectModal.citizenSatisfaction?.feedbackComment ||
                  "";
                const timeline = Array.isArray(inspectModal.timeline) ? inspectModal.timeline : [];

                return (
                  <div className="space-y-4">
                    {/* Citizen-Facing Resolution Banner */}
                    {isResolved && (
                      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-extrabold text-emerald-950 flex items-center gap-1.5">
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            <span>
                              {t("Citizen Resolution Report")} —{" "}
                              {isClosed
                                ? t("Closed & Confirmed")
                                : inspectModal.status === "RESOLVED_AWAITING_FEEDBACK"
                                ? t("Resolved (Awaiting Citizen Confirmation)")
                                : t("Resolved")}
                            </span>
                          </span>
                          {resolvedAt && (
                            <span className="text-[11px] font-semibold text-emerald-800">
                              {formatDateTime(resolvedAt)}
                            </span>
                          )}
                        </div>

                        {feedbackRating > 0 && (
                          <div className="rounded-xl bg-white border border-emerald-100 p-2.5 space-y-1">
                            <div className="flex items-center gap-1.5 font-bold text-amber-700">
                              <span>{t("Citizen Satisfaction:")}</span>
                              <span>
                                {"★".repeat(feedbackRating)}
                                {"☆".repeat(Math.max(0, 5 - feedbackRating))}
                              </span>
                              <span>({formatNumber(feedbackRating)}/{formatNumber(5)})</span>
                            </div>
                            {feedbackComment && (
                              <p className="text-slate-600 italic">&ldquo;{feedbackComment}&rdquo;</p>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Rejection Banner */}
                    {isRejected && (
                      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs space-y-1">
                        <p className="font-extrabold text-rose-900">{t("Rejected & Closed Notice Shown to Citizen")}</p>
                        <p className="text-rose-800">
                          <strong>{t("Reason:")}</strong>{" "}
                          {inspectModal.rejectionReason ||
                            officialRemarks ||
                            t("Complaint rejected by municipal authority.")}
                        </p>
                      </div>
                    )}

                    {/* Before & After Photographic Proof */}
                    {(inspectModal.image || resolutionPhoto || isResolved) && (
                      <div className="space-y-2">
                        <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                          {t("Before & After Redressal Proof (Citizen View)")}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                            <span className="text-[10px] font-black uppercase text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200 inline-block">
                              {t("Before Redressal (Citizen Evidence)")}
                            </span>
                            {inspectModal.image ? (
                              <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-900 h-36">
                                <img
                                  src={inspectModal.image}
                                  alt={t("Complaint evidence")}
                                  className="h-full w-full object-cover"
                                />
                                <button
                                  type="button"
                                  onClick={() => setActiveZoomImage(inspectModal.image)}
                                  className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-black/75 px-2 py-1 text-[10px] font-bold text-white hover:bg-black cursor-pointer"
                                >
                                  <ZoomIn className="h-3 w-3" /> {t("Zoom")}
                                </button>
                              </div>
                            ) : (
                              <div className="h-36 rounded-xl border border-dashed border-slate-300 bg-white flex items-center justify-center text-[11px] text-slate-400">
                                {t("No initial photo attached")}
                              </div>
                            )}
                          </div>

                          <div className="space-y-1.5 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3">
                            <span className="text-[10px] font-black uppercase text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-300 inline-block">
                              {t("After Redressal (Official Proof)")}
                            </span>
                            {resolutionPhoto ? (
                              <div className="relative rounded-xl overflow-hidden border border-emerald-300 bg-slate-900 h-36">
                                <img
                                  src={resolutionPhoto}
                                  alt={t("Resolution evidence")}
                                  className="h-full w-full object-cover"
                                />
                                <button
                                  type="button"
                                  onClick={() => setActiveZoomImage(resolutionPhoto)}
                                  className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-black/75 px-2 py-1 text-[10px] font-bold text-white hover:bg-black cursor-pointer"
                                >
                                  <ZoomIn className="h-3 w-3" /> {t("Zoom")}
                                </button>
                              </div>
                            ) : (
                              <div className="h-36 rounded-xl border border-dashed border-emerald-300 bg-white flex items-center justify-center text-center px-3 text-[11px] text-emerald-700">
                                {isResolved
                                  ? t("Marked resolved without closure photo attachment.")
                                  : t("Awaiting field resolution photo")}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Official Municipal Status & Remarks */}
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
                      <span className="font-bold text-slate-700 flex items-center gap-1.5">
                        <Shield className="h-3.5 w-3.5 text-blue-600" />
                        <span>{t("Official Municipal Remarks (Shown to Citizen)")}</span>
                      </span>
                      <p className="text-slate-700 leading-relaxed">
                        {officialRemarks
                          ? officialRemarks
                          : isClosed
                          ? t("Grievance officially closed following citizen satisfaction confirmation.")
                          : isResolved
                          ? t("Grievance marked as resolved by municipal authority.")
                          : t("No official officer remarks recorded yet.")}
                      </p>
                    </div>

                    {/* Audit Timeline */}
                    {timeline.length > 0 && (
                      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs space-y-2">
                        <span className="font-bold text-slate-800 block">
                          {t("Audit Timeline")} ({formatNumber(timeline.length)} {t("Events")})
                        </span>
                        <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                          {timeline.map((step, idx) => (
                            <div key={idx} className="flex items-start gap-2.5 text-[11px]">
                              <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-emerald-600 text-white">
                                <Check className="h-2.5 w-2.5" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-slate-900">{step.title}</span>
                                  {step.timestamp && (
                                    <span className="text-[10px] text-slate-400 shrink-0">
                                      {formatDate(step.timestamp)}
                                    </span>
                                  )}
                                </div>
                                {step.description && (
                                  <p className="text-slate-500">{step.description}</p>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="pt-2 flex flex-wrap justify-end gap-2 border-t">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const target = inspectModal;
                    setInspectModal(null);
                    setReceiptComplaint(target);
                  }}
                  className="font-bold rounded-xl border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                >
                  <Printer className="h-3.5 w-3.5 mr-1.5" />
                  <span>{t("Open Citizen Report / Receipt")}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setInspectModal(null)}
                  className="font-bold rounded-xl"
                >
                  {t("Close")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const target = inspectModal;
                    setInspectModal(null);
                    setReassignModal(target);
                    setTargetOfficerId(target.assignedOfficer?._id || "");
                  }}
                  className="bg-[#0E1B38] hover:bg-[#162544] text-white font-bold rounded-xl"
                >
                  {t("Reassign Officer")}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Reassign Officer */}
        {reassignModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
            <div className="relative max-w-md w-full bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-2">
                  <UserCheck className="h-5 w-5 text-blue-600" />
                  <h3 className="font-extrabold text-slate-900 text-base">
                    {t("Reassign Grievance Officer")}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setReassignModal(null)}
                  className="rounded-full bg-slate-100 p-1.5 text-slate-500 hover:bg-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 text-xs space-y-1">
                <p className="font-extrabold text-slate-900">{reassignModal.title}</p>
                <p className="text-slate-500">
                  {reassignModal.complaintNumber || `#GRV-${reassignModal._id.slice(-5)}`} • {t("Location:")} {reassignModal.location}
                </p>
              </div>

              <form onSubmit={handleReassign} className="space-y-4 text-xs">
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-slate-700">{t("Select Municipal Officer *")}</Label>
                  <select
                    value={targetOfficerId}
                    onChange={(e) => setTargetOfficerId(e.target.value)}
                    required
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold focus:ring-2 focus:ring-purple-600"
                  >
                    <option value="">{t("Select designated officer")}</option>
                    {officers.map((off) => {
                      const deptName = typeof off.department === "object" ? off.department?.departmentName : off.department;
                      return (
                        <option key={off._id} value={off._id}>
                          {off.name} ({t(deptName || "Officer")})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="pt-2 flex justify-end gap-2 border-t">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setReassignModal(null)}
                    className="font-bold rounded-xl"
                  >
                    {t("Cancel")}
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={reassigning || !targetOfficerId}
                    className="bg-[#0E1B38] hover:bg-[#162544] text-white font-bold rounded-xl"
                  >
                    {reassigning ? t("Assigning…") : t("Confirm Reassignment")}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Full Photo Zoom Modal */}
        {activeZoomImage && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4 animate-in fade-in">
            <div className="relative max-w-4xl max-h-[90vh] w-full bg-slate-950 rounded-3xl p-4 shadow-2xl flex flex-col items-center">
              <button
                type="button"
                onClick={() => setActiveZoomImage(null)}
                className="absolute top-4 right-4 z-10 rounded-full bg-white/20 hover:bg-white/40 p-2 text-white transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
              <div className="overflow-auto max-h-[82vh] w-full flex items-center justify-center">
                <img
                  src={activeZoomImage}
                  alt="Full-resolution proof"
                  className="max-h-[80vh] w-auto rounded-xl object-contain"
                />
              </div>
            </div>
          </div>
        )}

        {/* Official Citizen Report / Receipt Modal */}
        <ComplaintReceiptModal
          complaint={receiptComplaint}
          isOpen={Boolean(receiptComplaint)}
          onClose={() => setReceiptComplaint(null)}
        />
      </div>
    </AdminLayout>
  );
}

export default AdminComplaints;
