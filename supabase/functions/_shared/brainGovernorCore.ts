/**
 * KK Brain trust and seatbelts — governor pure core (brain/09-trust-and-seatbelts phase 3).
 *
 * No imports on purpose: brainGovernor.ts (Deno edge) wraps this with
 * Supabase reads/writes, and "node scripts/brain/brain-governor-selftest.mjs"
 * imports it directly (Node 24 strips the types). Erasable TypeScript only
 * (no enums, no namespaces, no parameter properties). Never calls a
 * marketplace, reads no env, holds no secrets.
 *
 * Mirrors the plan README locks: Fail-closed gate, Cap count, Anomaly stop,
 * settings_update contract, Usage governor. Unreadable settings refuse every
 * act; a missing daily cap refuses (never falls back to 10).
 */

// ---------------------------------------------------------------
// Constants
// ---------------------------------------------------------------

export const HEAVY_USAGE_LIMIT_PCT = 70;
export const USAGE_STALE_DAYS = 7;
export const FAIL_STREAK_MIN = 1;
export const FAIL_STREAK_MAX = 20;
export const DAILY_CAP_MAX = 10000;
export const GLOBAL_CAP_KEY = "_global";
export const NOTE_MAX_CHARS = 500;

/** brain_act_log.error prefixes that are not real eBay write failures. */
export const NON_WRITE_FAILURE_PREFIXES = ["no_op:", "dry_run:", "live_patch_disabled:"] as const;

/** Undo rows count against (and are gated by) the act family they reverse. */
export const ACT_FAMILY_OF: Readonly<Record<string, string>> = Object.freeze({
  ebay_qty_undo: "ebay_qty_lower",
});

export const GATE_CODES = [
  "settings_unavailable",
  "kill_switch_off",
  "act_type_disabled",
  "daily_cap_unconfigured",
  "daily_cap_reached",
] as const;
export type GateCode = (typeof GATE_CODES)[number];

const FLAG_KEY_RE = /^[a-z0-9_]{1,64}$/;

// ---------------------------------------------------------------
// Types
// ---------------------------------------------------------------

export type GovernorSettings = {
  acts_enabled: boolean;
  act_type_enabled: Record<string, unknown>;
  daily_caps: Record<string, unknown>;
  fail_streak_limit: number;
  streak_reset_at: string;
  usage_week_pct: number | null;
  usage_entered_at: string | null;
  updated_at: string | null;
  updated_by: string | null;
  /** Plan 11 (20261223): gates Pulse mode "send" email only. Absent until that column is read. */
  email_fallback?: boolean;
};

export type UsageVerdict = {
  heavyAllowed: boolean;
  lightAllowed: true;
  usageStale: boolean;
  usageWeekPct: number | null;
};

export type GovernorState = UsageVerdict & {
  settingsReadable: boolean;
  /** true only when settings are readable and acts_enabled === true (per-type flags/caps still apply). */
  actsAllowed: boolean;
  settings: GovernorSettings | null;
  /** Why settings are unreadable (null when readable). */
  error: string | null;
};

export type ActCounts = { used: number; globalUsed?: number | null };

export type GateResult =
  | { ok: true; actType: string; family: string; cap: number; used: number; remaining: number; globalCap: number | null; globalUsed: number | null }
  | { ok: false; code: GateCode; message: string; actType: string; family: string };

export type ActLogRowLike = {
  status?: unknown;
  error?: unknown;
  created_at?: unknown;
  act_type?: unknown;
};

// ---------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function toFiniteNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function toTimeMs(v: unknown): number | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

function isValidCap(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= DAILY_CAP_MAX;
}

function isCount(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0;
}

/** ebay_qty_undo -> ebay_qty_lower; anything else is its own family. */
export function actFamilyOf(actType: string): string {
  return Object.prototype.hasOwnProperty.call(ACT_FAMILY_OF, actType) ? ACT_FAMILY_OF[actType] : actType;
}

/** brain_act_log act_type values counted toward a family's daily cap. */
export function actTypesForFamily(actType: string): string[] {
  const family = actFamilyOf(actType);
  const out = [family];
  for (const [member, fam] of Object.entries(ACT_FAMILY_OF)) {
    if (fam === family && !out.includes(member)) out.push(member);
  }
  return out;
}

/** YYYY-MM-DD in America/New_York. */
export function easternDateKey(d: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return get("year") + "-" + get("month") + "-" + get("day");
}

