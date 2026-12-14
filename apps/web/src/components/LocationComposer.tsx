import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { idempotencyKey } from "../lib/api";
import {
  currentLocationDraft,
  locationSourceLabel,
  resolveMapLink,
  sendLocationMessage,
  type LocationDraft,
} from "../lib/locations";
import { nativeSharingAvailable } from "../lib/share-target";
import { PinMap } from "./PinMap";
import type { OrderMessage } from "./OrderChat";

interface LocationComposerProps {
  orderId: string;
  token: string;
  actorId: string;
  sessionGeneration: string;
  sharedText: { id: number; text: string } | null;
  onSharedTextHandled: (id: number) => void;
  onClose: () => void;
  onSent: (message: OrderMessage) => void;
}

export function LocationComposer({
  orderId,
  token,
  actorId,
  sessionGeneration,
  sharedText,
  onSharedTextHandled,
  onClose,
  onSent,
}: LocationComposerProps) {
  const [mode, setMode] = useState<"gps" | "link" | "native" | null>(null);
  const [link, setLink] = useState("");
  const [draft, setDraft] = useState<LocationDraft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const version = useRef(0);
  const mounted = useRef(true);
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const identity = `${sessionGeneration}:${actorId}:${orderId}`;
  const tokenRef = useRef(token);
  const identityRef = useRef(identity);
  tokenRef.current = token;
  identityRef.current = identity;

  function isCurrent(requestVersion: number, requestIdentity: string): boolean {
    return mounted.current && version.current === requestVersion && identityRef.current === requestIdentity;
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      version.current += 1;
    };
  }, []);

  useEffect(() => {
    version.current += 1;
    setMode(null);
    setLink("");
    setDraft(null);
    setBusy(null);
    setError(null);
    setNotice(null);
    attempt.current = null;
  }, [orderId, actorId, sessionGeneration]);

  useEffect(() => {
    if (!sharedText) return;
    const sharedId = sharedText.id;
    void importLink(sharedText.text, "native").finally(() => onSharedTextHandled(sharedId));
  }, [sharedText, onSharedTextHandled]);

  async function getGps() {
    const currentVersion = ++version.current;
    const requestIdentity = identityRef.current;
    setMode("gps");
    setBusy("gps");
    setError(null);
    setNotice(null);
    try {
      const next = await currentLocationDraft();
      if (!isCurrent(currentVersion, requestIdentity)) return;
      setDraft(next);
      setNotice(next.accuracyM !== undefined ? `GPS accuracy is about ${Math.round(next.accuracyM)} metres. Adjust the entrance if needed.` : "GPS location acquired. Adjust the entrance if needed.");
    } catch (cause) {
      if (isCurrent(currentVersion, requestIdentity)) setError((cause as Error).message);
    } finally {
      if (isCurrent(currentVersion, requestIdentity)) setBusy(null);
    }
  }

  async function importLink(value: string, sourceMode: "link" | "native" = "link") {
    const url = value.trim();
    if (!url) {
      setError("Paste a Google Maps link first.");
      return;
    }
    const currentVersion = ++version.current;
    const requestIdentity = identityRef.current;
    setMode(sourceMode);
    setLink(url);
    setBusy("resolve");
    setError(null);
    setNotice(null);
    try {
      // api() may rotate an expired token; actor/order/login identity, not the
      // original access-token string, decides whether this preview is current.
      const result = await resolveMapLink(tokenRef.current, url);
      if (!isCurrent(currentVersion, requestIdentity)) return;
      if (result.requiresPin || result.lat === null || result.lng === null) {
        setDraft({
          lat: 13.0418,
          lng: 80.2341,
          label: result.label ?? "Choose delivery entrance",
          source: "MANUAL",
        });
        setNotice("Google did not provide an exact pin. Drag the map or edit coordinates to mark the correct entrance before sending.");
      } else {
        setDraft({
          lat: result.lat,
          lng: result.lng,
          label: result.label ?? "Shared Google Maps location",
          source: "GOOGLE_MAPS",
        });
        setNotice("Review the imported pin and adjust the exact entrance if needed.");
      }
    } catch (cause) {
      if (isCurrent(currentVersion, requestIdentity)) setError((cause as Error).message);
    } finally {
      if (isCurrent(currentVersion, requestIdentity)) setBusy(null);
    }
  }

  function updateCoordinates(lat: number, lng: number) {
    setDraft((current) => current ? { ...current, lat, lng, source: current.source === "GPS" ? "MANUAL" : current.source } : current);
  }

  async function send() {
    if (!draft || busy) return;
    const currentVersion = version.current;
    const requestIdentity = identityRef.current;
    const requestToken = tokenRef.current;
    const requestOrder = orderId;
    setBusy("send");
    setError(null);
    try {
      const fingerprint = JSON.stringify({ identity: requestIdentity, ...draft });
      if (attempt.current?.fingerprint !== fingerprint) {
        attempt.current = { fingerprint, key: idempotencyKey("chat-location") };
      }
      const message = await sendLocationMessage(requestOrder, requestToken, draft, attempt.current.key);
      // Token refresh is expected during an expired-token send. Only a real
      // actor/order/login change invalidates the accepted response.
      if (!isCurrent(currentVersion, requestIdentity)) return;
      onSent(message as OrderMessage);
    } catch (cause) {
      if (isCurrent(currentVersion, requestIdentity)) setError((cause as Error).message);
    } finally {
      if (isCurrent(currentVersion, requestIdentity)) setBusy(null);
    }
  }

  return (
    <section className="location-composer" aria-label="Share a location">
      <div className="location-composer-heading">
        <div><strong>Share a precise location</strong><p>Nothing is sent until you review the pin.</p></div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close location composer">×</button>
      </div>

      {!draft ? (
        <>
          <div className="location-source-actions">
            <button type="button" className="btn secondary" disabled={busy !== null} onClick={() => void getGps()}>{busy === "gps" ? "Getting GPS…" : <><Icon name="pin" size={15} className="icon-inline" /> Current GPS</>}</button>
            <button type="button" className={`btn secondary ${mode === "link" ? "selected" : ""}`} disabled={busy !== null} onClick={() => setMode("link")}><Icon name="link" size={15} className="icon-inline" /> Paste map link</button>
            {nativeSharingAvailable() ? <button type="button" className="btn secondary" disabled={busy !== null} onClick={() => setMode("native")}><Icon name="map" size={15} className="icon-inline" /> Import from Google Maps</button> : null}
          </div>
          {mode === "link" ? (
            <form className="location-link-form" onSubmit={(event) => { event.preventDefault(); void importLink(link); }}>
              <label htmlFor={`map-link-${orderId}`}>Google Maps link</label>
              <div className="row">
                <input id={`map-link-${orderId}`} type="url" inputMode="url" value={link} disabled={busy !== null} onChange={(event) => setLink(event.target.value)} placeholder="https://maps.app.goo.gl/… or google.com/maps/…" />
                <button className="btn" disabled={busy !== null || !link.trim()}>{busy === "resolve" ? "Resolving…" : "Preview"}</button>
              </div>
            </form>
          ) : null}
          {mode === "native" ? <p className="hint">In Google Maps choose a place or dropped pin, then tap <strong>Share → nego</strong>. The link will open here for confirmation.</p> : null}
        </>
      ) : (
        <div className="location-preview">
          <div className="field">
            <label htmlFor={`location-label-${orderId}`}>Landmark or label</label>
            <input id={`location-label-${orderId}`} maxLength={200} value={draft.label} disabled={busy === "send"} onChange={(event) => setDraft((current) => current ? { ...current, label: event.target.value } : current)} />
          </div>
          <PinMap lat={draft.lat} lng={draft.lng} onChange={updateCoordinates} />
          <div className="location-coordinate-grid">
            <div className="field"><label htmlFor={`location-lat-${orderId}`}>Latitude</label><input id={`location-lat-${orderId}`} type="number" step="any" value={draft.lat} disabled={busy === "send"} onChange={(event) => updateCoordinates(event.target.valueAsNumber, draft.lng)} /></div>
            <div className="field"><label htmlFor={`location-lng-${orderId}`}>Longitude</label><input id={`location-lng-${orderId}`} type="number" step="any" value={draft.lng} disabled={busy === "send"} onChange={(event) => updateCoordinates(draft.lat, event.target.valueAsNumber)} /></div>
          </div>
          <div className="location-preview-meta">
            <span>{locationSourceLabel(draft.source)}</span>
            {draft.accuracyM !== undefined ? <span>±{Math.round(draft.accuracyM)} m accuracy</span> : null}
          </div>
          {notice ? <p className="hint">{notice}</p> : null}
          <div className="row wrap location-preview-actions">
            <button type="button" className="btn ghost" disabled={busy === "send"} onClick={() => { setDraft(null); setNotice(null); setError(null); }}>Change location</button>
            <button type="button" className="btn" disabled={busy !== null || !Number.isFinite(draft.lat) || !Number.isFinite(draft.lng)} onClick={() => void send()}>{busy === "send" ? "Sending location…" : "Send location"}</button>
          </div>
        </div>
      )}
      {error ? <p className="small error-text" role="alert">{error}</p> : null}
    </section>
  );
}
