#!/usr/bin/env node
// KK Brain plan 66 listing diagnosis -- phase 12 selftest (plan 58 multi-buy + plan 53 pack gated by the reviewed lever).
// Module: supabase/functions/_shared/listingDiagnosisMultiBuyPackConsumer.ts (+ phase 8 text consumer rules).
// Fake rows only. No network, eBay, model, or DB. Run: node scripts/brain/66-listing-multibuy-pack-consumer-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const MOD_PATH = join(SH, "listingDiagnosisMultiBuyPackConsumer.ts");
const SRC = readFileSync(MOD_PATH, "utf8");
const M = await import(pathToFileURL(MOD_PATH).href);
const read = (f) => readFileSync(join(SH, f), "utf8");
const MB = read("brainQtyMultiBuyAuto.ts");
const BL = read("bundleListingCreate.ts");

let failed = 0, passed = 0;
async function check(name, fn) {
  try { if ((await fn()) === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };

const P = (id, sku, extra = {}) => ({ id, code: sku, ebay_sku: sku, ebay_status: "active", ebay_do_not_list: false, site_only_backorder: false, ebay_item_group_key: null, ...extra });
const PRODUCTS = [P("p1", "KK-1001"), P("p2", "KK-1002"), P("p3", "KK-1003"), P("p4", "KK-1004"), P("p5", "KK-1005"), P("p6", "KK-1006"), P("p7", "KK-0025", { ebay_do_not_list: true })];
const D = (sku, cause, lever, rank, extra = {}) => ({ sku, cause, lever, rank, review_status: "confirmed", reviewed_lever: null, reviewed_rank: null, ebay_item_group_key: null, evidence: {}, ...extra });
// KK-1001 multi_buy (rank 2), KK-1002 pack (rank 1), KK-1003 title, KK-1004 ads changed to pack by review (rank 3),
// KK-1005 multi_buy but family freeze on multi_buy, KK-1006 multi_buy with an open experiment.
const ROWS = () => [
  D("KK-1001", "thin_profit_hold", "multi_buy", 2),
  D("KK-1002", "label_cost", "pack", 1),
  D("KK-1003", "low_ctr", "title", 4),
  D("KK-1004", "thin_profit_hold", "ads", 6, { review_status: "changed", reviewed_lever: "pack", reviewed_rank: 3, review_reason: "x" }),
  D("KK-1005", "thin_profit_hold", "multi_buy", 5, { evidence: { family_frozen_levers: ["multi_buy"] } }),
  D("KK-1006", "thin_profit_hold", "multi_buy", 7, { evidence: { open_experiment: true } }),
];
const MBC = (skus) => skus.map((s) => ({ sku: s, kind: "multi_buy" }));
const PKC = (ids) => ids.map((id) => ({ product_id: id, kind: "pack" }));
const gate = (c, rows = ROWS(), products = PRODUCTS) => M.gateMultiBuyPackWrites(c, rows, products);

await check("consumer module: no Deno, node:, URL imports, fetch", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(/.test(SRC));
await check("consumer module: sibling .ts imports only", () => !/from "(?!\.\/)[^"]*"/.test(SRC));

await check("named multi-buy lever can proceed", () => {
  const r = gate(MBC(["KK-1001"]));
  eq(r.held, null);
  eq(r.writes.map((w) => [w.sku, w.write_kind, w.diagnosis_rank]), [["KK-1001", "multi_buy", 2]]);
  eq(M.multiBuyPackWriteAllowed({ sku: "KK-1001", kind: "multi_buy" }, ROWS(), PRODUCTS).allow, true);
});

await check("named pack lever can proceed (by single product id), reviewed change to pack honored, rank order", () => {
  const r = gate(PKC(["p4", "p2"]));
  eq(r.held, null);
  eq(r.writes.map((w) => [w.product_id, w.reviewed_lever, w.diagnosis_rank]), [["p2", "pack", 1], ["p4", "pack", 3]]);
});

await check("other levers skip (title, pack-vs-multi_buy mismatch)", () => {
  const r = gate([...MBC(["KK-1003", "KK-1002"]), ...PKC(["p1"])]);
  eq(r.writes.length, 0);
  eq(r.skipped, { lever_title: 1, lever_pack: 1, lever_multi_buy: 1 });
  eq(M.multiBuyPackWriteAllowed({ sku: "KK-1003", kind: "multi_buy" }, ROWS(), PRODUCTS).reason, "lever_title");
});

await check("missing diagnosis holds every multi-buy and pack write", () => {
  const all = [...MBC(["KK-1001"]), ...PKC(["p2"])];
  eq(gate(all, null).held.reason, "diagnosis_unreadable");
  eq(gate(all, []).held.reason, "no_diagnosis_today");
  const r = gate(all, ROWS().filter((x) => x.sku !== "KK-1003"));
  eq([r.held.reason, r.held.missing, r.writes.length], ["missing_diagnosis", ["KK-1003"], 0]);
  eq(M.multiBuyPackWriteAllowed({ sku: "KK-1001", kind: "multi_buy" }, null, PRODUCTS).reason, "held:diagnosis_unreadable");
});

await check("protected listing is not 'missing' and is refused", () => {
  const r = gate(MBC(["KK-0025"]));
  eq([r.held, r.writes.length, r.skipped.protected], [null, 0, 1]);
});

await check("family freeze and open experiment still hold", () => {
  const r = gate(MBC(["KK-1005", "KK-1006"]));
  eq(r.skipped, { family_freeze: 1, open_experiment: 1 });
});

await check("kind mapping", () => {
  eq([M.multiBuyPackKind("multi-buy"), M.multiBuyPackKind("volume_discount"), M.multiBuyPackKind("pack"), M.multiBuyPackKind("price")], ["multi_buy", "multi_buy", "pack", null]);
});

await check("diag date is Eastern", () => eq(M.diagnosisEasternDate(Date.UTC(2026, 11, 20, 4, 0)), "2026-12-19"));

await check("fake client loader: error -> null (fail closed), rows -> rows", async () => {
  const mk = (res) => ({ from: () => ({ select: () => ({ eq: () => ({ limit: async () => res }) }) }) });
  eq(await M.loadMultiBuyPackDiagnoses(mk({ error: { message: "x" } }), "2026-12-20"), null);
  eq((await M.loadMultiBuyPackDiagnoses(mk({ data: ROWS() }), "2026-12-20")).length, 6);
});

// ---- wiring (source checks) ----
const qtySection = MB.slice(MB.indexOf("// ---------------- qty lower"), MB.indexOf("// ---------------- multi-buy"));
const mbSection = MB.slice(MB.indexOf("// ---------------- multi-buy"));
await check("multi-buy: gate runs before the live write loop and narrows plan list", () => {
  const g = mbSection.indexOf("gateMultiBuyPackWrites("), w = mbSection.indexOf("if (!opts.dryRun && M.enabled)");
  return g > 0 && w > g && /status: "skip" as const, reason: why/.test(mbSection) && /create_volume_discount/.test(mbSection.slice(w));
});
await check("multi-buy: floor check and plan 67 start gate still present", () => /plan\.floor_ok !== true/.test(mbSection) && /startGateForWrite\(/.test(mbSection));
await check("qty sync unchanged: qty lower section has no diagnosis gate", () => qtySection.length > 200 && !/diagnos/i.test(qtySection));
await check("qty sync unchanged: sync utils, sale-channel sync, revive, seller offers do not import the consumer", () => {
  for (const f of ["inventoryEbaySyncUtils.ts", "inventoryEbayVariationSyncUtils.ts", "saleChannelSyncCore.ts", "brainRevive.ts", "brainReviveCore.ts"]) {
    if (/listingDiagnosisMultiBuyPackConsumer/.test(read(f))) throw new Error(f);
  }
});
await check("pack: candidates gated before processCandidate; skipped items carry the diagnosis reason", () => {
  const g = BL.indexOf("await gatePackCandidates("), loop = BL.indexOf("for (const c of candidates) {");
  return g > 0 && loop > g && /diagnosis_hold:/.test(BL) && /loaded\.filter\(\(c\) => diagnosis\.allowedIds\.has/.test(BL);
});
await check("pack: profit check / cap path untouched (decidePack, bundleGate, cap_reached still used)", () => /decidePack\(/.test(BL) && /bundleGate\(/.test(BL) && /cap_reached/.test(BL));
await check("pack module still loads in Node", async () => { await import(pathToFileURL(join(SH, "bundleListingCreate.ts")).href); });

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
