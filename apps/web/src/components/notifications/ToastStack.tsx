import { AnimatePresence, motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { Icon } from "../Icon";
import { useNotifications } from "./useNotifications";

/** Global toast stack (max 3 visible) + persistent critical banner. */
export function ToastStack() {
  const { toasts, banner, dismissToast, dismissBanner } = useNotifications();
  const navigate = useNavigate();

  return (
    <>
      <div className="toast-stack" role="region" aria-label="Live updates">
        <AnimatePresence>
          {toasts.map((toast, index) => (
            <motion.button
              key={toast.id}
              className={`toast-card${toast.priority === "critical" ? " critical" : ""}`}
              role="alert"
              initial={{ opacity: 0, y: -24, scale: 0.96 }}
              animate={{ opacity: 1, y: index * 4, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 420, damping: 30 }}
              style={{ zIndex: 200 - index }}
              onClick={() => {
                dismissToast(toast.id);
                if (toast.deepLink) navigate(toast.deepLink);
              }}
            >
              <span className="notification-icon" aria-hidden>
                <Icon name={toast.icon} size={18} />
              </span>
              <span className="notification-copy">
                <strong>{toast.title}</strong>
                <span>{toast.body}</span>
              </span>
              <span className="toast-dismiss" aria-hidden onClick={(event) => {
                event.stopPropagation();
                dismissToast(toast.id);
              }}>×</span>
            </motion.button>
          ))}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {banner ? (
          <motion.div
            className="notification-banner"
            role="alert"
            initial={{ opacity: 0, y: -48 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -48 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
          >
            <span className="notification-icon" aria-hidden>
              <Icon name={banner.icon} size={18} />
            </span>
            <span className="notification-copy">
              <strong>{banner.title}</strong>
              <span>{banner.body}</span>
            </span>
            {banner.deepLink ? (
              <button className="btn sm" onClick={() => { dismissBanner(); navigate(banner.deepLink!); }}>
                Open
              </button>
            ) : null}
            <button className="icon-btn sm" aria-label="Dismiss banner" onClick={dismissBanner}>×</button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
