// KK Brain plan 66 / plan 70 listing diagnosis -- pulse mode "listing_diagnose".
// Reads listing, score, traffic, search-CTR, benchmark, floor, label, experiment, visibility, and family facts,
// runs pure rules (listingDiagnosisCore + CTR benchmark/exhaustion/priority cores), and writes one row per
// active eBay listing (variation group = one row) to brain_listing_diagnoses.
// Writes diagnosis rows only: no marketplace call, no listing write, no decision, no bell.
// Plan 71: reads v_brain_market_comps_context (read-only market comps) into facts.market and evidence.market.
// dry_run writes nothing. DB access is injectable (DiagnosisIo). No Deno, no node:*, no network imports.

import {
  rankCatalog, protectedReason, CAUSE_LEVERS, normSku, attachMarketSaturation,
  type ListingFacts, type RankedDiagnosis, type Lever, type MarketFacts,
} from "./listingDiagnosisCore.ts";
import {
  conservativeLandedUsd, conservativeLabelUsd, minPriceForHardFloor, type VariantCostRow,
} from "./brainPriceFloor.ts";
import { loadEnvelopePolicyCache, isEnvelopeListing, type EnvelopePolicyCache } from "./brainEnvelopeLabel.ts";
import { changeKind, stepForKind, startGate, addDays, etDate, type TrafficDay } from "./brainExperimentStopCore.ts";
import {
  resolveCtrConfig, searchCtrFacts, pickBenchmark, effectiveFloor, classifyCtr,
  type BenchmarkGroup, type SearchCtrFacts,
} from "./listingCtrBenchmarkCore.ts";
import { ctrExhaustion, type ExhaustionExperimentRow } from "./listingCtrExhaustionCore.ts";
import { comparePriority } from "./listingPriorityCore.ts";
import { attachGrowthFlags, loadGrowthFlagContext, type GrowthFlagContext } from "./growthScanMode.ts";

export const LISTING_DIAGNOSE_MODE = "listing_diagnose";
export const DIAGNOSIS_TABLE = "brain_listing_diagnoses";
export const DIAGNOSIS_CONFLICT = "diag_date,ebay_listing_id";
export const RULES_VERSION = 3;
export const OPEN_EXPERIMENT_STATUSES: readonly string[] = ["proposed", "active"];
/**
 * Revive (plan 58) queues a plan 53 pack mark and logs a proposed bundle row for the same single.
 * That row is the pack request itself, not a running experiment, so it must not stamp open_experiment
 * (which left the reviewed lever empty and made bundle_create_auto skip the pack: KK-0010 / KK-0028).
 */
export function isReviveBundleQueueRow(e: { status?: unknown; lever?: unknown; policy_flags?: unknown }): boolean {
  if (String(e?.status ?? "").trim() !== "proposed" || String(e?.lever ?? "").trim() !== "bundle") return false;
  const f = e?.policy_flags && typeof e.policy_flags === "object" ? (e.policy_flags as Record<string, unknown>) : {};
  return f.revive === true && f.revive_route === "plan53_bundle_mark";
}
export const CLOSED_EXPERIMENT_STATUSES: readonly string[] = ["reverted", "inconclusive"];
// Visibility cohort B is impressions_30d < 50 (v_brain_visibility_triage); used as the low band.
export const IMPRESSIONS_LOW_BAND = 50;

type Row = Record<string, unknown>;
// deno-lint-ignore no-explicit-any
type Sb = any;

export interface DiagnosisSources {
  products: Row[];
  variants: Row[];
  listing_health: Row[];
  visibility: Row[];
  visibility_findings: Row[];
  traffic_summary: Row[];
  traffic_days: Row[];
  scores: Row[];
  label_cost: Row[];
  profit_unit: Row[];
  order_parts: Row[];
  experiments: Row[];
  family_members: Row[];
  family_refusals: Row[];
  // Plan 70 additions (optional for backward compatibility with older fixtures):
  ctr_config?: Row | null;
  search_ctr_30d?: Row[];
  search_ctr_benchmark?: Row[];
  closed_experiments?: Row[];
  // Plan 71 (optional): v_brain_market_comps_context rows + brain_market_comps_config row. Absent = no market context.
  market_comps?: Row[];
  market_comps_config?: Row | null;
  market_comps_unavailable?: string | null;
  // Plan 72 phase 6 (optional): open growth proposals + active anti-patterns for evidence.growth flags.
  growth?: GrowthFlagContext | null;
}

