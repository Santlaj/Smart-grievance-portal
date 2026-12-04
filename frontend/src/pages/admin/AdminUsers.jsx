import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Users,
  Search,
  RefreshCw,
  Mail,
  Phone,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  UserCheck,
  User,
  Activity,
  AlertTriangle,
  CheckCircle2,
  CheckCheck,
  X,
  MessageSquare,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import AdminLayout from "../../components/admin/AdminLayout";
import { Button } from "../../components/ui/Button";
import { useLanguage } from "../../context/LanguageContext";
import adminService from "../../services/adminService";
import { buildAppealChatMessages, formatChatTime } from "../../utils/appealChat";

const CATEGORY_STYLES = {
  blocked: {
    pill: "bg-rose-100 text-rose-900 border-rose-300",
    avatar: "bg-rose-100 text-rose-700",
  },
  high_risk: {
    pill: "bg-red-50 text-red-700 border-red-200",
    avatar: "bg-red-100 text-red-700",
  },
  watchlist: {
    pill: "bg-amber-50 text-amber-800 border-amber-200",
    avatar: "bg-amber-100 text-amber-700",
  },
  highly_active: {
    pill: "bg-emerald-50 text-emerald-700 border-emerald-200",
    avatar: "bg-emerald-100 text-emerald-700",
  },
  active: {
    pill: "bg-blue-50 text-blue-700 border-blue-200",
    avatar: "bg-blue-100 text-blue-700",
  },
  inactive: {
    pill: "bg-slate-100 text-slate-600 border-slate-200",
    avatar: "bg-slate-100 text-slate-500",
  },
};

