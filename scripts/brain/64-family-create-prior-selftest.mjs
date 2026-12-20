#!/usr/bin/env node
// KK Brain plan 64 family listing learning -- phase 8 selftest (create-time family prior).
// Module: supabase/functions/_shared/familyListingLearningCreate.ts, applied to the plan 52 / 28 draft builder
// result (brainListingCreateDraft.ts unchanged) in brain-safe-act listing_create preview / confirm / publish.
// Run: node scripts/brain/64-family-create-prior-selftest.mjs
// Pure + in-memory fake service. No network, no eBay, no model, no DB.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const SRC = readFileSync(join(SH, "familyListingLearningCreate.ts"), "utf8");
const BLD = readFileSync(join(SH, "brainListingCreateDraft.ts"), "utf8").replace(/\r\n/g, "\n");
const ACT = readFileSync(join(ROOT, "supabase", "functions", "brain-safe-act", "index.ts"), "utf8").replace(/\r\n/g, "\n");
const F = await import(pathToFileURL(join(SH, "familyListingLearningCreate.ts")).href);
const D = await import(pathToFileURL(join(SH, "brainListingCreateDraft.ts")).href);

const results = [];
let passed = 0, failed = 0;
async function check(name, fn) {
  try { const ok = await fn(); if (ok) { passed++; results.push("PASS " + name); } else { failed++; results.push("FAIL " + name); } }
  catch (e) { failed++; results.push("FAIL " + name + " :: " + (e?.message ?? e)); }
}

const TODAY = "2026-12-20";
const pat = (over = {}) => ({
  id: "pat-b1", family_key: "beanie", lever: "title", pattern_key: "title:front_load_color", strength: "target_keep", status: "active", teacher_sku: "KK-0016",
  pattern: { change_kind: "front_load_color", slots: ["color", "product", "season:Winter"], seasonal: [{ token: "Winter", ends: "2027-02-28" }], teacher_change_text: "title: Navy Cuffed Knit Beanie Winter" },
  ...over,
});
const SIBS = ["Cuffed Knit Beanie Hat Navy", "Knit Cuffed Beanie Hat Burgundy Warm Soft", "Ribbed Slouchy Beanie Gray"];
const ctx = (over = {}) => ({ family: "beanie", patterns: [pat()], refusals: [], sibling_titles: SIBS, today: TODAY, ...over });
const NEW = { code: "KK-1099", name: "Chunky Cable Knit Beanie Hat", ebay_do_not_list: false };

const okPolicy = { allowed: true, blocks: [], warns: [], refusal: null };
const baseDraft = (over = {}) => ({
  product: { id: "p1", code: "KK-1099", name: NEW.name, unit_cost: 2, weight_g: 80, ebay_do_not_list: false, primary_image_url: "https://example.supabase.co/storage/v1/object/public/products/kk-1099.jpg" },
  priceCents: 1999, adRate: 0, label: 4.5, policy: okPolicy, backorderBlocked: false, variationValues: ["Cream"], ...over,
});

// ---- family resolution for a new SKU
await check("new beanie infers family beanie by name", () => F.familyForNew({ sku: "KK-1099", name: NEW.name }) === "beanie");
await check("map membership wins over name", () => F.familyForNew({ sku: "KK-0073", name: "Beanie" }) === "carabiner_keychain");
await check("brain_family_members family wins", () => F.familyForNew({ sku: "KK-1099", name: "Thing", member_family: "plush" }) === "plush");
await check("pack is its own family (beanie 2-pack -> beanie_pack)", () => F.familyForNew({ sku: "KK-1099B", name: "Beanie 2-Pack" }) === "beanie_pack");
await check("coin never infers a family", () => F.familyForNew({ sku: "KK-1200", name: "Lucky Coin" }) === null);
await check("unknown product type -> no family", () => F.familyForNew({ sku: "KK-1201", name: "Phone Stand" }) === null);

