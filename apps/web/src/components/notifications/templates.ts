import { rupees, statusLabel } from "../../lib/format";
import type { RenderedTemplate, TemplateFn } from "./types";

const str = (params: Record<string, unknown>, key: string): string =>
  typeof params[key] === "string" ? (params[key] as string) : "";

const num = (params: Record<string, unknown>, key: string): number | null =>
  typeof params[key] === "number" ? (params[key] as number) : null;

const orderLink = (params: Record<string, unknown>) => {
  const orderId = str(params, "orderId");
  return orderId ? `/orders/${orderId}` : null;
};

const bidLink = (params: Record<string, unknown>) => {
  const requestId = str(params, "requestId");
  return requestId ? `/bids/${requestId}` : null;
};

/**
 * Realtime event → notification copy, per the gateway event catalog
 * (realtime.gateway.ts emit helpers). `order.*` / `rider.*` / `bid.*` /
 * `pod.*` / `support.*` / `issue.*` / `order.message.created`.
 */
export const TEMPLATES: Record<string, TemplateFn> = {
  "order.created": (p) => ({
    title: "New order",
    body: `Order #${str(p, "orderId").slice(0, 8).toUpperCase()} needs your attention`,
    icon: "receipt",
    priority: "critical",
    category: "order",
    deepLink: orderLink(p),
    haptic: "medium",
  }),
  "order.confirmed": (p) => ({
    title: "Order confirmed",
    body: `Your order #${str(p, "orderId").slice(0, 8).toUpperCase()} is confirmed by the shop`,
    icon: "checkCircle",
    priority: "informational",
    category: "order",
    deepLink: orderLink(p),
  }),
  "order.updated": (p) => ({
    title: "Order update",
    body: `Order #${str(p, "orderId").slice(0, 8).toUpperCase()} is now ${statusLabel(str(p, "status"))}`,
    icon: "orders",
    priority: "critical",
    category: "order",
    deepLink: orderLink(p),
    haptic: "light",
  }),
  "order.picked_up": (p) => ({
    title: "Rider picked up your order",
    body: "Your order is on the way",
    icon: "scooter",
    priority: "informational",
    category: "tracking",
    deepLink: orderLink(p),
  }),
  "order.out_for_delivery": (p) => ({
    title: "Out for delivery",
    body: "Your rider is close — keep the delivery code handy",
    icon: "bolt",
    priority: "critical",
    category: "tracking",
    deepLink: orderLink(p),
    haptic: "medium",
  }),
  "order.delivered": (p) => ({
    title: "Delivered",
    body: "Your order was delivered. Enjoy!",
    icon: "checkCircle",
    priority: "critical",
    category: "order",
    deepLink: orderLink(p),
    haptic: "success",
  }),
  "rider.job.offered": (p) => ({
    title: "New run available",
    body: `${num(p, "itemCount") ?? ""} item(s) · ${num(p, "distanceM") != null ? `${(num(p, "distanceM")! / 1000).toFixed(1)} km` : "nearby"} · payout ${num(p, "payoutPaise") != null ? rupees(num(p, "payoutPaise")) : "—"}`,
    icon: "scooter",
    priority: "critical",
    category: "payout",
    deepLink: orderLink(p),
    haptic: "medium",
  }),
  "rider.job.accepted": (p) => ({
    title: "Rider on the way",
    body: "A rider accepted your order and is heading to the shop",
    icon: "scooter",
    priority: "informational",
    category: "tracking",
    deepLink: orderLink(p),
  }),
  "rider.location.updated": () => ({
    title: "Live location update",
    body: "Your rider moved",
    icon: "pin",
    priority: "informational",
    category: "tracking",
    deepLink: null,
  }),
  "pod.uploaded": (p) => ({
    title: "Proof of delivery",
    body: "Delivery proof was uploaded",
    icon: "camera",
    priority: "informational",
    category: "order",
    deepLink: orderLink(p),
  }),
  "bid.request.created": (p) => ({
    title: "New price request",
    body: `${num(p, "itemCount") ?? ""} item(s) · ${str(p, "mode")} · ${num(p, "distanceM") != null ? `${(num(p, "distanceM")! / 1000).toFixed(1)} km away` : "nearby"}`,
    icon: "bids",
    priority: "critical",
    category: "bid",
    deepLink: bidLink(p),
    haptic: "medium",
  }),
  "bid.request.cancelled": (p) => ({
    title: "Price request cancelled",
    body: "Your request was cancelled",
    icon: "bids",
    priority: "informational",
    category: "bid",
    deepLink: bidLink(p),
  }),
  "bid.offer.created": (p) => ({
    title: "New offer",
    body: `A shop offered ${num(p, "totalPaise") != null ? rupees(num(p, "totalPaise")) : "a price"} on your request`,
    icon: "bids",
    priority: "critical",
    category: "bid",
    deepLink: bidLink(p),
    haptic: "medium",
  }),
  "bid.offer.selected": (p) => ({
    title: "Offer accepted",
    body: "The customer accepted your offer",
    icon: "checkCircle",
    priority: "critical",
    category: "bid",
    deepLink: bidLink(p),
    haptic: "success",
  }),
  "bid.offer.expired": (p) => ({
    title: "Offer expired",
    body: "An offer on your request expired",
    icon: "bids",
    priority: "informational",
    category: "bid",
    deepLink: bidLink(p),
  }),
  "order.message.created": (p) => ({
    title: "New message",
    body: "You have a new message on your order",
    icon: "chat",
    priority: "informational",
    category: "chat",
    deepLink: orderLink(p),
  }),
  "support.ticket.created": (p) => ({
    title: "New support ticket",
    body: str(p, "subject") || "A customer needs help",
    icon: "alert",
    priority: "informational",
    category: "support",
    deepLink: "/help",
  }),
  "support.message.created": (p) => ({
    title: "Support reply",
    body: "There is a new message on your support ticket",
    icon: "chat",
    priority: "informational",
    category: "support",
    deepLink: "/help",
  }),
  "support.ticket.updated": (p) => ({
    title: "Ticket updated",
    body: `Ticket #${str(p, "ticketId").slice(0, 8).toUpperCase()} — ${statusLabel(str(p, "status"))}`,
    icon: "alert",
    priority: "informational",
    category: "support",
    deepLink: "/help",
  }),
  "issue.updated": (p) => ({
    title: "Issue update",
    body: `Your issue is now ${statusLabel(str(p, "status"))}`,
    icon: "shield",
    priority: "informational",
    category: "system",
    deepLink: orderLink(p),
  }),
};

/** Fallback for events without a dedicated template. */
export function renderTemplate(event: string, params: Record<string, unknown>): RenderedTemplate {
  const fn = TEMPLATES[event];
  if (fn) return fn(params);
  return {
    title: "Update",
    body: `New activity: ${event}`,
    icon: "bell",
    priority: "informational",
    category: "system",
    deepLink: null,
  };
}

/** Events this client listens to on the realtime gateway. */
export const LISTENED_EVENTS = Object.keys(TEMPLATES);
