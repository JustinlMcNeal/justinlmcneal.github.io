// KK Brain eBay market comps - active comps pure core (brain/71-ebay-market-comps phase 3).
// Pure: no Deno, no URL imports, no node: imports, no DB client, no network, no eBay calls.
// The brain-ebay-pulse "market_comps" mode (phase 5) fetches the official Browse API page and writes rows;
// this module only builds the query / URL and turns one Browse payload into a market summary.
// Field names follow plan 71 phase 1 findings: price, shippingOptions[].shippingCost, seller.username,
// image, additionalImages, topRatedBuyingExperience (all teardown fields nullable). No returns / handling time.

import { titleKeywords } from "./marketIntelCore.ts";

export const BROWSE_SEARCH_PATH = "/buy/browse/v1/item_summary/search";
export const DEFAULT_COMPS_LIMIT = 50;
export const MAX_COMPS_LIMIT = 200;
export const QUERY_MAX_WORDS = 5;

/** Frozen coins (plan 71 README Do-not-list lock): never queried. */
export const COMPS_FROZEN_SKUS: readonly string[] = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054", "KK-0067", "KK-0069", "KK-0067-0069B"];

export type CompsCfg = {
  thin_market_min: number;        // fewer clean comps than this = thin_market
  top10_min_rows: number;         // top10_median_landed is null under this
  top10_phrase_min_titles: number; // phrase kept when seen in at least this many Top-10 titles
  phrase_max: number;             // phrases stored
  mobile_fold_chars: number;      // mobile search fold
  keyword_max: number;            // single-word keywords stored
};

export const DEFAULT_COMPS_CFG: CompsCfg = {
  thin_market_min: 5,
  top10_min_rows: 5,
  top10_phrase_min_titles: 3,
  phrase_max: 8,
  mobile_fold_chars: 40,
  keyword_max: 10,
};

/** Junk terms (final list, phase 1 check found 0 false positives on our 45 eligible titles). */
export const JUNK_TERMS: readonly { term: string; group: "lot" | "broken" | "part"; re: RegExp }[] = [
  { term: "lot", group: "lot", re: /\blots?\b/i },
  { term: "bundle", group: "lot", re: /\bbundles?\b/i },
  { term: "wholesale", group: "lot", re: /\bwholesale\b/i },
  { term: "bulk", group: "lot", re: /\bbulk\b/i },
  { term: "for parts", group: "broken", re: /\bfor\s+parts\b/i },
  { term: "parts only", group: "broken", re: /\bparts\s+only\b/i },
  { term: "not working", group: "broken", re: /\bnot\s+working\b/i },
  { term: "broken", group: "broken", re: /\bbroken\b/i },
  { term: "as is", group: "broken", re: /\bas[\s-]+is\b/i },
  { term: "case only", group: "part", re: /\bcase\s+only\b/i },
  { term: "cover only", group: "part", re: /\bcover\s+only\b/i },
  { term: "replacement", group: "part", re: /\breplacements?\b/i },
];

/** Our own listing reads as a pack / lot / bundle (phase 1 (m): is_pack or this title pattern). */
export const OWN_PACK_RE = /\b(\d+\s*-?\s*packs?|lots?|bundles?|set)\b/i;

const QUERY_STOP = new Set(["the", "and", "for", "with", "new", "free", "shipping", "of", "in", "on", "to", "a", "an", "by", "kk", "karry", "kraze"]);

/** Variant tokens stripped from family listings so siblings share one market query. */
const VARIANT_TOKENS = new Set([
  "black", "white", "red", "blue", "green", "yellow", "pink", "purple", "orange", "brown", "gray", "grey", "silver", "gold",
  "bronze", "beige", "tan", "navy", "teal", "cream", "ivory", "clear", "multicolor", "rose", "khaki", "burgundy", "mint",
  "lavender", "pastel", "small", "medium", "large", "xs", "xl", "xxl", "sm", "md", "lg", "mini",
]);

const PHRASE_STOP = new Set([
  "the", "and", "for", "with", "of", "in", "on", "to", "a", "an", "by", "or", "at", "from", "your", "our", "is", "it", "this",
  "that", "new", "free", "shipping", "fast", "ship", "nwt", "nib", "usa", "us", "seller",
]);

