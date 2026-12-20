// KK Brain plan 64 family listing learning -- phase 7 cause-first gate.
// Pure sibling of familyListingLearningCore.ts. No network, no eBay, no model, no DB, no imports.
//
// Order of checks for a family title / photo experiment or transfer:
//   1. protected listing (DNL, frozen coin, backorder, IP risk, 0 stock) -> hold
//   2. open plan 61 cause-first cause (category, aspects, stock, duplicate, low_image)
//      until it is cleared, held, or marked no_lever -> hold (category may inherit via plan 61 path)
//   3. near-duplicate weaker listing until the owner marks the canonical listing -> hold
//   4. family probe freeze on that lever -> hold
//   5. experiments only: plan 67 start gate (Amendment 2026-12-20 replaced the < 50 starved hold).
//      Transfers may land on a quiet listing once cause-first is clear.
// Qty mismatch (plan 48, eBay qty 0 vs site stock > 0) is never a title / photo cause.
// Category and aspects writes stay on the plan 61 path. Never ends, merges, or withdraws a listing.
// Variation (group) listings are one listing and use the same gate.

export type GateLever = "title" | "description" | "photos";
export type GateIntent = "experiment" | "transfer";
export type CauseStatus = "open" | "cleared" | "held" | "no_lever";

export const CAUSE_FIRST_CAUSES = ["category", "aspects", "stock", "duplicate", "low_image"] as const;
export const PLAN_61_WRITE_PATH = "plan_61";
export const PLAN_48_QTY_PATH = "plan_48";
export const VISIBILITY_FIRST = "visibility_first";
const FROZEN_COINS = ["KK-0067", "KK-0069", "KK-0067-0069B"];
const DNL = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054", "KK-0033", "KK-0005"];
const NEAR_DUPS: readonly (readonly [string, string])[] = [["KK-1012", "KK-0017"], ["KK-0028", "KK-0099"]];

export interface GateCause {
  cause: string;
  status?: CauseStatus | string | null;
  owner?: string | null; // plan 61 owner, e.g. "48" for a qty mismatch labelled stock
  reason?: string | null;
}
export interface GateListing {
  sku: string;
  family?: string | null;
  is_variation_group?: boolean | null;
  impressions_30d?: number | null;
  stock?: number | null;
  ebay_do_not_list?: boolean | null;
  backorder?: boolean | null;
  ip_risk?: boolean | null;
  causes?: readonly (GateCause | string)[] | null;
}
/** Result of plan 67 startGate (brainExperimentStopCore.ts). */
export interface Plan67StartGate { allowed: boolean; hold_reason?: string | null }

export interface GateInput {
  listing: GateListing;
  lever: GateLever | string;
  intent?: GateIntent;
  impressions_by_sku?: Readonly<Record<string, number>>;
  canonical_marked?: readonly string[]; // SKUs the owner marked canonical for their near-duplicate pair
  probes?: readonly { sku: string; lever: string; family?: string | null }[];
  start_gate?: Plan67StartGate | null;
}

export interface GateResult {
  sku: string;
  lever: string;
  intent: GateIntent;
  allow: boolean;
  reason: string | null;
  open_causes: string[];
  routes: { cause: string; path: string }[]; // where a blocking or noted cause is handled
  category_inherit_via: string | null; // plan_61 when an open category cause may inherit the family category
  notes: string[];
  group_listing: boolean;
}

