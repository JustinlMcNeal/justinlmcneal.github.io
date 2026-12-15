#!/usr/bin/env node
// KK Brain plan 32 phase 7 -- season module fixtures (no network, no DB, no Deno).
// Run: node scripts/brain/32-seasonal-engine-p7-selftest.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SHARED = join(ROOT, "supabase/functions/_shared");
const SEASON_FILE = join(SHARED, "brainSeason.ts");
const PROP_FILE = join(SHARED, "brainSeasonProposals.ts");
const EXP_FILE = join(SHARED, "brainExperimentCore.ts");
const SEASONS_MD = join(ROOT, "docs/plans/brain/32-seasonal-engine/SEASONS.md");
const strip = (s) => s.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
const S = await import(pathToFileURL(SEASON_FILE).href);
const P = await import(pathToFileURL(PROP_FILE).href);
let pass = 0, fail = 0;
async function check(name, fn) { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { fail++; console.log("FAIL", name, "--", e?.message ?? e); } }

// Seed rows parsed from SEASONS.md so fixtures follow the locked calendar.
function seedRows() {
  const md = readFileSync(SEASONS_MD, "utf8");
  const rows = [];
  for (const line of md.split("\n")) {
    const m = line.match(/^\|\s*`([a-z0-9_]+)`\s*\|\s*(\w+)\s*\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(true|false)\s*\|/);
    if (!m) continue;
    const v = (x) => (x.trim() === "null" ? null : x.trim());
    rows.push({ slug: m[1], event_on: v(m[3]), window_start: v(m[4]), window_end: v(m[5]), lead_days: Number(m[6]), themed_share_pct: Number(m[7]), active: m[8] === "true" });
  }
  return rows;
}
const SEED = seedRows();
const bySlug = (s) => SEED.find((r) => r.slug === s);

await check("seed parsed from SEASONS.md (8 rows)", () => { assert.equal(SEED.length, 8); assert.ok(bySlug("christmas") && bySlug("winter_beanie")); });
await check("share 10 clamps to 25, 80 clamps to 50", () => {
  assert.equal(S.clampShare(10), 25); assert.equal(S.clampShare(80), 50);
  assert.equal(S.seasonState({ ...bySlug("christmas"), themed_share_pct: 10 }, "2026-12-06").themed_share_pct, 25);
  assert.equal(S.seasonState({ ...bySlug("christmas"), themed_share_pct: 80 }, "2026-12-06").themed_share_pct, 50);
});
await check("2026-12-06 is in the christmas and winter_beanie windows", () => {
  const open = S.openSeasons(SEED, "2026-12-06").filter((x) => x.in_window).map((x) => x.slug).sort();
  assert.deepEqual(open, ["christmas", "winter_beanie"]);
  assert.equal(S.inWindow(bySlug("christmas"), "2026-12-06"), true);
  assert.equal(S.inWindow(bySlug("winter_beanie"), "2026-12-06"), true);
});
await check("inactive moving seasons are never open", () => {
  for (const s of ["easter", "mothers_day", "back_to_school"]) {
    const st = S.seasonState(bySlug(s), "2026-12-06"); assert.ok(!st.in_window && !st.in_lead && !st.post_season, s);
  }
});
await check("a medical phrase is refused", () => {
  const r = P.checkSeasonText("Warm beanie that cures colds"); assert.equal(r.ok, false); assert.match(r.reason, /^medical:/);
  const t = P.buildSeasonTilt(bySlug("christmas"), "2026-12-06", { titleText: "Therapeutic pain relief beanie" });
  assert.equal(t.ok, false); assert.match(t.reason, /^medical:/);
});
await check("post_season lasts 14 calendar days from the row", () => {
  const x = bySlug("christmas"); // window_end 2026-12-24
  assert.equal(S.postSeasonEnd(x), "2027-01-07");
  assert.equal(S.postSeason(x, "2026-12-24"), false);
  assert.equal(S.postSeason(x, "2026-12-25"), true);
  assert.equal(S.postSeason(x, "2027-01-07"), true);
  assert.equal(S.postSeason(x, "2027-01-08"), false);
  let days = 0; for (let i = 1; i <= 30; i++) if (S.postSeason(x, S.addDays("2026-12-24", i))) days++;
  assert.equal(days, 14);
  assert.equal(S.postSeasonEnd({ ...x, post_season_days: 7 }), "2026-12-31");
});
await check('windowFor("season") is null', async () => {
  const src = readFileSync(EXP_FILE, "utf8");
  let val;
  try { const E = await import(pathToFileURL(EXP_FILE).href); val = E.windowFor("season"); }
  catch { // fallback: source scan when the core cannot load under Node
    assert.ok(/export function windowFor/.test(src)); assert.ok(!/["']?season["']?\s*:\s*\{?\s*\d/.test(strip(src)), "season window entry"); val = null;
  }
  assert.equal(val ?? null, null);
});
await check("season modules do not hardcode an experiment length", () => {
  for (const f of [SEASON_FILE, PROP_FILE]) {
    const c = strip(readFileSync(f, "utf8"));
    assert.ok(!/windowFor|brain_experiments|experiment_days/i.test(c), f + " experiment ref");
    assert.ok(!/experiment/i.test(c), f + " experiment mention");
  }
});
await check("pure: no Deno, URL, or node: imports in season modules", () => {
  for (const f of [SEASON_FILE, PROP_FILE]) {
    const raw = readFileSync(f, "utf8"), c = strip(raw);
    assert.ok(!/\bDeno\b/.test(c)); assert.ok(!/from\s+["']https?:/.test(raw)); assert.ok(!/from\s+["']node:/.test(raw)); assert.ok(!/\bfetch\s*\(/.test(c));
  }
});
console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
