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
} from "lucide-react";
import { toast } from "sonner";
import AdminLayout from "../../components/admin/AdminLayout";
import ComplaintLocationView from "../../components/ComplaintLocationView";
import { Button } from "../../components/ui/Button";
import { Badge, Input, Label } from "../../components/ui/Input";
import { useLanguage } from "../../context/LanguageContext";
import adminService from "../../services/adminService";
import departmentService from "../../services/departmentService";

export function AdminComplaints() {
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();
  const queryDept = searchParams.get("dept") || "All";
  const queryOfficer = searchParams.get("officer") || "";

  const [loading, setLoading] = useState(true);
  const [complaints, setComplaints] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [search, setSearch] = useState(searchParams.get("id") || queryOfficer || "");
  const [selectedDept, setSelectedDept] = useState(queryDept);
  const [selectedStatus, setSelectedStatus] = useState("All");
  const [selectedPriority, setSelectedPriority] = useState("All");

  // Reassignment, Merge & Inspection Modal State
  const [inspectModal, setInspectModal] = useState(null);
  const [reassignModal, setReassignModal] = useState(null); // complaint object
  const [targetOfficerId, setTargetOfficerId] = useState("");
  const [reassigning, setReassigning] = useState(false);
  const [duplicateGroups, setDuplicateGroups] = useState([]);
  const [mergeModal, setMergeModal] = useState(null); // duplicate complaint to merge
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [merging, setMerging] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [compData, usersData, deptData, dupData] = await Promise.all([
        adminService.getAllComplaints({ all: "true" }),
        adminService.getUsers(),
        departmentService.getDepartments().catch(() => []),
        adminService.getDuplicateSuggestions().catch(() => ({ groups: [] })),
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
      setDuplicateGroups(Array.isArray(dupData?.groups) ? dupData.groups : []);
    } catch {
      toast.error("Failed to load grievances.");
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

  const filteredComplaints = complaints.filter((c) => {
    const code = c.complaintNumber || `#GRV-${String(c._id).slice(-5).toUpperCase()}`;
    const deptName = (typeof c.department === "object" ? c.department?.departmentName : c.department || "").toLowerCase();
    const officerName = (typeof c.assignedOfficer === "object" ? c.assignedOfficer?.name : "").toLowerCase();

    const matchesSearch =
      c.title?.toLowerCase().includes(search.toLowerCase()) ||
      c.location?.toLowerCase().includes(search.toLowerCase()) ||
      c.category?.toLowerCase().includes(search.toLowerCase()) ||
      code.toLowerCase().includes(search.toLowerCase()) ||
      officerName.includes(search.toLowerCase());

    const matchesDept =
      selectedDept === "All" ||
      deptName.includes(selectedDept.toLowerCase().split(" ")[0]);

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
      toast.success("Officer reassigned successfully!");
      setReassignModal(null);
      setTargetOfficerId("");
      await loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || "Failed to reassign officer.");
    } finally {
      setReassigning(false);
    }
  };

  const handleAutoMergeAll = async () => {
    setMerging(true);
    try {
      const res = await adminService.mergeComplaints({ autoMerge: true });
      if ((res?.mergedCount || 0) > 0) {
        toast.success(res.message || `Merged ${res.mergedCount} duplicate complaint(s).`);
      } else {
        toast.info("No duplicate complaints detected to merge.");
      }
      await loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || "Auto-merge failed.");
    } finally {
      setMerging(false);
    }
  };

  const handleMergePair = async (primaryId, duplicateId) => {
    if (!primaryId || !duplicateId || String(primaryId) === String(duplicateId)) return;
    setMerging(true);
    try {
      const res = await adminService.mergeComplaints({ primaryId, duplicateId });
      toast.success(res?.message || "Complaints merged under one shared ID.");
      setMergeModal(null);
      setMergeTargetId("");
      await loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || "Failed to merge complaints.");
    } finally {
      setMerging(false);
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Banner */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              All Complaints
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 max-w-xl">
              View grievances across all departments, merge duplicates under a shared ID, and assign officers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleAutoMergeAll}
              disabled={merging || loading}
              className="font-semibold rounded-xl text-xs border-blue-200 text-blue-700 hover:bg-blue-50"
            >
              <GitMerge className="h-3.5 w-3.5 mr-1.5" />
              <span>{merging ? "Merging..." : "Auto-Merge Duplicates"}</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={loadAll}
              disabled={loading}
              className="font-semibold rounded-xl text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </Button>
          </div>
        </div>

        {/* Smart Duplicate Detection Banner */}
        {duplicateGroups.length > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-extrabold text-amber-900">
                <GitMerge className="h-4 w-4 text-amber-600" />
                <span>
                  {duplicateGroups.length} Duplicate Grievance Group{duplicateGroups.length === 1 ? "" : "s"} Detected (Same Issue &amp; Location)
                </span>
              </div>
              <Button
                size="sm"
                onClick={handleAutoMergeAll}
                disabled={merging}
                className="bg-[#0E1B38] hover:bg-[#162544] text-white font-bold rounded-xl text-xs"
              >
                <GitMerge className="h-3.5 w-3.5 mr-1.5" />
                <span>{merging ? "Merging..." : "Auto-Merge All"}</span>
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
              {duplicateGroups.map((grp) => (
                <div
                  key={grp.primary._id}
                  className="rounded-xl border border-amber-200 bg-white p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-bold text-slate-900 truncate">
                      <span className="text-blue-700">{grp.primary.complaintNumber}</span> ({grp.primary.title})
                      {" ↔ "}
                      {grp.duplicates.map((d) => d.complaintNumber).join(", ")}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {grp.primary.department} • {grp.primary.location}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={merging}
                    onClick={() => handleMergePair(grp.primary._id, grp.duplicates[0]._id)}
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-[11px] transition cursor-pointer"
                  >
                    Merge to {grp.primary.complaintNumber}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Filter Controls */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex flex-col md:flex-row items-center justify-between gap-3">
            <div className="relative flex-1 w-full">
              <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search #GRV code, issue title, citizen name, locality, or officer…"
                className="h-9 w-full pl-9 pr-3 text-xs rounded-xl border border-slate-200 bg-slate-50 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs w-full md:w-auto">
              <select
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold focus:ring-2 focus:ring-blue-600"
              >
                <option value="All">All Departments</option>
                {departments.map((dept) => (
                  <option key={dept._id} value={dept.departmentName}>
                    {dept.departmentName}
                  </option>
                ))}
              </select>

              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold focus:ring-2 focus:ring-blue-600"
              >
                <option value="All">All Statuses</option>
                <option value="Submitted — Awaiting Validation">Awaiting Validation</option>
                <option value="Accepted and Assigned">Accepted &amp; Assigned</option>
                <option value="In Progress">In Progress</option>
                <option value="Under Manual Review">Under Manual Review</option>
                <option value="Needs More Information">Needs More Information</option>
                <option value="Resolved">Resolved</option>
                <option value="RESOLVED_AWAITING_FEEDBACK">Awaiting Confirmation</option>
                <option value="Closed">Closed</option>
                <option value="Reopened">Reopened</option>
                <option value="Rejected">Rejected</option>
              </select>

              <select
                value={selectedPriority}
                onChange={(e) => setSelectedPriority(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold focus:ring-2 focus:ring-blue-600"
              >
                <option value="All">All Priorities</option>
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
            <span>
              Showing <strong className="text-slate-900">{filteredComplaints.length}</strong> of{" "}
              {complaints.length} grievances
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
                Reset Filters
              </button>
            )}
          </div>
        </div>

        {/* Complaints Cards Grid */}
        {filteredComplaints.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 bg-white py-12 px-6 text-center text-xs text-slate-400 shadow-xs">
            No complaints match the specified filter criteria.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredComplaints.map((c) => {
              const deptName = typeof c.department === "object" ? c.department?.departmentName : c.department || "General";
              const officerName = typeof c.assignedOfficer === "object" ? c.assignedOfficer?.name : null;
              const code = c.complaintNumber || `#GRV-${String(c._id).slice(-5).toUpperCase()}`;

              return (
                <div
                  key={c._id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:shadow-md hover:border-slate-300 transition-all flex flex-col justify-between gap-4 text-xs"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-black text-blue-700 text-sm">{code}</span>
                        {(c.coCitizens?.length > 0 || c.mergedReports?.length > 0) && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 text-[10px] font-bold">
                            <GitMerge className="h-3 w-3" />
                            Merged ({1 + (c.mergedReports?.length || c.coCitizens?.length || 0)})
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={c.priority}>{c.priority}</Badge>
                        <Badge variant={c.status}>{c.status}</Badge>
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
                        <span className="font-bold text-slate-800">{deptName}</span>
                        <span>
                          {officerName ? (
                            <span className="font-bold text-slate-800 inline-flex items-center gap-1">
                              <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                              <span>{officerName}</span>
                            </span>
                          ) : (
                            <span className="text-amber-600 font-bold bg-amber-50 px-2 py-0.5 rounded-md text-[10px] border border-amber-200">
                              Queue Unassigned
                            </span>
                          )}
                        </span>
                      </div>
                      <p className="text-slate-500 truncate">
                        Citizen: <strong className="text-slate-800">{c.citizen?.name || "Citizen"}</strong>
                        {c.citizen?.email ? <span className="text-slate-400"> ({c.citizen.email})</span> : null}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setMergeModal(c);
                        setMergeTargetId("");
                      }}
                      className="font-semibold text-xs text-purple-700 hover:text-purple-900 bg-purple-50 hover:bg-purple-100 px-3 py-1.5 rounded-lg transition cursor-pointer inline-flex items-center gap-1"
                    >
                      <GitMerge className="h-3.5 w-3.5" />
                      <span>Merge</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectModal(c)}
                      className="font-semibold text-xs text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-lg transition cursor-pointer"
                    >
                      Inspect
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReassignModal(c);
                        setTargetOfficerId(c.assignedOfficer?._id || "");
                      }}
                      className="font-semibold text-xs text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg transition cursor-pointer"
                    >
                      Reassign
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
                    <Badge variant={inspectModal.priority}>{inspectModal.priority}</Badge>
                    <Badge variant={inspectModal.status}>{inspectModal.status}</Badge>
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
                  <span className="text-[10px] font-bold uppercase text-slate-400">Citizen</span>
                  <p className="font-bold text-slate-900">{inspectModal.citizen?.name || "Citizen"}</p>
                  <p className="text-slate-500">{inspectModal.citizen?.email || ""}</p>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-0.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400">Department &amp; Officer</span>
                  <p className="font-bold text-slate-900">
                    {typeof inspectModal.department === "object"
                      ? inspectModal.department?.departmentName
                      : inspectModal.department || "General"}
                  </p>
                  <p className="text-slate-500">
                    {inspectModal.assignedOfficer?.name || "Unassigned"}
                  </p>
                </div>
              </div>

              <ComplaintLocationView
                coordinates={inspectModal.coordinates}
                location={inspectModal.location}
                heightClass="h-44"
              />

              {Array.isArray(inspectModal.mergedReports) && inspectModal.mergedReports.length > 0 && (
                <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-3.5 space-y-2 text-xs">
                  <div className="flex items-center gap-1.5 font-extrabold text-purple-900">
                    <GitMerge className="h-3.5 w-3.5 text-purple-600" />
                    <span>Merged Duplicate Reports ({inspectModal.mergedReports.length})</span>
                  </div>
                  <div className="space-y-1.5">
                    {inspectModal.mergedReports.map((rep, idx) => (
                      <div key={idx} className="rounded-lg bg-white border border-purple-100 p-2.5 text-[11px]">
                        <p className="font-bold text-slate-900">
                          {rep.originalComplaintNumber || "Merged Report"} — {rep.title}
                        </p>
                        <p className="text-slate-500">
                          Filed by {rep.citizenName || "Citizen"}{rep.citizenEmail ? ` (${rep.citizenEmail})` : ""}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(inspectModal.image || inspectModal.resolutionImage) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {inspectModal.image && (
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold uppercase text-slate-400">Citizen Evidence</span>
                      <img
                        src={inspectModal.image}
                        alt="Complaint evidence"
                        className="h-36 w-full object-cover rounded-xl border border-slate-200 bg-slate-900"
                      />
                    </div>
                  )}
                  {inspectModal.resolutionImage && (
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold uppercase text-emerald-700">Officer Resolution Proof</span>
                      <img
                        src={inspectModal.resolutionImage}
                        alt="Resolution evidence"
                        className="h-36 w-full object-cover rounded-xl border border-emerald-200 bg-slate-900"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2 border-t">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setInspectModal(null)}
                  className="font-bold rounded-xl"
                >
                  Close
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
                  Reassign Officer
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
                    Reassign Grievance Officer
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
                  {reassignModal.complaintNumber || `#GRV-${reassignModal._id.slice(-5)}`} • Location: {reassignModal.location}
                </p>
              </div>

              <form onSubmit={handleReassign} className="space-y-4 text-xs">
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-slate-700">Select Municipal Officer *</Label>
                  <select
                    value={targetOfficerId}
                    onChange={(e) => setTargetOfficerId(e.target.value)}
                    required
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold focus:ring-2 focus:ring-purple-600"
                  >
                    <option value="">Select designated officer</option>
                    {officers.map((off) => {
                      const deptName = typeof off.department === "object" ? off.department?.departmentName : off.department;
                      return (
                        <option key={off._id} value={off._id}>
                          {off.name} ({deptName || "Officer"})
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
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={reassigning || !targetOfficerId}
                    className="bg-[#0E1B38] hover:bg-[#162544] text-white font-bold rounded-xl"
                  >
                    {reassigning ? "Assigning…" : "Confirm Reassignment"}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Merge Complaint Into Another (Shared ID & Citizen Visibility) */}
        {mergeModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
            <div className="relative max-w-md w-full bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-2">
                  <GitMerge className="h-5 w-5 text-purple-600" />
                  <h3 className="font-extrabold text-slate-900 text-base">
                    Merge Duplicate Complaint
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setMergeModal(null)}
                  className="rounded-full bg-slate-100 p-1.5 text-slate-500 hover:bg-slate-200 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-100 text-xs space-y-1">
                <p className="font-bold text-purple-900">
                  Selected: {mergeModal.complaintNumber || `#GRV-${String(mergeModal._id).slice(-5)}`} — {mergeModal.title}
                </p>
                <p className="text-purple-700 text-[11px]">
                  This complaint will merge into the target complaint below so both citizens share the target complaint ID and see live updates.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleMergePair(mergeTargetId, mergeModal._id);
                }}
                className="space-y-4 text-xs"
              >
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-slate-700">Merge Into Primary Complaint *</Label>
                  <select
                    value={mergeTargetId}
                    onChange={(e) => setMergeTargetId(e.target.value)}
                    required
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold focus:ring-2 focus:ring-purple-600"
                  >
                    <option value="">Select primary complaint to keep</option>
                    {complaints
                      .filter((c) => String(c._id) !== String(mergeModal._id) && !c.isClosed && c.status !== "Closed")
                      .map((c) => {
                        const code = c.complaintNumber || `#GRV-${String(c._id).slice(-5).toUpperCase()}`;
                        return (
                          <option key={c._id} value={c._id}>
                            {code} — {c.title} ({c.citizen?.name || "Citizen"})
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
                    onClick={() => setMergeModal(null)}
                    className="font-bold rounded-xl"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={merging || !mergeTargetId}
                    className="bg-[#0E1B38] hover:bg-[#162544] text-white font-bold rounded-xl"
                  >
                    {merging ? "Merging…" : "Confirm Merge"}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

export default AdminComplaints;
