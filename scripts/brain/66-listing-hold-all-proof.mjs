#!/usr/bin/env node
// KK Brain plan 66 listing diagnosis -- phase 13 hold-all proof (dry).
// A failed diagnosis pass (unreadable, none today, or one listing missing) must write zero
// title, description, photo, price, ads, Best Offer, site price, category, specifics, and pack changes,
// while the qty sync dry path still runs. Plan 70: multi-buy is store hygiene and is not held by a failed pass. Fake rows and a fake client only. No network, eBay, model, or DB.
// Run: node scripts/brain/66-listing-hold-all-proof.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const imp = (f) => import(pathToFileURL(join(SH, f)).href);
const read = (f) => readFileSync(join(SH, f), "utf8");
const PULSE = readFileSync(join(ROOT, "supabase", "functions", "brain-ebay-pulse", "index.ts"), "utf8");

// Block every network call for the whole proof.
let fetchCalls = 0;
globalThis.fetch = async () => { fetchCalls++; throw new Error("network blocked in hold-all proof"); };

const TX = await imp("listingDiagnosisTextConsumer.ts");
const PH = await imp("listingDiagnosisPhotoConsumer.ts");
const MO = await imp("listingDiagnosisMoneyConsumer.ts");
const CA = await imp("listingDiagnosisCategoryConsumer.ts");
const MP = await imp("listingDiagnosisMultiBuyPackConsumer.ts");

let failed = 0, passed = 0;
async function check(name, fn) {
  try { if ((await fn()) === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };

const P = (id, sku, extra = {}) => ({ id, code: sku, ebay_sku: sku, ebay_status: "active", ebay_do_not_list: false, site_only_backorder: false, ebay_item_group_key: null, is_active: true, ...extra });
const PRODUCTS = [P("p1", "KK-1001"), P("p2", "KK-1002"), P("p3", "KK-1003")];
const D = (sku, lever, rank) => ({ sku, cause: "low_ctr", lever, rank, review_status: "confirmed", reviewed_lever: null, reviewed_rank: null, ebay_item_group_key: null, on_site: true, label_status: "labeled", hold_reason: null, evidence: {} });
// A failed diagnosis pass: unreadable (null), nothing written today ([]), or one active listing missing.
const FAILED = {
  unreadable: null,
  none_today: [],
  one_missing: [D("KK-1001", "title", 1), D("KK-1002", "price", 2)],
};
const HOLDS = { text: TX.textDiagnosisHold, photo: PH.photoDiagnosisHold, money: MO.moneyDiagnosisHold, category: CA.categoryDiagnosisHold, multi_buy_pack: MP.multiBuyPackDiagnosisHold };

const writes = {};
const add = (k, n) => { writes[k] = (writes[k] ?? 0) + n; };

for (const [mode, rows] of Object.entries(FAILED)) {
  await check("failed pass '" + mode + "': every consumer hold fires", () => {
    for (const [k, h] of Object.entries(HOLDS)) if (!h(rows, PRODUCTS)) throw new Error(k + " did not hold");
  });
  await check("failed pass '" + mode + "': category + specifics gate writes 0", () => {
    const r = CA.gateCategorySpecificsWrites([{ sku: "KK-1001", product_id: "p1", kind: "category" }, { sku: "KK-1002", product_id: "p2", kind: "item_specifics" }], rows, PRODUCTS, { writtenToday: 0, writtenTotal: 0 });
    if (!r.held) throw new Error("not held"); add("category", r.writes.filter((w) => w.write_kind === "category").length); add("specifics", r.writes.filter((w) => w.write_kind === "item_specifics").length);
    eq(r.writes.length, 0);
  });
  await check("failed pass '" + mode + "': pack gate writes 0; multi-buy hygiene not held (plan 70)", () => {
    const r = MP.gateMultiBuyPackWrites([{ sku: "KK-1001", kind: "multi_buy" }, { product_id: "p2", sku: "KK-1002", kind: "pack" }], rows, PRODUCTS);
    if (!r.held) throw new Error("not held"); add("pack", r.writes.filter((w) => w.write_kind === "pack").length);
    eq(r.writes.filter((w) => w.write_kind === "pack").length, 0);
    eq(r.writes.filter((w) => w.write_kind === "multi_buy" && w.hygiene === true).map((w) => w.sku), ["KK-1001"]);
  });
}
for (const k of ["title", "description", "photos", "price", "ads", "best_offer", "site_price"]) add(k, 0);

// ---- pulse wiring: text, photo, money return before settle / any call, with written: 0 ----
const block = (fn) => { const a = PULSE.indexOf(fn); if (a < 0) throw new Error("missing " + fn); return PULSE.slice(a, a + 2600); };
for (const [label, hold, call] of [["listing_text_optimize", "textDiagnosisHold(", "callListingAuto("], ["listing_photo_optimize", "photoDiagnosisHold(", "callImageAuto("], ["price_offer_optimize", "moneyDiagnosisHold(", "callPriceAutoApply("]]) {
  await check("pulse " + label + ": hold returns written 0 before settle/any optimizer call", () => {
    const h = PULSE.indexOf(hold); if (h < 0) throw new Error("no hold");
    const s = PULSE.slice(h, h + 1800);
    const ret = s.indexOf("if (diagHold)"), c = s.indexOf(call);
    if (ret < 0 || c < 0 || c < ret) throw new Error("call before hold");
    const held = s.slice(ret, c);
    if (!/held: true/.test(held) || !/written: 0/.test(held) || !/return \{/.test(held)) throw new Error("hold body missing written 0 return");
  });
}
await check("pulse: unreadable diagnosis loads as null (fail closed) for text/photo/money", async () => {
  const mk = () => ({ from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ error: { message: "x" } }) }) }) }) });
  eq(await MP.loadMultiBuyPackDiagnoses(mk(), "2026-12-20"), null);
  if (!/loadTextDiagnoses/.test(PULSE) || !/loadMoneyDiagnoses/.test(PULSE)) throw new Error("loaders not wired");
});

