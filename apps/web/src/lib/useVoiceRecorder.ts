import { useCallback, useEffect, useRef, useState } from "react";

export type RecorderStatus = "idle" | "requesting" | "recording" | "preview" | "error";

const MAX_SECONDS = 60;
const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"];

/** Small MediaRecorder state machine with stream/timer cleanup and a hard 60s cap. */
export function useVoiceRecorder() {
  const [status, setStatus] = useState<RecorderStatus>("idle");
  const [seconds, setSeconds] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const cancelledRef = useRef(false);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
  }, []);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const stop = useCallback(() => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }, []);

  const start = useCallback(async () => {
    setError(null);
    setBlob(null);
    setSeconds(0);
    cancelledRef.current = false;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setStatus("error");
      setError("Voice recording is not supported in this browser. You can still send a text message.");
      return;
    }
    setStatus("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MIME_CANDIDATES.find((candidate) => MediaRecorder.isTypeSupported(candidate)) ?? "";
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        stopTimer();
        stopStream();
        setStatus("error");
        setError("Recording failed. Check your microphone and try again.");
      };
      recorder.onstop = () => {
        stopTimer();
        stopStream();
        const elapsed = Math.min(MAX_SECONDS, Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)));
        setSeconds(elapsed);
        if (!cancelledRef.current) {
          const audio = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
          if (audio.size === 0) {
            setStatus("error");
            setError("No audio was captured. Try recording again.");
          } else {
            setBlob(audio);
            setStatus("preview");
          }
        }
        recorderRef.current = null;
        chunksRef.current = [];
      };
      startedAtRef.current = Date.now();
      recorder.start(250);
      setStatus("recording");
      timerRef.current = window.setInterval(() => {
        const elapsed = Math.min(MAX_SECONDS, Math.floor((Date.now() - startedAtRef.current) / 1000));
        setSeconds(elapsed);
        if (elapsed >= MAX_SECONDS) stop();
      }, 250);
    } catch (cause) {
      stopStream();
      const name = (cause as Error).name;
      setStatus("error");
      setError(name === "NotAllowedError" || name === "SecurityError"
        ? "Microphone permission is needed for voice notes. You can allow it in browser settings or send text instead."
        : "No microphone is available. You can still send a text message.");
    }
  }, [stop, stopStream, stopTimer]);

  const discard = useCallback(() => {
    cancelledRef.current = true;
    stopTimer();
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    stopStream();
    recorderRef.current = null;
    chunksRef.current = [];
    setBlob(null);
    setSeconds(0);
    setError(null);
    setStatus("idle");
  }, [stopStream, stopTimer]);

  useEffect(() => () => {
    cancelledRef.current = true;
    stopTimer();
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    stopStream();
  }, [stopStream, stopTimer]);

  return { status, seconds, blob, error, maxSeconds: MAX_SECONDS, start, stop, discard, clearError: () => { setError(null); setStatus("idle"); } };
}
