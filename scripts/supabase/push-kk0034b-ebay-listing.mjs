#!/usr/bin/env node
/**
 * Push KK-0034B to eBay: create_item → create_offer → publish.
 * Soft-launch quantity = 2. Category/policies mirrored from KK-0034 bronze.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
function loadEnv() {
  const env = { ...process.env };
  for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    const val = m[2].replace(/^["']|["']$/g, "").trim();
    if (val && (!env[m[1]] || !String(env[m[1]]).trim())) env[m[1]] = val;
  }
  if (!env.SUPABASE_DB_PASSWORD && env.PGPASSWORD) env.SUPABASE_DB_PASSWORD = env.PGPASSWORD;
  Object.assign(process.env, env);
  return env;
}

const SOFT_QTY = 2;
const CODE = "KK-0034B";
const CATEGORY_ID = "74710";

async function adminAccessToken(env) {
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const client = await connectPgClient();
  let email;
  try {
    const { rows } = await client.query(`
      SELECT email FROM auth.users
      WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean, false) = true
      ORDER BY created_at LIMIT 1`);
    email = rows[0]?.email;
  } finally {
    await client.end();
  }
  if (!email) throw new Error("No admin email");
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw new Error(error.message);
  const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: session, error: verifyErr } = await anon.auth.verifyOtp({
    token_hash: data?.properties?.hashed_token,
    type: "magiclink",
  });
  if (verifyErr) throw new Error(verifyErr.message);
  return session.session.access_token;
}

async function ebay(env, token, body) {
  const resp = await fetch(`${env.SUPABASE_URL}/functions/v1/ebay-manage-listing`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: env.SUPABASE_ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  return { ok: resp.ok && data.success !== false && data.ok !== false, status: resp.status, data };
}

async function main() {
  const env = loadEnv();
  const c = await connectPgClient();
  let product;
  let images = [];
  try {
    const { rows } = await c.query(`
      SELECT id, code, name, price, ebay_status, ebay_listing_id, ebay_offer_id, ebay_sku,
             primary_image_url, catalog_image_url, weight_g
      FROM products WHERE code = $1`, [CODE]);
    product = rows[0];
    const g = await c.query(`
      SELECT url FROM product_gallery_images
      WHERE product_id = $1 AND is_active ORDER BY position`, [product.id]);
    images = [
      product.primary_image_url,
      product.catalog_image_url,
      ...g.rows.map((r) => r.url),
    ].filter(Boolean);
    images = [...new Set(images)];
  } finally {
    await c.end();
  }
  if (!product) throw new Error("KK-0034B missing");

  if (product.ebay_status === "active" && product.ebay_listing_id) {
    console.log("Already active on eBay", product.ebay_listing_id);
    return;
  }

  const token = await adminAccessToken(env);
  const priceCents = Math.round(Number(product.price) * 100);
  const title = "Funny Heads or Tails Challenge Coin Bundle Bronze & Silver Set of 2";
  const description = `<p>Bundle includes one bronze and one silver Funny Heads or Tails challenge coin. Perfect as a gift set or matching pair. Individual bronze and silver coins are also listed separately.</p>`;

  console.log("→ create_item");
  let result = await ebay(env, token, {
    action: "create_item",
    sku: CODE,
    product: {
      title,
      description,
      condition: "NEW",
      quantity: SOFT_QTY,
      imageUrls: images.slice(0, 12),
      aspects: {
        Brand: ["Unbranded"],
        Type: ["Accessory"],
        Department: ["Unisex Adults"],
      },
    },
    packageWeightAndSize: {
      dimensions: { width: 4, length: 6, height: 1, unit: "INCH" },
      weight: { value: 0.16, unit: "POUND" },
      shippingIrregular: false,
    },
  });
  console.log(JSON.stringify(result.data, null, 2));
  if (!result.ok) throw new Error(`create_item failed: ${JSON.stringify(result.data)}`);

  console.log("→ create_offer");
  result = await ebay(env, token, {
    action: "create_offer",
    sku: CODE,
    categoryId: CATEGORY_ID,
    priceCents,
    quantity: SOFT_QTY,
    storeCategoryNames: ["Accessories"],
  });
  console.log(JSON.stringify(result.data, null, 2));
  if (!result.ok) {
    const err = JSON.stringify(result.data);
    if (!/already exists|Offer entity already exists/i.test(err)) {
      throw new Error(`create_offer failed: ${err}`);
    }
    console.warn("Offer may already exist — continuing to publish");
  }

  const offerId = result.data?.offerId || result.data?.offer?.offerId;
  // refresh offer id from DB / get_offers if needed
  let publishOfferId = offerId;
  if (!publishOfferId) {
    const offers = await ebay(env, token, { action: "get_offers", sku: CODE });
    publishOfferId = offers.data?.offers?.[0]?.offerId;
  }
  if (!publishOfferId) {
    const c2 = await connectPgClient();
    try {
      const { rows } = await c2.query(`SELECT ebay_offer_id FROM products WHERE code=$1`, [CODE]);
      publishOfferId = rows[0]?.ebay_offer_id;
    } finally {
      await c2.end();
    }
  }

  console.log("→ publish", publishOfferId);
  result = await ebay(env, token, {
    action: "publish",
    offerId: publishOfferId,
    sku: CODE,
    categoryId: CATEGORY_ID,
    priceCents,
    quantity: SOFT_QTY,
  });
  console.log(JSON.stringify(result.data, null, 2));
  if (!result.ok) throw new Error(`publish failed: ${JSON.stringify(result.data)}`);

  const c3 = await connectPgClient();
  try {
    const { rows } = await c3.query(`
      SELECT code, ebay_status, ebay_listing_id, ebay_offer_id, ebay_sku, ebay_category_id, price
      FROM products WHERE code = $1`, [CODE]);
    console.log(JSON.stringify({ ok: true, soft_launch_qty: SOFT_QTY, listing: rows[0] }, null, 2));
  } finally {
    await c3.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
