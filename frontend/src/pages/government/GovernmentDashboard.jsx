import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ClipboardList,
  Clock,
  Settings2,
  ArrowRight,
  Search,
  Megaphone,
  Zap,
  ChevronRight,
  FileText,
  SlidersHorizontal,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import GovernmentLayout from "../../components/government/GovernmentLayout";
import { Button } from "../../components/ui/Button";
import { useAuth } from "../../context/AuthContext";
import complaintService from "../../services/complaintService";
import { getMergedComplaintInfo } from "../../utils/mergeDisplay";
import { resolveDepartmentTheme } from "../../utils/departmentTheme";

const STATUS_DONUT_CONFIG = [
  {
    key: "pending",
    label: "Pending Review",
    color: "#F59E0B",
    dotClass: "bg-amber-400",
  },
  {
    key: "in_progress",
    label: "In Progress",
    color: "#2563EB",
    dotClass: "bg-blue-600",
  },
  {
    key: "resolved",
    label: "Resolved",
    color: "#10B981",
    dotClass: "bg-emerald-500",
  },
  {
    key: "rejected",
    label: "Flagged / Rejected",
    color: "#EF4444",
    dotClass: "bg-rose-500",
  },
];

function classifyComplaintBucket(c) {
  if (!c) return "pending";
  if (
    c.status === "Rejected" ||
    (c.aiFlag &&
      (c.aiFlag.includes("Fake") ||
        c.aiFlag.includes("Tampered") ||
        c.aiFlag.includes("Duplicate") ||
        c.aiFlag.includes("Unrelated") ||
        c.aiFlag.includes("Non-Civic")))
  ) {
    return "rejected";
  }
  if (["Resolved", "Closed", "RESOLVED_AWAITING_FEEDBACK"].includes(c.status) || c.isClosed) {
    return "resolved";
  }
  if (["In Progress", "Assigned", "Accepted and Assigned", "Reopened"].includes(c.status)) {
    return "in_progress";
  }
  return "pending";
}

function getStatusPillStyle(status = "") {
  if (status === "Closed" || status === "Resolved" || status === "RESOLVED_AWAITING_FEEDBACK") {
    return {
      cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
      label: status === "RESOLVED_AWAITING_FEEDBACK" ? "Resolved" : status,
    };
  }
  if (status === "In Progress" || status === "Accepted and Assigned" || status === "Assigned") {
    return {
      cls: "bg-sky-50 text-sky-700 border-sky-200",
      label: status === "Accepted and Assigned" ? "Assigned" : status,
    };
  }
  if (status === "Rejected") {
    return {
      cls: "bg-rose-50 text-rose-700 border-rose-200",
      label: "Rejected",
    };
  }
  if (status === "Under Manual Review" || status === "Submitted — Awaiting Validation") {
    return {
      cls: "bg-amber-50 text-amber-800 border-amber-200",
      label: "Pending Review",
    };
  }
  return {
    cls: "bg-amber-50 text-amber-800 border-amber-200",
    label: status || "Pending Review",
  };
}

function getPriorityPillStyle(priority = "Medium") {
  if (priority === "Critical") {
    return "bg-rose-100 text-rose-800 border-rose-200 font-bold";
  }
  if (priority === "High") {
    return "bg-rose-50 text-rose-600 border-rose-200 font-semibold";
  }
  if (priority === "Low") {
    return "bg-slate-100 text-slate-600 border-slate-200 font-medium";
  }
  return "bg-indigo-50 text-indigo-700 border-indigo-200 font-semibold";
}

