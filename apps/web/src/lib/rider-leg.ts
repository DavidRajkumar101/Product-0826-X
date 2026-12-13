export const RIDER_LEG_LABELS: Record<string, string> = {
  HEADING_TO_SHOP: "Rider is on the way to the shop",
  ARRIVED_AT_SHOP: "Rider arrived at the shop",
  PICKED_UP: "Order picked up",
  HEADING_TO_CUSTOMER: "Rider is on the way to you",
  ARRIVED_AT_CUSTOMER: "Rider is arriving",
};

export function riderLegLabel(status: string | null | undefined): string | null {
  if (!status) return null;
  return RIDER_LEG_LABELS[status] ?? null;
}
