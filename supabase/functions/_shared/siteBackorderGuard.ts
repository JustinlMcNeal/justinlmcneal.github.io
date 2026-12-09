/**
 * KK Brain site pod (brain/17-site-pod phase 5): site-only backorder guard.
 *
 * Products with products.site_only_backorder = true are intentional hack-order SKUs sold on the
 * KK site only. Marketplace paths (eBay / Amazon) must:
 *   - refuse relist
 *   - refuse a qty raise
 *   - still allow a lower toward 0 (plan 04 can zero an accidental live listing)
 *   - never end a listing (this guard never ends anything; "end" is refused as not-its-job)
 *
 * Fail closed: if the flag cannot be read (query error, missing column, thrown error, missing
 * product id, or a row that is absent), relist and qty raises are refused.
 *
 * Pure module: no Deno, no URL imports, no node: imports. Callers pass a supabase-like client.
 * Not wired into callers yet (phase 6 does that).
 */

export type SiteBackorderAction = "relist" | "qty_set" | "end";

export type SiteBackorderFlagState = "flagged" | "clear" | "unreadable";

export interface SiteBackorderDecision {
  allowed: boolean;
  /** Stable machine reason token; refusals are always explicit. */
  reason:
    | "not_site_only_backorder"
    | "qty_lower_allowed"
    | "refuse_relist_site_only_backorder"
    | "refuse_qty_raise_site_only_backorder"
    | "refuse_relist_flag_unreadable"
    | "refuse_qty_raise_flag_unreadable"
    | "refuse_end_listing_never_auto"
    | "refuse_unknown_action";
  refused: boolean;
  flag: SiteBackorderFlagState;
  message: string;
}

export interface SiteBackorderFlagLoad {
  ok: boolean;
  flagged: Set<string>;
  clear: Set<string>;
  error?: string;
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** True when targetQty is a lower (or equal) move toward 0. Unknown current qty with target > 0 counts as a raise. */
export function isQtyLowerOrZero(currentQty: unknown, targetQty: unknown): boolean {
  const target = toNum(targetQty);
  if (target === null || target < 0) return false;
  if (target === 0) return true;
  const current = toNum(currentQty);
  if (current === null) return false;
  return target <= current;
}

function decision(
  allowed: boolean,
  reason: SiteBackorderDecision["reason"],
  flag: SiteBackorderFlagState,
  message: string,
): SiteBackorderDecision {
  return { allowed, refused: !allowed, reason, flag, message };
}

/** Pure decision from a known flag state. */
export function decideSiteBackorder(input: {
  flag: SiteBackorderFlagState;
  action: SiteBackorderAction | string;
  currentQty?: unknown;
  targetQty?: unknown;
}): SiteBackorderDecision {
  const flag: SiteBackorderFlagState =
    input.flag === "flagged" || input.flag === "clear" ? input.flag : "unreadable";
  const action = String(input.action || "");

  if (action === "end") {
    return decision(false, "refuse_end_listing_never_auto", flag,
      "Site backorder guard never ends a listing; ending stays human.");
  }

  if (action === "relist") {
    if (flag === "clear") return decision(true, "not_site_only_backorder", flag, "Not a site-only backorder SKU.");
    if (flag === "flagged") {
      return decision(false, "refuse_relist_site_only_backorder", flag,
        "Refused: site_only_backorder SKU stays KK site only; no marketplace relist.");
    }
    return decision(false, "refuse_relist_flag_unreadable", flag,
      "Refused: site_only_backorder flag could not be read (fail closed); no relist.");
  }

  if (action === "qty_set") {
    if (isQtyLowerOrZero(input.currentQty, input.targetQty)) {
      return decision(true, "qty_lower_allowed", flag, "Qty lower toward 0 is allowed.");
    }
    if (flag === "clear") return decision(true, "not_site_only_backorder", flag, "Not a site-only backorder SKU.");
    if (flag === "flagged") {
      return decision(false, "refuse_qty_raise_site_only_backorder", flag,
        "Refused: site_only_backorder SKU stays KK site only; no marketplace qty raise.");
    }
    return decision(false, "refuse_qty_raise_flag_unreadable", flag,
      "Refused: site_only_backorder flag could not be read (fail closed); no qty raise.");
  }

  return decision(false, "refuse_unknown_action", flag, "Refused: unknown action " + JSON.stringify(action) + ".");
}

/**
 * Read site_only_backorder for product ids (UUIDs). Read-only. Any error -> ok false (fail closed).
 * Ids missing from the result land in neither set and are treated as unreadable by flagStateFor.
 */
export async function loadSiteOnlyBackorderFlags(
  // deno-lint-ignore no-explicit-any
  client: any,
  productIds: string[] = [],
): Promise<SiteBackorderFlagLoad> {
  const ids = [...new Set((productIds || []).map((id) => String(id || "").trim()).filter(Boolean))];
  const flagged = new Set<string>();
  const clear = new Set<string>();
  if (!ids.length) return { ok: true, flagged, clear };
  try {
    const { data, error } = await client
      .from("products")
      .select("id, site_only_backorder")
      .in("id", ids);
    if (error) {
      const msg = String(error?.message || error?.code || "lookup failed");
      console.warn("[siteBackorderGuard] lookup failed (fail closed):", msg);
      return { ok: false, flagged, clear, error: msg };
    }
    for (const row of (data || []) as { id?: unknown; site_only_backorder?: unknown }[]) {
      const id = String(row?.id ?? "").trim();
      if (!id) continue;
      if (row.site_only_backorder === true) flagged.add(id);
      else if (row.site_only_backorder === false) clear.add(id);
      // null / undefined / anything else: leave unreadable
    }
    return { ok: true, flagged, clear };
  } catch (e) {
    const msg = String((e as Error)?.message || e || "lookup threw");
    console.warn("[siteBackorderGuard] lookup threw (fail closed):", msg);
    return { ok: false, flagged, clear, error: msg };
  }
}

export function flagStateFor(load: SiteBackorderFlagLoad, productId: string): SiteBackorderFlagState {
  const id = String(productId || "").trim();
  if (!id || !load || !load.ok) return "unreadable";
  if (load.flagged.has(id)) return "flagged";
  if (load.clear.has(id)) return "clear";
  return "unreadable";
}

/** One-product convenience: read the flag, then decide. Never throws. */
export async function checkSiteBackorderGuard(
  // deno-lint-ignore no-explicit-any
  client: any,
  input: { productId: string; action: SiteBackorderAction | string; currentQty?: unknown; targetQty?: unknown },
): Promise<SiteBackorderDecision> {
  const id = String(input?.productId || "").trim();
  // Lowers and ends do not need the flag; skip the read so a lower never depends on DB health.
  if (input?.action === "end" || (input?.action === "qty_set" && isQtyLowerOrZero(input.currentQty, input.targetQty))) {
    return decideSiteBackorder({ flag: "unreadable", ...input });
  }
  const load = id ? await loadSiteOnlyBackorderFlags(client, [id]) : { ok: false, flagged: new Set<string>(), clear: new Set<string>() };
  return decideSiteBackorder({ ...input, flag: flagStateFor(load, id) });
}
