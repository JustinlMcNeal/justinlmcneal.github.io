#!/usr/bin/env node
// KK Brain trust and seatbelts — governor pure-logic self-test (brain/09-trust-and-seatbelts phase 3).
// Run: node scripts/brain/brain-governor-selftest.mjs   (Node 24+ runs the .ts core directly)
// No network, no DB, no secrets. Prints one line per check; exits 1 on any failure.

import assert from "node:assert/strict";
import {
  parseGovernorSettings,
  checkActGate,
  isHeavyAllowed,
  isFlagEnabled,
  hasGlobalCap,
  isRealWriteFailureRow,
  countConsecutiveWriteFailures,
  shouldTripKillSwitch,
  buildKillSwitchBell,
  validateAndMergeSettingsPatch,
  actFamilyOf,
  actTypesForFamily,
  easternDayStartIso,
  easternDateKey,
} from "../../supabase/functions/_shared/brainGovernorCore.ts";

let failed = 0;
let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
    console.log("ok   " + name);
  } catch (e) {
    failed++;
    console.log("FAIL " + name + ": " + (e && e.message ? e.message : e));
  }
}

const NOW = new Date("2026-12-07T20:00:00Z");
const seed = () => ({
  id: 1,
  acts_enabled: true,
  act_type_enabled: { ebay_qty_lower: true },
  daily_caps: { ebay_qty_lower: 10 },
  fail_streak_limit: 3,
  streak_reset_at: "2026-12-07T00:00:00Z",
  usage_week_pct: 40,
  usage_entered_at: "2026-12-06T12:00:00Z",
  updated_at: "2026-12-07T00:00:00Z",
  updated_by: null,
});
const st = (patch = {}) => parseGovernorSettings({ ...seed(), ...patch }, null, NOW);

// ---------- parseGovernorSettings (fail closed) ----------
check("parse: seed row is readable and allows acts", () => {
  const s = st();
  assert.equal(s.settingsReadable, true);
  assert.equal(s.actsAllowed, true);
  assert.equal(s.heavyAllowed, true);
  assert.equal(s.lightAllowed, true);
  assert.equal(s.error, null);
});
for (const [label, row, err] of [
  ["null row", null, null],
  ["undefined row", undefined, null],
  ["db error", seed(), { message: "boom" }],
  ["string row", "nope", null],
  ["array row", [seed()], null],
]) {
  check("parse: " + label + " -> unreadable, acts/heavy off, light on", () => {
    const s = parseGovernorSettings(row, err, NOW);
    assert.equal(s.settingsReadable, false);
    assert.equal(s.actsAllowed, false);
    assert.equal(s.heavyAllowed, false);
    assert.equal(s.lightAllowed, true);
    assert.equal(s.settings, null);
    assert.ok(s.error);
  });
}
for (const [label, patch] of [
  ["acts_enabled string", { acts_enabled: "true" }],
  ["act_type_enabled array", { act_type_enabled: ["ebay_qty_lower"] }],
  ["act_type_enabled null", { act_type_enabled: null }],
  ["daily_caps string", { daily_caps: "10" }],
  ["fail_streak_limit 0", { fail_streak_limit: 0 }],
  ["fail_streak_limit 21", { fail_streak_limit: 21 }],
  ["fail_streak_limit 2.5", { fail_streak_limit: 2.5 }],
  ["streak_reset_at bad", { streak_reset_at: "not a date" }],
  ["usage_week_pct 101", { usage_week_pct: 101 }],
  ["usage_week_pct -1", { usage_week_pct: -1 }],
  ["usage_entered_at bad", { usage_entered_at: "x" }],
  ["id 2", { id: 2 }],
]) {
  check("parse: malformed " + label + " -> unreadable", () => {
    const s = st(patch);
    assert.equal(s.settingsReadable, false);
    assert.equal(s.actsAllowed, false);
  });
}
check("parse: numeric string usage_week_pct accepted", () => {
  const s = st({ usage_week_pct: "12.50" });
  assert.equal(s.settingsReadable, true);
  assert.equal(s.usageWeekPct, 12.5);
});
check("parse: acts_enabled false -> readable but actsAllowed false", () => {
  const s = st({ acts_enabled: false });
  assert.equal(s.settingsReadable, true);
  assert.equal(s.actsAllowed, false);
});

