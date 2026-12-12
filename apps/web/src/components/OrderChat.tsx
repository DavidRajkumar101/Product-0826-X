import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api, idempotencyKey } from "../lib/api";
import { apiBase } from "../lib/config";
import { useAuth } from "../lib/auth";
import { clockTime } from "../lib/format";
import { useSocketEvent } from "../lib/socket";
import { useVoiceRecorder } from "../lib/useVoiceRecorder";
import { Skeleton } from "./ui";
import { VoicePlayer } from "./VoicePlayer";
import "./chat.css";

interface OrderMessage {
  id: string;
  orderId: string;
  senderId: string;
  senderRole: "CUSTOMER" | "RIDER";
  kind: "TEXT" | "VOICE";
  body: string | null;
  audioUrl: string | null;
  audioDurationMs: number | null;
  createdAt: string;
}

export function OrderChat({ orderId, peerName = "your rider" }: { orderId: string; peerName?: string }) {
  const { token, user } = useAuth();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<OrderMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recorder = useVoiceRecorder();
  const scrollRef = useRef<HTMLDivElement>(null);
  const canWrite = user?.role === "CUSTOMER" || user?.role === "RIDER";

  const appendMessage = useCallback((message: OrderMessage) => {
    setMessages((current) => current.some((entry) => entry.id === message.id)
      ? current
      : [...current, message].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  }, []);

  const load = useCallback(() => {
    if (!token) return;
    setLoading(true);
    api<{ messages: OrderMessage[] }>(`/orders/${orderId}/messages?limit=50`, { token })
      .then((response) => {
        setMessages(response.messages);
        setLoaded(true);
        setError(null);
      })
      .catch((cause: Error) => setError(cause.message))
      .finally(() => setLoading(false));
  }, [orderId, token]);

  useEffect(() => {
    if (open && !loaded && !loading) load();
  }, [open, loaded, loading, load]);

  useSocketEvent(token, "order.message.created", (payload: { orderId: string; message: OrderMessage }) => {
    if (payload.orderId === orderId) {
      appendMessage(payload.message);
      setLoaded(true);
    }
  });

  useEffect(() => {
    if (open) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, open, recorder.status]);

  const previewUrl = useMemo(() => recorder.blob ? URL.createObjectURL(recorder.blob) : null, [recorder.blob]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  async function sendText() {
    const body = text.trim();
    if (!token || !body || sending) return;
    setSending(true);
    setError(null);
    try {
      const message = await api<OrderMessage>(`/orders/${orderId}/messages`, {
        method: "POST",
        token,
        idempotencyKey: idempotencyKey("chat-text"),
        body: { body },
      });
      appendMessage(message);
      setText("");
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function sendVoice() {
    if (!token || !recorder.blob || sending) return;
    setSending(true);
    setError(null);
    try {
      const form = new FormData();
      const extension = recorder.blob.type.includes("ogg") ? "ogg" : recorder.blob.type.includes("mp4") ? "m4a" : recorder.blob.type.includes("mpeg") ? "mp3" : "webm";
      form.append("audio", recorder.blob, `voice-note.${extension}`);
      form.append("durationMs", String(Math.max(1, recorder.seconds * 1000)));
      const response = await fetch(`${apiBase()}/orders/${orderId}/messages/voice`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "idempotency-key": idempotencyKey("chat-voice") },
        body: form,
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error?.message ?? `Voice upload failed (${response.status})`);
      appendMessage(payload as OrderMessage);
      recorder.discard();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className={`order-chat ${open ? "open" : ""}`}>
      <button className="chat-toggle" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        <span className="chat-toggle-icon">💬<i /></span>
        <span className="chat-toggle-copy"><strong>Chat with {peerName}</strong><small>Text & voice notes · private to this order</small></span>
        {messages.length > 0 ? <span className="chat-count">{messages.length}</span> : null}
        <motion.span className="chat-chevron" animate={{ rotate: open ? 180 : 0 }}>⌄</motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open ? (
          <motion.div className="chat-body" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }}>
            <div className="chat-privacy">🔒 Only you and {peerName} can read these messages.</div>
            <div className="message-list" ref={scrollRef} aria-live="polite">
              {loading && !loaded ? <div className="stack"><Skeleton height={48} /><Skeleton height={48} /></div> : null}
              {loaded && messages.length === 0 ? (
                <div className="chat-empty"><span>👋</span><strong>Start the conversation</strong><p>Share a landmark, delivery instruction or quick voice note.</p></div>
              ) : null}
              {messages.map((message) => {
                const own = message.senderId === user?.id;
                return (
                  <motion.div className={`message-row ${own ? "own" : "peer"}`} key={message.id} initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}>
                    <div className="message-bubble">
                      <span className="message-sender">{own ? "You" : message.senderRole === "RIDER" ? "Rider" : "Customer"}</span>
                      {message.kind === "TEXT" ? <p>{message.body}</p> : message.audioUrl ? <VoicePlayer audioUrl={message.audioUrl} durationSeconds={Math.round((message.audioDurationMs ?? 0) / 1000)} /> : null}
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
                <span className="voice-preview-icon">🎙️</span>
                <div><strong>Your voice note · {recorder.seconds}s</strong><audio controls src={previewUrl}>Voice preview</audio></div>
                <button className="icon-btn" onClick={recorder.discard} aria-label="Discard voice note">×</button>
                <button className="btn sm" disabled={sending} onClick={sendVoice}>{sending ? "Sending…" : "Send voice"}</button>
              </div>
            ) : null}

            {canWrite && recorder.status !== "recording" && recorder.status !== "requesting" && recorder.status !== "preview" ? (
              <form className="chat-composer" onSubmit={(event) => { event.preventDefault(); void sendText(); }}>
                <button type="button" className="voice-record-button" onClick={() => void recorder.start()} aria-label="Record a voice note" title="Record a voice note">🎙️</button>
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
