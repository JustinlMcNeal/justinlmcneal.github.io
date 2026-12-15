#!/usr/bin/env node
// KK Brain plan 32 phase 5 -- season math self-test (no network, no DB).
// Run: node scripts/brain/32-seasonal-engine-p5-selftest.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = join(ROOT, "supabase/functions/_shared/brainSeason.ts");
const SRC = readFileSync(FILE, "utf8");
const M = await import(pathToFileURL(FILE).href);
let pass = 0, fail = 0;
function check(name, fn) { try { fn(); pass++; console.log("ok  ", name); } catch (e) { fail++; console.log("FAIL", name, "--", e?.message ?? e); } }
const row = (slug, ws, we, extra = {}) => ({ slug, window_start: ws, window_end: we, lead_days: 35, themed_share_pct: 25, active: true, ...extra });
const SEED = [
  row("winter_beanie", "2026-11-01", "2027-02-15"),
  row("christmas", "2026-11-15", "2026-12-24", { event_on: "2026-12-25" }),
  row("valentines", "2027-01-10", "2027-02-14", { event_on: "2027-02-14" }),
  row("july4", "2027-06-15", "2027-07-04", { event_on: "2027-07-04" }),
  row("halloween", "2027-10-01", "2027-10-31", { event_on: "2027-10-31" }),
  row("easter", null, null, { active: false }),
];

check("pure: no Deno, no URL import, no node: import, no fetch", () => {
  assert.ok(!/\bDeno\b/.test(SRC), "Deno"); assert.ok(!/from\s+["']https?:/.test(SRC), "url import");
  assert.ok(!/["']node:/.test(SRC), "node: import"); assert.ok(!/\bfetch\s*\(/.test(SRC), "fetch");
  assert.ok(!/ebay-manage|brain-ebay-pulse/.test(SRC), "edge ref");
});
check("constants 25/50/25/35/14", () => {
  assert.equal(M.SHARE_MIN, 25); assert.equal(M.SHARE_MAX, 50); assert.equal(M.DEFAULT_SHARE, 25);
  assert.equal(M.DEFAULT_LEAD_DAYS, 35); assert.equal(M.POST_SEASON_DAYS, 14);
});
check("clampShare: 10->25, 80->50, 30 stays, junk->25", () => {
  assert.equal(M.clampShare(10), 25); assert.equal(M.clampShare(80), 50); assert.equal(M.clampShare(30), 30);
  assert.equal(M.clampShare(null), 25); assert.equal(M.clampShare("abc"), 25); assert.equal(M.clampShare("40"), 40);
});
check("in_window inclusive at both ends", () => {
  const c = SEED[1];
  assert.ok(M.inWindow(c, "2026-11-15")); assert.ok(M.inWindow(c, "2026-12-24"));
  assert.ok(!M.inWindow(c, "2026-12-25")); assert.ok(!M.inWindow(c, "2026-11-14"));
});
check("in_lead = lead_days before window_start, not on start", () => {
  const v = SEED[2]; // window_start 2027-01-10, lead 35 -> 2026-12-06
  assert.ok(M.inLead(v, "2026-12-06")); assert.ok(!M.inLead(v, "2026-12-05")); assert.ok(M.inLead(v, "2027-01-09")); assert.ok(!M.inLead(v, "2027-01-10"));
  assert.ok(M.inLead({ ...v, lead_days: 10 }, "2026-12-31")); assert.ok(!M.inLead({ ...v, lead_days: 10 }, "2026-12-30"));
});
check("post_season = 14 days after window_end", () => {
  const c = SEED[1];
  assert.ok(!M.postSeason(c, "2026-12-24")); assert.ok(M.postSeason(c, "2026-12-25")); assert.ok(M.postSeason(c, "2027-01-07"));
  assert.ok(!M.postSeason(c, "2027-01-08")); assert.equal(M.postSeasonEnd(c), "2027-01-07");
  assert.equal(M.postSeasonEnd({ ...c, post_season_days: 7 }), "2026-12-31");
});
check("inactive or null-window rows never open", () => {
  const s = M.seasonState(SEED[5], "2026-12-06"); assert.ok(!s.in_window && !s.in_lead && !s.post_season);
  const off = M.seasonState({ ...SEED[1], active: false }, "2026-12-06"); assert.ok(!off.in_window);
});
check("2026-12-06: christmas + winter_beanie in_window, valentines in_lead", () => {
  const open = M.openSeasons(SEED, "2026-12-06");
  assert.deepEqual(open.filter((x) => x.in_window).map((x) => x.slug).sort(), ["christmas", "winter_beanie"]);
  assert.deepEqual(open.filter((x) => x.in_lead).map((x) => x.slug), ["valentines"]);
});
check("themedShareFor: max clamped share of window/lead rows, null when none", () => {
  assert.equal(M.themedShareFor(SEED, "2026-12-06"), 25);
  assert.equal(M.themedShareFor([{ ...SEED[1], themed_share_pct: 90 }], "2026-12-06"), 50);
  assert.equal(M.themedShareFor(SEED, "2027-08-20"), null);
});
check("Date input and addDays", () => {
  assert.ok(M.inWindow(SEED[1], new Date("2026-12-06T23:00:00Z"))); assert.equal(M.addDays("2026-12-31", 1), "2027-01-01");
  assert.throws(() => M.addDays("nope", 1));
});
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
