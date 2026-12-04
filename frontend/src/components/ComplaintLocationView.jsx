import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapPin, ExternalLink } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";

const PIN_ICON = L.divIcon({
  className: "sg-readonly-pin",
  html: `
    <div style="width:28px;height:36px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 3px 6px rgba(15,23,42,0.35));">
      <svg width="26" height="34" viewBox="0 0 24 30" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M12 0C5.373 0 0 5.373 0 12C0 20.25 12 30 12 30C12 30 24 20.25 24 12C24 5.373 18.627 0 12 0Z" fill="#2563EB"/>
        <circle cx="12" cy="11.5" r="4.5" fill="white"/>
      </svg>
    </div>
  `,
  iconSize: [28, 36],
  iconAnchor: [14, 36],
});

export default function ComplaintLocationView({ coordinates, location, heightClass = "h-48" }) {
  const { t } = useLanguage();
  const containerRef = useRef(null);
  const mapRef = useRef(null);

  const hasCoords =
    coordinates &&
    Number.isFinite(Number(coordinates.lat)) &&
    Number.isFinite(Number(coordinates.lng));

  const lat = hasCoords ? Number(coordinates.lat) : null;
  const lng = hasCoords ? Number(coordinates.lng) : null;

  useEffect(() => {
    if (!hasCoords || !containerRef.current) return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: 17,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 19,
    }).addTo(map);

    L.marker([lat, lng], { icon: PIN_ICON }).addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [hasCoords, lat, lng]);

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-white border-b border-slate-100 text-xs">
        <div className="flex items-center gap-1.5 min-w-0 text-slate-700 font-semibold">
          <MapPin className="h-3.5 w-3.5 text-blue-600 shrink-0" />
          <span className="truncate">{location || t("Location recorded")}</span>
        </div>
        {hasCoords && (
          <a
            href={`https://www.google.com/maps?q=${lat},${lng}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-800 hover:underline shrink-0"
          >
            <span>{t("Open Map")}</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>

      {hasCoords ? (
        <>
          <div ref={containerRef} className={`${heightClass} w-full z-0`} />
          <div className="px-3.5 py-1.5 bg-white border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>{t("Verified citizen GPS pinpoint")}</span>
            <span className="font-mono text-[10px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded notranslate" translate="no">
              {lat.toFixed(5)}, {lng.toFixed(5)}
            </span>
          </div>
        </>
      ) : (
        <div className="px-3.5 py-2.5 text-[11px] text-slate-400">
          {t("Text address only (no GPS coordinates attached).")}
        </div>
      )}
    </div>
  );
}
