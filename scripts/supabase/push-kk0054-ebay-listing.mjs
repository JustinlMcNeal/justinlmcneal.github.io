#!/usr/bin/env node
/**
 * Push KK-0054 (Silver & Red enamel Heads/Tails coin) to eBay.
 * Mirrors KK-0025: category 74710, price $13.32 (1332¢), qty = available stock.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const CODE = "KK-0054";
const CATEGORY_ID = "74710";
const FALLBACK_PRICE_CENTS = 1332;

function loadEnv() {
  const env = { ...process.env };
  for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    const val = m[2].replace(/^["']|["']$/g, "").trim();
    if (val && (!env[m[1]] || !String(env[m[1]]).trim())) env[m[1]] = val;
  }
  Object.assign(process.env, env);
  return env;
}

async function adminAccessToken(env) {
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const client = await connectPgClient();
  const { rows } = await client.query(`
    SELECT email FROM auth.users
    WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean, false) = true
    ORDER BY created_at LIMIT 1`);
  await client.end();
  if (!rows[0]?.email) throw new Error("No admin email");
  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: rows[0].email,
  });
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

  const { rows } = await c.query(
    `SELECT id, code, name, price, ebay_status, ebay_listing_id, ebay_offer_id, ebay_sku,
            primary_image_url, catalog_image_url, weight_g
     FROM products WHERE code = $1`,
    [CODE]
  );
  const product = rows[0];
  if (!product) throw new Error("KK-0054 missing");

  const { rows: sister } = await c.query(
    `SELECT ebay_price_cents FROM products WHERE code = 'KK-0025' LIMIT 1`
  );
  const priceCents = Number(sister[0]?.ebay_price_cents) || FALLBACK_PRICE_CENTS;

  const { rows: variants } = await c.query(
    `SELECT id, stock, public.get_channel_sync_available_qty(id) AS avail
     FROM product_variants WHERE product_id = $1 AND COALESCE(is_active, true)
     ORDER BY is_default DESC NULLS LAST LIMIT 1`,
    [product.id]
  );
  const qty = Math.max(0, Number(variants[0]?.avail ?? variants[0]?.stock) || 0);
  if (qty < 1) throw new Error(`KK-0054 has no available qty (stock=${variants[0]?.stock})`);

  const g = await c.query(
    `SELECT url FROM product_gallery_images
     WHERE product_id = $1 AND is_active ORDER BY position`,
    [product.id]
  );
  await c.end();

  let images = [
    product.primary_image_url,
    product.catalog_image_url,
    ...g.rows.map((r) => r.url),
  ].filter(Boolean);
  images = [...new Set(images)];

  if (product.ebay_status === "active" && product.ebay_listing_id) {
    console.log("Already active on eBay", product.ebay_listing_id);
    return;
  }

  const token = await adminAccessToken(env);
  const title =
    "Funny Heads or Tails Challenge Coin Silver Red Enamel Novelty Gag Token";
  const description = `<p>Silver finish Funny Heads or Tails challenge coin with bold red enamel accents. Playful adult novelty gag coin for flipping decisions, gifting, or desk laughs. Same classic design family as our silver and bronze coins — this edition adds red enamel detail.</p>`;

  console.log({ code: CODE, priceCents, qty, imageCount: images.length });

  console.log("→ create_item");
  let result = await ebay(env, token, {
    action: "create_item",
    sku: CODE,
    product: {
      title,
      description,
      condition: "NEW",
      quantity: qty,
      imageUrls: images.slice(0, 12),
      aspects: {
        Brand: ["Unbranded"],
        Type: ["Accessory"],
        Department: ["Unisex Adults"],
        Color: ["Silver"],
        Material: ["Metal"],
      },
    },
    packageWeightAndSize: {
      dimensions: { width: 4, length: 6, height: 1, unit: "INCH" },
      weight: { value: 0.08, unit: "POUND" },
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
    quantity: qty,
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

  let publishOfferId = result.data?.offerId || result.data?.offer?.offerId;
  if (!publishOfferId) {
    const offers = await ebay(env, token, { action: "get_offers", sku: CODE });
    publishOfferId = offers.data?.offers?.[0]?.offerId;
  }
  if (!publishOfferId) {
    const c2 = await connectPgClient();
    try {
      const { rows: r2 } = await c2.query(`SELECT ebay_offer_id FROM products WHERE code=$1`, [CODE]);
      publishOfferId = r2[0]?.ebay_offer_id;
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
    quantity: qty,
  });
  console.log(JSON.stringify(result.data, null, 2));
  if (!result.ok) throw new Error(`publish failed: ${JSON.stringify(result.data)}`);

  const c3 = await connectPgClient();
  try {
    await c3.query(
      `UPDATE products SET ebay_price_cents = $2, ebay_category_id = $3, updated_at = NOW()
       WHERE code = $1`,
      [CODE, priceCents, CATEGORY_ID]
    );
    const { rows: listing } = await c3.query(
      `SELECT code, ebay_status, ebay_listing_id, ebay_offer_id, ebay_sku, ebay_category_id, ebay_price_cents
       FROM products WHERE code = $1`,
      [CODE]
    );
    console.log(JSON.stringify({ ok: true, qty, listing: listing[0] }, null, 2));
  } finally {
    await c3.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
