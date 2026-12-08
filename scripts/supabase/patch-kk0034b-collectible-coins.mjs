#!/usr/bin/env node
/**
 * Fix coin Amazon drafts: COLLECTIBLE_COINS + required attributes, clear open issues.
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

const PRODUCT_TYPE = "COLLECTIBLE_COINS";
const SKUS = ["KK-0034-PARENT", "KK-0034-BRONZE", "KK-0025-SILVER", "KK-0034B"];

const c = await connectPgClient();
try {
  const stock = await c.query(`
    SELECT p.code, v.stock::int AS stock
    FROM products p
    JOIN product_variants v ON v.product_id = p.id AND v.is_active
    WHERE p.code IN ('KK-0034','KK-0025')`);
  const bronzeQty = Number(stock.rows.find((r) => r.code === "KK-0034")?.stock) || 0;
  const silverQty = Number(stock.rows.find((r) => r.code === "KK-0025")?.stock) || 0;
  const setCapacity = Math.min(bronzeQty, silverQty);

  const drafts = await c.query(
    `
    SELECT id, seller_sku, draft_payload, variation_role
    FROM amazon_listing_drafts
    WHERE seller_sku = ANY($1::text[]) AND draft_status <> 'archived'
  `,
    [SKUS],
  );

  for (const row of drafts.rows) {
    const p = { ...(row.draft_payload || {}) };
    p.productType = PRODUCT_TYPE;
    p.brand = p.brand || "Generic";
    p.manufacturer = p.manufacturer || "Generic";
    p.country_of_origin = p.country_of_origin || "CN";
    p.supplier_declared_dg_hz_regulation = "not_applicable";
    p.supplier_declared_has_product_identifier_exemption = true;
    p.item_type_keyword = "collectible-coins";
    p.condition_type = "new_new";
    p.grade_rating = p.grade_rating || "Ungraded";
    p.variety = p.variety || "Thematic";

    if (row.seller_sku === "KK-0034-PARENT") {
      p.parentage_level = "parent";
      p.variation_theme = "COLOR_NAME";
      p.title =
        "Funny Heads or Tails Challenge Coin Bronze or Silver Collectible";
      p.description =
        "Funny Heads or Tails challenge coin — choose bronze or silver finish. Playful novelty collectible for gifts, desks, and decisions.";
      p.bullet_point = [
        "Funny Heads or Tails novelty challenge coin",
        "Available in bronze or silver finish",
        "Compact collectible for gifts and desk display",
        "Also available as a bronze and silver set",
      ];
      delete p.price;
      delete p.quantity;
      delete p.color;
    } else if (row.seller_sku === "KK-0034-BRONZE") {
      p.parentage_level = "child";
      p.variation_theme = "COLOR_NAME";
      p.child_parent_sku_relationship = "KK-0034-PARENT";
      p.color = "Bronze";
      p.material = "Bronze";
      p.metal_type = "Bronze";
      p.exterior_finish = "Bronze";
      p.price = 9.99;
      p.quantity = bronzeQty;
      p.model_name = "KK-0034-BRONZE";
      p.model_number = "KK-0034-BRONZE";
      p.number_of_items = 1;
      p.item_package_quantity = 1;
    } else if (row.seller_sku === "KK-0025-SILVER") {
      p.parentage_level = "child";
      p.variation_theme = "COLOR_NAME";
      p.child_parent_sku_relationship = "KK-0034-PARENT";
      p.color = "Silver";
      p.material = "Silver";
      p.metal_type = "Silver";
      p.exterior_finish = "Nickel"; // closest enum; color remains Silver
      p.price = 9.99;
      p.quantity = silverQty;
      p.model_name = "KK-0025-SILVER";
      p.model_number = "KK-0025-SILVER";
      p.number_of_items = 1;
      p.item_package_quantity = 1;
    } else if (row.seller_sku === "KK-0034B") {
      delete p.parentage_level;
      delete p.variation_theme;
      delete p.child_parent_sku_relationship;
      p.color = "Multicolor";
      p.material = "Metal";
      p.metal_type = "Bronze";
      p.exterior_finish = "Bronze";
      p.price = 17.99;
      p.quantity = setCapacity;
      p.number_of_items = 2;
      p.item_package_quantity = 2;
      p.model_name = "KK-0034B";
      p.model_number = "KK-0034B";
      p.title =
        "Funny Heads or Tails Challenge Coin Set Bronze & Silver 2 Pack Collectible Coin Gift";
    }

    await c.query(
      `
      UPDATE amazon_listing_drafts
      SET product_type = $2,
          draft_payload = $3::jsonb,
          draft_status = 'draft',
          submission_status = NULL,
          validation_errors = '[]'::jsonb,
          last_validation_result = '{}'::jsonb,
          last_submission_response = '{}'::jsonb,
          updated_at = now()
      WHERE id = $1
    `,
      [row.id, PRODUCT_TYPE, JSON.stringify(p)],
    );

    await c.query(
      `
      UPDATE amazon_listing_issues
      SET status = 'resolved', updated_at = now()
      WHERE draft_id = $1 AND status = 'open'
    `,
      [row.id],
    );

    console.log("Patched", row.seller_sku, row.id);
  }

  console.log(JSON.stringify({ ok: true, productType: PRODUCT_TYPE, bronzeQty, silverQty, setCapacity }, null, 2));
} finally {
  await c.end();
}
