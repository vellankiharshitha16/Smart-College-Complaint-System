import { createContext, useCallback, useEffect, useMemo, useState } from "react";
import { registerUnauthorizedHandler, setAuthToken } from "../services/apiClient";
import { authService } from "../services/authService";
import { APPROVAL_STATUS, USER_ROLES } from "../utils/constants";

export const AuthContext = createContext(null);

const SESSION_TOKEN_KEY = "scms_session_token";

export function getHomeRouteForRole(role) {
  if (role === USER_ROLES.ADMIN) return "/admin";
  if (role === USER_ROLES.STAFF) return "/staff";
  return "/student";
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [initializing, setInitializing] = useState(true);

  const clearSession = useCallback(() => {
    setAuthToken(null);
    setToken(null);
    setUser(null);
    try {
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const persistSession = useCallback((accessToken, userSummary) => {
    setAuthToken(accessToken);
    setToken(accessToken);
    setUser(userSummary);
    try {
      sessionStorage.setItem(SESSION_TOKEN_KEY, accessToken);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      clearSession();
    });
  }, [clearSession]);

  useEffect(() => {
    let active = true;
    async function hydrate() {
      let savedToken = null;
      try {
        savedToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
      } catch {
        savedToken = null;
      }

      if (!savedToken) {
        if (active) setInitializing(false);
        return;
      }

      setAuthToken(savedToken);
      try {
        const me = await authService.getMe();
        if (!active) return;
        if (!me?.is_active || me?.approval_status !== APPROVAL_STATUS.APPROVED) {
          clearSession();
        } else {
          setToken(savedToken);
          setUser(me);
        }
      } catch {
        if (active) clearSession();
      } finally {
        if (active) setInitializing(false);
      }
    }
    hydrate();
    return () => {
      active = false;
    };
  }, [clearSession]);

  const login = useCallback(
    async (credentials) => {
      const res = await authService.login(credentials);
      persistSession(res.access_token, res.user);
      return res.user;
    },
    [persistSession]
  );

  const registerStudent = useCallback(
    async (payload) => {
      const res = await authService.registerStudent(payload);
      persistSession(res.access_token, res.user);
      return res.user;
    },
    [persistSession]
  );

  const registerStaff = useCallback(async (payload) => {
    return authService.registerStaff(payload);
  }, []);

  const value = useMemo(
    () => ({
      user,
      token,
      initializing,
      isAuthenticated: Boolean(user && token),
      login,
      registerStudent,
      registerStaff,
      logout: clearSession,
    }),
    [user, token, initializing, login, registerStudent, registerStaff, clearSession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
