/**
 * KK Brain plan 65: paid-label average and last paid label per SKU.
 * No Deno, no node:, no URL imports. Missing or unreadable reads fail closed (error set).
 */

// deno-lint-ignore no-explicit-any
type Sb = any;

export type PaidLabelUsd = { avgUsd: number | null; lastUsd: number | null };

function num(v: unknown): number | null {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function errMsg(e: unknown): string {
  if (!e) return "unknown";
  if (typeof e === "string") return e;
  if (typeof e === "object" && e && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}

/** Higher of paid average and last paid label, in USD. Zero and missing values are ignored. */
export function paidLabelUsd(avgUsd: unknown, lastUsd: unknown): number | null {
  const vals = [num(avgUsd), num(lastUsd)].filter((n): n is number => n !== null && n > 0);
  return vals.length ? Math.max(...vals) : null;
}

/**
 * Load paid-label average from v_brain_label_cost and last paid label from eBay order profit.
 * A read error returns error and empty maps so callers can refuse the floor.
 */
export async function loadPaidLabelBySku(
  service: Sb,
  skuKeys: readonly string[],
): Promise<{ bySku: Map<string, PaidLabelUsd>; error: string | null }> {
  const bySku = new Map<string, PaidLabelUsd>();
  const keys = [...new Set(skuKeys.map((s) => String(s ?? "").trim()).filter(Boolean))];
  if (!keys.length) return { bySku, error: null };

  const lab = await service.from("v_brain_label_cost").select("sku, avg_label_cents").in("sku", keys).limit(2000);
  if (lab.error) return { bySku, error: "label_cost_unreadable: " + errMsg(lab.error) };
  for (const row of Array.isArray(lab.data) ? lab.data : []) {
    const sku = String(row?.sku ?? "");
    const cents = num(row?.avg_label_cents);
    if (!sku) continue;
    const cur = bySku.get(sku) ?? { avgUsd: null, lastUsd: null };
    if (cents !== null && cents > 0) cur.avgUsd = cur.avgUsd === null ? cents / 100 : Math.max(cur.avgUsd, cents / 100);
    bySku.set(sku, cur);
  }

  const lines = await service.from("line_items_raw").select("product_id, stripe_checkout_session_id").in("product_id", keys).limit(4000);
  if (lines.error) return { bySku, error: "last_label_unreadable: " + errMsg(lines.error) };
  const lineRows = Array.isArray(lines.data) ? lines.data : [];
  const sids = [...new Set(lineRows.map((r: { stripe_checkout_session_id?: unknown }) => String(r?.stripe_checkout_session_id ?? "")).filter(Boolean))];
  if (!sids.length) return { bySku, error: null };

  const orders = await service
    .from("v_ebay_order_profit")
    .select("stripe_checkout_session_id, shippo_label_cost_cents, finance_synced_at")
    .in("stripe_checkout_session_id", sids)
    .limit(4000);
  if (orders.error) return { bySku, error: "last_label_unreadable: " + errMsg(orders.error) };

  const paidBySid = new Map<string, { cents: number; at: number }>();
  for (const o of Array.isArray(orders.data) ? orders.data : []) {
    const sid = String(o?.stripe_checkout_session_id ?? "");
    const cents = num(o?.shippo_label_cost_cents);
    if (!sid || cents === null || cents <= 0) continue;
    const at = o?.finance_synced_at ? Date.parse(String(o.finance_synced_at)) : 0;
    paidBySid.set(sid, { cents, at: Number.isFinite(at) ? at : 0 });
  }

  const bestAt = new Map<string, number>();
  for (const line of lineRows) {
    const sku = String(line?.product_id ?? "");
    const hit = paidBySid.get(String(line?.stripe_checkout_session_id ?? ""));
    if (!sku || !hit) continue;
    const prevAt = bestAt.get(sku);
    if (prevAt !== undefined && hit.at < prevAt) continue;
    const cur = bySku.get(sku) ?? { avgUsd: null, lastUsd: null };
    cur.lastUsd = hit.cents / 100;
    bySku.set(sku, cur);
    bestAt.set(sku, hit.at);
  }
  return { bySku, error: null };
}

export function paidLabelForSku(bySku: Map<string, PaidLabelUsd>, code: unknown, ebaySku: unknown): PaidLabelUsd {
  const a = bySku.get(String(code ?? "")) ?? null;
  const b = bySku.get(String(ebaySku ?? "")) ?? null;
  return {
    avgUsd: paidLabelUsd(a?.avgUsd, b?.avgUsd),
    lastUsd: paidLabelUsd(a?.lastUsd, b?.lastUsd),
  };
}
