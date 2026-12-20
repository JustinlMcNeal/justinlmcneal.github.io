#!/usr/bin/env node
// KK Brain plan 66 listing diagnosis -- phase 8 selftest (listing_text_optimize consumes the reviewed lever).
// Modules: supabase/functions/_shared/listingDiagnosisTextConsumer.ts + listingTextOptimizeNightly.ts. Fake rows only.
// No network, eBay, model, or DB. Run: node scripts/brain/66-listing-text-consumer-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MOD_PATH = join(ROOT, "supabase", "functions", "_shared", "listingDiagnosisTextConsumer.ts");
const SRC = readFileSync(MOD_PATH, "utf8");
const PULSE = readFileSync(join(ROOT, "supabase", "functions", "brain-ebay-pulse", "index.ts"), "utf8");
const M = await import(pathToFileURL(MOD_PATH).href);
const N = await import(pathToFileURL(join(ROOT, "supabase", "functions", "_shared", "listingTextOptimizeNightly.ts")).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { if (fn() === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };

const NOW = Date.parse("2026-12-20T09:00:00Z"); // 4:00 AM EST
const P = (id, sku, extra = {}) => ({ id, code: sku, ebay_sku: sku, ebay_status: "active", ebay_do_not_list: false, site_only_backorder: false, ebay_item_group_key: null, ...extra });
const PRODUCTS = [P("p1", "KK-1001"), P("p2", "KK-1002"), P("p3", "KK-1003"), P("p4", "KK-1004"), P("p5", "KK-0025", { ebay_do_not_list: true })];
const input = (over = {}) => ({
  products: PRODUCTS,
  sellable: new Map(PRODUCTS.map((p) => [p.id, 2])),
  openExperimentSkus: over.open ?? new Set(),
  trials: [], champions: [], scores: new Map(), profitPerUnit: new Map(),
});
const D = (sku, cause, lever, rank, extra = {}) => ({ sku, cause, lever, rank, review_status: "confirmed", reviewed_lever: null, reviewed_rank: null, ebay_item_group_key: null, evidence: {}, ...extra });
// KK-1001 photo lever (rank 1), KK-1002 title (rank 3), KK-1003 description by review change (rank 2), KK-1004 title (rank 4)
const ROWS = () => [
  D("KK-1001", "low_ctr", "photos", 1),
  D("KK-1002", "low_impressions", "title", 3),
  D("KK-1003", "low_ctr", "photos", 2, { review_status: "changed", reviewed_lever: "description", review_reason: "x" }),
  D("KK-1004", "low_impressions", "title", 4),
];

function run(rows, over = {}, pool = N.NIGHTLY_CANDIDATE_POOL) {
  const hold = M.textDiagnosisHold(rows, PRODUCTS);
  if (hold) return { held: hold, picks: [] };
  const all = N.buildNightlyCandidates(input(over), NOW, PRODUCTS.length);
  const dx = M.applyTextDiagnosis(all.picks, rows, PRODUCTS, pool);
  return { held: null, picks: dx.picks, skipped: dx.skipped };
}

check("consumer module: no Deno, node:, URL imports, fetch", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(/.test(SRC));
check("consumer module: sibling .ts imports only", () => !/from "(?!\.\/)[^"]*"/.test(SRC));

check("named title lever can be picked", () => {
  const r = run(ROWS());
  eq(r.held, null);
  const t = r.picks.find((p) => p.sku === "KK-1002");
  if (!t) throw new Error("KK-1002 not picked");
  eq(t.lever, "ebay_title"); eq(t.reviewed_lever, "title");
  const d = r.picks.find((p) => p.sku === "KK-1003");
  if (!d) throw new Error("KK-1003 (review changed to description) not picked");
  eq(d.lever, "ebay_description");
});

check("photo-named listing is skipped", () => {
  const r = run(ROWS());
  if (r.picks.some((p) => p.sku === "KK-1001")) throw new Error("photo listing picked");
  eq(r.skipped.lever_photos, 1);
});

check("order follows diagnosis rank (reviewed rank wins when reviewed)", () => {
  const rows = ROWS();
  rows[3].review_status = "changed"; rows[3].reviewed_rank = 1; // agent moved KK-1004 to front with a reason
  const r = run(rows);
  eq(r.picks.map((p) => p.sku), ["KK-1004", "KK-1003", "KK-1002"]);
  const r2 = run(ROWS());
  eq(r2.picks.map((p) => p.sku), ["KK-1003", "KK-1002", "KK-1004"]);
});

check("skipped review keeps the diagnosis lever", () => {
  const rows = ROWS();
  rows[0].review_status = "skipped"; rows[0].reviewed_lever = "title"; // ignored: skipped review
  const r = run(rows);
  if (r.picks.some((p) => p.sku === "KK-1001")) throw new Error("skipped review changed lever");
});

check("existing content cap holds the pool", () => {
  const r = run(ROWS(), {}, 2);
  eq(r.picks.map((p) => p.sku), ["KK-1003", "KK-1002"]);
});

check("missing diagnosis (no rows today) holds the text run", () => {
  const r = run([]);
  eq(r.held && r.held.reason, "no_diagnosis_today"); eq(r.picks.length, 0);
});

check("unreadable diagnosis holds the text run", () => {
  const r = run(null);
  eq(r.held && r.held.reason, "diagnosis_unreadable"); eq(r.picks.length, 0);
});

check("one active listing without today's diagnosis holds the text run", () => {
  const r = run(ROWS().filter((d) => d.sku !== "KK-1004"));
  eq(r.held && r.held.reason, "missing_diagnosis"); eq(r.held.missing, ["KK-1004"]); eq(r.picks.length, 0);
});

check("protected do-not-list listing without a row is not 'missing'", () => {
  eq(M.textDiagnosisHold(ROWS(), PRODUCTS), null);
});

check("family freeze on the reviewed lever still holds", () => {
  const rows = ROWS();
  rows[1].evidence = { family_frozen_levers: ["title"] };
  const r = run(rows);
  if (r.picks.some((p) => p.sku === "KK-1002")) throw new Error("frozen title picked");
  eq(r.skipped.family_freeze, 1);
});

check("one open experiment still holds", () => {
  const r = run(ROWS(), { open: new Set(["KK-1002"]) });
  if (r.picks.some((p) => p.sku === "KK-1002")) throw new Error("open experiment picked");
  const rows = ROWS(); rows[3].evidence = { open_experiment: { lever: "title" } };
  const r2 = run(rows);
  if (r2.picks.some((p) => p.sku === "KK-1004")) throw new Error("diagnosis open experiment picked");
});

check("do-not-list SKU never picked", () => {
  const r = run([...ROWS(), D("KK-0025", "low_impressions", "title", 1)]);
  if (r.picks.some((p) => p.sku === "KK-0025")) throw new Error("do-not-list picked");
});

check("pulse: text run loads diagnosis, holds before settle, filters picks, forces the reviewed lever", () => {
  const start = PULSE.indexOf("async function runListingTextOptimize(");
  const end = PULSE.indexOf("// END brain/49-listing-text-optimizer phase 5", start);
  const body = PULSE.slice(start, end);
  const iHold = body.indexOf("if (diagHold)");
  const iSettle = body.indexOf('action: "settle"');
  if (!(iHold > 0 && iSettle > iHold)) throw new Error("hold must come before settle");
  if (!/applyTextDiagnosis\(all\.picks, diagRows/.test(body)) throw new Error("picks not filtered");
  if (!/lever: p\.lever \}/.test(body)) throw new Error("listing_auto not given the reviewed lever");
  if (!/if \(!p\.reviewed_lever && c\.kind === "draft_failed"/.test(body)) throw new Error("title->description fallback not disabled");
  if (!/written: 0, items: \[\], failures: runFailures/.test(body)) throw new Error("hold response");
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