// ---------- isHeavyAllowed ----------
check("heavy: null usage -> heavy off, light on", () => {
  const v = isHeavyAllowed(st({ usage_week_pct: null }).settings, NOW);
  assert.equal(v.heavyAllowed, false);
  assert.equal(v.lightAllowed, true);
});
check("heavy: 69.99 -> on", () => assert.equal(isHeavyAllowed(st({ usage_week_pct: 69.99 }).settings, NOW).heavyAllowed, true));
check("heavy: 70 -> off", () => assert.equal(isHeavyAllowed(st({ usage_week_pct: 70 }).settings, NOW).heavyAllowed, false));
check("heavy: 95 -> off", () => assert.equal(isHeavyAllowed(st({ usage_week_pct: 95 }).settings, NOW).heavyAllowed, false));
check("heavy: unreadable settings -> off, light on", () => {
  const v = isHeavyAllowed(null, NOW);
  assert.equal(v.heavyAllowed, false);
  assert.equal(v.lightAllowed, true);
  assert.equal(v.usageStale, true);
});
check("heavy: unreadable state also has heavyAllowed false", () => assert.equal(parseGovernorSettings(null, null, NOW).heavyAllowed, false));
check("usageStale: entered 1 day ago -> fresh", () => assert.equal(isHeavyAllowed(st().settings, NOW).usageStale, false));
check("usageStale: entered null -> stale", () => assert.equal(isHeavyAllowed(st({ usage_entered_at: null }).settings, NOW).usageStale, true));
check("usageStale: entered 8 days ago -> stale (advisory, heavy still on)", () => {
  const v = isHeavyAllowed(st({ usage_entered_at: "2026-11-29T12:00:00Z" }).settings, NOW);
  assert.equal(v.usageStale, true);
  assert.equal(v.heavyAllowed, true);
});

// ---------- isFlagEnabled / families ----------
check("flag: ebay_qty_lower true", () => assert.equal(isFlagEnabled(st(), "ebay_qty_lower"), true));
check("flag: missing key false", () => assert.equal(isFlagEnabled(st(), "analytics_views"), false));
check("flag: truthy non-boolean false", () => assert.equal(isFlagEnabled(st({ act_type_enabled: { x: 1 } }), "x"), false));
check("flag: unreadable false", () => assert.equal(isFlagEnabled(parseGovernorSettings(null), "ebay_qty_lower"), false));
check("flag: inherited key false", () => assert.equal(isFlagEnabled(st(), "toString"), false));
check("family: undo maps to lower", () => {
  assert.equal(actFamilyOf("ebay_qty_undo"), "ebay_qty_lower");
  assert.deepEqual(actTypesForFamily("ebay_qty_lower"), ["ebay_qty_lower", "ebay_qty_undo"]);
  assert.deepEqual(actTypesForFamily("ebay_qty_undo"), ["ebay_qty_lower", "ebay_qty_undo"]);
  assert.deepEqual(actTypesForFamily("price_drop"), ["price_drop"]);
});