export type ProductForQuery = { name?: unknown; family_key?: unknown };
export type BuiltQuery = { query: string; market_query: string; query_key: string };

function words(s: unknown): string[] {
  return String(s ?? "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 1);
}

/** Search query from our product name; family listings drop color / size tokens so siblings match. */
export function buildQuery(product: ProductForQuery): BuiltQuery {
  const base = words(product?.name).filter((w) => !QUERY_STOP.has(w));
  const query = base.slice(0, QUERY_MAX_WORDS).join(" ");
  const fam = typeof product?.family_key === "string" && product.family_key.trim() !== "";
  const market = fam ? base.filter((w) => !VARIANT_TOKENS.has(w) && !/^\d+(pc|pcs|pack)?$/.test(w)) : base;
  const market_query = (market.length ? market : base).slice(0, QUERY_MAX_WORDS).join(" ");
  return { query, market_query, query_key: normalizeQueryKey(market_query) };
}

export function normalizeQueryKey(q: unknown): string {
  return words(q).join(" ").slice(0, 200);
}

export type BrowseFilters = {
  itemLocationCountry?: string | null;  // "US"
  buyingOptions?: string | null;        // "FIXED_PRICE"
  conditions?: string | null;           // "NEW"
  categoryId?: string | number | null;  // leaf category -> category_ids
  excludeSeller?: string | null;        // excludeSellers:{name}
  priceMinCents?: number | null;
  priceMaxCents?: number | null;
};

/** Which filters went server-side (for the snapshot filters jsonb). */
export function appliedFilters(f: BrowseFilters): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (f.itemLocationCountry) out.itemLocationCountry = String(f.itemLocationCountry).toUpperCase();
  if (f.buyingOptions) out.buyingOptions = String(f.buyingOptions).toUpperCase();
  if (f.conditions) out.conditions = String(f.conditions).toUpperCase();
  if (f.categoryId != null && String(f.categoryId).trim() !== "") out.category_ids = String(f.categoryId).trim();
  if (f.excludeSeller) out.excludeSellers = "server+client";
  if (f.priceMinCents != null || f.priceMaxCents != null) out.price = [f.priceMinCents ?? null, f.priceMaxCents ?? null];
  out.client_side = ["own_seller", "junk_terms", "non_usd", "missing_price"];
  return out;
}

const SAFE_TOKEN = /^[A-Za-z0-9_.-]+$/;
const cents2 = (c: number) => (Math.round(c) / 100).toFixed(2);

/** Official Browse search URL only; Best Match (no sort param). */
export function buildBrowseUrl(apiBase: string, query: string, filters: BrowseFilters = {}, limit = DEFAULT_COMPS_LIMIT): string {
  const parts: string[] = [];
  if (filters.itemLocationCountry && SAFE_TOKEN.test(filters.itemLocationCountry)) parts.push("itemLocationCountry:" + filters.itemLocationCountry.toUpperCase());
  if (filters.buyingOptions && SAFE_TOKEN.test(filters.buyingOptions)) parts.push("buyingOptions:{" + filters.buyingOptions.toUpperCase() + "}");
  if (filters.conditions && SAFE_TOKEN.test(filters.conditions)) parts.push("conditions:{" + filters.conditions.toUpperCase() + "}");
  if (filters.excludeSeller && SAFE_TOKEN.test(filters.excludeSeller)) parts.push("excludeSellers:{" + filters.excludeSeller + "}");
  const lo = Number.isFinite(filters.priceMinCents as number) ? cents2(filters.priceMinCents as number) : "";
  const hi = Number.isFinite(filters.priceMaxCents as number) ? cents2(filters.priceMaxCents as number) : "";
  if (lo || hi) parts.push("price:[" + lo + ".." + hi + "]", "priceCurrency:USD");
  const lim = Math.min(Math.max(Math.trunc(Number(limit) || DEFAULT_COMPS_LIMIT), 1), MAX_COMPS_LIMIT);
  let url = String(apiBase).replace(/\/+$/, "") + BROWSE_SEARCH_PATH + "?q=" + encodeURIComponent(String(query ?? "").trim()) + "&limit=" + lim;
  const cat = filters.categoryId != null ? String(filters.categoryId).trim() : "";
  if (/^\d+$/.test(cat)) url += "&category_ids=" + cat;
  if (parts.length) url += "&filter=" + encodeURIComponent(parts.join(","));
  return url;
}