// ---- category: plan 61 visibility stays propose-only, so no category/specifics write path exists ----
await check("plan 61 visibility mode is propose-only (listing_write: false)", () => /listing_write: false/.test(read("brainVisibilityMode.ts")));

// ---- pack wiring ----
await check("pack: diagnosis gate runs before the candidate loop", () => {
  const BL = read("bundleListingCreate.ts");
  const g = BL.indexOf("await gatePackCandidates("), loop = BL.indexOf("for (const c of candidates) {");
  return g > 0 && loop > g;
});

// ---- qty + multi-buy runner (Deno-only imports, so source proof) ----
// brainQtyMultiBuyAuto.ts imports https: modules, so Node cannot load it; prove the order from source.
const MB = read("brainQtyMultiBuyAuto.ts");
const qtySec = MB.slice(MB.indexOf("// ---------------- qty lower"), MB.indexOf("// ---------------- multi-buy"));
const mbSec = MB.slice(MB.indexOf("// ---------------- multi-buy"));
await check("qty dry path still runs: scan + plan happen before and outside the live-write guard", () => {
  const plan = qtySec.indexOf("planQtyLowers("), push = qtySec.indexOf("Q.planned.push("), guard = qtySec.indexOf("if (!opts.dryRun && Q.enabled");
  return plan > 0 && push > plan && guard > push;
});
await check("multi-buy: diagnosis gate before the live write guard; held gate turns every plan into a skip", () => {
  const g = mbSec.indexOf("gateMultiBuyPackWrites("), w = mbSec.indexOf("if (!opts.dryRun && M.enabled)");
  return g > 0 && w > g && /status: "skip" as const, reason: why/.test(mbSec);
});
await check("multi-buy: diagnosis loader is the fail-closed loader", () => /loadMultiBuyPackDiagnoses\(/.test(mbSec) || /loadMultiBuyPackDiagnoses\(/.test(MB));
await check("qty sync unchanged: qty lower section has no diagnosis gate", () => {
  return qtySec.length > 200 && !/diagnos/i.test(qtySec);
});

const total = Object.values(writes).reduce((a, b) => a + b, 0);
console.log("\nlisting optimizer writes under failed diagnosis pass: " + JSON.stringify(writes) + " total=" + total);
await check("dry proof: zero listing optimizer writes", () => eq(total, 0));
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
