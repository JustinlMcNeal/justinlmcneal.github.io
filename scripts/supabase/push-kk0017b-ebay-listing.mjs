#!/usr/bin/env node
/**
 * Push KK-0017B Cat Ear Beanie Grey 2-Pack to eBay.
 * create_item → create_offer → publish at locked $24.99, free shipping.
 * Quantity = get_channel_sync_available_qty (virtual floor).
 *
 * Usage: node scripts/supabase/push-kk0017b-ebay-listing.mjs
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
  if (!env.SUPABASE_DB_PASSWORD && env.PGPASSWORD) {
    env.SUPABASE_DB_PASSWORD = env.PGPASSWORD;
  }
  Object.assign(process.env, env);
  return env;
}

const CODE = "KK-0017B";
const CATEGORY_ID = "45230"; // same as KK-0017 Cat Ear singles
// Mirror free-shipping policies from live KK-0017-GREY offer
const POLICIES = {
  fulfillmentPolicyId: "266551432012",
  returnPolicyId: "266551433012",
  paymentPolicyId: "266551437012",
};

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
  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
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
  return {
    ok: resp.ok && data.success !== false && data.ok !== false,
    status: resp.status,
    data,
  };
}

async function main() {
  const env = loadEnv();
  const c = await connectPgClient();
  let product;
  let images = [];
  let qty = 0;
  let variantId = null;
  try {
    const { rows } = await c.query(
      `
      SELECT id, code, name, price, ebay_status, ebay_listing_id, ebay_offer_id, ebay_sku,
             primary_image_url, catalog_image_url, weight_g
      FROM products WHERE code = $1`,
      [CODE],
    );
    product = rows[0];
    if (!product) throw new Error("KK-0017B missing — run setup first");

    const v = await c.query(
      `
      SELECT id, sku FROM product_variants
      WHERE product_id = $1 AND is_active = true
      ORDER BY sort_order NULLS LAST
      LIMIT 1`,
      [product.id],
    );
    variantId = v.rows[0]?.id || null;
    if (!variantId) throw new Error("KK-0017B variant missing");

    const q = await c.query(
      `SELECT public.get_channel_sync_available_qty($1::uuid) AS qty`,
      [variantId],
    );
    qty = Math.max(0, Number(q.rows[0]?.qty) || 0);

    const g = await c.query(
      `
      SELECT url FROM product_gallery_images
      WHERE product_id = $1 AND is_active ORDER BY position`,
      [product.id],
    );
    images = [
      product.primary_image_url,
      product.catalog_image_url,
      ...g.rows.map((r) => r.url),
    ].filter(Boolean);
    images = [...new Set(images)];
  } finally {
    await c.end();
  }

  if (product.ebay_status === "active" && product.ebay_listing_id) {
    console.log("Already active on eBay", product.ebay_listing_id, { qty });
    return;
  }

  if (qty < 1) {
    throw new Error(
      `Channel qty is ${qty}; need ≥1 Grey 2-pack before publishing (STOCK: Grey avail/2)`,
    );
  }

  const token = await adminAccessToken(env);
  const priceCents = Math.round(Number(product.price) * 100);
  if (priceCents !== 2499) {
    throw new Error(`Expected locked price $24.99, got ${product.price}`);
  }

  const title =
    "Cat Ear Beanie 2-Pack Grey Chunky Ribbed Knit Winter Hat Cute Kitty Ears";
  const description = `<p>Two Grey Cat Ear Beanies in one order. Soft chunky ribbed knit with cute kitty ears and a cuffed brim. One-size stretch fit for everyday fall and winter wear.</p><p>Singles of this beanie are also listed separately if you only need one.</p>`;

  console.log("→ create_item", { qty, images: images.length });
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
        Type: ["Beanie"],
        Style: ["Cat Ear Beanie"],
        Department: ["Unisex"],
        Color: ["Grey"],
        Size: ["One Size"],
        Pattern: ["Ribbed"],
        "Fabric Type": ["Knit"],
        Accents: ["Cat ears"],
        Features: ["Cat ears, Cuffed brim, Ribbed knit, Stretch fit, Set of 2"],
        Theme: ["Cat / Animal"],
        Season: ["Fall/Winter"],
        Occasion: ["Casual, Everyday, Streetwear"],
        Vintage: ["No"],
        MPN: [CODE],
        Bundle: ["Yes"],
        "Bundle Description": ["2 Grey Cat Ear Beanies"],
      },
    },
    packageWeightAndSize: {
      dimensions: { width: 8, length: 10, height: 2, unit: "INCH" },
      weight: { value: 14.8, unit: "OUNCE" },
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
    policies: POLICIES,
    storeCategoryNames: ["Hats"],
  });
  console.log(JSON.stringify(result.data, null, 2));
  if (!result.ok) {
    const err = JSON.stringify(result.data);
    if (!/already exists|Offer entity already exists/i.test(err)) {
      throw new Error(`create_offer failed: ${err}`);
    }
    console.warn("Offer may already exist — continuing to publish");
  }

  let publishOfferId =
    result.data?.offerId || result.data?.offer?.offerId || null;
  if (!publishOfferId) {
    const offers = await ebay(env, token, { action: "get_offers", sku: CODE });
    publishOfferId = offers.data?.offers?.[0]?.offerId;
  }
  if (!publishOfferId) {
    const c2 = await connectPgClient();
    try {
      const { rows } = await c2.query(
        `SELECT ebay_offer_id FROM products WHERE code=$1`,
        [CODE],
      );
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
    quantity: qty,
    policies: POLICIES,
  });
  console.log(JSON.stringify(result.data, null, 2));
  if (!result.ok) throw new Error(`publish failed: ${JSON.stringify(result.data)}`);

  const c3 = await connectPgClient();
  try {
    const { rows } = await c3.query(
      `
      SELECT code, price, ebay_status, ebay_listing_id, ebay_offer_id, ebay_sku, ebay_category_id
      FROM products WHERE code = $1`,
      [CODE],
    );
    const channel = await c3.query(
      `SELECT public.get_channel_sync_available_qty($1::uuid) AS qty`,
      [variantId],
    );
    console.log(
      JSON.stringify(
        {
          ok: true,
          qty,
          channel_qty: channel.rows[0]?.qty,
          listing: rows[0],
        },
        null,
        2,
      ),
    );
  } finally {
    await c3.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
