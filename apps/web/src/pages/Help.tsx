import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useSocketEvent } from "../lib/socket";
import { Empty, Skeleton, Toast } from "../components/ui";
import { TicketReference } from "../components/TicketReference";
import { useI18n } from "../lib/i18n";

interface Ticket {
  id: string;
  subject: string;
  status: string;
  lastMessageAt: string;
  createdAt: string;
  unread?: number;
}
interface Message {
  id: string;
  senderRole: string;
  body: string;
  createdAt: string;
}

export default function Help() {
  const { token } = useAuth();
  const { t, formatRelativeTime } = useI18n();
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [reply, setReply] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const loadTickets = useCallback(() => {
    if (!token) return;
    api<Ticket[]>("/support/tickets", { token }).then(setTickets).catch(() => setTickets([]));
  }, [token]);

  const loadThread = useCallback(
    (id: string) => {
      if (!token) return;
      api<{ messages: Message[] }>(`/support/tickets/${id}`, { token })
        .then((response) => setMessages(response.messages))
        .catch(() => setMessages([]));
    },
    [token],
  );

  useEffect(loadTickets, [loadTickets]);
  useEffect(() => {
    if (selected) loadThread(selected);
  }, [selected, loadThread]);
  useSocketEvent(token, "support.message.created", () => {
    loadTickets();
    if (selected) loadThread(selected);
  });
  useSocketEvent(token, "support.ticket.updated", loadTickets);

  const create = async () => {
    if (!token || !subject.trim() || !body.trim()) return;
    try {
      const response = await api<{ ticket: Ticket }>("/support/tickets", {
        token,
        method: "POST",
        body: { subject: subject.trim(), message: body.trim() },
      });
      setSubject("");
      setBody("");
      setSelected(response.ticket.id);
      loadTickets();
      setToast(t("help.ticketSent"));
    } catch (cause) {
      setToast((cause as Error).message);
    }
  };

  const sendReply = async () => {
    if (!token || !selected || !reply.trim()) return;
    try {
      await api(`/support/tickets/${selected}/messages`, { token, method: "POST", body: { body: reply.trim() } });
      setReply("");
      loadThread(selected);
      loadTickets();
    } catch (cause) {
      setToast((cause as Error).message);
    }
  };

  if (!token) return <div className="page"><Empty glyph="lock" title={t("help.signInTitle")} hint={t("help.signInHint")} /></div>;

  return (
    <div className="page">
      <div className="section-head">
        <div>
          <span className="section-eyebrow">{t("help.eyebrow")}</span>
          <h1>{t("help.title")}</h1>
        </div>
      </div>

      <section className="panel stack">
        <h2>{t("help.newTicket")}</h2>
        <input className="input" placeholder={t("help.subject")} value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={200} aria-label={t("help.subject")} />
        <textarea className="input" rows={3} placeholder={t("help.message")} value={body} onChange={(event) => setBody(event.target.value)} maxLength={4000} aria-label={t("help.message")} />
        <div><button className="btn" onClick={create} disabled={!subject.trim() || !body.trim()}>{t("help.sendTicket")}</button></div>
      </section>

      <section className="panel stack">
        <h2>{t("help.yourTickets")}</h2>
        {tickets === null ? <Skeleton height={80} /> : null}
        {tickets && tickets.length === 0 ? <Empty glyph="ticket" title={t("help.noTicketsTitle")} hint={t("help.noTicketsHint")} /> : null}
        {tickets?.map((ticket) => (
          <button key={ticket.id} className={`list-card ticket-row ${selected === ticket.id ? "active" : ""}`} onClick={() => setSelected(ticket.id)}>
            <div className="list-head">
              <div>
                <h4>{ticket.subject}</h4>
                <TicketReference id={ticket.id} showCopy={false} />
                <p className="small muted">{formatRelativeTime(ticket.lastMessageAt)}</p>
              </div>
              <span className={`badge ${ticket.status === "OPEN" ? "accent" : "neutral"}`}>{t(`help.status.${ticket.status}`)}{ticket.unread ? ` · ${t("help.unread", { count: ticket.unread })}` : ""}</span>
            </div>
          </button>
        ))}
      </section>

      {selected ? (
        <section className="panel stack">
          <div className="ticket-conversation-heading">
            <h2>{t("help.conversation")}</h2>
            <TicketReference id={selected} />
          </div>
          {messages === null ? <Skeleton height={120} /> : null}
          {messages?.map((message) => (
            <div key={message.id} className={`chat-bubble ${message.senderRole === "ADMIN" ? "admin" : "me"}`}>
              <p>{message.body}</p>
              <small>{message.senderRole === "ADMIN" ? t("help.support") : t("help.you")} · {formatRelativeTime(message.createdAt)}</small>
            </div>
          ))}
          <div className="row">
            <input className="input" style={{ flex: 1 }} placeholder={t("help.reply")} value={reply} onChange={(event) => setReply(event.target.value)} aria-label={t("help.reply")} />
            <button className="btn sm" onClick={sendReply} disabled={!reply.trim()}>{t("help.send")}</button>
          </div>
        </section>
      ) : null}

      <Toast message={toast} />
    </div>
  );
}
