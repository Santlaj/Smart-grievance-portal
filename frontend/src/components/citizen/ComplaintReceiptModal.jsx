import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "../../context/LanguageContext";
import {
  Printer,
  Download,
  X,
  ShieldCheck,
  CheckCircle2,
  Calendar,
  MapPin,
  Clock,
  User,
  Building2,
  AlertCircle,
} from "lucide-react";

export function ComplaintReceiptModal({ complaint, isOpen, onClose }) {
  const { t, formatDate, formatDateTime, formatNumber } = useLanguage();

  useEffect(() => {
    if (!isOpen || !complaint) return undefined;
    document.body.classList.add("printing-receipt");
    return () => {
      document.body.classList.remove("printing-receipt");
    };
  }, [isOpen, complaint]);

  if (!isOpen || !complaint) return null;

  const trackingId =
    complaint.complaintNumber || `#GRV-${complaint._id.slice(-6).toUpperCase()}`;

  const deptName =
    typeof complaint.department === "object"
      ? complaint.department?.departmentName
    : complaint.department || "Municipal Corporation";

  const isRejected = complaint.status === "Rejected";
  const officerName =
    typeof complaint.assignedOfficer === "object"
      ? complaint.assignedOfficer?.name
      : complaint.assignedOfficer || null;

  const aiScore =
    typeof complaint.authenticityScore === "number"
      ? complaint.authenticityScore
      : typeof complaint.aiValidation?.authenticityScore === "number"
      ? complaint.aiValidation.authenticityScore
      : null;

  const feedbackRating =
    complaint.feedback?.rating || complaint.citizenSatisfaction?.feedbackRating || 0;
  const feedbackComment =
    complaint.feedback?.comment || complaint.citizenSatisfaction?.feedbackComment || "";
  const officialRemarks =
    complaint.remarks || complaint.resolutionDetails?.remarks || "";
  const resolutionPhoto =
    complaint.resolutionImage || complaint.resolutionDetails?.resolutionImage || "";
  const resolvedAt =
    complaint.resolvedAt || complaint.resolutionDetails?.resolvedAt || complaint.closedAt || null;
  const isResolvedOrClosed =
    ["Resolved", "Closed", "RESOLVED_AWAITING_FEEDBACK"].includes(complaint.status) ||
    Boolean(complaint.isClosed && !isRejected);

  const handlePrint = () => {
    window.print();
  };

  return createPortal(
    <div className="receipt-print-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy/60 backdrop-blur-sm overflow-y-auto print:static print:inset-auto print:block print:p-0 print:bg-white print:overflow-visible">
      <div className="receipt-print-card relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-8 print:shadow-none print:border-none print:rounded-none print:m-0 print:max-w-full print:overflow-visible">
        {/* Modal Top Actions (Hidden in Print) */}
        <div className="flex items-center justify-between px-6 py-4 border-b bg-slate-50 print:hidden">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-600 text-white">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <span className="font-bold text-xs text-slate-700">{t("Official Grievance Receipt")}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              type="button"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>{t("Print / Save PDF")}</span>
            </button>
            <button
              onClick={onClose}
              type="button"
              aria-label={t("btn_close", "Close")}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Body */}
        <div className="p-8 sm:p-10 space-y-6 text-slate-800 print:p-0 print:space-y-4" id="printable-receipt">
          {/* Official Government Header */}
          <div className="text-center border-b-2 border-slate-800 pb-5 space-y-1">
            <div className="flex items-center justify-center gap-2 text-primary font-black text-xs uppercase tracking-widest">
              <span>{t("GOVERNMENT OF INDIA")}</span>
              <span>•</span>
              <span>{t("MUNICIPAL CORPORATION")}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-[#0B1736] tracking-tight uppercase">
              {t("SMART CIVIC GRIEVANCE REDRESSAL SYSTEM")}
            </h1>
            <p className="text-[11px] font-semibold text-slate-500">
              {t("Official Electronic Acknowledgment Slip & Audit Registry")}
            </p>
          </div>

          {/* Reference Banner & QR Box */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-6 p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="space-y-1 text-center sm:text-left">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {t("Grievance Reference Number")}
              </span>
              <p className="text-2xl sm:text-3xl font-black tracking-tight text-blue-700 font-mono notranslate" translate="no">
                {trackingId}
              </p>
              <p className="text-[11px] text-slate-500 font-medium">
                {t("Filed on:")}{" "}
                <span className="font-bold text-slate-800">
                  {formatDateTime(complaint.createdAt, {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </p>
            </div>

            {/* Official Digital Verification Stamp */}
            <div className="flex flex-col items-center justify-center gap-1 shrink-0 px-3.5 py-2.5 bg-slate-50 rounded-xl border border-slate-200 text-center min-w-[120px]">
              <ShieldCheck className="h-6 w-6 text-blue-700" />
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-800">
                {t("Digital Token")}
              </span>
              <span className="text-[10px] font-mono font-bold text-blue-700 notranslate" translate="no">
                {trackingId}
              </span>
              <span className="text-[9px] font-mono text-slate-400">
                {t("ID")}: {String(complaint._id).slice(-8).toUpperCase()}
              </span>
            </div>
          </div>

          {/* Grievance Summary Table */}
          <div className="rounded-2xl border border-slate-200 overflow-hidden text-xs">
            <div className="bg-slate-100/80 px-4 py-2.5 font-bold text-slate-700 uppercase tracking-wider text-[11px] border-b">
              {t("Complaint Record Details")}
            </div>
            <div className="divide-y divide-slate-100">
              <div className="grid grid-cols-3 p-3">
                <span className="font-semibold text-slate-500">{t("Subject / Title:")}</span>
                <span className="col-span-2 font-bold text-slate-900">{complaint.title}</span>
              </div>
              <div className="grid grid-cols-3 p-3">
                <span className="font-semibold text-slate-500">{t("Civic Category:")}</span>
                <span className="col-span-2 font-medium text-slate-800">{t(complaint.category)}</span>
              </div>
              <div className="grid grid-cols-3 p-3">
                <span className="font-semibold text-slate-500">{t("Assigned Department:")}</span>
                <span className="col-span-2 font-bold text-blue-700">{t(deptName)}</span>
              </div>
              {officerName && (
                <div className="grid grid-cols-3 p-3">
                  <span className="font-semibold text-slate-500">{t("Assigned Officer:")}</span>
                  <span className="col-span-2 font-medium text-slate-800">{officerName}</span>
                </div>
              )}
              <div className="grid grid-cols-3 p-3">
                <span className="font-semibold text-slate-500">{t("Reported Locality / GPS:")}</span>
                <span className="col-span-2 font-medium text-slate-800">{complaint.location}</span>
              </div>
              <div className="grid grid-cols-3 p-3">
                <span className="font-semibold text-slate-500">{t("Current Status:")}</span>
                <span className="col-span-2 font-bold text-slate-900">
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      ["Resolved", "Closed", "RESOLVED_AWAITING_FEEDBACK"].includes(complaint.status)
                        ? "bg-emerald-100 text-emerald-800"
                        : complaint.status === "Rejected"
                        ? "bg-rose-100 text-rose-800"
                        : ["In Progress", "Accepted and Assigned", "Assigned"].includes(complaint.status)
                        ? "bg-purple-100 text-purple-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {complaint.status === "RESOLVED_AWAITING_FEEDBACK"
                      ? t("Resolved — Awaiting Confirmation")
                      : t(complaint.status)}
                  </span>
                </span>
              </div>
              {resolvedAt && isResolvedOrClosed && (
                <div className="grid grid-cols-3 p-3">
                  <span className="font-semibold text-slate-500">{t("Resolved / Closed On:")}</span>
                  <span className="col-span-2 font-semibold text-emerald-700">
                    {formatDateTime(resolvedAt, {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
              )}
              <div className="grid grid-cols-3 p-3">
                <span className="font-semibold text-slate-500">{t("AI Authenticity Score:")}</span>
                <span
                  className={`col-span-2 font-bold ${
                    aiScore === null
                      ? "text-slate-600"
                      : aiScore < 70
                      ? "text-rose-700"
                      : "text-emerald-700"
                  }`}
                >
                  {aiScore !== null
                    ? `${formatNumber(aiScore)}% ${
                        aiScore < 70
                          ? t("(Flagged: Needs Verification)")
                          : t("(Verified Submission)")
                      }`
                    : t("Pending Verification")}
                </span>
              </div>
            </div>
          </div>

          {/* Rejection Reason (if rejected) */}
          {isRejected && complaint.rejectionReason && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs space-y-1">
              <span className="font-bold text-rose-800 uppercase tracking-wider text-[10px]">
                {t("Official Rejection Reason:")}
              </span>
              <p className="text-rose-900 leading-relaxed">{complaint.rejectionReason}</p>
            </div>
          )}

          {/* Official Remarks (if present) */}
          {officialRemarks && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <span className="font-bold text-slate-700 uppercase tracking-wider text-[10px]">
                {t("Department Action Remarks:")}
              </span>
              <p className="text-slate-600 leading-relaxed italic">{officialRemarks}</p>
            </div>
          )}

          {/* Before & After Resolution Proof (shown on resolved/closed reports) */}
          {isResolvedOrClosed && (complaint.image || resolutionPhoto) && (
            <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200 text-xs space-y-2.5">
              <span className="font-bold text-emerald-900 uppercase tracking-wider text-[10px] block">
                {t("Photographic Redressal Proof:")}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {complaint.image && (
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold text-rose-700 block">
                      {t("Before Redressal (Citizen Evidence)")}
                    </span>
                    <img
                      src={complaint.image}
                      alt={t("Before redressal evidence")}
                      className="h-32 w-full object-cover rounded-lg border border-slate-200 bg-white"
                    />
                  </div>
                )}
                {resolutionPhoto && (
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold text-emerald-700 block">
                      {t("After Redressal (Official Proof)")}
                    </span>
                    <img
                      src={resolutionPhoto}
                      alt={t("After redressal proof")}
                      className="h-32 w-full object-cover rounded-lg border border-emerald-200 bg-white"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Citizen Feedback (if available) */}
          {feedbackRating > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs space-y-1">
              <span className="font-bold text-amber-900 uppercase tracking-wider text-[10px]">
                {t("Citizen Satisfaction Rating:")}
              </span>
              <p className="text-amber-800 font-bold">
                {"★".repeat(feedbackRating)}{"☆".repeat(Math.max(0, 5 - feedbackRating))}{" "}
                ({formatNumber(feedbackRating)} / {formatNumber(5)} {t("Stars")})
              </p>
              {feedbackComment && (
                <p className="text-slate-600 italic mt-0.5">"{feedbackComment}"</p>
              )}
            </div>
          )}

          {/* Verification Footer & Municipal Seal */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-400">
            <div>
              <p className="font-bold text-slate-600">{t("Smart Civic Redressal Portal")}</p>
              <p>
                {t(
                  "receipt_generated_note",
                  { date: formatDate(new Date()) },
                  "Electronically generated on {{date}}. No physical signature required."
                )}
              </p>
            </div>
            <div className="text-right">
              <span className="inline-flex items-center gap-1 font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                <CheckCircle2 className="h-3 w-3" /> {t("VERIFIED REGISTRY")}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default ComplaintReceiptModal;
