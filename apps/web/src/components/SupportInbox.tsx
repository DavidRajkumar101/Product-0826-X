import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useSocketEvent } from "../lib/socket";
import { Empty, Skeleton } from "./ui";
import { TicketReference } from "./TicketReference";
import { timeAgo } from "../lib/format";

interface InboxTicket {
  id: string;
  subject: string;
  status: string;
  role: string;
  displayName: string;
  unread: number;
  lastMessage: string | null;
  lastMessageAt: string;
}
interface ThreadMessage {
  id: string;
  senderRole: string;
  body: string;
  createdAt: string;
}

const STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const;

export function SupportInbox() {
  const { token } = useAuth();
  const [tickets, setTickets] = useState<InboxTicket[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<ThreadMessage[] | null>(null);
  const [reply, setReply] = useState("");
  const [error, setError] = useState<string | null>(null);

  const loadInbox = useCallback(() => {
    if (!token) return;
    api<InboxTicket[]>("/support/inbox", { token }).then(setTickets).catch(() => setTickets([]));
  }, [token]);

  const loadThread = useCallback(
    (id: string) => {
      if (!token) return;
      api<{ messages: ThreadMessage[] }>(`/support/tickets/${id}`, { token })
        .then((response) => setMessages(response.messages))
        .catch(() => setMessages([]));
    },
    [token],
  );

  useEffect(loadInbox, [loadInbox]);
  useEffect(() => {
    if (selected) loadThread(selected);
  }, [selected, loadThread]);
  useSocketEvent(token, "support.ticket.created", loadInbox);
  useSocketEvent(token, "support.message.created", () => {
    loadInbox();
    if (selected) loadThread(selected);
  });

  const send = async () => {
    if (!token || !selected || !reply.trim()) return;
    try {
      await api(`/support/tickets/${selected}/messages`, { token, method: "POST", body: { body: reply.trim() } });
      setReply("");
      loadThread(selected);
      loadInbox();
    } catch (cause) {
      setError((cause as Error).message);
    }
  };

  const setStatus = async (status: string) => {
    if (!token || !selected) return;
    try {
      await api(`/support/tickets/${selected}/status`, { token, method: "PATCH", body: { status } });
      loadThread(selected);
      loadInbox();
    } catch (cause) {
      setError((cause as Error).message);
    }
  };

  const openCount = tickets?.filter((ticket) => ticket.status === "OPEN").length ?? 0;

  return (
    <section className="panel stack" aria-label="Support inbox">
      <div className="row wrap">
        <div>
          <h2 style={{ fontSize: 17 }}>Support inbox</h2>
          <p className="small muted">Every customer, merchant and rider ticket lands here.</p>
        </div>
        <div className="spacer" />
        {openCount > 0 ? <span className="badge accent">{openCount} open</span> : null}
      </div>

      {tickets === null ? <Skeleton height={120} /> : null}
      {tickets && tickets.length === 0 ? <Empty glyph="inbox" title="Inbox zero" hint="No support tickets yet." /> : null}

      <div className="two-col" style={{ alignItems: "start" }}>
        <div className="stack">
          {tickets?.map((ticket) => (
            <button
              key={ticket.id}
              className={`list-card ticket-row ${selected === ticket.id ? "active" : ""}`}
              onClick={() => setSelected(ticket.id)}
            >
              <div className="list-head">
                <div>
                  <h4>{ticket.subject}</h4>
                  <TicketReference id={ticket.id} showCopy={false} localized={false} />
                  <p className="small muted">
                    {ticket.displayName} · {ticket.role.toLowerCase()} · {timeAgo(ticket.lastMessageAt)}
                  </p>
                  {ticket.lastMessage ? <p className="small muted">{ticket.lastMessage.slice(0, 60)}</p> : null}
                </div>
                <span className={`badge ${ticket.status === "OPEN" ? "accent" : "neutral"}`}>
                  {ticket.status.toLowerCase().replace("_", " ")}{ticket.unread ? ` · ${ticket.unread}` : ""}
                </span>
              </div>
            </button>
          ))}
        </div>

        <div className="stack">
          {selected ? (
            <>
              <TicketReference id={selected} localized={false} />
              <div className="chips">
                {STATUSES.map((status) => (
                  <button key={status} className="chip" onClick={() => setStatus(status)}>{status.toLowerCase().replace("_", " ")}</button>
                ))}
              </div>
              {messages === null ? <Skeleton height={160} /> : null}
              {messages?.map((message) => (
                <div key={message.id} className={`chat-bubble ${message.senderRole === "ADMIN" ? "admin" : "me"}`}>
                  <p>{message.body}</p>
                  <small>{message.senderRole === "ADMIN" ? "You" : "User"} · {timeAgo(message.createdAt)}</small>
                </div>
              ))}
              <div className="row">
                <input className="input" style={{ flex: 1 }} placeholder="Reply to the user…" value={reply} onChange={(event) => setReply(event.target.value)} aria-label="Admin reply" />
                <button className="btn sm" onClick={send} disabled={!reply.trim()}>Send</button>
              </div>
            </>
          ) : (
            <Empty glyph="back" title="Select a ticket" hint="Replies go straight to the user's Help & Support view." />
          )}
        </div>
      </div>
      {error ? <p className="small" style={{ color: "var(--danger)" }}>{error}</p> : null}
    </section>
  );
}
