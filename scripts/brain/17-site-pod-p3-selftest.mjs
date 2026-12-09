#!/usr/bin/env node
// KK Brain site pod -- wire site sensors into Pulse self-test (brain/17-site-pod phase 3).
// Run: node scripts/brain/17-site-pod-p3-selftest.mjs  (Node 24 runs the .ts modules directly)
// Imports pure brainLogCore.ts for THEME_LEVERS; source-scans brainPulseUtils.ts and brainPulseSensors.ts.
// No network, no DB, no secrets. Exits 1 on failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/.*$/gm, "");
const raw = (f) => readFileSync(join(SH, f), "utf8");
const UTILS = strip(raw("brainPulseUtils.ts"));
const SENS = strip(raw("brainPulseSensors.ts"));
const LOG = strip(raw("brainLogCore.ts"));
const SITE = strip(raw("brainSiteSensors.ts"));
const THEMES = ["site_profit", "site_coupon", "site_review", "site_cta"];
const LEVERS = { site_profit: "price", site_coupon: "promo", site_review: "support", site_cta: "promo" };

let failed = 0, passed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

await check("PulseItem theme union includes the four site themes", () => {
  const m = UTILS.match(/export type PulseItem = \{[\s\S]*?theme:([\s\S]*?);/);
  assert.ok(m, "PulseItem theme union not found");
  for (const t of THEMES) assert.ok(m[1].includes('"' + t + '"'), "missing " + t);
  assert.ok(m[1].includes('"other"'), "lost other");
  for (const t of ["stock_sync", "revive", "restock", "price_draft"]) assert.ok(m[1].includes('"' + t + '"'), "lost " + t);
});

await check("THEME_LEVERS source maps the four site themes", () => {
  const m = LOG.match(/export const THEME_LEVERS[\s\S]*?Object\.freeze\(\{([\s\S]*?)\}\)/);
  assert.ok(m, "THEME_LEVERS block not found");
  for (const [t, l] of Object.entries(LEVERS)) assert.match(m[1], new RegExp("\\b" + t + ':\\s*"' + l + '"'), t + " -> " + l);
});

await check("brainLogCore runtime: leverForTheme + THEME_LEVERS (frozen, existing levers kept)", async () => {
  const core = await import("../../supabase/functions/_shared/brainLogCore.ts");
  for (const [t, l] of Object.entries(LEVERS)) {
    assert.equal(core.THEME_LEVERS[t], l);
    assert.equal(core.leverForTheme(t), l);
  }
  assert.ok(Object.isFrozen(core.THEME_LEVERS));
  assert.equal(core.leverForTheme("stock_sync"), "qty");
  assert.equal(core.leverForTheme("revive"), "relist");
  assert.equal(core.leverForTheme("nope"), "other");
});

await check("brainPulseSensors imports runSiteSensors from ./brainSiteSensors.ts", () => {
  assert.match(SENS, /import \{\s*runSiteSensors\s*\} from "\.\/brainSiteSensors\.ts";/);
});

await check("runAllSensors calls runSiteSensors and keeps every eBay sensor", () => {
  const m = SENS.match(/export async function runAllSensors\([\s\S]*?\n\}/);
  assert.ok(m, "runAllSensors not found");
  assert.match(m[0], /runSiteSensors\(client\)/);
  for (const s of ["sensorStockSync", "sensorMultiBuy", "sensorListingHealth", "sensorAds", "sensorSoftProfit", "sensorRevive", "sensorVelocity", "sensorRestockParcel"])
    assert.match(m[0], new RegExp(s + "\\(client\\)"), "lost " + s);
});

await check("no insertDecision from sensors (store owns proposal rows)", () => {
  assert.ok(!/insertDecision/.test(SENS), "brainPulseSensors.ts calls insertDecision");
  assert.ok(!/insertDecision/.test(SITE), "brainSiteSensors.ts calls insertDecision");
});

await check("no node: imports in edited files; site module pure", () => {
  for (const [f, s] of [["brainPulseUtils.ts", UTILS], ["brainPulseSensors.ts", SENS], ["brainLogCore.ts", LOG], ["brainSiteSensors.ts", SITE]]) {
    assert.ok(!/from\s+["']node:/.test(s) && !/import\(\s*["']node:/.test(s), f + " has node: import");
  }
  assert.ok(!/\bDeno\./.test(SITE), "site module uses Deno");
  assert.ok(!/from\s+["']https?:\/\//.test(SITE), "site module has URL import");
  assert.ok(!/from\s+["']https?:\/\//.test(LOG), "brainLogCore has URL import");
});

await check("runSiteSensors items carry only site themes that THEME_LEVERS maps", async () => {
  const site = await import("../../supabase/functions/_shared/brainSiteSensors.ts");
  const core = await import("../../supabase/functions/_shared/brainLogCore.ts");
  for (const t of site.SITE_THEMES) assert.notEqual(core.leverForTheme(t), "other", t + " unmapped");
  const empty = { from() { const b = { select: () => b, eq: () => b, gte: () => b, lte: () => b, in: () => b, order: () => b, limit: () => b, not: () => b, like: () => b, neq: () => b, is: () => b, then: (r, j) => Promise.resolve({ data: [], error: null }).then(r, j) }; return b; } };
  const items = await site.runSiteSensors(empty, new Date("2026-12-09T12:00:00Z"));
  for (const i of items) {
    assert.ok(THEMES.includes(i.theme), "bad theme " + i.theme);
    assert.equal(i.proposeOnly, true);
  }
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
