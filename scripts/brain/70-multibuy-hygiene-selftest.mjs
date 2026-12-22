#!/usr/bin/env node
// KK Brain plan 70 phase 6 selftest -- non-blocking multi-buy (store hygiene, not an experiment).
// Modules: supabase/functions/_shared/brainQtyMultiBuyCore.ts, listingDiagnosisMultiBuyPackConsumer.ts, listingDiagnosisCore.ts
// (+ source checks on brainQtyMultiBuyAuto.ts, which imports Deno-only modules). Fixture rows and a fake client only.
// No network, eBay, model, or DB. Run: node scripts/brain/70-multibuy-hygiene-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const imp = (f) => import(pathToFileURL(join(SH, f)).href);
const read = (f) => readFileSync(join(SH, f), "utf8");

let fetchCalls = 0;
globalThis.fetch = async () => { fetchCalls++; throw new Error("network blocked in plan 70 selftest"); };

const C = await imp("brainQtyMultiBuyCore.ts");
const G = await imp("listingDiagnosisMultiBuyPackConsumer.ts");
const D = await imp("listingDiagnosisCore.ts");
const AUTO = read("brainQtyMultiBuyAuto.ts");
const MODE = read("listingDiagnosisMode.ts");
const mbSec = AUTO.slice(AUTO.indexOf("// ---------------- multi-buy"));

