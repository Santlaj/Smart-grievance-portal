import React from "react";
import { Link } from "react-router-dom";
import { ShieldCheck, Phone, Mail, Clock, MapPin } from "lucide-react";

export function Footer() {
  const { t } = useLanguage();

  return (
    <footer className="bg-[#0B1736] text-slate-300 border-t border-slate-800">
      <div className="mx-auto max-w-7xl px-6 py-12">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-4">
            <Link to="/" className="inline-flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-600 text-white">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <span className="leading-tight">
                <span className="block text-base font-extrabold text-white">Smart Grievance</span>
                <span className="block text-[11px] text-slate-400">
                  Clean Cities • Responsible Governance
                </span>
              </span>
            </Link>

            <p className="text-xs leading-relaxed text-slate-400 max-w-sm">
              Digital municipal redressal platform connecting citizens, department officers, and
              central administration for accountable civic resolution.
            </p>
          </div>

          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">Platform</h3>
            <ul className="space-y-2 text-xs">
              <li>
                <a href="#home" className="hover:text-white transition-colors">
                  Home
                </a>
              </li>
              <li>
                <a href="#how" className="hover:text-white transition-colors">
                  How It Works
                </a>
              </li>
              <li>
                <a href="#portals" className="hover:text-white transition-colors">
                  Portals
                </a>
              </li>
              <li>
                <a href="#faq" className="hover:text-white transition-colors">
                  FAQ
                </a>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-3 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">Access</h3>
            <ul className="space-y-2 text-xs">
              <li>
                <Link to="/login?portal=citizen" className="hover:text-white transition-colors">
                  Citizen Login
                </Link>
              </li>
              <li>
                <Link to="/register" className="hover:text-white transition-colors">
                  Citizen Registration
                </Link>
              </li>
              <li>
                <Link to="/login?portal=gov" className="hover:text-white transition-colors">
                  Government Portal
                </Link>
              </li>
              <li>
                <Link to="/citizen/raise" className="hover:text-white transition-colors">
                  Report a Complaint
                </Link>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-3 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">
              Civic Support
            </h3>
            <ul className="space-y-2.5 text-xs text-slate-400">
              <li className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                <span>1800-11-2233 (Toll Free)</span>
              </li>
              <li className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                <span>support@egrievance-portal.com</span>
              </li>
              <li className="flex items-center gap-2">
                <Clock className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                <span>Mon – Fri, 9:00 AM – 6:00 PM</span>
              </li>
              <li className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                <span>Municipal Civic Redressal Center</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 border-t border-white/10 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-slate-400">
          <p>© {new Date().getFullYear()} Smart Grievance Redressal Portal. All rights reserved.</p>
          <p>Municipal Grievance Management &amp; Resolution System</p>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
