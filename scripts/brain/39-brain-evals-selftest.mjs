#!/usr/bin/env node
// KK Brain evals — pure-logic self-test (brain/39-brain-evals phases 3-4).
// Run: node scripts/brain/39-brain-evals-selftest.mjs   (Node 24+ runs the .ts core directly)
// No network, no DB, no secrets. Prints one line per check; exits 1 on any failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import {
  isActionable, replayGolden, decidePreflight, flagOn,
  enablingActTypes, evalFailDedupeKey, buildEvalResult, isValidActType, EVAL_WEEKLY_MODE, EVAL_PREFLIGHT_MODE,
} from "../../supabase/functions/_shared/brainEvalCore.ts";

const here = dirname(fileURLToPath(import.meta.url));
let failed = 0;
let passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

const NOW = new Date("2026-12-14T12:00:00Z");
const daysAgo = (d) => new Date(NOW.getTime() - d * 86400000).toISOString();
const golden = JSON.parse(readFileSync(resolve(here, "../../docs/plans/brain/39-brain-evals/GOLDEN.json"), "utf8"));
const base = { sellable: 0, ebay_qty: 1, listing_active: true, ebay_do_not_list: false };

// Replay rule
check("real lower is actionable", () => assert.equal(isActionable(base), true));
check("equal qty not actionable", () => assert.equal(isActionable({ ...base, sellable: 1 }), false));
check("ended listing not actionable", () => assert.equal(isActionable({ ...base, listing_active: false }), false));
check("do-not-list never actionable", () => assert.equal(isActionable({ ...base, ebay_do_not_list: true }), false));
check("unknown do-not-list fails closed", () => assert.equal(isActionable({ sellable: 0, ebay_qty: 1, listing_active: true }), false));
check("frozen coin never actionable", () => assert.equal(isActionable({ ...base, frozen_coin: true }), false));
check("unknown eBay qty not actionable", () => assert.equal(isActionable({ ...base, ebay_qty: null }), false));
check("null input not actionable", () => assert.equal(isActionable(null), false));

// Golden replay
const res = replayGolden(golden.cases);
check("golden replay passes", () => assert.equal(res.passed, true, JSON.stringify(res.mismatches)));
const bySku = Object.fromEntries(res.rows.map((r) => [r.sku, r]));
check("2026-12-05 false positives not actionable", () => {
  for (const s of ["KK-0012", "KK-0035", "KK-0059B", "KK-0017B", "KK-0016B"]) assert.equal(bySku[s]?.actual, false, s);
});
check("real lowers actionable", () => {
  for (const s of ["KK-0002", "KK-0006", "KK-0010", "KK-0059"]) assert.equal(bySku[s]?.actual, true, s);
});
check("do-not-list SKUs never actionable", () => {
  for (const s of ["KK-0025", "KK-0034", "KK-0034B", "KK-0054", "KK-0033"]) assert.equal(bySku[s]?.actual, false, s);
});
check("sellable coins are not frozen out of qty rules", () => {
  const byGolden = Object.fromEntries(golden.cases.map((c) => [c.sku, c]));
  for (const s of ["KK-0067", "KK-0069"]) assert.equal(byGolden[s]?.frozen_input?.frozen_coin, false, s);
});
check("adult coins never actionable", () => {
  assert.equal(bySku["KK-0025"]?.actual, false);
});
check("flipped expectation is caught", () => {
  const bad = structuredClone(golden.cases);
  bad[0].expected_actionable = !bad[0].expected_actionable;
  const r = replayGolden(bad);
  assert.equal(r.passed, false);
  assert.equal(r.mismatches.length, 1);
});
check("empty golden set does not pass", () => assert.equal(replayGolden([]).passed, false));

