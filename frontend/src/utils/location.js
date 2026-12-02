function pushUnique(parts, value) {
  const clean = typeof value === "string" ? value.trim() : "";
  if (!clean) return;
  if (!parts.some((existing) => existing.toLowerCase() === clean.toLowerCase())) {
    parts.push(clean);
  }
}

export function formatNominatimAddress(item, detailed = false) {
  if (!item) return "";
  const addr = item.address || {};

  if (detailed) {
    const parts = [];
    const premise = [addr.house_number, addr.building || addr.amenity || addr.shop || addr.office]
      .filter(Boolean)
      .join(" ")
      .trim();
    pushUnique(parts, premise);
    pushUnique(parts, addr.road || addr.pedestrian || addr.footway || addr.street);
    pushUnique(parts, addr.neighbourhood || addr.suburb || addr.residential || addr.quarter || addr.hamlet);
    pushUnique(parts, addr.village || addr.town || addr.city);
    pushUnique(parts, addr.district || addr.state_district || addr.county);
    pushUnique(parts, addr.state);
    pushUnique(parts, addr.postcode);
    if (parts.length > 0) {
      return parts.join(", ");
    }
  }

  const villageOrLocality =
    addr.village ||
    addr.hamlet ||
    addr.suburb ||
    addr.neighbourhood ||
    addr.residential ||
    addr.town ||
    addr.city;

  const district =
    addr.district ||
    addr.state_district ||
    addr.subdistrict ||
    addr.county ||
    addr.city;

  const state = addr.state;

  if (villageOrLocality && state) {
    if (district && district !== villageOrLocality) {
      return `${villageOrLocality}, ${district}, ${state}`;
    }
    return `${villageOrLocality}, ${state}`;
  }

  if (item.display_name) {
    const parts = item.display_name.split(",").map((p) => p.trim());
    return parts.slice(0, detailed ? 5 : 3).join(", ");
  }

  return "";
}

export async function reverseGeocodeCoords(latitude, longitude, detailed = false, timeoutMs = 6000) {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&zoom=18&addressdetails=1&lat=${latitude}&lon=${longitude}`,
      { signal: controller.signal }
    );
    clearTimeout(timeoutId);
    if (!res.ok) return "";
    const data = await res.json();
    return formatNominatimAddress(data, detailed);
  } catch {
    return "";
  }
}

export function distanceMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function searchPlaces(query, limit = 5, detailed = false) {
  const clean = (query || "").trim();
  if (clean.length < 2) return [];
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=in&limit=${limit}&q=${encodeURIComponent(clean)}`
    );
    if (!res.ok) return [];
    const list = await res.json();
    return (Array.isArray(list) ? list : [])
      .map((item) => {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        const label = formatNominatimAddress(item, detailed);
        if (!label || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        return {
          id: item.place_id,
          label,
          lat,
          lng,
        };
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}
