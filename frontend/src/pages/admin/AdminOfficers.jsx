import React, { useEffect, useState, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Users,
  Building2,
  PlusCircle,
  Search,
  CheckCircle2,
  Mail,
  Phone,
  MapPin,
  Star,
  RefreshCw,
  X,
  Shield,
  ArrowRight,
  ShieldAlert,
  ArrowRightLeft,
  KeyRound,
  Send,
  AlertTriangle,
  Lock,
  Unlock,
  ClipboardList,
  Compass,
  Droplets,
  Trash2,
  Zap,
  FolderOpen,
  Sliders,
  Check,
} from "lucide-react";
import { toast } from "sonner";
import AdminLayout from "../../components/admin/AdminLayout";
import AddOfficerSection from "../../components/admin/AddOfficerSection";
import { Button } from "../../components/ui/Button";
import { Input, Label, Textarea } from "../../components/ui/Input";
import { useLanguage } from "../../context/LanguageContext";
import adminService from "../../services/adminService";
import departmentService from "../../services/departmentService";

function RoadIcon({ className = "h-5 w-5" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M5 20L9 4" />
      <path d="M19 20L15 4" />
      <path d="M12 5v3" />
      <path d="M12 11v3" />
      <path d="M12 17v3" />
    </svg>
  );
}

function BroomIcon({ className = "h-5 w-5" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M16 3l-5 8" />
      <path d="M7.5 11.5l5 3-3.5 6.5-6-3.5 4.5-6z" />
      <path d="M6 19l1.5-2.5" />
      <path d="M9 14l4 2.4" />
      <path d="M18 7l1.5-.5M19 11l1.5.5" />
    </svg>
  );
}

function WaterDropIcon({ className = "h-5 w-5" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M12 3s5.5 6.2 5.5 10a5.5 5.5 0 1 1-11 0c0-3.8 5.5-10 5.5-10z" />
      <path d="M6 20c1.5-.8 3-.8 4.5 0s3 .8 4.5 0 3-.8 4.5 0" />
    </svg>
  );
}

function getDeptStyle(name = "") {
  const lower = name.toLowerCase();
  if (lower.includes("road") || lower.includes("pothole") || lower.includes("infra")) {
    return {
      icon: RoadIcon,
      shortLabel: "Roads & Infrastructure",
      iconClass: "text-slate-800",
      activeIconClass: "text-amber-300",
      color: "text-slate-700 bg-slate-100 border-slate-200",
    };
  }
  if (lower.includes("water") || lower.includes("drain") || lower.includes("jal")) {
    return {
      icon: WaterDropIcon,
      shortLabel: "Water Supply",
      iconClass: "text-blue-600",
      activeIconClass: "text-sky-300",
      color: "text-blue-600 bg-blue-50 border-blue-200",
    };
  }
  if (lower.includes("sanitation") || lower.includes("garbage") || lower.includes("waste")) {
    return {
      icon: BroomIcon,
      shortLabel: "Sanitation",
      iconClass: "text-emerald-600",
      activeIconClass: "text-emerald-300",
      color: "text-emerald-600 bg-emerald-50 border-emerald-200",
    };
  }
  if (lower.includes("electric") || lower.includes("power")) {
    return {
      icon: Zap,
      shortLabel: "Electricity",
      iconClass: "text-amber-500",
      activeIconClass: "text-yellow-400 fill-yellow-400",
      color: "text-amber-500 bg-amber-50 border-amber-200",
    };
  }
  if (lower.includes("safety") || lower.includes("hazard")) {
    return {
      icon: ShieldAlert,
      shortLabel: "Disaster / Safety",
      iconClass: "text-red-600",
      activeIconClass: "text-rose-400",
      color: "text-rose-600 bg-rose-50 border-rose-200",
    };
  }
  return {
    icon: Building2,
    shortLabel: name,
    iconClass: "text-purple-600",
    activeIconClass: "text-purple-300",
    color: "text-purple-600 bg-purple-50 border-purple-200",
  };
}

