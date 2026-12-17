import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./Icon";
import { Link } from "react-router-dom";
import { getAddresses, getProfile, validIndianMobile, type Address, type RecipientInput } from "../lib/customer";
import { useLocation } from "../lib/location";
import { useI18n } from "../lib/i18n";
import { Empty, Skeleton } from "./ui";

/** Haversine distance in metres (matches packages/domain/geo.ts). */
export function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function nearestAddress(list: Address[], lat: number, lng: number): Address | undefined {
  let best: Address | undefined;
  let bestM = Infinity;
  for (const address of list) {
    const m = haversineM(lat, lng, address.lat, address.lng);
    if (m < bestM) {
      bestM = m;
      best = address;
    }
  }
  return best ?? list[0];
}

export interface DeliverySelection {
  addressId: string;
  recipient?: RecipientInput;
  ready: boolean;
  loading: boolean;
  error: string | null;
}

export const initialDeliverySelection: DeliverySelection = {
  addressId: "",
  ready: false,
  loading: true,
  error: null,
};

interface CheckoutDeliveryProps {
  token: string;
  selfPhone: string;
  onChange: (selection: DeliverySelection) => void;
}

export function CheckoutDelivery({ token, selfPhone, onChange }: CheckoutDeliveryProps) {
  const { t } = useI18n();
  const groupName = useId();
  const { location } = useLocation();
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [selfName, setSelfName] = useState("Customer");
  const [addressId, setAddressId] = useState("");
  const [mode, setMode] = useState<"me" | "someone">("me");
  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    setAddresses(null);
    setAddressId("");
    Promise.all([
      getAddresses(token, controller.signal),
      getProfile(token, controller.signal).catch(() => ({ displayName: "", hasPhoto: false })),
    ])
      .then(([nextAddresses, profile]) => {
        if (controller.signal.aborted) return;
        setAddresses(nextAddresses);
        setSelfName(profile.displayName || "Customer");
        // Wave 7 (task 3.2): auto-select the address nearest to the current
        // GPS pin; fall back to the saved default, then the first address.
        const here = location.lat != null && location.lng != null ? location : null;
        const initial = here
          ? nearestAddress(nextAddresses, here.lat, here.lng)
          : nextAddresses.find((address) => address.isDefault) ?? nextAddresses[0];
        if (initial) selectAddress(initial);
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setLoadError(cause.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, attempt, location.lat, location.lng]);

  function selectAddress(address: Address) {
    setAddressId(address.id);
    if (address.recipientName && address.recipientPhone) {
      setMode("someone");
      setRecipientName(address.recipientName);
      setRecipientPhone(address.recipientPhone);
    } else {
      setMode("me");
      setRecipientName("");
      setRecipientPhone("");
    }
  }

  const selected = addresses?.find((address) => address.id === addressId);
  let validationError: string | null = null;
  if (!loading && !loadError) {
    if (!addresses?.length) validationError = t("checkout.addAddressError");
    else if (!selected) validationError = t("checkout.chooseAddressError");
    else if (mode === "someone" && !recipientName.trim()) validationError = t("checkout.recipientNameError");
    else if (mode === "someone" && recipientName.trim().length > 80) validationError = t("checkout.recipientNameLength");
    else if (mode === "someone" && !validIndianMobile(recipientPhone)) validationError = t("checkout.recipientMobileError");
  }

  useEffect(() => {
    let recipient: RecipientInput | undefined;
    if (mode === "someone") {
      recipient = { name: recipientName.trim(), phone: recipientPhone.trim() };
    } else if (selected?.recipientName && selected.recipientPhone) {
      // An explicit purchaser recipient overrides a saved third-party recipient.
      recipient = { name: selfName, phone: selfPhone };
    }
    onChangeRef.current({
      addressId,
      recipient,
      ready: !loading && !loadError && !validationError,
      loading,
      error: validationError,
    });
  }, [addressId, mode, recipientName, recipientPhone, selected, selfName, selfPhone, loading, loadError, validationError]);

  return (
    <div className="checkout-delivery stack">
      {loading ? (
        <div className="bill-loading" role="status"><span className="loading-spinner" /><p className="small muted">{t("checkout.loadingAddresses")}</p></div>
      ) : null}
      {loadError ? (
        <div className="inline-error" role="alert">
          <p className="small error-text">{loadError}</p>
          <button type="button" className="btn ghost sm" onClick={() => setAttempt((value) => value + 1)}>{t("checkout.retry")}</button>
        </div>
      ) : null}
      {!loading && !loadError && addresses?.length === 0 ? (
        <>
          <Empty glyph="pin" title={t("checkout.addAddressTitle")} hint={t("checkout.addAddressHint")} />
          <Link className="btn secondary" to="/account">{t("checkout.manageAddresses")}</Link>
        </>
      ) : null}

      {addresses && addresses.length > 0 ? (
        <>
          <div className="address-options" role="radiogroup" aria-label={t("checkout.addressGroup")}>
            {addresses.map((address) => (
              <label className={`address-option ${addressId === address.id ? "selected" : ""}`} key={address.id}>
                <input
                  type="radio"
                  name={`${groupName}-address`}
                  value={address.id}
                  checked={addressId === address.id}
                  onChange={() => selectAddress(address)}
                />
                <span className="address-option-copy">
                  <span className="row wrap"><strong>{address.label}</strong>{address.isDefault ? <span className="badge neutral">{t("checkout.default")}</span> : null}</span>
                  <small>{address.line1}, {address.area}, {address.city} {address.pincode}</small>
                  {address.deliveryInstructions ? <small>“{address.deliveryInstructions}”</small> : null}
                  {address.recipientName ? <small>{t("checkout.savedRecipient", { name: address.recipientName })}</small> : null}
                </span>
              </label>
            ))}
          </div>
          <Link className="section-link checkout-manage-addresses" to="/account">{t("checkout.manageAddresses")} <span>→</span></Link>

          <div className="recipient-mode">
            <span className="field-label">{t("checkout.recipientQuestion")}</span>
            <div className="recipient-mode-options" role="group" aria-label={t("checkout.recipientQuestion")}>
              <button type="button" className={mode === "me" ? "selected" : ""} aria-pressed={mode === "me"} onClick={() => setMode("me")}>{t("checkout.forMe")}</button>
              <button type="button" className={mode === "someone" ? "selected" : ""} aria-pressed={mode === "someone"} onClick={() => setMode("someone")}>{t("checkout.forSomeone")}</button>
            </div>
          </div>

          {mode === "someone" ? (
            <div className="recipient-checkout-fields">
              <div className="address-form-grid">
                <div className="field">
                  <label htmlFor={`${groupName}-recipient-name`}>{t("checkout.recipientName")}</label>
                  <input id={`${groupName}-recipient-name`} value={recipientName} maxLength={80} autoComplete="name" required onChange={(event) => setRecipientName(event.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor={`${groupName}-recipient-phone`}>{t("checkout.recipientMobile")}</label>
                  <input id={`${groupName}-recipient-phone`} value={recipientPhone} inputMode="tel" autoComplete="tel" required onChange={(event) => setRecipientPhone(event.target.value)} placeholder="+91 98765 43210" />
                </div>
              </div>
              <p className="delivery-code-hint"><span aria-hidden className="icon-inline"><Icon name="lock" size={13} /></span><span><strong>{t("checkout.codeTitle")}</strong> {t("checkout.codeHint")}</span></p>
            </div>
          ) : null}
          {validationError ? <p className="small error-text" role="alert">{validationError}</p> : null}
        </>
      ) : null}
    </div>
  );
}
