// KK Brain plan 66 listing diagnosis -- pure rules (phase 4).
// Contract: docs/plans/brain/66-listing-diagnosis-agent/CAUSES.md.
// Pure: no imports, no Deno, no Node builtins, no network, no model, no SQL. Callers pass facts in.
// Floor numbers come from _shared/brainPriceFloor.ts (plan 65); family freeze from plan 64
// (familyListingLearningGate.familyFreezeHolds). This module only reads the values passed in.

export type Lever =
  | "price" | "ads" | "best_offer" | "title" | "description" | "photos"
  | "category" | "item_specifics" | "multi_buy" | "pack" | "none";

export type Cause =
  | "under_floor" | "ad_cost" | "label_cost" | "fees" | "thin_profit_hold"
  | "low_impressions" | "category_or_specifics" | "low_ctr" | "low_conversion"
  | "visibility_first" | "stock_mismatch" | "open_experiment" | "label_pending" | "healthy";

export const LEVERS: readonly Lever[] = [
  "price", "ads", "best_offer", "title", "description", "photos",
  "category", "item_specifics", "multi_buy", "pack", "none",
];

export const CAUSES: readonly Cause[] = [
  "under_floor", "ad_cost", "label_cost", "fees", "thin_profit_hold",
  "low_impressions", "category_or_specifics", "low_ctr", "low_conversion",
  "visibility_first", "stock_mismatch", "open_experiment", "label_pending", "healthy",
];

export const PROFIT_CAUSES: readonly Cause[] = ["under_floor", "ad_cost", "label_cost", "fees", "thin_profit_hold"];

// Levers each cause may name, in preference order (CAUSES.md table).
export const CAUSE_LEVERS: Record<Cause, readonly Lever[]> = {
  under_floor: ["price"],
  ad_cost: ["ads"],
  label_cost: ["price", "multi_buy", "pack"],
  fees: ["price", "best_offer"],
  thin_profit_hold: ["ads", "multi_buy", "pack"],
  low_impressions: ["title", "ads"],
  category_or_specifics: ["category", "item_specifics"],
  low_ctr: ["photos", "title"],
  low_conversion: ["description", "photos", "item_specifics", "best_offer", "price"],
  visibility_first: ["category", "item_specifics", "title"],
  stock_mismatch: [],
  open_experiment: [],
  label_pending: [],
  healthy: [],
};

// Operating adult-coin freeze (DO-NOT-LIST.md; brainReviveCore FROZEN_COIN_SKUS).
export const FROZEN_COIN_CODES: readonly string[] = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054"];

export const PRICE_MOVE_CAP = 0.10; // plan 65 / plan 54 existing 10% move cap
export const HIGH_VIEWS_30D = 200;
export const ALMOST_NO_SALES_30D = 1;

export interface SaleFacts {
  label_known: boolean;
  profit_usd?: number | null;
  ad_fee_usd?: number | null;
  label_cost_usd?: number | null;
  shipping_charged_usd?: number | null;
  fees_usd?: number | null;
}

export interface TrafficFacts {
  impressions_30d?: number | null;
  impressions_low?: number | null; // band threshold for this listing's traffic band
  ctr?: number | null;
  cohort_ctr?: number | null;
  views_30d?: number | null;
  sales_30d?: number | null;
  clicks_30d?: number | null;
  min_clicks?: number | null; // plan 67 click target before judging CTR
}

