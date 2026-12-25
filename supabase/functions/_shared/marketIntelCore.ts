// KK Brain market intel — pure core (brain/33-market-intel phase 3).
// Pure: no Deno, no URL imports, no node: imports, no DB client, no network, no eBay, no Apify.
// brain-ebay-pulse modes "comps_ingest" / "comps_void" feed it data and do the writes.
// Sources are limited to POLICY.md. Gap outputs are PROPOSED decisions only: nothing here
// moves a price, edits a title or changes a listing. Frozen coins are never targeted.

export const COMPS_INGEST_MODE = "comps_ingest";
export const COMPS_VOID_MODE = "comps_void";
export const MARKET_INTEL_ACTOR = "market_intel";
export const MARKET_INTEL_LEVER = "market_intel";

/** POLICY.md allowlist (matches the CHECK in 20270240_brain_market_intel.sql). */
export const ALLOWED_SOURCES = [
  "own_sales",
  "own_analytics",
  "ebay_api_own",
  "seller_hub_export_paste",
  "terapeak_export_paste",
] as const;
export type MarketSource = (typeof ALLOWED_SOURCES)[number];

/** Sources a human may paste through comps_ingest. */
export const PASTE_SOURCES: readonly MarketSource[] = ["seller_hub_export_paste", "terapeak_export_paste", "own_sales"];

/** Frozen coin listings: may appear in views, never targeted by a proposal. */
export const FROZEN_SKUS: readonly string[] = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054"];

export const MAX_INGEST_ROWS = 500;
export const MAX_PASTE_CHARS = 200_000;
/** Price position bands (match v_brain_market_price_position). */
export const PRICE_BAND_PCT = 15;
export const MAX_KEYWORDS_PER_PROPOSAL = 5;

const STOPWORDS = new Set([
  "the", "and", "for", "with", "new", "free", "shipping", "ship", "fast", "lot", "set", "pcs", "piece", "pieces",
  "from", "your", "you", "our", "nwt", "nib", "brand", "item", "items", "pack", "inch", "size", "color", "colors",
  "usa", "seller", "sale", "best", "great", "cute", "gift", "gifts", "one", "two", "all", "this", "that",
]);

export function isAllowedSource(s: unknown): s is MarketSource {
  return typeof s === "string" && (ALLOWED_SOURCES as readonly string[]).includes(s);
}

export function isPasteSource(s: unknown): s is MarketSource {
  return typeof s === "string" && (PASTE_SOURCES as readonly string[]).includes(s);
}

export function isFrozenSku(sku: unknown): boolean {
  if (typeof sku !== "string") return false;
  const u = sku.trim().toUpperCase();
  return FROZEN_SKUS.includes(u);
}