// ---------- checkActGate ----------
const code = (r) => (r.ok ? "ok" : r.code);
check("gate: seed, 0 used -> ok, remaining 10", () => {
  const r = checkActGate(st(), "ebay_qty_lower", { used: 0 });
  assert.equal(r.ok, true);
  assert.equal(r.cap, 10);
  assert.equal(r.remaining, 10);
});
check("gate: unreadable -> settings_unavailable", () => assert.equal(code(checkActGate(parseGovernorSettings(null), "ebay_qty_lower", { used: 0 })), "settings_unavailable"));
check("gate: null state -> settings_unavailable", () => assert.equal(code(checkActGate(null, "ebay_qty_lower", { used: 0 })), "settings_unavailable"));
check("gate: kill switch off -> kill_switch_off", () => assert.equal(code(checkActGate(st({ acts_enabled: false }), "ebay_qty_lower", { used: 0 })), "kill_switch_off"));
check("gate: kill switch beats disabled type", () => assert.equal(code(checkActGate(st({ acts_enabled: false }), "price_drop", { used: 0 })), "kill_switch_off"));
check("gate: unknown type -> act_type_disabled", () => assert.equal(code(checkActGate(st(), "price_drop", { used: 0 })), "act_type_disabled"));
check("gate: type flag false -> act_type_disabled", () => assert.equal(code(checkActGate(st({ act_type_enabled: { ebay_qty_lower: false } }), "ebay_qty_lower", { used: 0 })), "act_type_disabled"));
check("gate: empty type -> act_type_disabled", () => assert.equal(code(checkActGate(st(), "", { used: 0 })), "act_type_disabled"));
check("gate: cap missing -> daily_cap_unconfigured (never 10)", () => assert.equal(code(checkActGate(st({ daily_caps: {} }), "ebay_qty_lower", { used: 0 })), "daily_cap_unconfigured"));
for (const bad of ["10", 2.5, -1, null, true, 10001]) {
  check("gate: cap " + JSON.stringify(bad) + " -> daily_cap_unconfigured", () =>
    assert.equal(code(checkActGate(st({ daily_caps: { ebay_qty_lower: bad } }), "ebay_qty_lower", { used: 0 })), "daily_cap_unconfigured"));
}
check("gate: cap 0 -> daily_cap_reached", () => assert.equal(code(checkActGate(st({ daily_caps: { ebay_qty_lower: 0 } }), "ebay_qty_lower", { used: 0 })), "daily_cap_reached"));
check("gate: 9/10 -> ok remaining 1", () => assert.equal(checkActGate(st(), "ebay_qty_lower", { used: 9 }).remaining, 1));
check("gate: 10/10 -> daily_cap_reached", () => assert.equal(code(checkActGate(st(), "ebay_qty_lower", { used: 10 })), "daily_cap_reached"));
check("gate: undo gates on lower family and its cap", () => {
  const r = checkActGate(st(), "ebay_qty_undo", { used: 10 });
  assert.equal(code(r), "daily_cap_reached");
  assert.equal(r.family, "ebay_qty_lower");
  assert.equal(checkActGate(st(), "ebay_qty_undo", { used: 3 }).ok, true);
  assert.equal(code(checkActGate(st({ act_type_enabled: { ebay_qty_lower: false } }), "ebay_qty_undo", { used: 0 })), "act_type_disabled");
});
check("gate: missing counts -> settings_unavailable", () => {
  assert.equal(code(checkActGate(st(), "ebay_qty_lower", null)), "settings_unavailable");
  assert.equal(code(checkActGate(st(), "ebay_qty_lower", { used: -1 })), "settings_unavailable");
  assert.equal(code(checkActGate(st(), "ebay_qty_lower", { used: NaN })), "settings_unavailable");
});
const g = (gl) => st({ daily_caps: { ebay_qty_lower: 10, _global: gl } });
check("gate: _global set -> hasGlobalCap true", () => assert.equal(hasGlobalCap(g(5)), true));
check("gate: no _global -> hasGlobalCap false", () => assert.equal(hasGlobalCap(st()), false));
check("gate: _global 5 with 5 all-acts -> daily_cap_reached", () => assert.equal(code(checkActGate(g(5), "ebay_qty_lower", { used: 2, globalUsed: 5 })), "daily_cap_reached"));
check("gate: _global 5 with 4 all-acts -> ok remaining 1", () => assert.equal(checkActGate(g(5), "ebay_qty_lower", { used: 2, globalUsed: 4 }).remaining, 1));
check("gate: _global set but globalUsed missing -> settings_unavailable", () => assert.equal(code(checkActGate(g(5), "ebay_qty_lower", { used: 0 })), "settings_unavailable"));
check("gate: _global invalid -> daily_cap_unconfigured", () => assert.equal(code(checkActGate(g("5"), "ebay_qty_lower", { used: 0, globalUsed: 0 })), "daily_cap_unconfigured"));

