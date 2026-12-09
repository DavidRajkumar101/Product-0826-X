import { Paise, assertPaise, percentOf, sumPaise } from "./money";

export interface CostLine {
  unitPricePaise: Paise;
  quantity: number;
}

export interface LandedCostInput {
  items: CostLine[];
  /** Customer-facing delivery charge for this shop. */
  deliveryFeePaise?: Paise;
  /** Platform fee charged to the customer. */
  platformFeePaise?: Paise;
  /** Tax on the item subtotal, in basis points (500 = 5%). */
  taxBps?: number;
  /** Customer-funded discount already granted (coupon). */
  discountPaise?: Paise;
}

export interface LandedCostBreakdown {
  itemsTotalPaise: Paise;
  itemCount: number;
  deliveryFeePaise: Paise;
  platformFeePaise: Paise;
  taxPaise: Paise;
  discountPaise: Paise;
  totalPaise: Paise;
}

/**
 * Total landed cost = product total + delivery + platform fee + tax - discount.
 * The cheapest product subtotal is not necessarily the cheapest basket.
 */
export function computeLandedCost(input: LandedCostInput): LandedCostBreakdown {
  const deliveryFeePaise = assertPaise(input.deliveryFeePaise ?? 0, "deliveryFeePaise");
  const platformFeePaise = assertPaise(input.platformFeePaise ?? 0, "platformFeePaise");
  const discountPaise = assertPaise(input.discountPaise ?? 0, "discountPaise");
  const taxBps = input.taxBps ?? 0;

  if (deliveryFeePaise < 0 || platformFeePaise < 0 || discountPaise < 0) {
    throw new Error("fees and discounts cannot be negative");
  }

  let itemsTotalPaise = 0;
  let itemCount = 0;
  for (const line of input.items) {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      throw new Error(`quantity must be a positive integer, received ${line.quantity}`);
    }
    assertPaise(line.unitPricePaise, "unitPricePaise");
    if (line.unitPricePaise <= 0) throw new Error("unit price must be positive");
    itemsTotalPaise += line.unitPricePaise * line.quantity;
    itemCount += line.quantity;
  }

  const taxPaise = percentOf(itemsTotalPaise, taxBps);
  const gross = sumPaise([itemsTotalPaise, deliveryFeePaise, platformFeePaise, taxPaise]);
  const totalPaise = Math.max(0, gross - discountPaise);

  return {
    itemsTotalPaise,
    itemCount,
    deliveryFeePaise,
    platformFeePaise,
    taxPaise,
    discountPaise,
    totalPaise,
  };
}

export interface ShopCostComparison extends LandedCostBreakdown {
  shopId: string;
}

/** Compare shops by landed cost, not by product subtotal. */
export function compareShopCosts(offers: ShopCostComparison[]): ShopCostComparison[] {
  return [...offers].sort((a, b) => {
    if (a.totalPaise !== b.totalPaise) return a.totalPaise - b.totalPaise;
    if (a.itemsTotalPaise !== b.itemsTotalPaise) return a.itemsTotalPaise - b.itemsTotalPaise;
    return a.shopId.localeCompare(b.shopId);
  });
}
