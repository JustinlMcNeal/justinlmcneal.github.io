// KK Brain plan 66 listing diagnosis -- pulse mode "listing_diagnose" (phase 6).
// Reads existing listing, score, traffic, floor, label, experiment, visibility, and family facts,
// runs the phase 4/5 pure rules (listingDiagnosisCore), and writes one row per active eBay listing
// (variation group = one row) to brain_listing_diagnoses (migration 20270256, NOT APPLIED).
// Writes diagnosis rows only: no marketplace call, no listing write, no decision, no bell.
// dry_run writes nothing. DB access is injectable (DiagnosisIo) so a Node selftest can run it with
// fake facts and a fake writer. No Deno, no node:*, no network imports.

import {
  rankCatalog, protectedReason, CAUSE_LEVERS, normSku,
  type ListingFacts, type RankedDiagnosis, type Lever,
} from "./listingDiagnosisCore.ts";
import {
  conservativeLandedUsd, conservativeLabelUsd, minPriceForHardFloor, type VariantCostRow,
} from "./brainPriceFloor.ts";
import { changeKind, stepForKind, startGate, addDays, etDate, type TrafficDay } from "./brainExperimentStopCore.ts";

export const LISTING_DIAGNOSE_MODE = "listing_diagnose";
export const DIAGNOSIS_TABLE = "brain_listing_diagnoses";
export const DIAGNOSIS_CONFLICT = "diag_date,ebay_listing_id";
export const RULES_VERSION = 1;
export const OPEN_EXPERIMENT_STATUSES: readonly string[] = ["proposed", "active"];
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
}

export interface DiagnosisIo {
  loadSources(): Promise<DiagnosisSources>;
  /** Upsert diagnosis rows on (diag_date, ebay_listing_id). Returns rows written. */
  writeDiagnoses(rows: DiagnosisRow[]): Promise<number>;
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
const GATE_CANDIDATES: Lever[] = ["price", "ads", "best_offer", "title", "description", "photos", "category", "item_specifics", "multi_buy", "pack"];

function labelKnown(status: unknown, costCents: unknown): boolean {
  const s = str(status).toLowerCase();
  if (!s || s === "pending") return false;
  return num(costCents) !== null;
}

/** Build one ListingFacts per active product row from the loaded sources. Pure. */
export function buildListingFacts(src: DiagnosisSources): FactExtra[] {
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

  const openExp = new Map<string, Row>();
  for (const e of src.experiments ?? []) {
    if (e.is_test === true || !OPEN_EXPERIMENT_STATUSES.includes(str(e.status))) continue;
    const k = normSku(e.sku); if (k && !openExp.has(k)) openExp.set(k, e);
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
    const labelUsd = conservativeLabelUsd(num(p.weight_g), avgLabel, null);
    const adPct = num(p.ebay_ad_rate_pct) ?? 0;
    const floor = landed === null || labelUsd === null ? null : minPriceForHardFloor({ landed, label: labelUsd, adPct });

    let kkStock: number | null = null;
    const active = variants.filter((x) => x.is_active !== false);
    if (active.length) kkStock = active.reduce((s, x) => s + (num(x.stock) ?? 0), 0);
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
      },
      category_weak: fx.has("category"),
      specifics_missing: fx.has("aspects"),
      plan67_refused_levers: refused,
      on_site: p.is_active === true,
      label_status: labelStatus,
      score: scores.get(k) ? num(scores.get(k)!.score) : null,
    });
  }
  return out;
}

/** Ranked diagnoses -> table rows. Protected/excluded listings get no row (they never receive writes). */
export function buildDiagnosisRows(facts: ListingFacts[], diagDate: string): { rows: DiagnosisRow[]; excluded: string[]; missing_listing_id: string[] } {
  const ranked: RankedDiagnosis[] = rankCatalog(facts);
  const excluded: string[] = [], missing: string[] = [];
  const act = ranked.filter((x) => x.rank !== null);
  const rest = ranked.filter((x) => x.rank === null && !x.excluded)
    .sort((a, b) => b.expected_profit_usd - a.expected_profit_usd || a.sku.localeCompare(b.sku));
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
  const facts = buildListingFacts(src);
  const built = buildDiagnosisRows(facts, diagDate);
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
  return { http: 200, body: { ok: true, ...base, ...summary, written, diagnoses: built.rows } };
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
      const products = await read(sb, "products",
        "id, code, ebay_sku, ebay_status, ebay_listing_id, ebay_item_group_key, ebay_do_not_list, site_only_backorder, ebay_price_cents, price, ebay_ad_rate_pct, unit_cost, weight_g, is_active",
        (q) => q.eq("ebay_status", "active").order("code", { ascending: true }));
      const ids = products.map((p) => str(p.id)).filter(Boolean);
      const [variants, listing_health, visibility, visibility_findings, traffic_summary, traffic_days, scores, label_cost, profit_unit, order_parts, experiments, family_members, family_refusals] = await Promise.all([
        ids.length ? read(sb, "product_variants", "product_id, is_active, stock, unit_cost_override_cents, weight_g_override", (q) => q.in("product_id", ids)) : Promise.resolve([]),
        read(sb, "v_brain_listing_health", "sku, ebay_status, ebay_listing_id, cache_available_qty, ebay_units_30d"),
        read(sb, "v_brain_visibility_triage", "sku, listing_id, impressions_30d, views_30d, ctr_30d, transactions_30d, units_30d, cohort, best_quartile_ctr, site_stock"),
        read(sb, "brain_visibility_findings", "sku, cause, status", (q) => q.in("status", ["open", "handed_off"])),
        read(sb, "v_brain_traffic_summary", "scope, product_code, ebay_impressions_30d, ebay_views_30d", (q) => q.eq("scope", "product")),
        read(sb, "brain_ebay_listing_traffic", "listing_id, product_code, metric_date, impressions, views, search_impressions, search_views, click_through_rate, transactions", (q) => q.gte("metric_date", since)),
        read(sb, "brain_sku_scores", "sku, platform, state, score", (q) => q.eq("platform", "ebay")),
        read(sb, "v_brain_label_cost", "sku, avg_label_cents, product_weight_g"),
        read(sb, "v_brain_sku_profit_unit", "sku, channel, profit_per_unit_cents, settled_units"),
        read(sb, "v_brain_order_profit_parts", "order_date, channel, profit_cents, sale_fee_cents, per_order_ad_fee_cents, label_cost_cents, label_status, refund_status, product_codes", (q) => q.eq("channel", "ebay").order("order_date", { ascending: false })),
        read(sb, "brain_experiments", "id, sku, lever, status, is_test", (q) => q.in("status", [...OPEN_EXPERIMENT_STATUSES]).eq("is_test", false)),
        read(sb, "brain_family_members", "sku, family_key, role"),
        read(sb, "brain_family_refusals", "family_key, lever, active, is_test", (q) => q.eq("active", true)),
      ]);
      return { products, variants, listing_health, visibility, visibility_findings, traffic_summary, traffic_days, scores, label_cost, profit_unit, order_parts, experiments, family_members, family_refusals };
    },
    async writeDiagnoses(rows) {
      const r = await sb.from(DIAGNOSIS_TABLE).upsert(rows, { onConflict: DIAGNOSIS_CONFLICT });
      if (r.error) throw new Error(str(r.error.message ?? r.error));
      return rows.length;
    },
  };
}
