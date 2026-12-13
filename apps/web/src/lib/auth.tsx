import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { api, loginWithOtp, refreshAuthSession } from "./api";
import { createSessionGeneration, readSession, subscribeToSession, writeSession, type Session, type SessionUser } from "./session";
import { registerWebPushToken } from "./push";
import { discardSharedText } from "./share-target";

export type { SessionUser } from "./session";

interface AuthState {
  user: SessionUser | null;
  token: string | null;
  ready: boolean;
  login: (phone: string, role: string) => Promise<SessionUser>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export const DEMO_ACCOUNTS = {
  CUSTOMER: "+919000000001",
  MERCHANT: "+919000000011",
  RIDER: "+919000000021",
  ADMIN: "+919000000000",
} as const;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => readSession());
  const [ready, setReady] = useState(false);
  const loginIdentity = useRef(session ? `${session.generation}:${session.user.id}` : null);

  const applySession = useCallback((next: Session | null) => {
    const identity = next ? `${next.generation}:${next.user.id}` : null;
    if (loginIdentity.current !== identity) {
      loginIdentity.current = identity;
      // Invalidate before rendering the new identity. Refresh rotation keeps
      // the same generation and therefore preserves drafts and shared text.
      void discardSharedText().catch(() => undefined);
    }
    setSession(next);
  }, []);

  const persist = useCallback((next: Session | null) => {
    writeSession(next);
    applySession(next);
  }, [applySession]);

  useEffect(() => {
    setReady(true);
    return subscribeToSession(applySession);
  }, [applySession]);

  // Proactive refresh is an optimisation; api() also refreshes after a 401.
  // This matters when Android suspends timers while the app is backgrounded.
  useEffect(() => {
    if (!session) return;
    const interval = window.setInterval(() => {
      void refreshAuthSession().catch(() => undefined);
    }, 12 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [session]);

  const login = useCallback(
    async (phone: string, role: string) => {
      const result = await loginWithOtp(phone, role);
      persist({
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        generation: createSessionGeneration(),
        user: result.user as SessionUser,
      });
      return result.user as SessionUser;
    },
    [persist],
  );

  const logout = useCallback(() => {
    // Invalidate locally first so a pending refresh can never restore the login.
    persist(null);
    if (session) {
      void api("/auth/logout", { method: "POST", body: { refreshToken: session.refreshToken } }).catch(
        () => undefined,
      );
    }
  }, [session, persist]);

  // Wave 4: register the web push token once a session exists (no-op unless a
  // VAPID key is configured at build time).
  useEffect(() => {
    if (session?.accessToken) void registerWebPushToken(session.accessToken);
  }, [session?.accessToken]);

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
