// KK Brain plan 66 listing diagnosis -- pulse mode "listing_review" (phase 7).
// Review window (3:40 AM ET, after the 3:15 diagnosis, before the 4:00 title window).
// Until KK Listings exists, the run records a Smojo review. After the gated bot create
// (brain_settings.kk_listings_enabled = true), it stores the KK Listings confirm or lever/rank
// change, and every change needs a recorded data reason. A change with no reason is refused.
// Usage >= 70% or away mode: the review is skipped and the diagnosis lever and rank stand.
// Writes only review columns on brain_listing_diagnoses (migration 20270256, NOT APPLIED).
// Never calls a listing write, marketplace, decision, or bell. dry_run writes nothing.
// DB access is injectable (ReviewIo) for the Node selftest. No Deno, no node:*, no network imports.

import { CAUSE_LEVERS, LEVERS, USAGE_SKIP_PCT, agentSkips, normSku, type Cause, type Lever } from "./listingDiagnosisCore.ts";
import { DIAGNOSIS_TABLE, etDay } from "./listingDiagnosisMode.ts";

export const LISTING_REVIEW_MODE = "listing_review";
export const KK_LISTINGS_FLAG = "kk_listings_enabled";

type Row = Record<string, unknown>;
// deno-lint-ignore no-explicit-any
type Sb = any;

export type Reviewer = "smojo" | "kk_listings";

export interface DiagnosisRecord {
  id: string;
  diag_date: string;
  ebay_listing_id: string;
  sku: string;
  cause: string;
  lever: string | null;
  rank: number;
  review_status: string;
  evidence?: Record<string, unknown> | null;
}

export interface ReviewInput {
  lever_changes?: { sku: string; lever: string; reason?: string | null }[] | null;
  order?: { sku: string; reason?: string | null }[] | null; // proposed top-first order
}

export interface ReviewContextRow { away_mode: boolean; kk_listings_enabled: boolean; }

export interface ReviewUpdate {
  id: string;
  sku: string;
  review_status: "confirmed" | "changed" | "skipped";
  reviewed_by: Reviewer;
  reviewed_lever: string | null;
  reviewed_rank: number | null;
  review_reason: string | null;
  reviewed_at: string;
}

export interface ReviewIo {
  loadDiagnoses(diagDate: string): Promise<DiagnosisRecord[]>;
  loadContext(): Promise<ReviewContextRow>;
  /** Update only review columns, by row id. Returns rows written. */
  writeReviews(updates: ReviewUpdate[]): Promise<number>;
}

const str = (v: unknown): string => String(v ?? "").trim();
const hasReason = (r: unknown): boolean => typeof r === "string" && r.trim().length > 0;
const arr = (v: unknown): string[] => Array.isArray(v) ? v.map((x) => String(x)) : [];
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Why a lever change on this row is refused, or null when allowed. */
export function leverChangeRefused(row: DiagnosisRecord, lever: string, reason: unknown): string | null {
  if (!hasReason(reason)) return "no_reason";
  if (!(LEVERS as readonly string[]).includes(lever) || lever === "none") return "unknown_lever";
  if (!row.lever) return "hold_row"; // healthy / label_pending / open_experiment / stock_mismatch keep their hold
  const allowed = (CAUSE_LEVERS as Record<string, readonly Lever[]>)[row.cause as Cause] ?? [];
  if (!allowed.includes(lever as Lever)) return "outside_cause";
  const ev = row.evidence ?? {};
  if (arr(ev.family_frozen_levers).includes(lever)) return "family_freeze";
  if (arr(ev.plan67_refused_levers).includes(lever)) return "plan67_refused";
  if (ev.open_experiment) return "open_experiment";
  if (lever === row.lever) return "same_lever";
  return null;
}

/** Pure review planner: one update per pending diagnosis row. */
export function planReview(rows: DiagnosisRecord[], review: ReviewInput | null | undefined, ctx: { usage_pct?: number | null; away?: boolean | null; reviewer: Reviewer }, nowIso: string):
  { status: "skipped" | "reviewed"; skip_reason: string | null; updates: ReviewUpdate[]; refused: string[]; changed: number } {
  const pending = rows.filter((r) => r.review_status === "pending");
  const skip = agentSkips({ usage_pct: ctx.usage_pct, away: ctx.away });
  const base = (r: DiagnosisRecord): ReviewUpdate => ({ id: r.id, sku: r.sku, review_status: "confirmed", reviewed_by: ctx.reviewer, reviewed_lever: null, reviewed_rank: null, review_reason: null, reviewed_at: nowIso });
  if (skip) {
    return { status: "skipped", skip_reason: skip, refused: [], changed: 0,
      updates: pending.map((r) => ({ ...base(r), review_status: "skipped", review_reason: "skip:" + skip })) };
  }
  const refused: string[] = [];
  const bySku = new Map(pending.map((r) => [normSku(r.sku), r]));
  const ups = new Map(pending.map((r) => [r.id, base(r)]));
  const reasons = new Map<string, string[]>();
  const note = (id: string, s: string) => { reasons.set(id, [...(reasons.get(id) ?? []), s]); };

  for (const c of review?.lever_changes ?? []) {
    const r = bySku.get(normSku(c.sku));
    if (!r) { refused.push("lever:" + c.sku + ":unknown"); continue; }
    const why = leverChangeRefused(r, str(c.lever), c.reason);
    if (why) { refused.push("lever:" + c.sku + ":" + why); continue; }
    const u = ups.get(r.id) as ReviewUpdate;
    u.reviewed_lever = str(c.lever); u.review_status = "changed";
    note(r.id, "lever " + (r.lever ?? "none") + "->" + u.reviewed_lever + ": " + str(c.reason));
  }

  // Reorder: listings with a data reason move to the front in the given order; the rest keep
  // diagnosis order behind them. Only actionable rows (lever named) take part.
  const actionable = pending.filter((r) => r.lever).sort((a, b) => a.rank - b.rank);
  const front: DiagnosisRecord[] = [];
  for (const o of review?.order ?? []) {
    const r = bySku.get(normSku(o.sku));
    if (!r) { refused.push("order:" + o.sku + ":unknown"); continue; }
    if (!hasReason(o.reason)) { refused.push("order:" + o.sku + ":no_reason"); continue; }
    if (!r.lever) { refused.push("order:" + o.sku + ":hold_row"); continue; }
    if (front.includes(r)) continue;
    front.push(r); note(r.id, "rank: " + str(o.reason));
  }
  if (front.length) {
    const ordered = [...front, ...actionable.filter((r) => !front.includes(r))];
    const ranks = actionable.map((r) => r.rank).sort((a, b) => a - b);
    ordered.forEach((r, i) => {
      const newRank = ranks[i];
      if (newRank === r.rank) return;
      const u = ups.get(r.id) as ReviewUpdate;
      u.reviewed_rank = newRank;
      if (front.includes(r)) u.review_status = "changed"; // moved with a data reason
    });
  }
  for (const [id, rs] of reasons) { const u = ups.get(id) as ReviewUpdate; if (u.review_status === "changed") u.review_reason = rs.join("; ").slice(0, 500); }
  const updates = [...ups.values()];
  return { status: "reviewed", skip_reason: null, updates, refused, changed: updates.filter((u) => u.review_status === "changed").length };
}