/** Start of today in America/New_York as an ISO instant (cap window). */
export function easternDayStartIso(now: Date = new Date()): string {
  const key = easternDateKey(now);
  const [y, m, d] = key.split("-").map(Number);
  for (const offsetHours of [4, 5]) {
    const candidate = new Date(Date.UTC(y, m - 1, d, offsetHours));
    if (easternDateKey(candidate) === key && easternDateKey(new Date(candidate.getTime() - 1)) !== key) {
      return candidate.toISOString();
    }
  }
  return new Date(Date.UTC(y, m - 1, d, 4)).toISOString();
}

// ---------------------------------------------------------------
// Usage governor
// ---------------------------------------------------------------

/**
 * Heavy work only when usage_week_pct is a readable number < 70. Light work
 * is always allowed. usageStale (advisory) when usage_entered_at is missing,
 * unparseable, or older than 7 days.
 */
export function isHeavyAllowed(settings: GovernorSettings | null | undefined, now: Date = new Date()): UsageVerdict {
  if (!settings || typeof settings !== "object") {
    return { heavyAllowed: false, lightAllowed: true, usageStale: true, usageWeekPct: null };
  }
  const pct = settings.usage_week_pct === null || settings.usage_week_pct === undefined
    ? null
    : toFiniteNumber(settings.usage_week_pct);
  const entered = toTimeMs(settings.usage_entered_at);
  const usageStale = entered === null || now.getTime() - entered > USAGE_STALE_DAYS * 24 * 3600 * 1000;
  const heavyAllowed = pct !== null && pct >= 0 && pct < HEAVY_USAGE_LIMIT_PCT;
  return { heavyAllowed, lightAllowed: true, usageStale, usageWeekPct: pct };
}

// ---------------------------------------------------------------
// Parse settings (fail closed)
// ---------------------------------------------------------------

function unreadable(error: string): GovernorState {
  return {
    settingsReadable: false,
    actsAllowed: false,
    heavyAllowed: false,
    lightAllowed: true,
    usageStale: true,
    usageWeekPct: null,
    settings: null,
    error,
  };
}

/**
 * brain_settings row (+ optional read error) -> governor state. Missing row,
 * DB error, non-object row, or any malformed column -> settingsReadable
 * false, actsAllowed false, heavyAllowed false, lightAllowed true.
 */
export function parseGovernorSettings(row: unknown, readError: unknown = null, now: Date = new Date()): GovernorState {
  if (readError) {
    const msg = isPlainObject(readError) && "message" in readError ? String(readError.message) : String(readError);
    return unreadable("settings_read_error: " + msg);
  }
  if (row === null || row === undefined) return unreadable("settings_missing");
  if (!isPlainObject(row)) return unreadable("settings_not_object");
  const r = row;
  if (r.id !== undefined && r.id !== 1) return unreadable("settings_wrong_id");
  if (typeof r.acts_enabled !== "boolean") return unreadable("acts_enabled_malformed");
  if (!isPlainObject(r.act_type_enabled)) return unreadable("act_type_enabled_malformed");
  if (!isPlainObject(r.daily_caps)) return unreadable("daily_caps_malformed");
  const limit = r.fail_streak_limit;
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < FAIL_STREAK_MIN || limit > FAIL_STREAK_MAX) {
    return unreadable("fail_streak_limit_malformed");
  }
  if (toTimeMs(r.streak_reset_at) === null) return unreadable("streak_reset_at_malformed");
  let pct: number | null = null;
  if (r.usage_week_pct !== null && r.usage_week_pct !== undefined) {
    pct = toFiniteNumber(r.usage_week_pct);
    if (pct === null || pct < 0 || pct > 100) return unreadable("usage_week_pct_malformed");
  }
  let entered: string | null = null;
  if (r.usage_entered_at !== null && r.usage_entered_at !== undefined) {
    if (toTimeMs(r.usage_entered_at) === null) return unreadable("usage_entered_at_malformed");
    entered = String(r.usage_entered_at);
  }
  const settings: GovernorSettings = {
    acts_enabled: r.acts_enabled,
    act_type_enabled: { ...r.act_type_enabled },
    daily_caps: { ...r.daily_caps },
    fail_streak_limit: limit,
    streak_reset_at: String(r.streak_reset_at),
    usage_week_pct: pct,
    usage_entered_at: entered,
    updated_at: typeof r.updated_at === "string" ? r.updated_at : null,
    updated_by: typeof r.updated_by === "string" ? r.updated_by : null,
  };
  // Plan 11: optional column; never makes the row unreadable (older selects omit it).
  if (typeof r.email_fallback === "boolean") settings.email_fallback = r.email_fallback;
  return {
    settingsReadable: true,
    actsAllowed: settings.acts_enabled === true,
    ...isHeavyAllowed(settings, now),
    settings,
    error: null,
  };
}

