// KK Brain plan 72 winner cloning and impression growth -- phase 6.
// Pulse mode "growth_scan" (proposals only). Loads teachers, family map, patterns, refusals, anti-patterns,
// diagnoses, taxonomy cache, listings with quantity and velocity, plan 61 rank rows, plan 71 market context,
// runs the phase 3-5 pure cores, and writes only brain_growth_proposals and brain_growth_antipatterns.
// dry_run is the default: it evaluates every proposal kind regardless of the *_enabled flags and writes
// dry_run = true rows only. A real run (dry_run = false) writes real rows only for kinds whose flag is on
// (clone / aspect_fill have no flag and are proposal-only rows).
// No eBay call, no listing write, no experiment, no decision, no bell. No Deno, no node:*, no network imports.
// Listing item specifics are not stored in any table (phase 1 finding d) and reading them live is an eBay call,
// so aspect_fill is evaluated only for listings whose current specifics are supplied (fixtures); otherwise the
// listing is counted as aspects_unknown and skipped (never treated as "all specifics missing").

import { isCloneTeacher, planCloneProposals, planAntipatterns, normSku } from "./winnerCloneCore.ts";
import { planAspectFills, type AspectListing, type AspectValueMap, type CategoryAspect } from "./aspectGapCore.ts";
import { isProvenConverter, planAdBoost, rankAdBoosts, protectionReason } from "./growthWinnerCore.ts";
import { planAdTaper, planMarginRecovery, planFreshRelist } from "./growthLifecycleCore.ts";
import { conservativeLandedUsd, conservativeLabelUsd, type VariantCostRow } from "./brainPriceFloor.ts";
import { loadEnvelopePolicyCache, isEnvelopeListing, type EnvelopePolicyCache } from "./brainEnvelopeLabel.ts";

export const GROWTH_SCAN_MODE = "growth_scan";
export const GROWTH_KINDS = ["clone", "aspect_fill", "ad_boost", "margin_recovery_price", "ad_taper", "fresh_relist"] as const;
export type GrowthKind = typeof GROWTH_KINDS[number];
/** Flag gating real (non-dry) rows per kind. null = no flag column exists; the kind is proposal-only and allowed. */
export const KIND_FLAG: Record<GrowthKind, string | null> = {
  clone: null,
  aspect_fill: null,
  ad_boost: "winner_ad_enabled",
  margin_recovery_price: "margin_recovery_enabled",
  ad_taper: "ad_taper_enabled",
  fresh_relist: "fresh_relist_enabled",
};
const FROZEN = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054", "KK-0067", "KK-0069", "KK-0067-0069B"];
const DNL = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054", "KK-0033", "KK-0005"];
const OPEN_STATUSES = ["proposed", "active"];
const DAY = 86400000;

type Row = Record<string, unknown>;
// deno-lint-ignore no-explicit-any
type Sb = any;

const str = (v: unknown): string => String(v ?? "").trim();
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
const obj = (v: unknown): Row => (v && typeof v === "object" && !Array.isArray(v) ? v as Row : {});
const catOf = (v: unknown): string | null => (str(v) || null);
const daysBetween = (from: unknown, now: Date): number | null => {
  const t = Date.parse(str(from));
  return Number.isFinite(t) ? Math.floor((now.getTime() - t) / DAY) : null;
};

export interface GrowthSources {
  config: Row | null;
  products: Row[];
  variants?: Row[];
  label_cost?: Row[];
  cover?: Row[];
  velocity?: Row[];
  search_ctr?: Row[];
  benchmarks?: Row[];
  diagnoses?: Row[];
  family_members?: Row[];
  family_patterns?: Row[];
  family_refusals?: Row[];
  experiments?: Row[];
  market?: Row[];
  market_config?: Row | null;
  ranks?: Row[];
  taxonomy?: Row[];
  price_offer_config?: Row | null;
  antipatterns?: Row[];
  growth_proposals?: Row[];
  /** listing_id -> current item specifics. Absent listing = unknown (aspect_fill skipped). */
  listing_aspects?: Record<string, AspectValueMap>;
  /** sku -> own product facts usable as aspect values. */
  product_facts?: Record<string, AspectValueMap>;
}

export interface GrowthProposalRow {
  kind: GrowthKind;
  ebay_listing_id: string;
  sku: string;
  product_id: string | null;
  family_key: string | null;
  ebay_category_id: string | null;
  pattern_key: string;
  payload: Record<string, unknown>;
  priority_score: number | null;
  growth_rank_score: number | null;
  status: "proposed";
  dry_run: boolean;
}

export interface AntipatternInsert {
  scope: "family" | "category";
  family_key: string | null;
  ebay_category_id: string | null;
  lever: string;
  pattern_key: string;
  reverted_count: number;
  experiment_ids: string[];
  first_reverted_at: string;
  last_reverted_at: string;
  expires_at: string;
  status: "active";
}

export interface GrowthScanPlan {
  proposals: GrowthProposalRow[];
  antipatterns_new: AntipatternInsert[];
  antipatterns_all: Row[];
  skipped: Record<string, { sku: string; reason: string }[]>;
  kinds_written: GrowthKind[];
  kinds_flag_off: GrowthKind[];
  aspects_unknown: string[];
  boost_evaluations: { sku: string; ok: boolean; reasons: string[] }[];
}

