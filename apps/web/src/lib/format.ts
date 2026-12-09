export function rupees(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || Number.isNaN(paise)) return "—";
  const value = paise / 100;
  return value % 1 === 0
    ? `₹${value.toLocaleString("en-IN")}`
    : `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function compactRupees(paise: number | null | undefined): string {
  if (!paise) return "₹0";
  const value = paise / 100;
  if (value >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
  if (value >= 1000) return `₹${(value / 1000).toFixed(1)}k`;
  return rupees(paise);
}

export function metres(value: number | null | undefined): string {
  if (value === null || value === undefined) return "";
  return value < 1000 ? `${Math.round(value)} m` : `${(value / 1000).toFixed(1)} km`;
}

export function minutes(value: number | null | undefined): string {
  if (!value) return "";
  return value < 60 ? `${value} min` : `${Math.floor(value / 60)}h ${value % 60}m`;
}

export function timeAgo(iso: string | number | Date): string {
  const then = new Date(iso).getTime();
  const seconds = Math.max(1, Math.round((Date.now() - then) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export function clockTime(iso: string | number | Date): string {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

export function countdown(expiresAt: string | number | Date): number {
  return Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 1000));
}

export function productName(name: string, brand: string | null | undefined): string {
  if (!brand) return name;
  return name.toLowerCase().startsWith(brand.toLowerCase()) ? name : `${brand} ${name}`;
}

export const STATUS_LABELS: Record<string, string> = {
  AWAITING_PAYMENT: "Awaiting payment",
  CONFIRMED: "Confirmed",
  SHOP_ACCEPTED: "Shop accepted",
  PREPARING: "Preparing",
  READY_FOR_PICKUP: "Ready for pickup",
  RIDER_ASSIGNED: "Rider assigned",
  PICKED_UP: "Picked up",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  CANCELLATION_REQUESTED: "Cancellation requested",
  SUBMITTED: "Open",
  SHOPS_NOTIFIED: "Sent to shops",
  OFFERS_RECEIVED: "Offers received",
  SELECTION_PENDING: "Choose an offer",
  SELECTED: "Selected",
  EXPIRED: "Expired",
  ACCEPTED_AT_TARGET: "At your price",
  COUNTERED: "Counter offer",
  INVALIDATED: "Closed",
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status.replaceAll("_", " ").toLowerCase();
}
