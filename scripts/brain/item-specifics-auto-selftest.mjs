// Selftest: automated item_specifics writer (mode item_specifics_auto). Pure, no network, no DB.
// Run: node scripts/brain/item-specifics-auto-selftest.mjs
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const C = await import(pathToFileURL(join(ROOT, "supabase/functions/_shared/itemSpecificsAutoCore.ts")).href);
const SAFE_ACT = readFileSync(join(ROOT, "supabase/functions/brain-safe-act/index.ts"), "utf8");
const CORE = readFileSync(join(ROOT, "supabase/functions/_shared/itemSpecificsAutoCore.ts"), "utf8");

let passed = 0, failed = 0;
function ok(name, cond, detail = "") { if (cond) { passed++; console.log("PASS:", name); } else { failed++; console.error("FAIL:", name, detail); } }
function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

const cat = [
  { name: "Brand", required: true, usage: "RECOMMENDED", mode: "FREE_TEXT", values: [] },
  { name: "Color", required: false, usage: "RECOMMENDED", mode: "FREE_TEXT", values: ["Black", "Blue", "Pink"] },
  { name: "Department", required: false, usage: "RECOMMENDED", mode: "SELECTION_ONLY", values: ["Women", "Unisex Adults"] },
  { name: "Material", required: false, usage: "RECOMMENDED", mode: "FREE_TEXT", values: ["Satin", "Cotton"] },
  { name: "Theme", required: false, usage: "RECOMMENDED", mode: "FREE_TEXT", values: ["Floral", "Heart"] },
  { name: "Style", required: false, usage: "OPTIONAL", mode: "FREE_TEXT", values: [] },
  { name: "Pattern", required: false, usage: null, mode: "FREE_TEXT", values: [] },
];

// 1) Single SKU merge-only fill
{
  const before = { Brand: ["Unbranded"], Type: ["Charm"], Department: ["Women"], Color: ["Black"] };
  const pf = C.buildProductFacts([{ name: "Material", allowed_values: ["Satin", "Cotton"] }, { name: "Theme", allowed_values: ["Floral", "Heart"] }], { name: "Satin Floral Charm" });
  const r = C.planItemSpecificsFill({ sku: "KK-T1", isVariationGroup: false, variationAspects: [], ebay_status: "active", categoryAspects: cat, listingAspects: before, productFacts: pf.facts });
  ok("single: ok", r.ok, JSON.stringify(r));
  ok("single: proposes Material=Satin + Theme=Floral from product name", eq(r.proposed.map((p) => p.aspect + "=" + p.value).sort(), ["Material=Satin", "Theme=Floral"]), JSON.stringify(r.proposed));
  ok("single: existing aspects preserved verbatim", Object.entries(before).every(([k, v]) => eq(r.merged_aspects[k], v)));
  ok("single: merged has 6 aspects", Object.keys(r.merged_aspects).length === 6, JSON.stringify(r.merged_aspects));
  ok("single: no placeholder defaults", r.would_invent_defaults.length === 0);
  ok("single: verifyMerge true", C.verifyMerge(before, r.merged_aspects, r.proposed));
}

// 2) Variation group: skips variation-defining Color, adds safe group aspects
{
  const variesBy = { aspectsImageVariesBy: ["Color"], specifications: [{ name: "Color", values: ["Black", "Pink"] }] };
  const va = C.variationAspectNames(variesBy);
  ok("group: variation names = [Color]", eq(va, ["Color"]));
  const before = { Brand: ["Unbranded"], Type: ["Keychain"], Department: ["Women"] };
  const pf = C.buildProductFacts([{ name: "Color", allowed_values: ["Black"] }], { name: "Black Charm", variantOptions: [{ option_name: "Color", option_value: "Black" }, { option_name: "Color", option_value: "Pink" }] });
  const r = C.planItemSpecificsFill({ sku: "KK-T2", isVariationGroup: true, variationAspects: va, ebay_status: "active", categoryAspects: cat, listingAspects: before, productFacts: pf.facts, familyValues: { Material: ["Satin", "Satin"], Theme: ["Floral"] } });
  ok("group: ok", r.ok, JSON.stringify(r));
  ok("group: Color skipped as variation aspect", r.variation_aspects_skipped.includes("Color") && !("Color" in r.merged_aspects), JSON.stringify(r));
  ok("group: adds Material + Theme from family", eq(r.proposed.map((p) => p.aspect + "=" + p.value).sort(), ["Material=Satin", "Theme=Floral"]), JSON.stringify(r.proposed));
  ok("group: Color missing is not a placeholder risk when Color varies", !r.would_invent_defaults.includes("Color"));
}

// 2b) variesBy.specifications only (no image varies)
ok("group: specifications-only variesBy", eq(C.variationAspectNames({ specifications: [{ name: "Size" }, { name: "Style" }] }), ["Size", "Style"]));