interface Listing {
  product_id: string | null;
  sku: string;
  nsku: string;
  listing_id: string;
  family_key: string | null;
  near_duplicate_of: string | null;
  ebay_category_id: string | null;
  title: string;
  ebay_do_not_list: boolean;
  backorder: boolean;
  frozen: boolean;
  protected_reason: string | null;
  price_cents: number | null;
  ad_rate_pct: number | null;
  ad_id: string | null;
  qty_available: number | null;
  units_30d: number | null;
  ebay_units_30d: number | null;
  ebay_last_sold_at: string | null;
  smoothed: number | null;
  p75: number | null;
  ctr_usable: boolean;
  search_impressions_30d: number | null;
  priority_score: number | null;
  ctr_exhausted: boolean;
  ctr_exhausted_targets: string[];
  open_levers: Set<string>;
  last_change_days: number | null;
  last_price_change_days: number | null;
  ad_changed_within_churn: boolean;
  market: Row | null;
  floor: { landedUsd: number | null; labelUsd: number | null; weightG: number | null; standardEnvelope?: boolean | null; envelopePaidUsd?: number | null } | null;
  rank_history: { observed_on: string; rank: number | null }[];
  organic_rank: number | null;
  rank_observed_on: string | null;
  applied_ad_boost: boolean;
}

function indexBy<T extends Row>(rows: readonly T[] | undefined, key: (r: T) => string): Map<string, T> {
  const m = new Map<string, T>();
  for (const r of rows ?? []) { const k = key(r); if (k && !m.has(k)) m.set(k, r); }
  return m;
}

