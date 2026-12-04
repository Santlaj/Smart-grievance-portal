import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  FileText,
  Clock,
  RotateCw,
  CheckCircle2,
  Plus,
  Search,
  Camera,
  Cpu,
  ChevronRight,
  ArrowRight,
  MapPin,
  Megaphone,
  X,
  Droplet,
  Lightbulb,
  Trash2,
  AlertTriangle,
  Check,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import CitizenLayout from "../../components/citizen/CitizenLayout";
import { Button } from "../../components/ui/Button";
import dashboardService from "../../services/dashboardService";
import complaintService from "../../services/complaintService";
import announcementService from "../../services/announcementService";
import notificationService from "../../services/notificationService";
import citizenBanner from "../../assets/citizen-banner.jpg";

// Curated realistic civic defect photography
import potholeImg from "../../assets/issues/pothole.jpg";
import garbageImg from "../../assets/issues/garbage.jpg";
import waterLeakageImg from "../../assets/issues/water-leakage.jpg";
import streetLightImg from "../../assets/issues/street-light.jpg";

export function CitizenDashboard() {
  const { user } = useAuth();
  const { t, formatDate, formatDateTime, formatNumber } = useLanguage();
  const [stats, setStats] = useState({
    totalComplaints: 0,
    pending: 0,
    assigned: 0,
    resolved: 0,
  });
  const [allComplaints, setAllComplaints] = useState([]);
  const [liveAnnouncements, setLiveAnnouncements] = useState([]);
  const [unreadNotices, setUnreadNotices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedAnnouncement, setSelectedAnnouncement] = useState(null);
  const [showAllAnnouncementsModal, setShowAllAnnouncementsModal] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function loadData() {
      try {
        const [dashRes, compRes, annRes, notifRes] = await Promise.allSettled([
          dashboardService.getCitizenDashboard(),
          complaintService.getMyComplaints(),
          announcementService.getAnnouncements(),
          notificationService.getNotifications(),
        ]);

        if (!mounted) return;

        if (annRes.status === "fulfilled" && Array.isArray(annRes.value)) {
          setLiveAnnouncements(annRes.value);
        }

        if (notifRes.status === "fulfilled" && Array.isArray(notifRes.value)) {
          const nowMs = Date.now();
          const activeNotices = notifRes.value.filter(
            (n) =>
              !n.isRead &&
              (n.type === "Announcement" || n.message?.includes("📢") || n.message?.toLowerCase().includes("notice")) &&
              (!n.expiresAt || new Date(n.expiresAt).getTime() > nowMs)
          );
          setUnreadNotices(activeNotices);
        }

        if (dashRes.status === "fulfilled" && dashRes.value) {
          const d = dashRes.value;
          setStats({
            totalComplaints: (d.totalComplaints || 0) + (d.closed || 0),
            pending: d.pending || 0,
            assigned: d.assigned || 0,
            resolved: (d.resolved || 0) + (d.closed || 0),
          });
        }

        if (compRes.status === "fulfilled" && Array.isArray(compRes.value)) {
          setAllComplaints(compRes.value);
          if (dashRes.status !== "fulfilled" || !dashRes.value) {
            const total = compRes.value.length;
            const pend = compRes.value.filter((c) =>
              ["Pending", "Submitted — Awaiting Validation", "Needs More Information", "Under Manual Review"].includes(c.status)
            ).length;
            const inProg = compRes.value.filter((c) =>
              ["In Progress", "Assigned", "Accepted and Assigned", "Reopened"].includes(c.status)
            ).length;
            const res = compRes.value.filter((c) =>
              ["Resolved", "Closed", "RESOLVED_AWAITING_FEEDBACK"].includes(c.status) || c.isClosed
            ).length;

            setStats({
              totalComplaints: total,
              pending: pend,
              assigned: inProg,
              resolved: res,
            });
          }
        }
      } catch (err) {
        console.error("Citizen dashboard load error", err);
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadData();

    // Listen for global notification update events from top navbar or other triggers
    const handleSyncNotices = async () => {
      try {
        const data = await notificationService.getNotifications();
        if (Array.isArray(data)) {
          const nowMs = Date.now();
          const activeNotices = data.filter(
            (n) =>
              !n.isRead &&
              (n.type === "Announcement" || n.message?.includes("📢") || n.message?.toLowerCase().includes("notice")) &&
              (!n.expiresAt || new Date(n.expiresAt).getTime() > nowMs)
          );
          setUnreadNotices(activeNotices);
        }
      } catch {
        // ignore
      }
    };

    window.addEventListener("notifications_updated", handleSyncNotices);

    return () => {
      mounted = false;
      window.removeEventListener("notifications_updated", handleSyncNotices);
    };
  }, []);

  // Mark single notice as read and dismiss from dashboard
  const handleMarkNoticeRead = async (noticeId) => {
    try {
      setUnreadNotices((prev) => prev.filter((n) => n._id !== noticeId));
      await notificationService.markAsRead(noticeId);
      window.dispatchEvent(new Event("notifications_updated"));
    } catch (err) {
      console.error("Failed to mark notice as read", err);
    }
  };

  // Mark all notices as read and dismiss from dashboard
  const handleMarkAllNoticesRead = async () => {
    try {
      setUnreadNotices([]);
      await notificationService.markAllAsRead();
      window.dispatchEvent(new Event("notifications_updated"));
    } catch (err) {
      console.error("Failed to mark all notices read", err);
    }
  };

  // Parse notice message text to extract clean title and body
  const parseNoticeMessage = (msg = "") => {
    const clean = msg.replace(/^📢\s*/, "");
    let title = "Official Civic Notice";
    let body = clean;

    if (clean.toLowerCase().startsWith("official civic notice:")) {
      const withoutPrefix = clean.slice("official civic notice:".length).trim();
      const parts = withoutPrefix.split(" - ");
      if (parts.length > 1) {
        title = parts[0].trim();
        body = parts.slice(1).join(" - ").trim();
      } else {
        body = withoutPrefix;
      }
    } else if (clean.includes(" - ")) {
      const parts = clean.split(" - ");
      title = parts[0].trim();
      body = parts.slice(1).join(" - ").trim();
    }

    return { title, body };
  };

  // Time-based greeting & user first name
  const hour = new Date().getHours();
  const greetingKey = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const greeting = t(greetingKey);
  const firstName = user?.name
    ? user.name.replace(/\s*\(Citizen\)/i, "").trim().split(" ")[0]
    : user?.email
    ? user.email.split("@")[0]
    : t("Citizen");

  // 4 Core Common Issues matching the 4-column layout in the screenshot
  const commonIssues = [
    {
      title: "Roads & Potholes",
      line1: "Roads &",
      line2: "Potholes",
      category: "Roads & Infrastructure",
      image: potholeImg,
    },
    {
      title: "Garbage Management",
      line1: "Garbage",
      line2: "Management",
      category: "Sanitation Department",
      image: garbageImg,
    },
    {
      title: "Water Leakage",
      line1: "Water",
      line2: "Leakage",
      category: "Water Supply Department",
      image: waterLeakageImg,
    },
    {
      title: "Street Lighting",
      line1: "Street",
      line2: "Lighting",
      category: "Electricity Department",
      image: streetLightImg,
    },
  ];

  // Helper for dynamic announcement icon & color styling
  const getAnnouncementStyle = (category = "", priority = "") => {
    const cat = category.toLowerCase();
    const prio = priority.toLowerCase();

    if (cat.includes("water")) {
      return {
        icon: <Droplet className="h-4 w-4 text-sky-600" />,
        iconBg: "bg-sky-50 border-sky-200/80",
        badge: "bg-sky-50 text-sky-700 border-sky-200",
        accent: "border-l-sky-500",
      };
    }
    if (cat.includes("electric") || cat.includes("light") || cat.includes("power")) {
      return {
        icon: <Lightbulb className="h-4 w-4 text-amber-600" />,
        iconBg: "bg-amber-50 border-amber-200/80",
        badge: "bg-amber-50 text-amber-700 border-amber-200",
        accent: "border-l-amber-500",
      };
    }
    if (cat.includes("garbage") || cat.includes("sanitation") || cat.includes("waste")) {
      return {
        icon: <Trash2 className="h-4 w-4 text-emerald-600" />,
        iconBg: "bg-emerald-50 border-emerald-200/80",
        badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
        accent: "border-l-emerald-500",
      };
    }
    if (prio === "critical" || prio === "high" || cat.includes("alert") || cat.includes("emergency")) {
      return {
        icon: <AlertTriangle className="h-4 w-4 text-rose-600" />,
        iconBg: "bg-rose-50 border-rose-200/80",
        badge: "bg-rose-50 text-rose-700 border-rose-200",
        accent: "border-l-rose-500",
      };
    }
    return {
      icon: <Megaphone className="h-4 w-4 text-blue-600" />,
      iconBg: "bg-blue-50 border-blue-200/80",
      badge: "bg-blue-50 text-blue-700 border-blue-200",
      accent: "border-l-blue-500",
    };
  };

  const announcementsList = Array.isArray(liveAnnouncements)
    ? liveAnnouncements.filter((ann) => {
        const exp = ann.expiresAt || ann.expiryDate;
        if (exp && new Date(exp).getTime() <= Date.now()) return false;
        return true;
      })
    : [];

  return (
    <CitizenLayout>
      <div className="space-y-6 w-full min-w-0">
        {/* ============================================================== */}
        {/* ROW 1: HERO BANNER (Matches screenshot layout & muted palette) */}
        {/* ============================================================== */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs min-h-[190px] sm:min-h-[210px] flex items-center">
          {/* Panoramic Skyline Photograph on Right */}
          <img
            src={citizenBanner}
            alt="City skyline"
            className="absolute inset-0 h-full w-full object-cover object-right pointer-events-none"
          />

          {/* Smooth Fade Overlay */}
          <div className="absolute inset-0 bg-gradient-to-r from-white via-white/85 sm:via-white/75 to-transparent" />

          {/* Banner Left Content */}
          <div className="relative z-10 max-w-lg p-6 sm:p-8 space-y-2">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">
              {t("citizen_welcome").toUpperCase()},
            </span>

            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight leading-tight">
              {greeting}, {firstName}!
            </h1>

            <p className="text-xs text-slate-500 font-normal leading-normal max-w-sm">
              {t("hero_subtitle")}
            </p>

            {/* CTA Buttons */}
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <Button
                asChild
                className="bg-[#0E1B38] hover:bg-[#162544] text-white font-medium text-xs px-4 py-2 h-9 rounded-lg shadow-xs cursor-pointer transition gap-1.5"
              >
                <Link to="/citizen/raise">
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t("btn_report_issue")}</span>
                </Link>
              </Button>

              <Button
                asChild
                variant="outline"
                className="bg-white hover:bg-slate-50 text-slate-700 font-medium text-xs px-4 py-2 h-9 rounded-lg shadow-2xs border border-slate-200 cursor-pointer transition gap-1.5"
              >
                <Link to="/citizen/track">
                  <Search className="h-3.5 w-3.5 text-slate-400" />
                  <span>{t("btn_track_status")}</span>
                </Link>
              </Button>
            </div>
          </div>

          {/* Right Floating Quote Card (Translucent glass card from reference screenshot) */}
          <div className="hidden lg:flex items-start gap-3 bg-white/85 backdrop-blur-md rounded-2xl p-4 shadow-sm border border-white/60 max-w-xs absolute right-8 z-10">
            <span className="text-3xl font-serif text-slate-300 leading-none select-none">“</span>
            <p className="text-xs text-slate-600 font-medium italic leading-relaxed pt-1">
              {t("Cleaner cities today, brighter tomorrows.")}
            </p>
          </div>
        </div>

        {/* ============================================================== */}
        {/* ROW 1.5: OFFICIAL CIVIC NOTICES BANNER                         */}
        {/* (Appears when active notice exists; removed on Mark as Read)    */}
        {/* ============================================================== */}
        {unreadNotices.length > 0 && (
          <div className="space-y-3 pt-1">
            {unreadNotices.length > 1 && (
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-semibold text-slate-500">
                  {t("{{count}} Unread Civic Notices", { count: formatNumber(unreadNotices.length) })}
                </span>
                <button
                  type="button"
                  onClick={handleMarkAllNoticesRead}
                  className="text-xs font-medium text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
                >
                  {t("Mark all notices as read")}
                </button>
              </div>
            )}

            {unreadNotices.map((notice) => {
              const { title, body } = parseNoticeMessage(notice.message);
              return (
                <div
                  key={notice._id}
                  className="relative overflow-hidden rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50/80 via-amber-50/40 to-white p-4 sm:p-5 shadow-2xs transition-all duration-300 animate-in fade-in slide-in-from-top-1"
                >
                  {/* Left Amber Accent Bar */}
                  <div className="absolute top-0 left-0 bottom-0 w-1.5 bg-amber-500 rounded-l-2xl" />

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pl-2">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-amber-100 text-amber-800 border border-amber-200/80 shrink-0 mt-0.5">
                        <Megaphone className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-900 border border-amber-200">
                            {t("Civic Notice")}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {notice.createdAt
                              ? formatDateTime(notice.createdAt, {
                                  day: "numeric",
                                  month: "short",
                                  year: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : t("Recent")}
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 leading-snug">
                          {title}
                        </h3>
                        <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
                          {body}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center pt-2 sm:pt-0">
                      <button
                        type="button"
                        onClick={() => handleMarkNoticeRead(notice._id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-2xs transition hover:border-slate-400 cursor-pointer active:scale-95"
                        title={t("Mark notice as read and dismiss from dashboard")}
                      >
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span>{t("Mark as Read")}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ============================================================== */}
        {/* ROW 2: 4 METRIC STATUS CARDS WITH SPARKLINE WAVES              */}
        {/* ============================================================== */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {/* 1. Total Complaints */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-slate-600 shrink-0">
                <FileText className="h-5 w-5" />
              </span>
              <div>
                <p className="text-2xl font-bold text-slate-900 leading-tight">{formatNumber(stats.totalComplaints)}</p>
                <p className="text-[11px] text-slate-400 font-medium">{t("Total Complaints")}</p>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-slate-400">
              {stats.totalComplaints > 0 ? t("Live") : t("No Data")}
            </span>
          </div>

          {/* 2. Pending */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-slate-600 shrink-0">
                <Clock className="h-5 w-5" />
              </span>
              <div>
                <p className="text-2xl font-bold text-slate-900 leading-tight">{formatNumber(stats.pending)}</p>
                <p className="text-[11px] text-slate-400 font-medium">{t("Pending")}</p>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-amber-600">
              {stats.totalComplaints > 0 ? `${formatNumber(Math.round((stats.pending / stats.totalComplaints) * 100))}%` : "0%"}
            </span>
          </div>

          {/* 3. In Progress */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-slate-600 shrink-0">
                <RotateCw className="h-5 w-5" />
              </span>
              <div>
                <p className="text-2xl font-bold text-slate-900 leading-tight">{formatNumber(stats.assigned)}</p>
                <p className="text-[11px] text-slate-400 font-medium">{t("In Progress")}</p>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-blue-600">
              {stats.totalComplaints > 0 ? `${formatNumber(Math.round((stats.assigned / stats.totalComplaints) * 100))}%` : "0%"}
            </span>
          </div>

          {/* 4. Resolved */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-slate-600 shrink-0">
                <CheckCircle2 className="h-5 w-5" />
              </span>
              <div>
                <p className="text-2xl font-bold text-slate-900 leading-tight">{formatNumber(stats.resolved)}</p>
                <p className="text-[11px] text-slate-400 font-medium">{t("Resolved")}</p>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-emerald-600">
              {stats.totalComplaints > 0 ? `${formatNumber(Math.round((stats.resolved / stats.totalComplaints) * 100))}%` : "0%"}
            </span>
          </div>
        </div>

        {/* ============================================================== */}
        {/* ROW 3: TWO 50/50 COLUMNS (Common Issues & My Recent Grievances) */}
        {/* ============================================================== */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {/* Left: Common Issues in Your Area */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs flex flex-col space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">{t("common_issues_title")}</h2>
                <p className="text-xs text-slate-400 mt-0.5">{t("common_issues_desc")}</p>
              </div>
              <Link
                to="/citizen/raise"
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline flex items-center gap-1"
              >
                <span>{t("nav_view_all", "View All")}</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {/* 4 Photo Cards Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {commonIssues.map((issue) => (
                <Link
                  key={issue.title}
                  to={`/citizen/grievance-center?category=${encodeURIComponent(issue.category)}&title=${encodeURIComponent(issue.title)}`}
                  className="group relative rounded-xl overflow-hidden border border-slate-200/80 bg-slate-900 shadow-2xs hover:shadow-md transition-all duration-300 h-32 sm:h-36 flex flex-col justify-end p-2 cursor-pointer"
                >
                  {/* Photo */}
                  <img
                    src={issue.image}
                    alt={t(issue.title)}
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-90 group-hover:opacity-100"
                  />

                  {/* Dark Gradient Overlay */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />

                  {/* Bottom Pill Label matching reference screenshot with 2-line layout without truncation */}
                  <div className="relative z-10 bg-black/60 backdrop-blur-md rounded-xl p-2 flex items-center justify-between text-white border border-white/15 shadow-xs">
                    <div className="leading-tight min-w-0 pr-1">
                      <div className="text-[11px] font-bold text-white leading-tight">
                        {t(issue.line1)}
                      </div>
                      <div className="text-[11px] font-bold text-white leading-tight">
                        {t(issue.line2)}
                      </div>
                    </div>
                    <span className="h-5 w-5 rounded-full bg-white/20 flex items-center justify-center shrink-0 ml-1 group-hover:bg-blue-600 transition-colors">
                      <ChevronRight className="h-3 w-3 text-white" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>

          {/* Right: My Recent Grievances (Clean card-rows aligned to top) */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs flex flex-col space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {t("title_my_recent_grievances", "My Recent Grievances")} ({formatNumber(allComplaints.length)})
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {t("Track status and updates on your submitted issues")}
                </p>
              </div>
              <Link
                to="/citizen/complaints"
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline flex items-center gap-1 shrink-0"
              >
                <span>{t("nav_view_all", "View All")}</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {allComplaints && allComplaints.length > 0 ? (
              <>
                <div className="space-y-2">
                  {allComplaints.slice(0, 3).map((comp) => {
                    const trackingId =
                      comp.complaintNumber || `#GRV-${new Date(comp.createdAt).getFullYear()}-${comp._id.slice(-3).toUpperCase()}`;

                    // Determine status pill color
                    let statusBadge = "bg-amber-50 text-amber-700 border-amber-200";
                    let displayStatus = comp.status;
                    if (comp.status === "Closed" || comp.status === "Resolved") {
                      statusBadge = "bg-emerald-50 text-emerald-700 border-emerald-200";
                    } else if (comp.status === "Under Manual Review" || comp.status?.includes("Review")) {
                      statusBadge = "bg-blue-50 text-blue-700 border-blue-200";
                      displayStatus = "Under Review";
                    } else if (comp.status === "In Progress" || comp.status === "Accepted and Assigned") {
                      statusBadge = "bg-sky-50 text-sky-700 border-sky-200";
                    } else if (comp.status === "Rejected") {
                      statusBadge = "bg-rose-50 text-rose-700 border-rose-200";
                    }

                    const compImg = comp.image || comp.imageUrl || comp.photos?.[0];
                    const deptLabel = comp.department?.departmentName || comp.category || "Civic Issue";

                    return (
                      <Link
                        key={comp._id}
                        to={`/citizen/complaints/${comp._id}`}
                        className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/40 hover:bg-white hover:border-blue-200 hover:shadow-2xs px-3 py-2.5 transition-all"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {compImg ? (
                            <img
                              src={compImg}
                              alt=""
                              className="h-10 w-10 rounded-xl object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="h-10 w-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 text-slate-400">
                              <FileText className="h-4 w-4" />
                            </div>
                          )}

                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-slate-900 truncate group-hover:text-blue-600 transition-colors">
                                {comp.title}
                              </span>
                              <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 shrink-0">
                                {trackingId}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-slate-500">
                              <span className="truncate max-w-[160px]">{t(deptLabel)}</span>
                              <span className="text-slate-300">•</span>
                              <span className="whitespace-nowrap text-slate-400">
                                {formatDate(comp.createdAt, {
                                  day: "numeric",
                                  month: "short",
                                  year: "numeric",
                                })}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${statusBadge}`}>
                            {t(displayStatus)}
                          </span>
                          <span className="inline-flex h-6 w-6 rounded-full border border-slate-200 bg-white items-center justify-center text-slate-400 group-hover:border-blue-300 group-hover:text-blue-600 transition-colors">
                            <ChevronRight className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>

                <div className="mt-auto pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                  <span>{t("Showing {{shown}} of {{total}} active", { shown: formatNumber(Math.min(allComplaints.length, 3)), total: formatNumber(allComplaints.length) })}</span>
                  <Link
                    to="/citizen/raise"
                    className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-700 hover:underline"
                  >
                    <Plus className="h-3 w-3" />
                    <span>{t("Report another issue")}</span>
                  </Link>
                </div>
              </>
            ) : (
              <div className="my-auto py-8 text-center text-slate-400 space-y-2">
                <FileText className="h-8 w-8 mx-auto text-slate-300" />
                <p className="text-xs font-medium text-slate-600">{t("No grievances submitted yet")}</p>
                <p className="text-[11px] text-slate-400">{t("Report an issue to start tracking its resolution.")}</p>
                <div className="pt-2">
                  <Button asChild size="sm" className="bg-[#0E1B38] hover:bg-[#162544] text-white text-xs h-8 px-4 rounded-lg">
                    <Link to="/citizen/raise">
                      <Plus className="h-3 w-3 mr-1" /> {t("Report Issue")}
                    </Link>
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ============================================================== */}
        {/* ROW 4: TWO 50/50 COLUMNS (How It Works? & Live Civic Updates)  */}
        {/* ============================================================== */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {/* Left: How It Works? (3 clean step cards) */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs flex flex-col space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div>
                <h2 className="text-sm font-bold text-slate-900">{t("how_it_works_title")}</h2>
                <p className="text-xs text-slate-400 mt-0.5">{t("how_it_works_sub")}</p>
              </div>
              <Link
                to="/citizen/track"
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline flex items-center gap-1 shrink-0"
              >
                <span>{t("nav_view_guide", "View Guide")}</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {/* 3 Clean Step Tiles */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
              {/* Step 1 */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 hover:bg-white hover:border-blue-200/80 p-3.5 transition-all flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <div className="h-9 w-9 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
                    <Camera className="h-4 w-4" />
                  </div>
                  <span className="rounded-full bg-white border border-slate-200/80 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                    01
                  </span>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-900">{t("step_report")}</h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed mt-1">
                    {t("step_report_desc")}
                  </p>
                </div>
              </div>

              {/* Step 2 */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 hover:bg-white hover:border-indigo-200/80 p-3.5 transition-all flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <div className="h-9 w-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
                    <Cpu className="h-4 w-4" />
                  </div>
                  <span className="rounded-full bg-white border border-slate-200/80 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                    02
                  </span>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-900">{t("step_analysis")}</h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed mt-1">
                    {t("step_analysis_desc")}
                  </p>
                </div>
              </div>

              {/* Step 3 */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 hover:bg-white hover:border-emerald-200/80 p-3.5 transition-all flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <div className="h-9 w-9 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
                    <CheckCircle2 className="h-4 w-4" />
                  </div>
                  <span className="rounded-full bg-white border border-slate-200/80 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                    03
                  </span>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-900">{t("step_resolve")}</h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed mt-1">
                    {t("step_resolve_desc")}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Live Civic Updates (Enhanced dynamic notices from MongoDB) */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs flex flex-col space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900">{t("live_updates_title")}</h2>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200/80">
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
                    </span>
                    {t("LIVE")}{announcementsList.length > 0 ? ` (${formatNumber(announcementsList.length)})` : ""}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  {t("Official municipal advisories & area alerts")}
                </p>
              </div>
              {announcementsList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllAnnouncementsModal(true)}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <span>{t("nav_view_all", "View All")}</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* List */}
            {announcementsList.length === 0 ? (
              <div className="my-auto py-6 text-center text-slate-400 space-y-1.5">
                <div className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-slate-50 border border-slate-200/70 text-slate-400">
                  <Megaphone className="h-5 w-5" />
                </div>
                <p className="text-xs font-semibold text-slate-600">{t("no_live_updates")}</p>
                <p className="text-[11px] text-slate-400">{t("live_updates_sub")}</p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[250px] overflow-y-auto pr-0.5">
                {announcementsList.slice(0, 3).map((item, idx) => {
                  const style = getAnnouncementStyle(
                    `${item.category || ""} ${item.title || ""}`,
                    item.priority
                  );
                  const priorityBadge =
                    item.priority === "Critical"
                      ? "bg-rose-50 text-rose-700 border-rose-200"
                      : item.priority === "High"
                      ? "bg-amber-50 text-amber-700 border-amber-200"
                      : "bg-slate-100 text-slate-600 border-slate-200";

                  return (
                    <div
                      key={item._id || idx}
                      onClick={() => setSelectedAnnouncement(item)}
                      className={`group rounded-xl border border-slate-200/80 border-l-4 ${style.accent} bg-slate-50/50 hover:bg-white hover:border-slate-300 hover:shadow-xs p-3 transition-all duration-200 cursor-pointer`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={`h-9 w-9 rounded-xl border ${style.iconBg} flex items-center justify-center shrink-0 mt-0.5`}
                          >
                            {style.icon}
                          </div>

                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${style.badge}`}
                              >
                                {t(item.category || "Notice")}
                              </span>
                              {item.priority && (
                                <span
                                  className={`inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${priorityBadge}`}
                                >
                                  {t(item.priority)}
                                </span>
                              )}
                            </div>

                            <h4 className="text-xs font-bold text-slate-900 truncate group-hover:text-blue-600 transition-colors">
                              {item.title}
                            </h4>

                            {item.message && (
                              <p className="text-[11px] text-slate-600 line-clamp-2 leading-snug">
                                {item.message}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[10px] text-slate-400">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {item.createdAt
                                  ? formatDate(item.createdAt, {
                                      day: "numeric",
                                      month: "short",
                                      year: "numeric",
                                    })
                                  : t("Recently")}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3 w-3" />
                                {item.targetDepartmentName ? t(item.targetDepartmentName) : item.targetWard || t("All Municipal Wards")}
                              </span>
                            </div>
                          </div>
                        </div>

                        <span className="mt-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400 group-hover:border-blue-300 group-hover:text-blue-600 transition-colors">
                          <ChevronRight className="h-3.5 w-3.5" />
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ============================================================== */}
        {/* MODAL: SINGLE ANNOUNCEMENT DETAIL VIEW                         */}
        {/* ============================================================== */}
        {selectedAnnouncement && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in">
            <div className="relative w-full max-w-lg bg-white rounded-2xl p-6 shadow-xl border border-slate-200 space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-9 w-9 place-items-center rounded-lg bg-slate-100 text-slate-600 shrink-0">
                    <Megaphone className="h-4 w-4" />
                  </span>
                  <div>
                    <span className="text-[10px] font-semibold text-slate-400 uppercase">
                      {t(selectedAnnouncement.category || "Civic Advisory")}
                    </span>
                    <h3 className="text-sm font-bold text-slate-900 mt-0.5 leading-snug">
                      {selectedAnnouncement.title}
                    </h3>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedAnnouncement(null)}
                  className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                  {selectedAnnouncement.message}
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="text-[10px] font-medium text-slate-400 block">{t("Target Area")}</span>
                    <span className="font-semibold text-slate-800 mt-0.5 block">
                      {selectedAnnouncement.targetWard || t("All Municipal Wards")}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="text-[10px] font-medium text-slate-400 block">{t("Date Issued")}</span>
                    <span className="font-semibold text-slate-800 mt-0.5 block">
                      {selectedAnnouncement.createdAt
                        ? formatDate(selectedAnnouncement.createdAt, {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })
                        : t("Recently")}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <Button
                  onClick={() => setSelectedAnnouncement(null)}
                  className="bg-[#0E1B38] hover:bg-[#162544] text-white font-medium text-xs rounded-lg h-8 px-4 cursor-pointer"
                >
                  {t("Close Notice")}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* MODAL: ALL CIVIC ANNOUNCEMENTS BOARD                           */}
        {/* ============================================================== */}
        {showAllAnnouncementsModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in">
            <div className="relative w-full max-w-xl bg-white rounded-2xl p-6 shadow-xl border border-slate-200 space-y-4 max-h-[85vh] flex flex-col">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-9 w-9 place-items-center rounded-lg bg-slate-100 text-slate-600 shrink-0">
                    <Megaphone className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {t("Civic Announcements & Public Notices")}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {t("Official notices published by municipal authorities.")}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAllAnnouncementsModal(false)}
                  className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="overflow-y-auto space-y-2.5 pr-1 flex-1">
                {announcementsList.map((ann, idx) => (
                  <div
                    key={ann._id || idx}
                    className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                        {t(ann.category)}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {ann.createdAt
                          ? formatDate(ann.createdAt, {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })
                          : t("Recently")}
                      </span>
                    </div>

                    <h4 className="text-xs font-bold text-slate-900">{ann.title}</h4>
                    <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                      {ann.message}
                    </p>

                    {ann.targetWard && (
                      <span className="text-[10px] text-slate-400 font-medium block pt-0.5">
                        📍 {t("Target Area")}: {ann.targetWard}
                      </span>
                    )}
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-slate-100 flex justify-end">
                <Button
                  onClick={() => setShowAllAnnouncementsModal(false)}
                  className="bg-[#0E1B38] hover:bg-[#162544] text-white font-medium text-xs rounded-lg h-8 px-4 cursor-pointer"
                >
                  {t("Close")}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </CitizenLayout>
  );
}

export default CitizenDashboard;