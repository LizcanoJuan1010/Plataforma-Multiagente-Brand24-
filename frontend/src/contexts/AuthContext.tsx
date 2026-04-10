"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { getApiBase } from "@/lib/apiBase";

// ---------------------------------------------------------------------------
// Types — compatible with the old NextAuth session shape so existing
// components that read session.user.role / session.user.email keep working.
// ---------------------------------------------------------------------------

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  /** Replaces next-auth signIn("credentials", …) */
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  /** Replaces next-auth signOut() */
  signOut: () => void;
  /** Raw access token (for SSE / manual fetch) */
  accessToken: string | null;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  status: "loading",
  signIn: async () => ({ ok: false }),
  signOut: () => {},
  accessToken: null,
});

// ---------------------------------------------------------------------------
// Local-storage helpers
// ---------------------------------------------------------------------------

const LS_ACCESS = "paloma_access_token";
const LS_REFRESH = "paloma_refresh_token";
const LS_USER = "paloma_user";

function lsGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function lsSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* SSR or quota */
  }
}
function lsRemove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* SSR */
  }
}

// Also keep a cookie so server-components / actions.ts can read the session
function setCookie(name: string, value: string, days: number) {
  if (typeof document === "undefined") return;
  const d = new Date();
  d.setTime(d.getTime() + days * 86_400_000);
  document.cookie = `${name}=${encodeURIComponent(value)};path=/;expires=${d.toUTCString()};SameSite=Lax`;
}
function deleteCookie(name: string) {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=;path=/;expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

// ---------------------------------------------------------------------------
// JWT helpers (client-side decode — no verification, just reads payload)
// ---------------------------------------------------------------------------

function decodePayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload;
  } catch {
    return null;
  }
}

function isTokenExpired(token: string): boolean {
  const p = decodePayload(token);
  if (!p || typeof p.exp !== "number") return true;
  return p.exp * 1000 < Date.now();
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [accessToken, setAccessToken] = useState<string | null>(null);

  const apiBase = useMemo(() => getApiBase(), []);

  // ---- Clear all state ----
  const clearAuth = useCallback(() => {
    setUser(null);
    setAccessToken(null);
    setStatus("unauthenticated");
    lsRemove(LS_ACCESS);
    lsRemove(LS_REFRESH);
    lsRemove(LS_USER);
    lsRemove("paloma_user_id"); // legacy key used by apiBase.ts
    deleteCookie("paloma_access_token");
    deleteCookie("paloma_user");
  }, []);

  // ---- Persist auth state ----
  const persistAuth = useCallback(
    (u: AuthUser, at: string, rt: string) => {
      setUser(u);
      setAccessToken(at);
      setStatus("authenticated");
      lsSet(LS_ACCESS, at);
      lsSet(LS_REFRESH, rt);
      lsSet(LS_USER, JSON.stringify(u));
      lsSet("paloma_user_id", u.id); // keep legacy key for apiBase.ts
      setCookie("paloma_access_token", at, 1);
      setCookie("paloma_user", JSON.stringify(u), 1);
    },
    [],
  );

  // ---- Refresh access token ----
  const refresh = useCallback(async (): Promise<boolean> => {
    const rt = lsGet(LS_REFRESH);
    if (!rt || isTokenExpired(rt)) return false;
    try {
      const res = await fetch(`${apiBase}/api/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: rt }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      persistAuth(data.user, data.access_token, rt);
      return true;
    } catch {
      return false;
    }
  }, [apiBase, persistAuth]);

  // ---- Boot: restore session from localStorage ----
  useEffect(() => {
    (async () => {
      const at = lsGet(LS_ACCESS);
      const rt = lsGet(LS_REFRESH);
      const storedUser = lsGet(LS_USER);

      if (!at || !rt) {
        clearAuth();
        return;
      }

      // If access token is still valid, use it
      if (!isTokenExpired(at) && storedUser) {
        try {
          const u = JSON.parse(storedUser) as AuthUser;
          setUser(u);
          setAccessToken(at);
          setStatus("authenticated");
          setCookie("paloma_access_token", at, 1);
          setCookie("paloma_user", storedUser, 1);
          return;
        } catch {
          /* fall through to refresh */
        }
      }

      // Try refreshing
      const ok = await refresh();
      if (!ok) clearAuth();
    })();
  }, [clearAuth, refresh]);

  // ---- Auto-refresh before expiry ----
  useEffect(() => {
    if (!accessToken) return;
    const payload = decodePayload(accessToken);
    if (!payload || typeof payload.exp !== "number") return;

    const msUntilExpiry = payload.exp * 1000 - Date.now();
    // Refresh 2 minutes before expiry
    const msUntilRefresh = Math.max(msUntilExpiry - 120_000, 10_000);

    const timer = setTimeout(() => {
      refresh();
    }, msUntilRefresh);

    return () => clearTimeout(timer);
  }, [accessToken, refresh]);

  // ---- signIn ----
  const signInFn = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch(`${apiBase}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          return { ok: false, error: body.detail || "Credenciales invalidas" };
        }
        const data = await res.json();
        persistAuth(data.user, data.access_token, data.refresh_token);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: "Error de conexion con el servidor" };
      }
    },
    [apiBase, persistAuth],
  );

  // ---- signOut ----
  const signOutFn = useCallback(() => {
    clearAuth();
    window.location.href = "/login";
  }, [clearAuth]);

  const value = useMemo<AuthContextValue>(
    () => ({ user, status, signIn: signInFn, signOut: signOutFn, accessToken }),
    [user, status, signInFn, signOutFn, accessToken],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// ---------------------------------------------------------------------------
// Hook — drop-in replacement for useSession()
//
// Migration cheat-sheet:
//   BEFORE:  const { data: session } = useSession();
//            session?.user?.role
//
//   AFTER:   const { user } = useAuth();
//            user?.role
// ---------------------------------------------------------------------------

export function useAuth() {
  return useContext(AuthContext);
}