// ---- pure plan
const p1 = F.planCreateFamilyTitle({ product: NEW, ctx: ctx(), variation_values: ["Cream"] });
await check("new beanie draft uses family shape (color front, product, live season) + own facts", () => p1.mode === "family_title" && p1.title === "Cream Chunky Cable Knit Beanie Hat Winter" && p1.kind === "proven_pattern");
await check("draft never copies a sibling or teacher title", () => p1.mode === "family_title" && !SIBS.includes(p1.title) && p1.title !== "Navy Cuffed Knit Beanie Winter");
await check("draft keeps this product's distinguishing words (chunky, cable)", () => /Chunky/.test(p1.title) && /Cable/.test(p1.title));
await check("title <= 80 chars", () => p1.title.length <= 80);
const pExp = F.planCreateFamilyTitle({ product: NEW, ctx: ctx({ today: "2027-03-05" }), variation_values: ["Cream"] });
await check("seasonal keyword drops after its end date", () => pExp.mode === "family_title" && !/Winter/.test(pExp.title));
const pDnl = F.planCreateFamilyTitle({ product: { ...NEW, ebay_do_not_list: true }, ctx: ctx() });
await check("DNL still refuses (flag true)", () => pDnl.mode === "refused" && pDnl.reason === "do_not_list");
await check("DNL still refuses (flag null)", () => F.planCreateFamilyTitle({ product: { ...NEW, ebay_do_not_list: null }, ctx: ctx() }).mode === "refused");
await check("DNL code refuses even if flag false", () => F.planCreateFamilyTitle({ product: { code: "KK-0025", name: "Coin", ebay_do_not_list: false }, ctx: ctx() }).reason === "do_not_list");
await check("frozen coin refuses", () => F.planCreateFamilyTitle({ product: { code: "KK-0067", name: "Elephant Coin", ebay_do_not_list: false }, ctx: ctx() }).reason === "frozen_coin");
await check("backorder refuses", () => F.planCreateFamilyTitle({ product: { ...NEW, backorder: true }, ctx: ctx() }).reason === "backorder");
await check("ip risk refuses", () => F.planCreateFamilyTitle({ product: { ...NEW, ip_risk: true }, ctx: ctx() }).reason === "ip_risk");
const pGroup = F.planCreateFamilyTitle({ product: NEW, ctx: ctx(), variation_values: ["Cream", "Black", "Sage Green"] });
await check("group draft names no single variant (accurate for every variant)", () => pGroup.mode === "family_title" && !/Cream|Black|Sage|Green/i.test(pGroup.title) && /Beanie/.test(pGroup.title));
const pGroupName = F.planCreateFamilyTitle({ product: { ...NEW, name: "Black Chunky Knit Beanie" }, ctx: ctx(), variation_values: ["Black", "Cream"] });
await check("group draft drops a variant color baked into the product name", () => pGroupName.mode === "family_title" && !/Black/i.test(pGroupName.title));
const pWeak = F.planCreateFamilyTitle({ product: NEW, ctx: ctx({ patterns: [pat({ strength: "observational", id: "w1" })] }), variation_values: ["Cream"] });
await check("weak observational prior may shape the draft", () => pWeak.mode === "family_title" && pWeak.kind === "weak_prior");
await check("proven beats weak", () => F.planCreateFamilyTitle({ product: NEW, ctx: ctx({ patterns: [pat({ strength: "observational", id: "w1" }), pat()] }) }).pattern_id === "pat-b1");
await check("family refusal -> no family title", () => F.planCreateFamilyTitle({ product: NEW, ctx: ctx({ refusals: [{ family_key: "beanie", lever: "title", pattern_key: "title:front_load_color", active: true }] }) }).reason === "family_refusal");
await check("demoted pattern -> no family title", () => F.planCreateFamilyTitle({ product: NEW, ctx: ctx({ patterns: [pat({ status: "demoted" })] }) }).reason === "pattern_demoted");
await check("description pattern does not shape the title", () => F.planCreateFamilyTitle({ product: NEW, ctx: ctx({ patterns: [pat({ lever: "description" })] }) }).reason === "no_pattern");
await check("no context -> none (product name kept)", () => F.planCreateFamilyTitle({ product: NEW, ctx: null }).mode === "none");
await check("untrue fact slot never invents words", () => {
  const r = F.planCreateFamilyTitle({ product: NEW, ctx: ctx({ patterns: [pat({ pattern: { slots: ["material", "product"] } })] }) });
  return r.mode === "family_title" && r.title === NEW.name;
});
await check("clone of a sibling is refused", () => F.planCreateFamilyTitle({ product: { ...NEW, name: "Cuffed Knit Beanie Hat Navy" }, ctx: ctx({ patterns: [pat({ pattern: { slots: ["product"] } })] }) }).mode === "none");

