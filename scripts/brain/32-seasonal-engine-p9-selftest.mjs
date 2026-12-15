#!/usr/bin/env node
// KK Brain plan 32 phase 9 -- parcel themed-share hook self-test (no network, no DB, no Deno).
// Imports the pure loader parcelProposal.ts (no Deno) with a fake Supabase client.
// Run: node scripts/brain/32-seasonal-engine-p9-selftest.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const FN = join(ROOT, "supabase/functions/_shared");
const SRC = readFileSync(join(FN, "parcelProposal.ts"), "utf8");
const CORE = readFileSync(join(FN, "parcelProposalCore.ts"), "utf8");
const M = await import(pathToFileURL(join(FN, "parcelProposal.ts")).href);
let pass = 0, fail = 0;
async function check(name, fn) { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { fail++; console.log("FAIL", name, "--", e?.message ?? e); } }

const CANDS = [
  { product_id: "p1", code: "KK-0001", name: "Beanie", sellable: 0, units_30d: 6, units_90d: 15, days_of_cover: 0, suggested_qty: 4, unit_weight_g: 120, last_unit_price_cny: 15, sell_price_usd: 24 },
  { product_id: "p100", code: "KK-0100", name: "Xmas", sellable: 0, units_30d: 6, units_90d: 15, days_of_cover: 0, suggested_qty: 4, unit_weight_g: 120, last_unit_price_cny: 15, sell_price_usd: 24 },
  { product_id: "p200", code: "KK-0200", name: "General", sellable: 0, units_30d: 6, units_90d: 15, days_of_cover: 0, suggested_qty: 4, unit_weight_g: 120, last_unit_price_cny: 15, sell_price_usd: 24 },
];
function fakeSb({ viewErr = false, viewRows = [], tags = [] } = {}) {
  const tables = { parcel_imports: [], brain_sku_scores: [], v_brain_revive_board: [], v_brain_season_open: viewRows, brain_sku_season_tags: tags };
  const writes = [];
  const from = (name) => {
    const res = name === "v_brain_season_open" && viewErr
      ? { data: null, error: { message: 'relation "public.v_brain_season_open" does not exist', code: "42P01" } }
      : { data: tables[name] ?? [], error: null };
    const b = {};
    for (const m of ["select", "is", "order", "limit", "eq", "in"]) b[m] = () => b;
    for (const m of ["insert", "update", "upsert", "delete"]) b[m] = () => { writes.push(name + "." + m); return b; };
    b.then = (ok, bad) => Promise.resolve(res).then(ok, bad);
    return b;
  };
  const rpc = async (fn) => fn === "brain_restock_cover" ? { data: CANDS, error: null } : { data: [{ profit_30d_cents: 200000, soft_cap_usd: null }], error: null };
  return { from, rpc, writes };
}
const NOW = new Date("2026-12-06T17:00:00Z");
const fill = (m) => m.caps.soft_cap_usd - m.caps.trial_reserve_usd;
const themedIds = (r) => (r.item?.payload.lines ?? []).filter((l) => l.themed).map((l) => l.product_id).sort();

