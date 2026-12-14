import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./Icon";
import { kycStatusLabel, type KycDocument } from "../lib/kyc";

const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const IDENTITY_TYPES = ["image/jpeg", "image/png", "application/pdf"];
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

interface KycDocumentUploadProps {
  token: string;
  type: string;
  label: string;
  hint: string;
  document?: KycDocument | null;
  photo?: boolean;
  disabled?: boolean;
  onUpload: (file: File) => Promise<void>;
}

export function TestDocumentWarning() {
  return (
    <div className="kyc-test-warning" role="note">
      <span aria-hidden className="icon-inline"><Icon name="alert" size={14} /></span>
      <div>
        <strong>Test documents only</strong>
        <p>Upload clearly marked fake samples. Do not upload real Aadhaar, identity, address or vehicle documents. No Aadhaar number is collected.</p>
      </div>
    </div>
  );
}

export function KycStatusBadge({ status }: { status: string }) {
  const normalized = status.toUpperCase();
  const tone = ["APPROVED", "CURRENT"].includes(normalized)
    ? "approved"
    : ["REJECTED", "SUSPENDED"].includes(normalized)
      ? "rejected"
      : ["PENDING", "PENDING_REVIEW"].includes(normalized)
        ? "pending"
        : "neutral";
  return <span className={`kyc-status ${tone}`}>{kycStatusLabel(normalized)}</span>;
}

export function KycDocumentUpload({
  token,
  type,
  label,
  hint,
  document,
  photo = false,
  disabled = false,
  onUpload,
}: KycDocumentUploadProps) {
  const uid = useId().replace(/:/g, "");
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [declaredFake, setDeclaredFake] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const accepted = photo ? PHOTO_TYPES : IDENTITY_TYPES;
  const accept = accepted.join(",");
  const rejected = document?.status.toUpperCase() === "REJECTED";

  useEffect(() => {
    setFile(null);
    setDeclaredFake(false);
    setBusy(false);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  }, [token, document?.id, document?.uploadedAt]);

  function choose(selected: File | null) {
    setError(null);
    setDeclaredFake(false);
    if (!selected) {
      setFile(null);
      return;
    }
    const extension = selected.name.split(".").pop()?.toLowerCase() ?? "";
    const extensionMime: Record<string, string> = {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      webp: "image/webp",
      pdf: "application/pdf",
    };
    const mime = selected.type || extensionMime[extension] || "application/octet-stream";
    if (!accepted.includes(mime)) {
      setFile(null);
      setError(photo ? "Choose a JPG, PNG or WebP image." : "Choose a JPG, PNG or PDF test document.");
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    if (selected.size === 0 || selected.size > MAX_DOCUMENT_BYTES) {
      setFile(null);
      setError("Choose a non-empty file no larger than 5 MiB.");
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    setFile(selected);
  }

  async function upload() {
    if (!file || !declaredFake || disabled || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onUpload(file);
      setFile(null);
      setDeclaredFake(false);
      if (inputRef.current) inputRef.current.value = "";
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className={`kyc-document-card ${rejected ? "needs-attention" : ""}`}>
      <div className="kyc-document-heading">
        <div>
          <h3>{label}</h3>
          <p>{hint}</p>
        </div>
        <KycStatusBadge status={document?.status ?? "MISSING"} />
      </div>

      {document ? (
        <div className="kyc-document-meta">
          <span>{document.isTestDocument ? "Declared test document" : "Document metadata"}</span>
          {document.sizeBytes !== null ? <span>{formatBytes(document.sizeBytes)}</span> : null}
          {document.uploadedAt ? <span>Uploaded {formatDate(document.uploadedAt)}</span> : null}
        </div>
      ) : null}

      {document?.rejectionNote ? (
        <p className="kyc-rejection-note" role="alert"><strong>Reviewer note:</strong> {document.rejectionNote}</p>
      ) : null}

      {!disabled ? (
        <div className="kyc-upload-controls">
          <div className="field">
            <label htmlFor={`${uid}-${type}-file`}>{rejected ? "Choose a replacement" : document ? "Choose a new version" : "Choose a test file"}</label>
            <input
              ref={inputRef}
              id={`${uid}-${type}-file`}
              type="file"
              accept={accept}
              disabled={busy}
              onChange={(event) => choose(event.target.files?.[0] ?? null)}
            />
            <span className="hint">{photo ? "JPG, PNG or WebP" : "JPG, PNG or PDF"} · maximum 5 MiB</span>
          </div>

          {file ? <p className="kyc-selected-file">Selected: {file.name}</p> : null}

          <label className="kyc-test-declaration" htmlFor={`${uid}-${type}-declaration`}>
            <input
              id={`${uid}-${type}-declaration`}
              type="checkbox"
              checked={declaredFake}
              disabled={busy || !file}
              onChange={(event) => setDeclaredFake(event.target.checked)}
            />
            <span>I confirm this file is a fake test sample and contains no real personal information.</span>
          </label>

          {error ? <p className="small error-text" role="alert">{error}</p> : null}
          <button
            type="button"
            className="btn secondary sm"
            disabled={!file || !declaredFake || busy}
            onClick={() => void upload()}
          >
            {busy ? "Uploading securely…" : rejected ? "Resubmit this document" : document ? "Replace this document" : "Upload test document"}
          </button>
        </div>
      ) : null}
    </article>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
