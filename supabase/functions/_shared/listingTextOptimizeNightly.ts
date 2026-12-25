/**
 * KK Brain plan 49 -- listing text optimizer, nightly pick + run rules (brain/49-listing-text-optimizer phase 5).
 *
 * Pure module used by brain-ebay-pulse mode "listing_text_optimize". No Deno, no node: imports, no URL imports,
 * no network, no eBay or model calls. Only the sibling pure core is imported.
 *   - buildNightlyCandidates: DB-side pre-filter + rank (live text and edited_elsewhere are re-checked by
 *     brain-safe-act listing_auto after get_item).
 *   - classifyAutoResult: one listing_auto response -> written / refused / draft failure / stop / failure.
 *   - nightlyStopCode: seatbelt refusals that end the forward loop for tonight.
 *   - shouldRunAtHour: 4:00 AM ET guard for the "0 8,9 * * *" cron (dry_run and force skip it).
 *   - nightlyHealthReason: one health note per run (run failure, read-back failure, 3+ draft failures).
 */

import {
  chooseLever,
  championDue,
  checkEligibility,
  HEALTH_DRAFT_FAIL_THRESHOLD,
  isEasternHour,
  MAX_WRITES_PER_NIGHT,
  rankCandidates,
  type Candidate,
  type TextLever,
  type TrialRow,
} from "./listingTextOptimizeCore.ts";

export const NIGHTLY_RUN_HOUR_ET = 4;
/** listing_auto calls per run (writes stay at MAX_WRITES_PER_NIGHT; refusals use the rest). */
export const NIGHTLY_MAX_CALLS = 24;
export const NIGHTLY_CANDIDATE_POOL = 36;
export const NIGHTLY_CALL_TIMEOUT_MS = 70_000;
export const NIGHTLY_RUN_BUDGET_MS = 105_000;
export const NIGHTLY_MIN_CALL_MS = 25_000;

/** Seatbelt refusals: nothing else tonight would pass either, so the forward loop stops. */
export const STOP_CODES = [
  "settings_unavailable",
  "kill_switch_off",
  "act_type_disabled",
  "daily_cap_unconfigured",
  "daily_cap_reached",
  "usage_gate",
  "model_unconfigured",
] as const;

/** Trial statuses that mean a forward text went live (same list as listingTextOptimize.ts). */
const WRITTEN_STATUSES = ["written", "readback_failed", "live", "kept", "reverted", "lost", "inconclusive", "restored"];

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v).trim();
}
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export interface NightlyProduct {
  id: string;
  code?: string | null;
  ebay_sku?: string | null;
  ebay_status?: string | null;
  ebay_do_not_list?: boolean | null;
  site_only_backorder?: boolean | null;
  ebay_item_group_key?: string | null;
}
export interface NightlyTrial {
  product_id: string;
  field?: string | null;
  kind?: string | null;
  status?: string | null;
  is_test?: boolean | null;
  written_at?: string | null;
}
export interface NightlyChampion {
  product_id: string;
  field?: string | null;
  next_challenge_at?: string | null;
}
export interface NightlyInput {
  products: readonly NightlyProduct[];
  sellable: ReadonlyMap<string, number>;
  openExperimentSkus: ReadonlySet<string>;
  trials: readonly NightlyTrial[];
  champions: readonly NightlyChampion[];
  /** eBay score per SKU (score_ebay, else score_overall); missing = unknown. */
  scores: ReadonlyMap<string, number | null>;
  /** Trailing 90-day settled profit per unit (cents) per SKU; missing = unknown. */
  profitPerUnit: ReadonlyMap<string, number | null>;
}
export interface NightlyPick {
  product_id: string;
  sku: string;
  lever: TextLever;
  role: "initial" | "challenger";
  ebay_score: number | null;
  profit_per_unit_90d: number | null;
}

/**
 * Pre-filter and rank with the core rules. Fails closed on do-not-list (only false passes), skips site-only
 * backorder, groups, no stock, open real experiments, the 14-day churn limit and resting champions.
 * Live text (edited_elsewhere) is unknown here; listing_auto re-checks it after get_item.
 */
