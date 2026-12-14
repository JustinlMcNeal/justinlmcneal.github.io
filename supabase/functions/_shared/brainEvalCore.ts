// KK Brain evals — pure replay and preflight rules (brain/39-brain-evals phase 3).
// No network, no DB, no secrets, no node:* imports. Shared by scripts/brain/eval-replay.mjs,
// the selftest, brain-safe-act (preflight gate) and brain-ebay-pulse (eval_weekly).

export const PREFLIGHT_MAX_AGE_DAYS = 7;

export type FrozenInput = {
  sellable?: number | null;
  ebay_qty?: number | null;
  listing_active?: boolean | null;
  ebay_do_not_list?: boolean | null;
  frozen_coin?: boolean | null;
  virtual_bundle?: boolean | null;
};

export type GoldenCase = {
  slug: string;
  sensor?: string;
  sku: string;
  expected_actionable: boolean;
  frozen_input: FrozenInput;
  notes?: string;
};

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// Replay rule: actionable only when the listing is active, not do-not-list, not a frozen coin,
// eBay qty is known, and frozen sellable is below it. Missing or odd data is never actionable.
export function isActionable(input: FrozenInput | null | undefined): boolean {
  if (!input || typeof input !== "object") return false;
  if (input.ebay_do_not_list !== false) return false; // unknown do-not-list fails closed
  if (input.frozen_coin === true) return false;
  if (input.listing_active !== true) return false;
  const ebayQty = num(input.ebay_qty);
  const sellable = num(input.sellable);
  if (ebayQty === null || sellable === null) return false;
  return sellable < ebayQty;
}

export type ReplayRow = { slug: string; sku: string; expected: boolean; actual: boolean; match: boolean };
export type ReplayResult = { passed: boolean; total: number; matched: number; mismatches: ReplayRow[]; rows: ReplayRow[] };

export function replayGolden(cases: GoldenCase[] | null | undefined): ReplayResult {
  const list = Array.isArray(cases) ? cases : [];
  const rows: ReplayRow[] = list.map((c) => {
    const actual = isActionable(c && c.frozen_input);
    const expected = c && c.expected_actionable === true;
    return { slug: String(c && c.slug), sku: String(c && c.sku), expected, actual, match: actual === expected };
  });
  const mismatches = rows.filter((r) => !r.match);
  return { passed: rows.length > 0 && mismatches.length === 0, total: rows.length, matched: rows.length - mismatches.length, mismatches, rows };
}

export type EvalRun = { kind?: string | null; act_type?: string | null; passed?: boolean | null; created_at?: string | null };

export type PreflightDecision = { allowed: boolean; reason: string; run_created_at?: string | null };

// Preflight gate for settings_update. Only an off/missing -> on change needs a passing preflight
// newer than 7 days (the newest preflight row for that act type must be the passing one).
// Disabling or keeping a flag as-is is never blocked. Unreadable runs refuse (fail closed).
export function decidePreflight(args: {
  actType: string;
  currentEnabled: boolean | null | undefined;
  nextEnabled: boolean | null | undefined;
  runs: EvalRun[] | null | undefined;
  runsError?: unknown;
  now?: Date;
  maxAgeDays?: number;
}): PreflightDecision {
  if (args.nextEnabled !== true) return { allowed: true, reason: "not_enabling" };
  if (args.currentEnabled === true) return { allowed: true, reason: "already_enabled" };
  if (args.runsError || !Array.isArray(args.runs)) return { allowed: false, reason: "preflight_unreadable" };
  const now = args.now instanceof Date ? args.now.getTime() : Date.now();
  const maxAgeMs = (args.maxAgeDays ?? PREFLIGHT_MAX_AGE_DAYS) * 86400000;
  let newest: EvalRun | null = null;
  let newestTs = -Infinity;
  for (const r of args.runs) {
    if (!r || r.kind !== "preflight" || r.act_type !== args.actType) continue;
    const ts = Date.parse(String(r.created_at ?? ""));
    if (!Number.isFinite(ts)) continue;
    if (ts > newestTs) { newestTs = ts; newest = r; }
  }
  if (!newest) return { allowed: false, reason: "preflight_required" };
  const created = newest.created_at ?? null;
  if (newest.passed !== true) return { allowed: false, reason: "preflight_required", run_created_at: created };
  if (newestTs > now + 5 * 60000) return { allowed: false, reason: "preflight_required", run_created_at: created };
  if (now - newestTs > maxAgeMs) return { allowed: false, reason: "preflight_required", run_created_at: created };
  return { allowed: true, reason: "preflight_passed", run_created_at: created };
}

