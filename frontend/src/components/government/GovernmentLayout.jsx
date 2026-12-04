import React, { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import GovernmentSidebar from "./GovernmentSidebar";
import { Bell, Shield, Search, User, Calendar, ChevronDown, CheckCheck, Check } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import notificationService from "../../services/notificationService";
import LanguageSelector from "../LanguageSelector";

export function GovernmentLayout({ children, title, subtitle }) {
  const { user } = useAuth();
  const { t, formatDate, formatDateTime, formatNumber } = useLanguage();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef(null);

  const fetchNotifications = async () => {
    try {
      const data = await notificationService.getNotifications();
      if (Array.isArray(data)) {
        const nowMs = Date.now();
        const active = data.filter((n) => !n.expiresAt || new Date(n.expiresAt).getTime() > nowMs);
        setNotifications(active);
        setUnreadCount(active.filter((n) => !n.isRead).length);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 20000);
    window.addEventListener("notifications_updated", fetchNotifications);
    const onOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => {
      clearInterval(interval);
      window.removeEventListener("notifications_updated", fetchNotifications);
      document.removeEventListener("mousedown", onOutside);
    };
  }, []);

  const handleMarkRead = async (id) => {
    try {
      await notificationService.markAsRead(id);
      setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {}
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationService.markAllAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {}
  };

  const handleGlobalSearch = (e) => {
    if (e.key === "Enter" && e.target.value.trim()) {
      const target = user?.role === "admin" ? "/admin/complaints" : "/government/complaints";
      navigate(`${target}?search=${encodeURIComponent(e.target.value.trim())}`);
    }
  };

  const currentDateFormatted = formatDate(new Date(), {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const rawDept = typeof user?.department === "object" ? user?.department?.departmentName : user?.department;
  const cleanName = user?.name ? user.name.replace(/\s*\(Officer\)/i, "").trim() : t("Government Official");
  const deptLabel = rawDept ? t(rawDept) : (user?.role === "admin" ? t("All Departments (Admin)") : t("Municipal Division"));

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] font-sans text-slate-800 overflow-x-hidden w-full">
      <GovernmentSidebar />

      <div className="flex flex-1 flex-col min-w-0 w-full overflow-x-hidden lg:pl-64">
        {/* Top Navbar matching the lightened, executive design */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6 shadow-2xs w-full min-w-0 gap-4">
          {/* Global Search Bar */}
          <div className="flex items-center relative flex-1 max-w-md">
            <Search className="h-4 w-4 absolute left-3.5 text-slate-400" />
            <input
              type="text"
              onKeyDown={handleGlobalSearch}
              placeholder={
                user?.role === "admin"
                  ? "Search complaints, officers, or depts..."
                  : "Search by complaint ID, title, or location..."
                  ? t("Search complaints, officers, or depts...")
                  : t("Search complaints by ID, title, or location...")
              }
              className="h-9 w-full pl-9 pr-4 text-xs rounded-full border border-slate-200 bg-white placeholder:text-slate-400 focus:outline-none focus:border-slate-400 focus:ring-1 focus:ring-slate-300 transition font-normal"
            />
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Language Switcher */}
            <LanguageSelector />

            {/* Date Pill */}
            <div className="hidden md:flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 shadow-2xs">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              <span>{currentDateFormatted}</span>
            </div>

            {/* Department / Division Pill */}
            <div className="hidden md:flex items-center gap-1.5 rounded-full bg-blue-50/80 border border-blue-200/80 px-3 py-1.5 text-xs font-bold text-blue-900 shadow-2xs">
              <span className="text-blue-500">🏢</span>
              <span className="max-w-[170px] truncate">{deptLabel}</span>
            </div>

            {/* Notifications Bell with live dropdown & unread count */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="grid h-9 w-9 place-items-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-2xs hover:bg-slate-50 relative cursor-pointer"
                title={t("Officer Notifications & Alerts")}
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white shadow-xl z-50 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100 bg-slate-50">
                    <span className="text-xs font-extrabold text-slate-800">
                      {t("alerts_unread_count", { count: formatNumber(unreadCount) }, "Alerts ({{count}} Unread)")}
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                      >
                        <CheckCheck className="h-3 w-3" /> {t("Mark all read")}
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-center text-xs text-slate-400">
                        {t("No live notifications yet.")}
                      </p>
                    ) : (
                      notifications.slice(0, 10).map((n) => (
                        <div
                          key={n._id}
                          className={`p-3 text-xs space-y-1.5 ${n.isRead ? "bg-white text-slate-600" : "bg-blue-50/40 text-slate-900"}`}
                        >
                          <p className="leading-snug">{n.message}</p>
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span>
                              {n.createdAt
                                ? formatDateTime(n.createdAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
                                : ""}
                            </span>
                            {!n.isRead && (
                              <button
                                type="button"
                                onClick={() => handleMarkRead(n._id)}
                                className="inline-flex items-center gap-1 font-bold text-blue-600 hover:underline cursor-pointer"
                              >
                                <Check className="h-3 w-3" /> {t("Mark read")}
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="border-t border-slate-100 px-4 py-2 bg-slate-50 text-center">
                    <Link
                      to="/government/announcements"
                      onClick={() => setNotifOpen(false)}
                      className="text-[11px] font-bold text-blue-700 hover:underline"
                    >
                      {t("Open Directives & Civic Notices →")}
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Officer Profile Avatar Chip */}
            <Link
              to="/government/settings"
              className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-full hover:bg-slate-100/80 transition"
            >
              <div className="h-7 w-7 rounded-full bg-[#0E1B38] text-white flex items-center justify-center font-bold text-xs shadow-2xs">
                {cleanName.charAt(0) || "G"}
              </div>
              <div className="hidden xl:block text-left leading-tight">
                <p className="text-xs font-semibold text-slate-800 truncate max-w-[130px]">
                  {cleanName}
                </p>
                <p className="text-[10px] text-blue-600 font-bold truncate max-w-[130px]">
                  {user?.role === "admin" ? t("Administrator") : (rawDept ? t(rawDept) : t("Officer"))}
                </p>
              </div>
              <ChevronDown className="h-3 w-3 text-slate-400 hidden xl:block" />
            </Link>
          </div>
        </header>

        {/* Workspace */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-24 w-full min-w-0 overflow-x-hidden">
          <div className="mx-auto max-w-7xl w-full min-w-0">{children}</div>
        </main>
      </div>
    </div>
  );
}

export default GovernmentLayout;
