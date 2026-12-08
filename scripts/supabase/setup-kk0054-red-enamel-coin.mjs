#!/usr/bin/env node
/**
 * Create KK-0054 Silver+Red Enamel Heads/Tails coin + upload user photos.
 * AI gallery generation blocked for adult novelty — use real photos only.
 */
import { copyFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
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

const CODE = "KK-0054";
const NAME =
  "Heads I Get Tail Tails I Get Head Challenge Coin Silver Red Enamel Funny Token";
const SLUG =
  "heads-i-get-tail-tails-i-get-head-challenge-coin-silver-red-enamel-funny-token";
const PRICE = 9.99;
const WEIGHT_G = 35;
const UNIT_COST = 0.62;

const ASSET_DIR =
  "C:/Users/Justin/.cursor/projects/d-SMOJO-Online-Buisness-kk6-justinlmcneal-github-io/assets";
const PHOTO_FILES = [
  // both-sides composite — best primary
  "c__Users_Justin_AppData_Roaming_Cursor_User_workspaceStorage_a1f09c31aa823483c249268f7a74da18_images_image-bbd10cb2-173d-4368-8bd9-207de9858333.png",
  "c__Users_Justin_AppData_Roaming_Cursor_User_workspaceStorage_a1f09c31aa823483c249268f7a74da18_images_image-65dbb247-969c-479a-8be3-528aa716b447.png",
  "c__Users_Justin_AppData_Roaming_Cursor_User_workspaceStorage_a1f09c31aa823483c249268f7a74da18_images_image-ab7e18b0-a619-4954-ba6b-9fb5e7890e06.png",
  "c__Users_Justin_AppData_Roaming_Cursor_User_workspaceStorage_a1f09c31aa823483c249268f7a74da18_images_image-2ee8f9a7-b576-45e9-9984-0817624b107f.png",
];

const OUT_DIR = join(ROOT, "tmp/kk0054-photos");
mkdirSync(OUT_DIR, { recursive: true });

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const c = await connectPgClient();

try {
  const silver = await c.query(`
    SELECT category_id, catalog_image_url, primary_image_url
    FROM products WHERE code = 'KK-0025' LIMIT 1`);
  if (!silver.rows[0]) throw new Error("KK-0025 missing — need category_id");
  const categoryId = silver.rows[0].category_id;

  const existing = await c.query(`SELECT id FROM products WHERE code = $1`, [CODE]);
  let productId = existing.rows[0]?.id || null;

  if (!productId) {
    const ins = await c.query(
      `INSERT INTO products (
         code, name, slug, category_id, price, weight_g, unit_cost,
         is_active, ebay_status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,true,'not_listed')
       RETURNING id`,
      [CODE, NAME, SLUG, categoryId, PRICE, WEIGHT_G, UNIT_COST]
    );
    productId = ins.rows[0].id;
    console.log("Created product", CODE, productId);
  } else {
    await c.query(
      `UPDATE products SET name=$2, slug=$3, category_id=$4, price=$5,
         weight_g=$6, unit_cost=$7, is_active=true, updated_at=now()
       WHERE id=$1`,
      [productId, NAME, SLUG, categoryId, PRICE, WEIGHT_G, UNIT_COST]
    );
    console.log("Updated product", CODE, productId);
  }

  let variant = await c.query(
    `SELECT id FROM product_variants
     WHERE product_id = $1 AND option_name = 'Color' AND option_value = 'Silver & Red'
     LIMIT 1`,
    [productId]
  );
  let variantId = variant.rows[0]?.id || null;
  if (!variantId) {
    const vIns = await c.query(
      `INSERT INTO product_variants (
         product_id, option_name, option_value, title, stock,
         sort_order, is_active, is_default
       ) VALUES ($1,'Color','Silver & Red',$2,0,0,true,true)
       RETURNING id`,
      [productId, NAME]
    );
    variantId = vIns.rows[0].id;
    console.log("Created variant", variantId);
  } else {
    await c.query(
      `UPDATE product_variants SET is_active=true, is_default=true, title=$2, updated_at=now()
       WHERE id=$1`,
      [variantId, NAME]
    );
    console.log("Updated variant", variantId);
  }

  const urls = [];
  let i = 0;
  for (const file of PHOTO_FILES) {
    const src = join(ASSET_DIR, file);
    if (!existsSync(src)) throw new Error(`Missing photo: ${src}`);
    const localName = `kk0054-${i + 1}.png`;
    const localPath = join(OUT_DIR, localName);
    copyFileSync(src, localPath);
    const buf = readFileSync(localPath);
    const storagePath = `gallery/${Date.now()}-kk0054-${i + 1}.png`;
    const { error } = await sb.storage.from("products").upload(storagePath, buf, {
      contentType: "image/png",
      upsert: true,
    });
    if (error) throw new Error(`upload ${localName}: ${error.message}`);
    const { data } = sb.storage.from("products").getPublicUrl(storagePath);
    urls.push(data.publicUrl);
    console.log("Uploaded", localName, data.publicUrl);
    i += 1;
  }

  const primary = urls[0];
  await c.query(
    `UPDATE products SET primary_image_url=$2, catalog_image_url=$2, updated_at=now()
     WHERE id=$1`,
    [productId, primary]
  );
  await c.query(
    `UPDATE product_variants SET preview_image_url=$2, updated_at=now() WHERE id=$1`,
    [variantId, primary]
  );
  await c.query(`DELETE FROM product_gallery_images WHERE product_id = $1`, [productId]);
  let pos = 0;
  for (const url of urls) {
    await c.query(
      `INSERT INTO product_gallery_images (product_id, url, position, is_active)
       VALUES ($1,$2,$3,true)`,
      [productId, url, pos++]
    );
  }

  console.log(
    JSON.stringify({ ok: true, productId, variantId, code: CODE, galleryCount: urls.length }, null, 2)
  );
} finally {
  await c.end();
}
