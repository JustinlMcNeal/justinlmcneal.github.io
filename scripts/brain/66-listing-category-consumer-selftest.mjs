#!/usr/bin/env node
// KK Brain plan 66 listing diagnosis -- phase 11 selftest (plan 61 category / specifics writes gated by the reviewed lever).
// Modules: supabase/functions/_shared/listingDiagnosisCategoryConsumer.ts (+ phase 8 text consumer rules, plan 61 triage).
// Fake rows only. No network, eBay, model, or DB. Run: node scripts/brain/66-listing-category-consumer-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MOD_PATH = join(ROOT, "supabase", "functions", "_shared", "listingDiagnosisCategoryConsumer.ts");
const SRC = readFileSync(MOD_PATH, "utf8");
const M = await import(pathToFileURL(MOD_PATH).href);
const VIS = readFileSync(join(ROOT, "supabase", "functions", "_shared", "brainVisibilityMode.ts"), "utf8");

let failed = 0, passed = 0;
function check(name, fn) {
  try { if (fn() === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };

const P = (id, sku, extra = {}) => ({ id, code: sku, ebay_sku: sku, ebay_status: "active", ebay_do_not_list: false, site_only_backorder: false, ebay_item_group_key: null, ...extra });
const PRODUCTS = [P("p1", "KK-1001"), P("p2", "KK-1002"), P("p3", "KK-1003"), P("p4", "KK-1004"), P("p5", "KK-1005"), P("p7", "KK-0025", { ebay_do_not_list: true })];
// Plan 61 write candidates (category / aspects causes), plan 61 queue order.
const CANDS = () => [
  { sku: "KK-1002", kind: "category" }, { sku: "KK-1001", kind: "category" }, { sku: "KK-1004", kind: "aspects" },
  { sku: "KK-1003", kind: "aspects" }, { sku: "KK-1005", kind: "category" },
];
const D = (sku, cause, lever, rank, extra = {}) => ({ sku, cause, lever, rank, review_status: "confirmed", reviewed_lever: null, reviewed_rank: null, ebay_item_group_key: null, evidence: {}, ...extra });
// KK-1001 category (rank 1), KK-1002 title (rank 2), KK-1003 title changed to item_specifics by review (rank 3),
// KK-1004 item_specifics (rank 5), KK-1005 category (rank 4)
const ROWS = () => [
  D("KK-1001", "category_or_specifics", "category", 1),
  D("KK-1002", "low_impressions", "title", 2),
  D("KK-1003", "low_conversion", "title", 3, { review_status: "changed", reviewed_lever: "item_specifics", review_reason: "x" }),
  D("KK-1004", "category_or_specifics", "item_specifics", 5),
  D("KK-1005", "visibility_first", "category", 4),
];
const CAPS = { writtenToday: 0, writtenTotal: 0, changedSkus: [] };
const run = (rows, cands = CANDS(), caps = CAPS, products = PRODUCTS) => M.gateCategorySpecificsWrites(cands, rows, products, caps);
const skus = (r) => r.writes.map((w) => w.sku);

check("consumer module: no Deno, node:, URL imports, fetch", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(/.test(SRC));
check("consumer module: sibling .ts imports only", () => !/from "(?!\.\/)[^"]*"/.test(SRC));

check("named category lever can proceed", () => {
  const r = run(ROWS());
  eq(r.held, null);
  const a = r.writes.find((w) => w.sku === "KK-1001");
  if (!a) throw new Error("KK-1001 not allowed");
  eq([a.reviewed_lever, a.write_kind], ["category", "category"]);
  const one = M.categorySpecificsWriteAllowed({ sku: "KK-1001", kind: "category" }, ROWS(), PRODUCTS, CAPS);
  eq([one.allow, one.reason], [true, null]);
});

check("named item specifics lever can proceed (review changed title to item_specifics)", () => {
  const r = run(ROWS(), CANDS(), { ...CAPS, writtenToday: 0, writtenTotal: 4 });
  const c = r.writes.find((w) => w.sku === "KK-1003");
  if (!c) throw new Error("KK-1003 not allowed");
  eq([c.reviewed_lever, c.write_kind], ["item_specifics", "item_specifics"]);
});

check("other levers skip", () => {
  const r = run(ROWS());
  if (r.writes.some((w) => w.sku === "KK-1002")) throw new Error("title-named listing allowed");
  eq(r.skipped.lever_title, 1);
  const one = M.categorySpecificsWriteAllowed({ sku: "KK-1002", kind: "category" }, ROWS(), PRODUCTS, CAPS);
  eq([one.allow, one.reason], [false, "lever_title"]);
});

check("category write on an item_specifics-named listing (and the reverse) skips", () => {
  const r = run(ROWS(), [{ sku: "KK-1004", kind: "category" }, { sku: "KK-1001", kind: "aspects" }]);
  eq(r.writes.length, 0);
  eq(r.skipped, { lever_item_specifics: 1, lever_category: 1 });
});

check("non category / specifics candidate skips", () => {
  const r = run(ROWS(), [{ sku: "KK-1001", kind: "title" }]);
  eq(r.writes.length, 0); eq(r.skipped.not_category_or_specifics, 1);
});

check("order follows reviewed diagnosis rank, inside the plan 61 daily cap of 2", () => {
  eq([M.PLAN61_CATEGORY_DAILY_CAP, M.PLAN61_CATEGORY_TOTAL_CAP], [2, 6]);
  const r = run(ROWS());
  eq(skus(r), ["KK-1001", "KK-1003"]);
  const rows = ROWS();
  rows[3].review_status = "changed"; rows[3].reviewed_rank = 1; // agent moved KK-1004 up with a reason
  eq(skus(run(rows)), ["KK-1001", "KK-1004"]);
});

check("existing plan 61 caps stay: 1 written today leaves 1; 6 total leaves 0; one change per listing", () => {
  eq(skus(run(ROWS(), CANDS(), { ...CAPS, writtenToday: 1 })), ["KK-1001"]);
  eq(skus(run(ROWS(), CANDS(), { ...CAPS, writtenTotal: 6 })), []);
  eq(skus(run(ROWS(), CANDS(), { ...CAPS, changedSkus: ["KK-1001"] })), ["KK-1003", "KK-1005"]);
  const dup = run(ROWS(), [{ sku: "KK-1001", kind: "category" }, { sku: "KK-1001", kind: "category" }]);
  eq(skus(dup), ["KK-1001"]); eq(dup.skipped.one_change_per_listing, 1);
  eq(M.plan61Remaining(null, 0), 0);
});

check("skipped review keeps the diagnosis lever", () => {
  const rows = ROWS();
  rows[1].review_status = "skipped"; rows[1].reviewed_lever = "category";
  if (run(rows).writes.some((w) => w.sku === "KK-1002")) throw new Error("skipped review changed lever");
});

check("missing diagnosis (no rows today) holds category / specifics writes", () => {
  const r = run([]);
  eq(r.held && r.held.reason, "no_diagnosis_today"); eq(r.writes.length, 0);
  eq(M.categorySpecificsWriteAllowed({ sku: "KK-1001", kind: "category" }, [], PRODUCTS, CAPS).allow, false);
});

check("unreadable diagnosis holds category / specifics writes", () => {
  const r = run(null);
  eq(r.held && r.held.reason, "diagnosis_unreadable"); eq(r.writes.length, 0);
});

check("one active listing without today's diagnosis holds category / specifics writes", () => {
  const r = run(ROWS().filter((d) => d.sku !== "KK-1004"));
  eq(r.held && r.held.reason, "missing_diagnosis"); eq(r.held.missing, ["KK-1004"]); eq(r.writes.length, 0);
});

check("protected do-not-list listing without a row is not 'missing', and is refused as a candidate", () => {
  eq(M.categoryDiagnosisHold(ROWS(), PRODUCTS), null);
  const r = run(ROWS(), [{ sku: "KK-0025", kind: "category" }, { sku: "KK-1001", kind: "category" }], CAPS, PRODUCTS);
  eq(skus(r), ["KK-1001"]); eq(r.skipped.protected, 1);
});

check("family freeze on the lever, teach_only role, and one open experiment still hold", () => {
  const rows = ROWS();
  rows[0].evidence = { family_frozen_levers: ["category"] };
  rows[2].evidence = { open_experiment: { lever: "item_specifics" } };
  rows[4].evidence = { family_role: "teach_only" };
  const r = run(rows);
  eq(skus(r), ["KK-1004"]);
  eq([r.skipped.family_freeze, r.skipped.open_experiment, r.skipped.family_teach_only], [1, 1, 1]);
});

check("plan 61 visibility mode stays propose-only and unchanged by this phase", () => {
  if (!/listing_write: false/.test(VIS)) throw new Error("visibility mode not propose-only");
  if (/listingDiagnosis/.test(VIS)) throw new Error("visibility mode imports diagnosis");
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);