// Bool-ish read of a brain_settings flag value (true, "true", "on", 1).
export function flagOn(v: unknown): boolean {
  if (v === true || v === 1) return true;
  if (typeof v === "string") return ["true", "on", "1", "yes"].includes(v.trim().toLowerCase());
  return false;
}

// ---- brain/39 phase 4: settings gate and weekly eval helpers (pure) ----

export const EVAL_WEEKLY_MODE = "eval_weekly";
export const EVAL_PREFLIGHT_MODE = "eval_preflight";
export const EVAL_FAIL_PREFIX = "eval-fail";
const ACT_TYPE_RE = /^[a-z0-9_]{1,64}$/;

/** Same shape as brain_settings.act_type_enabled keys (a-z, 0-9, _; 1-64 chars). */
export function isValidActType(v: unknown): v is string {
  return typeof v === "string" && ACT_TYPE_RE.test(v);
}

/**
 * Act types a settings patch turns from off or missing to on. Keys already true stay out (they are never
 * gated) and keys set to false stay out (disabling is never blocked). Sorted for stable output.
 */
export function enablingActTypes(
  current: Record<string, unknown> | null | undefined,
  next: Record<string, unknown> | null | undefined,
): string[] {
  if (!next || typeof next !== "object" || Array.isArray(next)) return [];
  const cur: Record<string, unknown> = current && typeof current === "object" && !Array.isArray(current) ? current : {};
  return Object.keys(next).filter((k) => next[k] === true && cur[k] !== true).sort();
}

/** One health decision per Eastern day for a failed weekly eval. is_test runs get their own key. */
export function evalFailDedupeKey(etDate: string, isTest = false): string {
  return EVAL_FAIL_PREFIX + ":" + etDate + (isTest ? ":test" : "");
}

export type EvalCaseRow = {
  slug: string;
  sensor: string | null;
  sku: string;
  expected_actionable: boolean;
  actual_actionable: boolean;
  matched: boolean;
};

export type EvalResult = {
  cases_total: number;
  cases_matched: number;
  quality_score: number;
  mismatches: string[];
  cases: EvalCaseRow[];
};

/** brain_eval_runs.result shape read by v_brain_decision_quality and v_brain_sensor_false_positives. */
export function buildEvalResult(cases: GoldenCase[] | null | undefined, replay: ReplayResult): EvalResult {
  const list = Array.isArray(cases) ? cases : [];
  const sensorBySlug = new Map<string, string | null>();
  for (const c of list) if (c) sensorBySlug.set(String(c.slug), typeof c.sensor === "string" ? c.sensor : null);
  const rows: EvalCaseRow[] = replay.rows.map((r) => ({
    slug: r.slug,
    sensor: sensorBySlug.get(r.slug) ?? null,
    sku: r.sku,
    expected_actionable: r.expected,
    actual_actionable: r.actual,
    matched: r.match,
  }));
  const quality = replay.total > 0 ? Math.round((replay.matched / replay.total) * 10000) / 10000 : 0;
  return {
    cases_total: replay.total,
    cases_matched: replay.matched,
    quality_score: quality,
    mismatches: rows.filter((r) => !r.matched).map((r) => r.slug),
    cases: rows,
  };
}