// ---- builder wiring (plan 52 / 28 draft)
const fam = (over = {}) => { const a = baseDraft(over); const b = D.buildListingDraft(a); b.family = F.applyFamilyCreateTitle(b, { product: a.product, ctx: ctx(), variation_values: a.variationValues }); return b; };
const b1 = fam();
await check("builder: new beanie draft title from family shape + product facts", () => b1.ok && b1.draft.title === "Cream Chunky Cable Knit Beanie Hat Winter" && b1.family?.mode === "family_title");
const b0 = D.buildListingDraft(baseDraft());
await check("builder: no family context -> product name as before", () => b0.ok && b0.draft.title === NEW.name && F.applyFamilyCreateTitle(b0, { product: NEW, ctx: null }) === null && b0.draft.title === NEW.name);
const bDnl = fam({ product: { ...baseDraft().product, ebay_do_not_list: true } });
await check("builder: DNL still refuses with a family context", () => bDnl.refused && bDnl.refusals.includes("do_not_list") && bDnl.draft === null && bDnl.family?.mode === "refused");
const bGrp = fam({ variationValues: ["Cream", "Black"] });
await check("builder: group draft title accurate for every variant", () => bGrp.ok && !/Cream|Black/.test(bGrp.draft.title));
await check("builder: price / floor untouched by the family prior", () => b1.draft.price === b0.draft.price && b1.draft.landed === b0.draft.landed);

// ---- loader (fake service)
function fake(tables, fail = {}) {
  return { from(t) {
    const rows = tables[t] ?? [];
    const q = { _f: [], select() { return q; }, eq(k, v) { q._f.push((r) => r[k] === v); return q; }, in(k, vs) { q._f.push((r) => vs.includes(r[k])); return q; },
      maybeSingle() { return Promise.resolve(fail[t] ? { data: null, error: { message: fail[t] } } : { data: rows.filter((r) => q._f.every((f) => f(r)))[0] ?? null, error: null }); },
      then(res, rej) { return Promise.resolve(fail[t] ? { data: null, error: { message: fail[t] } } : { data: rows.filter((r) => q._f.every((f) => f(r))), error: null }).then(res, rej); } };
    return q;
  } };
}
const T = {
  brain_family_members: [],
  brain_family_patterns: [{ ...pat(), is_test: false }, { ...pat({ id: "t1" }), is_test: true }],
  brain_family_refusals: [],
  products: [{ code: "KK-0016", name: "Cuffed Knit Beanie Hat Navy" }, { code: "KK-0017", name: "Ribbed Slouchy Beanie Gray" }],
};
const L1 = await F.loadFamilyCreateContext(fake(T), { sku: "KK-1099", name: NEW.name, today: TODAY });
await check("loader: new beanie gets family patterns (is_test excluded) + sibling names", () => L1 && L1.family === "beanie" && L1.patterns.length === 1 && L1.sibling_titles.length === 2);
await check("loader: tables not applied -> null (title unchanged)", async () => (await F.loadFamilyCreateContext(fake(T, { brain_family_members: 'relation "brain_family_members" does not exist' }), { sku: "KK-1099", name: NEW.name, today: TODAY })) === null);
await check("loader: DNL sku -> null", async () => (await F.loadFamilyCreateContext(fake(T), { sku: "KK-0025", name: "Coin", today: TODAY })) === null);
await check("loader: excluded member -> null", async () => (await F.loadFamilyCreateContext(fake({ ...T, brain_family_members: [{ sku: "KK-1099", family_key: "beanie", role: "excluded" }] }), { sku: "KK-1099", name: NEW.name, today: TODAY })) === null);
await check("loader: unknown type -> null", async () => (await F.loadFamilyCreateContext(fake(T), { sku: "KK-1201", name: "Phone Stand", today: TODAY })) === null);

// ---- static wiring
await check("wiring: plan 28 builder left untouched (import lock holds)", () => !/familyListingLearning/.test(BLD));
await check("wiring: safe-act preview / confirm / publish pass familyCreate (3 sites)", () => (ACT.match(/applyFamilyCreateTitle\(built, \{\n\s+product,\n\s+ctx: await loadFamilyCreateContext\(service/g) ?? []).length === 3);
await check("wiring: no publish / eBay call in the module", () => !/fetch\(|callEbay|publish_offer|ebay-api|createOffer/i.test(SRC));
await check("module: no Deno, node:, or network imports", () => !/from "node:|Deno\.|from "https?:/.test(SRC));
await check("module: no price / ads / offer lever", () => !/ebay_price|best_offer|promoted|ad_rate/i.test(SRC));

for (const r of results) console.log(r);
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