export function buildListings(src: GrowthSources, now: Date): Listing[] {
  const fam = indexBy(src.family_members, (r) => normSku(r.sku));
  const cover = indexBy(src.cover, (r) => normSku(r.sku));
  const vel = indexBy(src.velocity, (r) => normSku(r.sku));
  const ctr = indexBy(src.search_ctr, (r) => normSku(r.product_code));
  const diag = indexBy([...(src.diagnoses ?? [])].sort((a, b) => str(b.diag_date).localeCompare(str(a.diag_date))), (r) => normSku(r.sku));
  const market = indexBy(src.market, (r) => normSku(r.sku));
  const label = indexBy(src.label_cost, (r) => normSku(r.sku));
  const variantsBy = new Map<string, Row[]>();
  for (const v of src.variants ?? []) { const k = str(v.product_id); if (!variantsBy.has(k)) variantsBy.set(k, []); variantsBy.get(k)!.push(v); }
  const bench = src.benchmarks ?? [];
  const store = bench.find((b) => str(b.basis) === "store");
  const appliedBoost = new Set((src.growth_proposals ?? []).filter((p) => str(p.kind) === "ad_boost" && str(p.status) === "applied").map((p) => str(p.ebay_listing_id)));

  const ranksByListing = new Map<string, { observed_on: string; rank: number | null }[]>();
  const ranksBySku = new Map<string, { observed_on: string; rank: number | null }[]>();
  for (const r of src.ranks ?? []) {
    if (r.is_test === true || r.voided_at) continue;
    const raw = obj(r.raw);
    if (raw.kind !== undefined && str(raw.kind) !== "visibility_rank_probe") continue;
    const ob = { observed_on: str(r.observed_on).slice(0, 10), rank: num(raw.position) };
    const lid = str(raw.listing_id);
    if (lid) { if (!ranksByListing.has(lid)) ranksByListing.set(lid, []); ranksByListing.get(lid)!.push(ob); }
    const k = normSku(r.sku);
    if (k) { if (!ranksBySku.has(k)) ranksBySku.set(k, []); ranksBySku.get(k)!.push(ob); }
  }

  const out: Listing[] = [];
  for (const p of src.products ?? []) {
    const sku = str(p.code);
    const listing_id = str(p.ebay_listing_id);
    if (!sku || !listing_id) continue;
    const k = normSku(sku);
    const fm = fam.get(k), cv = cover.get(k), vl = vel.get(k), sc = ctr.get(k), dg = diag.get(k), mk = market.get(k);
    const ev = obj(dg?.evidence);
    const traffic = obj(ev.traffic);
    const cat = catOf(p.ebay_category_id);
    const cb = bench.find((b) => str(b.basis) === "category" && str(b.group_key) === cat);
    const p75 = num(cb && cb.meets_min === true ? cb.p75_search_ctr : store?.p75_search_ctr);
    const variants = variantsBy.get(str(p.id)) ?? [];
    const landed = conservativeLandedUsd({ unit_cost: p.unit_cost, weight_g: p.weight_g }, variants as VariantCostRow[]);
    const lc = label.get(k);
    const avgLabel = lc && num(lc.avg_label_cents) !== null ? (num(lc.avg_label_cents) as number) / 100 : null;
    const ship = { standardEnvelope: p.standard_envelope === true, envelopePaidUsd: num(p.envelope_paid_usd) };
    const labelUsd = conservativeLabelUsd(num(p.weight_g), avgLabel, null, ship);
    const hist = (ranksByListing.get(listing_id) ?? ranksBySku.get(k) ?? []).slice().sort((a, b) => b.observed_on.localeCompare(a.observed_on));
    const openLevers = new Set<string>();
    let lastChange: number | null = null, lastPrice: number | null = null, adChurn = false;
    for (const e of src.experiments ?? []) {
      if (normSku(e.sku) !== k || e.is_test === true) continue;
      const st = str(e.status), lv = str(e.lever).replace(/^ebay_/, "");
      if (OPEN_STATUSES.includes(st)) openLevers.add(lv);
      if (st === "proposed") continue;
      const d = daysBetween(e.closed_at ?? e.started_at ?? e.created_at, now);
      if (d === null) continue;
      if (lastChange === null || d < lastChange) lastChange = d;
      if (lv === "price" && (lastPrice === null || d < lastPrice)) lastPrice = d;
      if (lv === "ads" && d < 14) adChurn = true;
    }
    const exhLevers = Array.isArray(obj(ev.exhaustion).failed_levers) ? (obj(ev.exhaustion).failed_levers as unknown[]).map(str) : [];
    out.push({
      product_id: str(p.id) || null,
      sku, nsku: k, listing_id,
      family_key: str(fm?.family_key) || null,
      near_duplicate_of: str(fm?.near_duplicate_of) || null,
      ebay_category_id: cat,
      title: str(p.name),
      ebay_do_not_list: p.ebay_do_not_list === true || DNL.includes(k),
      backorder: p.site_only_backorder === true,
      frozen: FROZEN.includes(k),
      protected_reason: protectionReason({ sku, ebay_do_not_list: p.ebay_do_not_list === true, backorder: p.site_only_backorder === true }),
      price_cents: num(p.ebay_price_cents),
      ad_rate_pct: num(p.ebay_ad_rate_pct),
      ad_id: str(p.ebay_ad_id) || null,
      qty_available: cv ? num(cv.available) : null,
      units_30d: vl ? num(vl.units_30d) : null,
      ebay_units_30d: vl ? num(vl.ebay_units_30d) : null,
      ebay_last_sold_at: str(vl?.ebay_last_sold_at) || null,
      smoothed: num(ev.smoothed_search_ctr ?? traffic.smoothed_search_ctr),
      p75,
      ctr_usable: sc?.usable === true,
      search_impressions_30d: sc ? num(sc.search_impressions_30d) : num(ev.search_impressions_30d),
      priority_score: dg ? num(dg.priority_score) : null,
      ctr_exhausted: obj(ev.exhaustion).exhausted === true || traffic.ctr_exhausted === true,
      ctr_exhausted_targets: exhLevers,
      open_levers: openLevers,
      last_change_days: lastChange,
      last_price_change_days: lastPrice,
      ad_changed_within_churn: adChurn,
      market: mk ?? null,
      floor: landed === null ? null : { landedUsd: landed, labelUsd, weightG: num(p.weight_g), standardEnvelope: ship.standardEnvelope, envelopePaidUsd: ship.envelopePaidUsd },
      rank_history: hist,
      organic_rank: hist.length ? hist[0].rank : null,
      rank_observed_on: hist.length ? hist[0].observed_on : null,
      applied_ad_boost: appliedBoost.has(listing_id),
    });
  }
  return out;
}

function marketCtx(l: Listing, maxAge: number | null) {
  const m = l.market;
  if (!m) return null;
  const age = num(m.comps_age_days);
  return {
    top10_median_landed: num(m.top10_median_landed),
    median_unit: "cents" as const,
    priced_below_market: typeof m.priced_below_market === "boolean" ? m.priced_below_market : null,
    thin_market: m.thin_market === true,
    comps_age_days: age,
    fresh: age === null ? null : age <= (maxAge ?? 7),
    demand_tier: str(m.demand_tier) || null,
    sell_through_rate: num(m.sell_through_rate),
  };
}

function winnerFields(l: Listing) {
  return {
    sku: l.sku,
    listing_id: l.listing_id,
    ebay_do_not_list: l.ebay_do_not_list,
    backorder: l.backorder,
    frozen: l.frozen,
    ctr_usable: l.ctr_usable,
    smoothed_search_ctr: l.smoothed,
    p75_search_ctr: l.p75,
    sales_30d: l.ebay_units_30d ?? l.units_30d,
    qty_available: l.qty_available,
    open_price_experiment: l.open_levers.has("price"),
    open_ads_experiment: l.open_levers.has("ads"),
    open_best_offer_experiment: l.open_levers.has("best_offer"),
    price_cents: l.price_cents,
    floor: l.floor,
  };
}

