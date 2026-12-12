import { api } from "./api";
import { apiOrigin } from "./config";

export type KycStatus = "DRAFT" | "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED" | string;
export type KycSubjectKind = "riders" | "shops";

export interface KycDocument {
  id: string;
  type: string;
  status: string;
  mimeType: string | null;
  sizeBytes: number | null;
  isTestDocument: boolean;
  rejectionNote: string | null;
  uploadedAt: string | null;
  reviewedAt: string | null;
}

export interface RiderOnboarding {
  id: string;
  name: string;
  vehicleType: string;
  vehicleRegistration: string;
  localAddress: string;
  status: KycStatus;
  reviewNote: string | null;
  submittedAt: string | null;
  documents: KycDocument[];
}

export interface RiderDetailsInput {
  name: string;
  vehicleType: string;
  vehicleRegistration: string;
  localAddress: string;
}

export interface ShopAddress {
  line: string;
  area: string;
  city: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
}

export interface ShopOnboarding {
  id: string;
  name: string;
  ownerName: string;
  description: string;
  phone: string;
  address: ShopAddress;
  status: KycStatus;
  reviewNote: string | null;
  submittedAt: string | null;
  isOpen: boolean;
  isActive: boolean;
  photoUrl: string | null;
  hasPhoto: boolean;
  photoStatus: string;
  photo: KycDocument | null;
}

export interface MerchantOnboarding {
  ownerName: string;
  aadhaar: KycDocument | null;
  shops: ShopOnboarding[];
}

export interface ShopDetailsInput {
  name: string;
  description?: string;
  phone: string;
  addressLine: string;
  area: string;
  city?: string;
  pincode: string;
  lat: number;
  lng: number;
}

export interface KycReviewSubject {
  id: string;
  kind: KycSubjectKind;
  name: string;
  ownerName: string;
  phone: string;
  status: KycStatus;
  reviewNote: string | null;
  submittedAt: string | null;
  vehicleType: string;
  vehicleRegistration: string;
  localAddress: string;
  address: ShopAddress | null;
  documents: KycDocument[];
}

export interface KycAuditEntry {
  id: string;
  action: string;
  note: string | null;
  createdAt: string | null;
  actor: string;
  subjectType: string;
  subjectId: string;
}

export const RIDER_DOCUMENT_TYPES = ["driving-licence", "rc-book", "address-proof", "aadhaar"] as const;
export type RiderDocumentType = (typeof RIDER_DOCUMENT_TYPES)[number];

const DOCUMENT_LABELS: Record<string, string> = {
  DRIVING_LICENCE: "Driving licence",
  RC_BOOK: "Vehicle RC book",
  ADDRESS_PROOF: "Address proof",
  AADHAAR: "Aadhaar (test document)",
  SHOP_PHOTO: "Shop photo",
};

export function documentLabel(type: string): string {
  const normalized = normalizeDocumentType(type);
  return DOCUMENT_LABELS[normalized] ?? humanize(normalized);
}

export function normalizeDocumentType(type: string): string {
  return type.trim().replace(/[-\s]+/g, "_").toUpperCase();
}

export function documentTypePath(type: string): string {
  return normalizeDocumentType(type).toLowerCase().replace(/_/g, "-");
}

export function kycStatusLabel(status: string): string {
  const normalized = status.toUpperCase();
  const labels: Record<string, string> = {
    DRAFT: "Not submitted",
    PENDING: "Pending review",
    APPROVED: "Approved",
    REJECTED: "Needs changes",
    SUSPENDED: "Suspended",
    CURRENT: "Uploaded",
    MISSING: "Required",
    SUPERSEDED: "Replaced",
    PENDING_REVIEW: "Pending review",
  };
  return labels[normalized] ?? humanize(normalized);
}

function humanize(value: string): string {
  return value.toLowerCase().replace(/_/g, " ").replace(/^\w/, (letter) => letter.toUpperCase());
}

type UnknownRecord = Record<string, unknown>;

function object(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : null;
}

function values(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  const record = object(value);
  return record ? Object.values(record) : [];
}

function first(source: UnknownRecord, ...keys: string[]): unknown {
  for (const key of keys) {
    if (source[key] !== undefined && source[key] !== null) return source[key];
  }
  return undefined;
}

function stringValue(value: unknown, fallback = ""): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : fallback;
}

function nullableString(value: unknown): string | null {
  const normalized = stringValue(value).trim();
  return normalized || null;
}

function numberValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function booleanValue(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === 1 || value === "1") return true;
  if (value === "false" || value === 0 || value === "0") return false;
  return fallback;
}

