// KK Brain pricing and ads -- bounded auto-price gate (brain/16-pricing-ads-acts phase 8). SHIPS OFF.
// Pure: no Deno, no URL imports, no node: imports, no eBay client, no network, no DB.
// brain-safe-act mode price_auto reads brain_act_log and asks this module whether bounded auto-price may run.
// It always refuses unless BOTH:
//   1. at least PRICE_AUTO_MILESTONE (20) applied ebay_price acts (act_type ebay_price_act, lever ebay_price,
//      not themselves an undo) have no undo row and are not marked undone; and
//   2. the plan 09 brain_settings flag for this auto path is true.
// Plan 16 phase 1 found NO such flag in brain_settings, so PRICE_AUTO_SETTINGS_FLAG is null and every call
// returns auto_not_configured. Do not add a column to brain_settings to change that.
// Price only: ads (ebay_ads) and Best Offer (best_offer) are never in this mode. No cron, no schedule.
// Even an eligible verdict is not a write: plan 16 ships no auto writer, so brain-safe-act still refuses.

import { PRICE_ACT_TYPE, type PriceRefusal } from "./brainPriceAct.ts";

export const PRICE_AUTO_MODE = "price_auto";
export const PRICE_AUTO_LEVER = "ebay_price";
export const PRICE_AUTO_MILESTONE = 20;
/** Plan 09 settings flag for bounded auto-price. Phase 1: none exists, so auto is not configured. */
export const PRICE_AUTO_SETTINGS_FLAG: string | null = null;
export const PRICE_AUTO_ACT_COLUMNS = "id, act_type, lever, status, undo_of";
export const PRICE_AUTO_NOT_ALLOWED_LEVERS = ["ebay_ads", "best_offer"] as const;

export const PRICE_AUTO_REFUSAL_REASONS: Readonly<Record<string, string>> = Object.freeze({
  auto_price_only: "Bounded auto changes the price only. Ads and Best Offer always need a confirm in the bell.",
  invalid_lever: "price_auto only knows the ebay_price lever.",
  ebay_action_not_allowed: "price_auto never names an eBay action.",
  act_lookup_failed: "Could not read the price act log, so auto stays off.",
  auto_not_configured: "Bounded auto-price is not configured: brain_settings has no auto flag (plan 16 phase 1). Confirm each price change in the bell.",
  settings_unavailable: "Could not read brain_settings, so auto stays off.",
  auto_disabled: "The bounded auto-price flag is off.",
  milestone_not_met: "Bounded auto needs 20 confirmed ebay_price acts with no undo first.",
});

function refusal(code: string, detail?: string | null): PriceRefusal {
  const r: PriceRefusal = { ok: false, code, reason: PRICE_AUTO_REFUSAL_REASONS[code] || "price_auto refused." };
  if (detail) r.detail = detail;
  return r;
}

export type PriceAutoActRow = { id?: unknown; act_type?: unknown; lever?: unknown; status?: unknown; undo_of?: unknown };
export type PriceAutoMilestone = { clean: number; undone: number; needed: number; met: boolean };

/** Applied ebay_price acts with no undo row pointing at them and not marked undone. Undo rows never count. */
export function priceAutoMilestone(rows: PriceAutoActRow[]): PriceAutoMilestone {
  const list = Array.isArray(rows) ? rows : [];
  const undoneIds = new Set<string>();
  for (const r of list) {
    if (r && typeof r.undo_of === "string" && r.undo_of) undoneIds.add(r.undo_of);
  }
  let clean = 0;
  let undone = 0;
  for (const r of list) {
    if (!r || r.act_type !== PRICE_ACT_TYPE || r.lever !== PRICE_AUTO_LEVER) continue;
    if (r.undo_of) continue;
    const id = typeof r.id === "string" ? r.id : "";
    if (r.status === "undone" || (id && undoneIds.has(id))) { undone++; continue; }
    if (r.status === "applied") clean++;
  }
  return { clean, undone, needed: PRICE_AUTO_MILESTONE, met: clean >= PRICE_AUTO_MILESTONE };
}

export type PriceAutoInput = {
  requestBody: unknown;
  acts: { rows: PriceAutoActRow[] | null; error?: unknown } | null;
  /** brain_settings row (or null when not read). Only consulted when flagKey is set. */
  settings?: Record<string, unknown> | null;
  settingsError?: unknown;
  /** Defaults to PRICE_AUTO_SETTINGS_FLAG (null = auto_not_configured). Tests may pass a key. */
  flagKey?: string | null;
};

export type PriceAutoVerdict =
  | { ok: true; eligible: true; milestone: PriceAutoMilestone; flagKey: string }
  | (PriceRefusal & { milestone?: PriceAutoMilestone });

/** Fails closed at every step. Order: request shape, act log, settings flag, milestone. */
export function evaluatePriceAuto(input: PriceAutoInput): PriceAutoVerdict {
  const body = (input && input.requestBody && typeof input.requestBody === "object") ? input.requestBody as Record<string, unknown> : {};
  if ("action" in body) return refusal("ebay_action_not_allowed");
  if (body.lever !== undefined && body.lever !== null) {
    if ((PRICE_AUTO_NOT_ALLOWED_LEVERS as readonly unknown[]).includes(body.lever)) return refusal("auto_price_only");
    if (body.lever !== PRICE_AUTO_LEVER) return refusal("invalid_lever");
  }
  for (const k of ["ad_pct", "best_offer", "current_best_offer"]) {
    if (k in body) return refusal("auto_price_only");
  }
  const acts = input ? input.acts : null;
  if (!acts || acts.error || !Array.isArray(acts.rows)) {
    const e = acts && acts.error;
    return refusal("act_lookup_failed", e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : null);
  }
  const milestone = priceAutoMilestone(acts.rows);
  const flagKey = input.flagKey === undefined ? PRICE_AUTO_SETTINGS_FLAG : input.flagKey;
  if (!flagKey) return { ...refusal("auto_not_configured"), milestone };
  if (input.settingsError || !input.settings || typeof input.settings !== "object") return { ...refusal("settings_unavailable"), milestone };
  if (input.settings[flagKey] !== true) return { ...refusal("auto_disabled"), milestone };
  if (!milestone.met) return { ...refusal("milestone_not_met", milestone.clean + " of " + milestone.needed), milestone };
  return { ok: true, eligible: true, milestone, flagKey };
}