/** Pure planner: sources in, proposal rows + new anti-pattern rows out. */
export function planGrowthScan(src: GrowthSources, opts: { dryRun: boolean; now?: Date }): GrowthScanPlan {
  const now = opts.now ?? new Date();
  const dry = opts.dryRun !== false;
  const ncfg: Row = {};
  for (const [k, v] of Object.entries(src.config ?? {})) ncfg[k] = typeof v === "string" && v !== "" && Number.isFinite(Number(v)) ? Number(v) : v;
  const evalCfg: Row = { ...ncfg, now: now.toISOString() };
  // Dry run evaluates every kind regardless of the *_enabled flags.
  if (dry) for (const f of ["winner_ad_enabled", "margin_recovery_enabled", "ad_taper_enabled", "fresh_relist_enabled"]) evalCfg[f] = true;
  const kindsWritten = GROWTH_KINDS.filter((k) => { const f = KIND_FLAG[k]; return dry || f === null || ncfg[f] === true; });
  const kindsOff = GROWTH_KINDS.filter((k) => !kindsWritten.includes(k));

  const listings = buildListings(src, now);
  const bySku = new Map(listings.map((l) => [l.nsku, l]));
  const maxAge = num(obj(src.market_config).max_comps_age_days);
  const skipped: GrowthScanPlan["skipped"] = {};
  const skip = (kind: string, sku: string, reason: string) => { (skipped[kind] ??= []).push({ sku, reason }); };
  const proposals: GrowthProposalRow[] = [];
  const base = (l: Listing, kind: GrowthKind, pattern_key: string, payload: Record<string, unknown>, priority: number | null, rank: number | null): GrowthProposalRow => ({
    kind, ebay_listing_id: l.listing_id, sku: l.sku, product_id: l.product_id, family_key: l.family_key,
    ebay_category_id: l.ebay_category_id, pattern_key, payload, priority_score: priority, growth_rank_score: rank,
    status: "proposed", dry_run: dry,
  });

  // ---- anti-patterns (phase 3) ----
  const famOf = indexBy(src.family_members, (r) => normSku(r.sku));
  const prodOf = indexBy(src.products, (r) => normSku(r.code));
  const closed = (src.experiments ?? []).map((e) => {
    const k = normSku(e.sku);
    return { ...e, family_key: str(e.family_key) || str(famOf.get(k)?.family_key) || null, ebay_category_id: catOf(e.ebay_category_id) ?? catOf(prodOf.get(k)?.ebay_category_id) } as Row;
  });
  const existingAnti = (src.antipatterns ?? []).filter((a) => (str(a.status) || "active") === "active");
  const planned = planAntipatterns(closed as never, existingAnti as never, evalCfg as never) as unknown as Row[];
  const closedAt = new Map((src.experiments ?? []).map((e) => [str(e.id), str(e.closed_at)]));
  const keyOfAnti = (a: Row) => [str(a.scope), str(a.family_key), str(a.ebay_category_id), str(a.lever), str(a.pattern_key)].join("|");
  const haveAnti = new Set(existingAnti.map(keyOfAnti));
  const antipatterns_new: AntipatternInsert[] = [];
  for (const a of planned) {
    if (haveAnti.has(keyOfAnti(a))) continue;
    const ids = Array.isArray(a.experiment_ids) ? (a.experiment_ids as unknown[]).map(str).filter(Boolean) : [];
    if (ids.length < 2 || !a.expires_at) continue;
    const times = ids.map((id) => closedAt.get(id)).filter((t): t is string => !!t).sort();
    const last = str(a.last_reverted_at) || times[times.length - 1];
    if (!last) continue;
    antipatterns_new.push({
      scope: str(a.scope) === "category" ? "category" : "family",
      family_key: (a.family_key as string | null) ?? null,
      ebay_category_id: a.ebay_category_id == null ? null : str(a.ebay_category_id),
      lever: str(a.lever), pattern_key: str(a.pattern_key),
      reverted_count: Math.max(2, ids.length),
      experiment_ids: ids,
      first_reverted_at: times[0] ?? last,
      last_reverted_at: last,
      expires_at: str(a.expires_at),
      status: "active",
    });
  }
  const antipatterns_all: Row[] = [...existingAnti, ...(antipatterns_new as unknown as Row[])];

  // ---- clone proposals (phase 3) ----
  const cloneListing = (l: Listing) => ({
    sku: l.sku, family_key: l.family_key, ebay_category_id: l.ebay_category_id,
    smoothed_search_ctr: l.smoothed, priority_score: l.priority_score,
    demand_tier: str(l.market?.demand_tier) || null,
    ebay_do_not_list: l.ebay_do_not_list, backorder: l.backorder, frozen: l.frozen,
    near_duplicate_hold: !!l.near_duplicate_of,
    open_experiment: l.open_levers.size > 0,
    days_since_lever_change: l.last_change_days,
    ctr_exhausted: l.ctr_exhausted,
    ctr_exhausted_targets: l.ctr_exhausted_targets,
    live_title: l.title,
  });
  const teachers = closed.filter((e) => isCloneTeacher(e as never) && (daysBetween(e.closed_at, now) ?? 999) <= 90);
  const cloneSeen = new Set<string>();
  for (const t of teachers) {
    const tl = bySku.get(normSku(t.sku));
    const teacher = { ...t, smoothed_search_ctr: num(t.smoothed_search_ctr) ?? tl?.smoothed ?? null, live_title: tl?.title ?? null };
    const tfam = str(t.family_key), tcat = str(t.ebay_category_id);
    const famList = listings.filter((l) => tfam && l.family_key === tfam).map(cloneListing);
    const catList = listings.filter((l) => tcat && l.ebay_category_id === tcat).map(cloneListing);
    const res = planCloneProposals(teacher as never, famList as never, catList as never, (src.family_patterns ?? []) as never,
      (src.family_refusals ?? []) as never, antipatterns_all as never, null, evalCfg as never);
    for (const s of res.skipped) skip("clone", s.sku, s.reason);
    if (!res.teacher_ok && res.reason) skip("clone", str(t.sku), "teacher:" + res.reason);
    for (const p of res.proposals) {
      const rl = bySku.get(normSku(p.receiver_sku));
      if (!rl || rl.protected_reason) { skip("clone", p.receiver_sku, rl?.protected_reason ?? "no_listing"); continue; }
      const dk = rl.listing_id + "|" + p.pattern_key;
      if (cloneSeen.has(dk)) continue;
      cloneSeen.add(dk);
      proposals.push(base(rl, "clone", p.pattern_key, { ...p, evidence_flag: "winner_clone" }, p.priority_score, p.growth_rank_score));
    }
  }

  // ---- aspect fills (phase 4) ----
  const aspectsUnknown: string[] = [];
  const tax = indexBy(src.taxonomy, (r) => str(r.category_id));
  const known = src.listing_aspects ?? {};
  const aspectListings: AspectListing[] = [];
  for (const l of listings) {
    const la = known[l.listing_id] ?? known[l.sku];
    if (!la) { if (!l.protected_reason) aspectsUnknown.push(l.sku); continue; }
    const cached = tax.get(l.ebay_category_id ?? "");
    const categoryAspects = (Array.isArray(cached?.aspects) ? cached!.aspects as CategoryAspect[] : []);
    aspectListings.push({
      listing_id: l.listing_id, sku: l.sku, family_key: l.family_key, ebay_category_id: l.ebay_category_id,
      priority_score: l.priority_score, ebay_do_not_list: l.ebay_do_not_list, backorder: l.backorder, frozen: l.frozen,
      categoryAspects, listingAspects: la, productFacts: src.product_facts?.[l.sku] ?? src.product_facts?.[l.nsku],
    });
  }
  for (const a of aspectListings) {
    if (!a.family_key) continue;
    const fv: Record<string, string[]> = {};
    for (const b of aspectListings) {
      if (b === a || b.family_key !== a.family_key) continue;
      for (const [name, v] of Object.entries(b.listingAspects ?? {})) {
        const vals = (Array.isArray(v) ? v : [v]).map(str).filter(Boolean);
        if (vals.length === 1) (fv[name] ??= []).push(vals[0]);
      }
    }
    a.familyValues = fv;
  }
  const aspectPlan = planAspectFills(aspectListings, { aspect_fill_daily_cap: num(ncfg.aspect_fill_daily_cap) });
  for (const s of aspectPlan.skipped) skip("aspect_fill", s.sku, s.reason);
  for (const p of aspectPlan.proposals) {
    const l = listings.find((x) => x.listing_id === p.listing_id);
    if (!l || l.protected_reason) continue;
    proposals.push(base(l, "aspect_fill", p.fills.map((f) => f.aspect).sort().join("+"), { ...p, category_counts: aspectPlan.category_counts, evidence_flag: "aspect_gap" }, l.priority_score, null));
  }

  // ---- ad boost (phase 5) ----
  const poc = src.price_offer_config ?? {};
  const exposureSum = (src.products ?? []).filter((p) => str(p.ebay_status) === "active").reduce((s, p) => s + Math.max(0, num(p.ebay_ad_rate_pct) ?? 0), 0);
  const protectedCampaigns = Array.isArray(poc.protected_campaign_ids) ? (poc.protected_campaign_ids as unknown[]).map(str) : [];
  const exposure = { exposureSumPct: exposureSum, exposureBaselinePct: num(poc.ad_exposure_baseline_pct), protectedCampaignIds: protectedCampaigns, now: now.toISOString() };
  const boosts: { l: Listing; r: ReturnType<typeof planAdBoost> }[] = [];
  const boostEvals: GrowthScanPlan["boost_evaluations"] = [];
  for (const l of listings) {
    const r = planAdBoost({
      ...winnerFields(l), units_in_window: l.units_30d, organic_rank: l.organic_rank, rank_observed_on: l.rank_observed_on,
      campaign_id: l.ad_id, ad_changed_within_churn: l.ad_changed_within_churn, priority_score: l.priority_score,
      demand_tier: str(l.market?.demand_tier) || null, thin_market: l.market?.thin_market === true,
    }, l.ad_rate_pct ?? 0, evalCfg as never, exposure);
    boostEvals.push({ sku: l.sku, ok: r.ok, reasons: r.reasons });
    if (r.ok) boosts.push({ l, r }); else if (!l.protected_reason) skip("ad_boost", l.sku, r.reasons.join(","));
  }
  const maxBoost = num(ncfg.winner_ad_max_listings) ?? 3;
  rankAdBoosts(boosts.map((b) => ({ ...b, growth_rank_score: b.r.growth_rank_score, sku: b.l.sku }))).forEach((b, i) => {
    if (i >= maxBoost) { skip("ad_boost", b.l.sku, "over_winner_ad_max_listings"); return; }
    proposals.push(base(b.l, "ad_boost", "", { ...b.r.evidence, current_rate_pct: b.r.current_rate_pct, proposed_rate_pct: b.r.proposed_rate_pct, dry_run_only: b.r.dry_run_only, demand_weight: b.r.demand_weight, proposal_only: true, evidence_flag: "proven_converter" }, b.l.priority_score, b.r.growth_rank_score));
  });

  // ---- margin recovery, ad taper, fresh relist (phase 5) ----
  for (const l of listings) {
    const mk = marketCtx(l, maxAge);
    const mr = planMarginRecovery({ ...winnerFields(l), our_landed_cents: num(l.market?.our_landed_cents), days_since_price_change: l.last_price_change_days }, mk, evalCfg as never);
    if (mr.ok && !l.protected_reason) proposals.push(base(l, "margin_recovery_price", "", { ...mr.payload, evidence_flag: "margin_recovery" }, l.priority_score, null));
    else if (!l.protected_reason) skip("margin_recovery_price", l.sku, mr.reasons.join(","));

    const tp = planAdTaper({ ...winnerFields(l), applied_ad_boost: l.applied_ad_boost, campaign_id: l.ad_id }, l.rank_history, l.ad_rate_pct, evalCfg as never, { protectedCampaignIds: protectedCampaigns });
    if (tp.ok && !l.protected_reason) proposals.push(base(l, "ad_taper", "", { ...tp.payload, evidence_flag: "ad_taper" }, l.priority_score, null));
    else if (!l.protected_reason && l.applied_ad_boost) skip("ad_taper", l.sku, tp.reasons.join(","));

    const sinceSale = l.ebay_last_sold_at ? daysBetween(l.ebay_last_sold_at, now) : null;
    const fr = planFreshRelist({
      ...winnerFields(l), days_since_last_sale: sinceSale, sales_60d: sinceSale !== null && sinceSale < 60 ? 1 : null,
      ctr_exhausted: l.ctr_exhausted, search_impressions_30d: l.search_impressions_30d, open_experiment: l.open_levers.size > 0,
    }, mk, evalCfg as never);
    if (fr.ok && !l.protected_reason) proposals.push(base(l, "fresh_relist", "", { ...fr.payload, evidence_flag: "fresh_relist_candidate" }, l.priority_score, null));
    else if (!l.protected_reason) skip("fresh_relist", l.sku, fr.reasons.join(","));
  }

  const allowed = proposals.filter((p) => kindsWritten.includes(p.kind));
  // Safety net: never emit a protected SKU in any kind.
  const safe = allowed.filter((p) => { const l = bySku.get(normSku(p.sku)); return !!l && !l.protected_reason; });
  return {
    proposals: safe, antipatterns_new, antipatterns_all, skipped,
    kinds_written: kindsWritten, kinds_flag_off: kindsOff, aspects_unknown: aspectsUnknown, boost_evaluations: boostEvals,
  };
}