export interface ReviewResult { http: number; body: Record<string, unknown> }

/** Mode runner. Writes review columns only, and only when not dry_run. */
export async function runListingReview(io: ReviewIo, opts: { dryRun: boolean; now?: Date; usagePct?: unknown; review?: ReviewInput | null }): Promise<ReviewResult> {
  const dryRun = opts.dryRun === true;
  const now = opts.now ?? new Date();
  const diagDate = etDay(now);
  const base = { mode: LISTING_REVIEW_MODE, dry_run: dryRun, diag_date: diagDate, marketplace_writes: 0, listing_writes: 0 };
  let rows: DiagnosisRecord[], ctx: ReviewContextRow;
  try { [rows, ctx] = await Promise.all([io.loadDiagnoses(diagDate), io.loadContext()]); }
  catch (e) { return { http: 500, body: { ok: false, ...base, error: "review_facts_unreadable", detail: String(e instanceof Error ? e.message : e).slice(0, 200), written: 0 } }; }
  // Fail closed: no diagnosis today means nothing to review; consumers hold on missing diagnosis.
  if (!rows.length) return { http: 200, body: { ok: false, ...base, error: "no_diagnosis_today", reviewer: null, written: 0 } };
  const reviewer: Reviewer = ctx.kk_listings_enabled ? "kk_listings" : "smojo";
  const usage = num(opts.usagePct);
  const plan = planReview(rows, opts.review ?? null, { usage_pct: usage, away: ctx.away_mode, reviewer }, now.toISOString());
  const summary = {
    reviewer, status: plan.status, skip_reason: plan.skip_reason, usage_pct: usage, usage_skip_pct: USAGE_SKIP_PCT,
    rows: rows.length, pending: plan.updates.length, already_reviewed: rows.length - plan.updates.length,
    changed: plan.changed, refused: plan.refused,
  };
  if (dryRun) return { http: 200, body: { ok: true, ...base, ...summary, written: 0, updates: plan.updates } };
  let written = 0;
  if (plan.updates.length) {
    try { written = await io.writeReviews(plan.updates); }
    catch (e) { return { http: 500, body: { ok: false, ...base, ...summary, error: "review_write_failed", detail: String(e instanceof Error ? e.message : e).slice(0, 200), written: 0 } }; }
  }
  return { http: 200, body: { ok: true, ...base, ...summary, written, updates: plan.updates } };
}

/** Supabase adapter. Reads diagnosis rows + brain_settings; the only write is review columns. */
export function supabaseReviewIo(sb: Sb): ReviewIo {
  return {
    async loadDiagnoses(diagDate) {
      const r = await sb.from(DIAGNOSIS_TABLE).select("id, diag_date, ebay_listing_id, sku, cause, lever, rank, review_status, evidence")
        .eq("diag_date", diagDate).order("rank", { ascending: true }).limit(5000);
      if (r.error) throw new Error(DIAGNOSIS_TABLE + ": " + str(r.error.message ?? r.error));
      return Array.isArray(r.data) ? r.data as DiagnosisRecord[] : [];
    },
    async loadContext() {
      const r = await sb.from("brain_settings").select("*").eq("id", 1).maybeSingle();
      if (r.error) throw new Error("brain_settings: " + str(r.error.message ?? r.error));
      const s = (r.data ?? {}) as Row;
      // Fail closed: away unless read as false; KK Listings only when the flag is exactly true.
      return { away_mode: s.away_mode === false ? false : true, kk_listings_enabled: s[KK_LISTINGS_FLAG] === true };
    },
    async writeReviews(updates) {
      let n = 0;
      for (const u of updates) {
        const { id, sku: _sku, ...cols } = u;
        const r = await sb.from(DIAGNOSIS_TABLE).update(cols).eq("id", id).eq("review_status", "pending");
        if (r.error) throw new Error(str(r.error.message ?? r.error));
        n++;
      }
      return n;
    },
  };
}
