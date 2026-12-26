#!/usr/bin/env node
// KK Brain bundle listing create: same-item variation packs (one option per color or size).
// Run: node scripts/brain/53-bundle-variation-pack-selftest.mjs
// Pure core + runner helpers. No network, no DB, no eBay, no deploy.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SHARED = join(ROOT, "supabase", "functions", "_shared");
const C = await import(pathToFileURL(join(SHARED, "bundleListingCreateCore.ts")).href);
const R = await import(pathToFileURL(join(SHARED, "bundleListingCreate.ts")).href);
const D = await import(pathToFileURL(join(SHARED, "brainListingCreateDraft.ts")).href);
const L = await import(pathToFileURL(join(SHARED, "listingCreateAfterReceiveCore.ts")).href);
const RUN_SRC = readFileSync(join(SHARED, "bundleListingCreate.ts"), "utf8");

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const kk0014 = [
  { id: "v-silver", option_name: "Color", option_value: "Silver", is_active: true, available: 2 },
  { id: "v-gold", option_name: "Color", option_value: "Gold", is_active: true, available: 1 },
  { id: "v-black", option_name: "Color", option_value: "Black", is_active: true, available: 3 },
];
const kk0010 = [
  { id: "v-18", option_name: "Size", option_value: "18CM", is_active: true, available: 4 },
  { id: "v-22", option_name: "Size", option_value: "22CM", is_active: true, available: 1 },
];

check("packs: floor(stock/2); Gold stock 1 cannot fill a 2-pack", () =>
  C.packsFromAvailable(2) === 1 && C.packsFromAvailable(1) === 0 && C.packsFromAvailable(3) === 1 && C.packsFromAvailable(4) === 2);
check("packs: unreadable qty is null (never invents stock)", () => C.packsFromAvailable(null) === null && C.packsFromAvailable("") === null);

check("KK-0014: 3 colors plan a variation pack; Gold is not buyable", () => {
  const p = C.planSamePackOptions("KK-0014", kk0014, 2);
  if (!p.ok) throw new Error(p.detail);
  eq(p.mode, "group");
  eq(p.options.map((o) => [o.optionValue, o.packs]), [["Silver", 1], ["Gold", 0], ["Black", 1]]);
  eq(p.buyable.map((o) => o.optionValue), ["Silver", "Black"]);
  eq(p.totalPacks, 2);
  eq(p.options.map((o) => o.skuSuffix), ["SILVER", "GOLD", "BLACK"]);
  return p.options.every((o) => o.optionName === "Color");
});
check("KK-0014: listing shape lists only stocked pack options (Gold qty 0 left out)", () => {
  const shape = L.planListingShape([
    { id: "p-silver", option_name: "Color", option_value: "Silver", qty: 1 },
    { id: "p-gold", option_name: "Color", option_value: "Gold", qty: 0 },
    { id: "p-black", option_name: "Color", option_value: "Black", qty: 1 },
  ]);
  const group = D.planGroupVariants("KK-0014B", [
    { id: "p-silver", option_name: "Color", option_value: "Silver", qty: 1 },
    { id: "p-gold", option_name: "Color", option_value: "Gold", qty: 0 },
    { id: "p-black", option_name: "Color", option_value: "Black", qty: 1 },
  ]);
  return shape.shape === "group" && group.ok === true && eq(group.included.map((r) => r.value), ["Silver", "Black"])
    && group.excluded.some((e) => e.value === "Gold" && e.reason === "no_stock")
    && group.included.every((r) => r.qty > 0);
});

check("KK-0010: 2 sizes; 22CM stock 1 cannot fill a 2-pack and is not buyable", () => {
  const p = C.planSamePackOptions("KK-0010", kk0010, 2);
  if (!p.ok) throw new Error(p.detail);
  eq(p.options.map((o) => [o.optionValue, o.packs]), [["18CM", 2], ["22CM", 0]]);
  eq(p.buyable.map((o) => o.optionValue), ["18CM"]);
  eq(p.mode, "single");
  eq(p.totalPacks, 2);
  return p.options.every((o) => o.optionName === "Size");
});
check("KK-0010: both sizes with stock for a pack list as a size group", () => {
  const p = C.planSamePackOptions("KK-0010", [
    { id: "v-18", option_name: "Size", option_value: "18CM", available: 4 },
    { id: "v-22", option_name: "Size", option_value: "22CM", available: 2 },
  ], 2);
  return p.ok && p.mode === "group" && eq(p.buyable.map((o) => o.optionValue), ["18CM", "22CM"]) && p.totalPacks === 3;
});