/** True only when settings are readable and act_type_enabled[key] === true. */
export function isFlagEnabled(state: GovernorState | null | undefined, key: string): boolean {
  if (!state || !state.settingsReadable || !state.settings) return false;
  if (typeof key !== "string" || !key) return false;
  return Object.prototype.hasOwnProperty.call(state.settings.act_type_enabled, key) &&
    state.settings.act_type_enabled[key] === true;
}

/** True when daily_caps has a _global key (callers must then count all acts). */
export function hasGlobalCap(state: GovernorState | null | undefined): boolean {
  return !!state?.settings && Object.prototype.hasOwnProperty.call(state.settings.daily_caps, GLOBAL_CAP_KEY);
}

// ---------------------------------------------------------------
// Act gate
// ---------------------------------------------------------------

/**
 * Gate one preview / confirm / undo. Order: settings_unavailable ->
 * kill_switch_off -> act_type_disabled -> daily_cap_unconfigured ->
 * daily_cap_reached. Undo types gate on their family (ebay_qty_undo ->
 * ebay_qty_lower). counts.used = applied + undone rows today for the family;
 * counts.globalUsed is required when a _global cap is configured. Missing or
 * invalid counts refuse (settings_unavailable). Never assumes a cap.
 */
export function checkActGate(state: GovernorState | null | undefined, actType: string, counts: ActCounts | null | undefined): GateResult {
  const type = typeof actType === "string" ? actType.trim() : "";
  const family = type ? actFamilyOf(type) : "";
  const refuse = (code: GateCode, message: string): GateResult => ({ ok: false, code, message, actType: type, family });
  if (!state || !state.settingsReadable || !state.settings) {
    return refuse("settings_unavailable", "Brain settings are unreadable, so every act is refused" + (state?.error ? " (" + state.error + ")" : "") + ".");
  }
  if (!type) return refuse("act_type_disabled", "No act type given.");
  const s = state.settings;
  if (s.acts_enabled !== true) return refuse("kill_switch_off", "The Brain kill switch is off (acts_enabled = false).");
  if (!isFlagEnabled(state, family)) return refuse("act_type_disabled", "Act type " + family + " is not enabled.");
  const capRaw = Object.prototype.hasOwnProperty.call(s.daily_caps, family) ? s.daily_caps[family] : undefined;
  if (!isValidCap(capRaw)) return refuse("daily_cap_unconfigured", "No valid daily cap is set for " + family + ".");
  const hasGlobal = Object.prototype.hasOwnProperty.call(s.daily_caps, GLOBAL_CAP_KEY);
  const globalRaw = hasGlobal ? s.daily_caps[GLOBAL_CAP_KEY] : undefined;
  if (hasGlobal && !isValidCap(globalRaw)) return refuse("daily_cap_unconfigured", "The _global daily cap is set but invalid.");
  if (!counts || !isCount(counts.used)) return refuse("settings_unavailable", "Could not count today's acts, so the act is refused.");
  const globalCap = hasGlobal ? (globalRaw as number) : null;
  let globalUsed: number | null = null;
  if (globalCap !== null) {
    if (!isCount(counts.globalUsed)) return refuse("settings_unavailable", "Could not count today's acts across all types, so the act is refused.");
    globalUsed = counts.globalUsed;
  }
  const cap = capRaw;
  if (counts.used >= cap) return refuse("daily_cap_reached", "Daily cap reached for " + family + " (" + counts.used + "/" + cap + ").");
  if (globalCap !== null && (globalUsed as number) >= globalCap) {
    return refuse("daily_cap_reached", "Global daily cap reached (" + globalUsed + "/" + globalCap + ").");
  }
  const remaining = Math.min(cap - counts.used, globalCap !== null ? globalCap - (globalUsed as number) : Infinity);
  return { ok: true, actType: type, family, cap, used: counts.used, remaining, globalCap, globalUsed };
}

// ---------------------------------------------------------------
// Anomaly stop
// ---------------------------------------------------------------

