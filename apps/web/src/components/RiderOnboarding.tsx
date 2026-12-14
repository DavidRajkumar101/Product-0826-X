import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Empty, Skeleton } from "./ui";
import { KycDocumentUpload, KycStatusBadge, TestDocumentWarning } from "./KycDocumentUpload";
import {
  documentLabel,
  getRiderOnboarding,
  isCurrentDocument,
  RIDER_DOCUMENT_TYPES,
  saveRiderDetails,
  submitRiderOnboarding,
  uploadRiderDocument,
  type RiderDocumentType,
  type RiderOnboarding as RiderOnboardingData,
} from "../lib/kyc";

type Step = "details" | "documents" | "review";

interface RiderOnboardingProps {
  token: string;
  onStatusChange: (status: string | null) => void;
}

const EMPTY_DRAFT = { name: "", vehicleType: "", vehicleRegistration: "", localAddress: "" };

export function RiderOnboarding({ token, onStatusChange }: RiderOnboardingProps) {
  const uid = useId().replace(/:/g, "");
  const [result, setResult] = useState<{ token: string; data: RiderOnboardingData } | null>(null);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [step, setStep] = useState<Step>("details");
  const [loading, setLoading] = useState(true);
  const [operation, setOperation] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const tokenRef = useRef(token);
  const versionRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  tokenRef.current = token;
  const data = result?.token === token ? result.data : null;

  const load = useCallback(async (): Promise<boolean> => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const requestToken = token;
    const version = ++versionRef.current;
    const current = () => version === versionRef.current && tokenRef.current === requestToken;
    setLoading(true);
    setError(null);
    try {
      const onboarding = await getRiderOnboarding(requestToken, controller.signal);
      if (!current()) return false;
      setResult({ token: requestToken, data: onboarding });
      setDraft({
        name: onboarding.name,
        vehicleType: onboarding.vehicleType,
        vehicleRegistration: onboarding.vehicleRegistration,
        localAddress: onboarding.localAddress,
      });
      onStatusChange(onboarding.status);
      return true;
    } catch (cause) {
      if (current() && !controller.signal.aborted) setError((cause as Error).message);
      return false;
    } finally {
      if (current()) setLoading(false);
    }
  }, [token, onStatusChange]);

  useEffect(() => {
    versionRef.current += 1;
    setResult(null);
    setDraft(EMPTY_DRAFT);
    setStep("details");
    setOperation(null);
    setError(null);
    setMessage(null);
    onStatusChange(null);
    void load();
    return () => {
      versionRef.current += 1;
      abortRef.current?.abort();
    };
  }, [token, load, onStatusChange]);

  const editable = data ? ["DRAFT", "REJECTED"].includes(data.status.toUpperCase()) : false;
  const documents = new Map((data?.documents ?? []).map((document) => [document.type, document]));
  const missing = RIDER_DOCUMENT_TYPES.filter((type) => !isCurrentDocument(documents.get(apiDocumentType(type))));

  function update(field: keyof typeof EMPTY_DRAFT, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    setMessage(null);
  }

  function validateDetails(): string | null {
    if (draft.name.trim().length < 2) return "Enter your full name.";
    if (!draft.vehicleType) return "Choose your vehicle type.";
    if (draft.vehicleRegistration.trim().length < 3) return "Enter the vehicle registration number.";
    if (draft.localAddress.trim().length < 5) return "Enter your complete local address.";
    return null;
  }

  async function saveDetails() {
    const validation = validateDetails();
    if (validation) {
      setError(validation);
      return;
    }
    const requestToken = token;
    setOperation("details");
    setError(null);
    setMessage(null);
    try {
      await saveRiderDetails(requestToken, {
        name: draft.name.trim(),
        vehicleType: draft.vehicleType,
        vehicleRegistration: draft.vehicleRegistration.trim().toUpperCase(),
        localAddress: draft.localAddress.trim(),
      });
      if (tokenRef.current !== requestToken) return;
      const loaded = await load();
      if (loaded && tokenRef.current === requestToken) {
        setMessage("Details saved. Add the four test documents next.");
        setStep("documents");
      }
    } catch (cause) {
      if (tokenRef.current === requestToken) setError((cause as Error).message);
    } finally {
      if (tokenRef.current === requestToken) setOperation(null);
    }
  }

  async function upload(type: RiderDocumentType, file: File) {
    const requestToken = token;
    setOperation(`document:${type}`);
    setError(null);
    setMessage(null);
    try {
      await uploadRiderDocument(requestToken, type, file);
      if (tokenRef.current !== requestToken) return;
      const loaded = await load();
      if (loaded) setMessage(`${documentLabel(apiDocumentType(type))} uploaded. Its current status is shown below.`);
    } finally {
      if (tokenRef.current === requestToken) setOperation(null);
    }
  }

  async function submit() {
    if (missing.length > 0) {
      setError("Upload all four required test documents before submitting.");
      setStep("documents");
      return;
    }
    const requestToken = token;
    setOperation("submit");
    setError(null);
    setMessage(null);
    try {
      await submitRiderOnboarding(requestToken);
      if (tokenRef.current !== requestToken) return;
      await load();
      setStep("review");
      setMessage("Application submitted for manual review.");
    } catch (cause) {
      if (tokenRef.current === requestToken) setError((cause as Error).message);
    } finally {
      if (tokenRef.current === requestToken) setOperation(null);
    }
  }

  if (loading && !data) return <div className="panel"><Skeleton height={320} /></div>;
  if (!data) {
    return (
      <section className="panel stack">
        <Empty glyph="idCard" title="Onboarding unavailable" hint={error ?? "We could not load your rider application."} />
        <button className="btn secondary" onClick={() => void load()}>Try again</button>
      </section>
    );
  }

  return (
    <section className="panel stack kyc-onboarding" aria-labelledby={`${uid}-title`}>
      <div className="kyc-onboarding-heading">
        <div>
          <span className="section-eyebrow">RIDER VERIFICATION</span>
          <h2 id={`${uid}-title`}>Complete your rider onboarding</h2>
          <p>Job controls unlock after an operator approves your application.</p>
        </div>
        <KycStatusBadge status={data.status} />
      </div>

      <TestDocumentWarning />

      {data.reviewNote ? <p className="kyc-review-note" role="alert"><strong>Application review note:</strong> {data.reviewNote}</p> : null}
      {data.status === "PENDING" ? (
        <div className="kyc-status-panel"><strong>Your application is in review</strong><p>You can view your submission, but cannot change it or accept new runs while review is pending.</p></div>
      ) : null}
      {data.status === "SUSPENDED" ? (
        <div className="kyc-status-panel rejected"><strong>Your rider access is suspended</strong><p>Contact the operations team if you believe this is a mistake.</p></div>
      ) : null}

      <ol className="kyc-steps" aria-label="Onboarding progress">
        {(["details", "documents", "review"] as Step[]).map((item, index) => (
          <li key={item}>
            <button type="button" className={step === item ? "active" : ""} aria-current={step === item ? "step" : undefined} onClick={() => { setStep(item); setError(null); }}>
              <span>{index + 1}</span>{item === "details" ? "Details" : item === "documents" ? "Documents" : "Review"}
            </button>
          </li>
        ))}
      </ol>

      {error ? <p className="small error-text" role="alert">{error}</p> : null}
      {message ? <p className="small success-text" role="status">{message}</p> : null}

      {step === "details" ? (
        <form className="stack" noValidate onSubmit={(event) => { event.preventDefault(); void saveDetails(); }}>
          <div className="kyc-form-grid">
            <div className="field">
              <label htmlFor={`${uid}-name`}>Full name</label>
              <input id={`${uid}-name`} autoComplete="name" maxLength={100} disabled={!editable || operation === "details"} value={draft.name} onChange={(event) => update("name", event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor={`${uid}-vehicle`}>Vehicle type</label>
              <select id={`${uid}-vehicle`} disabled={!editable || operation === "details"} value={draft.vehicleType} onChange={(event) => update("vehicleType", event.target.value)}>
                <option value="">Choose a vehicle</option>
                <option value="BIKE">Motorcycle</option>
                <option value="SCOOTER">Scooter</option>
                <option value="BICYCLE">Bicycle</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor={`${uid}-registration`}>Vehicle registration</label>
              <input id={`${uid}-registration`} autoComplete="off" maxLength={30} disabled={!editable || operation === "details"} value={draft.vehicleRegistration} onChange={(event) => update("vehicleRegistration", event.target.value)} placeholder="TN 01 AB 1234" />
            </div>
            <div className="field kyc-form-wide">
              <label htmlFor={`${uid}-address`}>Complete local address</label>
              <textarea id={`${uid}-address`} rows={3} maxLength={300} autoComplete="street-address" disabled={!editable || operation === "details"} value={draft.localAddress} onChange={(event) => update("localAddress", event.target.value)} placeholder="House / flat, street, area, city and pincode" />
            </div>
          </div>
          {editable ? (
            <div className="kyc-step-actions">
              <button className="btn" disabled={operation !== null}>{operation === "details" ? "Saving details…" : "Save & continue to documents"}</button>
            </div>
          ) : (
            <div className="kyc-step-actions"><button type="button" className="btn secondary" onClick={() => setStep("documents")}>View documents</button></div>
          )}
        </form>
      ) : null}

      {step === "documents" ? (
        <div className="stack">
          <div className="kyc-section-intro"><h3>Required documents</h3><p>Replace only the rejected item when asked. Each upload creates a new current version for review.</p></div>
          <div className="kyc-document-list">
            {RIDER_DOCUMENT_TYPES.map((type) => {
              const apiType = apiDocumentType(type);
              return (
                <KycDocumentUpload
                  key={type}
                  token={token}
                  type={type}
                  label={documentLabel(apiType)}
                  hint={documentHint(apiType)}
                  document={documents.get(apiType)}
                  disabled={!editable || operation !== null}
                  onUpload={(file) => upload(type, file)}
                />
              );
            })}
          </div>
          <div className="kyc-step-actions">
            <button type="button" className="btn ghost" onClick={() => setStep("details")}>← Back to details</button>
            <button type="button" className="btn secondary" onClick={() => setStep("review")}>Continue to review</button>
          </div>
        </div>
      ) : null}

      {step === "review" ? (
        <div className="stack">
          <div className="kyc-review-summary">
            <div><span>Name</span><strong>{data.name || "Not provided"}</strong></div>
            <div><span>Vehicle</span><strong>{[data.vehicleType, data.vehicleRegistration].filter(Boolean).join(" · ") || "Not provided"}</strong></div>
            <div className="kyc-form-wide"><span>Local address</span><strong>{data.localAddress || "Not provided"}</strong></div>
          </div>
          <div className="kyc-submission-checklist">
            <h3>Submission checklist</h3>
            {RIDER_DOCUMENT_TYPES.map((type) => {
              const document = documents.get(apiDocumentType(type));
              return (
                <div key={type}>
                  <span>{documentLabel(apiDocumentType(type))}</span>
                  <KycStatusBadge status={document?.status ?? "MISSING"} />
                  {document?.rejectionNote ? <p>{document.rejectionNote}</p> : null}
                </div>
              );
            })}
          </div>
          {missing.length > 0 ? <p className="small error-text">{missing.length} document{missing.length === 1 ? " is" : "s are"} still required or need replacement.</p> : null}
          {editable ? (
            <p className="hint">Submitting locks this version while an operator reviews it. You will see any decision and notes here.</p>
          ) : null}
          <div className="kyc-step-actions">
            <button type="button" className="btn ghost" onClick={() => setStep("documents")}>← Back to documents</button>
            {editable ? <button type="button" className="btn" disabled={operation !== null || missing.length > 0} onClick={() => void submit()}>{operation === "submit" ? "Submitting…" : data.status === "REJECTED" ? "Resubmit application" : "Submit for review"}</button> : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}

function apiDocumentType(type: RiderDocumentType): string {
  return type.replace(/-/g, "_").toUpperCase();
}

function documentHint(type: string): string {
  const hints: Record<string, string> = {
    DRIVING_LICENCE: "A fake sample representing a valid licence.",
    RC_BOOK: "A fake sample for the vehicle you will use.",
    ADDRESS_PROOF: "A fake sample matching your local address.",
    AADHAAR: "A fake sample only; never enter or upload a real Aadhaar number.",
  };
  return hints[type] ?? "Use a clearly marked fake sample.";
}
