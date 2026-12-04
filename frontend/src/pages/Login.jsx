import React, { useState, useEffect } from "react";
import { Link, useNavigate, useSearchParams, useLocation } from "react-router-dom";
import {
  Mail,
  Lock,
  ArrowRight,
  Eye,
  EyeOff,
  SearchCheck,
  Timer,
  Building2,
  Landmark,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import AuthShell from "../components/AuthShell";
import BlockedCitizenContactModal from "../components/BlockedCitizenContactSection";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { getBlockedCitizenContext, setBlockedCitizenContext, clearBlockedCitizenContext } from "../utils/blockedCitizen";
import authService from "../services/authService";

const GOV_DEMO_ACCOUNTS = [
  { role: "Water Supply", name: "Priya Verma", email: "officer.water@example.com" },
  { role: "Roads & Infra", name: "Rajesh Sharma", email: "officer.roads@example.com" },
  { role: "Sanitation", name: "Amit Kumar", email: "officer.sanitation@example.com" },
  { role: "Electricity", name: "Sunita Rao", email: "officer.electricity@example.com" },
  { role: "Public Safety", name: "Meena Joshi", email: "officer.safety@example.com" },
  { role: "Administrator", name: "All Departments", email: "admin@example.com" },
];

export function Login() {
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const portalParam = searchParams.get("portal");
  const redirectParam = searchParams.get("redirect") || location.state?.from?.pathname || "";
  const [govMode, setGovMode] = useState(portalParam === "gov");

  const navigate = useNavigate();
  const { user, login, isCitizen, isGovernment } = useAuth();

  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem("remembered_login_email") || "";
    } catch {
      return "";
    }
  });
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(() => {
    try {
      return Boolean(localStorage.getItem("remembered_login_email"));
    } catch {
      return false;
    }
  });
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blockedAccountInfo, setBlockedAccountInfo] = useState(null);
  const [showAppealModal, setShowAppealModal] = useState(false);

  // Hydrate blocked-citizen context across page reloads, redirects (/login?blocked=1), and window switches
  useEffect(() => {
    if (govMode) return undefined;

    const syncBlockedState = () => {
      const ctx = getBlockedCitizenContext();
      if (!ctx?.appealToken || !ctx?.blockedCitizen) return;

      setBlockedAccountInfo(ctx.blockedCitizen);
      authService
        .getBlockedStatus(ctx.appealToken)
        .then((res) => {
          if (res?.isBlocked && res?.blockedCitizen) {
            setBlockedCitizenContext({
              appealToken: ctx.appealToken,
              blockedCitizen: res.blockedCitizen,
            });
            setBlockedAccountInfo(res.blockedCitizen);
          } else if (res && res.isBlocked === false) {
            clearBlockedCitizenContext();
            setBlockedAccountInfo(null);
            setShowAppealModal(false);
          }
        })
        .catch(() => {});
    };

    syncBlockedState();
    window.addEventListener("focus", syncBlockedState);
    window.addEventListener("storage", syncBlockedState);
    return () => {
      window.removeEventListener("focus", syncBlockedState);
      window.removeEventListener("storage", syncBlockedState);
    };
  }, [govMode, searchParams]);

  const getSafeRedirect = (role) => {
    if (!redirectParam || !redirectParam.startsWith("/")) return null;
    if (role === "admin" && redirectParam.startsWith("/admin")) return redirectParam;
    if ((role === "officer" || role === "admin") && redirectParam.startsWith("/government")) return redirectParam;
    if ((role === "client" || role === "citizen") && redirectParam.startsWith("/citizen")) return redirectParam;
    return null;
  };

  useEffect(() => {
    if (portalParam === "gov") setGovMode(true);
    else if (portalParam === "citizen") setGovMode(false);
  }, [portalParam]);

  useEffect(() => {
    if (user?.token) {
      const target = getSafeRedirect(user.role);
      if (target) {
        navigate(target, { replace: true });
      } else if (user.role === "admin") {
        navigate("/admin/dashboard", { replace: true });
      } else if (isGovernment) {
        navigate("/government/dashboard", { replace: true });
      } else if (isCitizen) {
        navigate("/citizen/dashboard", { replace: true });
      }
    }
  }, [user, isCitizen, isGovernment, navigate]);

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!email || !password) {
      toast.error(t("err_login_empty", "Please fill in both email and password"));
      return;
    }

    setBusy(true);
    setBlockedAccountInfo(null);
    try {
      const loggedUser = await login({
        email: email.trim(),
        password,
        role: govMode ? undefined : "client",
      });

      try {
        if (rememberMe) {
          localStorage.setItem("remembered_login_email", email.trim());
        } else {
          localStorage.removeItem("remembered_login_email");
        }
      } catch {}

      toast.success(t("msg_welcome_back_user", { name: loggedUser.name }, "Welcome back, {{name}}!"));

      const target = getSafeRedirect(loggedUser.role);
      if (target) {
        navigate(target);
      } else if (loggedUser.role === "admin") {
        navigate("/admin/dashboard");
      } else if (loggedUser.role === "officer") {
        navigate("/government/dashboard");
      } else {
        navigate("/citizen/dashboard");
      }
    } catch (err) {
      const data = err.response?.data;
      const msg = data?.message || err.message || t("err_invalid_credentials", "Invalid email or password");
      if (err.response?.status === 403 && data?.code === "ACCOUNT_BLOCKED" && data?.appealToken && data?.blockedCitizen) {
        setBlockedCitizenContext({
          appealToken: data.appealToken,
          blockedCitizen: data.blockedCitizen,
        });
        setBlockedAccountInfo(data.blockedCitizen);
        return;
      }
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const fillDemo = (demoEmail, demoPass, isGov) => {
    setEmail(demoEmail);
    setPassword(demoPass);
    setGovMode(isGov);
    toast.info(t("msg_filled_credentials", { email: demoEmail }, "Filled credentials for {{email}}"));
  };

  return (
    <AuthShell
      subtitle={govMode ? t("portal_government") : t("portal_citizen")}
      title={t("Welcome Back!")}
      copy={
        govMode
          ? t("login_gov_copy", "Manage and resolve citizen complaints efficiently with AI review tools.")
          : t("login_citizen_copy", "Continue to report, track, and help build cleaner and safer communities.")
      }
      features={[
        { icon: SearchCheck, t: t("btn_report_issue"), d: t("login_feat1_desc", "Upload photos and precise location") },
        { icon: Timer, t: t("login_feat2_title", "Track in Real Time"), d: t("login_feat2_desc", "Live status updates and milestones") },
        { icon: Building2, t: t("login_feat3_title", "Make a Better City"), d: t("login_feat3_desc", "Collaborate for transparent governance") },
      ]}
      quote={t("login_quote", "Together for Cleaner, Safer and Happier Communities")}
    >
      {/* Portal Switcher Tabs */}
      <div className="mb-6 grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1.5">
        <button
          type="button"
          onClick={() => setGovMode(false)}
          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition-all cursor-pointer ${
            !govMode
              ? "bg-white text-primary shadow-xs"
              : "text-slate-500 hover:text-slate-800"
          }`}
        >
          <Users className="h-4 w-4" />
          <span>{t("Citizen Login")}</span>
        </button>
        <button
          type="button"
          onClick={() => setGovMode(true)}
          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition-all cursor-pointer ${
            govMode
              ? "bg-[#0B1736] text-white shadow-xs"
              : "text-slate-500 hover:text-slate-800"
          }`}
        >
          <Landmark className="h-4 w-4" />
          <span>{t("Government Login")}</span>
        </button>
      </div>

      <div className="text-center">
        <h2 className="text-2xl font-extrabold text-navy">
          {govMode ? t("portal_officer_title") : t("auth_login_title")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("auth_login_subtitle")}</p>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div className="relative">
          <Mail className="absolute left-3.5 top-3.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="email"
            required
            placeholder={t("auth_email")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="pl-11"
          />
        </div>

        <div className="space-y-2">
          <div className="relative">
            <Lock className="absolute left-3.5 top-3.5 h-4 w-4 text-muted-foreground" />
            <Input
              type={showPassword ? "text" : "password"}
              required
              placeholder={t("auth_password")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="px-11"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3.5 top-3.5 text-muted-foreground hover:text-foreground cursor-pointer"
              aria-label={t("Toggle password visibility")}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          <div className="flex items-center justify-between px-0.5 text-xs">
            <label className="flex items-center gap-1.5 cursor-pointer select-none text-muted-foreground hover:text-slate-800">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-primary focus:ring-primary accent-primary"
              />
              <span>{t("Remember me")}</span>
            </label>
            <Link
              to={`/forgot-password${govMode ? "?portal=gov" : ""}`}
              className="font-bold text-primary hover:text-primary/80 hover:underline transition-colors"
            >
              {t("auth_forgot_password")}
            </Link>
          </div>
        </div>

        {blockedAccountInfo && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-2">
            <Button
              type="button"
              onClick={() => setShowAppealModal(true)}
              className="w-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs h-10 rounded-xl cursor-pointer"
            >
              {t("Request Unblock")}
            </Button>
          </div>
        )}

        <Button
          type="submit"
          variant={govMode ? "navy" : "hero"}
          size="xl"
          className="w-full"
          disabled={busy}
        >
          {busy ? t("btn_submitting") : t("nav_login")} <ArrowRight />
        </Button>
      </form>

      <div className="mt-6 border-t border-slate-200 pt-4">
        <p className="mb-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {t("Demo Sign In")}
        </p>

        {!govMode ? (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => fillDemo("citizen@example.com", "password123", false)}
              className="min-w-[130px] rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-center text-[11px] text-slate-800 transition-colors hover:bg-slate-100 cursor-pointer"
            >
              <span className="block text-[10px] font-medium text-slate-500">{t("Citizen")}</span>
              <span className="font-semibold text-slate-800">Ramesh Sharma</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
            {GOV_DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => fillDemo(acc.email, "password123", true)}
                className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-left text-slate-800 transition-colors hover:bg-slate-100 cursor-pointer"
              >
                <span className="block text-[10px] font-medium text-slate-500">{t(acc.role)}</span>
                <span className="font-semibold text-slate-800">{acc.name === "All Departments" ? t("All Departments") : acc.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {!govMode ? (
        <p className="mt-5 text-center text-sm text-muted-foreground">
          {t("Don't have an account?")}{" "}
          <Link to="/register" className="font-bold text-primary hover:underline">
            {t("Register now")}
          </Link>
        </p>
      ) : (
        <p className="mt-5 text-center text-xs text-muted-foreground">
          {t("Authorised officers only.")}
        </p>
      )}

      <BlockedCitizenContactModal
        isOpen={showAppealModal}
        onClose={() => setShowAppealModal(false)}
        onUnblocked={() => setBlockedAccountInfo(null)}
      />
    </AuthShell>
  );
}

export default Login;
