#!/usr/bin/env node
/**
 * Create KK-0016B Fuzzy Cat Ear Beanie same-color 2-pack (marketplace virtual bundle).
 *
 * - Product is_active = false (hidden from website)
 * - One bundle variant per sellable same-color pair (BOM: 2× that KK-0016 color)
 * - Price lock $24.99 (docs/plans/ebay/01-bundles)
 *
 * Usage: node scripts/supabase/setup-kk0016b-fuzzy-2pack.mjs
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

const BUNDLE_CODE = "KK-0016B";
const BUNDLE_PRICE = 24.99;
const BUNDLE_WEIGHT_G = 110; // 2 × 55
const BUNDLE_UNIT_COST = 1.44; // 2 × 0.72
const COMPONENT_QTY = 2;

/** Same-color packs with avail ≥ 2 per STOCK.md (2026-12-05). */
const COMBOS = [
  {
    sku: "KK-0016B-BLAWHI",
    componentSku: "KK-0016-BLAWHI",
    optionValue: "Black/White",
    title: "Black/White 2-Pack",
    sortOrder: 0,
    isDefault: true,
  },
  {
    sku: "KK-0016B-WHIPIN",
    componentSku: "KK-0016-WHIPIN",
    optionValue: "White/Pink",
    title: "White/Pink 2-Pack",
    sortOrder: 1,
    isDefault: false,
  },
  {
    sku: "KK-0016B-BLAGRN",
    componentSku: "KK-0016-BLAGRN",
    optionValue: "Black/Green",
    title: "Black/Green 2-Pack",
    sortOrder: 2,
    isDefault: false,
  },
];

const client = await connectPgClient();

try {
  await client.query("BEGIN");

  const components = await client.query(`
    SELECT p.id AS product_id, p.code, p.name, p.category_id, p.catalog_image_url, p.primary_image_url,
           p.unit_cost, p.weight_g,
           v.id AS variant_id, v.sku, v.option_value, v.stock, v.preview_image_url,
           public.get_channel_sync_available_qty(v.id) AS avail
    FROM products p
    JOIN product_variants v ON v.product_id = p.id AND v.is_active = true
    WHERE p.code = 'KK-0016'
    ORDER BY v.sort_order NULLS LAST, v.option_value
  `);

  const bySku = Object.fromEntries(
    components.rows.map((r) => [String(r.sku), r]),
  );
  for (const combo of COMBOS) {
    if (!bySku[combo.componentSku]) {
      throw new Error(`Missing KK-0016 variant SKU: ${combo.componentSku}`);
    }
  }

  const existing = await client.query(
    `SELECT id, code, is_active FROM products WHERE code = $1`,
    [BUNDLE_CODE],
  );
  let productId = existing.rows[0]?.id || null;
  const hero = bySku[COMBOS[0].componentSku];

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
        "Fuzzy Cat Ear Beanie 2-Pack",
        "fuzzy-cat-ear-beanie-2-pack",
        hero.category_id,
        BUNDLE_PRICE,
        BUNDLE_WEIGHT_G,
        BUNDLE_UNIT_COST,
        hero.preview_image_url || hero.primary_image_url,
        hero.preview_image_url || hero.primary_image_url,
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
        "Fuzzy Cat Ear Beanie 2-Pack",
        "fuzzy-cat-ear-beanie-2-pack",
        hero.category_id,
        BUNDLE_PRICE,
        BUNDLE_WEIGHT_G,
        BUNDLE_UNIT_COST,
        hero.preview_image_url || hero.primary_image_url,
        hero.preview_image_url || hero.primary_image_url,
      ],
    );
    console.log("Updated product", BUNDLE_CODE, productId);
  }

  const createdVariants = [];

  for (const combo of COMBOS) {
    const component = bySku[combo.componentSku];
    const preview =
      component.preview_image_url ||
      component.primary_image_url ||
      hero.preview_image_url;

    let variant = await client.query(
      `SELECT id FROM product_variants WHERE product_id = $1 AND sku = $2 LIMIT 1`,
      [productId, combo.sku],
    );
    let bundleVariantId = variant.rows[0]?.id || null;

    if (!bundleVariantId) {
      variant = await client.query(
        `SELECT id FROM product_variants
         WHERE product_id = $1 AND option_value = $2 LIMIT 1`,
        [productId, combo.optionValue],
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
          $1, 'Color', $2,
          $3, $4, 0, $5, $6, true, $7,
          $8::jsonb
        )
        RETURNING id
      `,
        [
          productId,
          combo.optionValue,
          combo.title,
          combo.sku,
          preview,
          combo.sortOrder,
          combo.isDefault,
          JSON.stringify({ Color: combo.optionValue }),
        ],
      );
      bundleVariantId = vIns.rows[0].id;
      console.log("Created bundle variant", combo.sku, bundleVariantId);
    } else {
      await client.query(
        `
        UPDATE product_variants SET
          option_name = 'Color',
          option_value = $2,
          title = $3,
          sku = $4,
          stock = 0,
          preview_image_url = COALESCE(preview_image_url, $5),
          sort_order = $6,
          is_default = $7,
          is_active = true,
          option_values = $8::jsonb,
          updated_at = now()
        WHERE id = $1
      `,
        [
          bundleVariantId,
          combo.optionValue,
          combo.title,
          combo.sku,
          preview,
          combo.sortOrder,
          combo.isDefault,
          JSON.stringify({ Color: combo.optionValue }),
        ],
      );
      console.log("Updated bundle variant", combo.sku, bundleVariantId);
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
        component.variant_id,
        COMPONENT_QTY,
        `KK-0016B ${combo.optionValue}: ${COMPONENT_QTY}× ${combo.optionValue}`,
      ],
    );
    console.log(`Upserted BOM ${combo.sku} → ${COMPONENT_QTY}× ${combo.componentSku}`);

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
    }

    const avail = Number(component.avail) || 0;
    const setCapacity = Math.floor(avail / COMPONENT_QTY);
    createdVariants.push({
      sku: combo.sku,
      variant_id: bundleVariantId,
      option_value: combo.optionValue,
      component_sku: combo.componentSku,
      component_avail: avail,
      set_capacity: setCapacity,
    });
  }

  const galleryUrls = COMBOS.map(
    (c) => bySku[c.componentSku].preview_image_url,
  ).filter(Boolean);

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

  console.log(
    JSON.stringify(
      {
        ok: true,
        product_id: productId,
        code: BUNDLE_CODE,
        price: BUNDLE_PRICE,
        is_active: false,
        variants: createdVariants,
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
