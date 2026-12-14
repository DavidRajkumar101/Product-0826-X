import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { api } from "../lib/api";
import { addressPayload, getAddresses, type Address, type AddressDraft } from "../lib/customer";
import { AddressEditor } from "./AddressEditor";
import { Empty, Skeleton } from "./ui";

interface AddressBookProps {
  token: string;
  onChange?: (addresses: Address[]) => void;
}

export function AddressBook({ token, onChange }: AddressBookProps) {
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [editing, setEditing] = useState<Address | "new" | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const load = useCallback(async () => {
    const requestToken = token;
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const next = await getAddresses(requestToken);
      if (id !== requestId.current || tokenRef.current !== requestToken) return;
      setAddresses(next);
      onChangeRef.current?.(next);
    } catch (cause) {
      if (id === requestId.current && tokenRef.current === requestToken) setError((cause as Error).message);
    } finally {
      if (id === requestId.current && tokenRef.current === requestToken) setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    setAddresses(null);
    setEditing(null);
    setBusy(null);
    void load();
    return () => { requestId.current += 1; };
  }, [load]);

  async function save(draft: AddressDraft) {
    const mutationToken = token;
    const body = addressPayload(draft);
    if (editing === "new") {
      await api("/customer/addresses", { method: "POST", token: mutationToken, body });
    } else if (editing) {
      await api(`/customer/addresses/${editing.id}`, { method: "PATCH", token: mutationToken, body });
    }
    if (tokenRef.current !== mutationToken) return;
    setEditing(null);
    await load();
  }

  async function makeDefault(address: Address) {
    const mutationToken = token;
    setBusy(address.id);
    setError(null);
    try {
      await api(`/customer/addresses/${address.id}`, { method: "PATCH", token: mutationToken, body: { isDefault: true } });
      if (tokenRef.current !== mutationToken) return;
      await load();
    } catch (cause) {
      if (tokenRef.current === mutationToken) setError((cause as Error).message);
    } finally {
      if (tokenRef.current === mutationToken) setBusy(null);
    }
  }

  async function remove(address: Address) {
    if (!window.confirm(`Delete “${address.label}” from your saved addresses?`)) return;
    const mutationToken = token;
    setBusy(address.id);
    setError(null);
    try {
      await api(`/customer/addresses/${address.id}`, { method: "DELETE", token: mutationToken });
      if (tokenRef.current !== mutationToken) return;
      if (editing !== "new" && editing?.id === address.id) setEditing(null);
      await load();
    } catch (cause) {
      if (tokenRef.current === mutationToken) setError((cause as Error).message);
    } finally {
      if (tokenRef.current === mutationToken) setBusy(null);
    }
  }

  const count = addresses?.length ?? 0;

  return (
    <section className="panel stack address-book" aria-labelledby="address-book-heading">
      <div className="panel-title-row address-book-title">
        <div>
          <span className="section-eyebrow">DELIVERY</span>
          <h2 id="address-book-heading">Saved addresses</h2>
          <p className="panel-sub">{count} of 4 saved · Your default is selected first at checkout.</p>
        </div>
        {count < 4 && editing === null ? (
          <button className="btn sm" onClick={() => { setError(null); setEditing("new"); }}>+ Add address</button>
        ) : null}
      </div>

      {loading && addresses === null ? <Skeleton height={170} /> : null}
      {error ? (
        <div className="inline-error" role="alert">
          <p className="small error-text">{error}</p>
          <button className="btn ghost sm" onClick={() => void load()}>Retry</button>
        </div>
      ) : null}
      {addresses?.length === 0 && editing === null ? (
        <Empty glyph="pin" title="No saved addresses yet" hint="Add a precise delivery entrance to make checkout quick and reliable." />
      ) : null}

      <div className="saved-address-list">
        {addresses?.map((address) => (
          <article className={`saved-address-card ${address.isDefault ? "default" : ""}`} key={address.id}>
            <div className="saved-address-icon" aria-hidden>{address.label.toLowerCase().includes("work") ? <Icon name="store" size={18} /> : <Icon name="home" size={18} />}</div>
            <div className="saved-address-copy">
              <div className="row wrap">
                <h3>{address.label}</h3>
                {address.isDefault ? <span className="badge">Default</span> : null}
              </div>
              <p>{address.line1}, {address.area}, {address.city} {address.pincode}</p>
              {address.deliveryInstructions ? <small>“{address.deliveryInstructions}”</small> : null}
              {address.recipientName && address.recipientPhone ? <small>Recipient: {address.recipientName} · {address.recipientPhone}</small> : null}
            </div>
            <div className="saved-address-actions">
              {!address.isDefault ? (
                <button className="btn ghost sm" disabled={busy !== null} onClick={() => void makeDefault(address)}>
                  {busy === address.id ? "Saving…" : "Make default"}
                </button>
              ) : null}
              <button className="btn secondary sm" disabled={busy !== null} onClick={() => { setError(null); setEditing(address); }}>Edit</button>
              <button className="btn ghost sm danger-link" disabled={busy !== null} onClick={() => void remove(address)} aria-label={`Delete ${address.label} address`}>Delete</button>
            </div>
          </article>
        ))}
      </div>

      {editing !== null ? (
        <AddressEditor
          key={editing === "new" ? "new" : editing.id}
          address={editing === "new" ? undefined : editing}
          onSave={save}
          onCancel={() => setEditing(null)}
        />
      ) : null}
      {count >= 4 && editing === null ? <p className="hint">Address book full. Edit or delete an address to make room.</p> : null}
      {loading && addresses !== null ? <p className="hint" role="status">Refreshing addresses…</p> : null}
    </section>
  );
}
