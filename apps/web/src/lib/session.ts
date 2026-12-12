export interface SessionUser {
  id: string;
  phone: string;
  role: "CUSTOMER" | "MERCHANT" | "RIDER" | "ADMIN";
  status?: string;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  /** Stable across refresh rotation, unique for each explicit login. */
  generation: string;
  user: SessionUser;
}

export interface SessionIdentity {
  generation: string;
  userId: string;
}

const STORAGE_KEY = "nego.session";
const SESSION_EVENT = "nego:session-changed";
const tokenIdentities = new Map<string, SessionIdentity>();

export function createSessionGeneration(): string {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function remember(session: Session): void {
  tokenIdentities.set(session.accessToken, { generation: session.generation, userId: session.user.id });
  // Bound memory while retaining recent rotated tokens used by mounted pages.
  if (tokenIdentities.size > 40) {
    const oldest = tokenIdentities.keys().next().value;
    if (oldest) tokenIdentities.delete(oldest);
  }
}

export function identityForToken(token: string): SessionIdentity | null {
  return tokenIdentities.get(token) ?? null;
}

export function sameSession(a: SessionIdentity, b: SessionIdentity): boolean {
  return a.generation === b.generation && a.userId === b.userId;
}

export function readSession(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (!parsed.accessToken || !parsed.refreshToken || !parsed.user) return null;
    const session: Session = {
      ...parsed,
      // Sessions saved before this field existed share one legacy login until
      // their next explicit sign-in, which receives a fresh generation.
      generation: parsed.generation || "legacy",
    };
    remember(session);
    return session;
  } catch {
    return null;
  }
}

/** Persists a session and notifies this tab; storage events cover other tabs. */
export function writeSession(session: Session | null): void {
  if (session) remember(session);
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // The in-memory session still works when storage is unavailable.
  }
  window.dispatchEvent(new CustomEvent<Session | null>(SESSION_EVENT, { detail: session }));
}

export function subscribeToSession(listener: (session: Session | null) => void): () => void {
  const onSession = (event: Event) => listener((event as CustomEvent<Session | null>).detail);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) listener(readSession());
  };
  window.addEventListener(SESSION_EVENT, onSession);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(SESSION_EVENT, onSession);
    window.removeEventListener("storage", onStorage);
  };
}
