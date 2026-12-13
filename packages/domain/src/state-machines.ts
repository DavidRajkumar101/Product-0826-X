export type Role = "CUSTOMER" | "MERCHANT" | "RIDER" | "ADMIN" | "SYSTEM";

export const REQUEST_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "VALIDATING",
  "SHOPS_NOTIFIED",
  "OFFERS_RECEIVED",
  "SELECTION_PENDING",
  "SELECTED",
  "EXPIRED",
  "CANCELLED",
  "FAILED",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const OFFER_STATUSES = [
  "SUBMITTED",
  "ACCEPTED_AT_TARGET",
  "COUNTERED",
  "REJECTED",
  "WITHDRAWN",
  "EXPIRED",
  "SELECTED",
  "INVALIDATED",
] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

export const ORDER_STATUSES = [
  "PENDING_CONFIRMATION",
  "AWAITING_PAYMENT",
  "CONFIRMED",
  "SHOP_ACCEPTED",
  "PREPARING",
  "READY_FOR_PICKUP",
  "RIDER_ASSIGNED",
  "PICKED_UP",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "COMPLETED",
  "CANCELLATION_REQUESTED",
  "CANCELLED",
  "REFUND_PENDING",
  "REFUNDED",
  "DISPUTED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const DELIVERY_STATUSES = [
  "CREATED",
  "DISPATCHING",
  "OFFERED",
  "ACCEPTED",
  "HEADING_TO_SHOP",
  "ARRIVED_AT_SHOP",
  "PICKED_UP",
  "HEADING_TO_CUSTOMER",
  "ARRIVED_AT_CUSTOMER",
  "DELIVERED",
  "FAILED",
  "REALLOCATION_PENDING",
  "CANCELLED",
] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export interface Transition<S extends string> {
  from: S;
  to: S;
  actors: Role[];
}

export const REQUEST_TRANSITIONS: Transition<RequestStatus>[] = [
  { from: "DRAFT", to: "SUBMITTED", actors: ["CUSTOMER"] },
  { from: "SUBMITTED", to: "VALIDATING", actors: ["SYSTEM"] },
  { from: "VALIDATING", to: "SHOPS_NOTIFIED", actors: ["SYSTEM"] },
  { from: "VALIDATING", to: "FAILED", actors: ["SYSTEM"] },
  { from: "SHOPS_NOTIFIED", to: "OFFERS_RECEIVED", actors: ["SYSTEM"] },
  { from: "OFFERS_RECEIVED", to: "SELECTION_PENDING", actors: ["SYSTEM"] },
  { from: "SELECTION_PENDING", to: "SELECTED", actors: ["CUSTOMER"] },
  { from: "SHOPS_NOTIFIED", to: "EXPIRED", actors: ["SYSTEM", "ADMIN"] },
  { from: "OFFERS_RECEIVED", to: "EXPIRED", actors: ["SYSTEM", "ADMIN"] },
  { from: "SELECTION_PENDING", to: "EXPIRED", actors: ["SYSTEM", "ADMIN"] },
  { from: "OFFERS_RECEIVED", to: "CANCELLED", actors: ["CUSTOMER", "ADMIN"] },
  { from: "DRAFT", to: "CANCELLED", actors: ["CUSTOMER"] },
  { from: "SUBMITTED", to: "CANCELLED", actors: ["CUSTOMER", "ADMIN"] },
  { from: "SHOPS_NOTIFIED", to: "CANCELLED", actors: ["CUSTOMER", "ADMIN"] },
  { from: "SELECTION_PENDING", to: "CANCELLED", actors: ["CUSTOMER", "ADMIN"] },
];

export const OFFER_TRANSITIONS: Transition<OfferStatus>[] = [
  { from: "SUBMITTED", to: "ACCEPTED_AT_TARGET", actors: ["MERCHANT"] },
  { from: "SUBMITTED", to: "COUNTERED", actors: ["MERCHANT"] },
  { from: "SUBMITTED", to: "REJECTED", actors: ["MERCHANT"] },
  { from: "SUBMITTED", to: "WITHDRAWN", actors: ["MERCHANT"] },
  { from: "SUBMITTED", to: "EXPIRED", actors: ["SYSTEM"] },
  { from: "ACCEPTED_AT_TARGET", to: "SELECTED", actors: ["CUSTOMER"] },
  { from: "COUNTERED", to: "SELECTED", actors: ["CUSTOMER"] },
  { from: "ACCEPTED_AT_TARGET", to: "EXPIRED", actors: ["SYSTEM"] },
  { from: "COUNTERED", to: "EXPIRED", actors: ["SYSTEM"] },
  { from: "ACCEPTED_AT_TARGET", to: "INVALIDATED", actors: ["SYSTEM"] },
  { from: "COUNTERED", to: "INVALIDATED", actors: ["SYSTEM"] },
  { from: "SELECTED", to: "INVALIDATED", actors: ["SYSTEM"] },
];

