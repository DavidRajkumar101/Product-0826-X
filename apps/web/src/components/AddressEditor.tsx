import { useEffect, useId, useRef, useState } from "react";
import { addressDraft, emptyAddressDraft, validIndianMobile, type Address, type AddressDraft } from "../lib/customer";
import { useLocation } from "../lib/location";
import { PinMap } from "./PinMap";

interface AddressEditorProps {
  address?: Address;
  onSave: (draft: AddressDraft) => Promise<void>;
  onCancel: () => void;
}

export function AddressEditor({ address, onSave, onCancel }: AddressEditorProps) {
  const uid = useId().replace(/:/g, "");
  const { location, locating, locationError, useMyLocation } = useLocation();
  const [draft, setDraft] = useState<AddressDraft>(() =>
    address ? addressDraft(address) : emptyAddressDraft(location.lat, location.lng),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gpsPending, setGpsPending] = useState(false);
  const sawLocating = useRef(false);

  useEffect(() => {
    if (!gpsPending) return;
    if (locating) {
      sawLocating.current = true;
      return;
    }
    if (!sawLocating.current) return;
    sawLocating.current = false;
    setGpsPending(false);
    if (!locationError && Number.isFinite(location.lat) && Number.isFinite(location.lng)) {
      setDraft((current) => ({ ...current, lat: location.lat, lng: location.lng }));
    }
  }, [gpsPending, locating, location.lat, location.lng, locationError]);

  function update<K extends keyof AddressDraft>(key: K, value: AddressDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function validate(): string | null {
    if (!draft.label.trim()) return "Give this address a label, such as Home or Work.";
    if (!draft.line1.trim()) return "Enter the house, flat and street.";
    if (!draft.area.trim()) return "Enter the area or neighbourhood.";
    if (!draft.city.trim()) return "Enter the city.";
    if (!/^\d{6}$/.test(draft.pincode.trim())) return "Enter a valid 6-digit pincode.";
    if (!Number.isFinite(draft.lat) || Math.abs(draft.lat) > 90 || !Number.isFinite(draft.lng) || Math.abs(draft.lng) > 180) {
      return "Choose a valid delivery pin on the map.";
    }
    const hasRecipientName = Boolean(draft.recipientName.trim());
    const hasRecipientPhone = Boolean(draft.recipientPhone.trim());
    if (hasRecipientName !== hasRecipientPhone) return "Add both recipient name and phone, or leave both empty.";
    if (hasRecipientName && draft.recipientName.trim().length > 80) return "Keep the recipient name to 80 characters or fewer.";
    if (hasRecipientPhone && !validIndianMobile(draft.recipientPhone)) return "Enter a valid 10-digit Indian recipient mobile number.";
    return null;
  }

  async function submit() {
    const validation = validate();
    if (validation) {
      setError(validation);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSave(draft);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const id = (name: string) => `${uid}-${name}`;
  const hasValidPin = Number.isFinite(draft.lat) && Number.isFinite(draft.lng) && Math.abs(draft.lat) <= 90 && Math.abs(draft.lng) <= 180;

  return (
    <form
      className="address-editor"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="address-editor-heading">
        <div>
          <h3>{address ? `Edit ${address.label}` : "Add a delivery address"}</h3>
          <p className="hint">Save up to four precise entrances for faster checkout.</p>
        </div>
        <button type="button" className="btn ghost sm" disabled={busy} onClick={onCancel} aria-label="Close address editor">× Close</button>
      </div>

      <div className="address-form-grid">
        <div className="field">
          <label htmlFor={id("label")}>Label</label>
          <input id={id("label")} value={draft.label} maxLength={30} autoComplete="off" disabled={busy} onChange={(event) => update("label", event.target.value)} placeholder="Home, Work…" />
        </div>
        <div className="field">
          <label htmlFor={id("pincode")}>Pincode</label>
          <input id={id("pincode")} value={draft.pincode} inputMode="numeric" autoComplete="postal-code" maxLength={6} disabled={busy} onChange={(event) => update("pincode", event.target.value.replace(/\D/g, ""))} placeholder="600017" />
        </div>
        <div className="field address-form-wide">
          <label htmlFor={id("line1")}>House, flat and street</label>
          <input id={id("line1")} value={draft.line1} maxLength={160} autoComplete="address-line1" disabled={busy} onChange={(event) => update("line1", event.target.value)} placeholder="Flat 4B, 12 Anna Salai" />
        </div>
        <div className="field">
          <label htmlFor={id("area")}>Area / neighbourhood</label>
          <input id={id("area")} value={draft.area} maxLength={100} autoComplete="address-level3" disabled={busy} onChange={(event) => update("area", event.target.value)} placeholder="T. Nagar" />
        </div>
        <div className="field">
          <label htmlFor={id("city")}>City</label>
          <input id={id("city")} value={draft.city} maxLength={80} autoComplete="address-level2" disabled={busy} onChange={(event) => update("city", event.target.value)} />
        </div>
      </div>

      <div className="address-location-heading">
        <div>
          <strong>Delivery pin</strong>
          <p className="hint">Place it at the entrance your rider should use.</p>
        </div>
        <button
          type="button"
          className="btn secondary sm"
          disabled={busy || locating}
          onClick={() => {
            sawLocating.current = false;
            setGpsPending(true);
            useMyLocation();
          }}
        >
          {locating ? "Finding you…" : "⌖ Use current GPS"}
        </button>
      </div>
      {locationError && !locating ? <p className="small error-text" role="alert">{locationError}</p> : null}
      {hasValidPin ? <PinMap lat={draft.lat} lng={draft.lng} onChange={(lat, lng) => setDraft((current) => ({ ...current, lat, lng }))} /> : <p className="small error-text">Use current GPS or enter valid coordinates.</p>}
      <div className="address-form-grid coordinate-grid">
        <div className="field">
          <label htmlFor={id("lat")}>Latitude</label>
          <input id={id("lat")} type="number" step="any" min={-90} max={90} inputMode="decimal" disabled={busy} value={Number.isFinite(draft.lat) ? draft.lat : ""} onChange={(event) => update("lat", event.target.value === "" ? Number.NaN : event.target.valueAsNumber)} />
        </div>
        <div className="field">
          <label htmlFor={id("lng")}>Longitude</label>
          <input id={id("lng")} type="number" step="any" min={-180} max={180} inputMode="decimal" disabled={busy} value={Number.isFinite(draft.lng) ? draft.lng : ""} onChange={(event) => update("lng", event.target.value === "" ? Number.NaN : event.target.valueAsNumber)} />
        </div>
      </div>

      <div className="field">
        <label htmlFor={id("instructions")}>Delivery instructions <span className="optional-label">(optional)</span></label>
        <textarea id={id("instructions")} rows={2} maxLength={300} disabled={busy} value={draft.deliveryInstructions} onChange={(event) => update("deliveryInstructions", event.target.value)} placeholder="Landmark, gate, floor or a helpful direction" />
      </div>

      <fieldset className="recipient-fieldset" disabled={busy}>
        <legend>Saved recipient <span className="optional-label">(optional)</span></legend>
        <p className="hint">Use this when orders at this address are usually for someone else.</p>
        <div className="address-form-grid">
          <div className="field">
            <label htmlFor={id("recipient-name")}>Recipient name</label>
            <input id={id("recipient-name")} value={draft.recipientName} maxLength={80} autoComplete="off" onChange={(event) => update("recipientName", event.target.value)} />
          </div>
          <div className="field">
            <label htmlFor={id("recipient-phone")}>Recipient mobile</label>
            <input id={id("recipient-phone")} value={draft.recipientPhone} inputMode="tel" autoComplete="off" onChange={(event) => update("recipientPhone", event.target.value)} placeholder="+91 98765 43210" />
          </div>
        </div>
      </fieldset>

      <label className="default-checkbox" htmlFor={id("default")}>
        <input id={id("default")} type="checkbox" checked={draft.isDefault} disabled={busy} onChange={(event) => update("isDefault", event.target.checked)} />
        <span><strong>Make this my default address</strong><small>It will be selected first at checkout.</small></span>
      </label>

      {error ? <p className="small error-text" role="alert">{error}</p> : null}
      <div className="row wrap address-editor-actions">
        <button className="btn" disabled={busy}>{busy ? "Saving address…" : address ? "Save changes" : "Save address"}</button>
        <button type="button" className="btn secondary" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
