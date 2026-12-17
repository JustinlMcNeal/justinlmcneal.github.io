/** eBay Fulfillment lineItemCost is the line total, not the per-unit price. */

export function ebayLineQuantity(item: Record<string, unknown> | null | undefined): number {
  const qty = Number(item?.quantity);
  return Number.isFinite(qty) && qty > 0 ? Math.round(qty) : 1;
}

export function ebayMoneyToCents(value: unknown): number {
  if (value == null || value === "") return 0;
  const n = typeof value === "number" ? value : parseFloat(String(value));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function ebayUnitCentsFromLineTotal(lineTotalCents: number, quantity: number): number {
  const qty = Math.max(1, Math.round(Number(quantity) || 1));
  const total = Number(lineTotalCents) || 0;
  return Math.round(total / qty);
}

export function ebayLinePriceFields(item: Record<string, unknown>): {
  quantity: number;
  unit_price_cents: number;
  post_discount_unit_price_cents: number;
} {
  const quantity = ebayLineQuantity(item);
  const lineCost = item.lineItemCost as Record<string, unknown> | undefined;
  const discounted = item.discountedLineItemCost as Record<string, unknown> | undefined;
  const unit = ebayUnitCentsFromLineTotal(ebayMoneyToCents(lineCost?.value), quantity);
  const discountedUnit = discounted?.value != null && discounted.value !== ""
    ? ebayUnitCentsFromLineTotal(ebayMoneyToCents(discounted.value), quantity)
    : unit;
  return {
    quantity,
    unit_price_cents: unit,
    post_discount_unit_price_cents: discountedUnit,
  };
}

export function ebayOrderItemCount(lineItems: unknown): number {
  if (!Array.isArray(lineItems) || lineItems.length === 0) return 0;
  return lineItems.reduce((sum, item) => sum + ebayLineQuantity(item as Record<string, unknown>), 0);
}