let failed = 0, passed = 0;
async function check(name, fn) {
  try { if ((await fn()) === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };
const up = (s) => String(s ?? "").trim().toUpperCase();

const mb = (o = {}) => ({ sku: "KK-T1", ebay_do_not_list: false, site_only_backorder: false, is_variation: false, ebay_price_cents: 2000,
  cpi_usd: 5, weight_g: 50, ad_rate_pct: 3, sellable: 4, sold_30d: 0, open_experiment_levers: [], ...o });

// ---- core: open-experiment rule ----
await check("open title experiment does not block", () => eq(C.pickMultiBuy(mb({ open_experiment_levers: ["title"] })).status, "plan"));
await check("open image / description / qty_lower / multi_buy experiment does not block", () => {
  for (const lv of ["image", "description", "item_specifics", "qty_lower", "multi_buy", "bundle"]) eq(C.pickMultiBuy(mb({ open_experiment_levers: [lv] })).status, "plan", lv);
});
await check("open price experiment blocks", () => eq(C.pickMultiBuy(mb({ open_experiment_levers: ["title", "price"] })).reason, "open_price_experiment"));
await check("open best_offer / ads experiment blocks", () => {
  eq(C.pickMultiBuy(mb({ open_experiment_levers: ["best_offer"] })).reason, "open_best_offer_experiment");
  eq(C.pickMultiBuy(mb({ open_experiment_levers: ["ads"] })).reason, "open_ads_experiment");
});
await check("blocking lever set is exactly price / best_offer / ads", () => eq([...C.MULTI_BUY_BLOCKING_LEVERS], ["price", "best_offer", "ads"]));
await check("legacy caller (open_experiment boolean, no levers) still waits (fail closed)", () => eq(C.pickMultiBuy(mb({ open_experiment_levers: undefined, open_experiment: true })).reason, "open_experiment"));
await check("no holdback: every eligible SKU is planned (no control)", () => {
  let control = 0, plan = 0;
  for (let i = 0; i < 200; i++) { const p = C.pickMultiBuy(mb({ sku: "KK-H" + i })); if (p.status === "control") control++; if (p.status === "plan") plan++; }
  eq([control, plan], [0, 200]);
});
await check("floor fail skips (plan 65 hard floor)", () => eq(C.pickMultiBuy(mb({ cpi_usd: 12 })).reason, "floor_no_room_at_5pct"));
await check("planned price clears the hard floor", () => { const p = C.pickMultiBuy(mb()); return p.floor_ok === true && C.unitFloor(mb(), p.pct).ok; });
await check("do-not-list skips", () => eq(C.pickMultiBuy(mb({ ebay_do_not_list: true })).reason, "ebay_do_not_list"));
await check("frozen coins skip", () => { for (const s of ["KK-0025", "KK-0034", "KK-0034B", "KK-0054"]) eq(C.pickMultiBuy(mb({ sku: s })).reason, "frozen_coin", s); });
await check("backorder / multi-variation / stock < 2 skip", () => {
  eq(C.pickMultiBuy(mb({ site_only_backorder: true })).reason, "backorder_site_only");
  eq(C.pickMultiBuy(mb({ is_variation: true })).reason, "multi_variation_skip");
  eq(C.pickMultiBuy(mb({ sellable: 1 })).reason, "stock_below_2");
});
await check("existing promo skips", () => eq(C.pickMultiBuy(mb({ has_volume_promo: true })).reason, "already_has_multi_buy"));
await check("act record: hygiene true, experiment false, source multi_buy_hygiene, undo", () => {
  const r = C.multiBuyActRecord({ sku: "KK-T1", tier: 2, pct: 10 });
  eq([r.act_type, r.lever, r.hygiene, r.experiment, r.source], ["ebay_bundle_discount", "multi_buy", true, false, "multi_buy_hygiene"]);
  return /restores/.test(r.undo);
});

// ---- diagnosis: no lever, not held ----
await check("diagnosis: multi_buy is unheld and never a cause lever", () => {
  eq(D.HELD_WRITE_KINDS.includes("multi_buy"), false); eq(D.UNHELD_WRITE_KINDS.includes("multi_buy"), true);
  for (const [cause, levers] of Object.entries(D.CAUSE_LEVERS)) if (levers.includes("multi_buy")) throw new Error(cause);
  eq(D.HELD_WRITE_KINDS.includes("pack"), true);
});
await check("diagnosis mode: multi_buy not a plan 67 gate candidate", () => {
  const m = MODE.match(/const GATE_CANDIDATES: Lever\[\] = \[([^\]]*)\]/); if (!m) throw new Error("no GATE_CANDIDATES");
  return !/"multi_buy"/.test(m[1]) && /"pack"/.test(m[1]);
});

// ---- fixture dry run (mirrors runQtyMultiBuyAuto planning: open levers -> pickMultiBuy -> diagnosis gate) ----
const PRODUCTS = [
  { id: "p1", code: "KK-7001", ebay_sku: "KK-7001", ebay_listing_id: "111", ebay_status: "active", ebay_do_not_list: false, site_only_backorder: false, ebay_item_group_key: null },
  { id: "p2", code: "KK-7002", ebay_sku: "KK-7002", ebay_listing_id: "222", ebay_status: "active", ebay_do_not_list: false, site_only_backorder: false, ebay_item_group_key: null },
  { id: "p3", code: "KK-7003", ebay_sku: "KK-7003", ebay_listing_id: "333", ebay_status: "active", ebay_do_not_list: false, site_only_backorder: false, ebay_item_group_key: null },
];
const EXPS = [
  { sku: "KK-7001", status: "active", lever: "title", is_test: false },
  { sku: "KK-7002", status: "active", lever: "price", is_test: false },
  { sku: "KK-7003", status: "active", lever: "price", is_test: true },
];
// Diagnosis rows name other levers (or none) -- multi-buy must not need its own lever.
const DIAG = [
  { sku: "KK-7001", cause: "low_ctr", lever: "title", rank: 1, review_status: "confirmed", reviewed_lever: null, reviewed_rank: null, ebay_item_group_key: null, evidence: { open_experiment: true } },
  { sku: "KK-7002", cause: "under_floor", lever: "price", rank: 2, review_status: "confirmed", reviewed_lever: null, reviewed_rank: null, ebay_item_group_key: null, evidence: {} },
];
function fakeSb() {
  const inserts = [];
  return { inserts, from: (t) => ({ insert: (row) => { inserts.push({ t, row }); return { select: () => ({ single: async () => ({ data: { id: "x" } }) }) }; } }) };
}
function dryRun(sb) {
  const openLevers = new Map();
  for (const e of EXPS) { if (e.is_test) continue; const k = up(e.sku); openLevers.set(k, [...(openLevers.get(k) ?? []), String(e.lever ?? "")]); }
  let plans = PRODUCTS.map((p) => ({ p, plan: C.pickMultiBuy(mb({ sku: p.code, open_experiment_levers: openLevers.get(up(p.code)) ?? [] })) }));
  const cands = plans.filter((x) => x.plan.status === "plan").map((x) => ({ sku: x.p.code, product_id: x.p.id, kind: "multi_buy" }));
  const g = G.gateMultiBuyPackWrites(cands, DIAG, PRODUCTS); // KK-7003 has no row -> diagnosis is "missing" (held for pack)
  const allowed = new Set(g.writes.map((w) => String(w.product_id)));
  plans = plans.map((x) => x.plan.status === "plan" && !allowed.has(String(x.p.id)) ? { p: x.p, plan: { ...x.plan, status: "skip", reason: "diagnosis_" + (g.skipBy[up(x.p.code)] ?? "hold") } } : x);
  const dryRunFlag = true;
  if (!dryRunFlag) for (const x of plans) sb.from("brain_act_log").insert(C.multiBuyActRecord(x.plan)); // never reached in dry run
  return { plans: Object.fromEntries(plans.map((x) => [x.p.code, x.plan.status === "plan" ? "plan" : x.plan.reason])), held: g.held };
}
const sb = fakeSb();
const run = dryRun(sb);
console.log("fixture dry run: " + JSON.stringify(run.plans) + " held=" + (run.held ? run.held.reason : "null"));
await check("fixture dry run: plans multi-buy on the listing with an open title experiment", () => eq(run.plans["KK-7001"], "plan"));
await check("fixture dry run: waits on the listing with an open price experiment", () => eq(run.plans["KK-7002"], "open_price_experiment"));
await check("fixture dry run: test experiment ignored, no diagnosis row is not a hold for multi-buy", () => eq([run.plans["KK-7003"], run.held && run.held.reason], ["plan", "missing_diagnosis"]));
await check("fixture dry run: no experiment row, no write, no network", () => eq([sb.inserts.length, fetchCalls], [0, 0]));

// ---- runner source (Deno-only imports): hygiene wiring ----
await check("runner: no brain_experiments insert or logExperiment in the multi-buy section", () => !/logExperiment\(/.test(mbSec) && !/brain_experiments"\)\.insert/.test(mbSec) && !/v2ActivationFields\(/.test(AUTO));
await check("runner: act log carries hygiene true, experiment false, source multi_buy_hygiene", () => /hygiene: true, experiment: false/.test(mbSec) && /source: MULTI_BUY_HYGIENE_SOURCE/.test(mbSec) && C.MULTI_BUY_HYGIENE_SOURCE === "multi_buy_hygiene");
await check("runner: flag + kill switch, floor, start gate, undo, live write only outside dry run", () =>
  /ate\.ebay_bundle_discount === true && ate\[MULTIBUY_AUTO_FLAG\] === true/.test(AUTO) && /s\.acts_enabled === true/.test(AUTO)
  && /plan\.floor_ok !== true/.test(mbSec) && /startGateForWrite\(/.test(mbSec) && /const undo = /.test(mbSec) && /if \(!opts\.dryRun && M\.enabled\)/.test(mbSec));
await check("runner: open levers come from non-test open experiments", () => /\.in\("status", \["proposed", "active"\]\)/.test(mbSec) && /if \(e\.is_test\) continue;/.test(mbSec) && /open_experiment_levers: openLevers\.get\(/.test(mbSec));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
