import { useCallback, useEffect, useId, useRef, useState } from "react";
import { PinMap } from "./PinMap";
import { Empty, Skeleton } from "./ui";
import { KycStatusBadge, TestDocumentWarning } from "./KycDocumentUpload";
import {
  documentLabel,
  getAdminAudit,
  getAdminDocumentContent,
  getAdminQueue,
  getAdminShopPhoto,
  getAdminSubject,
  reviewAdminDocument,
  reviewAdminSubject,
  type KycAuditEntry,
  type KycDocument,
  type KycReviewSubject,
  type KycSubjectKind,
} from "../lib/kyc";

const FILTERS = ["PENDING", "REJECTED", "APPROVED", "SUSPENDED", "DRAFT", "ALL"];

interface KycReviewProps {
  token: string;
}

export function KycReview({ token }: KycReviewProps) {
  const uid = useId().replace(/:/g, "");
  const [kind, setKind] = useState<KycSubjectKind>("riders");
  const [filter, setFilter] = useState("PENDING");
  const [queue, setQueue] = useState<{ token: string; kind: KycSubjectKind; filter: string; items: KycReviewSubject[] } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ token: string; kind: KycSubjectKind; id: string; subject: KycReviewSubject } | null>(null);
  const [audit, setAudit] = useState<{ token: string; kind: KycSubjectKind; id: string; entries: KycAuditEntry[] } | null>(null);
  const [queueLoading, setQueueLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailNonce, setDetailNonce] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [operation, setOperation] = useState<string | null>(null);
  const tokenRef = useRef(token);
  const selectedRef = useRef<string | null>(null);
  const queueVersion = useRef(0);
  const detailVersion = useRef(0);
  const queueAbort = useRef<AbortController | null>(null);
  const detailAbort = useRef<AbortController | null>(null);
  tokenRef.current = token;
  selectedRef.current = selectedId;
  const items = queue?.token === token && queue.kind === kind && queue.filter === filter ? queue.items : null;
  const subject = detail?.token === token && detail.kind === kind && detail.id === selectedId ? detail.subject : null;
  const auditEntries = audit?.token === token && audit.kind === kind && audit.id === selectedId ? audit.entries : null;

  const loadQueue = useCallback(async (preferredId?: string) => {
    queueAbort.current?.abort();
    const controller = new AbortController();
    queueAbort.current = controller;
    const requestToken = token;
    const requestKind = kind;
    const requestFilter = filter;
    const version = ++queueVersion.current;
    const current = () => version === queueVersion.current && tokenRef.current === requestToken;
    setQueueLoading(true);
    setError(null);
    try {
      const response = await getAdminQueue(requestToken, requestKind, requestFilter, controller.signal);
      if (!current()) return;
      setQueue({ token: requestToken, kind: requestKind, filter: requestFilter, items: response });
      const wanted = preferredId ?? selectedRef.current;
      const next = response.find((entry) => entry.id === wanted)?.id ?? response[0]?.id ?? null;
      selectedRef.current = next;
      setSelectedId(next);
      if (!next) {
        setDetail(null);
        setAudit(null);
      }
    } catch (cause) {
      if (current() && !controller.signal.aborted) setError((cause as Error).message);
    } finally {
      if (current()) setQueueLoading(false);
    }
  }, [token, kind, filter]);

  useEffect(() => {
    queueVersion.current += 1;
    detailVersion.current += 1;
    setQueue(null);
    setDetail(null);
    setAudit(null);
    setSelectedId(null);
    selectedRef.current = null;
    setNote("");
    setMessage(null);
    setOperation(null);
    void loadQueue();
    return () => {
      queueVersion.current += 1;
      detailVersion.current += 1;
      queueAbort.current?.abort();
      detailAbort.current?.abort();
    };
  }, [token, kind, filter, loadQueue]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setAudit(null);
      return;
    }
    detailAbort.current?.abort();
    const controller = new AbortController();
    detailAbort.current = controller;
    const requestToken = token;
    const requestKind = kind;
    const requestId = selectedId;
    const version = ++detailVersion.current;
    const current = () => version === detailVersion.current && tokenRef.current === requestToken && selectedRef.current === requestId;
    setDetailLoading(true);
    setError(null);
    setAuditError(null);
    void Promise.allSettled([
      getAdminSubject(requestToken, requestKind, requestId, controller.signal),
      getAdminAudit(requestToken, requestKind, requestId, controller.signal),
    ]).then(([subjectResult, auditResult]) => {
      if (!current()) return;
      if (subjectResult.status === "fulfilled") {
        setDetail({ token: requestToken, kind: requestKind, id: requestId, subject: subjectResult.value });
      } else if (!controller.signal.aborted) {
        setDetail(null);
        setError((subjectResult.reason as Error).message);
      }
      if (auditResult.status === "fulfilled") {
        setAudit({ token: requestToken, kind: requestKind, id: requestId, entries: auditResult.value });
      } else if (!controller.signal.aborted) {
        setAudit(null);
        setAuditError((auditResult.reason as Error).message);
      }
      setDetailLoading(false);
    });
    return () => {
      detailVersion.current += 1;
      detailAbort.current?.abort();
    };
  }, [token, kind, selectedId, detailNonce]);

  function changeKind(next: KycSubjectKind) {
    if (next === kind) return;
    setKind(next);
  }

  function select(id: string) {
    selectedRef.current = id;
    setSelectedId(id);
    setNote("");
    setMessage(null);
    setError(null);
  }

  async function decideDocument(document: KycDocument, status: "APPROVED" | "REJECTED") {
    if (!document.id || !subject) return;
    if (status === "REJECTED" && !note.trim()) {
      setError("Add a review note explaining what the applicant must replace.");
      return;
    }
    const requestToken = token;
    setOperation(`document:${document.id}:${status}`);
    setError(null);
    setMessage(null);
    try {
      await reviewAdminDocument(requestToken, document.id, status, note);
      if (tokenRef.current !== requestToken) return;
      setMessage(`${documentLabel(document.type)} marked ${status.toLowerCase()}.`);
      setNote("");
      setDetailNonce((value) => value + 1);
      await loadQueue(subject.id);
    } catch (cause) {
      if (tokenRef.current === requestToken) setError((cause as Error).message);
    } finally {
      if (tokenRef.current === requestToken) setOperation(null);
    }
  }

  async function decideSubject(status: "APPROVED" | "REJECTED" | "SUSPENDED") {
    if (!subject) return;
    if (["REJECTED", "SUSPENDED"].includes(status) && !note.trim()) {
      setError(`Add a note before marking this application ${status.toLowerCase()}.`);
      return;
    }
    const requestToken = token;
    const subjectId = subject.id;
    setOperation(`subject:${status}`);
    setError(null);
    setMessage(null);
    try {
      await reviewAdminSubject(requestToken, kind, subjectId, status, note);
      if (tokenRef.current !== requestToken) return;
      setMessage(`${subject.name} marked ${status.toLowerCase()}. The queue and audit have been refreshed.`);
      setNote("");
      setDetailNonce((value) => value + 1);
      await loadQueue(subjectId);
    } catch (cause) {
      if (tokenRef.current === requestToken) setError((cause as Error).message);
    } finally {
      if (tokenRef.current === requestToken) setOperation(null);
    }
  }

  return (
    <section className="panel stack kyc-review" aria-labelledby={`${uid}-title`}>
      <div className="kyc-onboarding-heading">
        <div>
          <span className="section-eyebrow">MANUAL VERIFICATION</span>
          <h2 id={`${uid}-title`}>KYC review</h2>
          <p>Inspect private test documents, record a decision and verify the append-only audit trail.</p>
        </div>
        <button type="button" className="btn secondary sm" disabled={queueLoading} onClick={() => void loadQueue()}>{queueLoading ? "Refreshing…" : "Refresh queue"}</button>
      </div>

      <TestDocumentWarning />

      <div className="tabs kyc-review-tabs" role="tablist" aria-label="KYC subject type">
        <button type="button" role="tab" aria-selected={kind === "riders"} className={kind === "riders" ? "active" : ""} onClick={() => changeKind("riders")}>Rider applications</button>
        <button type="button" role="tab" aria-selected={kind === "shops"} className={kind === "shops" ? "active" : ""} onClick={() => changeKind("shops")}>Shop applications</button>
      </div>

      <div className="chips kyc-filter-chips" aria-label="Filter applications by status">
        {FILTERS.map((status) => <button type="button" key={status} className={`chip ${filter === status ? "active" : ""}`} aria-pressed={filter === status} onClick={() => setFilter(status)}>{status === "ALL" ? "All statuses" : status === "PENDING" ? "Pending" : status === "REJECTED" ? "Needs changes" : status.charAt(0) + status.slice(1).toLowerCase()}</button>)}
      </div>

      {error ? <p className="small error-text" role="alert">{error}</p> : null}
      {message ? <p className="small success-text" role="status">{message}</p> : null}

      <div className="kyc-review-layout">
        <aside className="kyc-queue" aria-label={`${kind === "riders" ? "Rider" : "Shop"} review queue`}>
          <div className="kyc-queue-heading"><strong>Review queue</strong><span>{items?.length ?? 0} application{items?.length === 1 ? "" : "s"}</span></div>
          {queueLoading && !items ? <Skeleton height={180} /> : null}
          {!queueLoading && items?.length === 0 ? <Empty glyph="check" title="Queue clear" hint="No applications match this filter." /> : null}
          <div className="kyc-queue-list">
            {items?.map((entry) => (
              <button type="button" key={entry.id} className={selectedId === entry.id ? "active" : ""} aria-pressed={selectedId === entry.id} onClick={() => select(entry.id)}>
                <span><strong>{entry.name}</strong><small>{entrySummary(entry)}</small></span>
                <KycStatusBadge status={entry.status} />
              </button>
            ))}
          </div>
        </aside>

        <div className="kyc-detail">
          {detailLoading && !subject ? <Skeleton height={320} /> : null}
          {!detailLoading && !subject && selectedId ? <Empty glyph="alert" title="Application unavailable" hint={error ?? "Choose another queue item or refresh."} /> : null}
          {!selectedId && !queueLoading ? <Empty glyph="idCard" title="Nothing to review" hint="Applications matching this filter will appear here." /> : null}
          {subject ? (
            <div className="stack">
              <div className="kyc-detail-heading">
                <div><span className="section-eyebrow">{subject.kind === "riders" ? "RIDER APPLICATION" : "SHOP APPLICATION"}</span><h3>{subject.name}</h3><p>ID {subject.id}</p></div>
                <KycStatusBadge status={subject.status} />
              </div>

              {subject.reviewNote ? <p className="kyc-review-note"><strong>Latest review note:</strong> {subject.reviewNote}</p> : null}

              <div className="kyc-review-summary">
                {subject.ownerName ? <div><span>Owner</span><strong>{subject.ownerName}</strong></div> : null}
                {subject.phone ? <div><span>Phone</span><strong>{subject.phone}</strong></div> : null}
                {subject.vehicleType ? <div><span>Vehicle</span><strong>{subject.vehicleType}</strong></div> : null}
                {subject.vehicleRegistration ? <div><span>Registration</span><strong>{subject.vehicleRegistration}</strong></div> : null}
                <div><span>Submitted</span><strong>{formatDateTime(subject.submittedAt)}</strong></div>
                {subject.localAddress ? <div className="kyc-form-wide"><span>Local address</span><strong>{subject.localAddress}</strong></div> : null}
                {subject.address ? <div className="kyc-form-wide"><span>Shop address</span><strong>{[subject.address.line, subject.address.area, subject.address.city, subject.address.pincode].filter(Boolean).join(", ")}</strong></div> : null}
              </div>

              {subject.address?.lat !== null && subject.address?.lng !== null && subject.address ? (
                <div className="kyc-location-review">
                  <div className="row wrap"><strong>Shop location</strong><span className="hint">{subject.address.lat}, {subject.address.lng}</span><div className="spacer" /><a className="link-quiet" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${subject.address.lat}&mlon=${subject.address.lng}#map=17/${subject.address.lat}/${subject.address.lng}`}>Open map ↗</a></div>
                  <PinMap key={subject.id} lat={subject.address.lat} lng={subject.address.lng} onChange={() => undefined} interactive={false} />
                </div>
              ) : null}

              <section className="kyc-admin-documents" aria-labelledby={`${uid}-documents`}>
                <div className="kyc-section-intro"><h3 id={`${uid}-documents`}>Private documents</h3><p>Content is fetched as an authenticated, no-store blob and revoked on close, selection change or account switch.</p></div>
                {subject.documents.length === 0 ? <Empty glyph="doc" title="No document metadata" hint="The applicant may not have completed uploads yet." /> : null}
                {subject.documents.map((document) => (
                  <article className={`kyc-admin-document ${document.status === "REJECTED" ? "needs-attention" : ""}`} key={document.id || document.type}>
                    <div className="kyc-document-heading">
                      <div><h4>{documentLabel(document.type)}</h4><p>{document.isTestDocument ? "Declared fake test document" : "Test declaration not present in metadata"} · {document.mimeType ?? "unknown type"}{document.sizeBytes !== null ? ` · ${formatBytes(document.sizeBytes)}` : ""}</p></div>
                      <KycStatusBadge status={document.status} />
                    </div>
                    {document.rejectionNote ? <p className="kyc-rejection-note"><strong>Document note:</strong> {document.rejectionNote}</p> : null}
                    <AdminDocumentViewer token={token} subjectId={subject.id} document={document} />
                    <div className="kyc-document-actions">
                      <button type="button" className="btn sm secondary" disabled={!document.id || operation !== null || document.status === "APPROVED"} onClick={() => void decideDocument(document, "APPROVED")}>{operation === `document:${document.id}:APPROVED` ? "Approving…" : "Approve document"}</button>
                      <button type="button" className="btn sm danger" disabled={!document.id || operation !== null || !note.trim() || document.status === "REJECTED"} title={!note.trim() ? "Add a decision note first" : undefined} onClick={() => void decideDocument(document, "REJECTED")}>{operation === `document:${document.id}:REJECTED` ? "Rejecting…" : "Reject document"}</button>
                    </div>
                  </article>
                ))}
              </section>

              <div className="field kyc-decision-note">
                <label htmlFor={`${uid}-note`}>Decision note</label>
                <textarea id={`${uid}-note`} rows={3} maxLength={500} value={note} disabled={operation !== null} onChange={(event) => setNote(event.target.value)} placeholder="Required for rejection or suspension; also used for a per-document decision" />
                <span className="hint">Keep notes specific and free of document numbers or other sensitive payloads. This note applies to the next decision.</span>
              </div>

              <div className="kyc-overall-actions">
                <button type="button" className="btn" disabled={operation !== null || subject.status === "APPROVED"} onClick={() => void decideSubject("APPROVED")}>{operation === "subject:APPROVED" ? "Validating & approving…" : "Approve application"}</button>
                <button type="button" className="btn secondary" disabled={operation !== null || !note.trim() || subject.status === "REJECTED"} title={!note.trim() ? "Add a decision note first" : undefined} onClick={() => void decideSubject("REJECTED")}>{operation === "subject:REJECTED" ? "Rejecting…" : "Reject application"}</button>
                <button type="button" className="btn danger" disabled={operation !== null || !note.trim() || subject.status === "SUSPENDED"} title={!note.trim() ? "Add a decision note first" : undefined} onClick={() => void decideSubject("SUSPENDED")}>{operation === "subject:SUSPENDED" ? "Suspending…" : "Suspend"}</button>
              </div>

              <section className="kyc-audit" aria-labelledby={`${uid}-audit`}>
                <div className="kyc-section-intro"><h3 id={`${uid}-audit`}>Audit history</h3><p>Only decisions, IDs, bounded notes and timestamps are shown.</p></div>
                {auditError ? <p className="small error-text" role="alert">{auditError}</p> : null}
                {!auditEntries && !auditError ? <Skeleton height={70} /> : null}
                {auditEntries?.length === 0 ? <p className="small muted">No review audit entries yet.</p> : null}
                <ol>
                  {auditEntries?.map((entry) => (
                    <li key={entry.id}>
                      <span className="kyc-audit-dot" aria-hidden />
                      <div><strong>{entry.action.replace(/_/g, " ")}</strong><p>{formatDateTime(entry.createdAt)} · {entry.actor}</p>{entry.note ? <blockquote>{entry.note}</blockquote> : null}</div>
                    </li>
                  ))}
                </ol>
              </section>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function AdminDocumentViewer({ token, subjectId, document }: { token: string; subjectId: string; document: KycDocument }) {
  const [preview, setPreview] = useState<{ token: string; subjectId: string; documentId: string; url: string; mime: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const versionRef = useRef(0);
  const urlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const currentPreview = preview?.token === token && preview.subjectId === subjectId && preview.documentId === document.id ? preview : null;

  useEffect(() => {
    versionRef.current += 1;
    abortRef.current?.abort();
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setPreview(null);
    setError(null);
    setLoading(false);
    return () => {
      versionRef.current += 1;
      abortRef.current?.abort();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    };
  }, [token, subjectId, document.id]);

  async function open() {
    if (!document.id && document.type !== "SHOP_PHOTO") return;
    const requestToken = token;
    const version = ++versionRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const blob = document.type === "SHOP_PHOTO"
        ? await getAdminShopPhoto(requestToken, subjectId, controller.signal)
        : await getAdminDocumentContent(requestToken, document.id, controller.signal);
      if (version !== versionRef.current) return;
      const url = URL.createObjectURL(blob);
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = url;
      setPreview({ token: requestToken, subjectId, documentId: document.id, url, mime: blob.type || document.mimeType || "application/octet-stream" });
    } catch (cause) {
      if (version === versionRef.current && !controller.signal.aborted) setError((cause as Error).message);
    } finally {
      if (version === versionRef.current) setLoading(false);
    }
  }

  function close() {
    versionRef.current += 1;
    abortRef.current?.abort();
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setPreview(null);
    setLoading(false);
  }

  const isImage = currentPreview?.mime.startsWith("image/");
  const isPdf = currentPreview?.mime === "application/pdf";
  return (
    <div className="kyc-private-viewer">
      <div className="row wrap">
        <button type="button" className="btn ghost sm" disabled={!document.id && document.type !== "SHOP_PHOTO" || loading} onClick={() => void open()}>{loading ? "Decrypting…" : currentPreview ? "Reload private document" : "View private document"}</button>
        {currentPreview ? <button type="button" className="btn ghost sm" onClick={close}>Close & revoke</button> : null}
      </div>
      {error ? <p className="small error-text" role="alert">{error}</p> : null}
      {currentPreview && isImage ? <img src={currentPreview.url} alt={`Private ${documentLabel(document.type)} test document`} /> : null}
      {currentPreview && isPdf ? <iframe src={currentPreview.url} title={`Private ${documentLabel(document.type)} test document`} /> : null}
      {currentPreview && !isImage && !isPdf ? <a className="btn secondary sm" href={currentPreview.url} download={`kyc-${document.type.toLowerCase().replace(/_/g, "-")}`}>Download private file</a> : null}
    </div>
  );
}

function entrySummary(entry: KycReviewSubject): string {
  if (entry.kind === "riders") return [entry.vehicleType, entry.vehicleRegistration].filter(Boolean).join(" · ") || entry.localAddress || "Rider application";
  return [entry.ownerName, entry.address?.area].filter(Boolean).join(" · ") || "Shop application";
}

function formatDateTime(value: string | null): string {
  if (!value) return "Not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}
