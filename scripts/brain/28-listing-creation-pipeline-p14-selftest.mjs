#!/usr/bin/env node
// KK Brain listing creation pipeline -- phase 14 fix self-test (2026-12-13): listing description + variation listings.
// Run: node scripts/brain/28-listing-creation-pipeline-p14-selftest.mjs
// Imports the pure draft builder (Node 24 type stripping) and reads the brain-safe-act source as text. No network.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const SA = readFileSync(join(FN, "brain-safe-act", "index.ts"), "utf8").replace(/\r\n/g, "\n");
const D = await import(pathToFileURL(join(FN, "_shared", "brainListingCreateDraft.ts")).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

const product = { id: "p1", code: "KK-0014", name: "Crocodile <Chain> Bracelet", unit_cost: 3.16, weight_g: 50, ebay_do_not_list: false, primary_image_url: "https://x/1.webp" };
const sections = [
  { section: "care", content: "Wipe clean", position: 0 },
  { section: "description", content: "Second feature", position: 1 },
  { section: "description", content: "First feature", position: 0 },
  { section: "sizing", content: "Material: Titanium Steel", position: 0 },
  { section: "other", content: "ignored", position: 0 },
];

// Description
const html = D.buildListingDescription(product, sections, ["Gold", "Black"]);
check("description is non-empty and <= 4000", () => html.length > 0 && html.length <= D.EBAY_DESCRIPTION_MAX);
check("description escapes HTML in the title", () => html.includes("Crocodile &lt;Chain&gt; Bracelet") && !html.includes("<Chain>"));
check("features in position order", () => html.indexOf("First feature") < html.indexOf("Second feature"));
check("details, care, condition New, shipping note", () => /Material/.test(html) && /Titanium Steel/.test(html) && /Wipe clean/.test(html) && /<h3>Condition<\/h3><p>New\.<\/p>/.test(html) && /Ships from the United States/.test(html));
check("unknown sections are ignored", () => !html.includes("ignored"));
check("colors listed for variation listings", () => /Available colors<\/h3><p>Gold, Black\./.test(html));
check("no sections still gives a description", () => D.buildListingDescription({ name: "Belt" }, [], null).includes("<h2>Belt</h2>"));
check("long sections are capped at EBAY_DESCRIPTION_MAX (24000 since the 2026-12-23 Karry Kraze theme) without a cut tag", () => { const h = D.buildListingDescription(product, Array.from({ length: 400 }, (_, i) => ({ section: "description", content: "x".repeat(40) + i, position: i }))); return h.length <= D.EBAY_DESCRIPTION_MAX && D.EBAY_DESCRIPTION_MAX === 24000 && /<\/div>\s*$/.test(h); });

// buildListingDraft uses it when products has no description
const policy = { allowed: true, blocks: [], warns: [] };
const built = D.buildListingDraft({ product, variant: { id: "v1", unit_cost_override_cents: 523 }, sections, priceCents: 1999, policy, backorderBlocked: false });
check("draft description comes from sections when products has none", () => built.ok && built.draft.description.includes("First feature"));
const built2 = D.buildListingDraft({ product: { ...product, description: "Own text" }, variant: null, sections, priceCents: 1999, policy, backorderBlocked: false });
check("products.description wins when present", () => built2.ok && built2.draft.description === "Own text");

// Variation planning
const variants = [
  { id: "g", option_name: "Color", option_value: "Gold", unit_cost_override_cents: 523, preview_image_url: "https://x/g.webp", qty: 2 },
  { id: "b", option_name: "Color", option_value: "Black", unit_cost_override_cents: 492, preview_image_url: "https://x/b.webp", qty: 2 },
  { id: "s", option_name: "Color", option_value: "Silver", unit_cost_override_cents: 496, preview_image_url: "https://x/s.webp", qty: 0 },
];
const plan = D.planGroupVariants("KK-0014", variants, [{ url: "https://x/g2.webp", variant_id: "g", position: 1 }, { url: "https://x/p.webp", variant_id: null }]);
check("plan ok with two stocked variants", () => plan.ok && plan.refusal === null);
check("qty 0 variant left out (Silver)", () => plan.included.length === 2 && plan.excluded.length === 1 && plan.excluded[0].value === "Silver" && plan.excluded[0].reason === "no_stock");
check("SKU convention <code>-<COLOR6>, key <code>-GROUP", () => plan.included[0].sku === "KK-0014-GOLD" && plan.included[1].sku === "KK-0014-BLACK" && plan.group_key === "KK-0014-GROUP");
check("varies by the option name (Color)", () => plan.aspect === "Color");
check("variant photos: its preview then its own gallery rows only", () => JSON.stringify(plan.included[0].images) === JSON.stringify(["https://x/g.webp", "https://x/g2.webp"]) && JSON.stringify(plan.included[1].images) === JSON.stringify(["https://x/b.webp"]));
check("fewer than two stocked variants refuses", () => D.planGroupVariants("KK-1", [variants[0], variants[2]]).refusal === "group_too_few_variants");
check("SKU collision refuses", () => D.planGroupVariants("KK-1", [{ id: "a", option_value: "Rose Gold", qty: 1 }, { id: "b", option_value: "Rose-Golden", qty: 1 }]).refusal === "group_sku_collision");
check("mixed option names refuse", () => D.planGroupVariants("KK-1", [{ id: "a", option_name: "Color", option_value: "A", qty: 1 }, { id: "b", option_name: "Size", option_value: "B", qty: 1 }]).refusal === "group_option_mismatch");
check("floor variant is the highest landed cost", () => D.pickFloorVariant(product, variants).id === "g");

// brain-safe-act wiring (source checks)
check("preview accepts group: true and dedupes per product group", () => /const wantGroup = b\.group === true;/.test(SA) && /`\$\{productId\}-group`/.test(SA));
check("confirm group path: create_item per variant, create_item_group, create_group_offer", () => /action: "create_item_group"/.test(SA) && /action: "create_group_offer"/.test(SA) && /aspectsImageVariesBy: \[gp\.aspect\]/.test(SA));
check("confirm route create_group logged with group key and variants", () => /isGroup \? "create_group" : "create"/.test(SA) && /group_key: groupPlan\.group_key/.test(SA));
check("publish group uses publish_group (publishByInventoryItemGroup) with variant quantities", () => /action: "publish_group",\s*inventoryItemGroupKey: groupKey,/.test(SA) && /variantQuantities,/.test(SA));
check("single publish puts the description on the item first (update_item)", () => /action: "update_item",\s*sku,\s*product: \{ description: built\.draft\.description, aspects: (\{ \.\.\.)?buildListingAspects\(/ /* brain/63 p3: autofill aspects merged */.test(SA));
check("undo discards the group (discard_draft with inventoryItemGroupKey)", () => /after\?\.route === "create_group" && typeof after\.group_key === "string"/.test(SA) && /inventoryItemGroupKey: after\.group_key/.test(SA));
check("sections are read for confirm, preview and publish", () => (SA.match(/await loadListingSections\(service, productId\)/g) || []).length === 3);
check("still never withdraw / delete_item / end in listing_create code", () => { const i = SA.indexOf("const LISTING_CREATE_CONFIRM_MODE"); const j = SA.indexOf("function handleListingCreatePublish"); const k = SA.indexOf("\n// ----", j + 10); const body = SA.slice(i, k > 0 ? k : undefined).replace(/LISTING_CREATE_PUBLISH_UNDO_NOTE|"Undo after publish[^"]*"/g, ""); return !/action:\s*"(withdraw|withdraw_group|delete_item|delete_offer|end_item)"/.test(body); });

// Item specifics
const belt = D.buildListingAspects({ name: "Noir Bloom Belt" }, [{ section: "sizing", content: "One size fits most with adjustable holes" }, { section: "description", content: "Crafted from durable faux leather" }], "Noir");
check("belt specifics: Brand Unbranded, Color Black (Noir), Size One Size, Material Faux Leather, Type Belt", () => JSON.stringify(belt) === JSON.stringify({ Brand: ["Unbranded"], Color: ["Black"], Size: ["One Size"], Material: ["Faux Leather"], Type: ["Belt"] }));
const brace = D.buildListingAspects({ name: "Titanium Steel Crocodile Chain Bracelet" }, [{ section: "sizing", content: "Material: Titanium Steel" }], null);
check("bracelet specifics: Material from sizing, Type Bracelet, Style Chain, no Color on the group", () => brace.Material[0] === "Titanium Steel" && brace.Type[0] === "Bracelet" && brace.Style[0] === "Chain" && !brace.Color);
check("standard colors kept as eBay names", () => D.normalizeEbayColor("gold") === "Gold" && D.normalizeEbayColor("Navy") === "Navy");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);