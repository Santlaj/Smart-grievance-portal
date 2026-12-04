import React, { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Megaphone,
  Shield,
  Building2,
  Users,
  Send,
  Calendar,
  AlertTriangle,
  Clock,
  Trash2,
  CheckCircle2,
  RefreshCw,
  Plus,
  Filter,
  FileText,
  AlertCircle,
  Sparkles,
  Droplets,
  Compass,
  Zap,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import AdminLayout from "../../components/admin/AdminLayout";
import { Button } from "../../components/ui/Button";
import { Input, Textarea, Label, Badge } from "../../components/ui/Input";
import announcementService from "../../services/announcementService";
import departmentService from "../../services/departmentService";
import { useLanguage } from "../../context/LanguageContext";

export function AdminDirectives() {
  const { t, formatDate, formatNumber } = useLanguage();
  const [searchParams] = useSearchParams();
  const [directives, setDirectives] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showModal, setShowModal] = useState(() => searchParams.get("openForm") === "1");
  const [selectedAudienceFilter, setSelectedAudienceFilter] = useState("all");

  // Directive Form State
  const [form, setForm] = useState({
    title: searchParams.get("title") || "",
    message: searchParams.get("message") || "",
    targetAudience: searchParams.get("audience") || "department_officers", // "department_officers" | "all_officers"
    targetDepartmentName: searchParams.get("department") || "",
    directiveType: searchParams.get("type") || "Inspection Order",
    priority: searchParams.get("priority") || "High",
    deadlineDate: "",
  });

  useEffect(() => {
    const openForm = searchParams.get("openForm");
    const titleP = searchParams.get("title");
    const msgP = searchParams.get("message");
    const audP = searchParams.get("audience");
    const deptP = searchParams.get("department");
    const prioP = searchParams.get("priority");
    const typeP = searchParams.get("type");

    if (openForm === "1") setShowModal(true);
    if (titleP || msgP || audP || deptP || prioP || typeP) {
      setForm((prev) => ({
        ...prev,
        ...(titleP ? { title: titleP } : {}),
        ...(msgP ? { message: msgP } : {}),
        ...(audP ? { targetAudience: audP } : {}),
        ...(deptP !== null ? { targetDepartmentName: deptP } : {}),
        ...(prioP ? { priority: prioP } : {}),
        ...(typeP ? { directiveType: typeP } : {}),
      }));
    }
  }, [searchParams]);

  const loadDirectives = async () => {
    setLoading(true);
    try {
      const [data, deptList] = await Promise.all([
        announcementService.getAnnouncements(),
        departmentService.getDepartments().catch(() => []),
      ]);
      if (Array.isArray(deptList) && deptList.length > 0) {
        setDepartments(deptList);
        setForm((prev) => ({
          ...prev,
          targetDepartmentName: prev.targetDepartmentName || deptList[0].departmentName,
        }));
      }
      if (Array.isArray(data)) {
        setDirectives(data);
      }
    } catch {
      toast.error(t("Failed to load directives."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDirectives();
  }, []);

  const handleCreateDirective = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.message.trim()) {
      toast.error(t("Please provide both directive title and instructions."));
      return;
    }

    setSubmitting(true);
    try {
      const isCitizenNotice = form.targetAudience === "citizens";
      const payload = {
        title: form.title.trim(),
        message: form.message.trim(),
        targetAudience: form.targetAudience,
        targetDepartmentName: form.targetAudience === "department_officers" ? form.targetDepartmentName : "",
        category:
          form.targetAudience === "department_officers"
            ? form.targetDepartmentName
            : isCitizenNotice
            ? "Public Civic Notice"
            : "Central Administration",
        directiveType: isCitizenNotice ? "Public Notice" : form.directiveType,
        priority: form.priority,
        deadlineDate: form.deadlineDate ? new Date(form.deadlineDate).toISOString() : null,
        expiresAt: form.deadlineDate ? new Date(form.deadlineDate).toISOString() : null,
      };

      await announcementService.createAnnouncement(payload);
      toast.success(
        isCitizenNotice
          ? t("Public notice published to citizens!")
          : form.targetAudience === "department_officers"
          ? t("Directive dispatched to {department} officers.", { department: t(form.targetDepartmentName) })
          : t("Directive dispatched to all municipal officers.")
      );

      setForm({
        title: "",
        message: "",
        targetAudience: "department_officers",
        targetDepartmentName: departments[0]?.departmentName || "",
        directiveType: "Inspection Order",
        priority: "High",
        deadlineDate: "",
      });
      setShowModal(false);
      await loadDirectives();
    } catch (err) {
      toast.error(err.response?.data?.message || t("Failed to issue directive."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await announcementService.deleteAnnouncement(id);
      toast.success(t("Directive revoked successfully."));
      setDirectives((prev) => prev.filter((d) => d._id !== id));
    } catch {
      toast.error(t("Failed to delete directive."));
    }
  };

  const filteredDirectives = directives.filter((d) => {
    if (selectedAudienceFilter === "department") {
      return d.targetAudience === "department_officers";
    }
    if (selectedAudienceFilter === "all_officers") {
      return d.targetAudience === "all_officers";
    }
    if (selectedAudienceFilter === "citizens") {
      return d.targetAudience === "citizens" || d.targetAudience === "all" || !d.targetAudience;
    }
    return true;
  });

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Banner */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {t("Directives & Public Notices")}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              {t("Send internal directives to department officers or publish notices to citizens.")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={loadDirectives}
              disabled={loading}
              className="font-semibold rounded-xl text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
              <span>{t("Refresh")}</span>
            </Button>

            <Button
              size="sm"
              onClick={() => setShowModal(true)}
              className="bg-[#0E1B38] hover:bg-[#162544] text-white font-bold rounded-xl text-xs gap-1.5"
            >
              <Plus className="h-4 w-4" />
              <span>{t("New Directive / Notice")}</span>
            </Button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedAudienceFilter("all")}
              className={`px-3.5 py-1.5 rounded-xl font-bold transition cursor-pointer shrink-0 ${
                selectedAudienceFilter === "all"
                  ? "bg-[#0E1B38] text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {t("All")} ({formatNumber(directives.length)})
            </button>
            <button
              type="button"
              onClick={() => setSelectedAudienceFilter("department")}
              className={`px-3.5 py-1.5 rounded-xl font-bold transition cursor-pointer shrink-0 ${
                selectedAudienceFilter === "department"
                  ? "bg-[#0E1B38] text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {t("By Department")}
            </button>
            <button
              type="button"
              onClick={() => setSelectedAudienceFilter("all_officers")}
              className={`px-3.5 py-1.5 rounded-xl font-bold transition cursor-pointer shrink-0 ${
                selectedAudienceFilter === "all_officers"
                  ? "bg-[#0E1B38] text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {t("All Officers")}
            </button>
            <button
              type="button"
              onClick={() => setSelectedAudienceFilter("citizens")}
              className={`px-3.5 py-1.5 rounded-xl font-bold transition cursor-pointer shrink-0 ${
                selectedAudienceFilter === "citizens"
                  ? "bg-[#0E1B38] text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {t("Citizen Notices")}
            </button>
          </div>

          <span className="text-slate-400 text-[11px] font-medium">
            {t("Alerts delivered directly to selected recipients")}
          </span>
        </div>

        {/* Directives Stream List */}
        <div className="space-y-4">
          {loading ? (
            <div className="rounded-3xl border bg-white p-12 text-center text-slate-400 space-y-2">
              <RefreshCw className="h-6 w-6 animate-spin mx-auto text-purple-600" />
              <p className="text-xs font-bold">{t("Loading executive directives…")}</p>
            </div>
          ) : filteredDirectives.length === 0 ? (
            <div className="rounded-3xl border bg-white p-12 text-center text-slate-400 space-y-2">
              <Megaphone className="h-8 w-8 mx-auto text-slate-300" />
              <p className="text-sm font-bold text-slate-700">{t("No active directives found")}</p>
              <p className="text-xs text-slate-400">{t('Click "New Directive / Notice" to send a targeted memo.')}</p>
            </div>
          ) : (
            filteredDirectives.map((d) => {
              const isDeptTargeted = d.targetAudience === "department_officers";
              const isAllOfficers = d.targetAudience === "all_officers";
              const targetTitle = isDeptTargeted
                ? `🏢 ${t("Target:")} ${t(d.targetDepartmentName || d.category || "Department Officers")}`
                : isAllOfficers
                ? `🏛️ ${t("Target: All Municipal Officers (5 Divisions)")}`
                : `🌐 ${t("Target: Public Civic Notice")}`;

              return (
                <div
                  key={d._id}
                  className="rounded-3xl border border-slate-200 bg-white p-6 shadow-card hover:shadow-md transition-all space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-md border ${
                            isDeptTargeted
                              ? "bg-purple-50 text-purple-800 border-purple-200"
                              : isAllOfficers
                              ? "bg-blue-50 text-blue-800 border-blue-200"
                              : "bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                        >
                          {targetTitle}
                        </span>

                        <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                          {t(d.directiveType || "Official Memo")}
                        </span>

                        <Badge variant={d.priority || "High"}>
                          {t(d.priority || "High")} {t("Priority")}
                        </Badge>
                      </div>

                      <h3 className="text-lg font-black text-slate-900 tracking-tight leading-snug">
                        {d.title}
                      </h3>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-slate-400 font-medium flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" />
                        {d.createdAt ? formatDate(d.createdAt) : t("Recent")}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDelete(d._id)}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                        title={t("Revoke directive")}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Message Body */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                    {d.message}
                  </div>

                  {/* Footer metadata */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs text-slate-500">
                    <div className="flex items-center gap-4">
                      <span className="font-medium">
                        {t("Issued by:")}{" "}
                        <strong className="text-slate-800">{d.createdBy?.name || t("Municipal Administration")}</strong>
                      </span>
                      {d.deadlineDate && (
                        <span className="text-amber-700 font-bold flex items-center gap-1 bg-amber-50 px-2.5 py-0.5 rounded-md border border-amber-200">
                          <AlertTriangle className="h-3 w-3" />
                          {t("Compliance Deadline:")} {formatDate(d.deadlineDate)}
                        </span>
                      )}
                    </div>

                    <span className="text-[11px] text-emerald-600 font-bold flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {t("In-app alerts dispatched to officers")}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Modal: Issue New Directive */}
        {showModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
            <div className="relative max-w-lg w-full bg-white rounded-3xl p-6 sm:p-7 shadow-2xl border border-slate-200 space-y-5">
              <div className="flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-[#0E1B38]">
                    <Megaphone className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="font-extrabold text-slate-900 text-base leading-tight">
                      {t("Send Directive or Public Notice")}
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      {t("Choose target officers or publish an announcement to citizens.")}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-full bg-slate-100 p-1.5 text-slate-500 hover:bg-slate-200"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleCreateDirective} className="space-y-4 text-xs">
                {/* 1. Target Audience Switcher */}
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-bold text-slate-700">{t("Target Recipients *")}</Label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, targetAudience: "department_officers" })}
                      className={`p-3 rounded-xl border text-left font-bold transition cursor-pointer ${
                        form.targetAudience === "department_officers"
                          ? "bg-blue-50 border-blue-400 text-blue-900 shadow-xs"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      <span className="block text-xs font-black">{t("Department Officers")}</span>
                      <span className="block text-[10px] text-slate-400 font-normal">
                        {t("Specific division")}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setForm({ ...form, targetAudience: "all_officers" })}
                      className={`p-3 rounded-xl border text-left font-bold transition cursor-pointer ${
                        form.targetAudience === "all_officers"
                          ? "bg-blue-50 border-blue-400 text-blue-900 shadow-xs"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      <span className="block text-xs font-black">{t("All Officers")}</span>
                      <span className="block text-[10px] text-slate-400 font-normal">
                        {t("All {count} depts", { count: departments.length ? formatNumber(departments.length) : t("municipal") })}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setForm({ ...form, targetAudience: "citizens" })}
                      className={`p-3 rounded-xl border text-left font-bold transition cursor-pointer ${
                        form.targetAudience === "citizens"
                          ? "bg-emerald-50 border-emerald-400 text-emerald-900 shadow-xs"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      <span className="block text-xs font-black">{t("Citizens")}</span>
                      <span className="block text-[10px] text-slate-400 font-normal">
                        {t("Public civic notice")}
                      </span>
                    </button>
                  </div>
                </div>

                {/* 2. Department Selector if Department-Wise */}
                {form.targetAudience === "department_officers" && (
                  <div className="space-y-1 animate-in fade-in">
                    <Label className="text-[11px] font-bold text-slate-700">{t("Target Department *")}</Label>
                    <select
                      value={form.targetDepartmentName}
                      onChange={(e) => setForm({ ...form, targetDepartmentName: e.target.value })}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-purple-600"
                    >
                      {departments.map((dept) => (
                        <option key={dept._id} value={dept.departmentName}>
                          {t(dept.departmentName)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* 3. Directive Title */}
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-slate-700">{t("Directive Title / Order Subject *")}</Label>
                  <Input
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder={t("e.g. Mandatory Inspection of Water Main Line Feeder in Sector 14")}
                    className="text-xs font-medium"
                  />
                </div>

                {/* 4. Type & Priority 2-Col */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-slate-700">{t("Directive Type")}</Label>
                    <select
                      value={form.directiveType}
                      onChange={(e) => setForm({ ...form, directiveType: e.target.value })}
                      className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700"
                    >
                      <option value="Inspection Order">{t("Inspection Order")}</option>
                      <option value="SLA Escalation">{t("SLA Escalation Warning")}</option>
                      <option value="Official Memo">{t("Official Administrative Memo")}</option>
                      <option value="Policy Directive">{t("Policy Directive")}</option>
                      <option value="Rapid Response Order">{t("Rapid Response Order")}</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-slate-700">{t("Priority Level")}</Label>
                    <select
                      value={form.priority}
                      onChange={(e) => setForm({ ...form, priority: e.target.value })}
                      className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700"
                    >
                      <option value="Critical">{t("Critical (Immediate Field Action)")}</option>
                      <option value="High">{t("High Priority")}</option>
                      <option value="Medium">{t("Medium Priority")}</option>
                      <option value="Low">{t("Low / Informational")}</option>
                    </select>
                  </div>
                </div>

                {/* 5. Instructions Message */}
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-slate-700">{t("Directive Instructions & Action Plan *")}</Label>
                  <Textarea
                    required
                    rows={4}
                    value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    placeholder={t("Provide specific instructions, affected sectors, safety protocols, reporting deadlines, and compliance requirements...")}
                    className="text-xs leading-relaxed"
                  />
                </div>

                {/* 6. Deadline */}
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-slate-700">{t("Compliance Deadline Date (Optional)")}</Label>
                  <Input
                    type="date"
                    value={form.deadlineDate}
                    onChange={(e) => setForm({ ...form, deadlineDate: e.target.value })}
                    className="text-xs"
                  />
                </div>

                <div className="pt-3 flex justify-end gap-2 border-t">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowModal(false)}
                    className="font-bold rounded-xl"
                  >
                    {t("Cancel")}
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={submitting}
                    className="bg-[#0E1B38] hover:bg-[#162544] text-white font-bold rounded-xl gap-1.5"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>
                      {submitting
                        ? t("Sending…")
                        : form.targetAudience === "citizens"
                        ? t("Publish Notice")
                        : t("Send Directive")}
                    </span>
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

export default AdminDirectives;