export const ORDER_TRANSITIONS: Transition<OrderStatus>[] = [
  { from: "PENDING_CONFIRMATION", to: "AWAITING_PAYMENT", actors: ["SYSTEM"] },
  { from: "PENDING_CONFIRMATION", to: "CONFIRMED", actors: ["SYSTEM"] },
  { from: "AWAITING_PAYMENT", to: "CONFIRMED", actors: ["SYSTEM"] },
  { from: "AWAITING_PAYMENT", to: "CANCELLED", actors: ["CUSTOMER", "SYSTEM", "ADMIN"] },
  { from: "CONFIRMED", to: "SHOP_ACCEPTED", actors: ["MERCHANT"] },
  { from: "CONFIRMED", to: "CANCELLED", actors: ["MERCHANT", "ADMIN"] },
  { from: "SHOP_ACCEPTED", to: "PREPARING", actors: ["MERCHANT"] },
  { from: "PREPARING", to: "READY_FOR_PICKUP", actors: ["MERCHANT"] },
  { from: "READY_FOR_PICKUP", to: "RIDER_ASSIGNED", actors: ["SYSTEM"] },
  { from: "RIDER_ASSIGNED", to: "PICKED_UP", actors: ["RIDER"] },
  { from: "PICKED_UP", to: "OUT_FOR_DELIVERY", actors: ["RIDER", "SYSTEM"] },
  { from: "OUT_FOR_DELIVERY", to: "DELIVERED", actors: ["RIDER"] },
  { from: "DELIVERED", to: "COMPLETED", actors: ["SYSTEM"] },
  { from: "CANCELLATION_REQUESTED", to: "CANCELLED", actors: ["ADMIN", "SYSTEM", "MERCHANT"] },
  { from: "PENDING_CONFIRMATION", to: "CANCELLATION_REQUESTED", actors: ["CUSTOMER"] },
  { from: "AWAITING_PAYMENT", to: "CANCELLATION_REQUESTED", actors: ["CUSTOMER"] },
  { from: "CONFIRMED", to: "CANCELLATION_REQUESTED", actors: ["CUSTOMER"] },
  { from: "SHOP_ACCEPTED", to: "CANCELLATION_REQUESTED", actors: ["CUSTOMER"] },
  { from: "PREPARING", to: "CANCELLATION_REQUESTED", actors: ["CUSTOMER"] },
  // Late cancellation (e.g. rider no-show) is an admin decision once the order
  // is on the road; the customer can still open an issue afterwards.
  { from: "READY_FOR_PICKUP", to: "CANCELLATION_REQUESTED", actors: ["ADMIN"] },
  { from: "RIDER_ASSIGNED", to: "CANCELLATION_REQUESTED", actors: ["ADMIN"] },
  { from: "PICKED_UP", to: "CANCELLATION_REQUESTED", actors: ["ADMIN"] },
  { from: "OUT_FOR_DELIVERY", to: "CANCELLATION_REQUESTED", actors: ["ADMIN"] },
  { from: "CANCELLED", to: "REFUND_PENDING", actors: ["SYSTEM", "ADMIN"] },
  { from: "REFUND_PENDING", to: "REFUNDED", actors: ["SYSTEM", "ADMIN"] },
  { from: "DELIVERED", to: "DISPUTED", actors: ["CUSTOMER"] },
  { from: "COMPLETED", to: "DISPUTED", actors: ["CUSTOMER"] },
  { from: "DISPUTED", to: "REFUND_PENDING", actors: ["ADMIN"] },
  { from: "DISPUTED", to: "COMPLETED", actors: ["ADMIN"] },
];

export const DELIVERY_TRANSITIONS: Transition<DeliveryStatus>[] = [
  { from: "CREATED", to: "DISPATCHING", actors: ["SYSTEM"] },
  { from: "DISPATCHING", to: "OFFERED", actors: ["SYSTEM"] },
  { from: "OFFERED", to: "ACCEPTED", actors: ["RIDER"] },
  // acceptJob claims straight to HEADING_TO_SHOP (the rider is en route).
  { from: "OFFERED", to: "HEADING_TO_SHOP", actors: ["RIDER"] },
  { from: "OFFERED", to: "REALLOCATION_PENDING", actors: ["SYSTEM"] },
  { from: "OFFERED", to: "CANCELLED", actors: ["SYSTEM", "ADMIN"] },
  { from: "ACCEPTED", to: "HEADING_TO_SHOP", actors: ["RIDER"] },
  { from: "HEADING_TO_SHOP", to: "ARRIVED_AT_SHOP", actors: ["RIDER"] },
  { from: "HEADING_TO_SHOP", to: "PICKED_UP", actors: ["RIDER"] },
  { from: "ACCEPTED", to: "PICKED_UP", actors: ["RIDER"] },
  { from: "ARRIVED_AT_SHOP", to: "PICKED_UP", actors: ["RIDER"] },
  { from: "PICKED_UP", to: "HEADING_TO_CUSTOMER", actors: ["RIDER"] },
  { from: "HEADING_TO_CUSTOMER", to: "ARRIVED_AT_CUSTOMER", actors: ["RIDER"] },
  { from: "ARRIVED_AT_CUSTOMER", to: "DELIVERED", actors: ["RIDER"] },
  { from: "ARRIVED_AT_CUSTOMER", to: "FAILED", actors: ["RIDER", "ADMIN"] },
  { from: "HEADING_TO_CUSTOMER", to: "FAILED", actors: ["RIDER", "ADMIN"] },
  { from: "FAILED", to: "REALLOCATION_PENDING", actors: ["ADMIN", "SYSTEM"] },
  { from: "REALLOCATION_PENDING", to: "DISPATCHING", actors: ["SYSTEM", "ADMIN"] },
  { from: "ACCEPTED", to: "REALLOCATION_PENDING", actors: ["RIDER", "ADMIN", "SYSTEM"] },
];

