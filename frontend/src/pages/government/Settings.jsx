import React, { useState, useEffect } from "react";
import { User, Bell, Lock, Phone, MapPin, Eye, EyeOff, Check, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import GovernmentLayout from "../../components/government/GovernmentLayout";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { Button } from "../../components/ui/Button";
import { Input, Label } from "../../components/ui/Input";
import authService from "../../services/authService";

const TABS = [
  { id: "profile", label: "Profile", desc: "Service & contact details", icon: User },
  { id: "notifications", label: "Notifications", desc: "Grievance & directive alerts", icon: Bell },
  { id: "security", label: "Security", desc: "Password & access", icon: Lock },
];

const DEFAULT_NOTIF_PREFS = {
  criticalAlerts: true,
  aiFlagAlerts: true,
  assignmentAlerts: true,
  directiveAlerts: true,
};

const NOTIFICATION_ITEMS = [
  {
    key: "criticalAlerts",
    label: "Critical Priority Alerts",
    desc: "Immediate alerts for high-risk civic safety grievances.",
  },
  {
    key: "aiFlagAlerts",
    label: "AI Verification & Duplicate Alerts",
    desc: "Alerts for submissions flagged for manual verification.",
  },
  {
    key: "assignmentAlerts",
    label: "New Department Assignments",
    desc: "Notifications when new grievances are assigned to your department.",
  },
  {
    key: "directiveAlerts",
    label: "Official Directives & Memos",
    desc: "Alerts when Central Administration issues departmental orders.",
  },
];

export function Settings() {
  const { user, updateUser } = useAuth();
  const { t, formatNumber } = useLanguage();
  const [activeTab, setActiveTab] = useState("profile");

  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);

  const [notifPrefs, setNotifPrefs] = useState(() => {
    if (user?.notificationPreferences && Object.keys(user.notificationPreferences).length > 0) {
      return { ...DEFAULT_NOTIF_PREFS, ...user.notificationPreferences };
    }
    try {
      const saved = localStorage.getItem("officer_notif_prefs");
      return saved ? { ...DEFAULT_NOTIF_PREFS, ...JSON.parse(saved) } : DEFAULT_NOTIF_PREFS;
    } catch {
      return DEFAULT_NOTIF_PREFS;
    }
  });

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);

  useEffect(() => {
    if (user) {
      setPhone(user.phone || "");
      setAddress(user.address || "");
      if (user.notificationPreferences && Object.keys(user.notificationPreferences).length > 0) {
        setNotifPrefs({ ...DEFAULT_NOTIF_PREFS, ...user.notificationPreferences });
      }
    }
  }, [user]);

  useEffect(() => {
    authService
      .getProfile()
      .then((profile) => {
        if (!profile?._id) return;
        if (updateUser) updateUser(profile);
        if (profile.notificationPreferences && Object.keys(profile.notificationPreferences).length > 0) {
          setNotifPrefs({ ...DEFAULT_NOTIF_PREFS, ...profile.notificationPreferences });
        }
      })
      .catch(() => {});
  }, []);

  const roleLabel = user?.role === "admin" ? t("Administrator") : t("Department Officer");
  const rawDept = typeof user?.department === "object" ? user?.department?.departmentName : user?.department;
  const departmentLabel =
    rawDept ? t(rawDept) : user?.role === "admin" ? t("All Departments") : t("Unassigned");

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileSaving(true);
    try {
      const updated = await authService.updateProfile({
        phone: phone.trim(),
        address: address.trim(),
      });
      if (updateUser) updateUser(updated);
      toast.success(t("Contact details updated."));
    } catch (err) {
      toast.error(err.response?.data?.message || t("Failed to update contact details."));
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSaveNotifications = async () => {
    localStorage.setItem("officer_notif_prefs", JSON.stringify(notifPrefs));
    try {
      const updated = await authService.updateProfile({ notificationPreferences: notifPrefs });
      if (updateUser) updateUser(updated);
      toast.success(t("Notification preferences saved."));
    } catch (err) {
      toast.error(err.response?.data?.message || t("Failed to save notification preferences."));
    }
  };

  const handleResetNotifications = async () => {
    setNotifPrefs(DEFAULT_NOTIF_PREFS);
    localStorage.setItem("officer_notif_prefs", JSON.stringify(DEFAULT_NOTIF_PREFS));
    try {
      const updated = await authService.updateProfile({ notificationPreferences: DEFAULT_NOTIF_PREFS });
      if (updateUser) updateUser(updated);
      toast.info(t("Notification preferences reset."));
    } catch {
      toast.info(t("Notification preferences reset locally."));
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!passwordForm.currentPassword || !passwordForm.newPassword) {
      toast.error(t("Please fill in current and new password."));
      return;
    }
    if (passwordForm.newPassword.length < 6) {
      toast.error(t("New password must be at least 6 characters."));
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast.error(t("Passwords do not match."));
      return;
    }

    setPasswordSaving(true);
    try {
      await authService.changePassword({
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      toast.success(t("Password updated."));
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || t("Failed to update password."));
    } finally {
      setPasswordSaving(false);
    }
  };

  const hasMinLength = passwordForm.newPassword.length >= 6;
  const passwordsMatch =
    Boolean(passwordForm.newPassword) &&
    passwordForm.newPassword === passwordForm.confirmPassword;

  return (
    <GovernmentLayout
      title={t("Settings")}
      subtitle={t("Manage contact details, alerts, and password.")}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 w-full min-w-0 items-start">
        <div className="lg:col-span-3 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs flex items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#0E1B38] text-white text-sm font-bold">
              {(user?.name || "O").charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">{user?.name || t("Officer")}</p>
              <p className="text-[11px] text-slate-500 truncate">{departmentLabel}</p>
            </div>
          </div>

          <div className="space-y-1 bg-white p-2.5 rounded-2xl border border-slate-200 shadow-2xs">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition text-left cursor-pointer ${
                    active
                      ? "bg-[#0E1B38] text-white shadow-xs"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${active ? "text-white" : "text-slate-400"}`} />
                  <div className="min-w-0">
                    <span className="block text-xs font-bold leading-tight">{t(tab.label)}</span>
                    <span className={`block text-[10px] truncate ${active ? "text-slate-300" : "text-slate-400"}`}>
                      {t(tab.desc)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-9">
          {activeTab === "profile" && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-2xs space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">{t("Officer Profile")}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t("View assigned role details and update contact information.")}
                  </p>
                </div>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-slate-600">
                  {roleLabel}
                </span>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {t("Assigned Service Details")}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500">
                    {t("Admin Managed")}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <Label className="text-slate-500">{t("Full Name")}</Label>
                    <Input
                      disabled
                      value={user?.name || ""}
                      className="h-10 text-xs bg-white text-slate-600 cursor-not-allowed"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-slate-500">{t("Official Email")}</Label>
                    <Input
                      disabled
                      value={user?.email || ""}
                      className="h-10 text-xs bg-white text-slate-600 cursor-not-allowed"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-slate-500">{t("Department")}</Label>
                    <Input
                      disabled
                      value={departmentLabel}
                      className="h-10 text-xs bg-white text-slate-600 cursor-not-allowed"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-slate-500">{t("Role")}</Label>
                    <Input
                      disabled
                      value={roleLabel}
                      className="h-10 text-xs bg-white text-slate-600 cursor-not-allowed"
                    />
                  </div>
                </div>
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                  {t("Contact Information")}
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t("Contact Number")}</Label>
                    <div className="relative">
                      <Phone className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                      <Input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98111 22334"
                        className="h-10 pl-10 text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t("Office Location")}</Label>
                    <div className="relative">
                      <MapPin className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                      <Input
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder={t("Division office address")}
                        className="h-10 pl-10 text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 flex justify-end">
                  <Button
                    type="submit"
                    disabled={profileSaving}
                    className="bg-[#0E1B38] hover:bg-[#162544] text-white font-semibold text-xs px-5 py-2 rounded-xl cursor-pointer"
                  >
                    {profileSaving ? t("Saving...") : t("Save Changes")}
                  </Button>
                </div>
              </form>
            </div>
          )}

          {activeTab === "notifications" && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-2xs space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">{t("Notification Preferences")}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t("Configure alert preferences for grievances and official directives.")}
                  </p>
                </div>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-slate-600">
                  {t("{{enabled}} of {{total}} enabled", { enabled: formatNumber(Object.values(notifPrefs).filter(Boolean).length), total: formatNumber(NOTIFICATION_ITEMS.length) })}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {NOTIFICATION_ITEMS.map((item) => {
                  const enabled = Boolean(notifPrefs[item.key]);
                  return (
                    <div
                      key={item.key}
                      onClick={() => setNotifPrefs({ ...notifPrefs, [item.key]: !enabled })}
                      className={`flex items-start justify-between gap-4 p-4 rounded-2xl border transition cursor-pointer ${
                        enabled
                          ? "border-slate-300 bg-slate-50/70"
                          : "border-slate-200 bg-white hover:bg-slate-50/40"
                      }`}
                    >
                      <div className="space-y-0.5">
                        <span className="block text-xs font-bold text-slate-900">{t(item.label)}</span>
                        <span className="block text-[11px] text-slate-500 leading-relaxed">
                          {t(item.desc)}
                        </span>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        onClick={(e) => {
                          e.stopPropagation();
                          setNotifPrefs({ ...notifPrefs, [item.key]: !enabled });
                        }}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          enabled ? "bg-[#0E1B38]" : "bg-slate-300"
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                            enabled ? "translate-x-4" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleResetNotifications}
                  className="text-xs font-semibold rounded-xl gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{t("Reset Defaults")}</span>
                </Button>
                <Button
                  type="button"
                  onClick={handleSaveNotifications}
                  className="bg-[#0E1B38] hover:bg-[#162544] text-white font-semibold text-xs px-5 py-2 rounded-xl cursor-pointer"
                >
                  {t("Save Preferences")}
                </Button>
              </div>
            </div>
          )}

          {activeTab === "security" && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-2xs space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">{t("Account Security")}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t("Update your official portal password.")}
                  </p>
                </div>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-slate-600">
                  {user?.email || t("Authenticated")}
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <form onSubmit={handleChangePassword} className="lg:col-span-7 space-y-4">
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t("Current Password")}</Label>
                    <div className="relative">
                      <Input
                        type={showCurrent ? "text" : "password"}
                        required
                        placeholder={t("Enter current password")}
                        value={passwordForm.currentPassword}
                        onChange={(e) =>
                          setPasswordForm({ ...passwordForm, currentPassword: e.target.value })
                        }
                        className="h-10 pr-10 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrent(!showCurrent)}
                        className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label={t("Toggle current password visibility")}
                      >
                        {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t("New Password")}</Label>
                    <div className="relative">
                      <Input
                        type={showNew ? "text" : "password"}
                        required
                        minLength={6}
                        placeholder={t("Minimum 6 characters")}
                        value={passwordForm.newPassword}
                        onChange={(e) =>
                          setPasswordForm({ ...passwordForm, newPassword: e.target.value })
                        }
                        className="h-10 pr-10 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNew(!showNew)}
                        className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label={t("Toggle new password visibility")}
                      >
                        {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t("Confirm New Password")}</Label>
                    <div className="relative">
                      <Input
                        type={showConfirm ? "text" : "password"}
                        required
                        minLength={6}
                        placeholder={t("Re-enter new password")}
                        value={passwordForm.confirmPassword}
                        onChange={(e) =>
                          setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })
                        }
                        className="h-10 pr-10 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirm(!showConfirm)}
                        className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label={t("Toggle confirm password visibility")}
                      >
                        {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="pt-2">
                    <Button
                      type="submit"
                      disabled={passwordSaving}
                      className="bg-[#0E1B38] hover:bg-[#162544] text-white font-semibold text-xs px-5 py-2 rounded-xl cursor-pointer"
                    >
                      {passwordSaving ? t("Updating...") : t("Update Password")}
                    </Button>
                  </div>
                </form>

                <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      {t("Password Requirements")}
                    </p>
                    <div className="space-y-1.5 text-xs">
                      <div className={`flex items-center gap-2 ${hasMinLength ? "text-emerald-700 font-semibold" : "text-slate-500"}`}>
                        <Check className="h-3.5 w-3.5 shrink-0" />
                        <span>{t("At least 6 characters")}</span>
                      </div>
                      <div className={`flex items-center gap-2 ${passwordsMatch ? "text-emerald-700 font-semibold" : "text-slate-500"}`}>
                        <Check className="h-3.5 w-3.5 shrink-0" />
                        <span>{t("Matches confirm password")}</span>
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-slate-200 pt-3 space-y-1.5 text-xs">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      {t("Access Scope")}
                    </p>
                    <p className="text-slate-700 font-semibold">{roleLabel}</p>
                    <p className="text-[11px] text-slate-500">{departmentLabel}</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </GovernmentLayout>
  );
}

export default Settings;