export interface ListingFacts {
  sku: string;
  ebay_listing_id?: string | null;
  item_group_key?: string | null;
  variation_skus?: string[] | null;
  ebay_do_not_list?: boolean | null;
  site_only_backorder?: boolean | null;
  family_role?: "member" | "teach_only" | "excluded" | null;
  family_frozen_levers?: string[] | null;
  protection_unknown?: boolean | null;
  ebay_qty?: number | null;
  kk_stock?: number | null;
  open_experiment?: { lever?: string | null } | null;
  price_usd?: number | null;
  floor_usd?: number | null; // plan 65 true-profit floor price
  profit_per_unit_usd?: number | null;
  thin_margin_usd?: number | null; // profit at or below this is thin (default 2, plan 65 bar)
  newest_sale?: SaleFacts | null;
  traffic?: TrafficFacts | null;
  category_weak?: boolean | null;
  specifics_missing?: boolean | null;
  price_not_best_total?: boolean | null; // plan 67 price track
  plan67_refused_levers?: string[] | null; // levers the plan 67 start gate would refuse
  on_site?: boolean | null;
}

export interface Diagnosis {
  sku: string;
  ebay_listing_id: string | null;
  excluded: boolean;
  cause: Cause | null;
  lever: Lever;
  proposed_price_usd: number | null;
  hold_notes: string[];
  flags: string[];
  needs_me: boolean;
  site_mirror: boolean;
  evidence: Record<string, unknown>;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const r2 = (v: number): number => Math.round(v * 100) / 100;

export function normSku(s: unknown): string {
  return String(s ?? "").trim().toUpperCase();
}

export function protectedReason(l: ListingFacts): string | null {
  if (l.ebay_do_not_list) return "ebay_do_not_list";
  if (l.site_only_backorder) return "site_only_backorder";
  if (FROZEN_COIN_CODES.includes(normSku(l.sku))) return "coin_freeze";
  for (const v of l.variation_skus ?? []) if (FROZEN_COIN_CODES.includes(normSku(v))) return "coin_freeze";
  if (l.protection_unknown) return "protection_unknown";
  return null;
}

export function stockMismatch(l: ListingFacts): boolean {
  const q = num(l.ebay_qty), s = num(l.kk_stock);
  if (s !== null && s <= 0) return true;
  if (q !== null && q <= 0) return true;
  return q !== null && s !== null && q !== s;
}

// Labeled losing sale: returns the biggest profit cause, or null. Unlabeled sale is never a loss.
export function labeledLossCause(l: ListingFacts): { cause: Cause; parts: Record<string, number> } | null {
  const s = l.newest_sale;
  if (!s || !s.label_known) return null;
  const p = num(s.profit_usd);
  if (p === null || p >= 0) return null;
  const price = num(l.price_usd), floor = num(l.floor_usd);
  const parts: Record<string, number> = {
    under_floor: price !== null && floor !== null && price < floor ? floor - price : 0,
    ad_cost: Math.max(0, num(s.ad_fee_usd) ?? 0),
    label_cost: Math.max(0, (num(s.label_cost_usd) ?? 0) - (num(s.shipping_charged_usd) ?? 0)),
    fees: Math.max(0, num(s.fees_usd) ?? 0),
  };
  let best: Cause = "fees", bestV = -1;
  for (const c of ["under_floor", "ad_cost", "label_cost", "fees"] as Cause[]) {
    if (parts[c] > bestV) { best = c; bestV = parts[c]; }
  }
  return { cause: best, parts };
}

export function leverBlocked(l: ListingFacts, lever: Lever): string | null {
  if (lever === "none") return null;
  if ((l.family_frozen_levers ?? []).includes(lever)) return "family_freeze";
  if ((l.plan67_refused_levers ?? []).includes(lever)) return "plan67_refused";
  return null;
}

function pickLever(l: ListingFacts, cause: Cause, notes: string[], skip: Lever[] = []): Lever {
  for (const lv of CAUSE_LEVERS[cause]) {
    if (skip.includes(lv)) continue;
    if (lv === "price" && cause === "low_conversion" && !l.price_not_best_total) continue;
    const b = leverBlocked(l, lv);
    if (b) { notes.push(b + ":" + lv); continue; }
    return lv;
  }
  return "none";
}

function profitOk(l: ListingFacts): boolean {
  const p = num(l.profit_per_unit_usd);
  const thin = num(l.thin_margin_usd) ?? 2;
  return p !== null && p > thin;
}

function underFloor(l: ListingFacts): boolean {
  const price = num(l.price_usd), floor = num(l.floor_usd);
  return price !== null && floor !== null && price < floor;
}

function thinProfit(l: ListingFacts): boolean {
  const p = num(l.profit_per_unit_usd);
  const thin = num(l.thin_margin_usd) ?? 2;
  return p !== null && p >= 0 && p <= thin;
}

// Under-floor raise: toward the floor, never more than the 10% move cap, never a cut.
export function raiseTowardFloor(price: number, floor: number): number {
  if (!(price > 0) || !(floor > price)) return price;
  return r2(Math.min(floor, price * (1 + PRICE_MOVE_CAP)));
}

// Funnel step (visibility -> click -> conversion). Returns null when every step is healthy.
export function funnelCause(l: ListingFacts): { cause: Cause; flags: string[] } | null {
  const t = l.traffic ?? {};
  const imp = num(t.impressions_30d), impLow = num(t.impressions_low);
  const ctr = num(t.ctr), cohort = num(t.cohort_ctr);
  const views = num(t.views_30d), sales = num(t.sales_30d) ?? 0;
  const clicks = num(t.clicks_30d), minClicks = num(t.min_clicks) ?? 0;
  const lowImp = imp !== null && impLow !== null && imp < impLow;
  const strongCtr = ctr !== null && cohort !== null && cohort > 0 && ctr >= cohort * 1.5;
  const highViewsNoSales = views !== null && views >= HIGH_VIEWS_30D && sales <= ALMOST_NO_SALES_30D;
  if (lowImp && strongCtr) return { cause: "low_conversion", flags: ["visibility"] };
  if (lowImp) return { cause: "low_impressions", flags: [] };
  if (l.category_weak || l.specifics_missing) return { cause: "category_or_specifics", flags: [] };
  if (highViewsNoSales) return { cause: "low_conversion", flags: [] };
  const enoughClicks = clicks === null ? true : clicks >= minClicks;
  if (ctr !== null && cohort !== null && cohort > 0 && ctr < cohort * 0.7 && enoughClicks) return { cause: "low_ctr", flags: [] };
  return null;
}

export function diagnoseListing(l: ListingFacts): Diagnosis {
  const notes: string[] = [];
  const base = {
    sku: l.sku, ebay_listing_id: l.ebay_listing_id ?? null,
    proposed_price_usd: null as number | null, site_mirror: false,
    evidence: {} as Record<string, unknown>,
  };
  const prot = protectedReason(l);
  if (prot) {
    return { ...base, excluded: true, cause: null, lever: "none", hold_notes: ["protected:" + prot], flags: [], needs_me: false };
  }
  const loss = labeledLossCause(l);
  const labelPending = !!(l.newest_sale && !l.newest_sale.label_known);
  const teachOnly = l.family_role === "teach_only" || l.family_role === "excluded";
  const finish = (cause: Cause, lever: Lever, flags: string[] = [], needs = false): Diagnosis => {
    if (teachOnly && lever !== "none") { notes.push("family_" + l.family_role); lever = "none"; }
    const d: Diagnosis = { ...base, excluded: false, cause, lever, hold_notes: notes, flags, needs_me: needs };
    if (lever === "price" && num(l.price_usd) !== null && num(l.floor_usd) !== null && underFloor(l)) {
      d.proposed_price_usd = raiseTowardFloor(l.price_usd as number, l.floor_usd as number);
    }
    d.site_mirror = !!l.on_site && (lever === "price" || lever === "photos");
    if (loss) d.evidence.loss_parts = loss.parts;
    return d;
  };

  // Holds. A labeled losing sale still records its profit cause; the lever is none.
  const hold: Cause | null = stockMismatch(l) ? "stock_mismatch" : l.open_experiment ? "open_experiment" : null;
  if (hold) {
    if (loss) { notes.push(hold); return finish(loss.cause, "none", [], true); }
    return finish(hold, "none");
  }

  // Profit (labeled loss first). Unlabeled sale: profit causes wait.
  if (loss) {
    const lv = pickLever(l, loss.cause, notes);
    return finish(loss.cause, lv, [], true);
  }
  if (labelPending) notes.push("label_pending");
  else {
    if (underFloor(l)) return finish("under_floor", pickLever(l, "under_floor", notes));
    if (thinProfit(l)) return finish("thin_profit_hold", pickLever(l, "thin_profit_hold", notes));
  }

  // Funnel.
  const f = funnelCause(l);
  if (f) {
    const skip: Lever[] = [];
    if (f.cause === "low_impressions" && !profitOk(l)) skip.push("ads");
    // First unfrozen lever for the funnel cause; if plan 67 would refuse its experiment,
    // name visibility_first instead (amendment 2026-12-20).
    const refused = l.plan67_refused_levers ?? [];
    const want = pickLever({ ...l, plan67_refused_levers: [] }, f.cause, notes, skip);
    if (want !== "none" && refused.includes(want)) {
      notes.push("plan67_refused:" + want);
      return finish("visibility_first", pickLever(l, "visibility_first", notes), f.flags);
    }
    return finish(f.cause, want, f.flags);
  }
  if (labelPending) return finish("label_pending", "none");
  return finish("healthy", "none");
}

// Variation group = one listing. Rows sharing item_group_key (or ebay_listing_id) collapse to one.
export function groupListings(rows: ListingFacts[]): ListingFacts[] {
  const byKey = new Map<string, ListingFacts>();
  for (const r of rows) {
    const key = String(r.item_group_key || r.ebay_listing_id || r.sku);
    const prev = byKey.get(key);
    if (!prev) { byKey.set(key, { ...r, variation_skus: [...(r.variation_skus ?? []), r.sku] }); continue; }
    prev.variation_skus = [...(prev.variation_skus ?? []), r.sku];
    prev.ebay_do_not_list = !!(prev.ebay_do_not_list || r.ebay_do_not_list);
    prev.site_only_backorder = !!(prev.site_only_backorder || r.site_only_backorder);
    prev.family_frozen_levers = [...new Set([...(prev.family_frozen_levers ?? []), ...(r.family_frozen_levers ?? [])])];
    if (!prev.open_experiment && r.open_experiment) prev.open_experiment = r.open_experiment;
  }
  return [...byKey.values()];
}

export function diagnoseCatalog(rows: ListingFacts[]): Diagnosis[] {
  return groupListings(rows).map(diagnoseListing);
}

// Write gate: the optimizer may write only the diagnosed lever, never for protected, frozen,
// teach-only, or open-experiment listings, and never with a missing diagnosis.
export function canWriteLever(d: Diagnosis | null | undefined, l: ListingFacts, lever: Lever): { allow: boolean; reason: string | null } {
  if (!d) return { allow: false, reason: "missing_diagnosis" };
  const prot = protectedReason(l);
  if (prot || d.excluded) return { allow: false, reason: "protected:" + (prot ?? "excluded") };
  if (lever === "none" || d.lever === "none") return { allow: false, reason: "lever_none" };
  if (lever !== d.lever) return { allow: false, reason: "not_named_lever" };
  if (l.open_experiment) return { allow: false, reason: "open_experiment" };
  if ((l.family_frozen_levers ?? []).includes(lever)) return { allow: false, reason: "family_freeze" };
  if (l.family_role === "teach_only" || l.family_role === "excluded") return { allow: false, reason: "family_" + l.family_role };
  if (lever === "price" && num(l.price_usd) !== null && d.proposed_price_usd !== null && d.proposed_price_usd < (l.price_usd as number) && (d.cause === "thin_profit_hold" || PROFIT_CAUSES.includes(d.cause as Cause))) {
    return { allow: false, reason: "no_price_cut_on_profit_cause" };
  }
  return { allow: true, reason: null };
}

// ---- Phase 5: rank and fail-closed rules ----
// README locks: Rank (expected profit; agent may reorder; existing caps stop the night),
// Fail closed (failed pass or missing diagnosis holds listing writes), Usage (70% / away skip).

// Listing-optimizer write kinds held by fail-closed. Qty sync, revive, seller offers, and
// listing create keep their own paths and are never held here.
export const HELD_WRITE_KINDS: readonly string[] = [
  "title", "description", "photos", "price", "ads", "best_offer", "site_price",
  "category", "item_specifics", "multi_buy", "pack",
];
export const UNHELD_WRITE_KINDS: readonly string[] = ["qty_sync", "revive", "seller_offer", "listing_create"];
export const USAGE_SKIP_PCT = 70;

export interface RankedDiagnosis extends Diagnosis {
  rank: number | null; // 1 = first; null = not actionable (excluded, lever none)
  expected_profit_usd: number;
  rank_source: "diagnosis" | "agent";
  rank_reason: string | null;
  lever_source: "diagnosis" | "agent";
  listing: ListingFacts;
}

// Expected profit of acting on the named lever. Caller may pass expected_profit_usd; else
// per-unit profit (plus the under-floor raise) times 30-day units, at least 1.
export function expectedProfit(l: ListingFacts & { expected_profit_usd?: number | null }, d: Diagnosis): number {
  const given = num(l.expected_profit_usd);
  if (given !== null) return r2(given);
  const unit = Math.max(0, num(l.profit_per_unit_usd) ?? 0);
  const price = num(l.price_usd);
  const raise = d.proposed_price_usd !== null && price !== null && d.proposed_price_usd > price ? d.proposed_price_usd - price : 0;
  const units = Math.max(1, num(l.traffic?.sales_30d) ?? 0);
  return r2((unit + raise) * units);
}

function groupFacts(rows: ListingFacts[]): ListingFacts[] { return groupListings(rows); }

// Catalog rank by expected profit (desc, ties by sku). Excluded or lever-none rows get rank null.
export function rankCatalog(rows: ListingFacts[]): RankedDiagnosis[] {
  const facts = groupFacts(rows);
  const all = facts.map((l) => {
    const d = diagnoseListing(l);
    return { ...d, rank: null as number | null, expected_profit_usd: expectedProfit(l, d), rank_source: "diagnosis" as const, rank_reason: null, lever_source: "diagnosis" as const, listing: l };
  });
  const act = all.filter((x) => !x.excluded && x.lever !== "none")
    .sort((a, b) => b.expected_profit_usd - a.expected_profit_usd || (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0));
  act.forEach((x, i) => { x.rank = i + 1; });
  const rest = all.filter((x) => x.rank === null);
  return [...act, ...rest];
}

export interface AgentReview {
  order?: { sku: string; reason?: string | null }[] | null; // proposed top-first order
  lever_changes?: { sku: string; lever: Lever; reason?: string | null }[] | null;
}
export interface ReviewContext { usage_pct?: number | null; away?: boolean | null; }

export function agentSkips(ctx: ReviewContext | null | undefined): string | null {
  if (ctx?.away) return "away";
  const u = num(ctx?.usage_pct);
  if (u !== null && u >= USAGE_SKIP_PCT) return "usage_70";
  return null;
}

// Apply KK Listings (or Smojo) review. Skip keeps the diagnosis lever and rank. A reorder or lever
// change without a data reason is ignored. A lever change must stay inside the cause's levers and
// not be family-frozen or plan 67 refused.
export function applyAgentReview(ranked: RankedDiagnosis[], review: AgentReview | null | undefined, ctx?: ReviewContext | null):
  { ranked: RankedDiagnosis[]; status: "applied" | "skipped" | "none"; skip_reason: string | null; ignored: string[] } {
  const copy = ranked.map((x) => ({ ...x, hold_notes: [...x.hold_notes] }));
  const skip = agentSkips(ctx);
  if (skip) return { ranked: copy, status: "skipped", skip_reason: skip, ignored: [] };
  if (!review) return { ranked: copy, status: "none", skip_reason: null, ignored: [] };
  const ignored: string[] = [];
  const has = (r: unknown) => typeof r === "string" && r.trim().length > 0;
  const by = new Map(copy.map((x) => [normSku(x.sku), x]));
  for (const c of review.lever_changes ?? []) {
    const x = by.get(normSku(c.sku));
    if (!x) { ignored.push("lever:" + c.sku + ":unknown"); continue; }
    if (!has(c.reason)) { ignored.push("lever:" + c.sku + ":no_reason"); continue; }
    if (x.excluded || !x.cause || !CAUSE_LEVERS[x.cause].includes(c.lever)) { ignored.push("lever:" + c.sku + ":outside_cause"); continue; }
    const b = leverBlocked(x.listing, c.lever);
    if (b) { ignored.push("lever:" + c.sku + ":" + b); continue; }
    x.lever = c.lever; x.lever_source = "agent"; x.rank_reason = x.rank_reason ?? (c.reason as string);
  }
  const act = copy.filter((x) => x.rank !== null).sort((a, b) => (a.rank as number) - (b.rank as number));
  const front: RankedDiagnosis[] = [];
  for (const o of review.order ?? []) {
    const x = by.get(normSku(o.sku));
    if (!x || x.rank === null) { ignored.push("order:" + o.sku + ":not_actionable"); continue; }
    if (!has(o.reason)) { ignored.push("order:" + o.sku + ":no_reason"); continue; }
    if (front.includes(x)) continue;
    x.rank_source = "agent"; x.rank_reason = o.reason as string; front.push(x);
  }
  const ordered = [...front, ...act.filter((x) => !front.includes(x))];
  ordered.forEach((x, i) => { x.rank = i + 1; });
  return { ranked: [...ordered, ...copy.filter((x) => x.rank === null)], status: "applied", skip_reason: null, ignored };
}

export interface NightGate { hold_all: boolean; reason: string | null; missing: string[]; }

// Fail closed: a failed pass, or an active listing without today's diagnosis, holds listing writes.
export function nightGate(passOk: boolean, activeSkus: string[], ranked: RankedDiagnosis[] | null | undefined): NightGate {
  if (!passOk || !ranked) return { hold_all: true, reason: "diagnosis_pass_failed", missing: [] };
  const have = new Set<string>();
  for (const d of ranked) { have.add(normSku(d.sku)); for (const v of d.listing.variation_skus ?? []) have.add(normSku(v)); }
  const missing = activeSkus.map(normSku).filter((s) => !have.has(s));
  return missing.length ? { hold_all: true, reason: "missing_diagnosis", missing } : { hold_all: false, reason: null, missing: [] };
}

export function writeKindHeld(kind: string, gate: NightGate): boolean {
  if (UNHELD_WRITE_KINDS.includes(kind)) return false;
  return gate.hold_all && HELD_WRITE_KINDS.includes(kind);
}

// Existing caps take the top of the rank: listings whose lever is this lever, in rank order,
// passing the write gate, up to cap. Holds return nothing.
export function takeCap(ranked: RankedDiagnosis[], lever: Lever, cap: number, gate: NightGate): RankedDiagnosis[] {
  if (gate.hold_all || !(cap > 0)) return [];
  return ranked.filter((x) => x.rank !== null && x.lever === lever && canWriteLever(x, x.listing, lever).allow)
    .sort((a, b) => (a.rank as number) - (b.rank as number)).slice(0, Math.floor(cap));
}