// Preflight decision
const A = "ebay_fake_act";
const pf = (passedFlag, age, act = A, kind = "preflight") => ({ kind, act_type: act, passed: passedFlag, created_at: daysAgo(age) });
const dec = (o) => decidePreflight({ actType: A, now: NOW, ...o });
check("off->on with fresh passing preflight allowed", () => {
  const d = dec({ currentEnabled: false, nextEnabled: true, runs: [pf(true, 1)] });
  assert.equal(d.allowed, true); assert.equal(d.reason, "preflight_passed");
});
check("missing->on with fresh passing preflight allowed", () => assert.equal(dec({ currentEnabled: undefined, nextEnabled: true, runs: [pf(true, 6.9)] }).allowed, true));
check("off->on with no runs refused preflight_required", () => {
  const d = dec({ currentEnabled: false, nextEnabled: true, runs: [] });
  assert.equal(d.allowed, false); assert.equal(d.reason, "preflight_required");
});
check("off->on with stale preflight (>7d) refused", () => assert.equal(dec({ currentEnabled: false, nextEnabled: true, runs: [pf(true, 7.5)] }).reason, "preflight_required"));
check("off->on when newest preflight failed refused", () => assert.equal(dec({ currentEnabled: false, nextEnabled: true, runs: [pf(true, 3), pf(false, 1)] }).allowed, false));
check("newest passing wins over older failure", () => assert.equal(dec({ currentEnabled: false, nextEnabled: true, runs: [pf(false, 3), pf(true, 1)] }).allowed, true));
check("other act type preflight does not count", () => assert.equal(dec({ currentEnabled: false, nextEnabled: true, runs: [pf(true, 1, "other_act")] }).allowed, false));
check("golden/quality kinds do not count", () => assert.equal(dec({ currentEnabled: false, nextEnabled: true, runs: [pf(true, 1, A, "golden"), pf(true, 1, A, "quality")] }).allowed, false));
check("future-dated preflight refused", () => assert.equal(dec({ currentEnabled: false, nextEnabled: true, runs: [pf(true, -2)] }).allowed, false));
check("unreadable runs (error) refuse", () => {
  const d = dec({ currentEnabled: false, nextEnabled: true, runs: [pf(true, 1)], runsError: new Error("db down") });
  assert.equal(d.allowed, false); assert.equal(d.reason, "preflight_unreadable");
});
check("unreadable runs (null) refuse", () => assert.equal(dec({ currentEnabled: false, nextEnabled: true, runs: null }).reason, "preflight_unreadable"));
check("disabling never blocked", () => {
  const d = dec({ currentEnabled: true, nextEnabled: false, runs: null, runsError: new Error("x") });
  assert.equal(d.allowed, true); assert.equal(d.reason, "not_enabling");
});
check("already-enabled flag stays on without preflight", () => {
  const d = dec({ currentEnabled: true, nextEnabled: true, runs: null });
  assert.equal(d.allowed, true); assert.equal(d.reason, "already_enabled");
});
check("off->off never blocked", () => assert.equal(dec({ currentEnabled: false, nextEnabled: false, runs: [] }).allowed, true));
check("flagOn parses values", () => {
  assert.equal(flagOn(true), true); assert.equal(flagOn("on"), true); assert.equal(flagOn("true"), true);
  assert.equal(flagOn(false), false); assert.equal(flagOn("off"), false); assert.equal(flagOn(null), false);
});