await check("source reads v_brain_season_open and brain_sku_season_tags", () => {
  assert.match(SRC, /"v_brain_season_open"/);
  assert.match(SRC, /"brain_sku_season_tags"/);
  assert.match(SRC, /themed_share_pct/);
});
await check("fallback kept: core 25% + beanie list still used on view error", () => {
  assert.match(CORE, /export const THEMED_SHARE = 0\.25;/);
  assert.match(CORE, /BEANIE_THEMED_CODES = \["KK-0001", "KK-0016", "KK-0017", "KK-0022", "KK-0035"\]/);
  assert.match(SRC, /tilt \? buildSeasonalRestockProposal\(buildInput, tilt\) : buildRestockProposal\(buildInput\)/);
});
await check("pure: no Deno, no node:, no runtime URL import, no writes", () => {
  const code = SRC.split(/\r?\n/).filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
  assert.ok(!/\bDeno\./.test(code), "Deno");
  assert.ok(!/from\s+["']node:/.test(code), "node:");
  for (const m of code.matchAll(/^import\s+(type\s+)?[^;]*from\s+["'](https?:[^"']+)["']/gm)) assert.ok(m[1], "runtime URL import " + m[2]);
  assert.ok(!/\.(insert|update|upsert|delete)\(/.test(code), "write call");
});
await check("clampSeasonShare 10->25, 80->50, 40->40", () => {
  assert.equal(M.clampSeasonShare(10), 25); assert.equal(M.clampSeasonShare(80), 50); assert.equal(M.clampSeasonShare(40), 40);
});
await check("pickSeasonTilt: in_window beats in_lead; tags from open slugs only", () => {
  const t = M.pickSeasonTilt(
    [ { slug: "valentines", themed_share_pct: 50, in_window: false, in_lead: true }, { slug: "christmas", themed_share_pct: 30, in_window: true, in_lead: false }, { slug: "halloween", themed_share_pct: 50, in_window: false, in_lead: false, post_season: true } ],
    [ { product_id: "a", season_slug: "christmas" }, { product_id: "b", season_slug: "valentines" }, { product_id: "c", season_slug: "halloween" } ]);
  assert.equal(t.primary, "christmas"); assert.equal(t.themed_share_pct, 30); assert.deepEqual(t.product_ids, ["a", "b"]);
});
await check("view error -> plan 13 fallback (25%, beanie KK-0001 themed)", async () => {
  const sb = fakeSb({ viewErr: true });
  const r = await M.buildRestockParcelProposal(sb, { now: NOW, skipFit: true });
  assert.equal(r.meta.sources.season, "missing");
  assert.equal(r.meta.season.source, "fallback");
  assert.equal(r.meta.caps.themed_budget_usd, Math.round(fill(r.meta) * 0.25 * 100) / 100);
  assert.deepEqual(themedIds(r), ["p1"]);
  assert.equal(sb.writes.length, 0);
});
await check("open christmas row (share 40, tag p100) -> season share + tags", async () => {
  const sb = fakeSb({ viewRows: [{ slug: "christmas", themed_share_pct: 40, in_window: true, in_lead: false }], tags: [{ product_id: "p100", season_slug: "christmas" }] });
  const r = await M.buildRestockParcelProposal(sb, { now: NOW, skipFit: true });
  assert.equal(r.meta.sources.season, "ok");
  assert.equal(r.meta.season.source, "view");
  assert.equal(r.meta.holiday.holiday, "christmas");
  assert.equal(r.meta.caps.themed_budget_usd, Math.round(fill(r.meta) * 0.40 * 100) / 100);
  assert.deepEqual(themedIds(r), ["p100"]);
  assert.equal(sb.writes.length, 0);
});
await check("in_lead row counts as open", async () => {
  const sb = fakeSb({ viewRows: [{ slug: "valentines", themed_share_pct: 25, in_window: false, in_lead: true }], tags: [{ product_id: "p200", season_slug: "valentines" }] });
  const r = await M.buildRestockParcelProposal(sb, { now: NOW, skipFit: true });
  assert.equal(r.meta.season.primary, "valentines");
  assert.deepEqual(themedIds(r), ["p200"]);
});
await check("view ok but nothing open -> no themed share", async () => {
  const r = await M.buildRestockParcelProposal(fakeSb({ viewRows: [] }), { now: NOW, skipFit: true });
  assert.equal(r.meta.sources.season, "empty");
  assert.equal(r.meta.caps.themed_budget_usd, 0);
  assert.equal(r.meta.holiday.open, false);
});
await check("same inputs, share 25 + beanie tags == core fallback lines", async () => {
  const a = await M.buildRestockParcelProposal(fakeSb({ viewErr: true }), { now: NOW, skipFit: true });
  const b = await M.buildRestockParcelProposal(fakeSb({ viewRows: [{ slug: "winter_beanie", themed_share_pct: 25, in_window: true, in_lead: false }], tags: [{ product_id: "p1", season_slug: "winter_beanie" }] }), { now: NOW, skipFit: true });
  assert.deepEqual(b.item.payload.lines, a.item.payload.lines);
  assert.deepEqual(b.meta.totals, a.meta.totals);
});
console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