/**
 * Job statuses after a rider has accepted: the order's customer and shop
 * owner may see the rider's live coordinates for these. Earlier statuses
 * (OFFERED, ACCEPTED, …) and terminal ones never expose live location.
 */
export const LIVE_TRACKING_JOB_STATUSES = [
  "HEADING_TO_SHOP",
  "ARRIVED_AT_SHOP",
  "PICKED_UP",
  "HEADING_TO_CUSTOMER",
  "ARRIVED_AT_CUSTOMER",
] as const;

export function canSeeRiderLiveLocation(jobStatus: string): boolean {
  return (LIVE_TRACKING_JOB_STATUSES as readonly string[]).includes(jobStatus);
}

/** Statuses that mean a rider is occupied and therefore not "available". */
export const BUSY_DELIVERY_STATUSES = ["ACCEPTED", ...LIVE_TRACKING_JOB_STATUSES] as const;

export function isRiderBusyStatus(jobStatus: string): boolean {
  return (BUSY_DELIVERY_STATUSES as readonly string[]).includes(jobStatus);
}

/** Issue (report-a-problem) lifecycle — server-decided. */
export const ISSUE_TYPES = ["DAMAGED", "MISSING", "LATE", "WRONG_ITEM", "OTHER"] as const;

export const ISSUE_STATUSES = ["OPEN", "ACKNOWLEDGED", "RESOLVED", "REJECTED"] as const;

const ISSUE_TRANSITIONS: Record<string, readonly string[]> = {
  OPEN: ["ACKNOWLEDGED", "RESOLVED", "REJECTED"],
  ACKNOWLEDGED: ["RESOLVED", "REJECTED"],
  RESOLVED: [],
  REJECTED: [],
};

export function canTransitionIssue(from: string, to: string): boolean {
  return (ISSUE_TRANSITIONS[from] ?? []).includes(to);
}

/** Orders a customer/rider may open an issue on. */
export function canOpenIssue(orderStatus: string): boolean {
  return ["DELIVERED", "COMPLETED", "CANCELLED"].includes(orderStatus);
}

/** POD photo may be captured on the customer-bound leg, at the door at the latest. */
export function canUploadPod(jobStatus: string): boolean {
  return jobStatus === "HEADING_TO_CUSTOMER" || jobStatus === "ARRIVED_AT_CUSTOMER";
}

export type Machine = "request" | "offer" | "order" | "delivery";

const MACHINES: Record<Machine, Transition<string>[]> = {
  request: REQUEST_TRANSITIONS as Transition<string>[],
  offer: OFFER_TRANSITIONS as Transition<string>[],
  order: ORDER_TRANSITIONS as Transition<string>[],
  delivery: DELIVERY_TRANSITIONS as Transition<string>[],
};

export function canTransition(machine: Machine, from: string, to: string): boolean {
  return MACHINES[machine].some((transition) => transition.from === from && transition.to === to);
}

/** Roles permitted to perform this transition. Empty means the move is not legal. */
export function transitionActors(machine: Machine, from: string, to: string): Role[] {
  const match = MACHINES[machine].find((transition) => transition.from === from && transition.to === to);
  return match ? [...match.actors] : [];
}

export function nextStatuses(machine: Machine, from: string): string[] {
  return MACHINES[machine].filter((transition) => transition.from === from).map((transition) => transition.to);
}

export function isTerminal(machine: Machine, status: string): boolean {
  return nextStatuses(machine, status).length === 0;
}

/**
 * Server-side authority check. Clients propose a transition; this decides
 * whether the caller's role may perform it.
 */
export function assertTransition(machine: Machine, from: string, to: string, actor: Role): void {
  const actors = transitionActors(machine, from, to);
  if (actors.length === 0) {
    throw new Error(`illegal ${machine} transition ${from} -> ${to}`);
  }
  if (!actors.includes(actor)) {
    throw new Error(`${actor} may not move ${machine} ${from} -> ${to}`);
  }
}
