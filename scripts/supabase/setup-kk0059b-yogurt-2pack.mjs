#!/usr/bin/env node
/**
 * Create KK-0059B Yogurt Cup Charm 2-Pack marketplace-only virtual bundles.
 *
 * - Product is_active = false (hidden from website)
 * - Two variants: Pink & Yellow, Light Blue & White
 * - inventory_bundle_rules: 1× each component color
 *
 * Usage: node scripts/supabase/setup-kk0059b-yogurt-2pack.mjs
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

const BUNDLE_CODE = "KK-0059B";
const BUNDLE_PRICE = 17.99;
const BUNDLE_WEIGHT_G = 20;
const BUNDLE_UNIT_COST = 2.64;

const COMBOS = [
  {
    sku: "KK-0059B-PNKYEL",
    optionValue: "Pink & Yellow",
    title: "Pink & Yellow 2-Pack",
    sortOrder: 0,
    isDefault: true,
    components: ["Pink", "Yellow"],
  },
  {
    sku: "KK-0059B-LTBWHI",
    optionValue: "Light Blue & White",
    title: "Light Blue & White 2-Pack",
    sortOrder: 1,
    isDefault: false,
    components: ["Light Blue", "White"],
  },
];

const client = await connectPgClient();

try {
  await client.query("BEGIN");

  const components = await client.query(`
    SELECT p.id AS product_id, p.code, p.name, p.category_id, p.catalog_image_url, p.primary_image_url,
           p.unit_cost, p.weight_g,
           v.id AS variant_id, v.option_value, v.stock, v.preview_image_url
    FROM products p
    JOIN product_variants v ON v.product_id = p.id AND v.is_active = true
    WHERE p.code = 'KK-0059'
    ORDER BY v.sort_order NULLS LAST, v.option_value
  `);

  const byColor = Object.fromEntries(
    components.rows.map((r) => [String(r.option_value), r]),
  );
  for (const needed of ["Pink", "Yellow", "Light Blue", "White"]) {
    if (!byColor[needed]) throw new Error(`Missing KK-0059 variant: ${needed}`);
  }

  const existing = await client.query(
    `SELECT id, code, is_active FROM products WHERE code = $1`,
    [BUNDLE_CODE],
  );
  let productId = existing.rows[0]?.id || null;
  const pink = byColor.Pink;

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
        "Yogurt Cup Charm Keychain 2-Pack",
        "yogurt-cup-charm-keychain-2-pack",
        pink.category_id,
        BUNDLE_PRICE,
        BUNDLE_WEIGHT_G,
        BUNDLE_UNIT_COST,
        pink.preview_image_url || pink.primary_image_url,
        pink.preview_image_url || pink.primary_image_url,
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
        "Yogurt Cup Charm Keychain 2-Pack",
        "yogurt-cup-charm-keychain-2-pack",
        pink.category_id,
        BUNDLE_PRICE,
        BUNDLE_WEIGHT_G,
        BUNDLE_UNIT_COST,
        pink.preview_image_url || pink.primary_image_url,
        pink.preview_image_url || pink.primary_image_url,
      ],
    );
    console.log("Updated product", BUNDLE_CODE, productId);
  }

  const createdVariants = [];

  for (const combo of COMBOS) {
    const left = byColor[combo.components[0]];
    const right = byColor[combo.components[1]];
    const preview =
      left.preview_image_url ||
      left.primary_image_url ||
      right.preview_image_url;

    let variant = await client.query(
      `SELECT id FROM product_variants WHERE product_id = $1 AND sku = $2 LIMIT 1`,
      [productId, combo.sku],
    );
    let bundleVariantId = variant.rows[0]?.id || null;

    if (!bundleVariantId) {
      // also match by option_value if sku not set yet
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

    for (const color of combo.components) {
      const component = byColor[color];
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
          `KK-0059B ${combo.optionValue}: 1× ${color}`,
        ],
      );
    }
    console.log(
      `Upserted BOM ${combo.sku} → ${combo.components.join(" + ")}`,
    );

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

    const capacity = Math.min(
      Number(left.stock) || 0,
      Number(right.stock) || 0,
    );
    createdVariants.push({
      sku: combo.sku,
      variant_id: bundleVariantId,
      option_value: combo.optionValue,
      components: combo.components,
      set_capacity: capacity,
      left_stock: left.stock,
      right_stock: right.stock,
    });
  }

  // Interim gallery from component previews
  const galleryUrls = [
    byColor.Pink.preview_image_url,
    byColor.Yellow.preview_image_url,
    byColor["Light Blue"].preview_image_url,
    byColor.White.preview_image_url,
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
