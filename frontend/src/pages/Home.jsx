import React from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Search,
  BrainCircuit,
  ShieldCheck,
  Network,
  BarChart3,
  Users,
  Landmark,
  CheckCircle2,
  FileText,
  UserCheck,
  BadgeCheck,
  Phone,
  Mail,
  Clock,
  MapPin,
  Sparkles,
  SearchCheck,
  ShieldAlert,
} from "lucide-react";
import SiteHeader from "../components/SiteHeader";
import Footer from "../components/Footer";
import { Button } from "../components/ui/Button";
import { useLanguage } from "../context/LanguageContext";

import hero from "../assets/hero-workflow.jpg";
import citizen from "../assets/citizen.jpg";
import officer from "../assets/officer.jpg";
import skyline from "../assets/skyline.jpg";

function Check({ children }) {
  return (
    <li className="flex items-start gap-3 text-sm text-navy">
      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 fill-navy text-card" />
      <span>{children}</span>
    </li>
  );
}

function SectionTitle({ title, sub }) {
  return (
    <div className="mb-12 text-center">
      <div className="flex items-center justify-center gap-5">
        <span className="h-px w-12 bg-primary" />
        <h2 className="text-3xl font-extrabold text-navy md:text-4xl">{title}</h2>
        <span className="h-px w-12 bg-primary" />
      </div>
      {sub && <p className="mt-3 text-base text-muted-foreground">{sub}</p>}
    </div>
  );
}

