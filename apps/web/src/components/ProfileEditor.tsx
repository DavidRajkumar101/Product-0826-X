import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import {
  getPrivatePhoto,
  getProfile,
  resizeProfilePhoto,
  type CustomerProfile,
} from "../lib/customer";
import { Skeleton } from "./ui";

interface ProfileEditorProps {
  token: string;
  phone: string;
  addressCount?: number;
}

export function ProfileEditor({ token, phone, addressCount }: ProfileEditorProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoRevision, setPhotoRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"name" | "photo" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setProfile(null);
    setPhotoUrl(null);
    setBusy(null);
    getProfile(token, controller.signal)
      .then((next) => {
        setProfile(next);
        setDisplayName(next.displayName);
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token]);

  useEffect(() => {
    setPhotoUrl(null);
    if (!profile?.hasPhoto) return;
    const controller = new AbortController();
    let objectUrl: string | null = null;
    getPrivatePhoto(token, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setPhotoUrl(objectUrl);
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [token, profile?.hasPhoto, photoRevision]);

  async function saveName() {
    const name = displayName.trim();
    if (!name) {
      setError("Enter your name.");
      return;
    }
    if (name.length > 80) {
      setError("Keep your name to 80 characters or fewer.");
      return;
    }
    const mutationToken = token;
    setBusy("name");
    setError(null);
    setMessage(null);
    try {
      await api("/customer/profile", { method: "PATCH", token: mutationToken, body: { displayName: name } });
      if (tokenRef.current !== mutationToken) return;
      setProfile((current) => current ? { ...current, displayName: name } : current);
      setDisplayName(name);
      setMessage("Profile name saved.");
    } catch (cause) {
      if (tokenRef.current === mutationToken) setError((cause as Error).message);
    } finally {
      if (tokenRef.current === mutationToken) setBusy(null);
    }
  }

  async function uploadPhoto(file: File | undefined) {
    if (!file) return;
    const mutationToken = token;
    setBusy("photo");
    setError(null);
    setMessage(null);
    try {
      const resized = await resizeProfilePhoto(file);
      if (tokenRef.current !== mutationToken) return;
      const body = new FormData();
      body.append("photo", new File([resized], "profile.jpg", { type: "image/jpeg" }));
      await api("/customer/profile/photo", { method: "PUT", token: mutationToken, body });
      if (tokenRef.current !== mutationToken) return;
      setProfile((current) => current ? { ...current, hasPhoto: true } : current);
      setPhotoRevision((value) => value + 1);
      setMessage("Profile photo updated.");
    } catch (cause) {
      if (tokenRef.current === mutationToken) setError((cause as Error).message);
    } finally {
      if (tokenRef.current === mutationToken) {
        setBusy(null);
        if (fileInput.current) fileInput.current.value = "";
      }
    }
  }

  async function deletePhoto() {
    const mutationToken = token;
    setBusy("delete");
    setError(null);
    setMessage(null);
    try {
      await api("/customer/profile/photo", { method: "DELETE", token: mutationToken });
      if (tokenRef.current !== mutationToken) return;
      setProfile((current) => current ? { ...current, hasPhoto: false } : current);
      setMessage("Profile photo removed.");
    } catch (cause) {
      if (tokenRef.current === mutationToken) setError((cause as Error).message);
    } finally {
      if (tokenRef.current === mutationToken) setBusy(null);
    }
  }

  const initial = displayName.trim().charAt(0).toUpperCase() || "N";

  return (
    <section className="panel stack profile-editor" aria-labelledby="profile-heading">
      <div className="panel-title-row">
        <div>
          <span className="section-eyebrow">YOUR DETAILS</span>
          <h2 id="profile-heading">Profile</h2>
        </div>
        <span className="badge neutral">
          {addressCount === undefined ? "Saved addresses" : `${addressCount} of 4 addresses`}
        </span>
      </div>

      {loading ? <Skeleton height={150} /> : null}
      {!loading && !profile ? (
        <p className="small error-text" role="alert">{error ?? "Your profile could not be loaded."}</p>
      ) : null}

      {profile ? (
        <>
          <div className="profile-photo-row">
            <div className="profile-photo" aria-label={photoUrl ? "Your profile photo" : `Profile initial ${initial}`}>
              {photoUrl ? <img src={photoUrl} alt="Your profile" /> : <span aria-hidden>{initial}</span>}
            </div>
            <div className="profile-photo-copy">
              <strong>{displayName || "Your name"}</strong>
              <span>{phone}</span>
              <div className="row wrap">
                <button
                  type="button"
                  className="btn secondary sm"
                  disabled={busy !== null}
                  onClick={() => fileInput.current?.click()}
                >
                  {busy === "photo" ? "Resizing & uploading…" : profile.hasPhoto ? "Change photo" : "Add photo"}
                </button>
                {profile.hasPhoto ? (
                  <button
                    type="button"
                    className="btn ghost sm"
                    disabled={busy !== null}
                    onClick={() => void deletePhoto()}
                  >
                    {busy === "delete" ? "Removing…" : "Remove photo"}
                  </button>
                ) : null}
              </div>
            </div>
            <input
              ref={fileInput}
              className="visually-hidden"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Choose profile photo"
              tabIndex={-1}
              onChange={(event) => void uploadPhoto(event.target.files?.[0])}
            />
          </div>
          <p className="hint">JPEG, PNG or WebP, up to 2 MiB. Photos are resized to 512 px and kept private.</p>

          <form
            className="profile-name-form"
            onSubmit={(event) => {
              event.preventDefault();
              void saveName();
            }}
          >
            <div className="field">
              <label htmlFor="customer-display-name">Display name</label>
              <input
                id="customer-display-name"
                value={displayName}
                maxLength={80}
                autoComplete="name"
                required
                disabled={busy !== null}
                onChange={(event) => setDisplayName(event.target.value)}
              />
            </div>
            <button className="btn" disabled={busy !== null || !displayName.trim()}>
              {busy === "name" ? "Saving…" : "Save name"}
            </button>
          </form>
        </>
      ) : null}
      {error && profile ? <p className="small error-text" role="alert">{error}</p> : null}
      {message ? <p className="small success-text" role="status">{message}</p> : null}
    </section>
  );
}
