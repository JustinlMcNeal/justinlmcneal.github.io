/**
 * KK Brain trust and seatbelts — governor Supabase helper (brain/09-trust-and-seatbelts phase 3).
 *
 * Wraps brainGovernorCore.ts (pure rules) with brain_settings / brain_act_log
 * reads and the kill-switch trip write. Callers pass a service-role client.
 * Holds no secrets, reads no env, never calls a marketplace. Fails closed:
 * any read error yields an unreadable state, which refuses every act.
 */

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  actTypesForFamily,
  applyAwayModeRead,
  buildKillSwitchBell,
  countConsecutiveWriteFailures,
  easternDateKey,
  type GovernorState,
  parseGovernorSettings,
} from "./brainGovernorCore.ts";
import { insertDecision, transitionDecision } from "./brainLog.ts";

export {
  applyAwayModeRead,
  AWAY_CODES,
  checkActGate,
  checkAwayGate,
  isAdsAct,
  isAwayMode,
  isMoneyAct,
  isPriceAct,
  countConsecutiveWriteFailures,
  easternDayStartIso,
  hasGlobalCap,
  isFlagEnabled,
  isHeavyAllowed,
  isRealWriteFailureRow,
  parseGovernorSettings,
  validateAndMergeSettingsPatch,
} from "./brainGovernorCore.ts";
export type { AwayCode, AwayGateResult, GateResult, GovernorSettings, GovernorState, PatchResult } from "./brainGovernorCore.ts";

const SETTINGS_COLUMNS =
  "id, acts_enabled, act_type_enabled, daily_caps, fail_streak_limit, streak_reset_at, usage_week_pct, usage_entered_at, updated_at, updated_by";

/** Max act rows scanned for the failure streak (limit is at most 20). */
const STREAK_SCAN_ROWS = 100;

function errText(e: unknown): string {
  if (!e) return "unknown error";
  if (typeof e === "object" && e && "message" in e) return String((e as { message?: unknown }).message);
  return String(e);
}

/** Read brain_settings id = 1. Any error, missing row, or malformed value -> unreadable (fail closed). */
export async function loadGovernorState(sb: SupabaseClient, now: Date = new Date()): Promise<GovernorState> {
  try {
    const { data, error } = await sb.from("brain_settings").select(SETTINGS_COLUMNS).eq("id", 1).maybeSingle();
    const state = parseGovernorSettings(data ?? null, error ?? null, now);
    if (!state.settingsReadable) return state;
    return await withAwayMode(sb, state);
  } catch (e) {
    return parseGovernorSettings(null, e, now);
  }
}

/**
 * Plan 38 phase 11: read brain_settings.away_mode on its own so a missing
 * column (20270225b not applied) never makes the main row unreadable. Any
 * error -> away_mode true, awayModeKnown false (fail closed for money acts).
 */
async function withAwayMode(sb: SupabaseClient, state: GovernorState): Promise<GovernorState> {
  try {
    const { data, error } = await sb.from("brain_settings").select("away_mode").eq("id", 1).maybeSingle();
    return applyAwayModeRead(state, data ?? null, error ?? null);
  } catch (e) {
    return applyAwayModeRead(state, null, e);
  }
}

/** away_mode from brain_settings id = 1 (fail closed: true unless read as false). */
export async function loadAwayMode(sb: SupabaseClient, now: Date = new Date()): Promise<{ away_mode: boolean; known: boolean }> {
  const state = await loadGovernorState(sb, now);
  return { away_mode: state.away_mode, known: state.awayModeKnown };
}

export type ActWriteCounts =
  | { ok: true; used: number; globalUsed: number | null; actTypes: string[] }
  | { ok: false; error: string };

/**
 * applied + undone brain_act_log rows since easternStartIso for the act
 * family (ebay_qty_lower also counts ebay_qty_undo), plus the all-types total
 * when includeGlobal (a _global cap is set). Errors return ok:false so the
 * caller refuses.
 */
export async function countActWritesToday(
  sb: SupabaseClient,
  actType: string,
  easternStartIso: string,
  includeGlobal = false,
): Promise<ActWriteCounts> {
  const actTypes = actTypesForFamily(actType);
  try {
    const fam = await sb
      .from("brain_act_log")
      .select("id", { count: "exact", head: true })
      .in("status", ["applied", "undone"])
      .in("act_type", actTypes)
      .gte("created_at", easternStartIso);
    if (fam.error) return { ok: false, error: "act_count_failed: " + errText(fam.error) };
    let globalUsed: number | null = null;
    if (includeGlobal) {
      const all = await sb
        .from("brain_act_log")
        .select("id", { count: "exact", head: true })
        .in("status", ["applied", "undone"])
        .gte("created_at", easternStartIso);
      if (all.error) return { ok: false, error: "act_count_failed: " + errText(all.error) };
      globalUsed = Number(all.count ?? 0);
    }
    return { ok: true, used: Number(fam.count ?? 0), globalUsed, actTypes };
  } catch (e) {
    return { ok: false, error: "act_count_failed: " + errText(e) };
  }
}