export interface DiagnosisIo {
  loadSources(): Promise<DiagnosisSources>;
  /** Upsert diagnosis rows on (diag_date, ebay_listing_id). Returns rows written. */
  writeDiagnoses(rows: DiagnosisRow[]): Promise<number>;
  /** Delete rows for diag_date whose listing is no longer active on eBay (keep = active products' listing ids). Optional. */
  pruneStaleDiagnoses?(diagDate: string, keepListingIds: string[]): Promise<number>;
}

export interface DiagnosisRow {
  diag_date: string;
  ebay_listing_id: string;
  sku: string;
  ebay_item_group_key: string | null;
  is_variation_group: boolean;
  on_site: boolean;
  cause: string;
  lever: string | null;
  site_price_match: boolean;
  also_visibility: boolean;
  hold_reason: string | null;
  label_status: "labeled" | "pending" | "no_sale";
  rank: number;
  expected_profit: number | null;
  priority_score: number | null;
  evidence: Record<string, unknown>;
  rules_version: number;
  source: "listing_diagnose";
}

type FactExtra = ListingFacts & { label_status?: string; score?: number | null };

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string => String(v ?? "").trim();
const cents = (v: unknown): number | null => { const n = num(v); return n === null ? null : n / 100; };

export function etDay(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function indexBy(rows: Row[] | undefined, key: string): Map<string, Row> {
  const m = new Map<string, Row>();
  for (const r of rows ?? []) { const k = normSku(r[key]); if (k && !m.has(k)) m.set(k, r); }
  return m;
}

const FAMILY_LEVER: Record<string, string> = { photo: "photos", specifics: "item_specifics", category: "category", title: "title", description: "description" };
// Plan 67 changeKind lever tokens for diagnosis levers.
const GATE_LEVER: Partial<Record<Lever, string>> = {
  price: "price", ads: "ads", best_offer: "best_offer", title: "title", description: "description",
  photos: "image", category: "category", item_specifics: "specifics", multi_buy: "multi_buy", pack: "bundle",
};
// Plan 70: multi_buy is hygiene, not a diagnosis lever, so it is not a plan 67 gate candidate.
const GATE_CANDIDATES: Lever[] = ["price", "ads", "best_offer", "title", "description", "photos", "category", "item_specifics", "pack"];

function labelKnown(status: unknown, costCents: unknown): boolean {
  const s = str(status).toLowerCase();
  if (!s || s === "pending") return false;
  return num(costCents) !== null;
}

/**
 * Pack/bundle fix: a virtual bundle (pack) variant holds 0 own stock; its sellable qty is the
 * component-derived makeable packs from plan 48 v_inventory_channel_sync_candidates.available_qty_nonneg
 * (= GREATEST(get_channel_sync_available_qty, 0)). Only variants listed in bundleVariantIds are overridden.
 * Pure.
 */
export function applyBundleChannelStock(variants: Row[], bundleVariantIds: Iterable<string>, channelRows: Row[]): Row[] {
  const ids = new Set([...bundleVariantIds].map((x) => str(x)).filter(Boolean));
  if (!ids.size) return variants;
  const qty = new Map<string, number>();
  for (const c of channelRows ?? []) { const k = str(c.variant_id); const n = num(c.available_qty_nonneg); if (k && ids.has(k) && n !== null) qty.set(k, Math.max(0, Math.trunc(n))); }
  return variants.map((v) => { const k = str(v.id); return k && qty.has(k) ? { ...v, bundle_channel_qty: qty.get(k) } : v; });
}

/**
 * Reserve-buffer fix: expected eBay qty is the channel sellable qty
 * (v_inventory_channel_sync_candidates.available_qty_nonneg = on-hand minus active reservations, e.g. the
 * 2-unit eBay reserve), not raw site stock. Applies to every variant with a channel row; variants without
 * one keep their own stock. Pure.
 */
export function applyChannelSellableStock(variants: Row[], channelRows: Row[]): Row[] {
  return applyBundleChannelStock(variants, (variants ?? []).map((v) => str(v.id)), channelRows);
}

/** Build one ListingFacts per active product row from the loaded sources. Pure. */
export function buildListingFacts(src: DiagnosisSources, now: Date = new Date()): FactExtra[] {
  const cfg = resolveCtrConfig(src.ctr_config ?? null);
  const health = indexBy(src.listing_health, "sku");
  const vis = indexBy(src.visibility, "sku");
  const traffic = new Map<string, Row>();
  for (const t of src.traffic_summary ?? []) if (str(t.scope) === "product") { const k = normSku(t.product_code); if (k && !traffic.has(k)) traffic.set(k, t); }
  const scores = new Map<string, Row>();
  for (const s of src.scores ?? []) if (str(s.platform) === "ebay") { const k = normSku(s.sku); if (k) scores.set(k, s); }
  const label = indexBy(src.label_cost, "sku");
  const profit = new Map<string, Row>();
  for (const p of src.profit_unit ?? []) if (str(p.channel) === "ebay") { const k = normSku(p.sku); if (k) profit.set(k, p); }
  const fam = indexBy(src.family_members, "sku");
  const variantsByProduct = new Map<string, Row[]>();
  for (const v of src.variants ?? []) { const k = str(v.product_id); if (!k) continue; variantsByProduct.set(k, [...(variantsByProduct.get(k) ?? []), v]); }

  // Plan 70: search CTR view, benchmarks, floor, and closed experiments.
  const searchByLid = new Map<string, Row>();
  const searchBySku = new Map<string, Row>();
  for (const sc of src.search_ctr_30d ?? []) {
    const lid = str(sc.listing_id); if (lid && !searchByLid.has(lid)) searchByLid.set(lid, sc);
    const k = normSku(sc.product_code); if (k && !searchBySku.has(k)) searchBySku.set(k, sc);
  }
  const benchGroups: BenchmarkGroup[] = (src.search_ctr_benchmark ?? []).map((b) => ({
    basis: str(b.basis) === "category" ? "category" : "store",
    group_key: str(b.group_key) || null,
    listing_count: num(b.listing_count),
    p75_search_ctr: num(b.p75_search_ctr),
    pooled_search_ctr: num(b.pooled_search_ctr),
  }));
  const storeGroup = benchGroups.find((g) => g.basis === "store");
  const floorCtr = effectiveFloor(storeGroup?.p75_search_ctr ?? null, cfg);

  const openExp = new Map<string, Row>();
  for (const e of src.experiments ?? []) {
    if (e.is_test === true || !OPEN_EXPERIMENT_STATUSES.includes(str(e.status))) continue;
    if (isReviveBundleQueueRow(e)) continue;
    const k = normSku(e.sku); if (k && !openExp.has(k)) openExp.set(k, e);
  }
  const closedBySku = new Map<string, ExhaustionExperimentRow[]>();
  for (const e of src.closed_experiments ?? []) {
    const k = normSku(e.sku); if (!k) continue;
    closedBySku.set(k, [...(closedBySku.get(k) ?? []), e as ExhaustionExperimentRow]);
  }

  const findings = new Map<string, Set<string>>();
  for (const f of src.visibility_findings ?? []) {
    if (!["open", "handed_off"].includes(str(f.status))) continue;
    const k = normSku(f.sku); if (!k) continue;
    const set = findings.get(k) ?? new Set<string>(); set.add(str(f.cause)); findings.set(k, set);
  }
  const refusals = new Map<string, Set<string>>();
  for (const r of src.family_refusals ?? []) {
    if (r.active === false || r.is_test === true) continue;
    const k = str(r.family_key); const lv = FAMILY_LEVER[str(r.lever)] ?? str(r.lever);
    const set = refusals.get(k) ?? new Set<string>(); set.add(lv); refusals.set(k, set);
  }

  // Newest eBay order per SKU (single-SKU orders), from v_brain_order_profit_parts.
  const newest = new Map<string, Row>();
  const orders = [...(src.order_parts ?? [])].filter((o) => str(o.channel) === "ebay" && !o.refund_status)
    .sort((a, b) => str(b.order_date).localeCompare(str(a.order_date)));
  for (const o of orders) {
    const codes = Array.isArray(o.product_codes) ? (o.product_codes as unknown[]) : [];
    if (codes.length !== 1) continue;
    const k = normSku(codes[0]); if (k && !newest.has(k)) newest.set(k, o);
  }

  // Plan 67 start gate inputs: daily traffic rows.
  const days = src.traffic_days ?? [];
  let lastImported: string | null = null; const importedDates = new Set<string>();
  for (const d of days) { const k = str(d.metric_date).slice(0, 10); if (!k) continue; importedDates.add(k); if (!lastImported || k > lastImported) lastImported = k; }

  // Plan 71: market comps context by SKU, thresholds from brain_market_comps_config.
  const market = indexBy(src.market_comps, "sku");
  const mc = src.market_comps_config ?? {};
  const MARKET_THRESHOLDS = ["price_gap_pct", "price_below_pct", "max_comps_age_days", "sell_through_high_pct", "sell_through_low_pct", "top10_min_rows", "thin_market_min", "top10_phrase_min_titles"] as const;
  const MARKET_NUMS = ["active_count", "active_median_landed", "top10_n", "top10_median_landed", "our_landed_cents", "our_vs_active_pct", "our_vs_top10_pct",
    "sold_count", "sold_median_landed", "sold_window_days", "sell_through_rate", "top10_free_shipping_pct", "top10_avg_photo_count", "top10_top_rated_pct",
    "our_photo_count", "junk_excluded_count", "comps_age_days"] as const;
  const marketFor = (row: Row | undefined): MarketFacts | null => {
    if (!row) return null;
    const m: Record<string, unknown> = {};
    for (const f of MARKET_NUMS) m[f] = num(row[f]);
    for (const f of MARKET_THRESHOLDS) { const v = num(mc[f]); if (v !== null) m[f] = v; }
    m.sold_source = str(row.sold_source) || "none";
    m.top_competitor_keywords = Array.isArray(row.top_competitor_keywords) ? row.top_competitor_keywords : [];
    m.top10_mobile_phrases = Array.isArray(row.top10_mobile_phrases) ? row.top10_mobile_phrases : [];
    m.our_free_shipping = typeof row.our_free_shipping === "boolean" ? row.our_free_shipping : null;
    m.thin_market = row.thin_market === true;
    m.teardown = row.teardown ?? null;
    m.market_query = str(row.market_query) || null;
    m.snapshot_et_date = str(row.snapshot_et_date).slice(0, 10) || null;
    return m as MarketFacts;
  };

  const out: FactExtra[] = [];
  for (const p of src.products ?? []) {
    if (str(p.ebay_status) !== "active") continue;
    const sku = str(p.code) || str(p.ebay_sku);
    const k = normSku(sku);
    const ebaySku = normSku(p.ebay_sku);
    const lid = str(p.ebay_listing_id) || null;
    const h = health.get(k), v = vis.get(k), t = traffic.get(k), lc = label.get(k), pu = profit.get(k);
    const variants = variantsByProduct.get(str(p.id)) ?? [];

    const priceCents = num(p.ebay_price_cents);
    const price = priceCents !== null ? priceCents / 100 : num(p.price);
    const landed = conservativeLandedUsd({ unit_cost: p.unit_cost, weight_g: p.weight_g }, variants as VariantCostRow[]);
    const avgLabel = lc ? cents(lc.avg_label_cents) : null;
    const ship = { standardEnvelope: p.standard_envelope === true, envelopePaidUsd: num(p.envelope_paid_usd) };
    const labelUsd = conservativeLabelUsd(num(p.weight_g), avgLabel, null, ship);
    const adPct = num(p.ebay_ad_rate_pct) ?? 0;
    const floor = landed === null || labelUsd === null ? null : minPriceForHardFloor({ landed, label: labelUsd, adPct, weightG: num(p.weight_g), standardEnvelope: ship.standardEnvelope, envelopePaidUsd: ship.envelopePaidUsd });

    let kkStock: number | null = null;
    const active = variants.filter((x) => x.is_active !== false);
    if (active.length) kkStock = active.reduce((s, x) => s + (num(x.bundle_channel_qty) ?? num(x.stock) ?? 0), 0);
    else if (v && num(v.site_stock) !== null) kkStock = num(v.site_stock);
    const ebayQty = h ? num(h.cache_available_qty) : null;

    const o = newest.get(k) ?? (ebaySku ? newest.get(ebaySku) : undefined);
    let newestSale: ListingFacts["newest_sale"] = null;
    let labelStatus: "labeled" | "pending" | "no_sale" = "no_sale";
    if (o) {
      const known = labelKnown(o.label_status, o.label_cost_cents);
      labelStatus = known ? "labeled" : "pending";
      newestSale = {
        label_known: known,
        profit_usd: cents(o.profit_cents),
        ad_fee_usd: cents(o.per_order_ad_fee_cents),
        label_cost_usd: cents(o.label_cost_cents),
        fees_usd: cents(o.sale_fee_cents),
        shipping_charged_usd: null,
      };
    }

    const impressions = v ? num(v.impressions_30d) : t ? num(t.ebay_impressions_30d) : null;
    const views = v ? num(v.views_30d) : t ? num(t.ebay_views_30d) : null;
    const ctr = v && num(v.ctr_30d) !== null ? num(v.ctr_30d) : impressions && views !== null ? views / impressions : null;
    const sales = v ? num(v.units_30d) ?? num(v.transactions_30d) : h ? num(h.ebay_units_30d) : null;

    const f = fam.get(k);
    const role = f ? str(f.role) : "";
    const familyKey = f ? str(f.family_key) : "";
    const frozen = familyKey ? [...(refusals.get(familyKey) ?? [])] : [];

    const mine = days.filter((d) => (lid && str(d.listing_id) === lid) || [k, ebaySku].includes(normSku(d.product_code)))
      .map((d) => ({ ...d, metric_date: str(d.metric_date).slice(0, 10) })) as TrafficDay[];
    const refused: string[] = [];
    if (lastImported) {
      for (const lv of GATE_CANDIDATES) {
        const step = stepForKind(changeKind({ lever: GATE_LEVER[lv] ?? lv }));
        if (!step || step === "visibility") continue;
        const g = startGate({ step, rows: mine, as_of: lastImported, imported_days: Math.min(14, importedDates.size) || null });
        if (!g.allowed) refused.push(lv);
      }
    }

    // Plan 70: search CTR verdict + CTR exhaustion.
    const sc = (lid ? searchByLid.get(lid) : undefined) ?? searchBySku.get(k) ?? (ebaySku ? searchBySku.get(ebaySku) : undefined);
    const sFacts: SearchCtrFacts = sc
      ? {
          search_impressions_30d: num(sc.search_impressions_30d) ?? 0,
          search_views_30d: num(sc.search_views_30d) ?? 0,
          search_days: num(sc.search_days) ?? 0,
          search_ctr: num(sc.search_ctr_30d),
          usable: sc.usable === true,
        }
      : searchCtrFacts(
          mine.map((d) => ({ day: d.metric_date, search_impressions: (d as Row).search_impressions as number | null, search_views: (d as Row).search_views as number | null })),
          cfg.search_window_days, cfg, lastImported,
        );
    const catId = str(p.ebay_category_id) || (sc ? str(sc.ebay_category_id) : "") || null;
    const pick = pickBenchmark({ ebay_category_id: catId }, benchGroups, cfg);
    const verdict = classifyCtr({ facts: sFacts, pick, floor: floorCtr, cfg });
    const closedRows = [...(closedBySku.get(k) ?? []), ...(ebaySku && ebaySku !== k ? (closedBySku.get(ebaySku) ?? []) : [])];
    const exh = ctrExhaustion(closedRows, now, cfg);

    const fx = findings.get(k) ?? new Set<string>();
    const exp = openExp.get(k) ?? (ebaySku ? openExp.get(ebaySku) : undefined);
    out.push({
      sku,
      ebay_listing_id: lid,
      item_group_key: str(p.ebay_item_group_key) || null,
      ebay_do_not_list: p.ebay_do_not_list === true ? true : p.ebay_do_not_list === false ? false : null,
      site_only_backorder: p.site_only_backorder === true ? true : p.site_only_backorder === false ? false : null,
      protection_unknown: typeof p.ebay_do_not_list !== "boolean",
      family_role: role === "teach_only" || role === "excluded" ? role : role ? "member" : null,
      family_frozen_levers: frozen,
      ebay_qty: ebayQty,
      kk_stock: kkStock,
      open_experiment: exp ? { lever: str(exp.lever) || null } : null,
      price_usd: price,
      floor_usd: floor,
      profit_per_unit_usd: pu ? cents(pu.profit_per_unit_cents) : null,
      newest_sale: newestSale,
      traffic: {
        impressions_30d: impressions,
        impressions_low: IMPRESSIONS_LOW_BAND,
        ctr,
        cohort_ctr: v ? num(v.best_quartile_ctr) : null,
        views_30d: views,
        sales_30d: sales,
        clicks_30d: views,
        min_clicks: null,
        search_ctr: verdict.search_ctr,
        smoothed_search_ctr: verdict.smoothed_search_ctr,
        prior_ctr: verdict.prior_ctr,
        bayes_prior_impressions: cfg.bayes_prior_impressions,
        search_impressions_30d: verdict.search_impressions_30d,
        search_views_30d: verdict.search_views_30d,
        search_days: verdict.search_days,
        imported_days: importedDates.size,
        ctr_benchmark: verdict.benchmark,
        ctr_floor: verdict.floor,
        ctr_basis: verdict.ctr_basis,
        ctr_thin: verdict.ctr_thin,
        ctr_exhausted: exh.exhausted,
        failed_ctr_levers: exh.failed_levers,
        ctr_exhaust_reasons: exh.reasons,
        ctr_exhaust_experiment_ids: exh.experiment_ids,
        zero_sales_min_views: cfg.zero_sales_min_views,
        priority_funnel_weight: cfg.priority_funnel_weight,
      },
      category_weak: fx.has("category"),
      specifics_missing: fx.has("aspects"),
      plan67_refused_levers: refused,
      on_site: p.is_active === true,
      title: str(p.name) || null,
      market: marketFor(market.get(k) ?? (ebaySku ? market.get(ebaySku) : undefined)),
      label_status: labelStatus,
      score: scores.get(k) ? num(scores.get(k)!.score) : null,
    });
  }
  return attachMarketSaturation(out) as FactExtra[];
}

/** Ranked diagnoses -> table rows. Protected/excluded listings get no row (they never receive writes). */
export function buildDiagnosisRows(facts: ListingFacts[], diagDate: string): { rows: DiagnosisRow[]; excluded: string[]; missing_listing_id: string[] } {
  const ranked: RankedDiagnosis[] = rankCatalog(facts);
  const excluded: string[] = [], missing: string[] = [];
  const act = ranked.filter((x) => x.rank !== null);
  const rest = ranked.filter((x) => x.rank === null && !x.excluded).sort(comparePriority);
  const ordered: { d: RankedDiagnosis; rank: number }[] = [];
  for (const d of act) ordered.push({ d, rank: d.rank as number });
  rest.forEach((d, i) => ordered.push({ d, rank: act.length + i + 1 }));

  const rows: DiagnosisRow[] = [];
  for (const { d, rank } of ordered) {
    if (d.excluded || !d.cause) { if (!excluded.includes(d.sku)) excluded.push(d.sku); continue; }
    const l = d.listing as FactExtra;
    const lid = str(d.ebay_listing_id);
    if (!lid) { missing.push(d.sku); continue; }
    const groupKey = str(l.item_group_key) || null;
    const lever = d.lever === "none" ? null : d.lever;
    const onSite = l.on_site === true;
    const labelStatus = (l.label_status as DiagnosisRow["label_status"]) ?? (l.newest_sale ? (l.newest_sale.label_known ? "labeled" : "pending") : "no_sale");
    rows.push({
      diag_date: diagDate,
      ebay_listing_id: lid,
      sku: d.sku,
      ebay_item_group_key: groupKey,
      is_variation_group: !!groupKey,
      on_site: onSite,
      cause: d.cause,
      lever,
      site_price_match: onSite && lever === "price",
      also_visibility: d.flags.includes("visibility"),
      hold_reason: d.hold_notes.length ? d.hold_notes.join("; ") : null,
      label_status: labelStatus,
      rank,
      expected_profit: d.expected_profit_usd,
      priority_score: d.priority_score,
      evidence: {
        ...d.evidence,
        flags: d.flags,
        hold_notes: d.hold_notes,
        needs_me: d.needs_me,
        proposed_price_usd: d.proposed_price_usd,
        site_mirror: d.site_mirror,
        variation_skus: l.variation_skus ?? [d.sku],
        price_usd: l.price_usd ?? null,
        floor_usd: l.floor_usd ?? null,
        profit_per_unit_usd: l.profit_per_unit_usd ?? null,
        traffic: l.traffic ?? null,
        newest_sale: l.newest_sale ?? null,
        open_experiment: l.open_experiment ?? null,
        family_role: l.family_role ?? null,
        family_frozen_levers: l.family_frozen_levers ?? [],
        plan67_refused_levers: l.plan67_refused_levers ?? [],
        ebay_qty: l.ebay_qty ?? null,
        kk_stock: l.kk_stock ?? null,
        score: l.score ?? null,
        allowed_levers: CAUSE_LEVERS[d.cause],
      },
      rules_version: RULES_VERSION,
      source: "listing_diagnose",
    });
  }
  for (const x of ranked) if (x.excluded && !excluded.includes(x.sku)) excluded.push(x.sku);
  return { rows, excluded, missing_listing_id: missing };
}

export interface DiagnoseResult { http: number; body: Record<string, unknown> }

/** Mode runner. Writes diagnosis rows only, and only when not dry_run. */
export async function runListingDiagnose(io: DiagnosisIo, opts: { dryRun: boolean; now?: Date }): Promise<DiagnoseResult> {
  const dryRun = opts.dryRun === true;
  const now = opts.now ?? new Date();
  const diagDate = etDay(now);
  const base = { mode: LISTING_DIAGNOSE_MODE, dry_run: dryRun, diag_date: diagDate, marketplace_writes: 0 };
  let src: DiagnosisSources;
  try { src = await io.loadSources(); }
  catch (e) { return { http: 500, body: { ok: false, ...base, error: "facts_unreadable", detail: String(e instanceof Error ? e.message : e).slice(0, 200), written: 0 } }; }
  const facts = buildListingFacts(src, now);
  const built = buildDiagnosisRows(facts, diagDate);
  // Plan 72 phase 6: flags only (evidence.growth); cause, lever, rank, and rules_version unchanged.
  attachGrowthFlags(built.rows, src.growth);
  const activeListings = new Set(facts.filter((f) => !protectedReason(f)).map((f) => str(f.item_group_key) || str(f.ebay_listing_id) || f.sku)).size;
  const summary = {
    active_products: facts.length,
    active_listings: activeListings,
    rows: built.rows.length,
    excluded: built.excluded,
    missing_listing_id: built.missing_listing_id,
  };
  if (dryRun) return { http: 200, body: { ok: true, ...base, ...summary, written: 0, diagnoses: built.rows } };
  let written = 0;
  if (built.rows.length) {
    try { written = await io.writeDiagnoses(built.rows); }
    catch (e) { return { http: 500, body: { ok: false, ...base, ...summary, error: "diagnosis_write_failed", detail: String(e instanceof Error ? e.message : e).slice(0, 200), written: 0 } }; }
  }
  // Stale-row fix: a listing that ended after an earlier run keeps its old row for this diag_date (upsert
  // never deletes). Remove rows whose eBay listing id is not an active product's listing id.
  let pruned = 0;
  const keepListingIds = [...new Set((src.products ?? []).filter((p) => str(p.ebay_status) === "active").map((p) => str(p.ebay_listing_id)).filter(Boolean))];
  if (keepListingIds.length && io.pruneStaleDiagnoses) {
    try { pruned = await io.pruneStaleDiagnoses(diagDate, keepListingIds); }
    catch (e) { return { http: 500, body: { ok: false, ...base, ...summary, error: "diagnosis_prune_failed", detail: String(e instanceof Error ? e.message : e).slice(0, 200), written, pruned: 0 } }; }
  }
  return { http: 200, body: { ok: true, ...base, ...summary, written, pruned, diagnoses: built.rows } };
}

async function read(sb: Sb, table: string, cols: string, tweak?: (q: Sb) => Sb): Promise<Row[]> {
  let q = sb.from(table).select(cols);
  if (tweak) q = tweak(q);
  const r = await q.limit(5000);
  if (r.error) throw new Error(table + ": " + str(r.error.message ?? r.error));
  return Array.isArray(r.data) ? r.data : [];
}

/** Supabase adapter. Reads only; the single write is the diagnosis upsert. */
export function supabaseDiagnosisIo(sb: Sb, now: Date = new Date()): DiagnosisIo {
  return {
    async loadSources() {
      const since = addDays(etDate(now), -17);
      const [products, cfgRows] = await Promise.all([
        read(sb, "products",
          "id, code, name, ebay_sku, ebay_status, ebay_listing_id, ebay_item_group_key, ebay_category_id, ebay_do_not_list, site_only_backorder, ebay_price_cents, price, ebay_ad_rate_pct, unit_cost, weight_g, is_active",
          (q) => q.eq("ebay_status", "active").order("code", { ascending: true })),
        read(sb, "brain_ctr_benchmark_config", "*", (q) => q.eq("id", 1)),
      ]);
      // Standard Envelope rule: tag products whose cached eBay fulfillment policy is eBay Standard Envelope.
      const seCache = await loadEnvelopePolicyCache(sb);
      for (const p of products) { p.standard_envelope = isEnvelopeListing(seCache, p as { ebay_listing_id?: unknown; code?: unknown; ebay_sku?: unknown }); p.envelope_paid_usd = seCache.envelopePaidUsd; }
      const ids = products.map((p) => str(p.id)).filter(Boolean);
      const [
        variants, listing_health, visibility, visibility_findings, traffic_summary, traffic_days,
        scores, label_cost, profit_unit, order_parts, experiments, family_members, family_refusals,
        search_ctr_30d, search_ctr_benchmark, closed_experiments,
      ] = await Promise.all([
        ids.length ? read(sb, "product_variants", "id, product_id, is_active, stock, unit_cost_override_cents, weight_g_override", (q) => q.in("product_id", ids)) : Promise.resolve([]),
        read(sb, "v_brain_listing_health", "sku, ebay_status, ebay_listing_id, cache_available_qty, ebay_units_30d"),
        read(sb, "v_brain_visibility_triage", "sku, listing_id, impressions_30d, views_30d, ctr_30d, transactions_30d, units_30d, cohort, best_quartile_ctr, site_stock"),
        read(sb, "brain_visibility_findings", "sku, cause, status", (q) => q.in("status", ["open", "handed_off"])),
        read(sb, "v_brain_traffic_summary", "scope, product_code, ebay_impressions_30d, ebay_views_30d", (q) => q.eq("scope", "product")),
        read(sb, "brain_ebay_listing_traffic", "listing_id, product_code, metric_date, impressions, views, search_impressions, search_views, click_through_rate, transactions", (q) => q.gte("metric_date", since)),
        read(sb, "brain_sku_scores", "sku, platform, state, score", (q) => q.eq("platform", "ebay")),
        read(sb, "v_brain_label_cost", "sku, avg_label_cents, product_weight_g"),
        read(sb, "v_brain_sku_profit_unit", "sku, channel, profit_per_unit_cents, settled_units"),
        read(sb, "v_brain_order_profit_parts", "order_date, channel, profit_cents, sale_fee_cents, per_order_ad_fee_cents, label_cost_cents, label_status, refund_status, product_codes", (q) => q.eq("channel", "ebay").order("order_date", { ascending: false })),
        read(sb, "brain_experiments", "id, sku, lever, status, is_test, policy_flags", (q) => q.in("status", [...OPEN_EXPERIMENT_STATUSES]).eq("is_test", false)),
        read(sb, "brain_family_members", "sku, family_key, role"),
        read(sb, "brain_family_refusals", "family_key, lever, active, is_test", (q) => q.eq("active", true)),
        read(sb, "v_brain_search_ctr_30d", "listing_id, product_code, ebay_category_id, search_impressions_30d, search_views_30d, search_days, search_ctr_30d, usable"),
        read(sb, "v_brain_search_ctr_benchmark", "basis, group_key, listing_count, p75_search_ctr, pooled_search_ctr, meets_min"),
        read(sb, "brain_experiments", "id, sku, lever, change_text, platform, policy_flags, status, outcome, is_test, closed_at", (q) => q.in("status", [...CLOSED_EXPERIMENT_STATUSES]).eq("is_test", false)),
      ]);
      // Channel sellable fix: compare eBay qty with reserve-aware sellable qty (plan 48
      // v_inventory_channel_sync_candidates.available_qty_nonneg). Covers virtual bundles (component-derived
      // packs) and the eBay reserve held as active inventory_reservations (KK-0046, KK-0067).
      let variantsForFacts = variants;
      try {
        const vIds = [...new Set(variants.map((x) => str(x.id)).filter(Boolean))];
        if (vIds.length) {
          const chan = await read(sb, "v_inventory_channel_sync_candidates", "variant_id, available_qty_nonneg", (q) => q.in("variant_id", vIds));
          variantsForFacts = applyChannelSellableStock(variants, chan);
        }
      } catch (_e) { variantsForFacts = variants; }
      // Plan 71: market comps are optional context. If the view or config cannot be read, diagnose without comps.
      let market_comps: Row[] = [], market_comps_config: Row | null = null, market_comps_unavailable: string | null = null;
      try {
        market_comps = await read(sb, "v_brain_market_comps_context", "*");
        market_comps_config = (await read(sb, "brain_market_comps_config", "*", (q) => q.eq("id", 1)))[0] ?? null;
      } catch (e) { market_comps = []; market_comps_config = null; market_comps_unavailable = String(e instanceof Error ? e.message : e).slice(0, 200); }
      // Plan 72 phase 6: growth proposal flags are optional context.
      const growth = await loadGrowthFlagContext(sb);
      return {
        products, variants: variantsForFacts, listing_health, visibility, visibility_findings, traffic_summary, traffic_days,
        scores, label_cost, profit_unit, order_parts, experiments, family_members, family_refusals,
        ctr_config: cfgRows[0] ?? null, search_ctr_30d, search_ctr_benchmark, closed_experiments,
        market_comps, market_comps_config, market_comps_unavailable,
        growth,
      };
    },
    async writeDiagnoses(rows) {
      const r = await sb.from(DIAGNOSIS_TABLE).upsert(rows, { onConflict: DIAGNOSIS_CONFLICT });
      if (r.error) throw new Error(str(r.error.message ?? r.error));
      return rows.length;
    },
    async pruneStaleDiagnoses(diagDate, keepListingIds) {
      const keep = "(" + keepListingIds.map((x) => '"' + x.replace(/"/g, "") + '"').join(",") + ")";
      const r = await sb.from(DIAGNOSIS_TABLE).delete().eq("diag_date", diagDate).not("ebay_listing_id", "in", keep).select("id");
      if (r.error) throw new Error(str(r.error.message ?? r.error));
      return Array.isArray(r.data) ? r.data.length : 0;
    },
  };
}