// 3) Never overwrites existing aspects
{
  const before = { Brand: ["Unbranded"], Type: ["Charm"], Department: ["Women"], Material: ["Cotton"] };
  const r = C.planItemSpecificsFill({ sku: "KK-T3", isVariationGroup: false, variationAspects: [], ebay_status: "active", categoryAspects: cat, listingAspects: before, productFacts: { Material: "Satin", Theme: "Heart" } });
  ok("no-overwrite: existing Material=Cotton kept", eq(r.merged_aspects.Material, ["Cotton"]));
  ok("no-overwrite: Material not proposed (not a gap)", !r.proposed.some((p) => p.aspect === "Material"));
  ok("no-overwrite: Theme added", eq(r.merged_aspects.Theme, ["Heart"]));
  const tampered = { ...r.merged_aspects, Material: ["Satin"] };
  ok("verifyMerge catches overwrite", C.verifyMerge(before, tampered, r.proposed) === false);
}

// 3b) family conflict / not allowed -> no fill
{
  const before = { Brand: ["Unbranded"], Type: ["Charm"], Department: ["Women"], Color: ["Black"], Theme: ["Floral"] };
  const r = C.planItemSpecificsFill({ sku: "KK-T3B", isVariationGroup: false, variationAspects: [], ebay_status: "active", categoryAspects: cat, listingAspects: before, familyValues: { Material: ["Satin", "Cotton"] } });
  ok("family conflict -> skipped no_verified_fill_value", !r.ok && r.skipped_reason === "no_verified_fill_value", JSON.stringify(r));
  const amb = C.buildProductFacts([{ name: "Theme", allowed_values: ["Floral", "Heart"] }], { name: "Floral Heart Charm" });
  ok("two title matches -> ambiguous, no fact", amb.facts.Theme === undefined && amb.ambiguous.includes("Theme"));
}

// 4) Skips do-not-list / frozen / backorder / protected / inactive
{
  const base = { isVariationGroup: false, variationAspects: [], ebay_status: "active", categoryAspects: cat, listingAspects: { Brand: ["U"], Type: ["T"], Department: ["W"] }, productFacts: { Theme: "Floral" } };
  ok("skip do_not_list", C.planItemSpecificsFill({ ...base, sku: "KK-T4", ebay_do_not_list: true }).skipped_reason === "do_not_list");
  ok("skip frozen flag", C.planItemSpecificsFill({ ...base, sku: "KK-T4", frozen: true }).skipped_reason === "frozen");
  ok("skip frozen coin KK-0067", C.planItemSpecificsFill({ ...base, sku: "KK-0067" }).skipped_reason === "frozen");
  ok("skip backorder", C.planItemSpecificsFill({ ...base, sku: "KK-T4", backorder: true }).skipped_reason === "backorder");
  ok("skip protected", C.planItemSpecificsFill({ ...base, sku: "KK-T4", protected: true }).skipped_reason === "protected");
  ok("skip not_active", C.planItemSpecificsFill({ ...base, sku: "KK-T4", ebay_status: "ended" }).skipped_reason === "not_active");
}

// 5) Daily cap default 3
{
  ok("cap default 3 when null", C.dailyCap(null) === 3);
  ok("cap default 3 when undefined", C.dailyCap(undefined) === 3);
  ok("cap respects config 5", C.dailyCap(5) === 5);
  ok("cap 0 respected", C.dailyCap(0) === 0);
  ok("handler enforces daily_cap_reached", SAFE_ACT.includes('skipped_reason: "daily_cap_reached"') && SAFE_ACT.includes("usedToday >= cap"));
  ok("handler reads brain_growth_config.aspect_fill_daily_cap", SAFE_ACT.includes('select("aspect_fill_daily_cap")'));
}

// 6) Placeholder-default guard
{
  const before = { Brand: ["Unbranded"], Type: ["Charm"] }; // Department missing
  const r = C.planItemSpecificsFill({ sku: "KK-T6", isVariationGroup: false, variationAspects: [], ebay_status: "active", categoryAspects: cat, listingAspects: before, productFacts: { Theme: "Floral" } });
  ok("flags Department placeholder default", r.ok && r.would_invent_defaults.includes("Department"), JSON.stringify(r.would_invent_defaults));
  ok("handler skips placeholder defaults", SAFE_ACT.includes('"writer_would_add_placeholder_defaults"'));
}

// 7) Candidate selection
{
  const rows = [
    { sku: "KK-A", lever: "category", cause: "visibility_first", rank: 1 },
    { sku: "KK-B", lever: "item_specifics", cause: "visibility_first", rank: 5 },
    { sku: "KK-C", lever: "item_specifics", cause: "visibility_first", rank: 2 },
    { sku: "KK-D", lever: null, cause: "healthy", rank: 3 },
  ];
  ok("default: only item_specifics, rank asc", eq(C.selectCandidates(rows, false).map((c) => c.sku), ["KK-C", "KK-B"]));
  ok("include_visibility_first adds visibility_first rows", eq(C.selectCandidates(rows, true).map((c) => c.sku), ["KK-C", "KK-B", "KK-A"]));
}

