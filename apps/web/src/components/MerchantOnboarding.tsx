import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Empty, Skeleton } from "./ui";
import { KycDocumentUpload, KycStatusBadge, TestDocumentWarning } from "./KycDocumentUpload";
import {
  getMerchantOnboarding,
  getMerchantShopPhoto,
  isCurrentDocument,
  saveMerchantOwner,
  saveMerchantShop,
  submitMerchantShop,
  uploadMerchantAadhaar,
  uploadMerchantShopPhoto,
  type MerchantOnboarding as MerchantOnboardingData,
  type ShopOnboarding,
} from "../lib/kyc";

type Step = "details" | "documents" | "review";

interface MerchantOnboardingProps {
  token: string;
  onShopChanged: () => void;
}

interface ShopDraft {
  name: string;
  description: string;
  phone: string;
  addressLine: string;
  area: string;
  city: string;
  pincode: string;
  lat: string;
  lng: string;
}

const EMPTY_SHOP: ShopDraft = {
  name: "",
  description: "",
  phone: "",
  addressLine: "",
  area: "",
  city: "Chennai",
  pincode: "",
  lat: "13.0418",
  lng: "80.2341",
};

export function MerchantOnboarding({ token, onShopChanged }: MerchantOnboardingProps) {
  const uid = useId().replace(/:/g, "");
  const [result, setResult] = useState<{ token: string; data: MerchantOnboardingData } | null>(null);
  const [ownerName, setOwnerName] = useState("");
  const [selectedShopId, setSelectedShopId] = useState("new");
  const [draft, setDraft] = useState<ShopDraft>(EMPTY_SHOP);
  const [step, setStep] = useState<Step>("details");
  const [loading, setLoading] = useState(true);
  const [operation, setOperation] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const tokenRef = useRef(token);
  const selectedRef = useRef(selectedShopId);
  const versionRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  tokenRef.current = token;
  selectedRef.current = selectedShopId;
  const data = result?.token === token ? result.data : null;
  const selectedShop = selectedShopId === "new" ? null : data?.shops.find((shop) => shop.id === selectedShopId) ?? null;

  const load = useCallback(async (preferredShopId?: string): Promise<boolean> => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const requestToken = token;
    const version = ++versionRef.current;
    const current = () => version === versionRef.current && tokenRef.current === requestToken;
    setLoading(true);
    setError(null);
    try {
      const onboarding = await getMerchantOnboarding(requestToken, controller.signal);
      if (!current()) return false;
      const wanted = preferredShopId ?? selectedRef.current;
      const nextShop = wanted === "new" && !preferredShopId
        ? null
        : onboarding.shops.find((shop) => shop.id === wanted) ?? onboarding.shops[0] ?? null;
      const nextId = nextShop?.id ?? "new";
      selectedRef.current = nextId;
      setResult({ token: requestToken, data: onboarding });
      setOwnerName(onboarding.ownerName);
      setSelectedShopId(nextId);
      setDraft(nextShop ? shopDraft(nextShop) : EMPTY_SHOP);
      return true;
    } catch (cause) {
      if (current() && !controller.signal.aborted) setError((cause as Error).message);
      return false;
    } finally {
      if (current()) setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    versionRef.current += 1;
    setResult(null);
    setOwnerName("");
    setSelectedShopId("new");
    selectedRef.current = "";
    setDraft(EMPTY_SHOP);
    setStep("details");
    setOperation(null);
    setError(null);
    setMessage(null);
    void load();
    return () => {
      versionRef.current += 1;
      abortRef.current?.abort();
    };
  }, [token, load]);

  const editable = selectedShop ? ["DRAFT", "REJECTED"].includes(selectedShop.status.toUpperCase()) : true;
  const aadhaarReady = isCurrentDocument(data?.aadhaar);
  const photoReady = Boolean(selectedShop?.hasPhoto && !["REJECTED", "SUPERSEDED", "MISSING"].includes(selectedShop.photoStatus.toUpperCase()));
  const detailsReady = Boolean(
    data?.ownerName.trim() && selectedShop && !shopDetailsError({
      name: selectedShop.name,
      phone: selectedShop.phone,
      addressLine: selectedShop.address.line,
      area: selectedShop.address.area,
      pincode: selectedShop.address.pincode,
      lat: selectedShop.address.lat,
      lng: selectedShop.address.lng,
    }),
  );

  function selectShop(id: string) {
    const shop = data?.shops.find((candidate) => candidate.id === id) ?? null;
    selectedRef.current = shop?.id ?? "new";
    setSelectedShopId(shop?.id ?? "new");
    setDraft(shop ? shopDraft(shop) : EMPTY_SHOP);
    setStep("details");
    setError(null);
    setMessage(null);
  }

  function update(field: keyof ShopDraft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    setMessage(null);
  }

  async function saveDetails() {
    const validation = validateShopDraft(draft, ownerName);
    if (validation) {
      setError(validation);
      return;
    }
    const requestToken = token;
    const shopId = selectedShop?.id;
    setOperation("details");
    setError(null);
    setMessage(null);
    try {
      await saveMerchantOwner(requestToken, ownerName.trim());
      const saved = await saveMerchantShop(requestToken, {
        name: draft.name.trim(),
        description: draft.description.trim() || undefined,
        phone: draft.phone.trim(),
        addressLine: draft.addressLine.trim(),
        area: draft.area.trim(),
        city: draft.city.trim() || undefined,
        pincode: draft.pincode.trim(),
        lat: Number(draft.lat),
        lng: Number(draft.lng),
      }, shopId);
      if (tokenRef.current !== requestToken) return;
      const loaded = await load(saved.id || shopId);
      if (loaded && tokenRef.current === requestToken) {
        onShopChanged();
        setMessage(shopId ? "Shop details saved. Continue to the required documents." : "Shop created as a draft. Add the required documents next.");
        setStep("documents");
      }
    } catch (cause) {
      if (tokenRef.current === requestToken) setError((cause as Error).message);
    } finally {
      if (tokenRef.current === requestToken) setOperation(null);
    }
  }

  async function uploadAadhaar(file: File) {
    const requestToken = token;
    setOperation("aadhaar");
    setError(null);
    setMessage(null);
    try {
      await uploadMerchantAadhaar(requestToken, file);
      if (tokenRef.current !== requestToken) return;
      if (await load(selectedShop?.id)) setMessage("Merchant Aadhaar test document uploaded. It is reused for your shops.");
    } finally {
      if (tokenRef.current === requestToken) setOperation(null);
    }
  }

  async function uploadPhoto(file: File) {
    if (!selectedShop) throw new Error("Save the shop details before adding a photo.");
    const requestToken = token;
    const shopId = selectedShop.id;
    setOperation("photo");
    setError(null);
    setMessage(null);
    try {
      await uploadMerchantShopPhoto(requestToken, shopId, file);
      if (tokenRef.current !== requestToken) return;
      if (await load(shopId)) {
        onShopChanged();
        setMessage("Shop photo uploaded privately. It becomes public only if the shop is approved.");
      }
    } finally {
      if (tokenRef.current === requestToken) setOperation(null);
    }
  }

  async function submit() {
    if (!selectedShop) {
      setError("Save your shop details before submitting.");
      setStep("details");
      return;
    }
    if (!detailsReady || !aadhaarReady || !photoReady) {
      setError("Complete the owner and shop details, Aadhaar test document and shop photo before submitting.");
      return;
    }
    const requestToken = token;
    const shopId = selectedShop.id;
    setOperation("submit");
    setError(null);
    setMessage(null);
    try {
      await submitMerchantShop(requestToken, shopId);
      if (tokenRef.current !== requestToken) return;
      await load(shopId);
      onShopChanged();
      setStep("review");
      setMessage("Shop submitted for manual review. Inventory drafting remains available.");
    } catch (cause) {
      if (tokenRef.current === requestToken) setError((cause as Error).message);
    } finally {
      if (tokenRef.current === requestToken) setOperation(null);
    }
  }

  if (loading && !data) return <div className="panel"><Skeleton height={360} /></div>;
  if (!data) {
    return (
      <section className="panel stack">
        <Empty glyph="store" title="Shop setup unavailable" hint={error ?? "We could not load your merchant onboarding."} />
        <button className="btn secondary" onClick={() => void load()}>Try again</button>
      </section>
    );
  }

  return (
    <section className="panel stack kyc-onboarding" aria-labelledby={`${uid}-title`}>
      <div className="kyc-onboarding-heading">
        <div>
          <span className="section-eyebrow">SHOP VERIFICATION</span>
          <h2 id={`${uid}-title`}>Shop setup & onboarding</h2>
          <p>Requests, orders and opening controls unlock after approval. You can draft inventory meanwhile.</p>
        </div>
        {selectedShop ? <KycStatusBadge status={selectedShop.status} /> : <KycStatusBadge status="DRAFT" />}
      </div>

      <TestDocumentWarning />

      <div className="kyc-shop-selector">
        <div className="field">
          <label htmlFor={`${uid}-shop`}>Shop being set up</label>
          <select id={`${uid}-shop`} value={selectedShop?.id ?? "new"} disabled={operation !== null} onChange={(event) => selectShop(event.target.value)}>
            {data.shops.map((shop) => <option key={shop.id} value={shop.id}>{shop.name} · {shop.status}</option>)}
            <option value="new">＋ Set up another shop</option>
          </select>
        </div>
        {selectedShop?.reviewNote ? <p className="kyc-review-note" role="alert"><strong>Shop review note:</strong> {selectedShop.reviewNote}</p> : null}
      </div>

      {selectedShop?.status === "PENDING" ? <div className="kyc-status-panel"><strong>This shop is in review</strong><p>Its current details are locked. Inventory drafting remains available, but it cannot open or receive requests.</p></div> : null}
      {selectedShop?.status === "SUSPENDED" ? <div className="kyc-status-panel rejected"><strong>This shop is suspended</strong><p>Contact the operations team. New requests and opening controls are unavailable.</p></div> : null}
      {selectedShop?.status === "APPROVED" ? <div className="kyc-status-panel approved"><strong>This shop is approved</strong><p>The approved photo may now appear publicly. New shop setup can be started from the selector above.</p></div> : null}

      <ol className="kyc-steps" aria-label="Shop onboarding progress">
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
            <div className="field kyc-form-wide">
              <label htmlFor={`${uid}-owner`}>Shop owner’s full name</label>
              <input id={`${uid}-owner`} autoComplete="name" maxLength={100} disabled={!editable || operation !== null} value={ownerName} onChange={(event) => setOwnerName(event.target.value)} />
              <span className="hint">One owner record and one Aadhaar test document are shared across your shops.</span>
            </div>
            <div className="field">
              <label htmlFor={`${uid}-shop-name`}>Shop name</label>
              <input id={`${uid}-shop-name`} maxLength={80} disabled={!editable || operation !== null} value={draft.name} onChange={(event) => update("name", event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor={`${uid}-phone`}>Shop phone</label>
              <input id={`${uid}-phone`} type="tel" inputMode="tel" autoComplete="tel" maxLength={20} disabled={!editable || operation !== null} value={draft.phone} onChange={(event) => update("phone", event.target.value)} placeholder="+91 98765 43210" />
            </div>
            <div className="field kyc-form-wide">
              <label htmlFor={`${uid}-description`}>Shop description <span className="optional-label">(optional)</span></label>
              <textarea id={`${uid}-description`} rows={2} maxLength={500} disabled={!editable || operation !== null} value={draft.description} onChange={(event) => update("description", event.target.value)} />
            </div>
            <div className="field kyc-form-wide">
              <label htmlFor={`${uid}-line`}>Shop address</label>
              <input id={`${uid}-line`} autoComplete="street-address" maxLength={200} disabled={!editable || operation !== null} value={draft.addressLine} onChange={(event) => update("addressLine", event.target.value)} placeholder="Door number, street and landmark" />
            </div>
            <div className="field">
              <label htmlFor={`${uid}-area`}>Area / neighbourhood</label>
              <input id={`${uid}-area`} maxLength={100} disabled={!editable || operation !== null} value={draft.area} onChange={(event) => update("area", event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor={`${uid}-city`}>City</label>
              <input id={`${uid}-city`} maxLength={80} disabled={!editable || operation !== null} value={draft.city} onChange={(event) => update("city", event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor={`${uid}-pincode`}>Pincode</label>
              <input id={`${uid}-pincode`} inputMode="numeric" autoComplete="postal-code" maxLength={6} disabled={!editable || operation !== null} value={draft.pincode} onChange={(event) => update("pincode", event.target.value.replace(/\D/g, ""))} />
            </div>
            <div className="field">
              <label htmlFor={`${uid}-lat`}>Latitude</label>
              <input id={`${uid}-lat`} type="number" step="any" min={-90} max={90} inputMode="decimal" disabled={!editable || operation !== null} value={draft.lat} onChange={(event) => update("lat", event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor={`${uid}-lng`}>Longitude</label>
              <input id={`${uid}-lng`} type="number" step="any" min={-180} max={180} inputMode="decimal" disabled={!editable || operation !== null} value={draft.lng} onChange={(event) => update("lng", event.target.value)} />
            </div>
          </div>
          <p className="hint">Use the exact shop entrance coordinates so operators and customers see the correct location.</p>
          {editable ? (
            <div className="kyc-step-actions"><button className="btn" disabled={operation !== null}>{operation === "details" ? "Saving shop…" : selectedShop ? "Save & continue to documents" : "Create draft & continue"}</button></div>
          ) : (
            <div className="kyc-step-actions"><button type="button" className="btn secondary" onClick={() => setStep("documents")}>View documents</button></div>
          )}
        </form>
      ) : null}

      {step === "documents" ? (
        <div className="stack">
          {!selectedShop ? (
            <div className="kyc-status-panel"><strong>Save the shop details first</strong><p>We create a draft shop before accepting its private photo.</p><button type="button" className="btn secondary sm" onClick={() => setStep("details")}>Go to shop details</button></div>
          ) : (
            <>
              <div className="kyc-section-intro"><h3>Owner & shop documents</h3><p>Your merchant Aadhaar test document is uploaded once. Each shop needs its own current photo.</p></div>
              <div className="kyc-document-list">
                <KycDocumentUpload
                  token={token}
                  type="aadhaar"
                  label="Merchant Aadhaar"
                  hint="A fake sample only. Never upload a real Aadhaar card or number."
                  document={data.aadhaar}
                  disabled={!editable || operation !== null}
                  onUpload={uploadAadhaar}
                />
                <KycDocumentUpload
                  token={token}
                  type="shop-photo"
                  label={`Shop photo · ${selectedShop.name}`}
                  hint="A fake storefront sample. Private before approval; public only after approval."
                  document={selectedShop.photo ?? (selectedShop.hasPhoto ? { id: "", type: "SHOP_PHOTO", status: selectedShop.photoStatus, mimeType: "image/*", sizeBytes: null, isTestDocument: true, rejectionNote: selectedShop.reviewNote, uploadedAt: null, reviewedAt: null } : null)}
                  photo
                  disabled={!editable || operation !== null}
                  onUpload={uploadPhoto}
                />
              </div>
              {selectedShop.hasPhoto ? <PrivateShopPhoto key={`${selectedShop.id}:${selectedShop.photo?.uploadedAt ?? selectedShop.photoStatus}`} token={token} shop={selectedShop} /> : null}
            </>
          )}
          <div className="kyc-step-actions">
            <button type="button" className="btn ghost" onClick={() => setStep("details")}>← Back to details</button>
            <button type="button" className="btn secondary" disabled={!selectedShop} onClick={() => setStep("review")}>Continue to review</button>
          </div>
        </div>
      ) : null}

      {step === "review" ? (
        <div className="stack">
          {!selectedShop ? <Empty glyph="store" title="No shop draft yet" hint="Complete the Details step to create a shop." /> : (
            <>
              <div className="kyc-review-summary">
                <div><span>Owner</span><strong>{data.ownerName || "Not provided"}</strong></div>
                <div><span>Shop</span><strong>{selectedShop.name || "Not provided"}</strong></div>
                <div><span>Phone</span><strong>{selectedShop.phone || "Not provided"}</strong></div>
                <div><span>Pincode</span><strong>{selectedShop.address.pincode || "Not provided"}</strong></div>
                <div className="kyc-form-wide"><span>Address</span><strong>{[selectedShop.address.line, selectedShop.address.area, selectedShop.address.city].filter(Boolean).join(", ") || "Not provided"}</strong></div>
              </div>
              <div className="kyc-submission-checklist">
                <h3>Submission checklist</h3>
                <div><span>Owner and complete shop details</span><KycStatusBadge status={detailsReady ? "CURRENT" : "MISSING"} /></div>
                <div><span>Merchant Aadhaar test document</span><KycStatusBadge status={data.aadhaar?.status ?? "MISSING"} />{data.aadhaar?.rejectionNote ? <p>{data.aadhaar.rejectionNote}</p> : null}</div>
                <div><span>Current shop photo</span><KycStatusBadge status={selectedShop.photoStatus} />{selectedShop.photo?.rejectionNote ? <p>{selectedShop.photo.rejectionNote}</p> : null}</div>
              </div>
              {editable ? <p className="hint">Submitting locks this shop version for review. It will not become publicly visible merely because inventory is drafted.</p> : null}
              <div className="kyc-step-actions">
                <button type="button" className="btn ghost" onClick={() => setStep("documents")}>← Back to documents</button>
                {editable ? <button type="button" className="btn" disabled={operation !== null || !detailsReady || !aadhaarReady || !photoReady} onClick={() => void submit()}>{operation === "submit" ? "Submitting…" : selectedShop.status === "REJECTED" ? "Resubmit shop" : "Submit shop for review"}</button> : null}
              </div>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}

function PrivateShopPhoto({ token, shop }: { token: string; shop: ShopOnboarding }) {
  const [preview, setPreview] = useState<{ token: string; shopId: string; url: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const versionRef = useRef(0);
  const urlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const currentPreview = preview?.token === token && preview.shopId === shop.id ? preview : null;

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
  }, [token, shop.id]);

  async function open() {
    const requestToken = token;
    const version = ++versionRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const blob = await getMerchantShopPhoto(requestToken, shop.id, controller.signal);
      if (version !== versionRef.current) return;
      const url = URL.createObjectURL(blob);
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = url;
      setPreview({ token: requestToken, shopId: shop.id, url });
    } catch (cause) {
      if (version === versionRef.current && !controller.signal.aborted) setError((cause as Error).message);
    } finally {
      if (version === versionRef.current) setLoading(false);
    }
  }

  return (
    <div className="kyc-private-photo">
      <div className="row wrap">
        <div><strong>Private owner preview</strong><p className="hint">This authenticated blob is revoked when you switch shop or account.</p></div>
        <div className="spacer" />
        <button type="button" className="btn ghost sm" disabled={loading} onClick={() => void open()}>{loading ? "Opening…" : currentPreview ? "Refresh preview" : "View current photo"}</button>
      </div>
      {error ? <p className="small error-text" role="alert">{error}</p> : null}
      {currentPreview ? <img src={currentPreview.url} alt={`Private upload preview for ${shop.name}`} /> : null}
    </div>
  );
}

function shopDraft(shop: ShopOnboarding): ShopDraft {
  return {
    name: shop.name,
    description: shop.description,
    phone: shop.phone,
    addressLine: shop.address.line,
    area: shop.address.area,
    city: shop.address.city,
    pincode: shop.address.pincode,
    lat: shop.address.lat === null ? "" : String(shop.address.lat),
    lng: shop.address.lng === null ? "" : String(shop.address.lng),
  };
}

function validateShopDraft(draft: ShopDraft, ownerName: string): string | null {
  if (ownerName.trim().length < 2) return "Enter the shop owner’s full name.";
  return shopDetailsError({
    name: draft.name,
    phone: draft.phone,
    addressLine: draft.addressLine,
    area: draft.area,
    pincode: draft.pincode,
    lat: draft.lat === "" ? null : Number(draft.lat),
    lng: draft.lng === "" ? null : Number(draft.lng),
  });
}

function shopDetailsError(details: {
  name: string;
  phone: string;
  addressLine: string;
  area: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
}): string | null {
  if (details.name.trim().length < 2) return "Enter the shop name.";
  if (details.phone.trim().length < 8) return "Enter a valid shop phone number.";
  if (details.addressLine.trim().length < 3) return "Enter the complete shop address.";
  if (!details.area.trim()) return "Enter the shop area or neighbourhood.";
  if (!/^\d{6}$/.test(details.pincode.trim())) return "Enter a valid 6-digit shop pincode.";
  if (details.lat === null || !Number.isFinite(details.lat) || Math.abs(details.lat) > 90 || details.lng === null || !Number.isFinite(details.lng) || Math.abs(details.lng) > 180) return "Enter valid shop coordinates.";
  return null;
}