export interface GrowthScanIo {
  loadSources(): Promise<GrowthSources>;
  loadOpenProposals(dryRun: boolean): Promise<Row[]>;
  insertProposals(rows: GrowthProposalRow[]): Promise<number>;
  insertAntipatterns(rows: AntipatternInsert[]): Promise<number>;
}

export async function runGrowthScan(io: GrowthScanIo, opts: { dryRun: boolean; now?: Date }) {
  const dry = opts.dryRun !== false;
  const baseOut = { mode: GROWTH_SCAN_MODE, dry_run: dry, marketplace_writes: 0, listing_writes: 0, ebay_calls: 0 };
  let src: GrowthSources;
  try { src = await io.loadSources(); }
  catch (e) { return { http: 500, body: { ok: false, ...baseOut, error: "growth_sources_unreadable", detail: str(e instanceof Error ? e.message : e).slice(0, 200), written: 0 } }; }
  const plan = planGrowthScan(src, { dryRun: dry, now: opts.now });
  let open: Row[] = [];
  try { open = await io.loadOpenProposals(dry); } catch (e) { return { http: 500, body: { ok: false, ...baseOut, error: "growth_proposals_unreadable", detail: str(e instanceof Error ? e.message : e).slice(0, 200), written: 0 } }; }
  const openKey = new Set(open.map((p) => [str(p.ebay_listing_id), str(p.kind), str(p.pattern_key)].join("|")));
  const fresh = plan.proposals.filter((p) => !openKey.has([p.ebay_listing_id, p.kind, p.pattern_key].join("|")));
  let written = 0, antiWritten = 0;
  try {
    if (fresh.length) written = await io.insertProposals(fresh);
    if (plan.antipatterns_new.length) antiWritten = await io.insertAntipatterns(plan.antipatterns_new);
  } catch (e) {
    return { http: 500, body: { ok: false, ...baseOut, error: "growth_write_failed", detail: str(e instanceof Error ? e.message : e).slice(0, 200), written, antipatterns_written: antiWritten } };
  }
  const kinds: Record<string, number> = {};
  for (const p of plan.proposals) kinds[p.kind] = (kinds[p.kind] ?? 0) + 1;
  return {
    http: 200,
    body: {
      ok: true, ...baseOut,
      kinds, kinds_written: plan.kinds_written, kinds_flag_off: plan.kinds_flag_off,
      proposals: plan.proposals, proposals_planned: plan.proposals.length, already_open: plan.proposals.length - fresh.length,
      written, antipatterns_new: plan.antipatterns_new, antipatterns_written: antiWritten,
      aspects_unknown: plan.aspects_unknown, skipped: plan.skipped, boost_evaluations: plan.boost_evaluations,
    },
  };
}

