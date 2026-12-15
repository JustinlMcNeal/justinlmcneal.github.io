// KK Brain plan 35 phase 3 -- review sentiment score annotation + low-rating quality bell.
// Pure TS: no Deno, no URL imports, no node: imports. Supabase client and insertDecision are injected.
// Score: copies v_brain_review_sentiment into why.review_sentiment (annotation only; no weight or
// COEFFICIENTS_VERSION change; fails open when the view is missing).
// review_quality (light): one propose-only bell (theme quality -> lever supplier) per low-rated SKU per
// America/New_York day. Decision FIRST (status proposed), then the bell with decision_id + dedupe_key.
// A scan with no rating at or below 2 in 90 days writes zero rows. Never ends a listing, writes stock,
// sends SMS, inserts experiments or calls a marketplace. Site reviews only (no PII columns read).

export const REVIEW_QUALITY_MODE = "review_quality";
export const REVIEW_QUALITY_ACTOR = "review_quality";
export const REVIEW_QUALITY_THEME = "quality";
export const REVIEW_QUALITY_LEVER = "supplier";
export const REVIEW_SENTIMENT_VIEW = "v_brain_review_sentiment";
export const REVIEW_QUALITY_MAX_BELLS = 25;
const SENT_COLS = "product_code, reviews_total, reviews_approved, avg_rating, low_count, low_count_90d, reviews_90d, " +
  "avg_rating_90d, photo_count, last_review_at, last_low_at, sentiment";

// deno-lint-ignore no-explicit-any
type Sb = any;
type DecisionIn = Record<string, unknown>;
export type ReviewQualityDeps = { insertDecision: (sb: Sb, row: DecisionIn) => Promise<{ id: string; created: boolean }> };
export type ModeResult = { http: number; body: Record<string, unknown> };
export type ReviewSentimentRow = {
  product_code: string | null;
  reviews_total?: unknown;
  reviews_approved?: unknown;
  avg_rating?: unknown;
  low_count?: unknown;
  low_count_90d?: unknown;
  reviews_90d?: unknown;
  avg_rating_90d?: unknown;
  photo_count?: unknown;
  last_review_at?: string | null;
  last_low_at?: string | null;
  sentiment?: string | null;
};

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function reviewEtDate(d: Date = new Date()): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return g("year") + "-" + g("month") + "-" + g("day");
}

/** YYYY-MM-DD:<sku>:review-quality (ET date). Same key on the bell and its decision. */
export function reviewQualityDedupeKey(etDate: string, sku: string): string {
  return String(etDate).slice(0, 10) + ":" + sku + ":review-quality";
}

/** Compact, PII-free score annotation for one SKU. */
export function reviewSentimentWhy(r: ReviewSentimentRow | null | undefined): Record<string, unknown> | null {
  if (!r || !r.product_code) return null;
  return {
    sentiment: r.sentiment ?? null,
    avg_rating: num(r.avg_rating),
    reviews_total: num(r.reviews_total) ?? 0,
    low_count_90d: num(r.low_count_90d) ?? 0,
    avg_rating_90d: num(r.avg_rating_90d),
    last_low_at: r.last_low_at ?? null,
    source: REVIEW_SENTIMENT_VIEW,
  };
}

/**
 * Sets why.review_sentiment on every score row (null when the SKU has no reviews or the view was not
 * readable). Annotation only: never touches score, subscores, weights or state. Never throws.
 */
export function annotateReviewSentiment(
  rows: { sku: string; why: Record<string, unknown> }[],
  sent: ReviewSentimentRow[] | null,
): { available: boolean; annotated: number } {
  let annotated = 0;
  try {
    const by = new Map<string, ReviewSentimentRow>();
    for (const s of sent ?? []) if (s && s.product_code) by.set(String(s.product_code), s);
    for (const r of rows) {
      if (!r || !r.why) continue;
      const w = sent ? reviewSentimentWhy(by.get(String(r.sku))) : null;
      r.why.review_sentiment = w;
      if (w) annotated += 1;
    }
  } catch {
    return { available: false, annotated };
  }
  return { available: sent !== null, annotated };
}

/** Reads the sentiment view. Missing view / any error => rows null (callers fail open). */
export async function loadReviewSentiment(sb: Sb): Promise<{ rows: ReviewSentimentRow[] | null; error: string | null }> {
  try {
    const { data, error } = await sb.from(REVIEW_SENTIMENT_VIEW).select(SENT_COLS).limit(5000);
    if (error) return { rows: null, error: String(error.message ?? error) };
    return { rows: (data || []) as ReviewSentimentRow[], error: null };
  } catch (e) {
    return { rows: null, error: errMsg(e) };
  }
}

