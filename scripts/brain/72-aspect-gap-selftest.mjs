#!/usr/bin/env node
// KK Brain plan 72 winner cloning -- aspect-gap pure core self-test (phase 4).
// Run: node scripts/brain/72-aspect-gap-selftest.mjs
// Imports the pure core (Node 24 type stripping). No network, no DB, no eBay.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CORE_PATH = join(ROOT, "supabase", "functions", "_shared", "aspectGapCore.ts");
const CORE = readFileSync(CORE_PATH, "utf8").replace(/\r\n/g, "\n");
const C = await import(pathToFileURL(CORE_PATH).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const CAT_A = [
  { name: "Brand", required: true, usage: "RECOMMENDED", mode: "FREE_TEXT", values: [] },
  { name: "Color", required: false, usage: "RECOMMENDED", mode: "SELECTION_ONLY", values: ["Black", "Silver", "Gold"] },
  { name: "Material", required: false, usage: "RECOMMENDED", mode: "FREE_TEXT", values: ["Metal", "Zinc Alloy"] },
  { name: "Theme", required: false, usage: "RECOMMENDED", mode: "FREE_TEXT", values: [] },
  { name: "Style", required: false, usage: "OPTIONAL", mode: "FREE_TEXT", values: [] },
  { name: "Occasion", required: false, mode: "FREE_TEXT", values: [] }, // old cache row: no usage flag
];
const CAT_B = [
  { name: "Size", required: false, usage: "RECOMMENDED", mode: "SELECTION_ONLY", values: ["S", "M", "L"] },
  { name: "Pattern", required: false, usage: "RECOMMENDED", mode: "FREE_TEXT", values: [] },
];

check("module has no I/O", () => {
  const banned = [/^\s*import\s/m, /\bfetch\s*\(/, /\bDeno\./, /\brequire\s*\(/, /\bprocess\./, /node:/, /createClient/, /XMLHttpRequest/, /readFile|writeFile/];
  const hit = banned.filter((re) => re.test(CORE));
  if (hit.length) throw new Error("found " + hit.map(String).join(", "));
});

check("recommendedGaps: required ignored, optional ignored, unknown usage = not recommended", () => {
  const g = C.recommendedGaps(CAT_A, { Theme: "Animals" });
  return eq(g.map((x) => x.name), ["Color", "Material"]);
});
check("recommendedGaps: present value (case-insensitive name) is not a gap; empty value is a gap", () => {
  const g = C.recommendedGaps(CAT_A, { color: ["Black"], Material: [" "], Theme: "" });
  return eq(g.map((x) => x.name), ["Material", "Theme"]);
});
check("unknown usage flag (null / missing / odd) never recommended", () => {
  const g = C.recommendedGaps([{ name: "X", usage: null }, { name: "Y" }, { name: "Z", usage: "MAYBE" }], {});
  return g.length === 0;
});
check("required gap ignored even when RECOMMENDED usage", () => C.recommendedGaps(CAT_A, {}).every((x) => x.name !== "Brand"));

const gColor = C.recommendedGaps(CAT_A, {}).find((x) => x.name === "Color");
const gTheme = C.recommendedGaps(CAT_A, {}).find((x) => x.name === "Theme");
check("fillValue: missing Recommended with a product fact", () => {
  const r = C.fillValue(gTheme, { theme: "Animals" }, {});
  return r.value === "Animals" && r.value_source === "product_fact" && r.reason === null;
});
check("fillValue: missing Recommended with no source = no proposal", () => {
  const r = C.fillValue(gTheme, {}, {});
  return r.value === null && r.reason === "no_source";
});
check("fillValue: enumerated value outside the allowed list = no proposal", () => {
  const r = C.fillValue(gColor, { Color: "Rose Gold" }, {});
  return r.value === null && r.reason === "not_in_allowed_list";
});
check("fillValue: enumerated product fact canonicalised to eBay spelling", () => {
  const r = C.fillValue(gColor, { Color: "silver" }, {});
  return r.value === "Silver" && r.value_source === "product_fact";
});
check("fillValue: product fact wins over family value", () => {
  const r = C.fillValue(gColor, { Color: "Gold" }, { Color: ["Black"] });
  return r.value === "Gold" && r.value_source === "product_fact";
});
check("fillValue: family value reused when exact and agreed", () => {
  const r = C.fillValue(gColor, {}, { Color: ["Black", "Black"] });
  return r.value === "Black" && r.value_source === "family_exact";
});
check("fillValue: family value not exact (case differs) on enumerated aspect = no proposal", () => {
  const r = C.fillValue(gColor, {}, { Color: ["black"] });
  return r.value === null && r.reason === "not_in_allowed_list";
});
check("fillValue: family siblings disagree = no proposal", () => {
  const r = C.fillValue(gTheme, {}, { Theme: ["Animals", "Nature"] });
  return r.value === null && r.reason === "family_conflict";
});
check("fillValue: disallowed product fact falls back to exact family value", () => {
  const r = C.fillValue(gColor, { Color: "Purple" }, { Color: ["Gold"] });
  return r.value === "Gold" && r.value_source === "family_exact";
});

const L = (sku, cat, catAspects, facts, o = {}) => ({
  listing_id: "L-" + sku, sku, family_key: o.family ?? "fam1", ebay_category_id: cat,
  priority_score: o.prio ?? 0, categoryAspects: catAspects, listingAspects: o.aspects ?? {},
  productFacts: facts, familyValues: o.familyValues ?? {}, ...(o.flags || {}),
});

check("planAspectFills: cap (default 3 listings) and deterministic order", () => {
  const ls = ["KK-1001", "KK-1002", "KK-1003", "KK-1004", "KK-1005"].map((s, i) => L(s, "111", CAT_A, { Theme: "T" + i }, { prio: i }));
  const p = C.planAspectFills(ls, {});
  return p.cap === 3 && p.proposals.length === 3 && p.deferred.length === 2 &&
    eq(p.proposals.map((x) => x.sku), ["KK-1005", "KK-1004", "KK-1003"]) && p.remaining_cap === 0;
});
check("planAspectFills: used_today reduces remaining cap; cap 0 proposes nothing", () => {
  const ls = [L("KK-2001", "111", CAT_A, { Theme: "A" }), L("KK-2002", "111", CAT_A, { Theme: "B" })];
  const a = C.planAspectFills(ls, { aspect_fill_daily_cap: 3, used_today: 2 });
  const b = C.planAspectFills(ls, { aspect_fill_daily_cap: 0 });
  return a.proposals.length === 1 && b.proposals.length === 0 && b.deferred.length === 2;
});
check("planAspectFills: protected / do-not-list / frozen / backorder listings skipped and never counted", () => {
  const ls = [
    L("KK-3001", "111", CAT_A, { Theme: "A" }, { flags: { protected: true } }),
    L("KK-3002", "111", CAT_A, { Theme: "A" }, { flags: { ebay_do_not_list: true } }),
    L("KK-0067", "111", CAT_A, { Theme: "A" }),
    L("KK-3004", "111", CAT_A, { Theme: "A" }, { flags: { backorder: true } }),
  ];
  const p = C.planAspectFills(ls, {});
  return p.proposals.length === 0 && eq(p.skipped.map((s) => s.reason), ["protected", "do_not_list", "frozen", "backorder"]) &&
    Object.keys(p.category_counts).length === 0;
});
check("planAspectFills: proposal carries kind, ebay_category_id, fills with value_source, unfilled reasons", () => {
  const p = C.planAspectFills([L("KK-4001", "111", CAT_A, { Theme: "Owls", Color: "Teal" })], {});
  const x = p.proposals[0];
  return x.kind === "aspect_fill" && x.ebay_category_id === "111" && x.family_key === "fam1" &&
    eq(x.fills.map((f) => [f.aspect, f.value, f.value_source]), [["Theme", "Owls", "product_fact"]]) &&
    eq(x.unfilled, [{ aspect: "Color", reason: "not_in_allowed_list" }, { aspect: "Material", reason: "no_source" }]) &&
    x.recommended_gap_count === 3;
});
check("planAspectFills: no fillable gap = no proposal, gaps still recorded as unfilled", () => {
  const p = C.planAspectFills([L("KK-5001", "111", CAT_A, {})], {});
  return p.proposals.length === 0 && p.unfilled.length === 3 && p.unfilled.every((u) => u.ebay_category_id === "111");
});
check("planAspectFills: per-category gap counts for two categories", () => {
  const ls = [
    L("KK-6001", "111", CAT_A, { Theme: "A", Material: "Metal" }),            // A: 2 proposed + 1 unfillable (Color)
    L("KK-6002", "111", CAT_A, {}, { familyValues: { Color: ["Gold"] } }),   // A: 1 proposed (Color family) + 2 unfillable
    L("KK-6003", "222", CAT_B, { Size: "XL" }),                               // B: 2 unfillable (Size not allowed, Pattern none)
    L("KK-6004", "222", CAT_B, { Size: "M", Pattern: "Solid" }),              // B: 2 proposed, over cap? cap=3 so proposed
    L("KK-6005", "222", CAT_B, { Pattern: "Plaid" }),                         // B: 1 fill -> deferred (cap 3), 1 unfillable
  ];
  const p = C.planAspectFills(ls, { aspect_fill_daily_cap: 3 });
  const a = p.category_counts["111"], b = p.category_counts["222"];
  return eq(a, { ebay_category_id: "111", listings_with_gaps: 2, proposed_gap_count: 3, deferred_gap_count: 0, unfillable_gap_count: 3, recommended_gap_count: 6 }) &&
    eq(b, { ebay_category_id: "222", listings_with_gaps: 3, proposed_gap_count: 2, deferred_gap_count: 1, unfillable_gap_count: 3, recommended_gap_count: 6 }) &&
    p.proposals.length === 3 && p.deferred.length === 1 && p.deferred[0].sku === "KK-6005";
});
check("planAspectFills: missing category id grouped under 'unknown'", () => {
  const p = C.planAspectFills([L("KK-7001", null, CAT_A, { Theme: "A" })], {});
  return p.category_counts.unknown && p.category_counts.unknown.proposed_gap_count === 1 && p.proposals[0].ebay_category_id === null;
});
check("planAspectFills: does not mutate input", () => {
  const ls = [L("KK-8001", "111", CAT_A, { Theme: "A" })];
  const before = JSON.stringify(ls); C.planAspectFills(ls, {}); return JSON.stringify(ls) === before;
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