check("no variant can fill a pack -> no_stock (never lists at 0)", () => {
  const p = C.planSamePackOptions("KK-0014", kk0014.map((v) => ({ ...v, available: 1 })), 2);
  return p.ok === false && p.reason === "no_stock";
});
check("same-item 3 variants no longer hold variation_pack_needed", () => C.variantPackReason("KK-0014", 3) === null);
check("mixed pack with multi-variant member still holds variation_pack_needed", () =>
  C.variantPackReason("KK-0014", 3, "mixed").reason === "variation_pack_needed");
check("0 active variants still no_stock", () => C.variantPackReason("KK-0014", 0).reason === "no_stock");
check("missing option value holds with the true reason", () => {
  const p = C.planSamePackOptions("KK-0014", [
    { id: "a", option_name: "Color", option_value: "Silver", available: 2 },
    { id: "b", option_name: "Color", option_value: "", available: 2 },
  ]);
  return p.ok === false && p.reason === "variation_pack_needed";
});

check("shell option variant: stock 0, SKU KK-0014B-SILVER, Color Silver", () => {
  const v = R.buildShellOptionVariant("pid", "KK-0014B", { optionName: "Color", optionValue: "Silver", skuSuffix: "SILVER" }, 6, 0, true);
  return v.stock === 0 && v.sku === "KK-0014B-SILVER" && v.option_name === "Color" && v.option_value === "Silver" && v.is_active === true;
});
check("bundle rule for a color pack option is 2 of that member variant", () => {
  const r = R.buildBundleRules("pack-silver", [{ productId: "p", variantId: "v-silver", qty: 2 }]);
  return r.length === 1 && r[0].component_variant_id === "v-silver" && r[0].component_qty === 2;
});

check("guards still refuse do-not-list, backorder, locked pack", () => {
  const base = { packCode: "KK-0014B", packTitle: "2-Pack Titanium Steel Crocodile Chain Bracelet", packDoNotList: false, members: [{ code: "KK-0014", name: "Titanium Steel Crocodile Chain Bracelet", ebayDoNotList: false, backorder: false }] };
  eq(C.checkGuards({ ...base, members: [{ ...base.members[0], ebayDoNotList: true }] }).reason, "do_not_list");
  eq(C.checkGuards({ ...base, members: [{ ...base.members[0], backorder: true }] }).reason, "backorder");
  return C.checkGuards({ ...base, packCode: "KK-0016B" }).reason === "locked_pack";
});
check("photos: generated images still dropped", () => eq(C.packPhotos(["https://x.test/real.jpg", "https://x.test/ai-generated/x.jpg"]), ["https://x.test/real.jpg"]));
check("decidePack still holds no_stock at qty 0", () => C.packQty({ data: 0 }) === null);

check("Activity propose uses the real hold reason, not the generic missing-piece sentence", () => {
  const t = C.holdProposeText("variation_pack_needed", "KK-0014 variants use mixed option names");
  const n = C.holdProposeText("no_stock", "KK-0014 has no variant with enough stock for one 2-pack");
  return !/Fix the missing piece/.test(t) && /mixed option names/.test(t) && /enough stock/.test(n) && /5:30 AM ET/.test(t);
});
check("runner writes holdProposeText and plans same-item variation packs", () =>
  /holdProposeText\(i\.reason, i\.detail\)/.test(RUN_SRC) && /planSamePackOptions\(/.test(RUN_SRC)
  && /buildShellOptionVariant\(/.test(RUN_SRC) && !/Fix the missing piece/.test(RUN_SRC));
check("listing create still publishes a group when 2+ pack options have qty", () =>
  /shape\.shape === "group"/.test(readFileSync(join(ROOT, "supabase", "functions", "brain-safe-act", "index.ts"), "utf8")));
check("pack description still uses the Karry Kraze theme", () =>
  /renderKarryKrazeEbayDescription/.test(readFileSync(join(SHARED, "brainListingCreateDraft.ts"), "utf8")));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
