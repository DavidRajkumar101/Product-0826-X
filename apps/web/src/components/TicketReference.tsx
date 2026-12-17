import { useEffect, useRef, useState } from "react";
import { ticketReference } from "../lib/ticket";
import { useI18n } from "../lib/i18n";
import { Icon } from "./Icon";

const ENGLISH = {
  copy: "Copy ticket ID",
  copied: "Copied",
  failed: "Could not copy ticket ID",
};

export function TicketReference({ id, showCopy = true, localized = true }: { id: string; showCopy?: boolean; localized?: boolean }) {
  const { t } = useI18n();
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");
  const timer = useRef<number | null>(null);
  const reference = ticketReference(id);
  const label = (key: keyof typeof ENGLISH) => localized ? t(`support.${key}`) : ENGLISH[key];

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  async function copy() {
    try {
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(reference);
      setState("copied");
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setState("idle"), 2000);
    } catch {
      setState("error");
    }
  }

  return (
    <span className="ticket-reference">
      <code>{reference}</code>
      {showCopy ? (
        <button type="button" className="ticket-reference-copy" onClick={copy} aria-label={label("copy")}>
          <Icon name={state === "copied" ? "check" : "link"} size={13} />
          <span>{state === "copied" ? label("copied") : state === "error" ? label("failed") : label("copy")}</span>
        </button>
      ) : null}
    </span>
  );
}
