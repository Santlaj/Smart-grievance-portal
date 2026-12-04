import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ShieldBan,
  Send,
  Phone,
  AlertTriangle,
  RefreshCw,
  CheckCheck,
  ShieldCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import authService from "../services/authService";
import { useLanguage } from "../context/LanguageContext";
import {
  BLOCKED_CITIZEN_EVENT,
  clearBlockedCitizenContext,
  getBlockedCitizenContext,
  setBlockedCitizenContext,
} from "../utils/blockedCitizen";
import { buildAppealChatMessages, formatChatTime } from "../utils/appealChat";

const APPEAL_SUBJECTS = [
  "Request Unblock Review",
  "False Positive AI / Evidence Flag",
  "Explanation for Rejected Complaints",
  "Account Mistakenly Blocked",
];

export function BlockedCitizenContactModal({ isOpen, onClose, onUnblocked }) {
  const { t, language } = useLanguage();
  const [blockedContext, setBlockedContextState] = useState(() => getBlockedCitizenContext());
  const [subject, setSubject] = useState(APPEAL_SUBJECTS[0]);
  const [contactPhone, setContactPhone] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const chatEndRef = useRef(null);

  const syncFromServer = useCallback(
    async (silent = true) => {
      const ctx = getBlockedCitizenContext();
      if (!ctx?.appealToken) return;
      if (!silent) setRefreshing(true);
      try {
        const res = await authService.getBlockedStatus(ctx.appealToken);
        if (res?.isBlocked && res?.blockedCitizen) {
          const next = {
            appealToken: ctx.appealToken,
            blockedCitizen: res.blockedCitizen,
          };
          setBlockedCitizenContext(next);
          setBlockedContextState(next);
          if (res.blockedCitizen.phone) {
            setContactPhone((prev) => prev || res.blockedCitizen.phone);
          }
        } else if (res && res.isBlocked === false) {
          clearBlockedCitizenContext();
          toast.success(t("msg_account_unblocked_login", "Good news! Your account has been unblocked by the administrator. You can now log in."));
          if (onUnblocked) onUnblocked();
          if (onClose) onClose();
        }
      } catch {
        // Preserve locally verified appeal thread on transient failure
      } finally {
        if (!silent) setRefreshing(false);
      }
    },
    [onClose, onUnblocked, t]
  );

  useEffect(() => {
    if (!isOpen) return undefined;
    const ctx = getBlockedCitizenContext();
    setBlockedContextState(ctx);
    if (ctx?.blockedCitizen?.phone) {
      setContactPhone((prev) => prev || ctx.blockedCitizen.phone);
    }

    syncFromServer(true);

    const onFocusOrStorage = (e) => {
      if (e?.type === "storage" || e?.type === BLOCKED_CITIZEN_EVENT) {
        setBlockedContextState(getBlockedCitizenContext());
      }
      syncFromServer(true);
    };
    const interval = setInterval(() => syncFromServer(true), 8000);
    window.addEventListener("focus", onFocusOrStorage);
    window.addEventListener("storage", onFocusOrStorage);
    window.addEventListener(BLOCKED_CITIZEN_EVENT, onFocusOrStorage);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocusOrStorage);
      window.removeEventListener("storage", onFocusOrStorage);
      window.removeEventListener(BLOCKED_CITIZEN_EVENT, onFocusOrStorage);
    };
  }, [isOpen, syncFromServer]);

  const citizen = blockedContext?.blockedCitizen || null;
  const appeals = useMemo(
    () => (Array.isArray(citizen?.blockedAppeals) ? citizen.blockedAppeals : []),
    [citizen]
  );
  const chatMessages = useMemo(() => buildAppealChatMessages(appeals), [appeals]);

  useEffect(() => {
    if (isOpen && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [isOpen, chatMessages.length]);

  if (!isOpen || !citizen) {
    return null;
  }

  const pendingCount = appeals.filter((a) => a.status === "Pending").length;
  const reachedCap = pendingCount >= 15;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const clean = message.trim();
    if (clean.length < 2) {
      toast.error(t("err_appeal_msg_short", "Please type a message (at least 2 characters)."));
      return;
    }

    setSubmitting(true);
    try {
      const res = await authService.submitBlockedAppeal({
        appealToken: blockedContext.appealToken,
        subject,
        message: clean,
        contactPhone: contactPhone.trim(),
      });

      const updatedCitizen = {
        ...citizen,
        blockedAppeals: res?.blockedAppeals || [res?.appeal, ...appeals].filter(Boolean),
      };
      const updatedCtx = {
        appealToken: blockedContext.appealToken,
        blockedCitizen: updatedCitizen,
      };
      setBlockedCitizenContext(updatedCtx);
      setBlockedContextState(updatedCtx);
      setMessage("");
    } catch (err) {
      toast.error(err.response?.data?.message || t("err_send_msg_fail", "Could not send message."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
      <div className="relative flex h-[620px] max-h-[90vh] w-full max-w-lg flex-col rounded-3xl border border-slate-300 bg-[#EFEAE2] shadow-2xl overflow-hidden">
        {/* WhatsApp-Style Header */}
        <div className="flex items-center justify-between gap-3 bg-[#075E54] px-4 py-3 text-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-rose-500/90 text-white shadow-sm">
              <ShieldBan className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate font-bold text-sm sm:text-base text-white">
                  {t("Central Administrator")}
                </h2>
                <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[9px] font-bold uppercase text-emerald-100">
                  {t("Support Chat")}
                </span>
              </div>
              <p className="truncate text-[11px] text-emerald-100/90">
                {citizen.name} ({citizen.email})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => syncFromServer(false)}
              disabled={refreshing}
              title={t("Refresh messages & admin replies")}
              className="rounded-full p-2 text-emerald-100 hover:bg-white/15 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("btn_close", "Close")}
              className="rounded-full p-2 text-emerald-100 hover:bg-white/15 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Account Block Reason Context */}
        {citizen.blockedReason && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-[11px] text-amber-950 shrink-0">
            <strong className="font-bold">
              {citizen.blockedBy === "auto" ? t("Auto-Block Reason:") : t("Admin Block Reason:")}
            </strong>{" "}
            {citizen.blockedReason}
          </div>
        )}

        {/* Chronological Two-Way Chat Bubbles */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
          <div className="flex justify-center pb-1">
            <span className="rounded-full bg-white/85 px-3 py-0.5 text-[10px] font-semibold text-slate-500 shadow-2xs">
              {t("Messages sync live between Citizen & Admin")}
            </span>
          </div>

          {chatMessages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center px-6">
              <div className="rounded-2xl bg-white/90 px-4 py-3.5 text-xs text-slate-600 shadow-xs space-y-1 max-w-xs">
                <p className="font-bold text-slate-800">{t("Start an Unblock Chat")}</p>
                <p className="text-[11px] text-slate-500">
                  {t("appeal_empty_desc", "Explain why your citizen account should be unblocked. Your messages appear immediately in the Administrator's Users chat panel.")}
                </p>
              </div>
            </div>
          ) : (
            chatMessages.map((msg) => {
              const isCitizenBubble = msg.from === "citizen";
              return (
                <div
                  key={msg.id}
                  className={`flex ${isCitizenBubble ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-xs shadow-xs ${
                      isCitizenBubble
                        ? "bg-[#D9FDD3] text-slate-900 rounded-tr-xs"
                        : "bg-white text-slate-900 rounded-tl-xs"
                    }`}
                  >
                    {!isCitizenBubble ? (
                      <span className="mb-1 inline-flex items-center gap-1 text-[10px] font-extrabold text-[#075E54]">
                        <ShieldCheck className="h-3 w-3" /> {t("Central Administrator")}
                      </span>
                    ) : msg.subject ? (
                      <span className="mb-1 inline-block rounded-md bg-emerald-900/10 px-1.5 py-0.5 text-[9px] font-bold text-emerald-950">
                        {t(msg.subject)}
                      </span>
                    ) : null}

                    <p className="whitespace-pre-line leading-relaxed text-[12px]">
                      {msg.text}
                    </p>

                    {msg.phone && (
                      <p className="mt-1 text-[10px] text-slate-500">
                        {t("Callback:")} {msg.phone}
                      </p>
                    )}

                    <div className="mt-1 flex items-center justify-end gap-1 text-[9px] text-slate-500">
                      <span>{formatChatTime(msg.time, language)}</span>
                      {isCitizenBubble && (
                        <CheckCheck
                          className={`h-3 w-3 ${
                            msg.status && msg.status !== "Pending"
                              ? "text-[#53BDEB]"
                              : "text-slate-400"
                          }`}
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Topic + Phone Meta Strip & Bottom Chat Composer */}
        <div className="bg-[#F0F2F5] border-t border-slate-200 px-3 pt-2 pb-2.5 space-y-2 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              aria-label={t("Appeal topic")}
              className="h-8 rounded-xl border border-slate-200 bg-white px-2.5 font-semibold text-slate-700 focus:outline-none focus:border-[#00A884]"
            >
              {APPEAL_SUBJECTS.map((opt) => (
                <option key={opt} value={opt}>
                  {t(opt)}
                </option>
              ))}
            </select>
            <div className="relative">
              <Phone className="h-3 w-3 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder={t("Callback phone (optional)")}
                maxLength={30}
                className="h-8 w-full rounded-xl border border-slate-200 bg-white pl-7 pr-2.5 text-[11px] text-slate-700 focus:outline-none focus:border-[#00A884]"
              />
            </div>
          </div>

          {reachedCap ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>{t("appeal_cap_reached", "15 unread appeal messages sent. Please wait for an administrator reply.")}</span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={1000}
                disabled={submitting}
                placeholder={t("Type your unblock message to administrator...")}
                className="h-10 flex-1 rounded-full border border-slate-200 bg-white px-4 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#00A884]"
              />
              <button
                type="submit"
                disabled={submitting || message.trim().length < 2}
                aria-label={t("Send message")}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#00A884] hover:bg-[#008f6f] text-white shadow-sm transition cursor-pointer disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default BlockedCitizenContactModal;