/** failed row whose error is not a no_op:/dry_run:/live_patch_disabled: non-write, at/after streak_reset_at. */
export function isRealWriteFailureRow(row: ActLogRowLike | null | undefined, streakResetAt?: string | null): boolean {
  if (!row || row.status !== "failed") return false;
  const reset = toTimeMs(streakResetAt ?? null);
  if (reset !== null) {
    const t = toTimeMs(row.created_at);
    if (t === null || t < reset) return false;
  }
  const err = typeof row.error === "string" ? row.error.trim() : "";
  return !NON_WRITE_FAILURE_PREFIXES.some((p) => err.startsWith(p));
}

/**
 * Consecutive real write failures, newest first, since streak_reset_at.
 * Ignores previewed rows, rows before the reset, and non-write failed rows;
 * stops at the newest applied or undone row. Input order does not matter.
 */
export function countConsecutiveWriteFailures(rows: ActLogRowLike[] | null | undefined, streakResetAt?: string | null): number {
  if (!Array.isArray(rows)) return 0;
  const reset = toTimeMs(streakResetAt ?? null);
  const sorted = rows
    .filter((r) => r && toTimeMs(r.created_at) !== null)
    .slice()
    .sort((a, b) => (toTimeMs(b.created_at) as number) - (toTimeMs(a.created_at) as number));
  let n = 0;
  for (const row of sorted) {
    const t = toTimeMs(row.created_at) as number;
    if (reset !== null && t < reset) break;
    if (row.status === "applied" || row.status === "undone") break;
    if (isRealWriteFailureRow(row, streakResetAt)) n++;
  }
  return n;
}

/** Trip when acts are on and the streak has reached fail_streak_limit. */
export function shouldTripKillSwitch(state: GovernorState | null | undefined, streak: number): boolean {
  if (!state || !state.settingsReadable || !state.settings) return false;
  if (state.settings.acts_enabled !== true) return false;
  return isCount(streak) && streak >= state.settings.fail_streak_limit;
}

/** The one health/action bell row a kill-switch trip raises (decision_id added by the caller). */
export function buildKillSwitchBell(etDate: string, streak: number, limit: number) {
  return {
    dedupe_key: etDate + ":health-kill-switch-tripped",
    theme: "health",
    severity: "action",
    sku: null as string | null,
    title: "Brain kill switch tripped: acts paused",
    detail: streak + " real eBay write failures in a row (limit " + limit + "). acts_enabled is now off; no safe acts will run until you turn it back on.",
    propose: "Check the Recent acts errors, fix the cause, then turn acts back on in Brain settings.",
    payload: { item_id: "health-kill-switch-tripped", streak, fail_streak_limit: limit },
    created_for_date: etDate,
  };
}

// ---------------------------------------------------------------
// settings_update patch
// ---------------------------------------------------------------

export type SettingsUpdate = {
  acts_enabled?: boolean;
  act_type_enabled?: Record<string, boolean>;
  daily_caps?: Record<string, number>;
  fail_streak_limit?: number;
  usage_week_pct?: number | null;
  /** Plan 11: Pulse email fallback switch (brain_settings.email_fallback). */
  email_fallback?: boolean;
};

export type PatchResult =
  | {
    ok: true;
    /** Columns to write (only fields present in the patch, merged where shallow-merge applies). */
    update: SettingsUpdate;
    /** Full settings after the patch. */
    next: GovernorSettings;
    changedKeys: string[];
    bumpStreakReset: boolean;
    bumpUsageEnteredAt: boolean;
    note: string | null;
    isTest: boolean;
  }
  | { ok: false; code: "invalid_settings_payload" | "settings_unavailable"; errors: string[] };

const PATCH_KEYS = ["acts_enabled", "act_type_enabled", "daily_caps", "fail_streak_limit", "usage_week_pct", "email_fallback"];
const PASSTHROUGH_KEYS = ["mode", "note", "is_test"];

/**
 * Validate a settings_update body and shallow-merge it onto the current row.
 * act_type_enabled values must be booleans; daily_caps values integers
 * 0..10000 (null removes the key, which makes that type refuse). Unknown
 * keys are rejected. bumpStreakReset when acts_enabled goes false -> true;
 * bumpUsageEnteredAt when usage_week_pct is in the patch. email_fallback
 * (plan 11) must be a boolean and is a plain set (no merge).
 */