export type CompRow = {
  rank: number;                 // 1-based Best Match position in the payload
  item_id: string | null;
  title: string;
  seller: string | null;
  price_cents: number;
  ship_cents: number | null;    // lowest shippingCost; null when no shipping option is given
  landed_cents: number;         // price + lowest shipping (price alone when shipping unknown)
  free_shipping: boolean | null;
  photo_count: number | null;   // 1 + additionalImages.length; null when additionalImages absent
  top_rated: boolean | null;    // topRatedBuyingExperience
};

export type ParsedSummaries = { rows: CompRow[]; raw_count: number; own_excluded_count: number; dropped_count: number; api_total: number | null };

function amountCents(a: unknown): { cents: number; currency: string } | null {
  if (!a || typeof a !== "object") return null;
  const o = a as Record<string, unknown>;
  const v = typeof o.value === "number" ? o.value : typeof o.value === "string" ? Number(o.value) : NaN;
  if (!Number.isFinite(v) || v < 0) return null;
  return { cents: Math.round(v * 100), currency: String(o.currency ?? "").toUpperCase() };
}

/** Parse one Browse search payload. Keeps Best Match order; drops own seller, non-USD and missing price. */
export function parseSummaries(payload: unknown, ownSeller?: string | null): ParsedSummaries {
  const p = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const items = Array.isArray(p.itemSummaries) ? p.itemSummaries as unknown[] : [];
  const api_total = typeof p.total === "number" && Number.isFinite(p.total) ? p.total : null;
  const own = String(ownSeller ?? "").trim().toLowerCase();
  const rows: CompRow[] = [];
  let ownN = 0, dropped = 0;
  items.forEach((raw, i) => {
    if (!raw || typeof raw !== "object") { dropped++; return; }
    const it = raw as Record<string, unknown>;
    const sellerObj = it.seller && typeof it.seller === "object" ? it.seller as Record<string, unknown> : null;
    const seller = sellerObj && typeof sellerObj.username === "string" ? sellerObj.username : null;
    if (own && seller && seller.trim().toLowerCase() === own) { ownN++; return; }
    const price = amountCents(it.price);
    if (!price || price.currency !== "USD") { dropped++; return; }
    let ship: number | null = null;
    if (Array.isArray(it.shippingOptions)) {
      for (const so of it.shippingOptions as unknown[]) {
        const c = so && typeof so === "object" ? amountCents((so as Record<string, unknown>).shippingCost) : null;
        if (c && (c.currency === "USD" || c.currency === "")) ship = ship == null ? c.cents : Math.min(ship, c.cents);
      }
    }
    const photo_count = Array.isArray(it.additionalImages) ? (it.image ? 1 : 0) + (it.additionalImages as unknown[]).length : null;
    const top_rated = typeof it.topRatedBuyingExperience === "boolean" ? it.topRatedBuyingExperience : null;
    rows.push({
      rank: i + 1,
      item_id: typeof it.itemId === "string" ? it.itemId : null,
      title: typeof it.title === "string" ? it.title : "",
      seller,
      price_cents: price.cents,
      ship_cents: ship,
      landed_cents: price.cents + (ship ?? 0),
      free_shipping: ship == null ? null : ship === 0,
      photo_count,
      top_rated,
    });
  });
  return { rows, raw_count: items.length, own_excluded_count: ownN, dropped_count: dropped, api_total };
}

export type JunkOpts = { ownIsPack?: boolean };

/** First junk term that hits this comp title, or null. A term is skipped when our own title has it; lot terms are skipped for our packs. */
export function junkTermHit(title: unknown, ownTitle?: unknown, opts: JunkOpts = {}): string | null {
  const t = String(title ?? "");
  const own = String(ownTitle ?? "");
  const ownPack = opts.ownIsPack === true || OWN_PACK_RE.test(own);
  for (const j of JUNK_TERMS) {
    if (own && j.re.test(own)) continue;
    if (ownPack && j.group === "lot") continue;
    if (j.re.test(t)) return j.term;
  }
  return null;
}

