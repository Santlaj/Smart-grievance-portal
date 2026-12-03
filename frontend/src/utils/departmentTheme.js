import { Compass, Droplets, Trash2, Zap, ShieldAlert, Landmark } from "lucide-react";
import waterBanner from "../assets/departments/water.jpg";
import roadsBanner from "../assets/departments/roads.jpg";
import sanitationBanner from "../assets/departments/sanitation.jpg";
import electricityBanner from "../assets/departments/electricity.jpg";
import safetyBanner from "../assets/departments/safety.jpg";
import governmentBanner from "../assets/government-banner.jpg";

export const DEPARTMENT_THEMES = {
  water: {
    id: "water",
    label: "Water Supply Department",
    banner: waterBanner,
    bannerAlt: "Municipal water tower and supply operations",
    icon: Droplets,
    iconWrapClass: "bg-sky-100 text-sky-600 border-sky-200",
    waveFill: "#E0F2FE",
    waveStroke: "#38BDF8",
  },
  roads: {
    id: "roads",
    label: "Roads & Infrastructure",
    banner: roadsBanner,
    bannerAlt: "Urban highway overpass and road infrastructure",
    icon: Compass,
    iconWrapClass: "bg-indigo-100 text-indigo-600 border-indigo-200",
    waveFill: "#E0E7FF",
    waveStroke: "#6366F1",
  },
  sanitation: {
    id: "sanitation",
    label: "Sanitation Department",
    banner: sanitationBanner,
    bannerAlt: "Clean landscaped municipal park boulevard",
    icon: Trash2,
    iconWrapClass: "bg-emerald-100 text-emerald-600 border-emerald-200",
    waveFill: "#D1FAE5",
    waveStroke: "#10B981",
  },
  electricity: {
    id: "electricity",
    label: "Electricity Department",
    banner: electricityBanner,
    bannerAlt: "Solar street lighting and smart power grid",
    icon: Zap,
    iconWrapClass: "bg-amber-100 text-amber-600 border-amber-200",
    waveFill: "#FEF3C7",
    waveStroke: "#F59E0B",
  },
  safety: {
    id: "safety",
    label: "Public Safety Department",
    banner: safetyBanner,
    bannerAlt: "Civic safety command plaza and watchtower",
    icon: ShieldAlert,
    iconWrapClass: "bg-rose-100 text-rose-600 border-rose-200",
    waveFill: "#FFE4E6",
    waveStroke: "#F43F5E",
  },
  other: {
    id: "other",
    label: "Municipal Operations Command",
    banner: governmentBanner,
    bannerAlt: "Municipal civic operations headquarters",
    icon: Landmark,
    iconWrapClass: "bg-blue-100 text-blue-600 border-blue-200",
    waveFill: "#DBEAFE",
    waveStroke: "#3B82F6",
  },
};

export function resolveDepartmentTheme(departmentOrName) {
  const raw =
    typeof departmentOrName === "object" && departmentOrName !== null
      ? departmentOrName.departmentName || ""
      : String(departmentOrName || "");
  const lower = raw.toLowerCase();

  if (lower.includes("water") || lower.includes("pipe") || lower.includes("leak")) {
    return DEPARTMENT_THEMES.water;
  }
  if (lower.includes("road") || lower.includes("infra") || lower.includes("pothole") || lower.includes("footpath")) {
    return DEPARTMENT_THEMES.roads;
  }
  if (lower.includes("sanitation") || lower.includes("garbage") || lower.includes("waste")) {
    return DEPARTMENT_THEMES.sanitation;
  }
  if (lower.includes("electric") || lower.includes("power") || lower.includes("light") || lower.includes("wire")) {
    return DEPARTMENT_THEMES.electricity;
  }
  if (lower.includes("safety") || lower.includes("hazard") || lower.includes("danger") || lower.includes("collapse")) {
    return DEPARTMENT_THEMES.safety;
  }
  return DEPARTMENT_THEMES.other;
}