export function validateAndMergeSettingsPatch(current: GovernorSettings | null | undefined, patch: unknown): PatchResult {
  if (!current || typeof current !== "object") {
    return { ok: false, code: "settings_unavailable", errors: ["current settings are unreadable"] };
  }
  if (!isPlainObject(patch)) return { ok: false, code: "invalid_settings_payload", errors: ["patch must be an object"] };
  const errors: string[] = [];
  for (const k of Object.keys(patch)) {
    if (!PATCH_KEYS.includes(k) && !PASSTHROUGH_KEYS.includes(k)) errors.push("unknown key: " + k);
  }
  const update: SettingsUpdate = {};
  const next: GovernorSettings = {
    ...current,
    act_type_enabled: { ...current.act_type_enabled },
    daily_caps: { ...current.daily_caps },
  };

  if ("acts_enabled" in patch) {
    if (typeof patch.acts_enabled !== "boolean") errors.push("acts_enabled must be a boolean");
    else { update.acts_enabled = patch.acts_enabled; next.acts_enabled = patch.acts_enabled; }
  }
  if ("act_type_enabled" in patch) {
    const v = patch.act_type_enabled;
    if (!isPlainObject(v)) errors.push("act_type_enabled must be an object");
    else {
      const merged: Record<string, boolean> = {};
      for (const [k, val] of Object.entries(current.act_type_enabled)) if (typeof val === "boolean") merged[k] = val;
      for (const [k, val] of Object.entries(v)) {
        if (!FLAG_KEY_RE.test(k)) errors.push("act_type_enabled key invalid: " + k);
        else if (typeof val !== "boolean") errors.push("act_type_enabled." + k + " must be a boolean");
        else merged[k] = val;
      }
      update.act_type_enabled = merged;
      next.act_type_enabled = merged;
    }
  }
  if ("daily_caps" in patch) {
    const v = patch.daily_caps;
    if (!isPlainObject(v)) errors.push("daily_caps must be an object");
    else {
      const merged: Record<string, number> = {};
      for (const [k, val] of Object.entries(current.daily_caps)) if (isValidCap(val)) merged[k] = val;
      for (const [k, val] of Object.entries(v)) {
        if (k !== GLOBAL_CAP_KEY && !FLAG_KEY_RE.test(k)) errors.push("daily_caps key invalid: " + k);
        else if (val === null) delete merged[k];
        else if (!isValidCap(val)) errors.push("daily_caps." + k + " must be an integer 0.." + DAILY_CAP_MAX);
        else merged[k] = val;
      }
      update.daily_caps = merged;
      next.daily_caps = merged;
    }
  }
  if ("fail_streak_limit" in patch) {
    const v = patch.fail_streak_limit;
    if (typeof v !== "number" || !Number.isInteger(v) || v < FAIL_STREAK_MIN || v > FAIL_STREAK_MAX) {
      errors.push("fail_streak_limit must be an integer " + FAIL_STREAK_MIN + ".." + FAIL_STREAK_MAX);
    } else { update.fail_streak_limit = v; next.fail_streak_limit = v; }
  }
  if ("usage_week_pct" in patch) {
    const v = patch.usage_week_pct;
    if (v === null) { update.usage_week_pct = null; next.usage_week_pct = null; }
    else if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 100) errors.push("usage_week_pct must be null or a number 0..100");
    else { const r = Math.round(v * 100) / 100; update.usage_week_pct = r; next.usage_week_pct = r; }
  }
  if ("email_fallback" in patch) {
    if (typeof patch.email_fallback !== "boolean") errors.push("email_fallback must be a boolean");
    else { update.email_fallback = patch.email_fallback; next.email_fallback = patch.email_fallback; }
  }
  let note: string | null = null;
  if ("note" in patch && patch.note !== null && patch.note !== undefined) {
    if (typeof patch.note !== "string") errors.push("note must be a string");
    else if (patch.note.length > NOTE_MAX_CHARS) errors.push("note must be at most " + NOTE_MAX_CHARS + " characters");
    else note = patch.note.trim() || null;
  }
  if ("is_test" in patch && patch.is_test !== undefined && typeof patch.is_test !== "boolean") errors.push("is_test must be a boolean");

  const changedKeys = Object.keys(update);
  if (errors.length === 0 && changedKeys.length === 0) errors.push("no settings fields in patch");
  if (errors.length > 0) return { ok: false, code: "invalid_settings_payload", errors };

  return {
    ok: true,
    update,
    next,
    changedKeys,
    bumpStreakReset: current.acts_enabled === false && update.acts_enabled === true,
    bumpUsageEnteredAt: "usage_week_pct" in update,
    note,
    isTest: patch.is_test === true,
  };
}