// ---------- failure streak ----------
const RESET = "2026-12-07T00:00:00Z";
const row = (status, error, minute) => ({ status, error, created_at: "2026-12-07T10:" + String(minute).padStart(2, "0") + ":00Z" });
check("streak: real failure counts", () => assert.equal(isRealWriteFailureRow(row("failed", "ebay 500", 1), RESET), true));
check("streak: null error failed counts", () => assert.equal(isRealWriteFailureRow(row("failed", null, 1), RESET), true));
for (const p of ["no_op:", "dry_run:", "live_patch_disabled:"]) {
  check("streak: " + p + " failed row ignored", () => assert.equal(isRealWriteFailureRow(row("failed", p + " x", 1), RESET), false));
}
check("streak: previewed / applied not failures", () => {
  assert.equal(isRealWriteFailureRow(row("previewed", null, 1), RESET), false);
  assert.equal(isRealWriteFailureRow(row("applied", null, 1), RESET), false);
});
check("streak: row before reset ignored", () => assert.equal(isRealWriteFailureRow({ status: "failed", error: "x", created_at: "2026-12-06T23:59:00Z" }, RESET), false));
check("streak: 3 real failures newest-first -> 3", () => {
  assert.equal(countConsecutiveWriteFailures([row("failed", "a", 3), row("failed", "b", 2), row("failed", "c", 1)], RESET), 3);
});
check("streak: order independent", () => {
  assert.equal(countConsecutiveWriteFailures([row("failed", "c", 1), row("failed", "a", 3), row("failed", "b", 2)], RESET), 3);
});
check("streak: applied resets (stops count)", () => {
  assert.equal(countConsecutiveWriteFailures([row("failed", "a", 5), row("failed", "b", 4), row("applied", null, 3), row("failed", "c", 2), row("failed", "d", 1)], RESET), 2);
});
check("streak: undone resets", () => {
  assert.equal(countConsecutiveWriteFailures([row("failed", "a", 5), row("undone", null, 4), row("failed", "c", 2)], RESET), 1);
});
check("streak: previewed and non-write failures skipped, not reset", () => {
  assert.equal(countConsecutiveWriteFailures([
    row("failed", "a", 6), row("previewed", null, 5), row("failed", "dry_run: patch off", 4),
    row("failed", "no_op: same qty", 3), row("failed", "b", 2), row("failed", "live_patch_disabled: off", 1),
  ], RESET), 2);
});
check("streak: rows before reset not counted", () => {
  assert.equal(countConsecutiveWriteFailures([
    row("failed", "a", 1),
    { status: "failed", error: "old", created_at: "2026-12-06T22:00:00Z" },
    { status: "failed", error: "old", created_at: "2026-12-06T21:00:00Z" },
  ], RESET), 1);
});
check("streak: empty / non-array -> 0", () => {
  assert.equal(countConsecutiveWriteFailures([], RESET), 0);
  assert.equal(countConsecutiveWriteFailures(null, RESET), 0);
});
check("trip: streak >= limit while on -> trip", () => assert.equal(shouldTripKillSwitch(st(), 3), true));
check("trip: streak < limit -> no trip", () => assert.equal(shouldTripKillSwitch(st(), 2), false));
check("trip: already off -> no trip", () => assert.equal(shouldTripKillSwitch(st({ acts_enabled: false }), 5), false));
check("trip: unreadable -> no trip", () => assert.equal(shouldTripKillSwitch(parseGovernorSettings(null), 5), false));
check("trip: bell is health/action with dated dedupe key", () => {
  const b = buildKillSwitchBell("2026-12-07", 3, 3);
  assert.equal(b.theme, "health");
  assert.equal(b.severity, "action");
  assert.equal(b.dedupe_key, "2026-12-07:health-kill-switch-tripped");
  assert.equal(b.created_for_date, "2026-12-07");
  assert.equal(b.payload.item_id, "health-kill-switch-tripped");
});

