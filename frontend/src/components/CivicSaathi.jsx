import React, { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  MessageSquare,
  X,
  Send,
  Compass,
  FileText,
  AlertTriangle,
  Copy,
  Check,
  Volume2,
  VolumeX,
  Mic,
  MicOff,
  ChevronRight,
  ShieldCheck,
  ArrowRight,
  LogIn,
  ClipboardList,
  Megaphone,
  Users,
  BarChart3,
} from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "../context/LanguageContext";
import { useAuth } from "../context/AuthContext";
import assistantService from "../services/assistantService";
import CivicSaathiMascot from "./ai/CivicSaathiMascot";

const QUICK_PROMPTS_BY_LANG = {
  en: ["Report Pothole", "Water Leakage", "Streetlight Broken", "Track Grievance", "Emergency Numbers"],
  hi: ["सड़क का गड्ढा", "पानी की लीकेज", "स्ट्रीट लाइट खराब", "शिकायत ट्रैक करें", "आपातकालीन नंबर"],
  pa: ["ਸੜਕ ਦਾ ਟੋਆ", "ਪਾਣੀ ਦੀ ਲੀਕੇਜ", "ਸਟਰੀਟ ਲਾਈਟ ਖਰਾਬ", "ਸ਼ਿਕਾਇਤ ਟ੍ਰੈਕ ਕਰੋ", "ਐਮਰਜੈਂਸੀ ਨੰਬਰ"],
  bn: ["রাস্তার গর্ত", "জলের পাইপ ফুটো", "রাস্তার আলো নষ্ট", "অভিযোগ ট্র্যাক করুন", "জরুরি নম্বর"],
  ta: ["சாலை குழி", "குடிநீர் கசிவு", "தெரு விளக்கு பழுது", "புகாரை கண்காணிக்கவும்", "அவசர எண்கள்"],
  te: ["రోడ్డు గుంత", "నీటి లీకేజీ", "స్ట్రీట్ లైట్ సమస్య", "ఫిర్యాదు ట్రాక్ చేయండి", "అత్యవసర నంబర్లు"],
  mr: ["रस्त्यावरील खड्डा", "पाण्याची गळती", "पथदिवा बंद", "तक्रार ट्रॅक करा", "आपत्कालीन क्रमांक"],
  gu: ["રસ્તાનો ખાડો", "પાણીની પાઇપલાઇન લીક", "સ્ટ્રીટલાઇટ બંધ", "ફરિયાદ ટ્રેક કરો", "ઇમરજન્સી નંબરો"],
};

const OFFICER_QUICK_PROMPTS = [
  "Active queue summary",
  "Show flagged reviews",
  "Draft 6-hour maintenance notice",
  "Show incoming HQ directives",
];

const ADMIN_QUICK_PROMPTS = [
  "System backlog summary",
  "Show critical & rejected escalations",
  "Officer workload breakdown",
  "Draft SLA compliance directive",
];

const ROLE_COPILOT_META = {
  citizen: {
    launcherLabel: "AI Citizen Guide",
    headerSubtitle: "Your Smart Guide to a Better City",
    inputPlaceholder: "Ask CivicSaathi or describe your civic issue...",
    loadingText: "CivicSaathi is consulting municipal guidelines...",
    fallbackWelcome: "Namaste! I am CivicSaathi, your digital municipal guide. I can help you draft civic complaints, track active grievances, or explain municipal procedures. How may I assist you today?",
  },
  officer: {
    launcherLabel: "Officer Copilot",
    headerSubtitle: "Department Triage & Dispatch Copilot",
    inputPlaceholder: "Ask about your queue, flagged reviews, or draft a notice...",
    loadingText: "Checking your department queue and directives...",
    fallbackWelcome: "Welcome, Officer. I can summarize your department queue, surface flagged cases needing review, draft public civic notices, or pull HQ directives.",
  },
  admin: {
    launcherLabel: "Command Copilot",
    headerSubtitle: "System Oversight & Directive Copilot",
    inputPlaceholder: "Ask about system metrics, escalations, workloads, or directives...",
    loadingText: "Analyzing municipal system metrics and escalations...",
    fallbackWelcome: "Welcome, Administrator. I can summarize department backlogs, surface escalations, audit officer workloads, or draft HQ directives.",
  },
};

