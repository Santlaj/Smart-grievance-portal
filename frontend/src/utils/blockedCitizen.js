export const BLOCKED_CITIZEN_STORAGE_KEY = "blockedCitizenContext";
export const BLOCKED_CITIZEN_EVENT = "blocked_citizen_updated";
export const AUTH_BLOCKED_EVENT = "auth_session_blocked";

export function getBlockedCitizenContext() {
  try {
    const raw = localStorage.getItem(BLOCKED_CITIZEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.appealToken || !parsed.blockedCitizen) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setBlockedCitizenContext(payload) {
  if (!payload || !payload.appealToken || !payload.blockedCitizen) return;
  const value = {
    appealToken: payload.appealToken,
    blockedCitizen: payload.blockedCitizen,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(BLOCKED_CITIZEN_STORAGE_KEY, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent(BLOCKED_CITIZEN_EVENT, { detail: value }));
  } catch {
    // ignore storage errors
  }
}

export function clearBlockedCitizenContext() {
  try {
    localStorage.removeItem(BLOCKED_CITIZEN_STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(BLOCKED_CITIZEN_EVENT, { detail: null }));
  } catch {
    // ignore storage errors
  }
}
