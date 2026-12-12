import { useEffect, useState } from "react";
import { apiBase, apiOrigin } from "../lib/config";
import { useAuth } from "../lib/auth";

/** Fetches private order audio with the session JWT, then plays a local object URL. */
export function VoicePlayer({ audioUrl, durationSeconds }: { audioUrl: string; durationSeconds?: number | null }) {
  const { token } = useAuth();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setUrl(null);
    setError(false);
    const absolute = audioUrl.startsWith("http")
      ? audioUrl
      : audioUrl.startsWith("/api/v1/")
        ? `${apiOrigin()}${audioUrl}`
        : `${apiBase()}${audioUrl.startsWith("/") ? "" : "/"}${audioUrl}`;
    fetch(absolute, { headers: token ? { authorization: `Bearer ${token}` } : {} })
      .then((response) => {
        if (!response.ok) throw new Error("audio_unavailable");
        return response.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => { if (!cancelled) setError(true); });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [audioUrl, token]);

  if (error) return <span className="voice-error">Voice note unavailable</span>;
  if (!url) return <span className="voice-loading"><span className="loading-spinner" /> Loading voice note…</span>;
  return (
    <div className="voice-player">
      <audio controls preload="metadata" src={url} aria-label={`Voice note${durationSeconds ? `, ${durationSeconds} seconds` : ""}`} />
      {durationSeconds ? <span>{durationSeconds}s</span> : null}
    </div>
  );
}