export function GovernmentDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [statusBucketFilter, setStatusBucketFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("All");

  useEffect(() => {
    let mounted = true;

    async function loadDashboard() {
      try {
        const [activeRes, closedRes] = await Promise.allSettled([
          complaintService.getAssignedComplaints(),
          complaintService.getOfficerClosedHistory(),
        ]);
        if (!mounted) return;
        const activeList =
          activeRes.status === "fulfilled" && Array.isArray(activeRes.value) ? activeRes.value : [];
        const closedList =
          closedRes.status === "fulfilled" && Array.isArray(closedRes.value) ? closedRes.value : [];

        if (activeRes.status === "rejected") {
          toast.error(activeRes.reason?.response?.data?.message || "Failed to load dashboard complaints.");
        }

        const mergedMap = new Map();
        [...activeList, ...closedList].forEach((item) => {
          if (item?._id) mergedMap.set(String(item._id), item);
        });
        setComplaints(Array.from(mergedMap.values()));
      } catch (err) {
        toast.error(err.response?.data?.message || "Failed to load dashboard.");
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadDashboard();
    return () => {
      mounted = false;
    };
  }, []);

  const userDeptName =
    typeof user?.department === "object" ? user?.department?.departmentName : user?.department;
  const isAdmin = user?.role === "admin";
  const deptTheme = resolveDepartmentTheme(isAdmin ? "other" : userDeptName);
  const DeptIcon = deptTheme.icon;

  const statusMetrics = useMemo(() => {
    const counts = { pending: 0, in_progress: 0, resolved: 0, rejected: 0 };
    complaints.forEach((c) => {
      const bucket = classifyComplaintBucket(c);
      counts[bucket] += 1;
    });
    const total = complaints.length;
    return {
      total,
      segments: STATUS_DONUT_CONFIG.map((cfg) => {
        const count = counts[cfg.key] || 0;
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        return { ...cfg, count, pct };
      }),
    };
  }, [complaints]);

  const urgentCount = useMemo(
    () =>
      complaints.filter(
        (c) =>
          !c.isClosed &&
          !["Resolved", "Closed", "RESOLVED_AWAITING_FEEDBACK", "Rejected"].includes(c.status) &&
          (c.priority === "Critical" || c.priority === "High")
      ).length,
    [complaints]
  );

  const filteredComplaints = useMemo(() => {
    return complaints
      .filter((c) => {
        const code = c.complaintNumber || `#GRV-${String(c._id || "").slice(-5).toUpperCase()}`;
        const q = search.trim().toLowerCase();
        const matchesSearch =
          !q ||
          c.title?.toLowerCase().includes(q) ||
          c.location?.toLowerCase().includes(q) ||
          code.toLowerCase().includes(q);

        const bucket = classifyComplaintBucket(c);
        const matchesBucket = statusBucketFilter === "all" || bucket === statusBucketFilter;
        const matchesPriority = priorityFilter === "All" || c.priority === priorityFilter;

        return matchesSearch && matchesBucket && matchesPriority;
      })
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  }, [complaints, search, statusBucketFilter, priorityFilter]);

  const donutSize = 148;
  const donutRadius = 52;
  const donutCircumference = 2 * Math.PI * donutRadius;
  let cumulativeFraction = 0;

  return (
    <GovernmentLayout
      title={userDeptName || "Government Dashboard"}
      subtitle="Manage grievances, track resolution, and ensure timely citizen service."
    >
      <div className="space-y-5 w-full min-w-0">
        {/* 1. DEPARTMENT HERO BANNER WITH DYNAMIC PER-DEPARTMENT IMAGERY */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs min-h-[195px] sm:min-h-[215px] flex items-center">
          {/* Wide Panoramic Department Banner framed cleanly on right ~64% with center-sky alignment */}
          <img
            src={deptTheme.banner}
            alt={deptTheme.bannerAlt}
            className="absolute inset-y-0 right-0 h-full w-full lg:w-[64%] object-cover object-[right_42%] pointer-events-none select-none"
          />

          {/* Smooth White Left Fade for Legibility */}
          <div className="absolute inset-0 bg-gradient-to-r from-white via-white/95 sm:via-white/60 to-transparent pointer-events-none" />

          {/* Subtle Decorative Accent Wave Along Bottom */}
          <svg
            viewBox="0 0 1200 90"
            preserveAspectRatio="none"
            className="absolute bottom-0 left-0 right-0 h-10 sm:h-12 w-full pointer-events-none opacity-85"
          >
            <path
              d="M0,65 C220,25 420,85 680,45 C890,15 1040,70 1200,40 L1200,90 L0,90 Z"
              fill={deptTheme.waveFill}
              fillOpacity="0.6"
            />
            <path
              d="M0,70 C240,35 450,85 710,50 C920,22 1060,72 1200,48"
              fill="none"
              stroke={deptTheme.waveStroke}
              strokeOpacity="0.45"
              strokeWidth="2.5"
            />
          </svg>

          {/* Left Content Block */}
          <div className="relative z-10 max-w-xl p-6 sm:p-8 space-y-3">
            <div className="flex items-center gap-3">
              <span
                className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border shadow-2xs ${deptTheme.iconWrapClass}`}
              >
                <DeptIcon className="h-5 w-5" />
              </span>
              <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900 tracking-tight leading-tight">
                {isAdmin ? "Municipal Operations Command" : userDeptName || deptTheme.label}
              </h1>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-md">
              {isAdmin
                ? "Monitor cross-department grievance queues, track field resolution, and supervise automated triage."
                : "Manage grievances, track resolution, and ensure timely citizen service."}
            </p>

            <div className="pt-1">
              <Button
                asChild
                size="sm"
                className="bg-[#0E1B38] hover:bg-[#162544] text-white font-semibold text-xs px-5 h-10 rounded-full shadow-sm gap-2 cursor-pointer"
              >
                <Link to="/government/complaints">
                  <span>Open Complaints Queue</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </div>
        </div>

        {/* 2. MAIN WORKSPACE ROW: RECENT COMPLAINTS (LEFT) + COMPLAINT STATUS DONUT (RIGHT) */}
        <div className="grid gap-5 grid-cols-1 lg:grid-cols-12 w-full min-w-0 items-stretch">
          {/* Left: Recent Complaints Table */}
          <div className="lg:col-span-8 w-full min-w-0 flex">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs w-full min-w-0 flex flex-col space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 border border-blue-100">
                    <ClipboardList className="h-4 w-4" />
                  </span>
                  <h2 className="text-base font-extrabold text-slate-900">Recent Complaints</h2>
                  {statusBucketFilter !== "all" && (
                    <button
                      type="button"
                      onClick={() => setStatusBucketFilter("all")}
                      className="text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200 rounded-full px-2.5 py-0.5 hover:bg-blue-100 cursor-pointer"
                    >
                      Clear filter &times;
                    </button>
                  )}
                </div>

                <Link
                  to="/government/complaints"
                  className="text-xs font-bold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1"
                >
                  <span>View All</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {/* Compact Search & Priority Bar */}
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="h-3.5 w-3.5 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter by ID, title, or location..."
                    className="h-8.5 w-full pl-8.5 pr-3 text-xs rounded-xl border border-slate-200 bg-slate-50/60 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-400 transition"
                  />
                </div>
                <select
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                  className="h-8.5 rounded-xl border border-slate-200 bg-slate-50/60 px-2.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-400"
                >
                  <option value="All">All Priorities</option>
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>

              {/* Crisp Executive Table */}
              <div className="overflow-x-auto w-full flex-1">
                <table className="w-full text-left text-xs min-w-[580px]">
                  <thead>
                    <tr className="border-b border-slate-200/80 text-[11px] font-bold text-slate-400">
                      <th className="pb-2.5 pr-3">ID</th>
                      <th className="pb-2.5 px-2">Title</th>
                      <th className="pb-2.5 px-2">Location</th>
                      <th className="pb-2.5 px-2">Priority</th>
                      <th className="pb-2.5 px-2">Status</th>
                      <th className="pb-2.5 pl-2 text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-slate-400">
                          Loading recent complaints…
                        </td>
                      </tr>
                    ) : filteredComplaints.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center">
                          <FileText className="h-7 w-7 mx-auto text-slate-300 mb-2" />
                          <p className="font-bold text-slate-700 text-xs">No complaints found</p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {complaints.length === 0
                              ? "Your department queue has no active grievances."
                              : "Try clearing your search or status filter."}
                          </p>
                        </td>
                      </tr>
                    ) : (
                      filteredComplaints.slice(0, 5).map((c) => {
                        const code =
                          c.complaintNumber || `#GRV-${String(c._id || "").slice(-5).toUpperCase()}`;
                        const { cls: statusCls, label: statusLabel } = getStatusPillStyle(c.status);
                        const mergeInfo = getMergedComplaintInfo(c);

                        return (
                          <tr
                            key={c._id}
                            onClick={() => navigate(`/government/complaints?id=${c._id}`)}
                            className="hover:bg-slate-50/80 transition cursor-pointer group"
                          >
                            <td className="py-3 pr-3 whitespace-nowrap">
                              <span className="font-sans text-xs font-extrabold text-slate-900 group-hover:text-blue-600 tabular-nums">
                                {code}
                              </span>
                              {mergeInfo.hasMerged && (
                                <span className="block text-[9px] font-bold text-purple-700 mt-0.5">
                                  {mergeInfo.badgeLabel}
                                </span>
                              )}
                            </td>

                            <td className="py-3 px-2 font-semibold text-slate-800 max-w-[170px] truncate">
                              {c.title}
                            </td>

                            <td className="py-3 px-2 text-slate-500 max-w-[160px] truncate text-[11px]">
                              {c.location || "Not specified"}
                            </td>

                            <td className="py-3 px-2 whitespace-nowrap">
                              <span
                                className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] ${getPriorityPillStyle(
                                  c.priority
                                )}`}
                              >
                                {c.priority || "Medium"}
                              </span>
                            </td>

                            <td className="py-3 px-2 whitespace-nowrap">
                              <span
                                className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${statusCls}`}
                              >
                                {statusLabel}
                              </span>
                            </td>

                            <td className="py-3 pl-2 text-right whitespace-nowrap text-slate-500 font-medium text-[11px]">
                              {c.createdAt
                                ? new Date(c.createdAt).toLocaleDateString("en-GB", {
                                    day: "numeric",
                                    month: "short",
                                  })
                                : "—"}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Right: Complaint Status Donut Chart */}
          <div className="lg:col-span-4 w-full min-w-0 flex">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs w-full min-w-0 flex flex-col justify-between space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 border border-blue-100">
                    <Settings2 className="h-4 w-4" />
                  </span>
                  <h2 className="text-base font-extrabold text-slate-900">Complaint Status</h2>
                </div>
                {urgentCount > 0 && (
                  <span className="rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                    {urgentCount} Urgent
                  </span>
                )}
              </div>

              {/* Donut Graphic + Legend */}
              <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center justify-between gap-4 my-auto py-2">
                <div className="relative flex items-center justify-center shrink-0">
                  <svg
                    width={donutSize}
                    height={donutSize}
                    viewBox={`0 0 ${donutSize} ${donutSize}`}
                    className="-rotate-90"
                  >
                    <circle
                      cx={donutSize / 2}
                      cy={donutSize / 2}
                      r={donutRadius}
                      fill="transparent"
                      stroke="#F1F5F9"
                      strokeWidth="16"
                    />
                    {statusMetrics.total > 0 &&
                      statusMetrics.segments.map((seg) => {
                        if (seg.count <= 0) return null;
                        const fraction = seg.count / statusMetrics.total;
                        const dashLength = Math.max(2, fraction * donutCircumference - 2);
                        const dashOffset = -cumulativeFraction * donutCircumference;
                        cumulativeFraction += fraction;

                        return (
                          <circle
                            key={seg.key}
                            cx={donutSize / 2}
                            cy={donutSize / 2}
                            r={donutRadius}
                            fill="transparent"
                            stroke={seg.color}
                            strokeWidth="16"
                            strokeDasharray={`${dashLength} ${donutCircumference}`}
                            strokeDashoffset={dashOffset}
                            className="transition-all duration-500 cursor-pointer hover:opacity-85"
                            onClick={() =>
                              setStatusBucketFilter((prev) => (prev === seg.key ? "all" : seg.key))
                            }
                          />
                        );
                      })}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-2xl font-extrabold text-slate-900 leading-none">
                      {statusMetrics.total}
                    </span>
                    <span className="text-[11px] font-medium text-slate-400 mt-1">total</span>
                  </div>
                </div>

                {/* Status Legend List */}
                <div className="w-full space-y-2.5 text-xs">
                  {statusMetrics.segments.map((seg) => {
                    const isSelected = statusBucketFilter === seg.key;
                    return (
                      <button
                        key={seg.key}
                        type="button"
                        onClick={() =>
                          setStatusBucketFilter((prev) => (prev === seg.key ? "all" : seg.key))
                        }
                        className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 transition cursor-pointer text-left ${
                          isSelected
                            ? "bg-slate-100 ring-1 ring-slate-300"
                            : "hover:bg-slate-50"
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${seg.dotClass}`} />
                          <span className="font-medium text-slate-700 truncate">{seg.label}</span>
                        </span>
                        <span className="font-bold text-slate-900 shrink-0 tabular-nums">
                          {seg.count}{" "}
                          <span className="font-normal text-slate-400">({seg.pct}%)</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 3. QUICK ACTIONS ROW */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 border border-blue-100">
              <Zap className="h-4 w-4" />
            </span>
            <h2 className="text-base font-extrabold text-slate-900">Quick Actions</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <Link
              to="/government/complaints"
              className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/50 hover:bg-white hover:border-blue-300 hover:shadow-xs px-4 py-3.5 transition group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600 border border-blue-100">
                  <ClipboardList className="h-4 w-4" />
                </span>
                <span className="font-semibold text-xs text-slate-800 truncate group-hover:text-blue-700">
                  Department Queue
                </span>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition shrink-0" />
            </Link>

            <Link
              to="/government/complaints?tab=review"
              className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/50 hover:bg-white hover:border-blue-300 hover:shadow-xs px-4 py-3.5 transition group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600 border border-amber-100">
                  <Clock className="h-4 w-4" />
                </span>
                <span className="font-semibold text-xs text-slate-800 truncate group-hover:text-blue-700">
                  Pending Review
                </span>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition shrink-0" />
            </Link>

            <Link
              to="/government/announcements"
              className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/50 hover:bg-white hover:border-blue-300 hover:shadow-xs px-4 py-3.5 transition group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100">
                  <Megaphone className="h-4 w-4" />
                </span>
                <span className="font-semibold text-xs text-slate-800 truncate group-hover:text-blue-700">
                  Directives &amp; Notices
                </span>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition shrink-0" />
            </Link>

            <Link
              to={urgentCount > 0 ? "/government/complaints?priority=Urgent" : "/government/settings"}
              className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/50 hover:bg-white hover:border-blue-300 hover:shadow-xs px-4 py-3.5 transition group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border ${
                    urgentCount > 0
                      ? "bg-rose-50 text-rose-600 border-rose-100"
                      : "bg-slate-100 text-slate-600 border-slate-200"
                  }`}
                >
                  {urgentCount > 0 ? (
                    <ShieldAlert className="h-4 w-4" />
                  ) : (
                    <SlidersHorizontal className="h-4 w-4" />
                  )}
                </span>
                <span className="font-semibold text-xs text-slate-800 truncate group-hover:text-blue-700">
                  {urgentCount > 0 ? `Urgent Actions (${urgentCount})` : "Portal Settings"}
                </span>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition shrink-0" />
            </Link>
          </div>
        </div>
      </div>
    </GovernmentLayout>
  );
}

export default GovernmentDashboard;
