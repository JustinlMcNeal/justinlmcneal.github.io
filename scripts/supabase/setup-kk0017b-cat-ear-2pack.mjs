#!/usr/bin/env node
/**
 * Create KK-0017B Cat Ear Beanie 2-Pack (marketplace-only virtual bundle).
 *
 * STOCK.md (2026-12-05): only Grey can form a same-color 2-pack today.
 * BOM = 2× KK-0017 Grey. Parent on-hand stays 0; qty = floor(Grey avail / 2).
 *
 * - Product is_active = false (hidden from website)
 * - Price locked at $24.99 (docs/plans/ebay/01-bundles)
 *
 * Usage: node scripts/supabase/setup-kk0017b-cat-ear-2pack.mjs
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
  if (val && (!process.env[m[1]] || !String(process.env[m[1]]).trim())) {
    process.env[m[1]] = val;
  }
}
if (!process.env.SUPABASE_DB_PASSWORD) {
  process.env.SUPABASE_DB_PASSWORD = process.env.PGPASSWORD;
}

const BUNDLE_CODE = "KK-0017B";
const BUNDLE_PRICE = 24.99;
const BUNDLE_WEIGHT_G = 420;
const BUNDLE_UNIT_COST = 2.6; // 2 × KK-0017 unit_cost
const COMPONENT_COLOR = "Grey";
const COMPONENT_QTY = 2;

const client = await connectPgClient();

try {
  await client.query("BEGIN");

  const components = await client.query(
    `
    SELECT p.id AS product_id, p.code, p.name, p.category_id, p.catalog_image_url, p.primary_image_url,
           p.unit_cost, p.weight_g,
           v.id AS variant_id, v.option_value, v.stock, v.preview_image_url,
           public.get_channel_sync_available_qty(v.id) AS avail
    FROM products p
    JOIN product_variants v ON v.product_id = p.id AND v.is_active = true
    WHERE p.code = 'KK-0017' AND v.option_value = $1
    LIMIT 1
  `,
    [COMPONENT_COLOR],
  );

  const grey = components.rows[0];
  if (!grey) throw new Error(`Missing KK-0017 variant: ${COMPONENT_COLOR}`);

  const existing = await client.query(
    `SELECT id, code, is_active FROM products WHERE code = $1`,
    [BUNDLE_CODE],
  );
  let productId = existing.rows[0]?.id || null;

  const preview =
    grey.preview_image_url || grey.primary_image_url || grey.catalog_image_url;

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
        "Cat Ear Beanie 2-Pack Grey",
        "cat-ear-beanie-2-pack-grey",
        grey.category_id,
        BUNDLE_PRICE,
        BUNDLE_WEIGHT_G,
        BUNDLE_UNIT_COST,
        preview,
        preview,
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
        "Cat Ear Beanie 2-Pack Grey",
        "cat-ear-beanie-2-pack-grey",
        grey.category_id,
        BUNDLE_PRICE,
        BUNDLE_WEIGHT_G,
        BUNDLE_UNIT_COST,
        preview,
        preview,
      ],
    );
    console.log("Updated product", BUNDLE_CODE, productId);
  }

  let variant = await client.query(
    `SELECT id FROM product_variants WHERE product_id = $1 AND sku = $2 LIMIT 1`,
    [productId, BUNDLE_CODE],
  );
  let bundleVariantId = variant.rows[0]?.id || null;

  if (!bundleVariantId) {
    variant = await client.query(
      `SELECT id FROM product_variants WHERE product_id = $1 AND is_active = true ORDER BY sort_order LIMIT 1`,
      [productId],
    );
    bundleVariantId = variant.rows[0]?.id || null;
  }

  if (!bundleVariantId) {
    const vIns = await client.query(
      `
      INSERT INTO product_variants (
        product_id, option_name, option_value,
        title, sku, stock, preview_image_url, sort_order, is_active, is_default, option_values
      ) VALUES (
        $1, 'Bundle', 'Grey 2-Pack',
        'Grey 2-Pack', $2, 0, $3, 0, true, true,
        $4::jsonb
      )
      RETURNING id
    `,
      [
        productId,
        BUNDLE_CODE,
        preview,
        JSON.stringify({ Bundle: "Grey 2-Pack", Color: "Grey" }),
      ],
    );
    bundleVariantId = vIns.rows[0].id;
    console.log("Created bundle variant", bundleVariantId);
  } else {
    await client.query(
      `
      UPDATE product_variants SET
        option_name = 'Bundle',
        option_value = 'Grey 2-Pack',
        title = 'Grey 2-Pack',
        sku = $2,
        stock = 0,
        preview_image_url = COALESCE(preview_image_url, $3),
        is_default = true,
        is_active = true,
        option_values = $4::jsonb,
        updated_at = now()
      WHERE id = $1
    `,
      [
        bundleVariantId,
        BUNDLE_CODE,
        preview,
        JSON.stringify({ Bundle: "Grey 2-Pack", Color: "Grey" }),
      ],
    );
    console.log("Updated bundle variant", bundleVariantId);
  }

  await client.query(
    `
    INSERT INTO inventory_bundle_rules (
      bundle_variant_id, component_variant_id, component_qty,
      rule_type, is_active, notes
    ) VALUES ($1, $2, $3, 'virtual_bundle', true, $4)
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
      grey.variant_id,
      COMPONENT_QTY,
      `KK-0017B Grey 2-pack: ${COMPONENT_QTY}× Grey (KK-0017)`,
    ],
  );
  console.log(`Upserted BOM ${BUNDLE_CODE} → ${COMPONENT_QTY}× Grey`);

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

  const galleryUrls = [
    preview,
    grey.primary_image_url,
    grey.catalog_image_url,
  ].filter(Boolean);

  const parentGallery = await client.query(
    `
    SELECT url FROM product_gallery_images
    WHERE product_id = $1 AND is_active
    ORDER BY position
    LIMIT 6
  `,
    [grey.product_id],
  );
  for (const row of parentGallery.rows) galleryUrls.push(row.url);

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

  await client.query("COMMIT");

  const avail = Number(grey.avail) || 0;
  const setCapacity = Math.floor(avail / COMPONENT_QTY);

  console.log(
    JSON.stringify(
      {
        ok: true,
        product_id: productId,
        variant_id: bundleVariantId,
        code: BUNDLE_CODE,
        price: BUNDLE_PRICE,
        is_active: false,
        grey_stock: grey.stock,
        grey_avail: avail,
        set_capacity: setCapacity,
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
