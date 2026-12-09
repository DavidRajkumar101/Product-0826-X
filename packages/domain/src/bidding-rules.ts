import { Paise } from "./money";

export type PurchaseMode = "FIXED" | "BID" | "QUOTE";

export interface RequestItemInput {
  productId: string;
  quantity: number;
  /** Required for BID, forbidden for QUOTE, ignored for FIXED. */
  targetUnitPricePaise?: Paise;
}

export interface RequestInput {
  mode: PurchaseMode;
  items: RequestItemInput[];
  maxQuantityPerItem: number;
  /** Open requests the customer already has. */
  openRequestsByCustomer: number;
  maxOpenRequests: number;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

const fail = (errors: string[]): ValidationResult => ({ ok: false, errors });

export function validateRequestInput(input: RequestInput): ValidationResult {
  const errors: string[] = [];

  if (input.items.length === 0) errors.push("request needs at least one item");

  const seen = new Set<string>();
  for (const item of input.items) {
    if (!item.productId) errors.push("item is missing productId");
    if (seen.has(item.productId)) errors.push(`duplicate product in request: ${item.productId}`);
    seen.add(item.productId);

    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      errors.push(`quantity must be a positive integer for ${item.productId}`);
    } else if (item.quantity > input.maxQuantityPerItem) {
      errors.push(`quantity ${item.quantity} exceeds max ${input.maxQuantityPerItem} for ${item.productId}`);
    }

    if (input.mode === "BID") {
      if (item.targetUnitPricePaise === undefined) {
        errors.push(`BID requires a target price for ${item.productId}`);
      } else if (!Number.isInteger(item.targetUnitPricePaise) || item.targetUnitPricePaise <= 0) {
        errors.push(`target price must be a positive integer (paise) for ${item.productId}`);
      }
    }
    if (input.mode === "QUOTE" && item.targetUnitPricePaise !== undefined) {
      errors.push(`QUOTE must not send a target price for ${item.productId}`);
    }
  }

  if (input.openRequestsByCustomer >= input.maxOpenRequests) {
    errors.push(`open request limit reached (${input.maxOpenRequests})`);
  }

  return errors.length === 0 ? { ok: true, errors: [] } : fail(errors);
}

export interface ShopEligibilityInput {
  shop: {
    approved: boolean;
    active: boolean;
    open: boolean;
    suspended: boolean;
    activeRequests: number;
    maxConcurrentRequests: number;
  };
  distanceM: number;
  radiusM: number;
  /** Requested products the shop does not list. */
  missingProductIds: string[];
  /** Requested products the shop lists but cannot cover. */
  insufficientStockProductIds: string[];
}

export function isShopEligible(input: ShopEligibilityInput): ValidationResult {
  const errors: string[] = [];
  const { shop } = input;

  if (!shop.approved) errors.push("shop is not approved");
  if (!shop.active) errors.push("shop is not active");
  if (shop.suspended) errors.push("shop is suspended");
  if (!shop.open) errors.push("shop is closed");
  if (input.distanceM > input.radiusM) {
    errors.push(`shop is ${Math.round(input.distanceM)} m away, outside ${input.radiusM} m`);
  }
  if (shop.activeRequests >= shop.maxConcurrentRequests) {
    errors.push(`shop is at its concurrent request limit (${shop.maxConcurrentRequests})`);
  }
  if (input.missingProductIds.length > 0) {
    errors.push(`shop does not list: ${input.missingProductIds.join(", ")}`);
  }
  if (input.insufficientStockProductIds.length > 0) {
    errors.push(`shop has insufficient stock for: ${input.insufficientStockProductIds.join(", ")}`);
  }

  return errors.length === 0 ? { ok: true, errors: [] } : fail(errors);
}

export interface OfferLineInput {
  requestItemId: string;
  shopProductId: string;
  quantity: number;
  unitPricePaise: Paise;
  /** Merchant floor for this listing; offer must not go below it. */
  minPricePaise: Paise;
  /** How many units the shop currently has available. */
  availableStock: number;
}

export interface OfferInput {
  requestExpiresAt: Date;
  offerExpiresAt: Date;
  now: Date;
  lines: OfferLineInput[];
}

export function validateOffer(input: OfferInput): ValidationResult {
  const errors: string[] = [];
  const { now, requestExpiresAt, offerExpiresAt, lines } = input;

  if (requestExpiresAt.getTime() <= now.getTime()) {
    errors.push("request has expired");
  }
  if (offerExpiresAt.getTime() <= now.getTime()) {
    errors.push("offer expiry must be in the future");
  }
  if (offerExpiresAt.getTime() > requestExpiresAt.getTime()) {
    errors.push("offer expiry cannot be later than the request expiry");
  }
  if (lines.length === 0) {
    errors.push("offer needs at least one line");
  }

  const seenItems = new Set<string>();
  for (const line of lines) {
    if (seenItems.has(line.requestItemId)) {
      errors.push(`duplicate offer line for request item ${line.requestItemId}`);
    }
    seenItems.add(line.requestItemId);

    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      errors.push(`quantity must be a positive integer for ${line.requestItemId}`);
    } else if (line.quantity > line.availableStock) {
      errors.push(`quantity ${line.quantity} exceeds available stock ${line.availableStock}`);
    }

    if (!Number.isInteger(line.unitPricePaise) || line.unitPricePaise <= 0) {
      errors.push(`unit price must be a positive integer (paise) for ${line.requestItemId}`);
    } else if (line.unitPricePaise < line.minPricePaise) {
      errors.push(
        `unit price ${line.unitPricePaise} is below the merchant minimum ${line.minPricePaise} for ${line.requestItemId}`,
      );
    }
  }

  return errors.length === 0 ? { ok: true, errors: [] } : fail(errors);
}

/** Offers that can still be selected by the customer. */
export function isSelectableOffer(status: string, expiresAt: Date, now: Date): boolean {
  const selectable = status === "ACCEPTED_AT_TARGET" || status === "COUNTERED";
  return selectable && expiresAt.getTime() > now.getTime();
}

export function offerTotalPaise(lines: Pick<OfferLineInput, "quantity" | "unitPricePaise">[]): Paise {
  return lines.reduce((total, line) => {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) throw new Error("invalid quantity in offer line");
    if (!Number.isInteger(line.unitPricePaise) || line.unitPricePaise <= 0) {
      throw new Error("invalid unit price in offer line");
    }
    return total + line.quantity * line.unitPricePaise;
  }, 0);
}