// ---------- validateAndMergeSettingsPatch ----------
const cur = (patch = {}) => st(patch).settings;
check("patch: unreadable current -> settings_unavailable", () => assert.equal(validateAndMergeSettingsPatch(null, { acts_enabled: true }).code, "settings_unavailable"));
check("patch: non-object -> invalid_settings_payload", () => assert.equal(validateAndMergeSettingsPatch(cur(), "x").code, "invalid_settings_payload"));
check("patch: empty (mode/note only) -> invalid", () => assert.equal(validateAndMergeSettingsPatch(cur(), { mode: "settings_update", note: "hi" }).ok, false));
check("patch: unknown key -> invalid", () => {
  const r = validateAndMergeSettingsPatch(cur(), { acts_enabled: false, updated_by: "x" });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes("updated_by")));
});
check("patch: kill switch off", () => {
  const r = validateAndMergeSettingsPatch(cur(), { mode: "settings_update", acts_enabled: false, note: "pause" });
  assert.equal(r.ok, true);
  assert.deepEqual(r.update, { acts_enabled: false });
  assert.equal(r.bumpStreakReset, false);
  assert.equal(r.note, "pause");
  assert.equal(r.isTest, false);
});
check("patch: false -> true bumps streak reset", () => {
  const r = validateAndMergeSettingsPatch(cur({ acts_enabled: false }), { acts_enabled: true });
  assert.equal(r.ok, true);
  assert.equal(r.bumpStreakReset, true);
});
check("patch: true -> true does not bump streak reset", () => assert.equal(validateAndMergeSettingsPatch(cur(), { acts_enabled: true }).bumpStreakReset, false));
check("patch: act_type_enabled shallow-merges (keeps other flags)", () => {
  const r = validateAndMergeSettingsPatch(cur(), { act_type_enabled: { analytics_views: true } });
  assert.equal(r.ok, true);
  assert.deepEqual(r.update.act_type_enabled, { ebay_qty_lower: true, analytics_views: true });
  assert.deepEqual(r.next.act_type_enabled, { ebay_qty_lower: true, analytics_views: true });
});
check("patch: daily_caps shallow-merges, null removes key", () => {
  const r = validateAndMergeSettingsPatch(cur({ daily_caps: { ebay_qty_lower: 10, _global: 20 } }), { daily_caps: { ebay_qty_lower: 5, _global: null } });
  assert.equal(r.ok, true);
  assert.deepEqual(r.update.daily_caps, { ebay_qty_lower: 5 });
});
check("patch: bad flag/cap values -> invalid", () => {
  assert.equal(validateAndMergeSettingsPatch(cur(), { act_type_enabled: { ebay_qty_lower: "yes" } }).ok, false);
  assert.equal(validateAndMergeSettingsPatch(cur(), { act_type_enabled: { "Bad Key": true } }).ok, false);
  assert.equal(validateAndMergeSettingsPatch(cur(), { daily_caps: { ebay_qty_lower: -1 } }).ok, false);
  assert.equal(validateAndMergeSettingsPatch(cur(), { daily_caps: { ebay_qty_lower: 1.5 } }).ok, false);
  assert.equal(validateAndMergeSettingsPatch(cur(), { daily_caps: [] }).ok, false);
  assert.equal(validateAndMergeSettingsPatch(cur(), { acts_enabled: "false" }).ok, false);
});
check("patch: fail_streak_limit bounds 1..20", () => {
  assert.equal(validateAndMergeSettingsPatch(cur(), { fail_streak_limit: 0 }).ok, false);
  assert.equal(validateAndMergeSettingsPatch(cur(), { fail_streak_limit: 21 }).ok, false);
  assert.equal(validateAndMergeSettingsPatch(cur(), { fail_streak_limit: 20 }).ok, true);
});
check("patch: usage_week_pct sets bumpUsageEnteredAt and rounds", () => {
  const r = validateAndMergeSettingsPatch(cur(), { usage_week_pct: 42.456 });
  assert.equal(r.ok, true);
  assert.equal(r.update.usage_week_pct, 42.46);
  assert.equal(r.bumpUsageEnteredAt, true);
  const n = validateAndMergeSettingsPatch(cur(), { usage_week_pct: null });
  assert.equal(n.ok, true);
  assert.equal(n.bumpUsageEnteredAt, true);
  assert.equal(validateAndMergeSettingsPatch(cur(), { usage_week_pct: 101 }).ok, false);
  assert.equal(validateAndMergeSettingsPatch(cur(), { acts_enabled: true }).bumpUsageEnteredAt, false);
});
check("patch: is_test passthrough", () => {
  assert.equal(validateAndMergeSettingsPatch(cur(), { acts_enabled: true, is_test: true }).isTest, true);
  assert.equal(validateAndMergeSettingsPatch(cur(), { acts_enabled: true, is_test: "yes" }).ok, false);
});
check("patch: does not mutate current", () => {
  const c = cur();
  validateAndMergeSettingsPatch(c, { act_type_enabled: { x: true }, daily_caps: { x: 1 } });
  assert.deepEqual(c.act_type_enabled, { ebay_qty_lower: true });
  assert.deepEqual(c.daily_caps, { ebay_qty_lower: 10 });
});

