#!/usr/bin/env node
// KK Brain listing creation pipeline -- draft builder self-test (brain/28-listing-creation-pipeline phase 6).
// Run: node scripts/brain/28-listing-creation-pipeline-p6-selftest.mjs
// Imports the pure module _shared/brainListingCreateDraft.ts (Node 24 type stripping). No network. Exits 1 on failure.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FILE = join(ROOT, "supabase", "functions", "_shared", "brainListingCreateDraft.ts");
const RAW = readFileSync(FILE, "utf8");
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const SRC = strip(RAW);
const D = await import(pathToFileURL(FILE).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

// Source locks
check("no node: / URL / Deno / fetch", () => !/node:|https?:\/\/|\bDeno\b|\bfetch\s*\(/.test(SRC));
check("imports only brainPriceFloor + type brainPolicy", () => {
  const imps = SRC.match(/^\s*import[^\n]*$/gm) || [];
  return imps.length > 0 && imps.every((l) => /"\.\/brainPriceFloor\.ts"/.test(l) || /"\.\/ebayDescriptionTheme\.ts"/.test(l) || /^\s*import type .*"\.\/brainPolicy\.ts"/.test(l));
});
check("calls evaluatePriceFloor", () => /evaluatePriceFloor\s*\(/.test(SRC));
check("no backorder guard import", () => !/siteBackorderGuard/.test(SRC));
check("no do-not-list helper", () => !/ebayDoNotList|loadEbayDoNotListProductIds|isEbayDoNotListProductCode/.test(RAW));
check("no fee constants pasted", () => !/0\.1325|\b0\.40?\b|EBAY_FVF_RATE|EBAY_FIXED_FEE_USD/.test(SRC));
check("no eBay actions / policy env", () => !/create_item|create_offer|publish\b|discard_draft|withdraw|EBAY_FULFILLMENT_POLICY_ID|Deno\.env/.test(SRC));
check("no supabase writes", () => !/\.insert\s*\(|\.update\s*\(|\.upsert\s*\(|\.rpc\s*\(|\.from\s*\(/.test(SRC));
check("no windowFor", () => !/windowFor/.test(SRC));
check("theme + lever", () => D.LISTING_CREATE_THEME === "listing_create" && D.LISTING_CREATE_LEVER === "relaunch");

const POLICY_OK = { allowed: true, blocks: [], warns: [], refusal: null };
const base = (o = {}) => ({
  product: { id: "p1", code: "KK-0067", name: "Elephant coin", unit_cost: 1.5, weight_g: 30, ebay_do_not_list: false,
    primary_image_url: "P.jpg", catalog_image_url: "C.jpg" },
  variant: null,
  gallery: [{ url: "G2.jpg", is_active: true, sort_order: 2 }, { url: "G1.jpg", is_active: true, sort_order: 1 }, { url: "GX.jpg", is_active: false, sort_order: 0 }],
  bundleRules: [],
  priceCents: 1499,
  policy: POLICY_OK,
  backorderBlocked: false,
  ...o,
});
const has = (r, why) => r.refused && !r.ok && r.draft === null && r.refusals.includes(why);

check("happy path builds draft", () => { const r = D.buildListingDraft(base()); return r.ok && !r.refused && r.draft && r.draft.code === "KK-0067" && r.draft.price === 14.99 && r.floor && !r.floor.refused; });
check("missing code refuses", () => has(D.buildListingDraft(base({ product: { ...base().product, code: "  " } })), "missing_code"));
check("missing landed cost refuses", () => has(D.buildListingDraft(base({ product: { ...base().product, unit_cost: null } })), "missing_landed_cost"));
check("variant override cents wins", () => { const r = D.buildListingDraft(base({ variant: { id: "v1", unit_cost_override_cents: 250 } })); return r.ok && r.draft.landed === 2.5 && r.draft.variant_id === "v1"; });
check("override null falls back to product CPI", () => D.resolveLandedCost({ unit_cost: 1.5, weight_g: 0 }, { unit_cost_override_cents: null }) === 1.5);
check("neither cost -> null", () => D.resolveLandedCost({ unit_cost: null }, null) === null);
check("refused floor blocks draft (negative profit)", () => { const r = D.buildListingDraft(base({ priceCents: 199 })); return has(r, "floor_refused") && r.floor.refused; });
check("refused floor blocks draft (no price)", () => has(D.buildListingDraft(base({ priceCents: null })), "floor_refused"));
check("do-not-list true refuses", () => has(D.buildListingDraft(base({ product: { ...base().product, ebay_do_not_list: true } })), "do_not_list"));
check("do-not-list null refuses", () => has(D.buildListingDraft(base({ product: { ...base().product, ebay_do_not_list: null } })), "do_not_list"));
check("do-not-list missing refuses", () => { const p = { ...base().product }; delete p.ebay_do_not_list; return has(D.buildListingDraft(base({ product: p })), "do_not_list"); });
check("policy block refuses", () => has(D.buildListingDraft(base({ policy: { allowed: false, blocks: [{ rule_id: "x", propose: "no" }], warns: [], refusal: "x" } })), "policy_blocked"));
check("policy missing refuses", () => has(D.buildListingDraft(base({ policy: null })), "policy_unreadable"));
check("policy warn passes with note", () => { const r = D.buildListingDraft(base({ policy: { allowed: true, blocks: [], warns: [{ propose: "Review x" }], refusal: null } })); return r.ok && r.policyWarns[0] === "Review x"; });
check("backorderBlocked true refuses", () => has(D.buildListingDraft(base({ backorderBlocked: true })), "backorder_blocked"));
check("backorderBlocked missing refuses", () => has(D.buildListingDraft(base({ backorderBlocked: undefined })), "backorder_blocked"));
check("image order primary, catalog, gallery sorted, inactive skipped", () => JSON.stringify(D.buildListingDraft(base()).draft.images) === JSON.stringify(["P.jpg", "C.jpg", "G1.jpg", "G2.jpg"]));
check("dupe images collapse", () => D.orderDraftImages({ primary_image_url: "A", catalog_image_url: "A" }, [{ url: "A" }]).length === 1);
check("zero images refuses", () => has(D.buildListingDraft(base({ product: { ...base().product, primary_image_url: null, catalog_image_url: null }, gallery: [] })), "no_images"));
check("zero virtual_bundle rows -> single SKU", () => { const r = D.buildListingDraft(base({ bundleRules: [{ bundle_variant_id: "b1", component_qty: 2, rule_type: "physical_bundle" }] })); return r.ok && r.draft.single_sku && r.draft.bundle_variants.length === 0; });
check("virtual_bundle rows attach", () => { const r = D.buildListingDraft(base({ bundleRules: [{ bundle_variant_id: "b1", component_variant_id: "c1", component_qty: 2, rule_type: "virtual_bundle" }, { bundle_variant_id: "b2", component_qty: 3, rule_type: "virtual_bundle", is_active: false }] })); return r.ok && !r.draft.single_sku && r.draft.bundle_variants.length === 1 && r.draft.bundle_variants[0].component_qty === 2; });
check("adult coin KK-0025 flagged refuses", () => has(D.buildListingDraft(base({ product: { ...base().product, code: "KK-0025", ebay_do_not_list: true } })), "do_not_list"));
check("null product refuses", () => { const r = D.buildListingDraft({ product: null, policy: POLICY_OK, backorderBlocked: false, priceCents: 1499 }); return r.refused && r.draft === null; });

console.log("\n" + passed + " passed, " + failed + " failed");
process.exitCode = failed ? 1 : 0;
