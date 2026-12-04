import axios from "axios";
import { AUTH_BLOCKED_EVENT, setBlockedCitizenContext } from "./blockedCitizen";

export const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 45000,
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  try {
    const lang =
      localStorage.getItem("app_language") ||
      localStorage.getItem("smart_grievance_portal_lang") ||
      "en";
    config.headers["x-app-language"] = lang;

    const currentUser = JSON.parse(localStorage.getItem("currentUser") || "null");
    if (currentUser?.token) {
      config.headers.Authorization = `Bearer ${currentUser.token}`;
    }
  } catch {
    localStorage.removeItem("currentUser");
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const data = error?.response?.data;
    const reqUrl = String(error?.config?.url || "");

    if (status === 403 && data?.code === "ACCOUNT_BLOCKED" && data?.appealToken && data?.blockedCitizen) {
      setBlockedCitizenContext({
        appealToken: data.appealToken,
        blockedCitizen: data.blockedCitizen,
      });

      // Only clear session & redirect if this was an active session failing mid-browse (not initial login form)
      if (!reqUrl.includes("/auth/login")) {
        try {
          localStorage.removeItem("currentUser");
          window.dispatchEvent(new CustomEvent(AUTH_BLOCKED_EVENT, { detail: data.blockedCitizen }));
          if (typeof window !== "undefined" && window.location.pathname !== "/login") {
            window.location.assign("/login?blocked=1");
          }
        } catch {
          // ignore
        }
      }
    }

    return Promise.reject(error);
  }
);

export default api;
