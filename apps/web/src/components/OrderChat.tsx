import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Icon";
import { AnimatePresence, motion } from "framer-motion";
import { api, idempotencyKey } from "../lib/api";
import { apiBase } from "../lib/config";
import { useAuth } from "../lib/auth";
import { clockTime } from "../lib/format";
import { getSocket } from "../lib/socket";
import { identityForToken } from "../lib/session";
import { discardSharedText, onSharedText } from "../lib/share-target";
import { useVoiceRecorder } from "../lib/useVoiceRecorder";
import { Skeleton } from "./ui";
import { VoicePlayer } from "./VoicePlayer";
import { LocationComposer } from "./LocationComposer";
import { LocationMessage } from "./LocationMessage";
import type { LocationMessageData } from "../lib/locations";
import "./chat.css";

export interface OrderMessage {
  id: string;
  orderId: string;
  senderId: string;
  senderRole: "CUSTOMER" | "RIDER";
  kind: "TEXT" | "VOICE" | "LOCATION";
  body: string | null;
  location: LocationMessageData | null;
  audioUrl: string | null;
  audioDurationMs: number | null;
  createdAt: string;
}

function mergeMessages(...groups: OrderMessage[][]): OrderMessage[] {
  const byId = new Map<string, OrderMessage>();
  for (const group of groups) {
    for (const message of group) byId.set(message.id, message);
  }
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function OrderChat({ orderId, peerName = "your rider" }: { orderId: string; peerName?: string }) {
  const { token, user } = useAuth();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<OrderMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [sharedLocation, setSharedLocation] = useState<{ id: number; text: string; scope: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recorder = useVoiceRecorder();
  const scrollRef = useRef<HTMLDivElement>(null);
  const canWrite = user?.role === "CUSTOMER" || user?.role === "RIDER";
  const sessionGeneration = token ? identityForToken(token)?.generation ?? "legacy" : null;
  // Refresh rotation keeps this identity stable; explicit login/account/order
  // changes do not. Every async chat response is accepted against this value.
  const chatIdentity = token && user ? `${sessionGeneration}:${user.id}:${orderId}` : null;
  const shareScope = canWrite ? chatIdentity : null;
  const identityRef = useRef(chatIdentity);
  const currentOrderRef = useRef(orderId);
  const mountedRef = useRef(false);
  const loadSequence = useRef(0);
  const shareSequence = useRef(0);
  const previousToken = useRef(token);
  const previousShareScope = useRef(shareScope);
  const resetIdentity = useRef(chatIdentity);
  identityRef.current = chatIdentity;
  currentOrderRef.current = orderId;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      loadSequence.current += 1;
    };
  }, []);

  useEffect(() => {
    // Do not clear a queued share when StrictMode replays the initial effects.
    if (resetIdentity.current === chatIdentity) return;
    resetIdentity.current = chatIdentity;
    loadSequence.current += 1;
    setMessages([]);
    setLoading(false);
    setLoaded(false);
    setSending(false);
    setLocationOpen(false);
    setSharedLocation(null);
    setText("");
    setError(null);
    recorder.discard();
  }, [chatIdentity, recorder.discard]);

  useEffect(() => {
    if (previousToken.current === token) return;
    previousToken.current = token;
    // A load on the old access token must neither install data nor clear the
    // loading state of a replacement request after token rotation.
    loadSequence.current += 1;
    setLoading(false);
  }, [token]);

  const appendMessage = useCallback((message: OrderMessage) => {
    if (message.orderId !== currentOrderRef.current) return;
    setMessages((current) => mergeMessages(current, [message]));
  }, []);

  const load = useCallback(() => {
    const requestIdentity = chatIdentity;
    if (!token || !requestIdentity) return;
    const requestId = ++loadSequence.current;
    const requestToken = token;
    const isCurrent = () => mountedRef.current
      && identityRef.current === requestIdentity
      && loadSequence.current === requestId;
    setLoading(true);
    api<{ messages: OrderMessage[] }>(`/orders/${orderId}/messages?limit=50`, { token: requestToken })
      .then((response) => {
        if (!isCurrent()) return;
        // Keep realtime/send messages that arrived while this load was running.
        setMessages((current) => mergeMessages(response.messages, current));
        setLoaded(true);
        setError(null);
      })
      .catch((cause: Error) => {
        if (isCurrent()) setError(cause.message);
      })
      .finally(() => {
        if (isCurrent()) setLoading(false);
      });
  }, [orderId, token, chatIdentity]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  useEffect(() => {
    const requestIdentity = chatIdentity;
    if (!token || !requestIdentity) return;
    let cancelled = false;
    let removeListener: (() => void) | undefined;
    const listener = (payload: { orderId: string; message: OrderMessage }) => {
      if (!mountedRef.current || identityRef.current !== requestIdentity) return;
      if (payload.orderId === orderId && payload.message?.orderId === orderId) {
        appendMessage(payload.message);
        setLoaded(true);
      }
    };
    void getSocket(token).then((client) => {
      if (cancelled) return;
      client.on("order.message.created", listener);
      removeListener = () => client.off("order.message.created", listener);
    }).catch(() => undefined);
    return () => {
      cancelled = true;
      removeListener?.();
    };
  }, [token, chatIdentity, orderId, appendMessage]);

  useEffect(() => {
    if (previousShareScope.current === shareScope) return;
    previousShareScope.current = shareScope;
    // A delayed native callback from the previous order must be invalid even
    // when it arrives after this order has mounted. Auth handles login changes.
    void discardSharedText().catch(() => undefined);
  }, [shareScope]);

  useEffect(() => {
    if (!shareScope) return;
    let active = true;
    const subscription = onSharedText((sharedText) => {
      if (!active || identityRef.current !== shareScope) return;
      // Tag immediately with the receiving identity. The composer is mounted
      // by these state updates and must explicitly resolve/preview, never send.
      setSharedLocation({ id: ++shareSequence.current, text: sharedText, scope: shareScope });
      setOpen(true);
      setLocationOpen(true);
      setError(null);
    }, shareScope);
    void subscription.ready.catch((cause: Error) => {
      if (active && identityRef.current === shareScope) setError(cause.message);
    });
    return () => {
      active = false;
      void subscription.remove();
    };
  }, [shareScope]);

  const handleSharedTextHandled = useCallback((id: number) => {
    setSharedLocation((current) => current?.id === id ? null : current);
  }, []);

  useEffect(() => {
    if (open) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, open, recorder.status, locationOpen]);

  const previewUrl = useMemo(() => recorder.blob ? URL.createObjectURL(recorder.blob) : null, [recorder.blob]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  async function sendText() {
    const body = text.trim();
    const requestIdentity = chatIdentity;
    if (!token || !requestIdentity || !body || sending) return;
    const requestToken = token;
    const requestOrder = orderId;
    const isCurrent = () => mountedRef.current && identityRef.current === requestIdentity;
    setSending(true);
    setError(null);
    try {
      const message = await api<OrderMessage>(`/orders/${requestOrder}/messages`, {
        method: "POST",
        token: requestToken,
        idempotencyKey: idempotencyKey("chat-text"),
        body: { body },
      });
      if (!isCurrent()) return;
      appendMessage(message);
      setText((current) => current.trim() === body ? "" : current);
    } catch (cause) {
      if (isCurrent()) setError((cause as Error).message);
    } finally {
      if (isCurrent()) setSending(false);
    }
  }

  async function sendVoice() {
    const requestIdentity = chatIdentity;
    if (!token || !requestIdentity || !recorder.blob || sending) return;
    const requestToken = token;
    const requestOrder = orderId;
    const isCurrent = () => mountedRef.current && identityRef.current === requestIdentity;
    setSending(true);
    setError(null);
    try {
      const form = new FormData();
      const extension = recorder.blob.type.includes("ogg") ? "ogg" : recorder.blob.type.includes("mp4") ? "m4a" : recorder.blob.type.includes("mpeg") ? "mp3" : "webm";
      form.append("audio", recorder.blob, `voice-note.${extension}`);
      form.append("durationMs", String(Math.max(1, recorder.seconds * 1000)));
      const response = await fetch(`${apiBase()}/orders/${requestOrder}/messages/voice`, {
        method: "POST",
        headers: { authorization: `Bearer ${requestToken}`, "idempotency-key": idempotencyKey("chat-voice") },
        body: form,
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error?.message ?? `Voice upload failed (${response.status})`);
      if (!isCurrent()) return;
      appendMessage(payload as OrderMessage);
      recorder.discard();
    } catch (cause) {
      if (isCurrent()) setError((cause as Error).message);
    } finally {
      if (isCurrent()) setSending(false);
    }
  }

  const composerSharedText = sharedLocation?.scope === shareScope ? sharedLocation : null;

  return (
    <section className={`order-chat ${open ? "open" : ""}`}>
      <button className="chat-toggle" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        <span className="chat-toggle-icon"><Icon name="chat" size={20} /><i /></span>
        <span className="chat-toggle-copy"><strong>Chat with {peerName}</strong><small>Text & voice notes · private to this order</small></span>
        {messages.length > 0 ? <span className="chat-count">{messages.length}</span> : null}
        <motion.span className="chat-chevron" animate={{ rotate: open ? 180 : 0 }}>⌄</motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open ? (
          <motion.div className="chat-body" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }}>
            <div className="chat-privacy"><Icon name="lock" size={12} /> Only you and {peerName} can read these messages.</div>
            <div className="message-list" ref={scrollRef} aria-live="polite">
              {loading && !loaded ? <div className="stack"><Skeleton height={48} /><Skeleton height={48} /></div> : null}
              {loaded && messages.length === 0 ? (
                <div className="chat-empty"><span><Icon name="wave" size={26} /></span><strong>Start the conversation</strong><p>Share a landmark, delivery instruction or quick voice note.</p></div>
              ) : null}
              {messages.map((message) => {
                const own = message.senderId === user?.id;
                return (
                  <motion.div className={`message-row ${own ? "own" : "peer"}`} key={message.id} initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}>
                    <div className="message-bubble">
                      <span className="message-sender">{own ? "You" : message.senderRole === "RIDER" ? "Rider" : "Customer"}</span>
                      {message.kind === "TEXT" ? <p>{message.body}</p> : message.kind === "LOCATION" && message.location ? <LocationMessage location={message.location} /> : message.audioUrl ? <VoicePlayer audioUrl={message.audioUrl} durationSeconds={Math.round((message.audioDurationMs ?? 0) / 1000)} /> : null}
                      <time>{clockTime(message.createdAt)}{own ? " · sent" : ""}</time>
                    </div>
                  </motion.div>
                );
              })}
            </div>

            {error ? <div className="chat-error" role="alert">{error}<button onClick={() => setError(null)}>×</button></div> : null}
            {recorder.error ? <div className="chat-error" role="alert">{recorder.error}<button onClick={recorder.clearError}>×</button></div> : null}

            {recorder.status === "recording" || recorder.status === "requesting" ? (
              <div className="recording-bar">
                <span className="recording-pulse" />
                <strong>{recorder.status === "requesting" ? "Opening microphone…" : `Recording 0:${String(recorder.seconds).padStart(2, "0")}`}</strong>
                <span>/{recorder.maxSeconds}s</span>
                <button className="recording-cancel" onClick={recorder.discard}>Cancel</button>
                {recorder.status === "recording" ? <button className="recording-stop" onClick={recorder.stop}>■ Stop</button> : null}
              </div>
            ) : null}

            {recorder.status === "preview" && previewUrl ? (
              <div className="voice-preview">
                <span className="voice-preview-icon"><Icon name="mic" size={20} /></span>
                <div><strong>Your voice note · {recorder.seconds}s</strong><audio controls src={previewUrl}>Voice preview</audio></div>
                <button className="icon-btn" onClick={recorder.discard} aria-label="Discard voice note">×</button>
                <button className="btn sm" disabled={sending} onClick={sendVoice}>{sending ? "Sending…" : "Send voice"}</button>
              </div>
            ) : null}

            {locationOpen && token && user && canWrite && chatIdentity ? (
              <LocationComposer
                key={chatIdentity}
                orderId={orderId}
                token={token}
                actorId={user.id}
                sessionGeneration={sessionGeneration!}
                sharedText={composerSharedText}
                onSharedTextHandled={handleSharedTextHandled}
                onClose={() => { setLocationOpen(false); setSharedLocation(null); }}
                onSent={(message) => {
                  if (identityRef.current !== chatIdentity || message.orderId !== orderId) return;
                  appendMessage(message);
                  setLocationOpen(false);
                  setSharedLocation(null);
                }}
              />
            ) : null}

            {canWrite && !locationOpen && recorder.status !== "recording" && recorder.status !== "requesting" && recorder.status !== "preview" ? (
              <form className="chat-composer" onSubmit={(event) => { event.preventDefault(); void sendText(); }}>
                <button type="button" className="location-share-button" onClick={() => setLocationOpen(true)} aria-label="Share a location" title="Share a location"><Icon name="pin" size={18} /></button>
                <button type="button" className="voice-record-button" onClick={() => void recorder.start()} aria-label="Record a voice note" title="Record a voice note"><Icon name="mic" size={18} /></button>
                <input value={text} maxLength={1000} onChange={(event) => setText(event.target.value)} placeholder={`Message ${peerName}…`} aria-label={`Message ${peerName}`} />
                <button className="chat-send" disabled={!text.trim() || sending} aria-label="Send message">{sending ? <span className="loading-spinner light" /> : "↑"}</button>
              </form>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}