function statusValue(value: unknown, fallback = "DRAFT"): string {
  return stringValue(value, fallback).trim().toUpperCase() || fallback;
}

function nested(source: UnknownRecord, ...keys: string[]): UnknownRecord | null {
  for (const key of keys) {
    const value = object(source[key]);
    if (value) return value;
  }
  return null;
}

export function normalizeKycDocument(value: unknown): KycDocument | null {
  const source = object(value);
  if (!source) return null;
  const type = normalizeDocumentType(stringValue(first(source, "type", "documentType", "document_type", "kind")));
  const id = stringValue(first(source, "id", "documentId", "document_id"));
  if (!id && !type) return null;
  return {
    id,
    type,
    status: statusValue(first(source, "status", "reviewStatus", "review_status", "state"), "CURRENT"),
    mimeType: nullableString(first(source, "mimeType", "mime_type", "mime", "contentType", "content_type")),
    sizeBytes: numberValue(first(source, "sizeBytes", "size_bytes", "plaintextSize", "plaintext_size", "size")),
    isTestDocument: booleanValue(first(source, "isTestDocument", "is_test_document", "isTest", "is_test", "testDocument", "test_document")),
    rejectionNote: nullableString(first(source, "rejectionNote", "rejection_note", "reviewNote", "review_note", "note")),
    uploadedAt: nullableString(first(source, "uploadedAt", "uploaded_at", "createdAt", "created_at")),
    reviewedAt: nullableString(first(source, "reviewedAt", "reviewed_at", "updatedAt", "updated_at")),
  };
}

function normalizeDocumentList(value: unknown): KycDocument[] {
  const record = object(value);
  const looksLikeDocument = record && first(record, "id", "documentId", "document_id", "type", "documentType", "document_type") !== undefined;
  return (looksLikeDocument ? [value] : values(value))
    .map(normalizeKycDocument)
    .filter((document): document is KycDocument => Boolean(document));
}