// 8) Wiring + dry_run safety (static)
{
  const start = SAFE_ACT.indexOf("async function handleItemSpecificsAuto");
  const end = SAFE_ACT.indexOf("async function handle(req: Request)", start);
  const fn = SAFE_ACT.slice(start, end);
  ok("handler exists", start > 0 && end > start);
  ok("mode dispatched for cron/service caller", SAFE_ACT.includes("autoBody?.mode === ITEM_SPECIFICS_AUTO_MODE"));
  ok("admin caller refused 401", SAFE_ACT.includes("item_specifics_auto runs only from the cron secret or the service key."));
  const dryIdx = fn.indexOf("if (dryRun) {");
  const writeIdx = fn.indexOf("await callListingCreateEbay(ctx, writeBody");
  const insertIdx = fn.indexOf('.from("brain_act_log").insert');
  ok("dry_run returns before any eBay write", dryIdx > 0 && writeIdx > dryIdx);
  ok("dry_run returns before any act_log insert", insertIdx > dryIdx);
  ok("dry_run branch continues (no fallthrough)", /if \(dryRun\) \{[\s\S]*?continue;\s*\}/.test(fn));
  ok("live writes gated by acts_enabled", fn.includes('skipped_reason: "acts_disabled"'));
  ok("logs act_type ebay_item_specifics_auto", fn.includes("act_type: ITEM_SPECIFICS_AUTO_ACT_TYPE") && C.ITEM_SPECIFICS_AUTO_ACT_TYPE === "ebay_item_specifics_auto");
  ok("group write preserves title/description/imageUrls/variantSKUs/variesBy", /title: g\.title, description: g\.description, imageUrls: g\.imageUrls, variantSKUs: g\.variantSKUs, variesBy: g\.variesBy/.test(fn));
  ok("latest diagnosis today/yesterday ET", fn.includes("etPrevDay") && fn.includes('.lte("diag_date", etDay)'));
  ok("no node:* imports in core", !/from\s+["']node:/.test(CORE));
}

// 9) Character: shape/pattern/motif words from the product name never fill Character
{
  const gaps = [
    { name: "Character", allowed_values: ["Heart", "Bear", "Star", "Butterfly"] },
    { name: "Theme", allowed_values: ["Heart", "Love"] },
    { name: "Closure", allowed_values: ["Zipper", "Snap"] },
  ];
  const kk2 = C.buildProductFacts(gaps, { name: "Heart Embossed Zipper Wallet" });
  ok("KK-0002: Heart Embossed does not fill Character=Heart", kk2.facts.Character === undefined, JSON.stringify(kk2));
  ok("KK-0002: Theme=Heart still filled from product name", kk2.facts.Theme === "Heart", JSON.stringify(kk2));
  ok("KK-0002: Closure=Zipper still filled", kk2.facts.Closure === "Zipper", JSON.stringify(kk2));
  const catC = [...cat, { name: "Character", required: false, usage: "RECOMMENDED", mode: "FREE_TEXT", values: ["Heart", "Bear"] }, { name: "Closure", required: false, usage: "RECOMMENDED", mode: "FREE_TEXT", values: ["Zipper"] }];
  const before = { Brand: ["Unbranded"], Type: ["Wallet"], Department: ["Women"], Color: ["Black"] };
  const r = C.planItemSpecificsFill({ sku: "KK-0002", isVariationGroup: true, variationAspects: ["Color"], ebay_status: "active", categoryAspects: catC, listingAspects: before, productFacts: kk2.facts, familyValues: { Closure: ["Zipper"] } });
  ok("KK-0002: plan proposes Closure=Zipper (+ Theme=Heart), never Character", r.ok && r.proposed.some((p) => p.aspect === "Closure" && p.value === "Zipper") && !r.proposed.some((p) => p.aspect === "Character"), JSON.stringify(r.proposed));
  const bear = C.buildProductFacts(gaps, { name: "Heart Bear Charm" });
  ok("Character=Bear from product name kept when motif Heart dropped", bear.facts.Character === "Bear", JSON.stringify(bear));
  const famBear = C.planItemSpecificsFill({ sku: "KK-0045", isVariationGroup: true, variationAspects: ["Color"], ebay_status: "active", categoryAspects: catC, listingAspects: before, productFacts: kk2.facts, familyValues: { Character: ["Bear", "Bear"] } });
  ok("family-verified Character=Bear still filled", famBear.proposed.some((p) => p.aspect === "Character" && p.value === "Bear" && p.value_source === "family_exact"), JSON.stringify(famBear.proposed));
  const pat = C.buildProductFacts([{ name: "Pattern", allowed_values: ["Heart", "Plaid"] }], { name: "Plaid Heart Pouch" });
  ok("Pattern motif words not filtered by Character rule", pat.ambiguous.includes("Pattern"), JSON.stringify(pat));
  ok("isNonCharacterWord Heart/Butterfly yes, Bear no", C.isNonCharacterWord("Heart") && C.isNonCharacterWord("butterfly") && !C.isNonCharacterWord("Bear"));
}

console.log("item-specifics-auto selftest: " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
