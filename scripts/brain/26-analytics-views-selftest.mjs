#!/usr/bin/env node
// KK Brain plan 26 analytics views -- offline self-test (phase 3).
// Run: node scripts/brain/26-analytics-views-selftest.mjs
// Imports the pure compare helper (Node 24 type stripping) and checks sensor / pulse / migration source.
// No network, no Supabase, no eBay.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const CMP_PATH = join(ROOT, "supabase", "functions", "_shared", "brainAnalyticsCompare.ts");
const CMP = read("supabase", "functions", "_shared", "brainAnalyticsCompare.ts");
const SENS = read("supabase", "functions", "_shared", "brainPulseSensors.ts");
const PULSE = read("supabase", "functions", "brain-ebay-pulse", "index.ts");
const MIG = read("supabase", "migrations", "20270241_brain_analytics_views.sql");
const C = await import(pathToFileURL(CMP_PATH).href);

let failed = 0, passed = 0;
async function check(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Fake supabase client for brain_settings reads/writes.
function fakeClient(result, onUpdate) {
  const q = {
    select() { return q; }, eq() { return q; },
    maybeSingle() { if (result instanceof Error) throw result; return Promise.resolve(result); },
    update(v) { onUpdate && onUpdate(v); return { eq: () => Promise.resolve({ error: null }) }; },
  };
  return { from: (t) => { if (t !== "brain_settings") throw new Error("bad table " + t); return q; } };
}

// Purity
await check("compare helper has no imports, env, network or node:", () =>
  !/^\s*import\s/m.test(CMP) && !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(/.test(CMP));
await check("five view names", () => eq([...C.ANALYTICS_VIEWS], ["v_brain_sku_velocity", "v_brain_sku_profit_unit", "v_brain_listing_health", "v_brain_sku_cover", "v_brain_sku_ads"]));
await check("flag key analytics_views", () => C.ANALYTICS_VIEWS_FLAG === "analytics_views");

// Flag exactness
await check("flag on only when exactly true", () =>
  C.isAnalyticsFlagOn({ analytics_views: true }) === true &&
  [{ analytics_views: "true" }, { analytics_views: 1 }, { analytics_views: false }, { analytics_views: null }, {}, null, undefined, [], "x", [true]]
    .every((v) => C.isAnalyticsFlagOn(v) === false));
await check("inherited key does not count", () => C.isAnalyticsFlagOn(Object.create({ analytics_views: true })) === false);
await check("read flag: true row => on", async () => {
  const r = await C.readAnalyticsViewsFlag(fakeClient({ data: { act_type_enabled: { analytics_views: true } }, error: null }));
  return r.on === true && r.readable === true;
});
await check("read flag: error => off, unreadable", async () => {
  const r = await C.readAnalyticsViewsFlag(fakeClient({ data: null, error: { message: "boom" } }));
  return r.on === false && r.readable === false;
});
await check("read flag: throw => off", async () => (await C.readAnalyticsViewsFlag(fakeClient(new Error("net")))).on === false);
await check("read flag: missing row => off", async () => (await C.readAnalyticsViewsFlag(fakeClient({ data: null, error: null }))).on === false);
await check("read flag: malformed => off", async () => (await C.readAnalyticsViewsFlag(fakeClient({ data: { act_type_enabled: "x" }, error: null }))).on === false);
await check("read flag: string true => off", async () => (await C.readAnalyticsViewsFlag(fakeClient({ data: { act_type_enabled: { analytics_views: "true" } }, error: null }))).on === false);
await check("write flag merges, keeps other keys", async () => {
  let got = null;
  await C.writeAnalyticsViewsFlag(fakeClient({ data: { act_type_enabled: { ebay_price: true } }, error: null }, (v) => { got = v; }), true);
  return eq(got, { act_type_enabled: { ebay_price: true, analytics_views: true } });
});
await check("write flag refuses unreadable settings", async () => {
  try { await C.writeAnalyticsViewsFlag(fakeClient({ data: null, error: null }), true); return false; } catch { return true; }
});

// Diff
const A = { id: "vel-A", theme: "velocity", severity: "action", sku: "A", title: "t", detail: "d" };
await check("diff identical => zero", () => C.diffPulseItems([A], [{ ...A, propose: "other" }]).zero === true);
await check("diff order-insensitive", () => C.diffPulseItems([A, { ...A, id: "x" }], [{ ...A, id: "x" }, A]).zero);
await check("diff only_old / only_new / changed", () => {
  const d = C.diffPulseItems([A, { ...A, id: "B" }], [{ ...A, detail: "d2" }, { ...A, id: "C" }]);
  return eq(d.only_old, ["B"]) && eq(d.only_new, ["C"]) && eq(d.changed, ["vel-A"]) && d.diff_count === 3 && !d.zero;
});
await check("compare pairs zero", async () => {
  const r = await C.compareSensorPairs({ v: { old: async () => [A], views: async () => [A] } });
  return r.ok && r.zero && r.total_diff === 0;
});
await check("compare error => not ok, not zero", async () => {
  const r = await C.compareSensorPairs({ v: { old: async () => [A], views: async () => { throw new Error("denied"); } } });
  return !r.ok && !r.zero && r.errors.length === 1;
});
await check("compare with no pairs is not zero", async () => (await C.compareSensorPairs({})).zero === false);
await check("enable needs zero compare; disable always allowed", async () => {
  const z = await C.compareSensorPairs({ v: { old: async () => [A], views: async () => [A] } });
  const nz = await C.compareSensorPairs({ v: { old: async () => [A], views: async () => [] } });
  return C.decideFlagChange(true, z).allowed && !C.decideFlagChange(true, nz).allowed &&
    !C.decideFlagChange(true, null).allowed && C.decideFlagChange(false, null).allowed;
});

// Sensors source
await check("sensors import flag reader", () => /import \{ readAnalyticsViewsFlag, type SensorPair \} from "\.\/brainAnalyticsCompare\.ts"/.test(SENS));
await check("runAllSensors reads flag and passes it only to revive + velocity", () => {
  const run = SENS.slice(SENS.indexOf("export async function runAllSensors"));
  return /readAnalyticsViewsFlag\(client\)\)\.on === true/.test(run) && /sensorRevive\(client, useViews\)/.test(run) && /sensorVelocity\(client, useViews\)/.test(run);
});
await check("sensor defaults are old queries (useViews = false)", () =>
  /sensorRevive\(client: Sb, useViews = false\)/.test(SENS) && /sensorVelocity\(client: Sb, useViews = false\)/.test(SENS) &&
  /reviveCandidates\(client: Sb, useViews = false\)/.test(SENS) && /velocityCandidates\(client: Sb, useViews = false\)/.test(SENS));
await check("old queries kept", () => /\.from\("v_ebay_product_recent_sales"\)/.test(SENS) && /\.eq\("ebay_do_not_list", false\)/.test(SENS));
await check("views path reads v_brain_listing_health + v_brain_sku_velocity", () => /\.from\("v_brain_listing_health"\)/.test(SENS) && /\.from\("v_brain_sku_velocity"\)/.test(SENS));
await check("no node: imports in supabase/functions files", () => !/from "node:/.test(SENS + CMP + PULSE));

// Pulse modes
await check("modes in Mode type and parser", () => /"analytics_compare" \| "analytics_flag"/.test(PULSE) && /body\?\.mode === "analytics_flag"/.test(PULSE));
await check("modes dispatch before runAllSensors and refuse cron", () => {
  const i = PULSE.indexOf('if (mode === "analytics_compare" || mode === "analytics_flag")');
  const j = PULSE.indexOf("await runAllSensors(");
  const blk = PULSE.slice(i, i + 800);
  return i > 0 && j > i && /if \(isCron\) return json\(.*403\)/.test(blk);
});
await check("enable path gated by decideFlagChange + dry_run", () => /decideFlagChange\(enable, compare\)/.test(PULSE) && /if \(dryRun\) return json\(\{ ok: true, mode, dry_run: true/.test(PULSE));

// Migration (phase 2) sanity
await check("migration: five security_invoker views", () => (MIG.match(/WITH \(security_invoker = true\)/g) || []).length === 5);
await check("migration: revoke anon/authenticated, grant select", () => /REVOKE ALL ON[\s\S]*FROM PUBLIC, anon, authenticated;/.test(MIG) && /GRANT SELECT ON[\s\S]*TO authenticated, service_role;/.test(MIG) && !/GRANT (INSERT|UPDATE|DELETE|ALL)/i.test(MIG));
await check("migration: flag seeded false only when missing", () => /'\{"analytics_views": false\}'/.test(MIG) && /\? 'analytics_views'/.test(MIG));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
