export const MAX_VOICE_BYTES = 2 * 1024 * 1024;
export const MAX_VOICE_DURATION_MS = 60_000;

export const VOICE_MIME_TYPES = ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg"] as const;
export type VoiceMime = (typeof VOICE_MIME_TYPES)[number];

const MIME_ALIASES: Record<string, VoiceMime> = {
  "audio/webm": "audio/webm",
  "audio/x-webm": "audio/webm",
  "audio/ogg": "audio/ogg",
  "audio/x-ogg": "audio/ogg",
  "audio/oga": "audio/ogg",
  "audio/mp4": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "audio/x-m4a": "audio/mp4",
  "audio/mpeg": "audio/mpeg",
  "audio/mp3": "audio/mpeg",
  "audio/x-mpeg": "audio/mpeg",
};

/** Strip codec parameters and canonicalize common audio-only aliases. */
export function normalizeVoiceMime(value: unknown): VoiceMime | null {
  if (typeof value !== "string") return null;
  const base = value.split(";", 1)[0]?.trim().toLowerCase();
  return base ? (MIME_ALIASES[base] ?? null) : null;
}

export interface UploadedVoiceFile {
  buffer: Buffer;
  mimetype: string;
  size?: number;
}
