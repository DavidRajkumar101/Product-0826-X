import { api } from "./api";

export interface CustomerProfile {
  displayName: string;
  hasPhoto: boolean;
}

export interface Address {
  id: string;
  label: string;
  line1: string;
  area: string;
  city: string;
  pincode: string;
  lat: number;
  lng: number;
  deliveryInstructions: string | null;
  recipientName: string | null;
  recipientPhone: string | null;
  isDefault: boolean;
}

export interface AddressDraft {
  label: string;
  line1: string;
  area: string;
  city: string;
  pincode: string;
  lat: number;
  lng: number;
  deliveryInstructions: string;
  recipientName: string;
  recipientPhone: string;
  isDefault: boolean;
}

export interface RecipientInput {
  name: string;
  phone: string;
}

type UnknownRecord = Record<string, unknown>;

function object(value: unknown): UnknownRecord {
  return typeof value === "object" && value !== null ? value as UnknownRecord : {};
}

function field(source: UnknownRecord, camel: string, snake = camel): unknown {
  return source[camel] ?? source[snake];
}

function text(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function nullableText(value: unknown): string | null {
  const normalized = text(value).trim();
  return normalized || null;
}

export function normalizeProfile(payload: unknown): CustomerProfile {
  const wrapper = object(payload);
  const source = object(wrapper.profile ?? wrapper.customer ?? payload);
  return {
    displayName: text(field(source, "displayName", "display_name")).trim(),
    hasPhoto: Boolean(field(source, "hasPhoto", "has_photo")),
  };
}

export function normalizeAddress(payload: unknown): Address {
  const source = object(object(payload).address ?? payload);
  return {
    id: text(source.id),
    label: text(source.label),
    line1: text(source.line1),
    area: text(source.area),
    city: text(source.city),
    pincode: text(source.pincode),
    lat: Number(source.lat),
    lng: Number(source.lng),
    deliveryInstructions: nullableText(field(source, "deliveryInstructions", "delivery_instructions")),
    recipientName: nullableText(field(source, "recipientName", "recipient_name")),
    recipientPhone: nullableText(field(source, "recipientPhone", "recipient_phone")),
    isDefault: Boolean(field(source, "isDefault", "is_default")),
  };
}

export function normalizeAddresses(payload: unknown): Address[] {
  const wrapper = object(payload);
  const nestedCustomer = object(wrapper.customer);
  const candidate = Array.isArray(payload)
    ? payload
    : wrapper.items ?? wrapper.addresses ?? nestedCustomer.addresses ?? [];
  if (!Array.isArray(candidate)) return [];
  return candidate
    .map(normalizeAddress)
    .filter((address) => Boolean(address.id));
}

export function emptyAddressDraft(lat: number, lng: number, isDefault = false): AddressDraft {
  return {
    label: "Home",
    line1: "",
    area: "",
    city: "Chennai",
    pincode: "",
    lat,
    lng,
    deliveryInstructions: "",
    recipientName: "",
    recipientPhone: "",
    isDefault,
  };
}

export function addressDraft(address: Address): AddressDraft {
  return {
    label: address.label,
    line1: address.line1,
    area: address.area,
    city: address.city,
    pincode: address.pincode,
    lat: address.lat,
    lng: address.lng,
    deliveryInstructions: address.deliveryInstructions ?? "",
    recipientName: address.recipientName ?? "",
    recipientPhone: address.recipientPhone ?? "",
    isDefault: address.isDefault,
  };
}

export function addressPayload(draft: AddressDraft) {
  return {
    label: draft.label.trim(),
    line1: draft.line1.trim(),
    area: draft.area.trim(),
    city: draft.city.trim(),
    pincode: draft.pincode.trim(),
    lat: draft.lat,
    lng: draft.lng,
    deliveryInstructions: draft.deliveryInstructions.trim() || null,
    recipientName: draft.recipientName.trim() || null,
    recipientPhone: draft.recipientPhone.trim() || null,
    isDefault: draft.isDefault,
  };
}

export function validIndianMobile(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  const local = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(local);
}

export async function getProfile(token: string, signal?: AbortSignal): Promise<CustomerProfile> {
  return normalizeProfile(await api<unknown>("/customer/profile", { token, signal }));
}

export async function getAddresses(token: string, signal?: AbortSignal): Promise<Address[]> {
  return normalizeAddresses(await api<unknown>("/customer/addresses", { token, signal }));
}

export async function getPrivatePhoto(token: string, signal?: AbortSignal): Promise<Blob> {
  return api<Blob>("/customer/profile/photo", { token, signal, responseType: "blob" });
}

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const MAX_PHOTO_SIZE = 512;
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Decodes and redraws a photo, removing metadata and bounding both dimensions. */
export async function resizeProfilePhoto(file: File): Promise<Blob> {
  if (!PHOTO_TYPES.has(file.type)) throw new Error("Choose a JPEG, PNG or WebP photo.");
  if (file.size > MAX_PHOTO_BYTES) throw new Error("Choose a photo smaller than 2 MiB.");

  let bitmap: ImageBitmap | null = null;
  let fallbackUrl: string | null = null;
  try {
    let source: CanvasImageSource;
    let width: number;
    let height: number;
    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(file);
      source = bitmap;
      width = bitmap.width;
      height = bitmap.height;
    } else {
      const image = new Image();
      fallbackUrl = URL.createObjectURL(file);
      image.src = fallbackUrl;
      await image.decode();
      source = image;
      width = image.naturalWidth;
      height = image.naturalHeight;
    }
    if (!width || !height) throw new Error("This photo could not be read.");

    const scale = Math.min(1, MAX_PHOTO_SIZE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Photo resizing is unavailable in this browser.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) throw new Error("This photo could not be resized.");
    if (blob.size > MAX_PHOTO_BYTES) throw new Error("The resized photo is still larger than 2 MiB.");
    return blob;
  } catch (error) {
    if (error instanceof Error && /photo|JPEG|resiz/i.test(error.message)) throw error;
    throw new Error("This photo could not be read. Try another image.");
  } finally {
    bitmap?.close();
    if (fallbackUrl) URL.revokeObjectURL(fallbackUrl);
  }
}