function clean(v: unknown, max = 300): string {
  if (typeof v !== "string") return "";
  return v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** "$12.99", "12.99", "USD 1,299.00" -> cents. Bad / negative -> null. */
export function moneyToCents(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : null;
  if (typeof v !== "string") return null;
  const s = v.replace(/[^0-9.\-]/g, "");
  if (!s || s === "." || s.startsWith("-")) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

function toInt(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
  if (typeof v !== "string") return null;
  const s = v.replace(/[,\s]/g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return Math.floor(Number(s));
}

/** YYYY-MM-DD, M/D/YYYY or "Dec 3, 2026" -> YYYY-MM-DD; else null. */
export function toIsoDate(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const s = v.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + "-" + m[2] + "-" + m[3];
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? "20" + m[3] : m[3];
    return y + "-" + m[1].padStart(2, "0") + "-" + m[2].padStart(2, "0");
  }
  const t = Date.parse(s);
  if (!Number.isFinite(t)) return null;
  return new Date(t).toISOString().slice(0, 10);
}

/** Title -> distinct lowercase keywords (>= 3 chars, no stopwords, no pure numbers), max 20. */
export function titleKeywords(title: unknown): string[] {
  const t = clean(title).toLowerCase();
  if (!t) return [];
  const out: string[] = [];
  for (const w of t.split(/[^a-z0-9]+/)) {
    if (w.length < 3 || /^\d+$/.test(w) || STOPWORDS.has(w) || out.includes(w)) continue;
    out.push(w);
    if (out.length >= 20) break;
  }
  return out;
}

function splitLine(line: string, delim: string): string[] {
  if (delim === "\t") return line.split("\t").map((c) => c.trim());
  const cells: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { cells.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

/** Header aliases (Seller Hub / Terapeak export column names, lowercased). */
const HEADER_MAP: Record<string, string[]> = {
  title: ["title", "item title", "listing title", "product title"],
  sku: ["sku", "custom label", "custom label (sku)", "kk sku"],
  price: ["price", "avg sold price", "average sold price", "sold price", "item price", "avg price", "current price"],
  shipping: ["shipping", "avg shipping", "avg shipping cost", "shipping cost", "shipping price"],
  sold: ["sold", "total sold", "quantity sold", "sold quantity", "units sold", "qty sold"],
  listed: ["listed", "quantity available", "available quantity", "active listings", "qty available"],
  views: ["views", "page views", "total views"],
  date: ["date", "date sold", "sold date", "last sold", "date last sold", "end date"],
};

export interface ParsedComp {
  title: string | null;
  sku: string | null;
  keywords: string[];
  price_cents: number | null;
  shipping_cents: number | null;
  sold_qty: number | null;
  listed_qty: number | null;
  views: number | null;
  observed_on: string | null;
}

export interface ParseResult {
  rows: ParsedComp[];
  errors: string[];
  columns: Record<string, number>;
}

/** Parse a pasted CSV/TSV export (first line = header). Never fetches anything. */
export function parsePaste(text: unknown): ParseResult {
  const errors: string[] = [];
  if (typeof text !== "string" || !text.trim()) return { rows: [], errors: ["empty_paste"], columns: {} };
  if (text.length > MAX_PASTE_CHARS) return { rows: [], errors: ["paste_too_large"], columns: {} };
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length < 2) return { rows: [], errors: ["no_data_rows"], columns: {} };
  const delim = lines[0].includes("\t") ? "\t" : ",";
  const header = splitLine(lines[0], delim).map((h) => h.toLowerCase().replace(/\s+/g, " ").trim());
  const columns: Record<string, number> = {};
  for (const [key, aliases] of Object.entries(HEADER_MAP)) {
    const idx = header.findIndex((h) => aliases.includes(h));
    if (idx >= 0) columns[key] = idx;
  }
  if (columns.title === undefined && columns.sku === undefined) return { rows: [], errors: ["missing_title_or_sku_column"], columns };
  const rows: ParsedComp[] = [];
  for (let i = 1; i < lines.length; i++) {
    if (rows.length >= MAX_INGEST_ROWS) { errors.push("row_cap_" + MAX_INGEST_ROWS); break; }
    const cells = splitLine(lines[i], delim);
    const get = (k: string) => (columns[k] === undefined ? undefined : cells[columns[k]]);
    const title = clean(get("title")) || null;
    const sku = clean(get("sku"), 64) || null;
    if (!title && !sku) { errors.push("row_" + (i + 1) + "_empty"); continue; }
    const priceRaw = get("price");
    const price = moneyToCents(priceRaw);
    if (priceRaw !== undefined && priceRaw !== "" && price === null) { errors.push("row_" + (i + 1) + "_bad_price"); continue; }
    rows.push({
      title,
      sku,
      keywords: titleKeywords(title),
      price_cents: price,
      shipping_cents: moneyToCents(get("shipping")),
      sold_qty: toInt(get("sold")),
      listed_qty: toInt(get("listed")),
      views: toInt(get("views")),
      observed_on: toIsoDate(get("date")),
    });
  }
  if (!rows.length && !errors.length) errors.push("no_valid_rows");
  return { rows, errors, columns };
}

export interface IngestInput {
  source: unknown;
  label?: unknown;
  is_test?: unknown;
  paste?: unknown;
  rows?: unknown;
}

export interface IngestPlan {
  ok: boolean;
  error?: string;
  source?: MarketSource;
  import_row?: { source: MarketSource; label: string | null; row_count: number; is_test: boolean; note: string | null };
  comp_rows?: Array<ParsedComp & { source: MarketSource; is_test: boolean; currency: "USD"; raw: Record<string, unknown> }>;
  parse_errors?: string[];
}

function coerceRows(rows: unknown): ParsedComp[] {
  if (!Array.isArray(rows)) return [];
  const out: ParsedComp[] = [];
  for (const r of rows.slice(0, MAX_INGEST_ROWS)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const title = clean(o.title) || null;
    const sku = clean(o.sku, 64) || null;
    if (!title && !sku) continue;
    out.push({
      title, sku,
      keywords: titleKeywords(title),
      price_cents: typeof o.price_cents === "number" ? (Number.isInteger(o.price_cents) && o.price_cents >= 0 ? o.price_cents : null) : moneyToCents(o.price),
      shipping_cents: typeof o.shipping_cents === "number" ? (Number.isInteger(o.shipping_cents) && o.shipping_cents >= 0 ? o.shipping_cents : null) : moneyToCents(o.shipping),
      sold_qty: toInt(o.sold_qty ?? o.sold),
      listed_qty: toInt(o.listed_qty ?? o.listed),
      views: toInt(o.views),
      observed_on: toIsoDate(o.observed_on ?? o.date),
    });
  }
  return out;
}

/** Validate an ingest request into an import row + comp rows. Fails closed on an unknown source. */
export function buildIngestPlan(input: IngestInput): IngestPlan {
  if (!isAllowedSource(input?.source)) return { ok: false, error: "source_not_allowed" };
  if (!isPasteSource(input.source)) return { ok: false, error: "source_not_pasteable" };
  const source = input.source;
  const isTest = input.is_test === true;
  let rows: ParsedComp[];
  let parseErrors: string[] = [];
  if (typeof input.paste === "string" && input.paste.trim()) {
    const p = parsePaste(input.paste);
    rows = p.rows;
    parseErrors = p.errors;
  } else {
    rows = coerceRows(input.rows);
  }
  if (!rows.length) return { ok: false, error: "no_valid_rows", parse_errors: parseErrors };
  return {
    ok: true,
    source,
    import_row: { source, label: clean(input.label, 120) || null, row_count: rows.length, is_test: isTest, note: null },
    comp_rows: rows.map((r) => ({ ...r, source, is_test: isTest, currency: "USD" as const, raw: { parsed_by: "marketIntelCore" } })),
    parse_errors: parseErrors,
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function buildVoidPlan(input: { import_id?: unknown; reason?: unknown }): { ok: boolean; error?: string; import_id?: string; reason?: string } {
  if (typeof input?.import_id !== "string" || !UUID_RE.test(input.import_id)) return { ok: false, error: "bad_import_id" };
  const reason = clean(input.reason, 200);
  if (!reason) return { ok: false, error: "void_reason_required" };
  return { ok: true, import_id: input.import_id, reason };
}

/** v_brain_market_price_position subset. */
export interface PricePositionRow {
  product_id?: string | null;
  sku?: string | null;
  own_price_cents?: number | null;
  comp_median_cents?: number | null;
  comp_count?: number | null;
  gap_pct?: number | string | null;
  position?: string | null;
  ebay_do_not_list?: boolean | null;
  site_only_backorder?: boolean | null;
}

/** v_brain_market_title_gaps subset. */
export interface TitleGapRow {
  product_id?: string | null;
  sku?: string | null;
  keyword?: string | null;
  comp_hits?: number | null;
  ebay_do_not_list?: boolean | null;
  site_only_backorder?: boolean | null;
}

export interface GapProposal {
  actor: string;
  lever: string;
  usage_class: "light";
  status: "proposed";
  sku: string;
  platform: "ebay";
  proposal: string;
  rationale: string;
  metrics_before: Record<string, unknown>;
  policy_flags: Record<string, unknown>;
  dedupe_key: string;
  issue_key: string;
  is_test: boolean;
}

export function gapDedupeKey(sku: string, etDate: string): string {
  return MARKET_INTEL_ACTOR + ":" + clean(sku, 64).toUpperCase() + ":" + String(etDate);
}

/**
 * Skip reason for a SKU, or null when a proposal may target it.
 * Frozen coins, DO-NOT-LIST (true OR unknown/null fails closed) and site-only backorder are skipped.
 */
export function proposalSkipReason(sku: string, dnl: unknown, backorder: unknown): string | null {
  if (!sku) return "no_sku";
  if (isFrozenSku(sku)) return "frozen_coin";
  if (dnl !== false) return "do_not_list";
  if (backorder === true) return "backorder";
  return null;
}

/**
 * Price-position + title-gap rows -> at most one PROPOSED decision per SKU per ET day.
 * Propose-only: the text is advice for Justin; no price/title/listing change is attached.
 * existingKeys: dedupe keys already in brain_decisions for today (re-runs write nothing).
 */
export function buildGapProposals(input: {
  prices: PricePositionRow[];
  gaps: TitleGapRow[];
  etDate: string;
  existingKeys?: string[];
}): { proposals: GapProposal[]; skipped: Array<{ sku: string; reason: string }> } {
  const bySku = new Map<string, { price?: PricePositionRow; keywords: Array<{ k: string; hits: number }>; dnl: unknown; backorder: unknown }>();
  const touch = (sku: string, dnl: unknown, backorder: unknown) => {
    let e = bySku.get(sku);
    if (!e) { e = { keywords: [], dnl, backorder }; bySku.set(sku, e); }
    if (dnl !== false) e.dnl = dnl;
    if (backorder === true) e.backorder = true;
    return e;
  };
  for (const p of input.prices || []) {
    const sku = clean(p?.sku, 64).toUpperCase();
    if (!sku) continue;
    if (p.position !== "above" && p.position !== "below") continue;
    touch(sku, p.ebay_do_not_list, p.site_only_backorder).price = p;
  }
  for (const g of input.gaps || []) {
    const sku = clean(g?.sku, 64).toUpperCase();
    const k = clean(g?.keyword, 40).toLowerCase();
    if (!sku || !k) continue;
    touch(sku, g.ebay_do_not_list, g.site_only_backorder).keywords.push({ k, hits: Number(g.comp_hits) || 0 });
  }
  const existing = new Set(input.existingKeys || []);
  const proposals: GapProposal[] = [];
  const skipped: Array<{ sku: string; reason: string }> = [];
  for (const sku of [...bySku.keys()].sort()) {
    const e = bySku.get(sku)!;
    const reason = proposalSkipReason(sku, e.dnl, e.backorder);
    if (reason) { skipped.push({ sku, reason }); continue; }
    const key = gapDedupeKey(sku, input.etDate);
    if (existing.has(key)) { skipped.push({ sku, reason: "already_today" }); continue; }
    const kws = e.keywords.sort((a, b) => b.hits - a.hits || a.k.localeCompare(b.k)).slice(0, MAX_KEYWORDS_PER_PROPOSAL);
    const parts: string[] = [];
    const why: string[] = [];
    if (e.price) {
      const own = e.price.own_price_cents, med = e.price.comp_median_cents;
      parts.push("price is " + e.price.position + " the comp band");
      why.push("Own eBay " + fmt(own) + " vs comp median " + fmt(med) + " (" + String(e.price.gap_pct ?? "?") + "%, " + String(e.price.comp_count ?? 0) + " comps).");
    }
    if (kws.length) {
      parts.push("title may be missing: " + kws.map((x) => x.k).join(", "));
      why.push("Keywords seen in >= 2 comps but not in our name.");
    }
    if (!parts.length) continue;
    proposals.push({
      actor: MARKET_INTEL_ACTOR,
      lever: MARKET_INTEL_LEVER,
      usage_class: "light",
      status: "proposed",
      sku,
      platform: "ebay",
      proposal: "Market intel (review only): " + parts.join("; ") + ".",
      rationale: why.join(" ") + " Propose-only; no price or listing change is made.",
      metrics_before: {
        position: e.price?.position ?? null,
        own_price_cents: e.price?.own_price_cents ?? null,
        comp_median_cents: e.price?.comp_median_cents ?? null,
        comp_count: e.price?.comp_count ?? null,
        keywords: kws.map((x) => x.k),
      },
      policy_flags: { propose_only: true, no_auto_change: true },
      dedupe_key: key,
      issue_key: MARKET_INTEL_ACTOR + ":" + sku,
      is_test: false,
    });
  }
  return { proposals, skipped };
}

function fmt(c: unknown): string {
  return typeof c === "number" && Number.isFinite(c) ? "$" + (c / 100).toFixed(2) : "?";
}