// ---------- email_fallback (plan 11 phase 5) ----------
check("patch: email_fallback false sets only that key", () => {
  const r = validateAndMergeSettingsPatch(cur(), { mode: "settings_update", email_fallback: false });
  assert.equal(r.ok, true);
  assert.deepEqual(r.update, { email_fallback: false });
  assert.deepEqual(r.changedKeys, ["email_fallback"]);
  assert.equal(r.next.email_fallback, false);
  assert.equal(r.bumpStreakReset, false);
  assert.equal(r.bumpUsageEnteredAt, false);
});
check("patch: email_fallback true + other keys keeps shallow merges", () => {
  const r = validateAndMergeSettingsPatch(cur(), { email_fallback: true, act_type_enabled: { analytics_views: true } });
  assert.equal(r.ok, true);
  assert.equal(r.update.email_fallback, true);
  assert.deepEqual(r.update.act_type_enabled, { ebay_qty_lower: true, analytics_views: true });
});
check("patch: email_fallback non-boolean -> invalid", () => {
  assert.equal(validateAndMergeSettingsPatch(cur(), { email_fallback: "false" }).ok, false);
  assert.equal(validateAndMergeSettingsPatch(cur(), { email_fallback: null }).ok, false);
  assert.equal(validateAndMergeSettingsPatch(cur(), { email_fallback: 0 }).ok, false);
});
check("patch: email_fallback is_test passthrough", () => assert.equal(validateAndMergeSettingsPatch(cur(), { email_fallback: false, is_test: true }).isTest, true));
check("parse: email_fallback optional (absent stays readable, boolean kept, junk ignored)", () => {
  assert.equal(st().settingsReadable, true);
  assert.equal(st().settings.email_fallback, undefined);
  assert.equal(st({ email_fallback: false }).settings.email_fallback, false);
  assert.equal(st({ email_fallback: true }).settings.email_fallback, true);
  const junk = st({ email_fallback: "no" });
  assert.equal(junk.settingsReadable, true);
  assert.equal(junk.settings.email_fallback, undefined);
});

// ---------- ET day window ----------
check("et: start of day in EST (UTC-5)", () => assert.equal(easternDayStartIso(new Date("2026-12-07T20:00:00Z")), "2026-12-07T05:00:00.000Z"));
check("et: start of day in EDT (UTC-4)", () => assert.equal(easternDayStartIso(new Date("2026-07-04T12:00:00Z")), "2026-07-04T04:00:00.000Z"));
check("et: 03:00Z is still the previous ET day", () => assert.equal(easternDateKey(new Date("2026-12-08T03:00:00Z")), "2026-12-07"));

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed > 0) process.exit(1);
