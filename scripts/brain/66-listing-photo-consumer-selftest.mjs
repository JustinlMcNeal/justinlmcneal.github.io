#!/usr/bin/env node
// KK Brain plan 66 listing diagnosis -- phase 9 selftest (listing_photo_optimize consumes the reviewed photos lever).
// Modules: supabase/functions/_shared/listingDiagnosisPhotoConsumer.ts (+ phase 8 text consumer rules). Fake rows only.
// No network, eBay, model, or DB. Run: node scripts/brain/66-listing-photo-consumer-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MOD_PATH = join(ROOT, "supabase", "functions", "_shared", "listingDiagnosisPhotoConsumer.ts");
const SRC = readFileSync(MOD_PATH, "utf8");
const PULSE = readFileSync(join(ROOT, "supabase", "functions", "brain-ebay-pulse", "index.ts"), "utf8");
const M = await import(pathToFileURL(MOD_PATH).href);
const C = await import(pathToFileURL(join(ROOT, "supabase", "functions", "_shared", "listingPhotoOptimizeCore.ts")).href);
const CAP = C.MAX_WRITES_PER_NIGHT;

let failed = 0, passed = 0;
function check(name, fn) {
  try { if (fn() === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };

const P = (id, sku, extra = {}) => ({ id, code: sku, ebay_sku: sku, ebay_status: "active", ebay_do_not_list: false, site_only_backorder: false, ebay_item_group_key: null, ...extra });
const PRODUCTS = [P("p1", "KK-1001"), P("p2", "KK-1002"), P("p3", "KK-1003"), P("p4", "KK-1004"), P("p5", "KK-1005"), P("p6", "KK-0025", { ebay_do_not_list: true })];
// image_auto pick rows (plan 51 order), do-not-list never eligible there.
const PICKS = () => [
  { product_id: "p2", sku: "KK-1002" }, { product_id: "p1", sku: "KK-1001" }, { product_id: "p4", sku: "KK-1004" },
  { product_id: "p3", sku: "KK-1003" }, { product_id: "p5", sku: "KK-1005" },
];
const D = (sku, cause, lever, rank, extra = {}) => ({ sku, cause, lever, rank, review_status: "confirmed", reviewed_lever: null, reviewed_rank: null, ebay_item_group_key: null, evidence: {}, ...extra });
// KK-1001 photos (rank 1), KK-1002 title (rank 2), KK-1003 title changed to photos by review (rank 3),
// KK-1004 photos (rank 5), KK-1005 photos (rank 4)
const ROWS = () => [
  D("KK-1001", "low_ctr", "photos", 1),
  D("KK-1002", "low_impressions", "title", 2),
  D("KK-1003", "low_ctr", "title", 3, { review_status: "changed", reviewed_lever: "photos", review_reason: "x" }),
  D("KK-1004", "low_ctr", "photos", 5),
  D("KK-1005", "low_ctr", "photos", 4),
];

function run(rows, cap = CAP) {
  const hold = M.photoDiagnosisHold(rows, PRODUCTS);
  if (hold) return { held: hold, picks: [] };
  const dx = M.applyPhotoDiagnosis(PICKS(), rows, PRODUCTS, cap);
  return { held: null, picks: dx.picks, skipped: dx.skipped };
}

check("consumer module: no Deno, node:, URL imports, fetch", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(/.test(SRC));
check("consumer module: sibling .ts imports only", () => !/from "(?!\.\/)[^"]*"/.test(SRC));

check("named photo lever can be picked", () => {
  const r = run(ROWS());
  eq(r.held, null);
  const a = r.picks.find((p) => p.sku === "KK-1001");
  if (!a) throw new Error("KK-1001 not picked");
  eq(a.reviewed_lever, "photos");
  const c = r.picks.find((p) => p.sku === "KK-1003");
  if (!c) throw new Error("KK-1003 (review changed to photos) not picked");
});

check("title-named listing is skipped", () => {
  const r = run(ROWS());
  if (r.picks.some((p) => p.sku === "KK-1002")) throw new Error("title listing picked");
  eq(r.skipped.lever_title, 1);
});

check("order follows diagnosis rank, inside the existing photo cap", () => {
  eq(CAP, 3);
  const r = run(ROWS());
  eq(r.picks.map((p) => p.sku), ["KK-1001", "KK-1003", "KK-1005"]);
  const rows = ROWS();
  rows[3].review_status = "changed"; rows[3].reviewed_rank = 1; // agent moved KK-1004 up with a reason
  eq(run(rows).picks.map((p) => p.sku), ["KK-1001", "KK-1004", "KK-1003"]);
});

check("skipped review keeps the diagnosis lever", () => {
  const rows = ROWS();
  rows[1].review_status = "skipped"; rows[1].reviewed_lever = "photos"; // ignored: skipped review
  if (run(rows).picks.some((p) => p.sku === "KK-1002")) throw new Error("skipped review changed lever");
});

check("missing diagnosis (no rows today) holds the photo run", () => {
  const r = run([]);
  eq(r.held && r.held.reason, "no_diagnosis_today"); eq(r.picks.length, 0);
});

check("unreadable diagnosis holds the photo run", () => {
  const r = run(null);
  eq(r.held && r.held.reason, "diagnosis_unreadable"); eq(r.picks.length, 0);
});

check("one active listing without today's diagnosis holds the photo run", () => {
  const r = run(ROWS().filter((d) => d.sku !== "KK-1004"));
  eq(r.held && r.held.reason, "missing_diagnosis"); eq(r.held.missing, ["KK-1004"]); eq(r.picks.length, 0);
});

check("protected do-not-list listing without a row is not 'missing'", () => {
  eq(M.photoDiagnosisHold(ROWS(), PRODUCTS), null);
});

check("family freeze on photos still holds", () => {
  const rows = ROWS();
  rows[0].evidence = { family_frozen_levers: ["photos"] };
  const r = run(rows);
  if (r.picks.some((p) => p.sku === "KK-1001")) throw new Error("frozen photos picked");
  eq(r.skipped.family_freeze, 1);
});

check("one open experiment still holds", () => {
  const rows = ROWS(); rows[2].evidence = { open_experiment: { lever: "photos" } };
  if (run(rows).picks.some((p) => p.sku === "KK-1003")) throw new Error("open experiment picked");
});

check("pulse: photo run loads diagnosis, holds before settle, asks full pick list, filters to photos lever", () => {
  const start = PULSE.indexOf("async function runListingPhotoOptimize(");
  const end = PULSE.indexOf("// END brain/51-listing-photo-optimizer phase 4", start);
  const body = PULSE.slice(start, end);
  const iHold = body.indexOf("if (diagHold)");
  const iSettle = body.indexOf('action: "settle"');
  if (!(iHold > 0 && iSettle > iHold)) throw new Error("hold must come before settle");
  if (!/loadTextDiagnoses\(service, diagDate\)/.test(body)) throw new Error("diagnosis not loaded");
  if (!/action: "pick", dry_run: opts.dryRun, limit: 100/.test(body)) throw new Error("pick not asked for full list");
  if (!/applyPhotoDiagnosis\(/.test(body)) throw new Error("picks not filtered");
  if (!/PHOTO_MAX_WRITES_PER_NIGHT,\s*\);/.test(body)) throw new Error("existing photo cap not passed");
  if (!/written: 0, items: \[\], failures,/.test(body)) throw new Error("hold response");
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