export function AdminUsers() {
  const { t, language, formatDate, formatNumber } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState([]);
  const [summary, setSummary] = useState({
    totalCitizens: 0,
    categoryCounts: {
      all: 0,
      high_risk: 0,
      watchlist: 0,
      highly_active: 0,
      active: 0,
      inactive: 0,
      blocked: 0,
    },
    thresholdExceededCount: 0,
    totalFakeComplaintsAcrossCitizens: 0,
    pendingAppealsCount: 0,
    usersWithAppealsCount: 0,
  });
  const [autoBlockEnabled, setAutoBlockEnabled] = useState(false);
  const [fakeThreshold, setFakeThreshold] = useState(3);
  const [savingAutoBlock, setSavingAutoBlock] = useState(false);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sortBy, setSortBy] = useState("priority"); // "priority" | "fake_desc" | "total_desc" | "newest"

  // Manual block/unblock & WhatsApp-style citizen chat state
  const [blockModalUser, setBlockModalUser] = useState(null);
  const [blockReasonInput, setBlockReasonInput] = useState("");
  const [processingUserId, setProcessingUserId] = useState(null);
  const [activeChatUserId, setActiveChatUserId] = useState(null);
  const [chatDrafts, setChatDrafts] = useState({});
  const [sendingChat, setSendingChat] = useState(false);
  const chatEndRef = useRef(null);

  const loadCitizens = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await adminService.getCitizenUsers();
      if (data && Array.isArray(data.users)) {
        setUsers(data.users);
        if (data.summary) setSummary(data.summary);
        if (typeof data.autoBlockFakeUsersEnabled === "boolean") {
          setAutoBlockEnabled(data.autoBlockFakeUsersEnabled);
        }
        if (typeof data.fakeComplaintThreshold === "number") {
          setFakeThreshold(data.fakeComplaintThreshold);
        }
      } else if (Array.isArray(data)) {
        setUsers(data.filter((u) => u.role !== "officer" && u.role !== "admin"));
      }
    } catch (err) {
      if (!silent) {
        toast.error(err.response?.data?.message || t("Failed to load citizen users."));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadCitizens(false);
    const onFocus = () => loadCitizens(true);
    const interval = setInterval(() => loadCitizens(true), 15000);
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  const handleToggleAutoBlock = async () => {
    const nextValue = !autoBlockEnabled;
    setSavingAutoBlock(true);
    try {
      const res = await adminService.updateSettings({
        autoBlockFakeUsersEnabled: nextValue,
      });
      setAutoBlockEnabled(Boolean(res?.autoBlockFakeUsersEnabled));
      toast.success(
        res?.message ||
          (nextValue
            ? t("Auto-Block enabled for >={count} fake complaints.", { count: formatNumber(fakeThreshold) })
            : t("Auto-Block disabled. Switched to manual admin review."))
      );
      await loadCitizens();
    } catch (err) {
      toast.error(err.response?.data?.message || t("Could not update Auto-Block setting."));
    } finally {
      setSavingAutoBlock(false);
    }
  };

  const openBlockModal = (citizen) => {
    const defaultReason =
      citizen.fakeComplaints > 0
        ? t("Repeated fake/invalid complaint submissions ({count} flagged/rejected).", {
            count: formatNumber(citizen.fakeComplaints),
          })
        : t("Blocked by Central Administrator for policy violation.");
    setBlockReasonInput(defaultReason);
    setBlockModalUser(citizen);
  };

  const handleConfirmBlock = async (e) => {
    e.preventDefault();
    if (!blockModalUser) return;
    setProcessingUserId(blockModalUser._id);
    try {
      const res = await adminService.toggleCitizenBlock(blockModalUser._id, {
        block: true,
        reason: blockReasonInput.trim(),
      });
      toast.success(res?.message || t("Blocked {name}.", { name: blockModalUser.name }));
      setBlockModalUser(null);
      setBlockReasonInput("");
      await loadCitizens();
    } catch (err) {
      toast.error(err.response?.data?.message || t("Could not block user."));
    } finally {
      setProcessingUserId(null);
    }
  };

  const handleUnblock = async (citizen) => {
    setProcessingUserId(citizen._id);
    try {
      const res = await adminService.toggleCitizenBlock(citizen._id, {
        block: false,
      });
      toast.success(res?.message || t("Unblocked {name}.", { name: citizen.name }));
      await loadCitizens();
    } catch (err) {
      toast.error(err.response?.data?.message || t("Could not unblock user."));
    } finally {
      setProcessingUserId(null);
    }
  };

  const handleSendChatMessage = async ({ approveAndUnblock = false } = {}) => {
    if (!activeChatUser) return;
    const cid = activeChatUser._id;
    const rawDraft = (chatDrafts[cid] || "").trim();
    const messageText =
      approveAndUnblock && !rawDraft
        ? t("Appeal approved by administrator. Your citizen account has been unblocked.")
        : rawDraft;

    if (!messageText) return;

    setSendingChat(true);
    try {
      const pendingCitizenAppeal = (activeChatUser.blockedAppeals || []).find(
        (a) => a.sender !== "admin" && !a.adminReply && a.status === "Pending"
      );

      await adminService.replyToCitizenAppeal(cid, {
        ...(pendingCitizenAppeal ? { appealId: pendingCitizenAppeal._id } : { asNewMessage: true }),
        adminReply: messageText,
        status: approveAndUnblock ? "Resolved" : "Reviewed",
      });

      if (approveAndUnblock && activeChatUser.isSuspended) {
        await adminService.toggleCitizenBlock(cid, { block: false });
        toast.success(
          t("Appeal approved & {name} unblocked.", {
            name: activeChatUser.name || t("citizen"),
          })
        );
      }

      setChatDrafts((prev) => ({ ...prev, [cid]: "" }));
      await loadCitizens(true);
    } catch (err) {
      toast.error(err.response?.data?.message || t("Could not send message."));
    } finally {
      setSendingChat(false);
    }
  };

  const activeChatUser = useMemo(
    () => users.find((u) => String(u._id) === String(activeChatUserId)) || null,
    [users, activeChatUserId]
  );

  const activeChatMessages = useMemo(
    () => buildAppealChatMessages(activeChatUser?.blockedAppeals),
    [activeChatUser]
  );

  useEffect(() => {
    if (activeChatUserId && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [activeChatUserId, activeChatMessages.length]);

  const categoryCounts = summary?.categoryCounts || {
    all: users.length,
    high_risk: users.filter((u) => u.activityCategory === "high_risk").length,
    watchlist: users.filter((u) => u.activityCategory === "watchlist").length,
    highly_active: users.filter((u) => u.activityCategory === "highly_active").length,
    active: users.filter((u) => u.activityCategory === "active").length,
    inactive: users.filter((u) => u.activityCategory === "inactive").length,
    blocked: users.filter((u) => u.isSuspended).length,
  };

  const filteredUsers = useMemo(() => {
    const q = String(search || "").toLowerCase();
    const list = users.filter((u) => {
      const matchesCategory =
        categoryFilter === "all" ||
        (categoryFilter === "appeals"
          ? Array.isArray(u.blockedAppeals) && u.blockedAppeals.length > 0
          : categoryFilter === "blocked"
          ? Boolean(u.isSuspended)
          : u.activityCategory === categoryFilter);

      const matchesSearch =
        !q ||
        String(u.name || "").toLowerCase().includes(q) ||
        String(u.email || "").toLowerCase().includes(q) ||
        String(u.phone || "").toLowerCase().includes(q);

      return matchesCategory && matchesSearch;
    });

    if (sortBy === "fake_desc") {
      return [...list].sort((a, b) => (b.fakeComplaints || 0) - (a.fakeComplaints || 0));
    }
    if (sortBy === "total_desc") {
      return [...list].sort((a, b) => (b.totalComplaints || 0) - (a.totalComplaints || 0));
    }
    if (sortBy === "newest") {
      return [...list].sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );
    }
    return list;
  }, [users, search, categoryFilter, sortBy]);

  const activeTotal = (categoryCounts.highly_active || 0) + (categoryCounts.active || 0);

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {t("Registered Citizen Users")}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              {formatNumber(summary.totalCitizens ?? users.length)}{" "}
              {t("registered citizens categorized by complaint activity")} &bull;{" "}
              {t("Staff officers are managed separately under Officers.")}
            </p>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => loadCitizens(false)}
            disabled={loading}
            className="font-semibold rounded-xl text-xs shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            <span>{t("Refresh")}</span>
          </Button>
        </div>

        {/* Auto-Block Toggle Card (>=3 Fake Complaints) */}
        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <span
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${
                autoBlockEnabled
                  ? "bg-rose-50 text-rose-700 border-rose-200"
                  : "bg-slate-100 text-slate-600 border-slate-200"
              }`}
            >
              <ShieldBan className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                {t("Auto-Block Citizens with Fake Complaints")} (&ge; {formatNumber(fakeThreshold)})
              </p>
              <p className="text-[11px] text-slate-500">
                {autoBlockEnabled
                  ? t("ON — Citizens whose fake/rejected complaints are {count} or more are automatically blocked from logging in or filing new complaints.", {
                      count: formatNumber(fakeThreshold),
                    })
                  : t("OFF (Manual Mode) — Admin manually reviews flagged citizens below and chooses whom to block.")}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span
              className={`text-xs font-extrabold ${
                autoBlockEnabled ? "text-rose-700" : "text-slate-600"
              }`}
            >
              {savingAutoBlock
                ? t("Updating...")
                : autoBlockEnabled
                ? t("Auto-Block ON")
                : t("Manual (OFF)")}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={autoBlockEnabled}
              aria-label={t("Toggle Auto-Block Citizens with Fake Complaints {count} or more", {
                count: fakeThreshold,
              })}
              disabled={savingAutoBlock}
              onClick={handleToggleAutoBlock}
              className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-rose-500 focus:ring-offset-2 ${
                autoBlockEnabled ? "bg-rose-600" : "bg-slate-300"
              } ${savingAutoBlock ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                  autoBlockEnabled ? "translate-x-6" : "translate-x-0"
                }`}
              />
            </button>
          </div>
        </div>

        {/* Citizen Activity Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5 sm:gap-4">
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 shadow-sm space-y-1">
            <span className="text-[11px] font-bold text-indigo-700 uppercase tracking-wider block">
              {t("Total Citizens")}
            </span>
            <p className="text-2xl font-black text-indigo-950">{formatNumber(categoryCounts.all)}</p>
            <p className="text-[11px] text-indigo-700 font-medium">{t("Registered accounts")}</p>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-sm space-y-1">
            <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block">
              {t("Active & Valid")}
            </span>
            <p className="text-2xl font-black text-emerald-950">{formatNumber(activeTotal)}</p>
            <p className="text-[11px] text-emerald-700 font-medium">
              {formatNumber(categoryCounts.highly_active)} {t("Highly Active")}
            </p>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-sm space-y-1">
            <span className="text-[11px] font-bold text-amber-700 uppercase tracking-wider block">
              {t("Watchlist (1–2 Fake)")}
            </span>
            <p className="text-2xl font-black text-amber-950">{formatNumber(categoryCounts.watchlist)}</p>
            <p className="text-[11px] text-amber-700 font-medium">{t("Flagged / rejected once or twice")}</p>
          </div>

          <div className="rounded-2xl border border-red-200 bg-red-50/50 p-4 shadow-sm space-y-1">
            <span className="text-[11px] font-bold text-red-700 uppercase tracking-wider block">
              {t("High Risk (>=3 Fake)")}
            </span>
            <p className="text-2xl font-black text-red-950">{formatNumber(categoryCounts.high_risk)}</p>
            <p className="text-[11px] text-red-700 font-semibold">
              {t("{count} at >={limit} fake limit", {
                count: formatNumber(summary.thresholdExceededCount || 0),
                limit: formatNumber(fakeThreshold),
              })}
            </p>
          </div>

          <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4 shadow-sm space-y-1">
            <span className="text-[11px] font-bold text-rose-800 uppercase tracking-wider block">
              {t("Blocked Citizens")}
            </span>
            <p className="text-2xl font-black text-rose-950">{formatNumber(categoryCounts.blocked)}</p>
            <p className="text-[11px] text-rose-700 font-medium">{t("Login & filing restricted")}</p>
          </div>
        </div>

        {/* Vigilant Appeal Alert Bar (shows whenever blocked citizens have pending messages) */}
        {(summary.pendingAppealsCount || 0) > 0 && (
          <div className="rounded-2xl border-2 border-indigo-300 bg-indigo-50/80 px-5 py-3.5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white shadow-xs">
                <MessageSquare className="h-4 w-4" />
              </span>
              <div>
                <p className="text-xs sm:text-sm font-extrabold text-indigo-950">
                  {t("{count} Blocked Citizen Appeals Awaiting Admin Review", {
                    count: formatNumber(summary.pendingAppealsCount),
                  })}
                </p>
                <p className="text-[11px] text-indigo-800">
                  {t("Review citizen explanations below to reply directly or unblock verified accounts.")}
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => setCategoryFilter("appeals")}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shrink-0 cursor-pointer"
            >
              {t("Review Appeals")} ({formatNumber(summary.usersWithAppealsCount || summary.pendingAppealsCount)})
            </Button>
          </div>
        )}

        {/* Search & Activity Category Filter Tabs */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("Search citizens by name, email, or phone…")}
                className="h-9 w-full pl-9 pr-3 text-xs rounded-xl border border-slate-200 bg-slate-50 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 focus:outline-none focus:border-blue-500"
            >
              <option value="priority">{t("Sort: Vigilance Priority (Appeals & Risk)")}</option>
              <option value="fake_desc">{t("Sort: Fake Complaints (High to Low)")}</option>
              <option value="total_desc">{t("Sort: Total Filed (High to Low)")}</option>
              <option value="newest">{t("Sort: Newest Registered")}</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {[
              { id: "all", label: `${t("All")} (${formatNumber(categoryCounts.all)})` },
              { id: "high_risk", label: `${t("High Risk / Fake")} (${formatNumber(categoryCounts.high_risk)})` },
              { id: "watchlist", label: `${t("Watchlist")} (${formatNumber(categoryCounts.watchlist)})` },
              { id: "highly_active", label: `${t("Highly Active")} (${formatNumber(categoryCounts.highly_active)})` },
              { id: "active", label: `${t("Active")} (${formatNumber(categoryCounts.active)})` },
              { id: "inactive", label: `${t("Inactive / New")} (${formatNumber(categoryCounts.inactive)})` },
              { id: "blocked", label: `${t("Blocked")} (${formatNumber(categoryCounts.blocked)})` },
              {
                id: "appeals",
                label: `${t("Contact / Appeals")} (${formatNumber(
                  summary.usersWithAppealsCount ?? users.filter((u) => u.blockedAppeals?.length > 0).length
                )})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`px-3 py-1.5 rounded-xl font-bold border transition cursor-pointer ${
                  categoryFilter === tab.id
                    ? tab.id === "high_risk" || tab.id === "blocked" || tab.id === "appeals"
                      ? "bg-rose-600 text-white border-rose-600"
                      : "bg-[#0E1B38] text-white border-[#0E1B38]"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="text-xs text-slate-500">
            {t("Showing")} <strong className="text-slate-900">{formatNumber(filteredUsers.length)}</strong> {t("of")}{" "}
            {formatNumber(users.length)} {t("citizens")}
          </div>
        </div>

        {/* Citizen Activity List */}
        {loading && users.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-400">
            {t("Loading registered citizens & activity metrics…")}
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-400">
            {t("No citizens match this activity category or search filter.")}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredUsers.map((u) => {
              const style = CATEGORY_STYLES[u.activityCategory] || CATEGORY_STYLES.inactive;
              const isBusy = processingUserId === u._id;

              return (
                <div
                  key={u._id || u.email}
                  className={`rounded-2xl border bg-white p-4 sm:p-5 shadow-xs transition text-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                    u.isSuspended
                      ? "border-rose-300 bg-rose-50/20"
                      : u.exceedsFakeThreshold || u.activityCategory === "high_risk"
                      ? "border-red-200 bg-red-50/15"
                      : "border-slate-200"
                  }`}
                >
                  {/* Left: Citizen Identity & Activity Stats */}
                  <div className="space-y-2.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl font-bold ${style.avatar}`}>
                        {u.isSuspended ? (
                          <ShieldBan className="h-4 w-4" />
                        ) : u.fakeComplaints >= 1 ? (
                          <ShieldAlert className="h-4 w-4" />
                        ) : (
                          <User className="h-4 w-4" />
                        )}
                      </span>
                      <span className="font-extrabold text-sm text-slate-900">
                        {u.name || t("Registered Citizen")}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveChatUserId((prev) => (String(prev) === String(u._id) ? null : u._id))
                        }
                        title={
                          (u.pendingAppealsCount || 0) > 0
                            ? t("{count} pending citizen messages — Open appeal chat", {
                                count: formatNumber(u.pendingAppealsCount),
                              })
                            : t("Open message chat with citizen")
                        }
                        aria-label={t("Open chat with {name}", { name: u.name || t("citizen") })}
                        className={`relative inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                          String(activeChatUserId) === String(u._id)
                            ? "border-[#00A884] bg-[#00A884] text-white shadow-xs"
                            : (u.pendingAppealsCount || 0) > 0
                            ? "border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                            : (u.blockedAppeals?.length || 0) > 0
                            ? "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            : "border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                        }`}
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        {(u.pendingAppealsCount || 0) > 0 ? (
                          <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-black text-white">
                            {formatNumber(u.pendingAppealsCount)}
                          </span>
                        ) : (u.blockedAppeals?.length || 0) > 0 ? (
                          <span className="text-[10px] font-extrabold">
                            {formatNumber(u.blockedAppeals.length)}
                          </span>
                        ) : null}
                      </button>
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[10px] font-extrabold uppercase ${style.pill}`}
                      >
                        {t(u.activityLabel)}
                      </span>
                      {u.exceedsFakeThreshold && !u.isSuspended && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-red-300 bg-red-100 text-red-900 text-[10px] font-black">
                          <AlertTriangle className="h-3 w-3" />
                          <span>
                            {t("Reached >={count} Fake Limit", { count: formatNumber(fakeThreshold) })}
                          </span>
                        </span>
                      )}
                      {u.isSuspended && u.blockedBy && (
                        <span className="px-2 py-0.5 rounded-full border border-slate-300 bg-white text-slate-700 text-[10px] font-bold">
                          {u.blockedBy === "auto" ? t("Auto-Blocked") : t("Blocked by Admin")}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Mail className="h-3.5 w-3.5 text-slate-400" />
                        <span>{u.email}</span>
                      </span>
                      {u.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5 text-slate-400" />
                          <span>{u.phone}</span>
                        </span>
                      )}
                      {u.createdAt && (
                        <span>
                          {t("Joined")} {formatDate(u.createdAt)}
                        </span>
                      )}
                    </div>

                    {/* Per-User Complaint Activity Breakdown */}
                    <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                      <span className="rounded-lg bg-slate-100 text-slate-700 font-bold px-2.5 py-1">
                        {t("Total Filed:")} {formatNumber(u.totalComplaints ?? 0)}
                      </span>
                      <span className="rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold px-2.5 py-1">
                        {t("Valid:")} {formatNumber(u.legitimateComplaints ?? 0)}
                      </span>
                      <span className="rounded-lg bg-blue-50 text-blue-700 border border-blue-200 font-bold px-2.5 py-1">
                        {t("Resolved:")} {formatNumber(u.resolvedComplaints ?? 0)}
                      </span>
                      <span
                        className={`rounded-lg border font-extrabold px-2.5 py-1 ${
                          (u.fakeComplaints ?? 0) >= fakeThreshold
                            ? "bg-red-100 text-red-900 border-red-300"
                            : (u.fakeComplaints ?? 0) > 0
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : "bg-slate-50 text-slate-500 border-slate-200"
                        }`}
                      >
                        {t("Fake / Invalid:")} {formatNumber(u.fakeComplaints ?? 0)} / {formatNumber(fakeThreshold)} {t("Limit")}
                      </span>
                    </div>

                    {/* Visual Vigilance Risk Meter */}
                    <div className="max-w-xs space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            (u.fakeComplaints ?? 0) >= fakeThreshold
                              ? "bg-rose-600"
                              : (u.fakeComplaints ?? 0) > 0
                              ? "bg-amber-500"
                              : "bg-emerald-500"
                          }`}
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(((u.fakeComplaints ?? 0) / Math.max(fakeThreshold, 1)) * 100)
                            )}%`,
                          }}
                        />
                      </div>
                    </div>

                    {u.isSuspended && u.blockedReason && (
                      <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-900">
                        <strong>{t("Block Reason:")}</strong> {u.blockedReason}
                        {u.blockedAt ? ` (${formatDate(u.blockedAt)})` : ""}
                      </p>
                    )}
                  </div>

                  {/* Right: Admin Block / Unblock Action */}
                  <div className="flex items-center justify-end gap-2 shrink-0">
                    {u.isSuspended ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleUnblock(u)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                        <span>{isBusy ? t("Unblocking...") : t("Unblock Citizen")}</span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => openBlockModal(u)}
                        className={`font-bold text-xs rounded-xl cursor-pointer ${
                          (u.fakeComplaints ?? 0) > 0
                            ? "bg-rose-600 hover:bg-rose-700 text-white"
                            : "bg-white hover:bg-rose-50 text-rose-700 border border-rose-200"
                        }`}
                      >
                        <ShieldBan className="h-3.5 w-3.5 mr-1.5" />
                        <span>{isBusy ? t("Blocking...") : t("Block Citizen")}</span>
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Modal: Confirm Manual Citizen Block */}
        {blockModalUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
            <div className="relative max-w-md w-full bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-start justify-between gap-3 border-b pb-3">
                <div className="flex items-center gap-2">
                  <ShieldBan className="h-5 w-5 text-rose-600" />
                  <h3 className="font-extrabold text-slate-900 text-base">
                    {t("Block Citizen Account")}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setBlockModalUser(null)}
                  className="rounded-full bg-slate-100 p-1.5 text-slate-500 hover:bg-slate-200 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                <p className="font-extrabold text-slate-900">{blockModalUser.name}</p>
                <p className="text-slate-500">{blockModalUser.email}</p>
                <p className="text-rose-700 font-bold pt-0.5">
                  {t("Fake / Invalid Complaints:")} {formatNumber(blockModalUser.fakeComplaints ?? 0)} {t("of")}{" "}
                  {formatNumber(blockModalUser.totalComplaints ?? 0)} {t("total filed")}
                </p>
              </div>

              <form onSubmit={handleConfirmBlock} className="space-y-3 text-xs">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">
                    {t("Block Reason (shown to citizen on login)")}
                  </label>
                  <textarea
                    rows={3}
                    value={blockReasonInput}
                    onChange={(e) => setBlockReasonInput(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                    placeholder={t("Explain why this citizen account is being blocked...")}
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setBlockModalUser(null)}
                    className="font-bold rounded-xl"
                  >
                    {t("Cancel")}
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={processingUserId === blockModalUser._id || !blockReasonInput.trim()}
                    className="bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl"
                  >
                    {processingUserId === blockModalUser._id ? t("Blocking...") : t("Confirm Block")}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}
        {/* Floating Right-Side WhatsApp-Style Citizen Chat Drawer */}
        {activeChatUser && (
          <div className="fixed bottom-4 right-4 z-[10000] flex h-[600px] max-h-[85vh] w-[95vw] max-w-[420px] flex-col rounded-3xl border border-slate-300 bg-[#EFEAE2] shadow-2xl overflow-hidden animate-in slide-in-from-bottom-4 duration-200 sm:bottom-6 sm:right-6">
            {/* WhatsApp-Style Header */}
            <div className="flex items-center justify-between gap-2 bg-[#075E54] px-4 py-3 text-white shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/20 font-extrabold text-sm text-white">
                  {(activeChatUser.name || "C").charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="truncate font-bold text-sm text-white">
                      {activeChatUser.name || t("Registered Citizen")}
                    </h3>
                    {activeChatUser.isSuspended && (
                      <span className="shrink-0 rounded-full bg-rose-500 px-1.5 py-0.5 text-[9px] font-black uppercase text-white">
                        {t("Blocked")}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-[10px] text-emerald-100/90">
                    {activeChatUser.email} &bull; {formatNumber(activeChatUser.fakeComplaints ?? 0)}/{formatNumber(fakeThreshold)} {t("fake")}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {activeChatUser.isSuspended && (
                  <button
                    type="button"
                    disabled={sendingChat}
                    onClick={() => handleSendChatMessage({ approveAndUnblock: true })}
                    title={t("Approve Appeal & Unblock Citizen")}
                    className="inline-flex items-center gap-1 rounded-full bg-[#25D366] hover:bg-[#1ebe5d] px-2.5 py-1 text-[10px] font-extrabold text-slate-950 transition cursor-pointer disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    <span>{t("Unblock")}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => loadCitizens(true)}
                  title={t("Refresh chat")}
                  className="rounded-full p-1.5 text-emerald-100 hover:bg-white/15 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveChatUserId(null)}
                  aria-label={t("Close chat")}
                  className="rounded-full p-1.5 text-emerald-100 hover:bg-white/15 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Subtle Block Context Strip */}
            {activeChatUser.isSuspended && activeChatUser.blockedReason && (
              <div className="bg-amber-50 border-b border-amber-200 px-3.5 py-1.5 text-[10px] text-amber-950 shrink-0">
                <strong className="font-bold">{t("Block Reason:")}</strong> {activeChatUser.blockedReason}
              </div>
            )}

            {/* Chat Message Stream */}
            <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2">
              <div className="flex justify-center pb-1">
                <span className="rounded-full bg-white/80 px-3 py-0.5 text-[10px] font-semibold text-slate-500 shadow-2xs">
                  {t("Direct Admin ↔ Citizen Appeal Chat")}
                </span>
              </div>

              {activeChatMessages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-center px-6 text-xs text-slate-500 space-y-2">
                  <div className="rounded-2xl bg-white/85 px-4 py-3 shadow-xs space-y-1">
                    <p className="font-bold text-slate-700">{t("No messages yet")}</p>
                    <p className="text-[11px] text-slate-500">
                      {t("Messages sent by {name} or sent by you below will appear here in real time.", {
                        name: activeChatUser.name || t("this citizen"),
                      })}
                    </p>
                  </div>
                </div>
              ) : (
                activeChatMessages.map((msg) => {
                  const isAdminBubble = msg.from === "admin";
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isAdminBubble ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-2xl px-3 py-2 text-xs shadow-xs ${
                          isAdminBubble
                            ? "bg-[#D9FDD3] text-slate-900 rounded-tr-xs"
                            : "bg-white text-slate-900 rounded-tl-xs"
                        }`}
                      >
                        {!isAdminBubble && msg.subject && (
                          <span className="mb-1 inline-block rounded-md bg-rose-50 px-1.5 py-0.5 text-[9px] font-extrabold text-rose-700 border border-rose-100">
                            {msg.subject}
                          </span>
                        )}
                        <p className="whitespace-pre-line leading-relaxed text-[12px]">
                          {msg.text}
                        </p>
                        {msg.phone && (
                          <p className="mt-1 text-[10px] text-slate-500">
                            {t("Phone:")} {msg.phone}
                          </p>
                        )}
                        <div className="mt-1 flex items-center justify-end gap-1 text-[9px] text-slate-500">
                          <span>{formatChatTime(msg.time, language)}</span>
                          {isAdminBubble && (
                            <CheckCheck className="h-3 w-3 text-[#53BDEB]" />
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Quick Reply Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto bg-[#F0F2F5] border-t border-slate-200 px-3 pt-2 pb-1 shrink-0">
              {[
                { label: t("+ Provide valid evidence"), text: t("Please provide valid civic evidence going forward.") },
                { label: t("+ Remains blocked"), text: t("Account remains blocked due to repeated fake/rejected submissions.") },
                { label: t("+ Unblocking account"), text: t("Appeal verified — unblocking your citizen account.") },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() =>
                    setChatDrafts((prev) => ({
                      ...prev,
                      [activeChatUser._id]: chip.text,
                    }))
                  }
                  className="shrink-0 rounded-full border border-slate-300 bg-white hover:bg-emerald-50 hover:border-emerald-300 px-2.5 py-1 text-[10px] font-semibold text-slate-700 cursor-pointer transition"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* WhatsApp-Style Bottom Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendChatMessage();
              }}
              className="flex items-center gap-2 bg-[#F0F2F5] px-3 py-2.5 shrink-0"
            >
              <input
                type="text"
                value={chatDrafts[activeChatUser._id] || ""}
                onChange={(e) =>
                  setChatDrafts((prev) => ({
                    ...prev,
                    [activeChatUser._id]: e.target.value,
                  }))
                }
                placeholder={t("Message {name}...", { name: activeChatUser.name || t("citizen") })}
                maxLength={800}
                className="h-10 flex-1 rounded-full border border-slate-200 bg-white px-4 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#00A884]"
              />
              <button
                type="submit"
                disabled={sendingChat || !(chatDrafts[activeChatUser._id] || "").trim()}
                aria-label={t("Send message")}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#00A884] hover:bg-[#008f6f] text-white shadow-sm transition cursor-pointer disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

export default AdminUsers;
