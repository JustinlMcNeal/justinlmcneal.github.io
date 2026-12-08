#!/usr/bin/env node
/**
 * Create KK-0034B Funny Heads or Tails Bronze+Silver marketplace-only virtual bundle.
 *
 * - Product is_active = false (hidden from website)
 * - Single default variant
 * - inventory_bundle_rules: 1× Bronze (KK-0034) + 1× Silver (KK-0025)
 * - Copies catalog images from components for interim gallery
 *
 * Usage: node scripts/supabase/setup-kk0034b-coin-bundle.mjs
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
  if (!m) continue;
  const val = m[2].replace(/^["']|["']$/g, "").trim();
  if (val && (!process.env[m[1]] || !String(process.env[m[1]]).trim())) process.env[m[1]] = val;
}
if (!process.env.SUPABASE_DB_PASSWORD) process.env.SUPABASE_DB_PASSWORD = process.env.PGPASSWORD;

const BUNDLE_CODE = "KK-0034B";
const BUNDLE_PRICE = 17.99;
const BUNDLE_WEIGHT_G = 70;
const BUNDLE_UNIT_COST = 1.24;

const client = await connectPgClient();

try {
  await client.query("BEGIN");

  const components = await client.query(`
    SELECT p.id AS product_id, p.code, p.name, p.category_id, p.catalog_image_url, p.primary_image_url,
           v.id AS variant_id, v.option_value, v.stock, v.preview_image_url
    FROM products p
    JOIN product_variants v ON v.product_id = p.id AND v.is_active = true
    WHERE p.code IN ('KK-0034', 'KK-0025')
    ORDER BY p.code
  `);

  const bronze = components.rows.find((r) => r.code === "KK-0034");
  const silver = components.rows.find((r) => r.code === "KK-0025");
  if (!bronze || !silver) {
    throw new Error("Missing KK-0034 (Bronze) or KK-0025 (Silver) product/variant");
  }

  const existing = await client.query(`SELECT id, code, is_active FROM products WHERE code = $1`, [BUNDLE_CODE]);
  let productId = existing.rows[0]?.id || null;

  if (!productId) {
    const inserted = await client.query(
      `
      INSERT INTO products (
        code, name, slug, category_id, price, weight_g, unit_cost,
        catalog_image_url, primary_image_url, is_active, ebay_status
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, false, 'not_listed'
      )
      RETURNING id
    `,
      [
        BUNDLE_CODE,
        "Funny Heads or Tails Challenge Coin Bundle — Bronze & Silver",
        "funny-heads-or-tails-challenge-coin-bundle-bronze-silver",
        bronze.category_id,
        BUNDLE_PRICE,
        BUNDLE_WEIGHT_G,
        BUNDLE_UNIT_COST,
        bronze.catalog_image_url || bronze.primary_image_url,
        bronze.primary_image_url || bronze.catalog_image_url,
      ],
    );
    productId = inserted.rows[0].id;
    console.log("Created product", BUNDLE_CODE, productId);
  } else {
    await client.query(
      `
      UPDATE products SET
        name = $2,
        slug = $3,
        category_id = $4,
        price = $5,
        weight_g = $6,
        unit_cost = $7,
        catalog_image_url = COALESCE(catalog_image_url, $8),
        primary_image_url = COALESCE(primary_image_url, $9),
        is_active = false,
        updated_at = now()
      WHERE id = $1
    `,
      [
        productId,
        "Funny Heads or Tails Challenge Coin Bundle — Bronze & Silver",
        "funny-heads-or-tails-challenge-coin-bundle-bronze-silver",
        bronze.category_id,
        BUNDLE_PRICE,
        BUNDLE_WEIGHT_G,
        BUNDLE_UNIT_COST,
        bronze.catalog_image_url || bronze.primary_image_url,
        bronze.primary_image_url || bronze.catalog_image_url,
      ],
    );
    console.log("Updated product", BUNDLE_CODE, productId);
  }

  let variant = await client.query(
    `SELECT id FROM product_variants WHERE product_id = $1 AND is_active = true ORDER BY sort_order LIMIT 1`,
    [productId],
  );
  let bundleVariantId = variant.rows[0]?.id || null;

  if (!bundleVariantId) {
    const vIns = await client.query(
      `
      INSERT INTO product_variants (
        product_id, option_name, option_value,
        title, sku, stock, preview_image_url, sort_order, is_active, is_default, option_values
      ) VALUES (
        $1, 'Bundle', 'Bronze & Silver',
        'Bronze & Silver Set', $2, 0, $3, 0, true, true,
        $4::jsonb
      )
      RETURNING id
    `,
      [
        productId,
        BUNDLE_CODE,
        bronze.preview_image_url || bronze.primary_image_url,
        JSON.stringify({ Bundle: "Bronze & Silver" }),
      ],
    );
    bundleVariantId = vIns.rows[0].id;
    console.log("Created bundle variant", bundleVariantId);
  } else {
    await client.query(
      `
      UPDATE product_variants SET
        option_name = 'Bundle',
        option_value = 'Bronze & Silver',
        title = 'Bronze & Silver Set',
        sku = $2,
        preview_image_url = COALESCE(preview_image_url, $3),
        is_default = true,
        option_values = $4::jsonb,
        updated_at = now()
      WHERE id = $1
    `,
      [
        bundleVariantId,
        BUNDLE_CODE,
        bronze.preview_image_url || bronze.primary_image_url,
        JSON.stringify({ Bundle: "Bronze & Silver" }),
      ],
    );
    console.log("Updated bundle variant", bundleVariantId);
  }

  // Gallery: bronze main + silver main (interim until dedicated set photos)
  const galleryUrls = [
    bronze.primary_image_url || bronze.catalog_image_url,
    silver.primary_image_url || silver.catalog_image_url,
    bronze.catalog_image_url,
    silver.catalog_image_url,
  ].filter(Boolean);

  const existingGallery = await client.query(
    `SELECT count(*)::int AS n FROM product_gallery_images WHERE product_id = $1`,
    [productId],
  );
  if ((existingGallery.rows[0]?.n || 0) === 0) {
    let pos = 0;
    for (const url of [...new Set(galleryUrls)]) {
      await client.query(
        `
        INSERT INTO product_gallery_images (product_id, url, position, is_active)
        VALUES ($1, $2, $3, true)
      `,
        [productId, url, pos++],
      );
    }
    console.log("Inserted gallery images", pos);
  }

  // Virtual BOM rules (direct insert — operator script, postgres role)
  for (const [component, label] of [
    [bronze, "Bronze"],
    [silver, "Silver"],
  ]) {
    await client.query(
      `
      INSERT INTO inventory_bundle_rules (
        bundle_variant_id, component_variant_id, component_qty,
        rule_type, is_active, notes
      ) VALUES ($1, $2, 1, 'virtual_bundle', true, $3)
      ON CONFLICT ON CONSTRAINT inventory_bundle_rules_unique_component
      DO UPDATE SET
        component_qty = EXCLUDED.component_qty,
        rule_type = EXCLUDED.rule_type,
        is_active = true,
        notes = EXCLUDED.notes,
        updated_at = now()
    `,
      [
        bundleVariantId,
        component.variant_id,
        `KK-0034B virtual component: 1× ${label} (${component.code})`,
      ],
    );
  }
  console.log("Upserted virtual bundle rules → Bronze + Silver");

  // Bundle live flags table if present
  const settingsTable = await client.query(`
    SELECT to_regclass('public.inventory_bundle_variant_settings') AS reg
  `);
  if (settingsTable.rows[0]?.reg) {
    await client.query(
      `
      INSERT INTO inventory_bundle_variant_settings (
        bundle_variant_id, is_virtual_enabled, mode
      ) VALUES ($1, true, 'shadow')
      ON CONFLICT (bundle_variant_id) DO UPDATE SET
        is_virtual_enabled = true,
        updated_at = now()
    `,
      [bundleVariantId],
    );
    console.log("Ensured bundle variant settings (shadow + virtual enabled)");
  }

  await client.query("COMMIT");

  const setCapacity = Math.min(Number(bronze.stock) || 0, Number(silver.stock) || 0);
  console.log(
    JSON.stringify(
      {
        ok: true,
        product_id: productId,
        variant_id: bundleVariantId,
        code: BUNDLE_CODE,
        price: BUNDLE_PRICE,
        is_active: false,
        bronze_stock: bronze.stock,
        silver_stock: silver.stock,
        set_capacity: setCapacity,
        soft_launch_qty: Math.min(2, setCapacity),
      },
      null,
      2,
    ),
  );
} catch (err) {
  await client.query("ROLLBACK");
  console.error(err);
  process.exitCode = 1;
} finally {
  await client.end();
}
