#!/usr/bin/env node
// KK Brain plan 60 phase 2 -- label service picker + label cost view source-scan self-test.
// Run: node scripts/brain/60-ebay-label-cost-cut-p2-selftest.mjs
// Pure: imports _shared/labelServicePick.ts; reads the migration as text. No network, no DB.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const MIG = join(ROOT, "supabase", "migrations");
const rd = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const T = await import(pathToFileURL(join(FN, "_shared", "labelServicePick.ts")).href);
const MOD = rd(join(FN, "_shared", "labelServicePick.ts"));
const VIEW = rd(join(MIG, "20270245_v_brain_label_cost.sql"));
const code = (s) => s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const SQL = code(VIEW);

let failed = 0, passed = 0;
function check(name, fn) {
  try { if (fn() === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + " -- " + (e && e.message)); }
}
const P = T.pickLabelService;
const flat = { confirmedFlat: ["KK-0018"] };

// --- refusals
check("null weight refuses", () => { const r = P({ sku: "KK-0018", weight_g: null, price_cents: 899 }, flat); return r.verdict === "refuse" && r.service === null && /weight/.test(r.reason); });
check("zero / junk weight refuses", () => P({ sku: "KK-0018", weight_g: 0 }, flat).verdict === "refuse" && P({ sku: "KK-0018", weight_g: "abc" }, flat).verdict === "refuse");
check("frozen adult coin KK-0025 refuses even at 38 g flat", () => { const r = P({ sku: "KK-0025", weight_g: 38, price_cents: 999 }, { confirmedFlat: ["KK-0025"] }); return r.verdict === "refuse" && /frozen/.test(r.reason); });
check("frozen adult pack refuses; sellable coin is not frozen", () => P({ sku: "KK-0034B", weight_g: 30, price_cents: 999 }).verdict === "refuse" && P({ sku: "KK-0067", weight_g: 60, price_cents: 1299 }).reason !== "frozen coin");
check("do-not-list refuses", () => P({ sku: "KK-0025", weight_g: 30, price_cents: 999, ebay_do_not_list: true }, { confirmedFlat: ["KK-0025"] }).verdict === "refuse");
check("backorder refuses", () => P({ sku: "KK-0018", weight_g: 5, price_cents: 899, site_only_backorder: true }, flat).verdict === "refuse");
check("missing sku refuses", () => P({ weight_g: 10 }).verdict === "refuse");

// --- tiers
check("38 g confirmed flat <= $20 => envelope with saving", () => { const r = P({ sku: "KK-0018", weight_g: 38, price_cents: 899, avg_label_cents: 552 }, flat); return r.verdict === "switch" && r.service === "eBay Standard Envelope" && r.tier === "36-85" && r.saving_per_order_cents === 445; });
check("210 g => keep Ground Advantage, saving 0", () => { const r = P({ sku: "KK-0018", weight_g: 210, price_cents: 899, avg_label_cents: 611 }, flat); return r.verdict === "keep" && r.service === "USPS Ground Advantage" && r.tier === "114-210" && r.saving_per_order_cents === 0; });
check("38 g likely flat but unconfirmed => needs_check, no envelope", () => { const r = P({ sku: "KK-0019", weight_g: 7, price_cents: 899 }); return r.verdict === "needs_check" && r.service === "USPS Ground Advantage"; });
check("default confirmed-flat list is empty (thickness not measured)", () => T.CONFIRMED_FLAT_SKUS.length === 0 && P({ sku: "KK-0018", weight_g: 5, price_cents: 899 }).verdict !== "switch");
check("38 g not flat => keep Ground", () => P({ sku: "KK-0023", weight_g: 38, price_cents: 1299 }).verdict === "keep");
check("price over $20 blocks envelope", () => P({ sku: "KK-0018", weight_g: 10, price_cents: 2001 }, flat).verdict === "keep");
check("tier edges 35/36/85/86/113/114/210/211", () => ["<=35","36-85","36-85","86-113","86-113","114-210","114-210",">210"].join() === [35,36,85,86,113,114,210,211].map(T.weightTier).join());
check("only phase-1 confirmed services are ever picked", () => { const ins = [10, 38, 85, 86, 150, 210, 500].flatMap((w) => [P({ sku: "KK-0018", weight_g: w, price_cents: 899 }, flat), P({ sku: "KK-0099", weight_g: w, price_cents: 899 })]); return ins.every((r) => r.service === null || T.CONFIRMED_SERVICES.includes(r.service)); });
check("never buys a label", () => P({ sku: "KK-0018", weight_g: 5, price_cents: 899 }, flat).buys_label === false);

// --- module purity
check("module has no IO / imports / fetch", () => !/\bimport\b|fetch\(|Deno\.|createClient|\.from\(|node:/.test(MOD));

// --- view source scan
check("view is security_invoker", () => /CREATE OR REPLACE VIEW public\.v_brain_label_cost\s+WITH \(security_invoker = true\)/.test(SQL));
check("view revokes PUBLIC and anon", () => /REVOKE ALL ON TABLE public\.v_brain_label_cost FROM PUBLIC, anon/.test(SQL));
check("view grants SELECT to service_role", () => /GRANT SELECT ON TABLE public\.v_brain_label_cost TO service_role/.test(SQL));
check("view never grants anon", () => !/GRANT[^;]*TO[^;]*\banon\b/.test(SQL));
check("view has required columns", () => ["ebay_orders", "labels_paid", "avg_label_cents", "product_weight_g", "service_mix", "light_tier", "saving_per_order_cents", "cheapest_eligible_service"].every((c) => SQL.includes(c)));
check("view light tier is <= 85 g", () => /weight_g <= 85/.test(SQL));
check("view blocks do-not-list, backorder, frozen coins", () => /ebay_do_not_list/.test(SQL) && /site_only_backorder/.test(SQL) && /'KK-0025', 'KK-0034', 'KK-0034B', 'KK-0054'/.test(SQL));
check("view envelope only <= $20 at $1.07", () => /item_price_cents <= 2000/.test(SQL) && /THEN 107/.test(SQL));
check("view is read-only (no DML / DDL beyond view)", () => !/\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE)\b/i.test(SQL));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