// Phase 4: settings gate helpers, weekly eval result, wiring in the two Edge functions
check("enablingActTypes lists only off/missing -> on", () => {
  const cur = { ebay_qty_lower: true, a_off: false, b_on: true };
  const next = { ebay_qty_lower: true, a_off: true, b_on: false, c_new: true, d_new_off: false };
  assert.deepEqual(enablingActTypes(cur, next), ["a_off", "c_new"]);
});
check("enablingActTypes: already-on flags never gated", () => assert.deepEqual(enablingActTypes({ x: true }, { x: true }), []));
check("enablingActTypes: disabling never gated", () => assert.deepEqual(enablingActTypes({ x: true }, { x: false }), []));
check("enablingActTypes: missing current treated as off", () => assert.deepEqual(enablingActTypes(null, { x: true }), ["x"]));
check("enablingActTypes: bad next yields none", () => { assert.deepEqual(enablingActTypes({}, null), []); assert.deepEqual(enablingActTypes({}, []), []); });
check("evalFailDedupeKey per Eastern day", () => {
  assert.equal(evalFailDedupeKey("2026-12-14"), "eval-fail:2026-12-14");
  assert.equal(evalFailDedupeKey("2026-12-14", true), "eval-fail:2026-12-14:test");
});
check("isValidActType", () => {
  assert.equal(isValidActType("ebay_qty_lower"), true);
  assert.equal(isValidActType("Bad-Key"), false); assert.equal(isValidActType(""), false); assert.equal(isValidActType(null), false);
});
check("buildEvalResult passing golden: quality 1, no mismatches", () => {
  const r = buildEvalResult(golden.cases, res);
  assert.equal(r.cases_total, golden.cases.length); assert.equal(r.cases_matched, r.cases_total);
  assert.equal(r.quality_score, 1); assert.deepEqual(r.mismatches, []);
  assert.ok(r.cases.every((c) => "expected_actionable" in c && "actual_actionable" in c && c.matched === true));
});
check("buildEvalResult flags mismatch and lowers quality", () => {
  const bad = structuredClone(golden.cases); bad[0].expected_actionable = !bad[0].expected_actionable;
  const r = buildEvalResult(bad, replayGolden(bad));
  assert.deepEqual(r.mismatches, [bad[0].slug]); assert.ok(r.quality_score < 1 && r.quality_score > 0);
});
check("buildEvalResult empty set quality 0", () => assert.equal(buildEvalResult([], replayGolden([])).quality_score, 0));
check("off->on gate end to end (enabling list + decidePreflight)", () => {
  const cur = { ebay_qty_lower: true }; const next = { ebay_qty_lower: true, ebay_fake_act: true };
  const refused = enablingActTypes(cur, next).filter((k) => !decidePreflight({ actType: k, currentEnabled: cur[k] === true, nextEnabled: true, runs: [], now: NOW }).allowed);
  assert.deepEqual(refused, ["ebay_fake_act"]);
});
const safeActSrc = readFileSync(resolve(here, "../../supabase/functions/brain-safe-act/index.ts"), "utf8");
const pulseSrc = readFileSync(resolve(here, "../../supabase/functions/brain-ebay-pulse/index.ts"), "utf8");
check("brain-safe-act wires the preflight gate into settings_update", () => {
  assert.match(safeActSrc, /from "\.\.\/_shared\/brainEvalCore\.ts"/);
  assert.match(safeActSrc, /async function checkPreflightGate\(/);
  assert.match(safeActSrc, /"preflight_required"/);
  const h = safeActSrc.indexOf("async function handleSettingsUpdate(");
  const g = safeActSrc.indexOf("checkPreflightGate(", h);
  const ins = safeActSrc.indexOf("insertDecision(", h);
  assert.ok(h > 0 && g > h && g < ins, "gate must run before the audit decision insert");
});
check("brain-ebay-pulse has eval_weekly and eval_preflight modes", () => {
  assert.equal(EVAL_WEEKLY_MODE, "eval_weekly"); assert.equal(EVAL_PREFLIGHT_MODE, "eval_preflight");
  assert.match(pulseSrc, /body\?\.mode === "eval_weekly"/);
  assert.match(pulseSrc, /body\?\.mode === "eval_preflight"/);
  assert.match(pulseSrc, /async function runEvalMode\(/);
  assert.match(pulseSrc, /theme: "health"/);
  assert.match(pulseSrc, /cron_secret_required/);
});
check("no node:* imports in edited Edge files", () => {
  for (const s of [safeActSrc, pulseSrc, readFileSync(resolve(here, "../../supabase/functions/_shared/brainEvalCore.ts"), "utf8")]) {
    assert.doesNotMatch(s, /from\s+["']node:/);
  }
});

console.log((failed ? "FAIL" : "PASS") + " " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