export function buildNightlyCandidates(input: NightlyInput, nowMs: number, limit: number = NIGHTLY_CANDIDATE_POOL): { picks: NightlyPick[]; skipped: Record<string, number>; considered: number } {
  const skipped: Record<string, number> = {};
  const skip = (r: string) => {
    skipped[r] = (skipped[r] ?? 0) + 1;
  };
  const eligible: Array<Candidate & { _pick: NightlyPick }> = [];
  for (const p of input.products) {
    const sku = str(p.ebay_sku) || str(p.code);
    if (!str(p.id) || !sku) {
      skip("no_ebay_sku");
      continue;
    }
    const realTrials = input.trials.filter((t) => t.product_id === p.id && t.is_test !== true);
    const champs = input.champions.filter((c) => c.product_id === p.id);
    const tc = champs.find((c) => c.field === "ebay_title") ?? null;
    const dc = champs.find((c) => c.field === "ebay_description") ?? null;
    const lever = chooseLever({
      titleChampion: !!tc,
      titleChallengeDue: tc ? championDue(tc.next_challenge_at, nowMs) : false,
      descriptionChampion: !!dc,
      descriptionChallengeDue: dc ? championDue(dc.next_challenge_at, nowMs) : false,
    });
    if (!lever) {
      skip("no_lever_open");
      continue;
    }
    const champ = lever === "ebay_title" ? tc : dc;
    const trialRows: TrialRow[] = realTrials
      .filter((t) => t.kind === "forward" && WRITTEN_STATUSES.includes(str(t.status)))
      .map((t) => ({ kind: t.kind, written_at: t.written_at ?? null }));
    const score = input.scores.get(sku) ?? null;
    const ppu = input.profitPerUnit.get(sku) ?? null;
    const c: Candidate = {
      sku,
      product_id: p.id,
      code: p.code ?? null,
      ebay_status: p.ebay_status ?? null,
      ebay_do_not_list: p.ebay_do_not_list,
      site_only_backorder: p.site_only_backorder,
      ebay_item_group_key: p.ebay_item_group_key ?? null,
      sellable_qty: input.sellable.get(p.id) ?? 0,
      has_open_experiment: input.openExperimentSkus.has(sku) || (!!str(p.code) && input.openExperimentSkus.has(str(p.code))),
      trials: trialRows,
      ebay_score: score,
      profit_per_unit_90d: ppu,
      has_champion: !!champ,
      next_challenge_at: champ?.next_challenge_at ?? null,
    };
    // Site-only backorder: an unreadable flag also fails closed here (listing_auto requires false).
    if (p.site_only_backorder !== false) {
      skip(p.site_only_backorder === true ? "site_only_backorder" : "site_only_backorder_unknown");
      continue;
    }
    const e = checkEligibility(c, nowMs);
    if (!e.ok) {
      skip(e.reason);
      continue;
    }
    eligible.push({
      ...c,
      _pick: { product_id: p.id, sku, lever, role: champ ? "challenger" : "initial", ebay_score: num(score), profit_per_unit_90d: num(ppu) },
    });
  }
  const ranked = rankCandidates(eligible, limit) as Array<Candidate & { _pick: NightlyPick }>;
  return { picks: ranked.map((r) => r._pick), skipped, considered: input.products.length };
}

export type AutoKind = "written" | "readback_failed" | "draft_failed" | "refused" | "stop" | "preview" | "auth_failed" | "failed";

/** Classify one brain-safe-act listing_auto response (http null = network error or timeout). */
export function classifyAutoResult(http: number | null, body: Record<string, unknown> | null): { kind: AutoKind; code: string | null; title_refused: boolean } {
  const code = body ? (str(body.error) || null) : null;
  const titleRefused = body?.title_refused === true;
  if (http === 401 || http === 403) return { kind: "auth_failed", code: code ?? "http_" + http, title_refused: false };
  if (http === null || !body) return { kind: "failed", code: code ?? "no_response", title_refused: false };
  if (http >= 500) return { kind: "failed", code: code ?? "http_" + http, title_refused: false };
  if (body.ok === true && body.written === true) return { kind: body.read_back === false ? "readback_failed" : "written", code: null, title_refused: false };
  if (body.ok === true && body.dry_run === true) return { kind: "preview", code: null, title_refused: false };
  if (code && (STOP_CODES as readonly string[]).includes(code)) return { kind: "stop", code, title_refused: false };
  if (body.draft_failed === true) return { kind: "draft_failed", code, title_refused: titleRefused };
  if (http >= 400) return { kind: "failed", code: code ?? "http_" + http, title_refused: false };
  return { kind: "refused", code, title_refused: titleRefused };
}

/** The cron fires at 08:00 and 09:00 UTC; only the one that is 4 AM ET runs. dry_run and force skip the guard. */
export function shouldRunAtHour(nowMs: number, opts: { dryRun?: boolean; force?: boolean } = {}): boolean {
  if (opts.dryRun || opts.force) return true;
  return isEasternHour(nowMs, NIGHTLY_RUN_HOUR_ET);
}

/** Writes still allowed tonight from the forward gate's remaining scaled cap. */
export function nightlyWriteBudget(remaining: unknown): number {
  const r = num(remaining);
  if (r === null) return 0;
  return Math.max(0, Math.floor(r));
}

/** One health note per run: run failure, read-back failure, or 3+ model/validation failures. Null = none. */
export function nightlyHealthReason(s: { runFailures: readonly string[]; readbackFailedSkus: readonly string[]; draftFailures: number }): string | null {
  if (s.runFailures.length) return "nightly run failed: " + s.runFailures.slice(0, 5).join(", ");
  if (s.readbackFailedSkus.length) return "read-back after write did not match";
  if (s.draftFailures >= HEALTH_DRAFT_FAIL_THRESHOLD) return s.draftFailures + " model or validation failures in one nightly run";
  return null;
}