/** SKUs with at least one rating <= 2 in the last 90 days, worst first. */
export function lowRatingSkus(rows: ReviewSentimentRow[]): ReviewSentimentRow[] {
  return rows
    .filter((r) => r && r.product_code && (num(r.low_count_90d) ?? 0) > 0)
    .sort((a, b) => (num(b.low_count_90d) ?? 0) - (num(a.low_count_90d) ?? 0) || String(a.product_code).localeCompare(String(b.product_code)));
}

/** Pure: the decision + bell for one low-rated SKU. */
export function reviewQualityRows(r: ReviewSentimentRow, etDate: string): { sku: string; bell: Record<string, unknown>; decision: DecisionIn } {
  const sku = String(r.product_code);
  const key = reviewQualityDedupeKey(etDate, sku);
  const low = num(r.low_count_90d) ?? 0;
  const avg = num(r.avg_rating);
  const total = num(r.reviews_total) ?? 0;
  const title = "Low rating on " + sku + ": stop restock";
  const detail = low + " site review(s) rated 2 or lower in 90 days" +
    (avg !== null ? " (avg " + avg + " of " + total + ")" : "") + ".";
  const propose = "Stop restocking " + sku + " and find a better supplier before the next parcel. " +
    "Nothing was ended or changed.";
  const snapshot = reviewSentimentWhy(r);
  const issue = "review-quality:" + sku;
  return {
    sku,
    bell: {
      dedupe_key: key,
      theme: REVIEW_QUALITY_THEME,
      severity: "warn",
      sku,
      title,
      detail,
      propose,
      created_for_date: String(etDate).slice(0, 10),
      payload: { item_id: issue, propose_only: true, plan: "brain/35", review_sentiment: snapshot },
    },
    decision: {
      actor: REVIEW_QUALITY_ACTOR,
      lever: REVIEW_QUALITY_LEVER,
      usage_class: "light",
      status: "proposed",
      sku,
      platform: "all",
      dedupe_key: key,
      issue_key: issue,
      proposal: propose,
      rationale: title + ". " + detail,
      metrics_before: { plan: "brain/35", review_sentiment: snapshot },
    },
  };
}

export async function runReviewQuality(sb: Sb, opts: { dryRun: boolean; today?: string }, deps: ReviewQualityDeps): Promise<ModeResult> {
  const etDate = opts.today ?? reviewEtDate();
  const base = { ok: true, mode: REVIEW_QUALITY_MODE, dry_run: opts.dryRun, et_date: etDate };
  const ld = await loadReviewSentiment(sb);
  if (ld.rows === null) {
    return { http: 500, body: { ...base, ok: false, error: "review_sentiment_read_failed", detail: ld.error, written: 0 } };
  }
  const low = lowRatingSkus(ld.rows);
  if (!low.length) return { http: 200, body: { ...base, low: 0, written: 0, proposed: [], skipped: [] } };
  const proposed: Record<string, unknown>[] = [];
  const skipped: Record<string, unknown>[] = [];
  let written = 0;
  for (const [i, r] of low.entries()) {
    const b = reviewQualityRows(r, etDate);
    if (i >= REVIEW_QUALITY_MAX_BELLS) { skipped.push({ sku: b.sku, reason: "cap" }); continue; }
    if (opts.dryRun) { proposed.push({ sku: b.sku, dedupe_key: b.bell.dedupe_key, decision_id: null, bell_written: false }); continue; }
    let decisionId: string;
    try { decisionId = (await deps.insertDecision(sb, b.decision)).id; } catch (e) { skipped.push({ sku: b.sku, reason: "decision_failed", detail: errMsg(e) }); continue; }
    if (!decisionId) { skipped.push({ sku: b.sku, reason: "decision_id_missing" }); continue; }
    const { data, error } = await sb.from("brain_notifications")
      .upsert({ ...b.bell, decision_id: decisionId }, { onConflict: "dedupe_key", ignoreDuplicates: true }).select("dedupe_key");
    if (error) { skipped.push({ sku: b.sku, reason: "bell_failed", detail: error.message }); continue; }
    const n = (data || []).length;
    written += n;
    proposed.push({ sku: b.sku, dedupe_key: b.bell.dedupe_key, decision_id: decisionId, bell_written: n > 0 });
  }
  const hardFail = skipped.some((s) => s.reason !== "cap");
  return { http: 200, body: { ...base, ok: !hardFail, low: low.length, written, proposed, skipped } };
}