export function AdminOfficers() {
  const { t, formatNumber } = useLanguage();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [departmentsList, setDepartmentsList] = useState([]);
  const [search, setSearch] = useState("");
  const [selectedDeptFilter, setSelectedDeptFilter] = useState("All");

  // Selected Officer for Action Modals
  const [activeOfficer, setActiveOfficer] = useState(null);
  const [actionType, setActionType] = useState(null); // 'transfer' | 'directive' | 'password' | 'suspend' | null
  const [actionSubmitting, setActionSubmitting] = useState(false);

  // Transfer State
  const [newDepartment, setNewDepartment] = useState("");

  // Directive State
  const [directiveForm, setDirectiveForm] = useState({
    title: "",
    message: "",
    priority: "High",
    directiveType: "Official Memo",
    deadlineDate: "",
  });

  // Password Reset State
  const [newPassword, setNewPassword] = useState("");

  const [showAddSection, setShowAddSection] = useState(searchParams.get("add") === "true");
  const [addDeptDefault, setAddDeptDefault] = useState("");

  const loadData = async () => {
    setLoading(true);
    try {
      const [data, depts] = await Promise.all([
        adminService.getStats(),
        departmentService.getDepartments().catch(() => []),
      ]);
      setStats(data);
      const deptSource = Array.isArray(depts) && depts.length > 0 ? depts : data?.departmentBreakdown || [];
      setDepartmentsList(deptSource);
      if (deptSource.length > 0) {
        setAddDeptDefault((prev) => prev || deptSource[0].departmentName);
      }
    } catch {
      toast.error(t("Failed to load officers directory."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const officers = stats?.officerPerformance || [];

  const liveDepartments = useMemo(() => {
    const map = new Map();
    departmentsList.forEach((d) => {
      if (d?.departmentName) {
        const style = getDeptStyle(d.departmentName);
        map.set(d.departmentName, { name: d.departmentName, ...style });
      }
    });
    officers.forEach((off) => {
      const dName = off.department || "Unassigned";
      if (!map.has(dName)) {
        const style = getDeptStyle(dName);
        map.set(dName, { name: dName, ...style });
      }
    });
    return Array.from(map.values());
  }, [departmentsList, officers]);

  // Group officers by department name
  const departmentOfficersMap = useMemo(() => {
    const map = {};
    liveDepartments.forEach((d) => {
      map[d.name] = [];
    });
    officers.forEach((off) => {
      const key = off.department || "Unassigned";
      if (!map[key]) map[key] = [];
      map[key].push(off);
    });
    return map;
  }, [officers, liveDepartments]);

  // Filtered officers list
  const filteredOfficers = useMemo(() => {
    const q = String(search || "").toLowerCase();
    return officers.filter((off) => {
      const offDept =
        off.department && typeof off.department === "object"
          ? off.department.departmentName || ""
          : off.department || "";
      const matchesSearch =
        String(off.name || "").toLowerCase().includes(q) ||
        String(off.email || "").toLowerCase().includes(q) ||
        String(offDept).toLowerCase().includes(q);

      const matchesDept =
        selectedDeptFilter === "All" ||
        (off.department || "Unassigned") === selectedDeptFilter;

      return matchesSearch && matchesDept;
    });
  }, [officers, search, selectedDeptFilter]);

  // POWER 1: TRANSFER DEPARTMENT
  const handleTransferDepartment = async () => {
    if (!activeOfficer) return;
    setActionSubmitting(true);
    try {
      await adminService.updateOfficer(activeOfficer._id, {
        department: newDepartment,
      });
      toast.success(
        t("Transferred {name} to {department}!", {
          name: activeOfficer.name,
          department: t(newDepartment),
        })
      );
      setActionType(null);
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || t("Failed to transfer officer"));
    } finally {
      setActionSubmitting(false);
    }
  };

  // POWER 2: TOGGLE SUSPEND / RESTORE
  const handleToggleSuspend = async (officer) => {
    const nextStatus = !officer.isSuspended;
    try {
      await adminService.updateOfficer(officer._id, {
        isSuspended: nextStatus,
      });
      toast.success(
        nextStatus
          ? t("Officer {name} has been SUSPENDED from portal access.", { name: officer.name })
          : t("Officer {name} commission RESTORED to active service.", { name: officer.name })
      );
      setActionType(null);
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || t("Status update failed"));
    }
  };

  // POWER 3: RESET PASSWORD
  const handleResetPassword = async () => {
    if (!activeOfficer || !newPassword || newPassword.length < 6) {
      toast.error(t("Password must be at least 6 characters long."));
      return;
    }
    setActionSubmitting(true);
    try {
      await adminService.updateOfficer(activeOfficer._id, {
        newPassword,
      });
      toast.success(t("Access password for {name} reset successfully!", { name: activeOfficer.name }));
      setActionType(null);
      setNewPassword("");
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || t("Password reset failed"));
    } finally {
      setActionSubmitting(false);
    }
  };

  // POWER 4: SEND ADMINISTRATIVE DIRECTIVE TO OFFICER
  const handleSendDirective = async () => {
    if (!activeOfficer || !directiveForm.title.trim() || !directiveForm.message.trim()) {
      toast.error(t("Please provide both directive title and instructions."));
      return;
    }
    setActionSubmitting(true);
    try {
      await adminService.sendDirective({
        title: directiveForm.title.trim(),
        message: directiveForm.message.trim(),
        priority: directiveForm.priority,
        directiveType: directiveForm.directiveType,
        targetAudience: "department_officers",
        targetDepartmentName: activeOfficer.department,
        deadlineDate: directiveForm.deadlineDate,
      });
      toast.success(
        t("Executive Directive issued to {name} ({department})!", {
          name: activeOfficer.name,
          department: t(activeOfficer.department),
        })
      );
      setActionType(null);
      setDirectiveForm({
        title: "",
        message: "",
        priority: "High",
        directiveType: "Official Memo",
        deadlineDate: "",
      });
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || t("Failed to dispatch directive"));
    } finally {
      setActionSubmitting(false);
    }
  };

  const handleDeleteOfficer = async (off) => {
    if (!window.confirm(t("Decommission and remove officer {name} ({email})?", { name: off.name, email: off.email }))) return;
    try {
      await adminService.deleteOfficer(off._id);
      toast.success(t("Officer {name} removed.", { name: off.name }));
      setActionType(null);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || t("Failed to remove officer"));
    }
  };

  const openAddSection = (deptName = liveDepartments[0]?.name || "") => {
    setAddDeptDefault(deptName);
    setShowAddSection(true);
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* ================= 1. HEADER ================= */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {t("Manage Officers")}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              {formatNumber(officers.length)} {t("officers across")}{" "}
              {formatNumber(liveDepartments.filter((d) => (departmentOfficersMap[d.name]?.length || 0) > 0).length)}{" "}
              {t("departments. Add staff, transfer departments, or update account access.")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={loadData}
              disabled={loading}
              className="font-semibold rounded-xl text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
              <span>{t("Refresh")}</span>
            </Button>
            <Button
              size="sm"
              onClick={() => (showAddSection ? setShowAddSection(false) : openAddSection())}
              className="bg-[#0E1B38] hover:bg-[#162544] text-white font-bold rounded-xl text-xs"
            >
              <PlusCircle className="h-4 w-4 mr-1.5" />
              <span>{showAddSection ? t("Hide Form") : t("Add Officer")}</span>
            </Button>
          </div>
        </div>

        <AddOfficerSection
          isOpen={showAddSection}
          initialDepartment={addDeptDefault}
          onClose={() => setShowAddSection(false)}
          onCreated={loadData}
        />

        {/* ================= 2. DEPARTMENT ICON FILTERS & SEARCH ================= */}
        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex flex-wrap items-start gap-4">
            <button
              type="button"
              onClick={() => setSelectedDeptFilter("All")}
              className="flex flex-col items-center gap-1.5 cursor-pointer group w-[66px]"
            >
              <span
                className={`relative grid h-12 w-12 place-items-center rounded-full border transition ${
                  selectedDeptFilter === "All"
                    ? "bg-[#0E1B38] text-white border-[#0E1B38] shadow-md"
                    : "bg-white text-slate-700 border-slate-200 shadow-2xs group-hover:border-slate-300 group-hover:shadow-sm"
                }`}
              >
                <Users className="h-5 w-5" />
                <span className="absolute -top-1 -right-1 grid h-5 min-w-5 px-1 place-items-center rounded-full bg-blue-600 text-white text-[10px] font-extrabold ring-2 ring-white">
                  {formatNumber(officers.length)}
                </span>
              </span>
              <span
                className={`text-[10px] text-center leading-tight ${
                  selectedDeptFilter === "All" ? "font-extrabold text-[#0E1B38]" : "font-semibold text-slate-500"
                }`}
              >
                {t("All Officers")}
              </span>
            </button>

            {liveDepartments.map((dept) => {
              const Icon = dept.icon;
              const count = departmentOfficersMap[dept.name]?.length || 0;
              if (count === 0) return null;
              const isSelected = selectedDeptFilter === dept.name;
              return (
                <button
                  key={dept.name}
                  type="button"
                  onClick={() => setSelectedDeptFilter(dept.name)}
                  title={t(dept.name)}
                  className="flex flex-col items-center gap-1.5 cursor-pointer group w-[72px]"
                >
                  <span
                    className={`relative grid h-12 w-12 place-items-center rounded-full border transition ${
                      isSelected
                        ? "bg-[#0E1B38] border-[#0E1B38] shadow-md"
                        : "bg-white border-slate-200 shadow-2xs group-hover:border-slate-300 group-hover:shadow-sm"
                    }`}
                  >
                    <Icon className={`h-5 w-5 ${isSelected ? dept.activeIconClass : dept.iconClass}`} />
                    <span className="absolute -top-1 -right-1 grid h-5 min-w-5 px-1 place-items-center rounded-full bg-blue-600 text-white text-[10px] font-extrabold ring-2 ring-white">
                      {formatNumber(count)}
                    </span>
                  </span>
                  <span
                    className={`text-[10px] text-center leading-tight ${
                      isSelected ? "font-extrabold text-[#0E1B38]" : "font-semibold text-slate-500"
                    }`}
                  >
                    {t(dept.shortLabel || dept.name)}
                  </span>
                </button>
              );
            })}

            {selectedDeptFilter !== "All" && (() => {
              const activeDept = liveDepartments.find((d) => d.name === selectedDeptFilter);
              const ActiveIcon = activeDept?.icon || Building2;
              return (
                <div className="hidden sm:flex items-center gap-3 self-center pl-2 border-l border-slate-200">
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50/80 border border-blue-200 px-3 py-1.5 text-xs font-extrabold text-[#0E1B38]">
                    <ActiveIcon className={`h-4 w-4 ${activeDept?.iconClass || "text-blue-600"}`} />
                    <span>{t(selectedDeptFilter)}</span>
                  </span>
                </div>
              );
            })()}
          </div>

          <div className="relative w-full xl:w-72 shrink-0">
            <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("Search officer name, email, department…")}
              className="h-9 w-full pl-9 pr-3 text-xs rounded-xl border border-slate-200 bg-slate-50 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition"
            />
          </div>
        </div>

        {/* ================= 3. OFFICERS TABLE ================= */}
        <div className="rounded-3xl border border-slate-200 bg-white overflow-hidden shadow-card">
          {filteredOfficers.length === 0 ? (
            <div className="p-12 text-center text-slate-400">
              <Users className="h-8 w-8 mx-auto text-slate-300 mb-2" />
              <p className="text-base font-bold text-slate-700">{t("No officers found")}</p>
              <p className="text-xs text-slate-400 mt-1">{t("Try switching departments or clearing your search.")}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 border-b border-slate-200">
                  <tr>
                    <th className="py-3.5 px-4">{t("Officer")}</th>
                    <th className="py-3.5 px-4">{t("Department")}</th>
                    <th className="py-3.5 px-4">{t("Contact")}</th>
                    <th className="py-3.5 px-4">{t("Workload")}</th>
                    <th className="py-3.5 px-4 text-right">{t("Actions")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOfficers.map((off) => {
                    const isSuspended = !!off.isSuspended;
                    const deptStyle = getDeptStyle(off.department);
                    const DeptIcon = deptStyle.icon;

                    return (
                      <tr
                        key={off._id}
                        className={`transition ${
                          isSuspended ? "bg-rose-50/30 hover:bg-rose-50/50" : "hover:bg-slate-50/80"
                        }`}
                      >
                        {/* Officer Name & Status */}
                        <td className="py-4 px-4 align-top">
                          <div className="flex items-start gap-3">
                            <div
                              className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white font-extrabold text-xs shadow-2xs ${
                                isSuspended ? "bg-rose-600" : "bg-[#0E1B38]"
                              }`}
                            >
                              {off.name.charAt(0)}
                            </div>
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-extrabold text-sm text-slate-900 leading-tight">
                                  {off.name}
                                </span>
                                {isSuspended ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                                    <Lock className="h-2.5 w-2.5" /> {t("Suspended")}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> {t("Active")}
                                  </span>
                                )}
                              </div>
                              {off.address && (
                                <p className="text-[11px] text-slate-400 flex items-center gap-1 max-w-[220px] truncate">
                                  <MapPin className="h-3 w-3 shrink-0" />
                                  <span className="truncate">{off.address}</span>
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Department */}
                        <td className="py-4 px-4 align-top">
                          <span className="inline-flex items-center gap-1.5 font-bold text-slate-800 bg-slate-100 px-2.5 py-1 rounded-lg text-[11px]">
                            <DeptIcon className={`h-3.5 w-3.5 shrink-0 ${deptStyle.iconClass}`} />
                            <span>{t(off.department)}</span>
                          </span>
                        </td>

                        {/* Contact */}
                        <td className="py-4 px-4 align-top space-y-1 text-[11px]">
                          <p className="flex items-center gap-1.5 text-slate-700 font-medium">
                            <Mail className="h-3 w-3 text-slate-400 shrink-0" />
                            <span>{off.email}</span>
                          </p>
                          <p className="flex items-center gap-1.5 text-slate-500">
                            <Phone className="h-3 w-3 text-slate-400 shrink-0" />
                            <span>{off.phone || t("No phone")}</span>
                          </p>
                        </td>

                        {/* Workload */}
                        <td className="py-4 px-4 align-top">
                          {(off.totalCases || 0) > 0 ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="font-extrabold text-slate-900">
                                  {formatNumber(off.resolvedCases)}/{formatNumber(off.totalCases)} {t("Resolved")}
                                </span>
                                <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                                  {formatNumber(off.resolutionRate)}%
                                </span>
                              </div>
                              {off.avgRating != null && off.avgRating !== "" && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600">
                                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                                  {formatNumber(off.avgRating)} {t("Rating")}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 font-medium">{t("No cases assigned")}</span>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="py-4 px-4 align-top text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setActiveOfficer(off);
                              setActionType("manage");
                            }}
                            className="h-8 px-3 rounded-xl text-xs font-bold text-slate-700 hover:text-[#0E1B38] hover:bg-slate-100"
                          >
                            <Sliders className="h-3.5 w-3.5 mr-1.5 text-slate-500" />
                            <span>{t("Manage")}</span>
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* ================= MODAL 0: MANAGE OFFICER ACTIONS POPUP ================= */}
        {actionType === "manage" && activeOfficer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
            <div className="relative max-w-md w-full bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-start justify-between gap-3 border-b pb-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white font-extrabold text-sm ${
                      activeOfficer.isSuspended ? "bg-rose-600" : "bg-[#0E1B38]"
                    }`}
                  >
                    {activeOfficer.name.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-extrabold text-slate-900 text-base truncate">
                      {activeOfficer.name}
                    </h3>
                    <p className="text-xs text-slate-500 truncate">
                      {t(activeOfficer.department)} • {activeOfficer.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActionType(null)}
                  className="rounded-full bg-slate-100 p-1.5 text-slate-500 hover:bg-slate-200 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setNewDepartment(
                      liveDepartments.some((d) => d.name === activeOfficer.department)
                        ? activeOfficer.department
                        : liveDepartments[0]?.name || ""
                    );
                    setActionType("transfer");
                  }}
                  className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-blue-200 hover:bg-blue-50/70 transition text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 font-bold text-slate-800">
                    <ArrowRightLeft className="h-4 w-4 text-blue-600" />
                    <span>{t("Transfer Department")}</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                </button>

                <button
                  type="button"
                  onClick={() => setActionType("directive")}
                  className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-amber-200 hover:bg-amber-50/70 transition text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 font-bold text-slate-800">
                    <Send className="h-4 w-4 text-amber-600" />
                    <span>{t("Send Executive Directive")}</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                </button>

                <button
                  type="button"
                  onClick={() => setActionType("password")}
                  className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 font-bold text-slate-800">
                    <KeyRound className="h-4 w-4 text-slate-600" />
                    <span>{t("Reset Password")}</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                </button>

                <Link
                  to={`/admin/complaints?officer=${encodeURIComponent(activeOfficer.name)}`}
                  className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-blue-200 hover:bg-blue-50/70 transition font-bold text-slate-800"
                >
                  <span className="flex items-center gap-2.5">
                    <ClipboardList className="h-4 w-4 text-blue-600" />
                    <span>{t("View {name}'s Assigned Queue", { name: activeOfficer.name.split(" ")[0] })}</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                </Link>

                <button
                  type="button"
                  onClick={() => handleToggleSuspend(activeOfficer)}
                  className={`flex items-center justify-between p-3 rounded-xl border transition text-left cursor-pointer ${
                    activeOfficer.isSuspended
                      ? "border-emerald-200 bg-emerald-50/60 hover:bg-emerald-100/70 text-emerald-800"
                      : "border-rose-200 hover:bg-rose-50/70 text-rose-700"
                  }`}
                >
                  <span className="flex items-center gap-2.5 font-bold">
                    {activeOfficer.isSuspended ? (
                      <>
                        <Unlock className="h-4 w-4 text-emerald-600" />
                        <span>{t("Restore Officer Commission")}</span>
                      </>
                    ) : (
                      <>
                        <Lock className="h-4 w-4 text-rose-600" />
                        <span>{t("Suspend Officer Access")}</span>
                      </>
                    )}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 opacity-60" />
                </button>

                <button
                  type="button"
                  onClick={() => handleDeleteOfficer(activeOfficer)}
                  className="flex items-center justify-between p-3 rounded-xl border border-rose-200 hover:bg-rose-50 transition text-left cursor-pointer text-rose-700"
                >
                  <span className="flex items-center gap-2.5 font-bold">
                    <Trash2 className="h-4 w-4 text-rose-600" />
                    <span>{t("Remove Officer")}</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 opacity-60" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= MODAL 1: TRANSFER DEPARTMENT ================= */}
        {actionType === "transfer" && activeOfficer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
            <div className="relative max-w-md w-full bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-2">
                  <ArrowRightLeft className="h-5 w-5 text-purple-600" />
                  <h3 className="font-extrabold text-slate-900 text-base">
                    {t("Transfer Officer Jurisdiction")}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActionType(null)}
                  className="rounded-full bg-slate-100 p-1.5 text-slate-500 hover:bg-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-3 rounded-2xl bg-purple-50/70 border border-purple-100 text-xs text-purple-900 space-y-1">
                <p className="font-bold">{t("Officer:")} {activeOfficer.name}</p>
                <p className="text-purple-700">{t("Current Assignment:")} <span className="font-bold">{t(activeOfficer.department)}</span></p>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">{t("Target Municipal Department")}</Label>
                <select
                  value={newDepartment}
                  onChange={(e) => setNewDepartment(e.target.value)}
                  className="w-full h-10 px-3 text-xs rounded-xl border border-slate-200 bg-white font-medium focus:outline-none focus:border-purple-600"
                >
                  {liveDepartments.map((d) => (
                    <option key={d.name} value={d.name}>{t(d.name)}</option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400">
                  {t("Officer will immediately gain authorization to review and resolve grievances in the target department.")}
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t">
                <Button variant="outline" size="sm" onClick={() => setActionType(null)} className="rounded-xl text-xs font-bold">
                  {t("Cancel")}
                </Button>
                <Button
                  size="sm"
                  onClick={handleTransferDepartment}
                  disabled={actionSubmitting}
                  className="bg-[#0E1B38] hover:bg-[#162544] text-white rounded-xl text-xs font-bold"
                >
                  {actionSubmitting ? t("Executing Transfer...") : t("Confirm Transfer")}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* ================= MODAL 2: ISSUE DIRECTIVE / MEMO ================= */}
        {actionType === "directive" && activeOfficer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
            <div className="relative max-w-lg w-full bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-2">
                  <Send className="h-5 w-5 text-purple-600" />
                  <h3 className="font-extrabold text-slate-900 text-base">
                    {t("Dispatch Executive Directive")}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActionType(null)}
                  className="rounded-full bg-slate-100 p-1.5 text-slate-500 hover:bg-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-3 rounded-2xl bg-amber-50/80 border border-amber-200 text-xs text-amber-900 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                  {t("Department Notice via {name} ({department})", {
                    name: activeOfficer.name,
                    department: t(activeOfficer.department),
                  })}
                </p>
                <p className="text-amber-800 text-[11px]">
                  {t("This supervisory directive will be dispatched to all {department} officers' notifications and directives board.", {
                    department: t(activeOfficer.department),
                  })}
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <Label className="text-xs font-bold text-slate-700">{t("Directive Title")}</Label>
                  <Input
                    value={directiveForm.title}
                    onChange={(e) => setDirectiveForm((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder={t("e.g. Mandatory 24-Hour Pipeline Backlog Clearance")}
                    className="mt-1 h-9 rounded-xl text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-bold text-slate-700">{t("Directive Classification")}</Label>
                    <select
                      value={directiveForm.directiveType}
                      onChange={(e) => setDirectiveForm((prev) => ({ ...prev, directiveType: e.target.value }))}
                      className="mt-1 w-full h-9 px-3 text-xs rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="Official Memo">{t("Official Memo")}</option>
                      <option value="Inspection Order">{t("Inspection Order")}</option>
                      <option value="SLA Escalation">{t("SLA Escalation")}</option>
                      <option value="Disciplinary Inquiry">{t("Disciplinary Inquiry")}</option>
                    </select>
                  </div>

                  <div>
                    <Label className="text-xs font-bold text-slate-700">{t("Urgency Level")}</Label>
                    <select
                      value={directiveForm.priority}
                      onChange={(e) => setDirectiveForm((prev) => ({ ...prev, priority: e.target.value }))}
                      className="mt-1 w-full h-9 px-3 text-xs rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="High">{t("High Priority")}</option>
                      <option value="Critical">{t("Critical (Immediate Field Action)")}</option>
                      <option value="Medium">{t("Standard Advisory")}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <Label className="text-xs font-bold text-slate-700">{t("Compliance Deadline (Optional)")}</Label>
                  <Input
                    type="date"
                    value={directiveForm.deadlineDate}
                    onChange={(e) => setDirectiveForm((prev) => ({ ...prev, deadlineDate: e.target.value }))}
                    className="mt-1 h-9 rounded-xl text-xs"
                  />
                </div>

                <div>
                  <Label className="text-xs font-bold text-slate-700">{t("Detailed Instructions / Compliance Requirement")}</Label>
                  <Textarea
                    rows={4}
                    value={directiveForm.message}
                    onChange={(e) => setDirectiveForm((prev) => ({ ...prev, message: e.target.value }))}
                    placeholder={t("Provide specific instructions, ward boundaries, or audit requirements for the officer…")}
                    className="mt-1 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t">
                <Button variant="outline" size="sm" onClick={() => setActionType(null)} className="rounded-xl text-xs font-bold">
                  {t("Cancel")}
                </Button>
                <Button
                  size="sm"
                  onClick={handleSendDirective}
                  disabled={actionSubmitting}
                  className="bg-[#0E1B38] hover:bg-[#162544] text-white rounded-xl text-xs font-bold"
                >
                  {actionSubmitting ? t("Dispatching...") : t("Send Directive to Officer")}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* ================= MODAL 3: RESET PASSWORD ================= */}
        {actionType === "password" && activeOfficer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
            <div className="relative max-w-sm w-full bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-5 w-5 text-purple-600" />
                  <h3 className="font-extrabold text-slate-900 text-base">
                    {t("Reset Officer Credentials")}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActionType(null)}
                  className="rounded-full bg-slate-100 p-1.5 text-slate-500 hover:bg-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-3 rounded-2xl bg-purple-50/70 text-xs text-purple-900">
                <p className="font-bold">{t("Officer:")} {activeOfficer.name}</p>
                <p className="text-purple-700">{t("Email:")} {activeOfficer.email}</p>
              </div>

              <div className="space-y-1.5 text-xs">
                <Label className="font-bold text-slate-700">{t("New Temporary Password")}</Label>
                <Input
                  type="text"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="e.g. OfficerPass@2026"
                  className="h-9 rounded-xl text-xs"
                />
                <p className="text-[11px] text-slate-400">{t("Must be at least 6 characters long.")}</p>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t">
                <Button variant="outline" size="sm" onClick={() => setActionType(null)} className="rounded-xl text-xs font-bold">
                  {t("Cancel")}
                </Button>
                <Button
                  size="sm"
                  onClick={handleResetPassword}
                  disabled={actionSubmitting}
                  className="bg-[#0E1B38] hover:bg-[#162544] text-white rounded-xl text-xs font-bold"
                >
                  {actionSubmitting ? t("Resetting...") : t("Set New Password")}
                </Button>
              </div>
            </div>
          </div>
        )}

      </div>
    </AdminLayout>
  );
}

export default AdminOfficers;