async function read(sb: Sb, table: string, cols: string, tweak?: (q: Sb) => Sb): Promise<Row[]> {
  let q = sb.from(table).select(cols);
  if (tweak) q = tweak(q);
  const r = await q.limit(5000);
  if (r.error) throw new Error(table + ": " + str(r.error.message ?? r.error));
  return Array.isArray(r.data) ? r.data : [];
}
async function readOptional(sb: Sb, table: string, cols: string, tweak?: (q: Sb) => Sb): Promise<Row[]> {
  try { return await read(sb, table, cols, tweak); } catch { return []; }
}

/** Supabase adapter. Reads DB only (no eBay). Writes only brain_growth_proposals and brain_growth_antipatterns. */
export function supabaseGrowthIo(sb: Sb): GrowthScanIo {
  return {
    async loadSources() {
      const since120 = new Date(Date.now() - 120 * DAY).toISOString();
      const products = await read(sb, "products",
        "id, code, name, ebay_status, ebay_listing_id, ebay_category_id, ebay_do_not_list, site_only_backorder, ebay_price_cents, ebay_ad_rate_pct, ebay_ad_id, unit_cost, weight_g",
        (q) => q.eq("ebay_status", "active").order("code", { ascending: true }));
      // Standard Envelope rule: tag products whose cached eBay fulfillment policy is eBay Standard Envelope.
      const seCache = await loadEnvelopePolicyCache(sb);
      for (const p of products) { p.standard_envelope = isEnvelopeListing(seCache, p as { ebay_listing_id?: unknown; code?: unknown; ebay_sku?: unknown }); p.envelope_paid_usd = seCache.envelopePaidUsd; }
      const ids = products.map((p) => str(p.id)).filter(Boolean);
      const [config, variants, label_cost, cover, velocity, search_ctr, benchmarks, diagnoses, family_members, family_patterns,
        family_refusals, experiments, market, market_config, ranks, taxonomy, price_offer_config, antipatterns, growth_proposals] = await Promise.all([
        read(sb, "brain_growth_config", "*", (q) => q.eq("id", 1)),
        ids.length ? read(sb, "product_variants", "product_id, is_active, stock, unit_cost_override_cents, weight_g_override", (q) => q.in("product_id", ids)) : Promise.resolve([]),
        read(sb, "v_brain_label_cost", "sku, avg_label_cents, product_weight_g"),
        read(sb, "v_brain_sku_cover", "product_id, sku, available, days_of_cover"),
        read(sb, "v_brain_sku_velocity", "product_id, sku, units_30d, ebay_units_30d, units_per_day_30d, ebay_last_sold_at"),
        read(sb, "v_brain_search_ctr_30d", "listing_id, product_code, ebay_category_id, search_impressions_30d, search_views_30d, search_ctr_30d, usable"),
        read(sb, "v_brain_search_ctr_benchmark", "basis, group_key, p75_search_ctr, pooled_search_ctr, meets_min"),
        read(sb, "brain_listing_diagnoses", "diag_date, ebay_listing_id, sku, lever, priority_score, evidence", (q) => q.order("diag_date", { ascending: false })),
        read(sb, "brain_family_members", "sku, family_key, role, near_duplicate_of"),
        read(sb, "brain_family_patterns", "family_key, lever, pattern_key, status, is_test"),
        read(sb, "brain_family_refusals", "family_key, lever, pattern_key, active, is_test", (q) => q.eq("active", true)),
        read(sb, "brain_experiments", "id, sku, lever, change_text, platform, policy_flags, status, outcome, closed_reason, is_test, started_at, closed_at, created_at", (q) => q.gte("created_at", since120)),
        readOptional(sb, "v_brain_market_comps_context", "*"),
        readOptional(sb, "brain_market_comps_config", "*", (q) => q.eq("id", 1)),
        read(sb, "brain_market_comps", "sku, observed_on, raw, is_test, voided_at", (q) => q.eq("source", "ebay_api_own").is("voided_at", null)),
        read(sb, "ebay_category_cache", "category_id, aspects, cached_at"),
        readOptional(sb, "brain_price_offer_config", "id, ad_exposure_baseline_pct, protected_campaign_ids, max_ad_rate_pct", (q) => q.eq("id", 1)),
        read(sb, "brain_growth_antipatterns", "*"),
        read(sb, "brain_growth_proposals", "kind, ebay_listing_id, sku, status, dry_run", (q) => q.eq("kind", "ad_boost").eq("status", "applied")),
      ]);
      return {
        config: config[0] ?? null, products, variants, label_cost, cover, velocity, search_ctr, benchmarks, diagnoses,
        family_members, family_patterns, family_refusals, experiments, market, market_config: market_config[0] ?? null,
        ranks: ranks.filter((r) => str(obj(r.raw).kind) === "visibility_rank_probe"),
        taxonomy, price_offer_config: price_offer_config[0] ?? null, antipatterns, growth_proposals,
      };
    },
    async loadOpenProposals(dryRun) {
      return read(sb, "brain_growth_proposals", "ebay_listing_id, kind, pattern_key, dry_run, status", (q) => q.in("status", ["proposed", "queued"]).eq("dry_run", dryRun));
    },
    async insertProposals(rows) {
      const r = await sb.from("brain_growth_proposals").insert(rows);
      if (r.error) throw new Error("brain_growth_proposals: " + str(r.error.message ?? r.error));
      return rows.length;
    },
    async insertAntipatterns(rows) {
      const r = await sb.from("brain_growth_antipatterns").insert(rows);
      if (r.error) throw new Error("brain_growth_antipatterns: " + str(r.error.message ?? r.error));
      return rows.length;
    },
  };
}

