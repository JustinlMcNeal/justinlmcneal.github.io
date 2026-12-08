#!/usr/bin/env node
/**
 * Push KK-0059B Yogurt Cup Charm 2-Pack variants to eBay as a Color variation group.
 *
 * - Price $19.99 (locked), free shipping policy
 * - Qty = get_channel_sync_available_qty (virtual_bundle_available)
 * - Prefer Pink+Yellow + Light Blue+White
 * - Does NOT list KK-0034B; does NOT touch Amazon; keeps website is_active=false
 *
 * Usage: node scripts/supabase/push-kk0059b-ebay-listing.mjs
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const CODE = "KK-0059B";
const GROUP_KEY = "KK-0059B-GROUP";
const CATEGORY_ID = "45237";
const PRICE_CENTS = 1999;
const FREE_SHIPPING_POLICY_ID = "266551432012";
const STORE_CATEGORY = "Accessories";

const TITLE =
  "Yogurt Cup Charm Keychain 2-Pack Kawaii Strawberry Bag Charm Cute Food Gift";
const DESCRIPTION = `<p>Two yogurt cup charm keychains in one pack. Choose Pink &amp; Yellow or Light Blue &amp; White. Kawaii strawberry yogurt cup bag charms with bead dangles — a cute food-themed gift set for keys, totes, and backpacks.</p>
<ul>
<li>2-pack of yogurt cup charm keychains</li>
<li>Fixed color pairs: Pink &amp; Yellow, or Light Blue &amp; White</li>
<li>Detachable clasp for bags, keys, and zippers</li>
<li>Lightweight kawaii food charm style</li>
</ul>`;

const BASE_ASPECTS = {
  Brand: ["Unbranded"],
  Type: ["Charm Keychain"],
  Department: ["Women"],
  Theme: ["Kawaii; Food"],
  Style: ["Kawaii"],
  Pattern: ["Novelty/Food"],
  Material: ["Metal, Plastic (resin)"],
  Accents: ["Strawberry, Flower Beads"],
  Features: ["Decorative charm; Detachable clasp; Bead dangles; 2-Pack"],
  Vintage: ["No"],
  Personalize: ["No"],
  Handmade: ["No"],
  MPN: [CODE],
};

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
  const ok = resp.ok && data.success !== false && data.ok !== false;
  return { ok, status: resp.status, data };
}

async function callFn(env, token, name, body) {
  const resp = await fetch(`${env.SUPABASE_URL}/functions/v1/${name}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: env.SUPABASE_ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  return { ok: resp.ok, status: resp.status, data: await resp.json().catch(() => ({})) };
}

function assertOk(label, result) {
  if (result.ok) return result;
  const err = JSON.stringify(result.data);
  if (/already exists|Offer entity already exists|25002/i.test(err)) {
    console.warn(`${label}: already exists — continuing`);
    return result;
  }
  throw new Error(`${label} failed (${result.status}): ${err}`);
}

async function main() {
  const env = loadEnv();
  const c = await connectPgClient();
  let product;
  let variants = [];
  let gallery = [];
  try {
    const { rows: prows } = await c.query(
      `SELECT id, code, name, price, ebay_status, ebay_listing_id, ebay_offer_id,
              ebay_sku, ebay_item_group_key, ebay_category_id, ebay_price_cents,
              is_active, weight_g, primary_image_url, catalog_image_url
       FROM products WHERE code = $1`,
      [CODE],
    );
    product = prows[0];
    if (!product) throw new Error("KK-0059B product missing — run setup-kk0059b-yogurt-2pack.mjs first");

    const { rows: vrows } = await c.query(
      `SELECT id, sku, option_name, option_value, stock, is_active, preview_image_url,
              public.get_channel_sync_available_qty(id) AS channel_qty
       FROM product_variants
       WHERE product_id = $1 AND is_active = true
       ORDER BY sort_order NULLS LAST, sku`,
      [product.id],
    );
    variants = vrows.map((v) => ({
      ...v,
      qty: Math.max(0, Math.trunc(Number(v.channel_qty) || 0)),
    }));

    const { rows: grows } = await c.query(
      `SELECT url FROM product_gallery_images
       WHERE product_id = $1 AND is_active
       ORDER BY position`,
      [product.id],
    );
    gallery = [
      product.primary_image_url,
      product.catalog_image_url,
      ...grows.map((r) => r.url),
      ...variants.map((v) => v.preview_image_url),
    ].filter(Boolean);
    gallery = [...new Set(gallery)];
  } finally {
    await c.end();
  }

  if (product.ebay_status === "active" && product.ebay_listing_id) {
    console.log("Already active on eBay", product.ebay_listing_id);
    return;
  }

  const listable = variants.filter((v) => v.qty > 0);
  if (!listable.length) throw new Error("No KK-0059B variants with virtual channel qty > 0");

  console.log({
    code: CODE,
    priceCents: PRICE_CENTS,
    variants: listable.map((v) => ({ sku: v.sku, color: v.option_value, qty: v.qty })),
    imageCount: gallery.length,
    keepWebsiteHidden: product.is_active === false,
  });

  const token = await adminAccessToken(env);
  const weightLb = Math.max(0.1, Number(product.weight_g || 20) / 453.592);
  const pkg = {
    dimensions: { width: 4, length: 6, height: 1, unit: "INCH" },
    weight: { value: Number(weightLb.toFixed(2)), unit: "POUND" },
    shippingIrregular: false,
  };
  const policies = { fulfillmentPolicyId: FREE_SHIPPING_POLICY_ID };

  for (const v of listable) {
    console.log(`→ create_item ${v.sku} qty=${v.qty}`);
    const images = [v.preview_image_url, ...gallery].filter(Boolean);
    assertOk(
      `create_item ${v.sku}`,
      await ebay(env, token, {
        action: "create_item",
        sku: v.sku,
        product: {
          title: TITLE,
          description: DESCRIPTION,
          condition: "NEW",
          quantity: v.qty,
          imageUrls: [...new Set(images)].slice(0, 12),
          aspects: { ...BASE_ASPECTS, Color: [v.option_value] },
        },
        packageWeightAndSize: pkg,
      }),
    );
  }

  const variantSKUs = listable.map((v) => v.sku);
  const variantQuantities = Object.fromEntries(listable.map((v) => [v.sku, v.qty]));

  console.log("→ create_item_group", GROUP_KEY);
  assertOk(
    "create_item_group",
    await ebay(env, token, {
      action: "create_item_group",
      inventoryItemGroupKey: GROUP_KEY,
      title: TITLE,
      description: DESCRIPTION,
      imageUrls: gallery.slice(0, 24),
      aspects: BASE_ASPECTS,
      variantSKUs,
      variesBy: {
        aspectsImageVariesBy: ["Color"],
        specifications: [{ name: "Color", values: listable.map((v) => v.option_value) }],
      },
      baseProductCode: CODE,
    }),
  );

  console.log("→ create_group_offer");
  assertOk(
    "create_group_offer",
    await ebay(env, token, {
      action: "create_group_offer",
      inventoryItemGroupKey: GROUP_KEY,
      variantSKUs,
      categoryId: CATEGORY_ID,
      variantQuantities,
      priceCents: PRICE_CENTS,
      policies,
      storeCategoryNames: [STORE_CATEGORY],
      baseProductCode: CODE,
    }),
  );

  console.log("→ publish_group");
  const pub = assertOk(
    "publish_group",
    await ebay(env, token, {
      action: "publish_group",
      inventoryItemGroupKey: GROUP_KEY,
      sku: CODE,
      categoryId: CATEGORY_ID,
      priceCents: PRICE_CENTS,
      variantQuantities,
    }),
  );
  const listingId = pub.data?.listingId || pub.data?.listing?.listingId;
  if (!listingId) throw new Error(`publish_group returned no listingId: ${JSON.stringify(pub.data)}`);

  const c2 = await connectPgClient();
  try {
    await c2.query(
      `UPDATE products
       SET ebay_price_cents = $2,
           ebay_category_id = $3,
           ebay_item_group_key = $4,
           ebay_sku = COALESCE(ebay_sku, $1),
           ebay_store_category = $5,
           updated_at = NOW()
       WHERE code = $1`,
      [CODE, PRICE_CENTS, CATEGORY_ID, GROUP_KEY, STORE_CATEGORY],
    );
  } finally {
    await c2.end();
  }

  await callFn(env, token, "sync-ebay-listing-inventory-cache", {
    productIds: [product.id],
  }).catch((e) => console.warn("cache refresh warning:", e.message));

  const c3 = await connectPgClient();
  try {
    const { rows } = await c3.query(
      `SELECT code, is_active, ebay_status, ebay_listing_id, ebay_offer_id,
              ebay_item_group_key, ebay_category_id, ebay_price_cents
       FROM products WHERE code = $1`,
      [CODE],
    );
    const offers = await ebay(env, token, {
      action: "get_offers",
      inventoryItemGroupKey: GROUP_KEY,
      productCode: CODE,
    });
    const live = (offers.data?.offers || []).map((o) => ({
      sku: o.sku,
      status: o.status,
      price: o.pricingSummary?.price,
      qty: o.availableQuantity,
      listingId: o.listing?.listingId || o.listingId,
      fulfillmentPolicyId: o.listingPolicies?.fulfillmentPolicyId,
    }));
    console.log(
      JSON.stringify(
        {
          ok: true,
          listingUrl: `https://www.ebay.com/itm/${listingId}`,
          product: rows[0],
          offers: live,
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