/**
 * Render inline **bold** markdown markers cleanly as <strong> elements.
 */
function renderBoldText(text = "") {
  const parts = String(text).split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={i} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

export function CivicSaathi() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { language, t } = useLanguage();
  const { user } = useAuth();

  const normalizedRole =
    user?.role === "admin"
      ? "admin"
      : user?.role === "officer"
      ? "officer"
      : user?.token
      ? "citizen"
      : null;

  const isPortalRouteAllowed =
    Boolean(user && user.token && normalizedRole) &&
    ((normalizedRole === "citizen" && pathname.startsWith("/citizen")) ||
      (normalizedRole === "officer" && pathname.startsWith("/government")) ||
      (normalizedRole === "admin" &&
        (pathname.startsWith("/admin") || pathname.startsWith("/government"))));

  const activeMeta = ROLE_COPILOT_META[normalizedRole || "citizen"];

  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("chat");
  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState(null);
  const [speakingIndex, setSpeakingIndex] = useState(null);
  const [isListening, setIsListening] = useState(false);

  const messagesEndRef = useRef(null);
  const recognitionRef = useRef(null);
  const lastSessionKeyRef = useRef("");

  const getRoleQuickPrompts = () => {
    if (normalizedRole === "officer") return OFFICER_QUICK_PROMPTS;
    if (normalizedRole === "admin") return ADMIN_QUICK_PROMPTS;
    return QUICK_PROMPTS_BY_LANG[language] || QUICK_PROMPTS_BY_LANG.en;
  };

  // Reset conversation cleanly and load role-scoped welcome when switching users/roles or language
  useEffect(() => {
    const sessionKey = `${user?._id || "anon"}:${normalizedRole || "none"}`;
    const sessionChanged = lastSessionKeyRef.current !== sessionKey;
    if (sessionChanged) {
      lastSessionKeyRef.current = sessionKey;
      setIsOpen(false);
      setActiveTab("chat");
      setInputValue("");
    }

    if (!isPortalRouteAllowed) {
      if (messages.length > 0) setMessages([]);
      return;
    }

    let cancelled = false;
    async function loadWelcome() {
      const quicks = getRoleQuickPrompts();
      try {
        const welcomeData = await assistantService.chat({
          message: "",
          language,
        });
        if (cancelled) return;
        setMessages([
          {
            sender: "ai",
            text: welcomeData.reply || activeMeta.fallbackWelcome,
            quickPrompts: quicks,
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          },
        ]);
      } catch {
        if (cancelled) return;
        setMessages([
          {
            sender: "ai",
            text: activeMeta.fallbackWelcome,
            quickPrompts: quicks,
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          },
        ]);
      }
    }

    if (sessionChanged || messages.length === 0 || messages.length === 1) {
      loadWelcome();
    }
    return () => {
      cancelled = true;
    };
  }, [language, isPortalRouteAllowed, user?._id, normalizedRole]);

  // Scroll to bottom
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen, isLoading]);

  // Speech Recognition (Web Speech API)
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;

      const localeMap = {
        en: "en-IN",
        hi: "hi-IN",
        pa: "pa-Guru-IN",
        bn: "bn-IN",
        ta: "ta-IN",
        te: "te-IN",
        mr: "mr-IN",
        gu: "gu-IN",
      };
      recognition.lang = localeMap[language] || "en-IN";

      recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        setInputValue((prev) => (prev ? `${prev} ${transcript}` : transcript));
        setIsListening(false);
      };

      recognition.onerror = () => setIsListening(false);
      recognition.onend = () => setIsListening(false);

      recognitionRef.current = recognition;
    }
  }, [language]);

  const toggleListening = () => {
    if (!recognitionRef.current) {
      toast.error("Speech recognition is not supported in this browser.");
      return;
    }
    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      try {
        recognitionRef.current.start();
        setIsListening(true);
        toast.info("Listening... Speak your civic query.");
      } catch {
        setIsListening(false);
      }
    }
  };

  // Text to Speech
  const handleSpeak = (text, index) => {
    if (!("speechSynthesis" in window)) {
      toast.error("Speech synthesis is not supported on this device.");
      return;
    }

    if (speakingIndex === index) {
      window.speechSynthesis.cancel();
      setSpeakingIndex(null);
      return;
    }

    window.speechSynthesis.cancel();
    const cleanText = text.replace(/[*#_`]/g, "");
    const utterance = new SpeechSynthesisUtterance(cleanText);

    const voiceLangMap = {
      en: "en-IN",
      hi: "hi-IN",
      bn: "bn-IN",
      ta: "ta-IN",
      te: "te-IN",
      mr: "mr-IN",
      gu: "gu-IN",
      pa: "pa-IN",
    };
    utterance.lang = voiceLangMap[language] || "en-IN";

    utterance.onend = () => setSpeakingIndex(null);
    utterance.onerror = () => setSpeakingIndex(null);

    setSpeakingIndex(index);
    window.speechSynthesis.speak(utterance);
  };

  const handleCopy = (text, index) => {
    navigator.clipboard.writeText(String(text).replace(/\*\*/g, ""));
    setCopiedIndex(index);
    toast.success(t("msg_copied", "Copied to clipboard!"));
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleSend = async (overrideText = null, mode = "") => {
    const textToSend = overrideText || inputValue;
    if (!textToSend.trim() && !mode) return;

    if (!overrideText) setInputValue("");

    const newMsg = {
      sender: "user",
      text: textToSend || (mode === "draft" ? "Draft complaint" : mode === "track" ? "Track status" : "Emergency Helplines"),
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, newMsg]);
    setIsLoading(true);

    try {
      const response = await assistantService.chat({
        message: textToSend,
        language,
        mode,
      });

      const aiReply = {
        sender: "ai",
        text: response.reply,
        draft: response.draft,
        noticeDraft: response.noticeDraft,
        directiveDraft: response.directiveDraft,
        checklist: response.checklist || response.draft?.checklist,
        action: response.action,
        complaints: response.complaints,
        intent: response.intent,
        requiresAuth: response.requiresAuth,
        quickPrompts: response.quickPrompts,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };

      setMessages((prev) => {
        const next = [...prev, aiReply];
        try {
          const savedPrivacy = JSON.parse(localStorage.getItem("citizen_privacy_settings") || "{}");
          const autoRead = user?.privacySettings?.autoReadVoice ?? savedPrivacy?.autoReadVoice ?? false;
          if (autoRead && response.reply) {
            handleSpeak(response.reply, next.length - 1);
          }
        } catch {}
        return next;
      });
    } catch (err) {
      const status = err?.response?.status;
      const data = err?.response?.data;

      if (status === 401 || data?.requiresAuth) {
        setMessages((prev) => [
          ...prev,
          {
            sender: "ai",
            text: data?.reply || "To protect your privacy, please log in to your citizen account to view and track your private grievances.",
            requiresAuth: true,
            action: data?.action || {
              type: "redirect_login",
              label: "Log In to Track Grievance",
              url: "/login?redirect=/citizen/track",
            },
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            sender: "ai",
            text: "CivicSaathi is currently processing other inquiries. Please try asking again shortly.",
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          },
        ]);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenFormWithDraft = (draft, action) => {
    if (action?.url) {
      navigate(action.url);
      setIsOpen(false);
      return;
    }
    // Fallback: build prefill URL
    const params = new URLSearchParams({
      title: draft.title || "",
      category: draft.category || "",
      department: draft.department || "",
      description: draft.description || "",
    });
    navigate(`/citizen/raise?${params.toString()}`);
    setIsOpen(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  if (!isPortalRouteAllowed) return null;

  const getTabButtonClass = (tabId, activeTone = "blue") => {
    const isActive = activeTab === tabId;
    if (!isActive) {
      return "flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap text-slate-600 hover:bg-white/60 cursor-pointer";
    }
    return activeTone === "rose"
      ? "flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap bg-rose-50 text-rose-600 shadow-xs ring-1 ring-rose-200 cursor-pointer"
      : "flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap bg-white text-[#2563EB] shadow-xs ring-1 ring-slate-200 cursor-pointer";
  };

  return (
    <>
      {/* Floating Launcher: Authenticated Portal Assistant */}
      {!isOpen && (
        <aside aria-label="CivicSaathi AI Assistant" className="fixed bottom-6 right-6 z-[9999] flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="group relative flex items-center gap-2.5 rounded-full bg-[#0E1B38] pl-2 pr-4 py-1.5 text-white shadow-xl shadow-slate-900/30 transition-all duration-300 hover:scale-105 hover:bg-[#162544] hover:shadow-2xl focus:outline-hidden focus:ring-4 focus:ring-[#2563EB]/40 border border-white/10 cursor-pointer"
            aria-label="Open CivicSaathi AI Assistant"
          >
            {/* 3D Robot Mascot with Electric-Blue Status Beacon */}
            <CivicSaathiMascot size="md" state="idle" showBeacon={true} />

            <div className="flex flex-col text-left leading-none">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold tracking-tight text-white">
                  CivicSaathi
                </span>
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#38BDF8] shadow-[0_0_6px_#38BDF8]"></span>
              </div>
              <span className="text-[10px] text-slate-300 font-medium mt-0.5">
                {activeMeta.launcherLabel}
              </span>
            </div>
          </button>
        </aside>
      )}

      {/* Main CivicSaathi Dialog Window */}
      {isOpen && (
        <section
          aria-label="CivicSaathi AI Assistant"
          className="fixed bottom-4 right-4 z-[9999] flex h-[630px] w-[95vw] max-w-[440px] flex-col rounded-3xl border border-slate-200 bg-white shadow-2xl backdrop-blur-xl transition-all duration-300 sm:bottom-6 sm:right-6"
        >
          {/* Brand Header: Deep Midnight Navy (#0E1B38) */}
          <header className="flex items-center justify-between border-b border-white/10 bg-[#0E1B38] px-5 py-3.5 text-white rounded-t-3xl">
            <div className="flex items-center gap-3">
              <CivicSaathiMascot
                size="md"
                state={isLoading ? "thinking" : speakingIndex !== null ? "active" : "idle"}
                showBeacon={false}
              />
              <div>
                <h3 className="text-sm font-bold tracking-tight text-white">
                  CivicSaathi
                </h3>
                <p className="text-[11px] text-slate-300">
                  {activeMeta.headerSubtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Role-Tailored Mode Navigation Pills (Strictly isolated per role) */}
          <nav aria-label="Assistant Modes" className="flex border-b border-slate-200 bg-slate-50/90 p-2 gap-1.5 overflow-x-auto">
            {normalizedRole === "citizen" && (
              <>
                <button type="button" onClick={() => setActiveTab("chat")} className={getTabButtonClass("chat")}>
                  <MessageSquare className="h-3.5 w-3.5" />
                  {t("nav_chat", "Chat & Guide")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("draft");
                    setMessages((prev) => [
                      ...prev,
                      {
                        sender: "ai",
                        text: "Please describe the civic issue you want to report (for example: location and problem details), and I will prepare a complaint draft for you.",
                        quickPrompts: getRoleQuickPrompts().slice(0, 3),
                        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                      },
                    ]);
                  }}
                  className={getTabButtonClass("draft")}
                >
                  <FileText className="h-3.5 w-3.5" />
                  {t("nav_draft", "Draft Grievance")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("track");
                    handleSend("What is the status of my complaints?", "track");
                  }}
                  className={getTabButtonClass("track")}
                >
                  <Compass className="h-3.5 w-3.5" />
                  {t("nav_track", "Track Grievances")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("emergency");
                    handleSend("Emergency helplines", "emergency");
                  }}
                  className={getTabButtonClass("emergency", "rose")}
                >
                  <AlertTriangle className="h-3.5 w-3.5 text-rose-500" />
                  112 {t("priority_emergency", "Emergency")}
                </button>
              </>
            )}

            {normalizedRole === "officer" && (
              <>
                <button type="button" onClick={() => setActiveTab("chat")} className={getTabButtonClass("chat")}>
                  <MessageSquare className="h-3.5 w-3.5" />
                  Officer Guide
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("officer_queue");
                    handleSend("Summarize my active department queue", "officer_queue");
                  }}
                  className={getTabButtonClass("officer_queue")}
                >
                  <ClipboardList className="h-3.5 w-3.5" />
                  My Queue
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("officer_review");
                    handleSend("Show flagged complaints needing review", "officer_review");
                  }}
                  className={getTabButtonClass("officer_review")}
                >
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                  Needs Review
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("officer_notice");
                    setMessages((prev) => [
                      ...prev,
                      {
                        sender: "ai",
                        text: "Describe the public maintenance or utility notice you want to broadcast to citizens (e.g., affected block and duration in hours), and I will prepare a notice draft.",
                        quickPrompts: ["Draft 6-hour maintenance notice"],
                        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                      },
                    ]);
                  }}
                  className={getTabButtonClass("officer_notice")}
                >
                  <Megaphone className="h-3.5 w-3.5" />
                  Draft Notice
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("officer_directives");
                    handleSend("Show active HQ directives and triage SOPs", "officer_directives");
                  }}
                  className={getTabButtonClass("officer_directives")}
                >
                  <FileText className="h-3.5 w-3.5" />
                  Directives
                </button>
              </>
            )}

            {normalizedRole === "admin" && (
              <>
                <button type="button" onClick={() => setActiveTab("chat")} className={getTabButtonClass("chat")}>
                  <MessageSquare className="h-3.5 w-3.5" />
                  Command Guide
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("admin_overview");
                    handleSend("Give a system-wide grievance backlog summary", "admin_overview");
                  }}
                  className={getTabButtonClass("admin_overview")}
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                  Overview
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("admin_escalations");
                    handleSend("Show critical, rejected, and flagged escalations", "admin_escalations");
                  }}
                  className={getTabButtonClass("admin_escalations", "rose")}
                >
                  <AlertTriangle className="h-3.5 w-3.5 text-rose-500" />
                  Escalations
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("admin_officers");
                    handleSend("Audit officer workload breakdown across departments", "admin_officers");
                  }}
                  className={getTabButtonClass("admin_officers")}
                >
                  <Users className="h-3.5 w-3.5" />
                  Workloads
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("admin_directive");
                    setMessages((prev) => [
                      ...prev,
                      {
                        sender: "ai",
                        text: "Specify the executive directive you want to issue (e.g., target department and compliance instruction), and I will prepare a formal HQ directive draft.",
                        quickPrompts: ["Draft SLA compliance directive"],
                        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                      },
                    ]);
                  }}
                  className={getTabButtonClass("admin_directive")}
                >
                  <Megaphone className="h-3.5 w-3.5" />
                  Draft Directive
                </button>
              </>
            )}
          </nav>

          {/* Messages Scroll Area: Crisp Pure White (#FFFFFF) & Slate-50 (#F8FAFC) */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#F8FAFC] text-xs">
            {messages.map((msg, index) => {
              const isAi = msg.sender === "ai";
              return (
                <div
                  key={index}
                  className={`flex flex-col ${isAi ? "items-start" : "items-end"} gap-1`}
                >
                  <div className="flex items-end gap-2 max-w-[90%]">
                    {isAi && (
                      <CivicSaathiMascot
                        size="sm"
                        state={speakingIndex === index ? "active" : "idle"}
                        className="mb-0.5"
                      />
                    )}

                    <div
                      className={`rounded-2xl px-4 py-3 leading-relaxed shadow-2xs ${
                        isAi
                          ? "bg-white border border-slate-200 text-slate-800"
                          : "bg-[#0E1B38] text-white font-medium"
                      }`}
                    >
                      <p className="whitespace-pre-line select-text">{renderBoldText(msg.text)}</p>

                      {/* Interactive Draft Card: Soft Blue background (bg-blue-50/60), Royal Blue badge, Midnight Navy button */}
                      {msg.draft && (
                        <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 text-slate-800 shadow-xs">
                          <div className="flex items-center justify-between border-b border-blue-200/60 pb-2 mb-2.5">
                            <span className="text-[11px] font-bold text-[#2563EB] flex items-center gap-1.5">
                              <FileText className="h-3.5 w-3.5" />
                              Structured Municipal Draft
                            </span>
                          </div>

                          <div className="space-y-1.5 text-[11px]">
                            <p><strong>Title:</strong> {msg.draft.title}</p>
                            <p><strong>Department:</strong> {msg.draft.department}</p>
                            <p><strong>Target SLA:</strong> {msg.draft.sla}</p>
                          </div>

                          {/* 3 Checklist Items */}
                          {msg.checklist && msg.checklist.length > 0 && (
                            <div className="mt-3 rounded-lg bg-white/80 p-2.5 border border-blue-100">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                                Recommended Verification Checklist:
                              </p>
                              <ul className="space-y-1">
                                {msg.checklist.map((item, cIdx) => (
                                  <li key={cIdx} className="flex items-start gap-1.5 text-[10px] text-slate-700">
                                    <Check className="h-3 w-3 text-[#2563EB] mt-0.5 shrink-0" />
                                    <span>{item}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Form Action: "Open in Grievance Form" navigating to /citizen/raise with pre-filled state */}
                          <div className="mt-3 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleOpenFormWithDraft(msg.draft, msg.action)}
                              className="flex items-center gap-1.5 rounded-lg bg-[#0E1B38] px-3.5 py-2 text-[11px] font-bold text-white shadow-xs hover:bg-[#162544] transition-colors"
                            >
                              <ArrowRight className="h-3 w-3 text-blue-300" />
                              Open in Grievance Form
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopy(msg.text, index)}
                              className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                            >
                              {copiedIndex === index ? <Check className="h-3 w-3 text-[#2563EB]" /> : <Copy className="h-3 w-3" />}
                              Copy
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Officer Public Notice Draft Card */}
                      {msg.noticeDraft && (
                        <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 text-slate-800 shadow-xs">
                          <div className="flex items-center justify-between border-b border-blue-200/60 pb-2 mb-2.5">
                            <span className="text-[11px] font-bold text-[#2563EB] flex items-center gap-1.5">
                              <Megaphone className="h-3.5 w-3.5" />
                              Civic Broadcast Notice Draft
                            </span>
                            <span className="rounded-full bg-[#2563EB] px-2.5 py-0.5 text-[10px] font-bold text-white">
                              {msg.noticeDraft.priority} Priority
                            </span>
                          </div>
                          <div className="space-y-1.5 text-[11px]">
                            <p><strong>Title:</strong> {msg.noticeDraft.title}</p>
                            <p><strong>Department:</strong> {msg.noticeDraft.category}</p>
                            <p><strong>Message:</strong> {msg.noticeDraft.message}</p>
                          </div>
                          {msg.action?.url && (
                            <button
                              type="button"
                              onClick={() => {
                                navigate(msg.action.url);
                                setIsOpen(false);
                              }}
                              className="mt-3 flex items-center gap-1.5 rounded-lg bg-[#0E1B38] px-3.5 py-2 text-[11px] font-bold text-white shadow-xs hover:bg-[#162544] transition-colors cursor-pointer"
                            >
                              <ArrowRight className="h-3 w-3 text-blue-300" />
                              {msg.action.label || "Open in Directives & Notices"}
                            </button>
                          )}
                        </div>
                      )}

                      {/* Admin Executive Directive Draft Card */}
                      {msg.directiveDraft && (
                        <div className="mt-3 rounded-xl border border-purple-200 bg-purple-50/60 p-3.5 text-slate-800 shadow-xs">
                          <div className="flex items-center justify-between border-b border-purple-200/60 pb-2 mb-2.5">
                            <span className="text-[11px] font-bold text-purple-700 flex items-center gap-1.5">
                              <FileText className="h-3.5 w-3.5" />
                              HQ Executive Directive Draft
                            </span>
                            <span className="rounded-full bg-purple-700 px-2.5 py-0.5 text-[10px] font-bold text-white">
                              {msg.directiveDraft.priority} Priority
                            </span>
                          </div>
                          <div className="space-y-1.5 text-[11px]">
                            <p><strong>Title:</strong> {msg.directiveDraft.title}</p>
                            <p>
                              <strong>Audience:</strong>{" "}
                              {msg.directiveDraft.targetDepartmentName
                                ? `${msg.directiveDraft.targetDepartmentName} Officers`
                                : "All Municipal Officers"}
                            </p>
                            <p><strong>Instruction:</strong> {msg.directiveDraft.message}</p>
                          </div>
                          {msg.action?.url && (
                            <button
                              type="button"
                              onClick={() => {
                                navigate(msg.action.url);
                                setIsOpen(false);
                              }}
                              className="mt-3 flex items-center gap-1.5 rounded-lg bg-[#0E1B38] px-3.5 py-2 text-[11px] font-bold text-white shadow-xs hover:bg-[#162544] transition-colors cursor-pointer"
                            >
                              <ArrowRight className="h-3 w-3 text-purple-300" />
                              {msg.action.label || "Open in Directives Console"}
                            </button>
                          )}
                        </div>
                      )}

                      {/* Unauthenticated Security Safeguard: 401 Login Prompt */}
                      {msg.requiresAuth && (
                        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
                          <p className="text-[11px] font-semibold flex items-center gap-1.5">
                            <ShieldCheck className="h-4 w-4 text-amber-600 shrink-0" />
                            Privacy Verification Required
                          </p>
                          <p className="text-[10px] text-amber-800 mt-1">
                            Your grievance history is protected. Please log in to view active tracking.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              navigate("/login?redirect=/citizen/track");
                              setIsOpen(false);
                            }}
                            className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[#0E1B38] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#162544] transition-colors"
                          >
                            <LogIn className="h-3.5 w-3.5 text-blue-300" />
                            {msg.action?.label || "Log In to Track Grievance"}
                          </button>
                        </div>
                      )}

                      {/* Role-Scoped Complaint / Case Telemetry Cards */}
                      {msg.complaints && msg.complaints.length > 0 && (
                        <div className="mt-3 space-y-2">
                          {msg.complaints.map((c, cIdx) => {
                            const targetUrl =
                              c.url ||
                              (normalizedRole === "admin"
                                ? `/admin/complaints?id=${c._id || c.code}`
                                : normalizedRole === "officer"
                                ? `/government/complaints?id=${c._id || c.code}`
                                : `/citizen/track?id=${c.code}`);
                            return (
                              <div key={cIdx} className="rounded-xl border border-blue-100 bg-white p-3 text-slate-800 shadow-2xs">
                                <div className="flex items-center justify-between border-b border-slate-100 pb-1.5 mb-1.5">
                                  <span className="font-mono text-[11px] font-bold text-[#2563EB]">
                                    {c.code}
                                  </span>
                                  <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                                    {c.status}
                                  </span>
                                </div>
                                <p className="font-semibold text-slate-900">{c.title}</p>
                                {c.flagReason && (
                                  <p className="mt-1 text-[10px] font-medium text-amber-700">
                                    ⚠ {c.flagReason}
                                  </p>
                                )}
                                <div className="mt-1 flex items-center justify-between text-[10px] text-slate-600">
                                  <span>🏢 {c.department}</span>
                                  {c.priority && normalizedRole !== "citizen" ? (
                                    <span className="font-semibold">{c.priority} Priority</span>
                                  ) : (
                                    <span>{c.assignedOfficer ? `Officer: ${c.assignedOfficer}` : "Unassigned"}</span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigate(targetUrl);
                                    setIsOpen(false);
                                  }}
                                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#2563EB] hover:text-blue-800 transition-colors cursor-pointer"
                                >
                                  {normalizedRole === "citizen" ? "View Tracking Details" : "Inspect Grievance"}{" "}
                                  <ChevronRight className="h-3 w-3" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Direct Action CTA when response has standalone portal link */}
                      {msg.action?.url && !msg.draft && !msg.noticeDraft && !msg.directiveDraft && !msg.requiresAuth && (
                        <div className="mt-3">
                          <button
                            type="button"
                            onClick={() => {
                              navigate(msg.action.url);
                              setIsOpen(false);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E1B38] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#162544] transition-colors cursor-pointer"
                          >
                            <ArrowRight className="h-3 w-3 text-blue-300" />
                            {msg.action.label || "Open Console"}
                          </button>
                        </div>
                      )}

                      {/* Quick Prompt Suggestions */}
                      {msg.quickPrompts && msg.quickPrompts.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap gap-1.5">
                          {msg.quickPrompts.map((prompt, pIdx) => (
                            <button
                              key={pIdx}
                              type="button"
                              onClick={() => handleSend(prompt)}
                              className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-medium text-slate-700 hover:bg-blue-50 hover:border-blue-300 hover:text-[#2563EB] transition-all text-left"
                            >
                              {prompt}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Message Action Toolbar (Timestamp, Voice Speak, Copy) */}
                  {isAi && (
                    <div className="flex items-center gap-2 pl-8 text-[10px] text-slate-600">
                      <span>{msg.timestamp}</span>
                      <button
                        type="button"
                        onClick={() => handleSpeak(msg.text, index)}
                        className="hover:text-slate-800 transition-colors inline-flex items-center gap-1"
                        title={speakingIndex === index ? "Stop voice" : "Listen in your language"}
                      >
                        {speakingIndex === index ? (
                          <VolumeX className="h-3 w-3 text-rose-500 animate-pulse" />
                        ) : (
                          <Volume2 className="h-3 w-3" />
                        )}
                        <span>{speakingIndex === index ? "Stop" : "Listen"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.text, index)}
                        className="hover:text-slate-800 transition-colors inline-flex items-center gap-1"
                        title="Copy text"
                      >
                        {copiedIndex === index ? (
                          <Check className="h-3 w-3 text-[#2563EB]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedIndex === index ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            {isLoading && (
              <div className="flex items-center gap-2.5 text-slate-600 text-xs pl-1">
                <CivicSaathiMascot size="sm" state="thinking" />
                <div className="flex items-center gap-1.5 rounded-2xl bg-white border border-slate-200 px-3.5 py-2 shadow-2xs">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB] animate-bounce"></span>
                  <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB] animate-bounce [animation-delay:0.2s]"></span>
                  <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB] animate-bounce [animation-delay:0.4s]"></span>
                  <span className="text-[11px] font-medium text-slate-700 ml-1">
                    {activeMeta.loadingText}
                  </span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Footer Input Controls */}
          <footer className="border-t border-slate-200 bg-white p-3 rounded-b-3xl">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleListening}
                className={`rounded-xl p-2.5 transition-colors ${
                  isListening
                    ? "bg-rose-100 text-rose-600 animate-pulse"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-800"
                }`}
                title={isListening ? "Stop listening" : "Speak your query"}
              >
                {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>

              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  normalizedRole === "citizen" && language === "hi"
                    ? "नागरिक समस्या यहाँ लिखें या बोलें..."
                    : activeMeta.inputPlaceholder
                }
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-600 focus:border-[#2563EB] focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#2563EB]/20 transition-all"
              />

              <button
                type="button"
                onClick={() => handleSend()}
                disabled={isLoading || !inputValue.trim()}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#0E1B38] text-white shadow-md shadow-slate-900/25 hover:bg-[#162544] disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                title="Send"
              >
                <Send className="h-4 w-4 text-blue-300" />
              </button>
            </div>
          </footer>
        </section>
      )}
    </>
  );
}

export default CivicSaathi;
