#!/usr/bin/env node
// KK Brain plan 32 phase 8 -- season_scan / season_upsert source scan + fake-client run (no network, no DB, no Deno).
// Does NOT import the edge file. Run: node scripts/brain/32-seasonal-engine-p8-selftest.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const FN = join(ROOT, "supabase/functions");
const read = (p) => readFileSync(join(FN, p), "utf8");
const strip = (s) => s.split(/\r?\n/).filter((l) => !/^\s*\/\//.test(l)).join("\n");
const INDEX = read("brain-ebay-pulse/index.ts");
const UTILS = read("_shared/brainPulseUtils.ts");
const CORE = read("_shared/brainLogCore.ts");
const MODSRC = read("_shared/brainSeasonMode.ts");
const M = await import(pathToFileURL(join(FN, "_shared/brainSeasonMode.ts")).href);
let pass = 0, fail = 0;
async function check(name, fn) { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { fail++; console.log("FAIL", name, "--", e?.message ?? e); } }
const THEMES = ["season_parcel", "season_tilt", "season_stop"];

await check("Mode union has season_scan and season_upsert", () => {
  const u = INDEX.match(/type Mode = ([^;]+);/);
  assert.ok(u && u[1].includes('"season_scan"') && u[1].includes('"season_upsert"'));
});
await check("mode parser accepts both", () => {
  assert.match(INDEX, /body\?\.mode === "season_scan"\s*\?\s*"season_scan"/);
  assert.match(INDEX, /body\?\.mode === "season_upsert"\s*\?\s*"season_upsert"/);
});
await check("both branches return before runAllSensors; preview/send/store kept", () => {
  const s = strip(INDEX);
  const sensors = s.indexOf("await runAllSensors(");
  const scan = s.indexOf('if (mode === "season_scan")');
  const up = s.indexOf('if (mode === "season_upsert")');
  assert.ok(scan > 0 && up > 0 && sensors > 0 && scan < sensors && up < sensors);
  assert.match(s.slice(scan, scan + 300), /return json\(/);
  assert.match(s.slice(up, up + 300), /return json\(/);
  for (const m of ['"preview"', '"send"', '"store"']) assert.ok(INDEX.includes(m), m);
});
await check("themes on PulseItem", () => {
  const block = UTILS.slice(UTILS.indexOf("export type PulseItem"), UTILS.indexOf("severity: PulseSeverity"));
  for (const t of THEMES) assert.ok(block.includes('"' + t + '"'), t);
});
await check("themes on THEME_LEVERS -> season", async () => {
  for (const t of THEMES) assert.match(CORE, new RegExp("\\b" + t + ': "season"'));
  const C = await import(pathToFileURL(join(FN, "_shared/brainLogCore.ts")).href);
  for (const t of THEMES) assert.equal(C.leverForTheme(t), "season");
});
await check("module is pure: no Deno, URL, or node: imports", () => {
  assert.ok(!/\bDeno\./.test(MODSRC));
  for (const l of MODSRC.split(/\r?\n/).filter((l) => /^\s*import /.test(l))) {
    assert.ok(!/from\s+["'](https?:|node:|npm:|jsr:)/.test(l), l);
  }
});
await check("no marketplace call, no brain_experiments, no experiment days, no UPDATE grant", () => {
  const s = strip(MODSRC);
  for (const bad of ["fetch(", "ebay-manage", "ebayUtils", "EBAY_API", "brain_experiments", "windowFor", "GRANT", "grant "]) assert.ok(!s.includes(bad), bad);
});

// ---- fake supabase client ----
function fakeSb({ seasons = [], tags = [], failBell = false } = {}) {
  const log = { bells: new Map(), updates: [], decisions: [] };
  const sb = {
    log,
    from(table) {
      const q = { table, op: "select", filters: {}, payload: null };
      const api = {
        select() { return api; },
        eq(k, v) { q.filters[k] = v; return api; },
        in(k, v) { q.filters[k] = v; return api; },
        upsert(row) { q.op = "upsert"; q.payload = row; return api; },
        update(row) { q.op = "update"; q.payload = row; return api; },
        maybeSingle() { q.single = true; return api; },
        then(res, rej) { return Promise.resolve(run(q)).then(res, rej); },
      };
      return api;
    },
  };
  function run(q) {
    if (q.table === "brain_seasons" && q.op === "select") {
      let rows = seasons.filter((r) => (q.filters.active === undefined || r.active === q.filters.active) && (q.filters.slug === undefined || r.slug === q.filters.slug));
      return q.single ? { data: rows[0] ?? null, error: null } : { data: rows, error: null };
    }
    if (q.table === "brain_seasons" && q.op === "update") {
      log.updates.push({ slug: q.filters.slug, patch: q.payload });
      return { data: [{ slug: q.filters.slug, ...q.payload }], error: null };
    }
    if (q.table === "brain_sku_season_tags") return { data: tags, error: null };
    if (q.table === "brain_notifications" && q.op === "upsert") {
      if (failBell) return { data: null, error: { message: "boom" } };
      if (log.bells.has(q.payload.dedupe_key)) return { data: [], error: null };
      log.bells.set(q.payload.dedupe_key, q.payload);
      return { data: [{ dedupe_key: q.payload.dedupe_key }], error: null };
    }
    if (q.table === "brain_experiments") throw new Error("brain_experiments touched");
    return { data: null, error: { message: "unexpected " + q.table + " " + q.op } };
  }
  return sb;
}
function deps(sb, { fail = false } = {}) {
  const byKey = new Map();
  return { insertDecision: async (_s, row) => {
    if (fail) throw new Error("decision down");
    assert.equal(row.lever, "season"); assert.equal(row.status, "proposed");
    if (row.dedupe_key && byKey.has(row.dedupe_key)) return { id: byKey.get(row.dedupe_key), created: false };
    const id = "dec-" + (sb.log.decisions.length + 1);
    sb.log.decisions.push(row); if (row.dedupe_key) byKey.set(row.dedupe_key, id);
    return { id, created: true };
  } };
}
const SEASONS = [
  { slug: "christmas", name: "Christmas", event_on: "2026-12-25", lead_days: 35, post_season_days: 14, window_start: "2026-11-20", window_end: "2026-12-26", themed_share_pct: 25, active: true },
  { slug: "winter_beanie", name: "Winter beanie", event_on: null, lead_days: 35, post_season_days: 14, window_start: "2026-11-01", window_end: "2027-02-28", themed_share_pct: 25, active: true },
  { slug: "july4", name: "July 4th", event_on: "2027-07-04", lead_days: 35, post_season_days: 14, window_start: "2027-06-20", window_end: "2027-07-05", themed_share_pct: 25, active: true },
  { slug: "easter", name: "Easter", event_on: null, lead_days: 35, post_season_days: 14, window_start: null, window_end: null, themed_share_pct: 25, active: false },
];
const TAGS = [
  { season_slug: "winter_beanie", product_id: "p1", products: { code: "KK-0001", ebay_do_not_list: false } },
  { season_slug: "winter_beanie", product_id: "p2", products: { code: "KK-0016", ebay_do_not_list: true } },
];

await check("scan: one bell per open window per day, decision_id + dedupe_key, idempotent", async () => {
  const sb = fakeSb({ seasons: SEASONS, tags: TAGS }); const d = deps(sb);
  const r1 = await M.runSeasonScan(sb, { dryRun: false, today: "2026-12-06" }, d);
  assert.equal(r1.http, 200); assert.deepEqual(r1.body.open.sort(), ["christmas", "winter_beanie"]);
  assert.equal(r1.body.written, 2); assert.equal(sb.log.bells.size, 2);
  for (const b of sb.log.bells.values()) {
    assert.ok(b.decision_id && b.dedupe_key.startsWith("season:") && b.dedupe_key.endsWith(":2026-12-06"));
    assert.equal(b.theme, "season_tilt");
    assert.ok(!JSON.stringify(b.payload).includes("KK-0016"), "do-not-list sku leaked");
  }
  const r2 = await M.runSeasonScan(sb, { dryRun: false, today: "2026-12-06" }, d);
  assert.equal(r2.body.written, 0); assert.equal(sb.log.bells.size, 2); assert.equal(sb.log.decisions.length, 2);
});
await check("scan: dry_run writes nothing; post-season bell is season_stop", async () => {
  const sb = fakeSb({ seasons: SEASONS }); const d = deps(sb);
  const r = await M.runSeasonScan(sb, { dryRun: true, today: "2026-12-06" }, d);
  assert.equal(r.body.written, 0); assert.equal(sb.log.bells.size, 0); assert.equal(sb.log.decisions.length, 0);
  const sb2 = fakeSb({ seasons: [SEASONS[0]] });
  const r2 = await M.runSeasonScan(sb2, { dryRun: false, today: "2027-01-02" }, deps(sb2));
  assert.equal(r2.body.written, 1); assert.equal([...sb2.log.bells.values()][0].theme, "season_stop");
});
await check("upsert: admin only", async () => {
  const sb = fakeSb({ seasons: SEASONS });
  assert.equal((await M.runSeasonUpsert(sb, { isCron: true, adminUserId: null, body: { slug: "christmas", themed_share_pct: 30 }, dryRun: false }, deps(sb))).http, 403);
  assert.equal((await M.runSeasonUpsert(sb, { isCron: false, adminUserId: null, body: { slug: "christmas", themed_share_pct: 30 }, dryRun: false }, deps(sb))).http, 403);
  assert.equal(sb.log.updates.length, 0);
});
await check("upsert: updates one row and writes lever season", async () => {
  const sb = fakeSb({ seasons: SEASONS });
  const r = await M.runSeasonUpsert(sb, { isCron: false, adminUserId: "u1", body: { slug: "christmas", themed_share_pct: 30 }, dryRun: false }, deps(sb));
  assert.equal(r.http, 200); assert.equal(r.body.written, 1); assert.ok(r.body.decision_id);
  assert.equal(sb.log.updates.length, 1); assert.equal(sb.log.updates[0].patch.themed_share_pct, 30);
  assert.equal(sb.log.decisions[0].lever, "season");
});
await check("upsert: decision failure => row not updated", async () => {
  const sb = fakeSb({ seasons: SEASONS });
  const r = await M.runSeasonUpsert(sb, { isCron: false, adminUserId: "u1", body: { slug: "christmas", themed_share_pct: 30 }, dryRun: false }, deps(sb, { fail: true }));
  assert.equal(r.http, 500); assert.equal(r.body.error, "decision_failed"); assert.equal(sb.log.updates.length, 0);
});
await check("upsert: share outside 25-50 and bad dates refused", async () => {
  const sb = fakeSb({ seasons: SEASONS });
  for (const body of [{ slug: "christmas", themed_share_pct: 80 }, { slug: "christmas", themed_share_pct: 10 }, { slug: "christmas", event_on: "12/25" }, { slug: "nope!", active: true }]) {
    const r = await M.runSeasonUpsert(sb, { isCron: false, adminUserId: "u1", body, dryRun: false }, deps(sb));
    assert.equal(r.http, 400, JSON.stringify(body));
  }
  assert.equal(sb.log.updates.length, 0);
});

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
