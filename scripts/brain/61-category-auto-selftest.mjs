// Selftest: Plan 61 Option A autonomous eBay category changes + activityBucket routing.
// Run: node scripts/brain/61-category-auto-selftest.mjs
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const M = await import(pathToFileURL(join(ROOT, "supabase/functions/_shared/categoryAutoCore.ts")).href);
const B = await import(pathToFileURL(join(ROOT, "js/admin/brain/activityBucket.js")).href);
const SAFE_ACT = readFileSync(join(ROOT, "supabase/functions/brain-safe-act/index.ts"), "utf8");
const PULSE = readFileSync(join(ROOT, "supabase/functions/brain-ebay-pulse/index.ts"), "utf8");

let passed = 0, failed = 0;
function check(name, fn) {
  try {
    const r = fn();
    if (r === false) throw new Error("returned false");
    passed++;
    console.log("PASS:", name);
  } catch (e) {
    failed++;
    console.error("FAIL:", name, "-", e?.message || e);
  }
}
function eq(a, b, msg = "") {
  if (a !== b) throw new Error((msg ? msg + ": " : "") + "expected " + JSON.stringify(b) + ", got " + JSON.stringify(a));
  return true;
}

// 1) pickBetterCategory
check("pickBetterCategory: switches when #1 suggestion is clearly better & current not in top 2", () => {
  const r = M.pickBetterCategory({
    currentCategoryId: "45237",
    suggestions: [
      { categoryId: "261987", categoryName: "Plush Toys" },
      { categoryId: "19070", categoryName: "Stuffed Animals" },
      { categoryId: "45237", categoryName: "Keychains" },
    ],
  });
  return eq(r.ok, true) && eq(r.categoryId, "261987") && eq(r.categoryName, "Plush Toys");
});
check("pickBetterCategory: skips when current is already #1", () => {
  const r = M.pickBetterCategory({
    currentCategoryId: "45237",
    suggestions: [{ categoryId: "45237", categoryName: "Keychains" }, { categoryId: "261987", categoryName: "Plush" }],
  });
  return eq(r.ok, false) && eq(r.reason, "already_best_category");
});
check("pickBetterCategory: skips when current is #2 (plausible fit, no churn)", () => {
  const r = M.pickBetterCategory({
    currentCategoryId: "45237",
    suggestions: [{ categoryId: "261987", categoryName: "Plush" }, { categoryId: "45237", categoryName: "Keychains" }],
  });
  return eq(r.ok, false) && eq(r.reason, "current_category_plausible");
});
check("pickBetterCategory: skips on empty or invalid category ids", () => {
  const a = M.pickBetterCategory({ currentCategoryId: "45237", suggestions: [] });
  const b = M.pickBetterCategory({ currentCategoryId: "bad", suggestions: [{ categoryId: "123" }] });
  const c = M.pickBetterCategory({ currentCategoryId: "45237", suggestions: [{ categoryId: "abc" }] });
  return eq(a.ok, false) && eq(b.ok, false) && eq(c.ok, false);
});

// 2) checkRequiredAspects
check("checkRequiredAspects: passes when all required aspects present (case-insensitive) & optional missing ignored", () => {
  const r = M.checkRequiredAspects({
    targetAspects: [
      { name: "Brand", required: true, mode: "FREE_TEXT" },
      { name: "Department", required: true, mode: "SELECTION_ONLY", values: ["Unisex", "Women", "Men"] },
      { name: "Theme", required: false, mode: "FREE_TEXT" },
    ],
    listingAspects: { brand: ["Karry Kraze"], DEPARTMENT: ["unisex"] },
  });
  return eq(r.ok, true) && eq(r.checked, 2) && eq(r.missing.length, 0) && eq(r.invalid.length, 0);
});
check("checkRequiredAspects: fails closed when required aspect missing or invalid SELECTION_ONLY value", () => {
  const r = M.checkRequiredAspects({
    targetAspects: [
      { name: "Brand", required: true, mode: "FREE_TEXT" },
      { name: "Size Type", required: true, mode: "SELECTION_ONLY", values: ["Regular", "Big & Tall"] },
      { name: "Material", required: true, mode: "FREE_TEXT" },
    ],
    listingAspects: { Brand: ["Karry Kraze"], "Size Type": ["Oversized"] },
  });
  return eq(r.ok, false) && eq(r.missing.join(","), "Material") && eq(r.invalid.join(","), "Size Type");
});

// 3) evaluateCategoryCandidate guards & caps
const baseGuard = (over = {}) => ({
  sku: "KK-0009",
  acts_enabled: true,
  act_type_enabled: { ebay_category_auto: true },
  daily_cap_setting: 2,
  written_today: 0,
  written_total: 0,
  reverted_count: 0,
  changed_skus: new Set(),
  open_experiment_skus: new Set(),
  ebay_status: "active",
  ebay_do_not_list: false,
  site_only_backorder: false,
  is_variation_group: false,
  ebay_item_group_key: null,
  ebay_offer_id: "OF-1",
  ebay_listing_id: "377734151055",
  current_category_id: "45237",
  family_frozen: false,
  ...over,
});