export type TripResult = {
  tripped: boolean;
  streak: number;
  limit: number | null;
  reason: string | null;
  decisionId: string | null;
  notificationId: string | null;
  /** Logging/bell failures after acts_enabled was already flipped off (acts stay off). */
  logErrors: string[];
};

/**
 * If consecutive real write failures since streak_reset_at reach
 * fail_streak_limit while acts_enabled is true: flip acts_enabled = false
 * (conditional on it still being true), log an approved -> acted governor
 * decision (lever kill_switch, light), and upsert one health / action bell
 * row linked by decision_id. The flip happens first so acts stop even if
 * logging fails; such failures come back in logErrors.
 */
export async function tripKillSwitchOnStreak(
  sb: SupabaseClient,
  opts: { now?: Date; trigger?: string } = {},
): Promise<TripResult> {
  const now = opts.now ?? new Date();
  const out: TripResult = { tripped: false, streak: 0, limit: null, reason: null, decisionId: null, notificationId: null, logErrors: [] };

  const state = await loadGovernorState(sb, now);
  if (!state.settingsReadable || !state.settings) { out.reason = "settings_unavailable"; return out; }
  const s = state.settings;
  out.limit = s.fail_streak_limit;
  if (s.acts_enabled !== true) { out.reason = "already_off"; return out; }

  const { data: rows, error: rowsErr } = await sb
    .from("brain_act_log")
    .select("status, error, created_at, act_type")
    .gte("created_at", s.streak_reset_at)
    .order("created_at", { ascending: false })
    .limit(STREAK_SCAN_ROWS);
  if (rowsErr) { out.reason = "act_log_read_failed: " + errText(rowsErr); return out; }

  out.streak = countConsecutiveWriteFailures((rows ?? []) as Record<string, unknown>[], s.streak_reset_at);
  if (out.streak < s.fail_streak_limit) { out.reason = "below_limit"; return out; }

  const nowIso = now.toISOString();
  const { data: flipped, error: flipErr } = await sb
    .from("brain_settings")
    .update({ acts_enabled: false, updated_at: nowIso, updated_by: null })
    .eq("id", 1)
    .eq("acts_enabled", true)
    .select("id");
  if (flipErr) { out.reason = "settings_write_failed: " + errText(flipErr); return out; }
  if (!Array.isArray(flipped) || flipped.length === 0) { out.reason = "already_off"; return out; }
  out.tripped = true;

  const etDate = easternDateKey(now);
  const bell = buildKillSwitchBell(etDate, out.streak, s.fail_streak_limit);
  try {
    const { id } = await insertDecision(sb, {
      actor: "governor",
      lever: "kill_switch",
      usage_class: "light",
      status: "approved",
      platform: "all",
      proposal: "Turn off Brain acts (kill switch)",
      rationale: out.streak + " consecutive real write failures since " + s.streak_reset_at + " (limit " + s.fail_streak_limit + ")" + (opts.trigger ? "; trigger " + opts.trigger : ""),
      metrics_before: { acts_enabled: true, streak: out.streak, fail_streak_limit: s.fail_streak_limit, streak_reset_at: s.streak_reset_at },
      dedupe_key: etDate + ":kill-switch-trip:" + nowIso,
      issue_key: "health-kill-switch-tripped",
    });
    out.decisionId = id;
    await transitionDecision(sb, id, "acted", "governor: acts_enabled set false", { metrics_after: { acts_enabled: false } });
  } catch (e) {
    out.logErrors.push("decision_log_failed: " + errText(e));
  }

  if (!out.decisionId) {
    out.logErrors.push("bell_skipped: no decision_id (a bell without one breaks brain-decisions-check)");
    return out;
  }
  try {
    const { data: bellRows, error: bellErr } = await sb
      .from("brain_notifications")
      .upsert({ ...bell, decision_id: out.decisionId, dismissed_at: null, acted_at: null }, { onConflict: "dedupe_key" })
      .select("id");
    if (bellErr) out.logErrors.push("bell_upsert_failed: " + errText(bellErr));
    else out.notificationId = (bellRows as { id: string }[] | null)?.[0]?.id ?? null;
  } catch (e) {
    out.logErrors.push("bell_upsert_failed: " + errText(e));
  }
  return out;
}
