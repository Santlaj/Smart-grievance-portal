import React, { useEffect, useState, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  Shield,
  Building2,
  Users,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ArrowRight,
  TrendingUp,
  BarChart3,
  Star,
  ExternalLink,
  RefreshCw,
  Droplets,
  Compass,
  Trash2,
  Zap,
  ShieldAlert,
  FolderOpen,
  UserCheck,
  Award,
  Sparkles,
  Megaphone,
  UserPlus,
  GitMerge,
} from "lucide-react";
import { toast } from "sonner";
import AdminLayout from "../../components/admin/AdminLayout";
import { Button } from "../../components/ui/Button";
import { useLanguage } from "../../context/LanguageContext";
import adminService from "../../services/adminService";

const DEPARTMENT_ICONS = {
  roads: Compass,
  water: Droplets,
  sanitation: Trash2,
  electricity: Zap,
  safety: ShieldAlert,
  other: FolderOpen,
};

function getDeptKey(name = "") {
  const lower = name.toLowerCase();
  if (lower.includes("road") || lower.includes("pothole")) return "roads";
  if (lower.includes("water") || lower.includes("drain")) return "water";
  if (lower.includes("sanitation") || lower.includes("garbage") || lower.includes("waste")) return "sanitation";
  if (lower.includes("electric") || lower.includes("power")) return "electricity";
  if (lower.includes("safety") || lower.includes("hazard")) return "safety";
  return "other";
}