check("guards: happy path passes with remaining cap 2", () => {
  const r = M.evaluateCategoryCandidate(baseGuard());
  return eq(r.ok, true) && eq(r.remaining_cap, 2);
});
check("guards: acts_enabled false or flag false refuses", () => {
  const a = M.evaluateCategoryCandidate(baseGuard({ acts_enabled: false }));
  const b = M.evaluateCategoryCandidate(baseGuard({ act_type_enabled: { ebay_category_auto: false } }));
  return eq(a.reason, "acts_disabled") && eq(b.reason, "act_type_disabled");
});
check("guards: Plan 61 caps (2/day, 6 total) & stop-if-worse (2 reverts)", () => {
  const a = M.evaluateCategoryCandidate(baseGuard({ written_today: 2 }));
  const b = M.evaluateCategoryCandidate(baseGuard({ written_total: 6 }));
  const c = M.evaluateCategoryCandidate(baseGuard({ reverted_count: 2 }));
  return eq(a.reason, "daily_cap_reached") && eq(b.reason, "total_cap_reached") && eq(c.reason, "stop_if_worse_tripped");
});
check("guards: do_not_list, backorder, frozen coin refused", () => {
  const a = M.evaluateCategoryCandidate(baseGuard({ ebay_do_not_list: true }));
  const b = M.evaluateCategoryCandidate(baseGuard({ ebay_do_not_list: null }));
  const c = M.evaluateCategoryCandidate(baseGuard({ site_only_backorder: true }));
  const d = M.evaluateCategoryCandidate(baseGuard({ sku: "KK-0067" }));
  return eq(a.reason, "do_not_list") && eq(b.reason, "do_not_list") && eq(c.reason, "backorder") && eq(d.reason, "frozen_coin");
});
check("guards: variation groups skipped (is_variation_group or ebay_item_group_key)", () => {
  const a = M.evaluateCategoryCandidate(baseGuard({ is_variation_group: true }));
  const b = M.evaluateCategoryCandidate(baseGuard({ ebay_item_group_key: "KK-0018-GROUP" }));
  return eq(a.reason, "variation_group_skipped") && eq(b.reason, "variation_group_skipped");
});
check("guards: open experiment, already changed, family frozen refused", () => {
  const a = M.evaluateCategoryCandidate(baseGuard({ open_experiment_skus: new Set(["KK-0009"]) }));
  const b = M.evaluateCategoryCandidate(baseGuard({ changed_skus: new Set(["KK-0009"]) }));
  const c = M.evaluateCategoryCandidate(baseGuard({ family_frozen: true }));
  return eq(a.reason, "open_experiment") && eq(b.reason, "already_changed") && eq(c.reason, "family_frozen");
});

// 4) activityBucket.js routing
check("activityBucket: Visibility fix category & aspects rows route to notes, not needs_me", () => {
  const catRow = { kind: "proposal", status: "proposed", lever: "category", sku: "KK-0009", actor_raw: "brain-ebay-pulse:visibility", title_raw: "Visibility fix: category on KK-0009", before_data: { cohort: "B" } };
  const aspRow = { kind: "proposal", status: "proposed", lever: "aspects", sku: "KK-0029", actor_raw: "brain-ebay-pulse:visibility", title_raw: "Visibility fix: aspects on KK-0029", before_data: { cohort: "B" } };
  return eq(B.activityBucket(catRow), "notes") && eq(B.activityBucket(aspRow), "notes");
});

// 5) Source wiring checks
check("brain-safe-act wires category_auto mode with undo log and 30d experiment", () => {
  return SAFE_ACT.includes('CATEGORY_AUTO_MODE') && SAFE_ACT.includes('handleCategoryAuto') && SAFE_ACT.includes('CATEGORY_EXPERIMENT_WINDOW_DAYS');
});
check("brain-ebay-pulse wires callSafeActCategoryAuto inside visibility mode", () => {
  return PULSE.includes('callSafeActCategoryAuto') && PULSE.includes('category_auto');
});

// Timing fix: category_auto reads the latest diagnosis date within today..yesterday (ET), not today only.
check("handleCategoryAuto reads latest diag_date within last 2 ET days (2:15 AM run sees yesterday)", () => {
  const start = SAFE_ACT.indexOf("async function handleCategoryAuto(");
  if (start < 0) throw new Error("handleCategoryAuto not found");
  const end = SAFE_ACT.indexOf("\nasync function ", start + 10);
  const body = SAFE_ACT.slice(start, end > 0 ? end : undefined);
  if (body.includes('.eq("diag_date", etDay)')) throw new Error("still filters diag_date = today");
  const uses = body.split('.eq("diag_date", diagDate)').length - 1;
  if (uses !== 2) throw new Error("expected 2 diagDate filters, got " + uses);
  for (const frag of ['.gte("diag_date", etPrevDay)', '.lte("diag_date", etDay)', '.order("diag_date", { ascending: false })', "24 * 60 * 60 * 1000"]) {
    if (!body.includes(frag)) throw new Error("missing " + frag);
  }
  return true;
});
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