export function Home() {
  const { t } = useLanguage();

  const steps = [
    {
      icon: FileText,
      t: t("how_step1_title"),
      d: t("how_step1_desc"),
      c: "bg-primary-soft text-primary",
    },
    {
      icon: BrainCircuit,
      t: t("how_step2_title"),
      d: t("how_step2_desc"),
      c: "bg-violet-soft text-violet",
    },
    {
      icon: UserCheck,
      t: t("how_step3_title"),
      d: t("how_step3_desc"),
      c: "bg-success-soft text-success",
    },
    {
      icon: BadgeCheck,
      t: t("how_step4_title"),
      d: t("how_step4_desc"),
      c: "bg-warning-soft text-warning",
    },
  ];

  const faqs = [
    {
      q: t("How do I submit a grievance?"),
      a: t("Register as a citizen, file a complaint with details and a photo, then track its status from your dashboard."),
    },
    {
      q: t("How are officers assigned?"),
      a: t("Administrators assign each complaint to an officer of the concerned department and monitor timelines."),
    },
    {
      q: t("What roles are supported?"),
      a: t("Citizen, officer and admin — each with its own dashboard and controls."),
    },
  ];

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />

      {/* Hero Section */}
      <section id="home" className="relative overflow-hidden">
        <img
          src={hero}
          alt="Civic Redressal Portal"
          width={1920}
          height={912}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-hero-fade" />
        <div className="relative mx-auto max-w-7xl px-6 py-20 md:py-28">
          <div className="max-w-2xl">
            <h1 className="text-5xl font-extrabold leading-[1.08] text-navy md:text-6xl">
              {t("Smarter Grievance Redressal.")}
              <br />
              <span className="text-primary">{t("Better Communities.")}</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-navy/80">
              {t("hero_subtitle")}
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Button asChild variant="hero" size="xl">
                <Link to="/citizen/raise">
                  {t("btn_report_issue_now")} <ArrowRight />
                </Link>
              </Button>
              <Button asChild variant="heroOutline" size="xl">
                <Link to="/login?portal=gov">
                  <Landmark /> {t("portal_officer_title")}
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Portals Section */}
      <section id="portals" className="mx-auto max-w-7xl px-6 py-20">
        <SectionTitle
          title={t("nav_portals")}
          sub={t("Choose your portal based on your role and start making a difference.")}
        />
        <div className="grid gap-8 lg:grid-cols-2">
          {/* Citizen Portal Card */}
          <div className="grid overflow-hidden rounded-3xl border bg-citizen shadow-card sm:grid-cols-[0.9fr_1.1fr]">
            <img
              src={citizen}
              alt="Citizen reporting issue"
              loading="lazy"
              width={768}
              height={896}
              className="h-64 w-full object-cover sm:h-full"
            />
            <div className="p-8">
              <div className="flex items-center gap-4">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
                  <Users className="h-7 w-7" />
                </span>
                <div>
                  <h3 className="text-2xl font-extrabold text-navy">{t("portal_citizen_title")}</h3>
                  <p className="text-sm text-muted-foreground">{t("For Citizens")}</p>
                </div>
              </div>
              <ul className="mt-6 space-y-3.5">
                <Check>{t("Report civic issues with photos and location")}</Check>
                <Check>{t("Track complaint status in real time")}</Check>
                <Check>{t("View department response and resolution")}</Check>
                <Check>{t("Receive notifications on every update")}</Check>
              </ul>
              <Button asChild variant="hero" size="xl" className="mt-8 w-full">
                <Link to="/login?portal=citizen">
                  {t("portal_citizen_title")} <ArrowRight />
                </Link>
              </Button>
            </div>
          </div>

          {/* Government Portal Card */}
          <div className="grid overflow-hidden rounded-3xl border bg-gov shadow-card sm:grid-cols-[1.1fr_0.9fr]">
            <div className="p-8">
              <div className="flex items-center gap-4">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#0B1736] text-white shadow-sm">
                  <Landmark className="h-7 w-7" />
                </span>
                <div>
                  <h3 className="text-2xl font-extrabold text-navy">{t("portal_officer_title")}</h3>
                  <p className="text-sm text-muted-foreground">{t("For Officers & Administrators")}</p>
                </div>
              </div>
              <ul className="mt-6 space-y-3.5">
                <Check>{t("Manage and resolve citizen complaints")}</Check>
                <Check>{t("AI review for duplicates and evidence review")}</Check>
                <Check>{t("Update status, remarks and completion dates")}</Check>
                <Check>{t("View department summaries and announcements")}</Check>
              </ul>
              <Button asChild variant="navy" size="xl" className="mt-8 w-full">
                <Link to="/login?portal=gov">
                  {t("portal_officer_title")} <ArrowRight />
                </Link>
              </Button>
            </div>
            <img
              src={officer}
              alt="Government officer"
              loading="lazy"
              width={768}
              height={896}
              className="h-64 w-full object-cover sm:h-full"
            />
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how" className="mx-auto max-w-7xl px-6 pb-20">
        <SectionTitle
          title={t("how_title")}
          sub={t("how_subtitle")}
        />
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <div key={s.t} className="relative text-center">
              <span className={`mx-auto grid h-20 w-20 place-items-center rounded-full ${s.c}`}>
                <s.icon className="h-8 w-8" />
              </span>
              {i < 3 && (
                <ArrowRight className="absolute -right-6 top-7 hidden h-6 w-6 text-muted-foreground lg:block" />
              )}
              <h3 className="mt-5 text-lg font-bold text-navy">{s.t}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="mx-auto max-w-7xl px-6 pb-20">
        <SectionTitle
          title={t("nav_faq")}
          sub={t("Everything you need to know to get started.")}
        />
        <div className="grid gap-6 md:grid-cols-3">
          {faqs.map((f) => (
            <div key={f.q} className="rounded-3xl border bg-card p-7 shadow-card">
              <h3 className="text-base font-extrabold text-navy">{f.q}</h3>
              <p className="mt-3 text-sm text-muted-foreground leading-relaxed">{f.a}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Call to Action Banner */}
      <section id="contact" className="mx-auto max-w-7xl px-6 pb-20">
        <div className="relative overflow-hidden rounded-3xl border bg-sky shadow-card grid md:grid-cols-12 items-stretch">
          <div className="relative z-10 md:col-span-7 p-8 sm:p-10 md:p-12 lg:p-14 flex flex-col justify-center">
            <p className="text-xs font-bold uppercase tracking-widest text-primary">
              {t("CLEANER CITIES. HAPPIER COMMUNITIES.")}
            </p>
            <h2 className="mt-2.5 text-3xl font-extrabold leading-[1.12] text-navy md:text-4xl lg:text-5xl">
              {t("Let's Build a Better Tomorrow")}
            </h2>
            <p className="mt-4 max-w-xl text-sm text-muted-foreground md:text-base leading-relaxed">
              {t("hero_subtitle")}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Button asChild variant="hero" size="xl">
                <Link to="/citizen/raise">
                  {t("btn_report_issue_now")} <ArrowRight />
                </Link>
              </Button>
              <Button asChild variant="heroOutline" size="xl">
                <Link to="/citizen/complaints">
                  <Search /> {t("btn_track_status")}
                </Link>
              </Button>
            </div>
            <div className="mt-10 grid gap-x-6 gap-y-3.5 text-xs font-semibold text-navy sm:grid-cols-2">
              <span className="flex items-start gap-2.5">
                <Phone className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
                <span>+91 98765 43210</span>
              </span>
              <span className="flex items-start gap-2.5">
                <Mail className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
                <span className="break-all">support@egrievance-portal.com</span>
              </span>
              <span className="flex items-start gap-2.5">
                <Clock className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
                <span>{t("Mon – Fri, 9 AM – 6 PM")}</span>
              </span>
              <span className="flex items-start gap-2.5">
                <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
                <span>{t("Municipal Civic Redressal Center")}</span>
              </span>
            </div>
          </div>
          <div className="relative hidden md:block md:col-span-5 min-h-[360px]">
            <img
              src={skyline}
              alt=""
              loading="lazy"
              width={1536}
              height={640}
              className="absolute inset-0 h-full w-full object-cover object-bottom mix-blend-multiply opacity-90 [mask-image:linear-gradient(to_right,transparent,black_18%)]"
            />
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}

export default Home;