export function isJunkComp(title: unknown, ownTitle?: unknown, opts: JunkOpts = {}): boolean {
  return junkTermHit(title, ownTitle, opts) !== null;
}

/** Linear-interpolated percentile on a sorted array; rounded cents. */
export function percentile(sorted: number[], p: number): number | null {
  if (!sorted.length) return null;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  return Math.round(sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo));
}

/** Tukey 1.5 x IQR trim (runs after the junk filter); needs at least 4 values. */
export function trimOutliers(values: number[]): { kept: number[]; trimmed: number } {
  const s = [...values].sort((a, b) => a - b);
  if (s.length < 4) return { kept: s, trimmed: 0 };
  const q1 = percentile(s, 0.25) as number, q3 = percentile(s, 0.75) as number;
  const iqr = q3 - q1;
  const lo = q1 - 1.5 * iqr, hi = q3 + 1.5 * iqr;
  const kept = s.filter((v) => v >= lo && v <= hi);
  return { kept, trimmed: s.length - kept.length };
}

function pct(n: number, d: number): number | null {
  return d > 0 ? Math.round((n / d) * 1000) / 10 : null;
}

function phraseTokens(s: string): string[] {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(/\s+/).filter((w) => w.length > 1 && !PHRASE_STOP.has(w));
}

function ngrams(tokens: string[]): Set<string> {
  const out = new Set<string>();
  for (let n = 2; n <= 3; n++) for (let i = 0; i + n <= tokens.length; i++) out.add(tokens.slice(i, i + n).join(" "));
  return out;
}

/** Title text inside the mobile fold, without a word cut in half at the fold. */
export function foldText(title: string, fold: number): string {
  if (title.length <= fold) return title;
  let head = title.slice(0, fold);
  if (/[A-Za-z0-9]$/.test(head) && /[A-Za-z0-9]/.test(title[fold])) head = head.replace(/[A-Za-z0-9]+$/, "");
  return head;
}

export type MobilePhrase = { phrase: string; titles_seen: number; in_first_40: number };

/** 2-3 word buyer phrases from the Top-10 clean titles. */
export function mobilePhrases(titles: string[], cfg: CompsCfg = DEFAULT_COMPS_CFG): MobilePhrase[] {
  const seen = new Map<string, { t: number; f: number }>();
  for (const title of titles) {
    const all = ngrams(phraseTokens(title));
    const head = ngrams(phraseTokens(foldText(title, cfg.mobile_fold_chars)));
    for (const g of all) {
      const e = seen.get(g) ?? { t: 0, f: 0 };
      e.t++;
      if (head.has(g)) e.f++;
      seen.set(g, e);
    }
  }
  return [...seen.entries()]
    .filter(([, e]) => e.t >= cfg.top10_phrase_min_titles)
    .map(([phrase, e]) => ({ phrase, titles_seen: e.t, in_first_40: e.f }))
    .sort((a, b) => b.titles_seen - a.titles_seen || b.phrase.split(" ").length - a.phrase.split(" ").length || b.in_first_40 - a.in_first_40 || (a.phrase < b.phrase ? -1 : 1))
    .slice(0, cfg.phrase_max);
}

export type SummarizeOpts = { ownIsPack?: boolean; ownSeller?: string | null };

export type ActiveSummary = {
  raw_count: number;
  own_excluded_count: number;
  junk_excluded_count: number;
  junk_terms: Record<string, number>;
  active_count: number;           // clean non-own sample count (not eBay total)
  outliers_trimmed: number;
  landed_p25_cents: number | null;
  landed_median_cents: number | null;
  landed_p75_cents: number | null;
  free_ship_pct: number | null;   // over clean rows with known shipping
  top10_n: number;
  top10_median_landed_cents: number | null;
  top10_free_shipping_pct: number | null;
  top10_avg_photo_count: number | null;
  top10_top_rated_pct: number | null;
  top_keywords: string[];
  top10_mobile_phrases: MobilePhrase[];
  thin_market: boolean;
  sample_size: number;
};

