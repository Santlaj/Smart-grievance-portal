import React, { createContext, useContext, useState, useEffect } from "react";
import authService from "../services/authService";
import { AUTH_BLOCKED_EVENT, clearBlockedCitizenContext } from "../utils/blockedCitizen";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem("currentUser");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [loading, setLoading] = useState(false);

  // Dynamic citizen location: initialized from local storage or profile address
  const [selectedLocation, setSelectedLocationState] = useState(() => {
    try {
      const savedLoc = localStorage.getItem("citizenSelectedLocation");
      if (savedLoc && savedLoc.trim()) return savedLoc.trim();
      const savedUser = localStorage.getItem("currentUser");
      if (savedUser) {
        const parsed = JSON.parse(savedUser);
        if (parsed?.address && parsed.address.trim()) return parsed.address.trim();
      }
    } catch {
      // ignore
    }
    return "";
  });

  const setSelectedLocation = (newLoc) => {
    const loc = (newLoc || "").trim();
    setSelectedLocationState(loc);
    try {
      if (loc) {
        localStorage.setItem("citizenSelectedLocation", loc);
      } else {
        localStorage.removeItem("citizenSelectedLocation");
      }
    } catch {
      // ignore
    }
  };

  // Keep location synchronized if user updates their profile address
  useEffect(() => {
    if (user?.address && user.address.trim()) {
      const savedLoc = localStorage.getItem("citizenSelectedLocation");
      if (!savedLoc) {
        setSelectedLocationState(user.address.trim());
      }
    }
  }, [user?.address]);

  useEffect(() => {
    if (user) {
      localStorage.setItem("currentUser", JSON.stringify(user));
    } else {
      localStorage.removeItem("currentUser");
    }
  }, [user]);

  useEffect(() => {
    const handleBlockedSession = () => {
      setUser(null);
      setSelectedLocationState("");
    };
    window.addEventListener(AUTH_BLOCKED_EVENT, handleBlockedSession);
    return () => window.removeEventListener(AUTH_BLOCKED_EVENT, handleBlockedSession);
  }, []);

  const login = async (credentials) => {
    setLoading(true);
    try {
      const data = await authService.login(credentials);
      clearBlockedCitizenContext();
      setUser(data);
      if (data?.address && data.address.trim()) {
        setSelectedLocation(data.address.trim());
      } else {
        setSelectedLocationState("");
        try {
          localStorage.removeItem("citizenSelectedLocation");
        } catch {}
      }
      return data;
    } finally {
      setLoading(false);
    }
  };

  const register = async (payload) => {
    setLoading(true);
    try {
      const data = await authService.register(payload);
      clearBlockedCitizenContext();
      setUser(data);
      if (data?.address && data.address.trim()) {
        setSelectedLocation(data.address.trim());
      }
      return data;
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    authService.logout();
    setUser(null);
    setSelectedLocationState("");
    try {
      localStorage.removeItem("citizenSelectedLocation");
    } catch {}
  };

  const updateUser = (userData) => {
    setUser((prev) => {
      const updated = { ...prev, ...userData };
      localStorage.setItem("currentUser", JSON.stringify(updated));
      return updated;
    });
  };

  const normalizedRole = user?.role === "client" ? "citizen" : user?.role || "";
  const isCitizen = normalizedRole === "citizen";
  const isGovernment = normalizedRole === "officer" || normalizedRole === "admin";

  return (
    <AuthContext.Provider
      value={{
        user,
        role: normalizedRole,
        isCitizen,
        isGovernment,
        loading,
        selectedLocation,
        setSelectedLocation,
        login,
        register,
        updateUser,
        logout,
        isAuthenticated: Boolean(user?.token),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
};

export default AuthContext;
