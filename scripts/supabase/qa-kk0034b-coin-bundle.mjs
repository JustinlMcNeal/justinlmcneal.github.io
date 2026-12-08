#!/usr/bin/env node
/**
 * End-to-end QA checklist for KK-0034B marketplace coin bundle soft launch.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
  if (!m) continue;
  const val = m[2].replace(/^["']|["']$/g, "").trim();
  if (val && (!process.env[m[1]] || !String(process.env[m[1]]).trim())) process.env[m[1]] = val;
}
if (!process.env.SUPABASE_DB_PASSWORD) process.env.SUPABASE_DB_PASSWORD = process.env.PGPASSWORD;

const errors = [];
const notes = [];
const c = await connectPgClient();
try {
  const products = await c.query(`
    SELECT code, is_active, price::float8 AS price, ebay_status, ebay_listing_id, ebay_sku
    FROM products WHERE code IN ('KK-0034','KK-0025','KK-0034B')
    ORDER BY code`);
  const by = Object.fromEntries(products.rows.map((r) => [r.code, r]));

  if (!by["KK-0034"]?.is_active) errors.push("KK-0034 should be website-active");
  if (!by["KK-0025"]?.is_active) errors.push("KK-0025 should be website-active");
  if (by["KK-0034B"]?.is_active !== false) errors.push("KK-0034B must be inactive on website");
  if (Number(by["KK-0034B"]?.price) !== 17.99) errors.push("Bundle price should be 17.99");

  if (by["KK-0034B"]?.ebay_status !== "active" || !by["KK-0034B"]?.ebay_listing_id) {
    errors.push("KK-0034B eBay listing not active");
  } else {
    notes.push(`eBay live listing ${by["KK-0034B"].ebay_listing_id}`);
  }

  const rules = await c.query(`
    SELECT count(*)::int AS n
    FROM inventory_bundle_rules r
    JOIN product_variants bv ON bv.id = r.bundle_variant_id
    WHERE bv.sku = 'KK-0034B' AND r.is_active AND r.rule_type = 'virtual_bundle'`);
  if (rules.rows[0].n !== 2) errors.push(`Expected 2 active BOM rules, got ${rules.rows[0].n}`);

  const live = await c.query(`
    SELECT public.is_bundle_live_deduction_enabled(
      (SELECT id FROM product_variants WHERE sku='KK-0034B' LIMIT 1)
    ) AS enabled`);
  if (!live.rows[0].enabled) errors.push("Live virtual deduction not enabled");

  const sim = await c.query(`
    SELECT public.simulate_virtual_bundle_order(
      (SELECT id FROM product_variants WHERE sku='KK-0034B' LIMIT 1), 1
    ) AS r`);
  if (sim.rows[0].r?.can_fulfill_virtual !== true) errors.push("Simulate sale cannot fulfill");

  const drafts = await c.query(`
    SELECT seller_sku, variation_role, draft_status, parent_seller_sku
    FROM amazon_listing_drafts
    WHERE seller_sku IN ('KK-0034-PARENT','KK-0034-BRONZE','KK-0025-SILVER','KK-0034B')
      AND draft_status <> 'archived'
    ORDER BY seller_sku`);
  const skus = new Set(drafts.rows.map((r) => r.seller_sku));
  for (const sku of ["KK-0034-PARENT", "KK-0034-BRONZE", "KK-0025-SILVER", "KK-0034B"]) {
    if (!skus.has(sku)) errors.push(`Missing Amazon draft ${sku}`);
  }
  const parent = drafts.rows.find((r) => r.seller_sku === "KK-0034-PARENT");
  const silver = drafts.rows.find((r) => r.seller_sku === "KK-0025-SILVER");
  if (parent?.variation_role !== "parent") errors.push("Parent draft role wrong");
  if (silver?.parent_seller_sku !== "KK-0034-PARENT") errors.push("Silver child not linked to KK-0034-PARENT");
  notes.push(`Amazon drafts ready (${drafts.rows.length}); submit from Amazon admin after attribute review`);

  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
  });
  const catalog = await sb.from("products").select("code").eq("is_active", true).eq("code", "KK-0034B");
  if ((catalog.data || []).length) errors.push("Storefront active query returned bundle");

  const stock = await c.query(`
    SELECT p.code, v.stock
    FROM product_variants v
    JOIN products p ON p.id = v.product_id
    WHERE p.code IN ('KK-0034','KK-0025') AND v.is_active`);
  const bronze = Number(stock.rows.find((r) => r.code === "KK-0034")?.stock) || 0;
  const silverQty = Number(stock.rows.find((r) => r.code === "KK-0025")?.stock) || 0;
  notes.push(`Set capacity=${Math.min(bronze, silverQty)}; soft-launch qty=2`);

  console.log(JSON.stringify({ ok: errors.length === 0, errors, notes, products: by, amazon_drafts: drafts.rows }, null, 2));
} finally {
  await c.end();
}

if (errors.length) process.exit(1);
console.log("QA_PASSED");