/** One market summary from parsed rows (Best Match order). Junk filter first, then stats. */
export function summarize(rows: CompRow[], ownTitle: unknown, cfg: CompsCfg = DEFAULT_COMPS_CFG, opts: SummarizeOpts = {}): ActiveSummary {
  const list = Array.isArray(rows) ? [...rows] : [];
  list.sort((a, b) => a.rank - b.rank);
  const own = String(opts.ownSeller ?? "").trim().toLowerCase();
  const nonOwn = own ? list.filter((r) => String(r.seller ?? "").trim().toLowerCase() !== own) : list;
  const junk_terms: Record<string, number> = {};
  const clean: CompRow[] = [];
  for (const r of nonOwn) {
    const hit = junkTermHit(r.title, ownTitle, { ownIsPack: opts.ownIsPack });
    if (hit) junk_terms[hit] = (junk_terms[hit] ?? 0) + 1;
    else clean.push(r);
  }
  const { kept, trimmed } = trimOutliers(clean.map((r) => r.landed_cents));
  const shipKnown = clean.filter((r) => r.free_shipping != null);
  const top = clean.slice(0, 10);
  const topSorted = top.map((r) => r.landed_cents).sort((a, b) => a - b);
  const topShip = top.filter((r) => r.free_shipping != null);
  const topPhotos = top.filter((r) => r.photo_count != null);
  const topRated = top.filter((r) => r.top_rated != null);
  const kwCount = new Map<string, number>();
  for (const r of clean) for (const w of titleKeywords(r.title)) kwCount.set(w, (kwCount.get(w) ?? 0) + 1);
  const top_keywords = [...kwCount.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, cfg.keyword_max).map(([w]) => w);
  return {
    raw_count: list.length,
    own_excluded_count: list.length - nonOwn.length,
    junk_excluded_count: nonOwn.length - clean.length,
    junk_terms,
    active_count: clean.length,
    outliers_trimmed: trimmed,
    landed_p25_cents: percentile(kept, 0.25),
    landed_median_cents: percentile(kept, 0.5),
    landed_p75_cents: percentile(kept, 0.75),
    free_ship_pct: pct(shipKnown.filter((r) => r.free_shipping).length, shipKnown.length),
    top10_n: top.length,
    top10_median_landed_cents: top.length >= cfg.top10_min_rows ? percentile(topSorted, 0.5) : null,
    top10_free_shipping_pct: pct(topShip.filter((r) => r.free_shipping).length, topShip.length),
    top10_avg_photo_count: topPhotos.length ? Math.round((topPhotos.reduce((s, r) => s + (r.photo_count as number), 0) / topPhotos.length) * 10) / 10 : null,
    top10_top_rated_pct: pct(topRated.filter((r) => r.top_rated).length, topRated.length),
    top_keywords,
    top10_mobile_phrases: mobilePhrases(top.map((r) => r.title), cfg),
    thin_market: clean.length < cfg.thin_market_min,
    sample_size: kept.length,
  };
}

export type ListingForComps = {
  sku?: unknown;
  ebay_listing_id?: unknown;
  ebay_do_not_list?: unknown;
  site_only_backorder?: unknown;
  blocked_reason?: unknown;
};

/** Skip reason, or eligible. Do-not-list, backorder / hack-order, frozen coin and missing listing id are never queried. */
export function eligibleForComps(l: ListingForComps): { eligible: boolean; reason: string | null } {
  const sku = String(l?.sku ?? "").trim().toUpperCase();
  if (!sku) return { eligible: false, reason: "no_sku" };
  if (l.ebay_do_not_list === true || l.blocked_reason === "do_not_list") return { eligible: false, reason: "do_not_list" };
  if (l.site_only_backorder === true || l.blocked_reason === "backorder") return { eligible: false, reason: "backorder" };
  if (COMPS_FROZEN_SKUS.includes(sku)) return { eligible: false, reason: "frozen_coin" };
  const id = String(l.ebay_listing_id ?? "").trim();
  if (!id) return { eligible: false, reason: "no_listing_id" };
  return { eligible: true, reason: null };
}