// ---------------------------------------------------------------- diagnosis evidence flags (flags only)

export const GROWTH_EVIDENCE_FLAGS = ["winner_clone", "aspect_gap", "proven_converter", "antipattern_hit", "margin_recovery", "ad_taper", "fresh_relist_candidate"] as const;
const FLAG_BY_KIND: Record<string, string> = {
  clone: "winner_clone", aspect_fill: "aspect_gap", ad_boost: "proven_converter",
  margin_recovery_price: "margin_recovery", ad_taper: "ad_taper", fresh_relist: "fresh_relist_candidate",
};

export interface GrowthFlagContext { proposals: Row[]; antipatterns: Row[]; family_members?: Row[]; listing_categories?: Record<string, string> }

/** Adds plan 72 flags to diagnosis evidence. Never changes cause, lever, rank, or rules_version. */
export function attachGrowthFlags<T extends { sku: string; ebay_listing_id: string; evidence: Record<string, unknown> }>(rows: T[], ctx: GrowthFlagContext | null | undefined): T[] {
  if (!ctx) return rows;
  const famOf = indexBy(ctx.family_members, (r) => normSku(r.sku));
  const openProps = (ctx.proposals ?? []).filter((p) => OPEN_STATUSES.includes(str(p.status)));
  const activeAnti = (ctx.antipatterns ?? []).filter((a) => (str(a.status) || "active") === "active");
  for (const row of rows) {
    const k = normSku(row.sku);
    const lid = str(row.ebay_listing_id);
    const mine = openProps.filter((p) => str(p.ebay_listing_id) === lid || normSku(p.sku) === k);
    const fam = str(famOf.get(k)?.family_key);
    const cat = str(mine.find((p) => str(p.ebay_category_id))?.ebay_category_id) || str(ctx.listing_categories?.[k]);
    const anti = activeAnti.filter((a) => (str(a.scope) === "family" && fam && str(a.family_key) === fam) || (str(a.scope) === "category" && cat && str(a.ebay_category_id) === cat));
    const flags: Record<string, boolean> = {};
    for (const f of GROWTH_EVIDENCE_FLAGS) flags[f] = false;
    for (const p of mine) { const f = FLAG_BY_KIND[str(p.kind)]; if (f) flags[f] = true; }
    flags.antipattern_hit = anti.length > 0;
    row.evidence = {
      ...row.evidence,
      growth: {
        ...flags,
        proposals: mine.map((p) => ({ kind: str(p.kind), pattern_key: str(p.pattern_key), dry_run: p.dry_run === true, status: str(p.status) })),
        antipatterns: anti.map((a) => ({ scope: str(a.scope), lever: str(a.lever), pattern_key: str(a.pattern_key), reverted_count: num(a.reverted_count), expires_at: a.expires_at ?? null })),
      },
    };
  }
  return rows;
}

/** Optional read of plan 72 tables for diagnosis flags. Missing tables = no flags (diagnosis unaffected). */
export async function loadGrowthFlagContext(sb: Sb): Promise<GrowthFlagContext | null> {
  try {
    const [proposals, antipatterns, family_members, products] = await Promise.all([
      read(sb, "brain_growth_proposals", "kind, ebay_listing_id, sku, ebay_category_id, pattern_key, status, dry_run", (q) => q.in("status", ["proposed", "queued"])),
      read(sb, "brain_growth_antipatterns", "scope, family_key, ebay_category_id, lever, pattern_key, reverted_count, expires_at, status", (q) => q.eq("status", "active")),
      read(sb, "brain_family_members", "sku, family_key"),
      read(sb, "products", "code, ebay_category_id"),
    ]);
    const listing_categories: Record<string, string> = {};
    for (const p of products) if (str(p.ebay_category_id)) listing_categories[normSku(p.code)] = str(p.ebay_category_id);
    return { proposals, antipatterns, family_members, listing_categories };
  } catch { return null; }
}
