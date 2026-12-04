import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair, Loader2 } from "lucide-react";
import { distanceMeters } from "../../utils/location";
import { useLanguage } from "../../context/LanguageContext";

const MAX_RADIUS_METERS = 100;

const PIN_ICON = L.divIcon({
  className: "sg-pin-marker",
  html: `
    <div style="width:32px;height:40px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 3px 6px rgba(15,23,42,0.35));">
      <svg width="30" height="38" viewBox="0 0 24 30" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M12 0C5.373 0 0 5.373 0 12C0 20.25 12 30 12 30C12 30 24 20.25 24 12C24 5.373 18.627 0 12 0Z" fill="#2563EB"/>
        <circle cx="12" cy="11.5" r="4.5" fill="white"/>
      </svg>
    </div>
  `,
  iconSize: [32, 40],
  iconAnchor: [16, 40],
});

const INDIA_CENTER = [22.9734, 78.6569];

export default function LocationPinMap({
  anchorCoordinates,
  coordinates,
  onPinChange,
  onOutOfRange,
  resolving = false,
  heightClassName = "h-80 sm:h-96",
}) {
  const { t, formatNumber } = useLanguage();
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const circleRef = useRef(null);
  const anchorRef = useRef(anchorCoordinates);
  const coordsRef = useRef(coordinates);
  const onPinChangeRef = useRef(onPinChange);
  const onOutOfRangeRef = useRef(onOutOfRange);

  useEffect(() => {
    anchorRef.current = anchorCoordinates;
  }, [anchorCoordinates]);

  useEffect(() => {
    coordsRef.current = coordinates;
  }, [coordinates]);

  useEffect(() => {
    onPinChangeRef.current = onPinChange;
  }, [onPinChange]);

  useEffect(() => {
    onOutOfRangeRef.current = onOutOfRange;
  }, [onOutOfRange]);

  const validateAndEmit = (lat, lng, popupLatLng) => {
    const map = mapRef.current;
    const anchor = anchorRef.current;
    if (!anchor || !Number.isFinite(anchor.lat) || !Number.isFinite(anchor.lng)) {
      onOutOfRangeRef.current?.("missing-anchor", null);
      return;
    }

    const dist = distanceMeters(anchor.lat, anchor.lng, lat, lng);
    if (dist > MAX_RADIUS_METERS) {
      if (markerRef.current && coordsRef.current) {
        markerRef.current.setLatLng([coordsRef.current.lat, coordsRef.current.lng]);
      }
      if (map && popupLatLng) {
        const popupMsg = t(
          "err_pin_too_far_popup",
          { distance: formatNumber(Math.round(dist)) },
          "Your chosen location is far from your current location ({{distance}}m away). Pick within 100m."
        );
        L.popup({ closeButton: true, autoClose: true, className: "text-xs" })
          .setLatLng(popupLatLng)
          .setContent(`<div style="font-size:12px;font-weight:600;color:#b91c1c;">${popupMsg}</div>`)
          .openOn(map);
      }
      onOutOfRangeRef.current?.("too-far", Math.round(dist));
      return;
    }

    map?.closePopup();
    onPinChangeRef.current?.(lat, lng);
  };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter =
      coordinates?.lat && coordinates?.lng ? [coordinates.lat, coordinates.lng] : INDIA_CENTER;
    const initialZoom = coordinates?.lat && coordinates?.lng ? 18 : 4;

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    map.on("click", (e) => {
      const { lat, lng } = e.latlng;
      validateAndEmit(lat, lng, e.latlng);
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!anchorCoordinates || !Number.isFinite(anchorCoordinates.lat) || !Number.isFinite(anchorCoordinates.lng)) {
      if (circleRef.current) {
        circleRef.current.remove();
        circleRef.current = null;
      }
      return;
    }

    const anchorPos = [anchorCoordinates.lat, anchorCoordinates.lng];
    if (!circleRef.current) {
      circleRef.current = L.circle(anchorPos, {
        radius: MAX_RADIUS_METERS,
        color: "#3b82f6",
        weight: 1.5,
        opacity: 0.75,
        fillColor: "#60a5fa",
        fillOpacity: 0.18,
        interactive: false,
      }).addTo(map);
    } else {
      circleRef.current.setLatLng(anchorPos);
    }
  }, [anchorCoordinates?.lat, anchorCoordinates?.lng]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!coordinates || !Number.isFinite(coordinates.lat) || !Number.isFinite(coordinates.lng)) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      return;
    }

    const pos = [coordinates.lat, coordinates.lng];
    if (!markerRef.current) {
      const marker = L.marker(pos, { icon: PIN_ICON, draggable: true }).addTo(map);
      marker.on("dragend", () => {
        const next = marker.getLatLng();
        validateAndEmit(next.lat, next.lng, next);
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng(pos);
    }

    const targetZoom = Math.max(map.getZoom(), 18);
    map.setView(pos, targetZoom, { animate: true });
  }, [coordinates?.lat, coordinates?.lng]);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
      <div ref={containerRef} className={`${heightClassName} w-full z-0`} />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-3.5 py-2 text-[11px] text-slate-600">
        <span className="flex items-center gap-1.5">
          {resolving ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
              <span>{t("Resolving exact street address…")}</span>
            </>
          ) : (
            <>
              <Crosshair className="h-3.5 w-3.5 text-blue-600" />
              <span>{t("Click or drag the pin within the 100m blue circle to adjust your exact spot.")}</span>
            </>
          )}
        </span>
        {coordinates?.lat != null && coordinates?.lng != null && (
          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
            {coordinates.lat.toFixed(5)}, {coordinates.lng.toFixed(5)}
          </span>
        )}
      </div>
    </div>
  );
}
