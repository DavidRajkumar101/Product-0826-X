import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { api, loginWithOtp } from "./api";

export interface SessionUser {
  id: string;
  phone: string;
  role: "CUSTOMER" | "MERCHANT" | "RIDER" | "ADMIN";
  status?: string;
}

interface Session {
  accessToken: string;
  refreshToken: string;
  user: SessionUser;
}

interface AuthState {
  user: SessionUser | null;
  token: string | null;
  ready: boolean;
  login: (phone: string, role: string) => Promise<SessionUser>;
  logout: () => void;
}

const STORAGE_KEY = "nego.session";
const AuthContext = createContext<AuthState | null>(null);

export const DEMO_ACCOUNTS = {
  CUSTOMER: "+919000000001",
  MERCHANT: "+919000000011",
  RIDER: "+919000000021",
  ADMIN: "+919000000000",
} as const;

function readSession(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (!parsed.accessToken || !parsed.user) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => readSession());
  const [ready, setReady] = useState(false);
  const refreshTimer = useRef<number | null>(null);

  const persist = useCallback((next: Session | null) => {
    setSession(next);
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else localStorage.removeItem(STORAGE_KEY);
  }, []);

  useEffect(() => {
    setReady(true);
  }, []);

  // Silent refresh keeps a demo session alive without a login screen loop.
  useEffect(() => {
    if (!session) return;
    const interval = window.setInterval(async () => {
      try {
        const next = await api<{ accessToken: string; refreshToken: string }>("/auth/refresh", {
          method: "POST",
          body: { refreshToken: session.refreshToken },
        });
        persist({ ...session, accessToken: next.accessToken, refreshToken: next.refreshToken });
      } catch {
        /* keep the existing token; the next request surfaces the error */
      }
    }, 12 * 60 * 1000);
    refreshTimer.current = interval;
    return () => window.clearInterval(interval);
  }, [session, persist]);

  const login = useCallback(
    async (phone: string, role: string) => {
      const result = await loginWithOtp(phone, role);
      persist({
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        user: result.user as SessionUser,
      });
      return result.user as SessionUser;
    },
    [persist],
  );

  const logout = useCallback(() => {
    if (session) {
      void api("/auth/logout", { method: "POST", body: { refreshToken: session.refreshToken } }).catch(
        () => undefined,
      );
    }
    persist(null);
  }, [session, persist]);

  const value = useMemo<AuthState>(
    () => ({
      user: session?.user ?? null,
      token: session?.accessToken ?? null,
      ready,
      login,
      logout,
    }),
    [session, ready, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
