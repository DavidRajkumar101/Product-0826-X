import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { Icon } from "../Icon";
import { timeAgo } from "../../lib/format";
import { haptic, StaggeredStack } from "../motion";
import { useNotifications } from "./useNotifications";
import type { Notification } from "./types";

function groupLabel(createdAt: string): string {
  const date = new Date(createdAt);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function NotificationBell() {
  const { unreadCount, notifications, markRead, markAllRead, clearAll } = useNotifications();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const grouped = notifications.reduce<Array<{ label: string; items: Notification[] }>>((acc, item) => {
    const label = groupLabel(item.createdAt);
    const last = acc[acc.length - 1];
    if (last && last.label === label) last.items.push(item);
    else acc.push({ label, items: [item] });
    return acc;
  }, []);

  return (
    <div className="notification-bell" ref={rootRef}>
      <button
        className="icon-btn"
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        aria-expanded={open}
        onClick={() => {
          void haptic("selection");
          setOpen((value) => !value);
        }}
      >
        <Icon name="bell" size={20} />
        {unreadCount > 0 ? <span className="nav-badge notification-badge">{unreadCount > 9 ? "9+" : unreadCount}</span> : null}
      </button>

      <AnimatePresence>
        {open ? (
          <motion.div
            className="notification-panel"
            role="dialog"
            aria-label="Notifications"
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
          >
            <div className="notification-panel-head">
              <strong>Notifications</strong>
              <div>
                <button className="btn sm secondary" onClick={markAllRead} disabled={unreadCount === 0}>
                  Mark all read
                </button>
                <button className="btn sm secondary" onClick={clearAll} disabled={notifications.length === 0}>
                  Clear
                </button>
              </div>
            </div>

            {notifications.length === 0 ? (
              <div className="empty notification-empty">
                <div className="glyph"><Icon name="bell" size={26} /></div>
                <p className="small">You are all caught up.</p>
              </div>
            ) : (
              <div className="notification-list">
                {grouped.map((group) => (
                  <div key={group.label}>
                    <p className="notification-group-label">{group.label}</p>
                    <StaggeredStack staggerMs={30} gap={8}>
                      {group.items.map((item) => (
                        <button
                          key={item.id}
                          className={`notification-item${item.read ? "" : " unread"}`}
                          onClick={() => {
                            markRead(item.id);
                            setOpen(false);
                            if (item.deepLink) navigate(item.deepLink);
                          }}
                        >
                          <span className="notification-icon" aria-hidden>
                            <Icon name={item.icon} size={18} />
                          </span>
                          <span className="notification-copy">
                            <strong>{item.title}</strong>
                            <span>{item.body}</span>
                            <small className="muted">{timeAgo(item.createdAt)}</small>
                          </span>
                          {!item.read ? <span className="unread-dot" aria-label="unread" /> : null}
                        </button>
                      ))}
                    </StaggeredStack>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