function uniqueDocuments(documents: KycDocument[]): KycDocument[] {
  const seen = new Set<string>();
  return documents.filter((document) => {
    const key = document.id ? `id:${document.id}` : `type:${document.type}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function normalizeRiderOnboarding(value: unknown): RiderOnboarding {
  const outer = object(value) ?? {};
  const source = nested(outer, "rider", "onboarding", "profile", "data") ?? outer;
  const documents = normalizeDocumentList(
    first(source, "documents", "kycDocuments", "kyc_documents") ??
      first(outer, "documents", "kycDocuments", "kyc_documents") ??
      [],
  );
  return {
    id: stringValue(first(source, "id", "riderId", "rider_id", "userId", "user_id")),
    name: stringValue(first(source, "name", "displayName", "display_name", "fullName", "full_name")),
    vehicleType: stringValue(first(source, "vehicleType", "vehicle_type")),
    vehicleRegistration: stringValue(
      first(source, "vehicleRegistration", "vehicle_registration", "registrationNumber", "registration_number"),
    ),
    localAddress: stringValue(first(source, "localAddress", "local_address", "address")),
    status: statusValue(first(source, "kycStatus", "kyc_status", "status", "reviewStatus", "review_status")),
    reviewNote: nullableString(first(source, "reviewNote", "review_note", "rejectionNote", "rejection_note", "note")),
    submittedAt: nullableString(first(source, "submittedAt", "submitted_at")),
    documents,
  };
}

function normalizeAddress(source: UnknownRecord): ShopAddress {
  const address = nested(source, "address", "location") ?? {};
  return {
    line: stringValue(
      first(address, "line", "line1", "addressLine", "address_line") ??
        first(source, "addressLine", "address_line", "localAddress", "local_address"),
    ),
    area: stringValue(first(address, "area", "neighbourhood", "neighborhood") ?? first(source, "area")),
    city: stringValue(first(address, "city") ?? first(source, "city"), "Chennai"),
    pincode: stringValue(first(address, "pincode", "pin", "postalCode", "postal_code") ?? first(source, "pincode")),
    lat: numberValue(first(address, "lat", "latitude") ?? first(source, "lat", "latitude")),
    lng: numberValue(first(address, "lng", "lon", "longitude") ?? first(source, "lng", "lon", "longitude")),
  };
}

export function normalizeShopOnboarding(value: unknown): ShopOnboarding {
  const outer = object(value) ?? {};
  const source = nested(outer, "shop", "onboarding", "data") ?? outer;
  const documents = normalizeDocumentList(
    first(source, "documents", "kycDocuments", "kyc_documents") ??
      first(outer, "documents", "kycDocuments", "kyc_documents") ??
      [],
  );
  const photoValue = first(source, "photo", "shopPhoto", "shop_photo") ?? first(outer, "photo", "shopPhoto", "shop_photo");
  const photo = normalizeKycDocument(photoValue) ?? documents.find((document) => document.type === "SHOP_PHOTO") ?? null;
  const explicitHasPhoto = first(source, "hasPhoto", "has_photo", "photoUploaded", "photo_uploaded");
  const photoStatus = statusValue(
    first(source, "photoStatus", "photo_status", "photoReviewStatus", "photo_review_status") ?? photo?.status,
    photo || explicitHasPhoto !== undefined || first(source, "photoUrl", "photo_url") ? "CURRENT" : "MISSING",
  );
  return {
    id: stringValue(first(source, "id", "shopId", "shop_id")),
    name: stringValue(first(source, "name", "shopName", "shop_name")),
    ownerName: stringValue(first(source, "ownerName", "owner_name")),
    description: stringValue(first(source, "description")),
    phone: stringValue(first(source, "phone", "shopPhone", "shop_phone")),
    address: normalizeAddress(source),
    status: statusValue(first(source, "kycStatus", "kyc_status", "status", "reviewStatus", "review_status")),
    reviewNote: nullableString(first(source, "reviewNote", "review_note", "rejectionNote", "rejection_note", "note")),
    submittedAt: nullableString(first(source, "submittedAt", "submitted_at")),
    isOpen: booleanValue(first(source, "isOpen", "is_open")),
    isActive: booleanValue(first(source, "isActive", "is_active"), true),
    photoUrl: nullableString(first(source, "photoUrl", "photo_url")),
    hasPhoto: explicitHasPhoto === undefined ? photoStatus !== "MISSING" : booleanValue(explicitHasPhoto),
    photoStatus,
    photo: photo ? { ...photo, type: "SHOP_PHOTO", status: photoStatus } : null,
  };
}

export function normalizeMerchantOnboarding(value: unknown): MerchantOnboarding {
  const outer = object(value) ?? {};
  const profile = nested(outer, "merchant", "owner", "profile", "onboarding", "data") ?? outer;
  const allDocuments = uniqueDocuments([
    ...normalizeDocumentList(first(profile, "documents", "kycDocuments", "kyc_documents") ?? []),
    ...normalizeDocumentList(first(outer, "documents", "kycDocuments", "kyc_documents") ?? []),
  ]);
  const aadhaarValue = first(profile, "aadhaar", "aadhaarDocument", "aadhaar_document") ??
    first(outer, "aadhaar", "aadhaarDocument", "aadhaar_document");
  const aadhaar = normalizeKycDocument(aadhaarValue) ?? normalizeDocumentList(aadhaarValue)[0] ?? allDocuments.find((document) => document.type === "AADHAAR") ?? null;
  const shopValues = first(outer, "shops", "items") ?? first(profile, "shops", "items") ?? [];
  return {
    ownerName: stringValue(first(profile, "ownerName", "owner_name", "name") ?? first(outer, "ownerName", "owner_name")),
    aadhaar: aadhaar ? { ...aadhaar, type: "AADHAAR" } : null,
    shops: values(shopValues).map(normalizeShopOnboarding).filter((shop) => Boolean(shop.id)),
  };
}

export function normalizeAdminSubject(value: unknown, kind: KycSubjectKind): KycReviewSubject {
  const outer = object(value) ?? {};
  const source = nested(outer, kind === "riders" ? "rider" : "shop", "application", "subject", "data") ?? outer;
  const user = nested(source, "user", "applicant") ?? {};
  const documents = uniqueDocuments([
    ...normalizeDocumentList(first(source, "documents", "kycDocuments", "kyc_documents") ?? []),
    ...normalizeDocumentList(first(outer, "documents", "kycDocuments", "kyc_documents") ?? []),
    ...normalizeDocumentList(first(source, "ownerDocuments", "owner_documents", "merchantDocuments", "merchant_documents") ?? []),
    ...normalizeDocumentList(first(outer, "ownerDocuments", "owner_documents", "merchantDocuments", "merchant_documents") ?? []),
    ...normalizeDocumentList(first(source, "photo", "shopPhoto", "shop_photo") ?? []),
    ...normalizeDocumentList(first(outer, "photo", "shopPhoto", "shop_photo") ?? []),
    ...normalizeDocumentList(first(source, "aadhaar", "aadhaarDocument", "aadhaar_document") ?? []),
    ...normalizeDocumentList(first(outer, "aadhaar", "aadhaarDocument", "aadhaar_document") ?? []),
  ]);
  const address = kind === "shops" ? normalizeAddress(source) : null;
  return {
    id: stringValue(first(source, "id", "userId", "user_id", kind === "riders" ? "riderId" : "shopId", kind === "riders" ? "rider_id" : "shop_id")),
    kind,
    name: stringValue(
      first(source, "name", "displayName", "display_name", "shopName", "shop_name", "fullName", "full_name") ?? first(user, "name", "fullName", "full_name"),
      kind === "riders" ? "Rider" : "Shop",
    ),
    ownerName: stringValue(first(source, "ownerName", "owner_name") ?? first(outer, "ownerName", "owner_name")),
    phone: stringValue(first(source, "phone") ?? first(user, "phone")),
    status: statusValue(first(source, "kycStatus", "kyc_status", "status", "reviewStatus", "review_status")),
    reviewNote: nullableString(first(source, "reviewNote", "review_note", "rejectionNote", "rejection_note", "note")),
    submittedAt: nullableString(first(source, "submittedAt", "submitted_at", "createdAt", "created_at")),
    vehicleType: stringValue(first(source, "vehicleType", "vehicle_type")),
    vehicleRegistration: stringValue(first(source, "vehicleRegistration", "vehicle_registration")),
    localAddress: stringValue(first(source, "localAddress", "local_address", "address")),
    address,
    documents,
  };
}

export function normalizeAdminQueue(value: unknown, kind: KycSubjectKind): KycReviewSubject[] {
  const outer = object(value);
  const list = Array.isArray(value) ? value : values(first(outer ?? {}, "items", "riders", "shops", "results") ?? []);
  return list.map((entry) => normalizeAdminSubject(entry, kind)).filter((subject) => Boolean(subject.id));
}

export function normalizeAudit(value: unknown): KycAuditEntry[] {
  const outer = object(value);
  const list = Array.isArray(value) ? value : values(first(outer ?? {}, "items", "audit", "logs", "auditLogs", "audit_logs") ?? []);
  return list.map((entry, index) => {
    const source = object(entry) ?? {};
    const actorRecord = nested(source, "actor", "admin") ?? {};
    const payload = nested(source, "payload") ?? {};
    return {
      id: stringValue(first(source, "id", "auditId", "audit_id"), `${index}`),
      action: stringValue(first(source, "action", "event", "decision", "type"), "REVIEWED").toUpperCase(),
      note: nullableString(first(source, "note", "reviewNote", "review_note", "rejectionNote", "rejection_note") ?? first(payload, "note", "reviewNote", "review_note")),
      createdAt: nullableString(first(source, "createdAt", "created_at", "timestamp")),
      actor: stringValue(first(actorRecord, "name", "id") ?? first(source, "actorName", "actor_name", "actorId", "actor_id", "adminId", "admin_id"), "Admin"),
      subjectType: stringValue(first(source, "subjectType", "subject_type", "entity")).toUpperCase(),
      subjectId: stringValue(first(source, "subjectId", "subject_id", "entityId", "entity_id")),
    };
  });
}

export function isCurrentDocument(document: KycDocument | null | undefined): boolean {
  return Boolean(document && !["REJECTED", "SUPERSEDED", "MISSING"].includes(document.status.toUpperCase()));
}

export function resolvePhotoUrl(photoUrl: string | null | undefined): string | null {
  if (!photoUrl) return null;
  if (/^https?:\/\//i.test(photoUrl) || photoUrl.startsWith("blob:")) return photoUrl;
  const origin = apiOrigin();
  if (photoUrl.startsWith("/")) return `${origin}${photoUrl}`;
  if (photoUrl.startsWith("api/")) return `${origin}/${photoUrl}`;
  return `${origin}/api/v1/${photoUrl.replace(/^\/+/, "")}`;
}

export async function getRiderOnboarding(token: string, signal?: AbortSignal): Promise<RiderOnboarding> {
  return normalizeRiderOnboarding(await api<unknown>("/rider/onboarding", { token, signal }));
}

export async function saveRiderDetails(token: string, details: RiderDetailsInput): Promise<void> {
  await api("/rider/onboarding", {
    method: "PATCH",
    token,
    body: {
      displayName: details.name,
      vehicleType: details.vehicleType,
      vehicleRegistration: details.vehicleRegistration,
      localAddress: details.localAddress,
    },
  });
}

function uploadBody(file: File): FormData {
  const body = new FormData();
  body.append("document", file);
  body.append("testDocument", "true");
  return body;
}

export async function uploadRiderDocument(token: string, type: RiderDocumentType, file: File): Promise<void> {
  await api(`/rider/onboarding/documents/${type}`, { method: "PUT", token, body: uploadBody(file) });
}

export async function submitRiderOnboarding(token: string): Promise<void> {
  await api("/rider/onboarding/submit", { method: "POST", token });
}

export async function getMerchantOnboarding(token: string, signal?: AbortSignal): Promise<MerchantOnboarding> {
  const [response, shopResponse] = await Promise.all([
    api<unknown>("/merchant/onboarding", { token, signal }),
    api<unknown>("/merchant/shops", { token, signal }).catch((error: unknown) => {
      if (signal?.aborted) throw error;
      return null;
    }),
  ]);
  const normalized = normalizeMerchantOnboarding(response);
  if (normalized.shops.length === 0 && shopResponse) {
    const outer = object(shopResponse);
    const shops = Array.isArray(shopResponse) ? shopResponse : values(first(outer ?? {}, "items", "shops") ?? []);
    normalized.shops = shops.map(normalizeShopOnboarding).filter((shop) => Boolean(shop.id));
  }
  return normalized;
}

export async function saveMerchantOwner(token: string, ownerName: string): Promise<void> {
  await api("/merchant/owner", { method: "PATCH", token, body: { ownerName } });
}

export async function uploadMerchantAadhaar(token: string, file: File): Promise<void> {
  await api("/merchant/onboarding/aadhaar", { method: "PUT", token, body: uploadBody(file) });
}

export async function saveMerchantShop(token: string, details: ShopDetailsInput, shopId?: string): Promise<ShopOnboarding> {
  const response = await api<unknown>(shopId ? `/merchant/shops/${shopId}` : "/merchant/shop", {
    method: shopId ? "PATCH" : "POST",
    token,
    body: details,
  });
  return normalizeShopOnboarding(response);
}

export async function uploadMerchantShopPhoto(token: string, shopId: string, file: File): Promise<void> {
  await api(`/merchant/shops/${shopId}/photo`, { method: "PUT", token, body: uploadBody(file) });
}

export async function submitMerchantShop(token: string, shopId: string): Promise<void> {
  await api(`/merchant/shops/${shopId}/submit`, { method: "POST", token });
}

export async function getMerchantShopPhoto(token: string, shopId: string, signal?: AbortSignal): Promise<Blob> {
  return api<Blob>(`/merchant/shops/${shopId}/photo`, { token, signal, responseType: "blob" });
}

export async function getAdminQueue(token: string, kind: KycSubjectKind, status: string, signal?: AbortSignal): Promise<KycReviewSubject[]> {
  const query = status && status !== "ALL" ? `?status=${encodeURIComponent(status)}` : "";
  return normalizeAdminQueue(await api<unknown>(`/admin/kyc/${kind}${query}`, { token, signal }), kind);
}

export async function getAdminSubject(token: string, kind: KycSubjectKind, id: string, signal?: AbortSignal): Promise<KycReviewSubject> {
  return normalizeAdminSubject(await api<unknown>(`/admin/kyc/${kind}/${id}`, { token, signal }), kind);
}

export async function getAdminAudit(token: string, kind: KycSubjectKind, id: string, signal?: AbortSignal): Promise<KycAuditEntry[]> {
  const subjectType = kind === "riders" ? "RIDER" : "SHOP";
  const query = `?subjectType=${subjectType}&subjectId=${encodeURIComponent(id)}`;
  return normalizeAudit(await api<unknown>(`/admin/kyc/audit${query}`, { token, signal }));
}

export async function reviewAdminDocument(
  token: string,
  documentId: string,
  status: "APPROVED" | "REJECTED",
  note: string,
): Promise<void> {
  await api(`/admin/kyc/documents/${documentId}`, {
    method: "PATCH",
    token,
    body: { status, ...(note.trim() ? { note: note.trim() } : {}) },
  });
}

export async function reviewAdminSubject(
  token: string,
  kind: KycSubjectKind,
  subjectId: string,
  status: "APPROVED" | "REJECTED" | "SUSPENDED",
  note: string,
): Promise<void> {
  await api(`/admin/kyc/${kind}/${subjectId}`, {
    method: "PATCH",
    token,
    body: { status, ...(note.trim() ? { note: note.trim() } : {}) },
  });
}

export async function getAdminDocumentContent(token: string, documentId: string, signal?: AbortSignal): Promise<Blob> {
  return api<Blob>(`/admin/kyc/documents/${documentId}/content`, { token, signal, responseType: "blob" });
}

export async function getAdminShopPhoto(token: string, shopId: string, signal?: AbortSignal): Promise<Blob> {
  return api<Blob>(`/admin/kyc/shops/${shopId}/photo`, { token, signal, responseType: "blob" });
}
