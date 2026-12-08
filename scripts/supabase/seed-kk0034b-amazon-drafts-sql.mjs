#!/usr/bin/env node
/**
 * SQL fallback seed for Amazon drafts (when edge deploy/auth is unavailable).
 * Creates parent + bronze/silver children + bundle standalone drafts.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
  if (!m) continue;
  const val = m[2].replace(/^["']|["']$/g, "").trim();
  if (val && (!process.env[m[1]] || !String(process.env[m[1]]).trim())) process.env[m[1]] = val;
}
if (!process.env.SUPABASE_DB_PASSWORD) process.env.SUPABASE_DB_PASSWORD = process.env.PGPASSWORD;

const MARKETPLACE_ID = "ATVPDKIKX0DER";
const SELLER_ACCOUNT_ID = "eb9b296d-0a7b-4f7a-ab71-1de48a1afbac";
const SOFT_QTY = 2;
const COIN_TYPE = "COLLECTIBLE_COIN";

const c = await connectPgClient();
try {
  const seller = await c.query(
    `SELECT id, seller_id FROM amazon_seller_accounts WHERE id = $1 OR is_active = true ORDER BY created_at LIMIT 1`,
    [SELLER_ACCOUNT_ID],
  );
  const sellerAccountId = seller.rows[0]?.id || SELLER_ACCOUNT_ID;
  const sellerId = seller.rows[0]?.seller_id || null;

  const products = await c.query(`
    SELECT p.id AS product_id, p.code, p.name, p.price::float8 AS price,
           p.primary_image_url, p.catalog_image_url,
           v.id AS variant_id, v.option_value
    FROM products p
    JOIN product_variants v ON v.product_id = p.id AND v.is_active
    WHERE p.code IN ('KK-0034','KK-0025','KK-0034B')`);
  const byCode = Object.fromEntries(products.rows.map((r) => [r.code, r]));
  const bronze = byCode["KK-0034"];
  const silver = byCode["KK-0025"];
  const bundle = byCode["KK-0034B"];
  if (!bronze || !silver || !bundle) throw new Error("Missing products");

  async function gallery(productId) {
    const g = await c.query(
      `SELECT url FROM product_gallery_images WHERE product_id = $1 AND is_active ORDER BY position`,
      [productId],
    );
    return g.rows.map((r) => r.url);
  }

  const bronzeGallery = [bronze.primary_image_url, ...(await gallery(bronze.product_id))].filter(Boolean);
  const silverGallery = [silver.primary_image_url, ...(await gallery(silver.product_id))].filter(Boolean);
  const bundleGallery = [bundle.primary_image_url, ...(await gallery(bundle.product_id))].filter(Boolean);

  // Archive prior coin drafts for clean seed
  await c.query(`
    UPDATE amazon_listing_drafts
    SET draft_status = 'archived', updated_at = now()
    WHERE seller_sku IN ('KK-0034-PARENT','KK-0034-BRONZE','KK-0025-SILVER','KK-0034B')
      AND marketplace_id = $1
      AND draft_status <> 'archived'`, [MARKETPLACE_ID]);

  const parentId = randomUUID();
  const bronzeId = randomUUID();
  const silverId = randomUUID();
  const bundleId = randomUUID();

  const parentPayload = {
    title: "Funny Heads or Tails Challenge Coin Bronze or Silver Collectible",
    brand: "Generic",
    description:
      "Funny Heads or Tails challenge coin — choose bronze or silver finish. Playful novelty collectible for gifts, desks, and decisions.",
    bullet_point: [
      "Funny Heads or Tails novelty challenge coin",
      "Available in bronze or silver finish",
      "Compact collectible for gifts and desk display",
      "Also available as a bronze and silver set",
    ],
    imageUrls: bronzeGallery.slice(0, 1),
    variation_theme: "COLOR_NAME",
    parentage_level: "parent",
    productType: COIN_TYPE,
  };

  await c.query(
    `
    INSERT INTO amazon_listing_drafts (
      id, seller_account_id, seller_id, kk_product_id, kk_variant_id, kk_sku,
      marketplace_id, seller_sku, product_type, requirements, requirements_enforced,
      parentage_level, push_workflow, draft_status, draft_payload, validation_errors,
      variation_role, parent_draft_id, parent_seller_sku, variation_theme
    ) VALUES (
      $1,$2,$3,$4,NULL,'KK-0034',$5,'KK-0034-PARENT',$6,'LISTING','ENFORCED',
      'PARENT','new_catalog','draft',$7::jsonb,'[]'::jsonb,
      'parent',NULL,'KK-0034-PARENT','COLOR_NAME'
    )`,
    [parentId, sellerAccountId, sellerId, bronze.product_id, MARKETPLACE_ID, COIN_TYPE, JSON.stringify(parentPayload)],
  );
  console.log("Parent", parentId);

  const bronzePayload = {
    title: "Funny Heads or Tails Challenge Coin Bronze Collectible Novelty Coin",
    brand: "Generic",
    color: "Bronze",
    price: bronze.price,
    quantity: SOFT_QTY,
    description:
      "Bronze Funny Heads or Tails challenge coin — a playful novelty collectible for flipping decisions, gifting, or desk display.",
    bullet_point: [
      "Bronze finish Funny Heads or Tails challenge coin",
      "Novelty collectible for gifts and everyday fun",
      "Compact pocket-friendly size",
      "Also available in silver and as a bronze+silver set",
    ],
    imageUrls: bronzeGallery.slice(0, 6),
    variation_theme: "COLOR_NAME",
    parentage_level: "child",
    child_parent_sku_relationship: "KK-0034-PARENT",
    productType: COIN_TYPE,
  };

  await c.query(
    `
    INSERT INTO amazon_listing_drafts (
      id, seller_account_id, seller_id, kk_product_id, kk_variant_id, kk_sku,
      marketplace_id, seller_sku, product_type, requirements, requirements_enforced,
      parentage_level, push_workflow, draft_status, draft_payload, validation_errors,
      variation_role, parent_draft_id, parent_seller_sku, variation_theme
    ) VALUES (
      $1,$2,$3,$4,$5,'KK-0034',$6,'KK-0034-BRONZE',$7,'LISTING','ENFORCED',
      'CHILD','new_catalog','draft',$8::jsonb,'[]'::jsonb,
      'child',$9,'KK-0034-PARENT','COLOR_NAME'
    )`,
    [
      bronzeId, sellerAccountId, sellerId, bronze.product_id, bronze.variant_id,
      MARKETPLACE_ID, COIN_TYPE, JSON.stringify(bronzePayload), parentId,
    ],
  );
  console.log("Bronze child", bronzeId);

  const silverPayload = {
    title: "Funny Heads or Tails Challenge Coin Silver Collectible Novelty Coin",
    brand: "Generic",
    color: "Silver",
    price: silver.price,
    quantity: SOFT_QTY,
    description:
      "Silver Funny Heads or Tails challenge coin — a playful novelty collectible for flipping decisions, gifting, or desk display.",
    bullet_point: [
      "Silver finish Funny Heads or Tails challenge coin",
      "Novelty collectible for gifts and everyday fun",
      "Compact pocket-friendly size",
      "Also available in bronze and as a bronze+silver set",
    ],
    imageUrls: silverGallery.slice(0, 6),
    variation_theme: "COLOR_NAME",
    parentage_level: "child",
    child_parent_sku_relationship: "KK-0034-PARENT",
    productType: COIN_TYPE,
  };

  await c.query(
    `
    INSERT INTO amazon_listing_drafts (
      id, seller_account_id, seller_id, kk_product_id, kk_variant_id, kk_sku,
      marketplace_id, seller_sku, product_type, requirements, requirements_enforced,
      parentage_level, push_workflow, draft_status, draft_payload, validation_errors,
      variation_role, parent_draft_id, parent_seller_sku, variation_theme
    ) VALUES (
      $1,$2,$3,$4,$5,'KK-0025',$6,'KK-0025-SILVER',$7,'LISTING','ENFORCED',
      'CHILD','new_catalog','draft',$8::jsonb,'[]'::jsonb,
      'child',$9,'KK-0034-PARENT','COLOR_NAME'
    )`,
    [
      silverId, sellerAccountId, sellerId, silver.product_id, silver.variant_id,
      MARKETPLACE_ID, COIN_TYPE, JSON.stringify(silverPayload), parentId,
    ],
  );
  console.log("Silver child", silverId);

  const bundlePayload = {
    title: "Funny Heads or Tails Challenge Coin Set Bronze & Silver 2 Pack Collectible Coin Gift",
    brand: "Generic",
    color: "Bronze & Silver",
    price: bundle.price,
    quantity: SOFT_QTY,
    description:
      "Get both finishes in one set. This Funny Heads or Tails challenge coin bundle includes one bronze coin and one silver coin so you can flip in style, gift a pair, or keep a matching duo on your desk.",
    bullet_point: [
      "Includes one bronze and one silver Funny Heads or Tails challenge coin",
      "Classic heads-or-tails decision coin design",
      "Two complementary metal finishes in one set",
      "Compact collectible gift pair",
      "Sold as a complete 2-coin set",
    ],
    imageUrls: bundleGallery.slice(0, 6),
    parentage_level: "standalone",
    productType: COIN_TYPE,
    item_package_quantity: 2,
  };

  await c.query(
    `
    INSERT INTO amazon_listing_drafts (
      id, seller_account_id, seller_id, kk_product_id, kk_variant_id, kk_sku,
      marketplace_id, seller_sku, product_type, requirements, requirements_enforced,
      parentage_level, push_workflow, draft_status, draft_payload, validation_errors,
      variation_role, parent_draft_id, parent_seller_sku, variation_theme
    ) VALUES (
      $1,$2,$3,$4,$5,'KK-0034B',$6,'KK-0034B',$7,'LISTING','ENFORCED',
      NULL,'new_catalog','draft',$8::jsonb,'[]'::jsonb,
      'standalone',NULL,NULL,NULL
    )`,
    [
      bundleId, sellerAccountId, sellerId, bundle.product_id, bundle.variant_id,
      MARKETPLACE_ID, COIN_TYPE, JSON.stringify(bundlePayload),
    ],
  );
  console.log("Bundle standalone", bundleId);

  console.log(JSON.stringify({
    ok: true,
    soft_launch_qty: SOFT_QTY,
    drafts: {
      parent: parentId,
      bronze: bronzeId,
      silver: silverId,
      bundle: bundleId,
    },
    next: "Amazon admin → Drafts/Issues: confirm product type attributes, Preview, Submit parent then children, then bundle.",
  }, null, 2));
} finally {
  await c.end();
}