export function AdminDashboard() {
  const { t, formatNumber } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [activeGraphTab, setActiveGraphTab] = useState("departments"); // "departments" | "officers"
  const [autoMergeEnabled, setAutoMergeEnabled] = useState(false);
  const [savingAutoMerge, setSavingAutoMerge] = useState(false);

  const loadStats = async () => {
    setLoading(true);
    try {
      const [data, settingsData] = await Promise.all([
        adminService.getStats(),
        adminService.getSettings().catch(() => null),
      ]);
      setStats(data);
      if (settingsData && typeof settingsData.autoMergeEnabled === "boolean") {
        setAutoMergeEnabled(settingsData.autoMergeEnabled);
      }
    } catch (err) {
      console.error("Admin stats error:", err);
      toast.error(t("Failed to load live administrative statistics."));
    } finally {
      setLoading(false);
    }
  };

  const handleToggleAutoMerge = async () => {
    const nextValue = !autoMergeEnabled;
    setSavingAutoMerge(true);
    try {
      const res = await adminService.updateSettings({ autoMergeEnabled: nextValue });
      setAutoMergeEnabled(Boolean(res?.autoMergeEnabled));
      toast.success(
        res?.message || (nextValue ? t("Auto-Merge enabled.") : t("Auto-Merge disabled."))
      );
      if ((res?.mergedCount || 0) > 0) {
        await loadStats();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || t("Could not update Auto-Merge setting."));
    } finally {
      setSavingAutoMerge(false);
    }
  };

  useEffect(() => {
    loadStats();
    const interval = setInterval(() => loadStats(), 30000);
    return () => clearInterval(interval);
  }, []);

  const summary = stats?.summary || {
    totalComplaints: 0,
    resolvedCount: 0,
    inProgressCount: 0,
    pendingCount: 0,
    rejectedCount: 0,
    overallResolutionRate: 0,
    totalDepartments: 0,
    totalOfficers: 0,
  };

  const departments = stats?.departmentBreakdown || [];
  const officers = stats?.officerPerformance || [];

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* ================= 1. HEADER ================= */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {t("Admin Overview")}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              {t("{{officers}} officers across {{depts}} departments • {{rate}}% overall resolution rate", {
                officers: formatNumber(summary.totalOfficers || officers.length),
                depts: formatNumber(summary.totalDepartments || departments.length),
                rate: formatNumber(summary.overallResolutionRate),
              })}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={loadStats}
              disabled={loading}
              className="font-semibold rounded-xl text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
              <span>{t("Refresh")}</span>
            </Button>

            <Button
              asChild
              size="sm"
              className="bg-[#0E1B38] hover:bg-[#162544] text-white font-bold rounded-xl text-xs"
            >
              <Link to="/admin/officers?add=true">
                <UserPlus className="h-3.5 w-3.5 mr-1.5" />
                <span>{t("Add Officer")}</span>
              </Link>
            </Button>

            <Button
              asChild
              variant="outline"
              size="sm"
              className="font-semibold rounded-xl text-xs"
            >
              <Link to="/admin/officers">
                <Users className="h-3.5 w-3.5 mr-1.5" />
                <span>{t("Officers")}</span>
              </Link>
            </Button>

            <Button
              asChild
              variant="outline"
              size="sm"
              className="font-semibold rounded-xl text-xs"
            >
              <Link to="/admin/directives">
                <Megaphone className="h-3.5 w-3.5 mr-1.5" />
                <span>{t("Directives")}</span>
              </Link>
            </Button>
          </div>
        </div>

        {/* ================= AUTO-MERGE SETTING BAR ================= */}
        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <span
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border ${
                autoMergeEnabled
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-slate-100 text-slate-600 border-slate-200"
              }`}
            >
              <GitMerge className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                {t("Auto-Merge Duplicate Complaints")}
              </p>
              <p className="text-[11px] text-slate-500">
                {autoMergeEnabled
                  ? t("ON — Matching complaints in the same area automatically merge under one shared ID visible to all citizens.")
                  : t("OFF — Department officers review and merge matching complaints manually in their queue.")}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={autoMergeEnabled}
            disabled={savingAutoMerge}
            onClick={handleToggleAutoMerge}
            className={`inline-flex items-center gap-2.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold border transition cursor-pointer shrink-0 ${
              autoMergeEnabled
                ? "bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700"
                : "bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200"
            } ${savingAutoMerge ? "opacity-60 cursor-not-allowed" : ""}`}
          >
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                autoMergeEnabled ? "bg-white" : "bg-slate-400"
              }`}
            />
            <span>{savingAutoMerge ? t("Saving...") : autoMergeEnabled ? t("ON") : t("OFF")}</span>
          </button>
        </div>

        {/* ================= 2. EXECUTIVE KPI CARDS ================= */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5 sm:gap-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-1">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
              {t("Total Grievances")}
            </span>
            <p className="text-2xl font-black text-slate-900">{formatNumber(summary.totalComplaints)}</p>
            <p className="text-[11px] text-slate-500 font-medium">{t("All municipal wards")}</p>
          </div>

          <div className="rounded-2xl border border-emerald-200/90 bg-emerald-50/50 p-4 shadow-sm space-y-1">
            <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block">
              {t("Resolved Cases")}
            </span>
            <p className="text-2xl font-black text-emerald-900">{formatNumber(summary.resolvedCount)}</p>
            <p className="text-[11px] text-emerald-700 font-bold">
              {formatNumber(summary.overallResolutionRate)}% {t("Resolution Rate")}
            </p>
          </div>

          <div className="rounded-2xl border border-blue-200/90 bg-blue-50/50 p-4 shadow-sm space-y-1">
            <span className="text-[11px] font-bold text-blue-700 uppercase tracking-wider block">
              {t("In Progress Work")}
            </span>
            <p className="text-2xl font-black text-blue-900">{formatNumber(summary.inProgressCount)}</p>
            <p className="text-[11px] text-blue-700 font-medium">{t("Active on-site crews")}</p>
          </div>

          <div className="rounded-2xl border border-amber-200/90 bg-amber-50/50 p-4 shadow-sm space-y-1">
            <span className="text-[11px] font-bold text-amber-700 uppercase tracking-wider block">
              {t("Pending / Triage")}
            </span>
            <p className="text-2xl font-black text-amber-900">{formatNumber(summary.pendingCount)}</p>
            <p className="text-[11px] text-amber-700 font-medium">{t("Awaiting field action")}</p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-1">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
              {t("Departments")}
            </span>
            <p className="text-2xl font-black text-slate-900">{formatNumber(summary.totalDepartments ?? departments.length)}</p>
            <p className="text-[11px] text-slate-500 font-medium">{t("All queues active")}</p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-1">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
              {t("Active Officers")}
            </span>
            <p className="text-2xl font-black text-slate-900">{formatNumber(summary.totalOfficers ?? officers.length)}</p>
            <p className="text-[11px] text-slate-500 font-medium">{t("Commissioned staff")}</p>
          </div>
        </div>

        {/* ================= 3. PERFORMANCE GRAPHS & RESOLUTION CHARTS ================= */}
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-card space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4">
            <div>
              <div className="flex items-center gap-2">
                <BarChart3 className="h-5 w-5 text-blue-600" />
                <h2 className="text-lg font-black text-slate-900 tracking-tight">
                  {t("Resolution & Workload Overview")}
                </h2>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {t("Resolved, in progress, and pending complaints across departments and officers.")}
              </p>
            </div>

            {/* Toggle Graph View */}
            <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-slate-100 text-xs">
              <button
                type="button"
                onClick={() => setActiveGraphTab("departments")}
                className={`px-3.5 py-1.5 rounded-xl font-bold transition cursor-pointer ${
                  activeGraphTab === "departments"
                    ? "bg-white text-[#0E1B38] shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {t("By Department")}
              </button>
              <button
                type="button"
                onClick={() => setActiveGraphTab("officers")}
                className={`px-3.5 py-1.5 rounded-xl font-bold transition cursor-pointer ${
                  activeGraphTab === "officers"
                    ? "bg-white text-[#0E1B38] shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {t("By Officer Performance")}
              </button>
            </div>
          </div>

          {/* GRAPH A: DEPARTMENT COMPARATIVE RESOLUTION GRAPH */}
          {activeGraphTab === "departments" && (
            <div className="space-y-3 animate-in fade-in duration-200">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pb-1">
                <span className="font-bold uppercase tracking-wider text-slate-400 text-[10px]">
                  {t("Department Resolution Breakdown")}
                </span>
                <div className="flex items-center gap-4 text-[11px] font-semibold">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    {t("Resolved")}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-blue-500" />
                    {t("In Progress")}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-amber-400" />
                    {t("Pending")}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-100 bg-slate-50/40">
                {departments.map((dept) => {
                  const Icon = DEPARTMENT_ICONS[getDeptKey(dept.departmentName)] || Building2;
                  const total = Math.max(dept.total, 1);
                  const resPct = Math.round((dept.resolved / total) * 100);
                  const progPct = Math.round((dept.inProgress / total) * 100);
                  const pendPct = Math.round((dept.pending / total) * 100);

                  return (
                    <div
                      key={dept._id || dept.departmentName}
                      className="px-4 py-3.5 hover:bg-white transition flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0 md:w-64 shrink-0">
                        <span className="grid h-8 w-8 place-items-center rounded-xl bg-white border border-slate-200 text-slate-700 shadow-2xs shrink-0">
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <span className="font-bold text-sm text-slate-900 block truncate">
                            {t(dept.departmentName)}
                          </span>
                          <span className="text-[11px] text-slate-500 block truncate">
                            {dept.officers?.length > 0
                              ? `${t("Head")}: ${dept.officers[0].name}`
                              : t("No officer assigned")}
                          </span>
                        </div>
                      </div>

                      <div className="flex-1 max-w-md space-y-1.5">
                        <div className="h-2 w-full rounded-full bg-slate-200/80 overflow-hidden flex">
                          <div
                            style={{ width: `${resPct}%` }}
                            className="bg-emerald-500 h-full transition-all duration-500"
                            title={`${t("Resolved")}: ${formatNumber(dept.resolved)} (${formatNumber(resPct)}%)`}
                          />
                          <div
                            style={{ width: `${progPct}%` }}
                            className="bg-blue-500 h-full transition-all duration-500"
                            title={`${t("In Progress")}: ${formatNumber(dept.inProgress)} (${formatNumber(progPct)}%)`}
                          />
                          <div
                            style={{ width: `${pendPct}%` }}
                            className="bg-amber-400 h-full transition-all duration-500"
                            title={`${t("Pending")}: ${formatNumber(dept.pending)} (${formatNumber(pendPct)}%)`}
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 font-medium">
                          <span className="text-emerald-700 font-semibold">{formatNumber(dept.resolved)} {t("Resolved")}</span>
                          <span className="text-blue-700 font-semibold">{formatNumber(dept.inProgress)} {t("In Progress")}</span>
                          <span className="text-amber-700 font-semibold">{formatNumber(dept.pending)} {t("Pending")}</span>
                        </div>
                      </div>

                      <div className="flex items-center md:justify-end gap-2.5 text-xs shrink-0 md:w-40">
                        <span className="font-black text-slate-900">
                          {formatNumber(dept.total)} <span className="font-medium text-slate-500">{t("Cases")}</span>
                        </span>
                        {dept.total > 0 && (
                          <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
                            {formatNumber(dept.resolutionRate)}%
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* GRAPH B: OFFICER RESOLUTION PERFORMANCE & LEADERBOARD */}
          {activeGraphTab === "officers" && (
            <div className="space-y-3 animate-in fade-in duration-200">
              <div className="flex items-center justify-between text-xs text-slate-500 pb-1">
                <span className="font-bold uppercase tracking-wider text-slate-400 text-[10px]">
                  {t("Officer Name & Assigned Division")}
                </span>
                <span className="font-bold uppercase tracking-wider text-slate-400 text-[10px]">
                  {t("Resolved vs Total Assigned")}
                </span>
              </div>

              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-100 bg-slate-50/40">
                {officers.map((off) => {
                  const total = Math.max(off.totalCases, 1);
                  const resPct = Math.round((off.resolvedCases / total) * 100);

                  return (
                    <div
                      key={off._id}
                      className="px-4 py-3.5 hover:bg-white transition flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0 md:w-64 shrink-0">
                        <div className="grid h-8 w-8 place-items-center rounded-xl bg-[#0E1B38] text-white font-bold text-xs shadow-2xs shrink-0">
                          {off.name.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-sm text-slate-900 truncate">{off.name}</span>
                            {off.avgRating != null && off.avgRating !== "" && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded-md border border-amber-200 shrink-0">
                                <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
                                {formatNumber(off.avgRating)}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-500 block truncate">
                            {t(off.department)}
                          </span>
                        </div>
                      </div>

                      <div className="flex-1 max-w-md space-y-1.5">
                        <div className="h-2 w-full rounded-full bg-slate-200/80 overflow-hidden">
                          <div
                            style={{ width: `${resPct}%` }}
                            className="h-full bg-gradient-to-r from-blue-600 to-emerald-500 rounded-full transition-all duration-500"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 font-medium">
                          <span>{t("{{count}} in progress", { count: formatNumber(off.inProgressCases) })}</span>
                          <span>{t("{{count}} pending", { count: formatNumber(off.pendingCases) })}</span>
                        </div>
                      </div>

                      <div className="flex items-center md:justify-end gap-2.5 text-xs shrink-0 md:w-44">
                        <span className="font-black text-slate-900">
                          {formatNumber(off.resolvedCases)}/{formatNumber(off.totalCases)} <span className="font-medium text-slate-500">{t("Resolved")}</span>
                        </span>
                        {off.totalCases > 0 && (
                          <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
                            {formatNumber(off.resolutionRate)}%
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* ================= 4. ALL DEPARTMENTS DIRECTORY GRID ================= */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-black text-slate-900 tracking-tight flex items-center gap-2">
                <Building2 className="h-5 w-5 text-blue-600" />
                <span>{t("Departments")}</span>
              </h2>
              <p className="text-xs text-slate-500">
                {t("Departmental queues, assigned officers, and live resolution status.")}
              </p>
            </div>
            <Button asChild variant="outline" size="sm" className="font-bold rounded-xl text-xs">
              <Link to="/admin/complaints">{t("View All Queues →")}</Link>
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {departments.map((dept) => {
              const Icon = DEPARTMENT_ICONS[getDeptKey(dept.departmentName)] || Building2;
              const officerName = dept.officers?.[0]?.name || t("Unassigned");
              const officerEmail = dept.officers?.[0]?.email || t("No officer assigned");

              return (
                <div
                  key={dept._id || dept.departmentName}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card hover:shadow-md transition-all space-y-4 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-blue-700 border border-blue-200 shadow-2xs">
                          <Icon className="h-5 w-5" />
                        </span>
                        <div>
                          <h3 className="font-extrabold text-sm text-slate-900 leading-tight">
                            {t(dept.departmentName)}
                          </h3>
                          <span className="text-[11px] text-slate-400 font-medium">
                            {t("{{count}} Grievances Filed", { count: formatNumber(dept.total) })}
                          </span>
                        </div>
                      </div>

                      <span className="rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-black">
                        {formatNumber(dept.resolutionRate)}%
                      </span>
                    </div>

                    <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">
                      {t(dept.description)}
                    </p>

                    {/* Assigned Officer Pill */}
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <UserCheck className="h-4 w-4 text-blue-600 shrink-0" />
                        <div className="min-w-0 leading-tight">
                          <span className="font-bold text-slate-800 truncate block text-[11px]">
                            {officerName}
                          </span>
                          <span className="text-[10px] text-slate-400 truncate block">
                            {officerEmail}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Metrics 3-Col */}
                    <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                      <div className="p-2 rounded-xl bg-emerald-50/70 border border-emerald-100">
                        <span className="text-base font-black text-emerald-900 block leading-tight">
                          {formatNumber(dept.resolved)}
                        </span>
                        <span className="text-[10px] font-bold text-emerald-700">{t("Resolved")}</span>
                      </div>
                      <div className="p-2 rounded-xl bg-blue-50/70 border border-blue-100">
                        <span className="text-base font-black text-blue-900 block leading-tight">
                          {formatNumber(dept.inProgress)}
                        </span>
                        <span className="text-[10px] font-bold text-blue-700">{t("In Progress")}</span>
                      </div>
                      <div className="p-2 rounded-xl bg-amber-50/70 border border-amber-100">
                        <span className="text-base font-black text-amber-900 block leading-tight">
                          {formatNumber(dept.pending)}
                        </span>
                        <span className="text-[10px] font-bold text-amber-700">{t("Pending")}</span>
                      </div>
                    </div>
                  </div>

                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="w-full font-bold text-xs rounded-xl"
                  >
                    <Link to={`/admin/complaints?dept=${encodeURIComponent(dept.departmentName)}`}>
                      <span>{t("Open Department Queue")}</span>
                      <ArrowRight className="h-3 w-3 ml-1.5" />
                    </Link>
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}

export default AdminDashboard;
