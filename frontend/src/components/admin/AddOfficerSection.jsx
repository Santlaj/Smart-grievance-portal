import React, { useEffect, useState } from "react";
import { UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../ui/Button";
import { Input, Label } from "../ui/Input";
import adminService from "../../services/adminService";
import departmentService from "../../services/departmentService";
import { useLanguage } from "../../context/LanguageContext";

export function AddOfficerSection({ isOpen, initialDepartment = "", onClose, onCreated }) {
  const { t } = useLanguage();
  const [departments, setDepartments] = useState([]);
  const [deptError, setDeptError] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    department: initialDepartment || "",
    phone: "",
    address: "",
  });

  useEffect(() => {
    if (initialDepartment) {
      setForm((prev) => ({ ...prev, department: initialDepartment }));
    }
  }, [initialDepartment]);

  useEffect(() => {
    let active = true;
    departmentService
      .getDepartments()
      .then((data) => {
        if (!active || !Array.isArray(data)) return;
        const names = [];
        for (const item of data) {
          const deptName = item?.departmentName?.trim();
          if (deptName && !names.includes(deptName)) {
            names.push(deptName);
          }
        }
        setDepartments(names);
        setDeptError("");
        if (names.length > 0) {
          setForm((prev) => ({
            ...prev,
            department: prev.department || names[0],
          }));
        }
      })
      .catch((err) => {
        if (!active) return;
        setDeptError(err.response?.data?.message || t("err_load_depts_server", "Could not load departments from server."));
      });

    return () => {
      active = false;
    };
  }, []);

  if (!isOpen) return null;

  const updateField = (key) => (e) => {
    setForm((prev) => ({ ...prev, [key]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!form.name.trim() || !form.email.trim() || !form.password) {
      toast.error(t("err_officer_fields_required", "Please enter officer name, email, and password."));
      return;
    }
    if (form.password.length < 6) {
      toast.error(t("err_pw_min_len", "Password must be at least 6 characters."));
      return;
    }

    setSaving(true);
    try {
      await adminService.createOfficer({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        department: form.department,
        phone: form.phone.trim(),
        address: form.address.trim(),
      });

      toast.success(
        t(
          "msg_officer_added",
          { name: form.name.trim(), dept: t(form.department) },
          "Officer {{name}} added to {{dept}}."
        )
      );
      setForm({
        name: "",
        email: "",
        password: "",
        department: initialDepartment || departments[0] || "",
        phone: "",
        address: "",
      });

      if (onCreated) await onCreated();
      if (onClose) onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || t("err_add_officer_fail", "Could not add officer."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-slate-700 border border-slate-200">
            <UserPlus className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {t("Add Officer")}
            </h2>
            <p className="text-xs text-slate-500">
              {t("add_officer_desc", "Create an officer account and assign a department.")}
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
            aria-label={t("Close add officer form")}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <form autoComplete="off" onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
        <div>
          <Label className="text-slate-700">{t("label_full_name", "Full Name")} *</Label>
          <Input
            required
            name="officer_full_name"
            autoComplete="off"
            value={form.name}
            onChange={updateField("name")}
            placeholder={t("Officer name")}
            className="mt-1 h-10 rounded-xl text-xs"
          />
        </div>

        <div>
          <Label className="text-slate-700">{t("Official Email")} *</Label>
          <Input
            required
            type="email"
            name="officer_official_email"
            autoComplete="off"
            value={form.email}
            onChange={updateField("email")}
            placeholder="name@department.gov.in"
            className="mt-1 h-10 rounded-xl text-xs"
          />
        </div>

        <div>
          <Label className="text-slate-700">{t("auth_password", "Password")} *</Label>
          <Input
            required
            type="password"
            name="officer_initial_password"
            autoComplete="new-password"
            minLength={6}
            value={form.password}
            onChange={updateField("password")}
            placeholder={t("Minimum 6 characters")}
            className="mt-1 h-10 rounded-xl text-xs"
          />
        </div>

        <div>
          <Label className="text-slate-700">{t("Department")} *</Label>
          <select
            required
            disabled={departments.length === 0}
            value={form.department}
            onChange={updateField("department")}
            className="mt-1 h-10 w-full rounded-xl border border-input bg-card px-3 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-60"
          >
            {departments.length === 0 ? (
              <option value="">{deptError ? t("Failed to load departments") : t("Loading departments…")}</option>
            ) : (
              departments.map((deptName) => (
                <option key={deptName} value={deptName}>
                  {t(deptName)}
                </option>
              ))
            )}
          </select>
          {deptError && <p className="mt-1 text-[11px] font-semibold text-rose-600">{deptError}</p>}
        </div>

        <div>
          <Label className="text-slate-700">{t("label_phone_number", "Phone Number")}</Label>
          <Input
            name="officer_contact_phone"
            autoComplete="off"
            value={form.phone}
            onChange={updateField("phone")}
            placeholder={t("Contact number")}
            className="mt-1 h-10 rounded-xl text-xs"
          />
        </div>

        <div>
          <Label className="text-slate-700">{t("Office Location / Ward")}</Label>
          <Input
            name="officer_office_ward"
            autoComplete="off"
            value={form.address}
            onChange={updateField("address")}
            placeholder={t("Office address or ward")}
            className="mt-1 h-10 rounded-xl text-xs"
          />
        </div>

        <div className="md:col-span-2 lg:col-span-3 flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
          {onClose && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="rounded-xl text-xs font-bold"
            >
              {t("btn_cancel", "Cancel")}
            </Button>
          )}
          <Button
            type="submit"
            size="sm"
            disabled={saving}
            className="bg-[#0E1B38] hover:bg-[#162544] text-white rounded-xl text-xs font-bold px-5"
          >
            {saving ? t("Adding Officer...") : t("Add Officer")}
          </Button>
        </div>
      </form>
    </section>
  );
}

export default AddOfficerSection;