export function normSku(s: unknown): string {
  return String(s ?? "").trim().toUpperCase().replace(/_/g, "-");
}
function normCause(c: unknown): string {
  const s = String(c ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (s === "low_image_count" || s === "photo" || s === "missing_photo" || s === "low_images") return "low_image";
  if (s === "quantity_mismatch" || s === "qty") return "qty_mismatch";
  if (s === "near_duplicate") return "duplicate";
  if (s === "specifics" || s === "item_specifics") return "aspects";
  return s;
}
function asCause(c: GateCause | string): GateCause {
  return typeof c === "string" ? { cause: c } : c;
}
/** Plan 61 labels a qty mismatch as cause "stock" with owner "48" (qty sync). That is plan 48, not a title cause. */
export function isQtyMismatch(c: GateCause | string): boolean {
  const x = asCause(c);
  const k = normCause(x.cause);
  if (k === "qty_mismatch") return true;
  if (k !== "stock") return false;
  if (String(x.owner ?? "").trim() === "48") return true;
  return /qty\s*(mismatch|sync)|quantity\s*mismatch/i.test(String(x.reason ?? ""));
}
function isOpen(c: GateCause): boolean {
  const s = String(c.status ?? "open").trim().toLowerCase().replace(/[\s-]+/g, "_");
  return !(s === "cleared" || s === "held" || s === "no_lever" || s === "resolved");
}

export function protectedGateReason(l: GateListing): string | null {
  const s = normSku(l.sku);
  if (l.ebay_do_not_list || DNL.includes(s)) return "protected_do_not_list";
  if (FROZEN_COINS.includes(s)) return "protected_frozen_coin";
  if (l.backorder) return "protected_backorder";
  if (l.ip_risk) return "protected_ip_risk";
  if (l.stock != null && Number(l.stock) <= 0) return "protected_zero_stock";
  return null;
}

/** Open cause-first causes, in lock order. Qty mismatch is excluded and reported in notes. */
export function openCauseFirstCauses(causes: readonly (GateCause | string)[] | null | undefined): { open: string[]; qty_mismatch: boolean } {
  const open: string[] = [];
  let qty = false;
  for (const raw of causes ?? []) {
    const c = asCause(raw);
    if (isQtyMismatch(c)) { if (isOpen(c)) qty = true; continue; }
    const k = normCause(c.cause);
    if (!(CAUSE_FIRST_CAUSES as readonly string[]).includes(k) || !isOpen(c)) continue;
    if (!open.includes(k)) open.push(k);
  }
  open.sort((a, b) => (CAUSE_FIRST_CAUSES as readonly string[]).indexOf(a) - (CAUSE_FIRST_CAUSES as readonly string[]).indexOf(b));
  return { open, qty_mismatch: qty };
}

/** Near-duplicate: the weaker listing holds until the owner marks a canonical listing of the pair. */
export function nearDuplicateGateHold(
  sku: unknown,
  impressionsBySku: Readonly<Record<string, number>> = {},
  canonicalMarked: readonly string[] = [],
): { hold: boolean; pair: string | null } {
  const s = normSku(sku);
  const marked = canonicalMarked.map(normSku);
  for (const [a0, b0] of NEAR_DUPS) {
    const a = normSku(a0), b = normSku(b0);
    if (s !== a && s !== b) continue;
    const other = s === a ? b : a;
    if (marked.includes(a) || marked.includes(b)) return { hold: !marked.includes(s) || marked.includes(other) && !marked.includes(s), pair: other };
    const mine = Number(impressionsBySku[s] ?? 0), theirs = Number(impressionsBySku[other] ?? 0);
    return { hold: mine <= theirs, pair: other };
  }
  return { hold: false, pair: null };
}

export function familyFreezeHolds(sku: unknown, family: string | null | undefined, lever: string, probes: GateInput["probes"]): boolean {
  const s = normSku(sku);
  const fam = family ?? null;
  if (!fam) return false;
  return (probes ?? []).some((p) => String(p.lever) === lever && normSku(p.sku) !== s && (p.family ?? null) === fam);
}

function routeFor(cause: string): string {
  if (cause === "category" || cause === "aspects") return PLAN_61_WRITE_PATH;
  if (cause === "stock") return "restock";
  if (cause === "duplicate") return "owner_canonical";
  return "plan_51_photo";
}

export function causeFirstGate(input: GateInput): GateResult {
  const l = input.listing;
  const sku = normSku(l.sku);
  const lever = String(input.lever);
  const intent: GateIntent = input.intent === "transfer" ? "transfer" : "experiment";
  const cf = openCauseFirstCauses(l.causes);
  const res: GateResult = {
    sku, lever, intent, allow: false, reason: null, open_causes: cf.open, routes: [], category_inherit_via: null,
    notes: [], group_listing: !!l.is_variation_group,
  };
  if (cf.qty_mismatch) { res.notes.push("qty_mismatch_plan_48_not_a_title_cause"); res.routes.push({ cause: "qty_mismatch", path: PLAN_48_QTY_PATH }); }
  const hold = (reason: string) => { res.allow = false; res.reason = reason; return res; };

  const pr = protectedGateReason(l);
  if (pr) return hold(pr);

  if (cf.open.length) {
    for (const c of cf.open) res.routes.push({ cause: c, path: routeFor(c) });
    if (cf.open.includes("category")) res.category_inherit_via = PLAN_61_WRITE_PATH;
    return hold("cause_first_" + cf.open[0]);
  }

  const nd = nearDuplicateGateHold(sku, input.impressions_by_sku ?? {}, input.canonical_marked ?? []);
  if (nd.hold) return hold("near_duplicate_hold");

  if (familyFreezeHolds(sku, l.family, lever, input.probes)) return hold("family_probe_freeze");

  if (intent === "experiment" && input.start_gate && input.start_gate.allowed === false) {
    return hold(input.start_gate.hold_reason || VISIBILITY_FIRST);
  }
  if (intent === "experiment" && !input.start_gate) res.notes.push("plan_67_start_gate_not_evaluated");
  if (intent === "transfer" && Number(l.impressions_30d ?? 0) < 50) res.notes.push("quiet_listing_transfer_allowed_cause_first_clear");

  res.allow = true;
  return res;
}

/** In-season families rank first among listings that passed the gate; ties keep input order. */
export function rankGatePassed<T extends { family?: string | null; gate: { allow: boolean } }>(
  items: readonly T[],
  inSeason: readonly string[],
): T[] {
  const on = new Set(inSeason);
  return items
    .map((x, i) => ({ x, i }))
    .filter((e) => e.x.gate.allow)
    .sort((a, b) => Number(on.has(String(b.x.family ?? ""))) - Number(on.has(String(a.x.family ?? ""))) || a.i - b.i)
    .map((e) => e.x);
}

/** Revive waits while a family probe freeze holds that lever (family freeze wins). */
export function reviveGate(
  listing: { sku: string; family?: string | null; is_variation_group?: boolean | null },
  lever: string,
  probes: GateInput["probes"],
): { wait: boolean; reason: string | null; group_listing: boolean } {
  const wait = familyFreezeHolds(listing.sku, listing.family, lever, probes);
  return { wait, reason: wait ? "family_probe_freeze" : null, group_listing: !!listing.is_variation_group };
}
