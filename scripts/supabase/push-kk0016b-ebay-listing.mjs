#!/usr/bin/env node
/**
 * Push KK-0016B Fuzzy 2-pack to eBay as a Color variation group.
 * Price $24.99, free-shipping fulfillment policy, qty = virtual_bundle_available.
 *
 * Usage: node scripts/supabase/push-kk0016b-ebay-listing.mjs
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

const CODE = "KK-0016B";
const GROUP_KEY = "KK-0016B-GROUP";
const CATEGORY_ID = "45230"; // same as KK-0016 beanie
const PRICE = 24.99;
const PRICE_CENTS = Math.round(PRICE * 100);
const FREE_FULFILLMENT_POLICY_ID = "266551432012";
const TITLE =
  "Fuzzy Cat Ear Beanie 2-Pack Shaggy Knit Winter Hat Women Y2K Cute Kitty Ears";
const DESCRIPTION = `<p>Same-color Fuzzy Cat Ear Beanie 2-pack. Choose Black/White, White/Pink, or Black/Green and get two matching beanies in one order with free shipping.</p>
<p>Soft shaggy knit with cute kitty-ear silhouette. One size stretch fit for women. Singles are also listed separately if you only need one.</p>`;

const SHARED_ASPECTS = {
  Pattern: ["Textured fuzzy (solid color)"],
  Occasion: ["Casual / Streetwear"],
  Size: ["One Size"],
  MPN: ["KK-0016B"],
  Accents: ["Cat-ear silhouette"],
  Vintage: ["No"],
  Brand: ["Unbranded"],
  Department: ["Women"],
  Type: ["Beanie"],
  Style: ["Cat Ear Beanie"],
  Theme: ["Cute / Kawaii"],
  Features: ["Cat ears; Fuzzy texture; Stretch fit; 2-pack"],
  Season: ["Fall; Winter"],
};

const PACKAGE = {
  dimensions: { width: 4, length: 6, height: 2, unit: "INCH" },
  weight: { value: 0.12, unit: "POUND" },
  shippingIrregular: false,
};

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

async function loadBundle() {
  const c = await connectPgClient();
  try {
    const { rows: products } = await c.query(
      `
      SELECT id, code, name, price, ebay_status, ebay_listing_id, ebay_offer_id,
             ebay_item_group_key, primary_image_url, catalog_image_url
      FROM products WHERE code = $1`,
      [CODE],
    );
    const product = products[0];
    if (!product) throw new Error(`${CODE} product missing — run setup first`);

    const { rows: variants } = await c.query(
      `
      SELECT v.id, v.sku, v.option_value, v.preview_image_url,
             public.get_channel_sync_available_qty(v.id)::int AS avail
      FROM product_variants v
      WHERE v.product_id = $1 AND v.is_active = true
      ORDER BY v.sort_order NULLS LAST, v.option_value`,
      [product.id],
    );

    const { rows: gallery } = await c.query(
      `
      SELECT url FROM product_gallery_images
      WHERE product_id = $1 AND is_active ORDER BY position`,
      [product.id],
    );

    return { product, variants, galleryUrls: gallery.map((r) => r.url) };
  } finally {
    await c.end();
  }
}

async function main() {
  if (TITLE.length > 80) throw new Error(`Title too long: ${TITLE.length}`);
  const env = loadEnv();
  const { product, variants, galleryUrls } = await loadBundle();

  if (product.ebay_status === "active" && product.ebay_listing_id) {
    console.log("Already active on eBay", product.ebay_listing_id);
    return;
  }

  const publishable = variants
    .map((v) => ({
      ...v,
      quantity: Math.max(0, Math.trunc(Number(v.avail) || 0)),
    }))
    .filter((v) => v.quantity > 0 && v.sku);

  if (publishable.length < 1) {
    throw new Error("No KK-0016B variants with virtual avail > 0");
  }

  const groupImages = [
    product.primary_image_url,
    product.catalog_image_url,
    ...galleryUrls,
    ...publishable.map((v) => v.preview_image_url),
  ].filter(Boolean);
  const uniqueGroupImages = [...new Set(groupImages)].slice(0, 24);

  const token = await adminAccessToken(env);
  const policies = { fulfillmentPolicyId: FREE_FULFILLMENT_POLICY_ID };

  console.log(
    "Pushing",
    CODE,
    "variants",
    publishable.map((v) => `${v.sku}@${v.quantity}`).join(", "),
  );

  for (const v of publishable) {
    const images = [
      ...new Set(
        [v.preview_image_url, product.primary_image_url, ...galleryUrls].filter(
          Boolean,
        ),
      ),
    ].slice(0, 24);
    console.log(`→ create_item ${v.sku} qty=${v.quantity}`);
    const result = await ebay(env, token, {
      action: "create_item",
      sku: v.sku,
      product: {
        title: TITLE,
        description: DESCRIPTION,
        condition: "NEW",
        quantity: v.quantity,
        imageUrls: images,
        aspects: { ...SHARED_ASPECTS, Color: [v.option_value] },
      },
      packageWeightAndSize: PACKAGE,
    });
    if (!result.ok) {
      const err = JSON.stringify(result.data);
      if (!/already exists|25004|25002/i.test(err)) {
        throw new Error(`create_item ${v.sku} failed: ${err}`);
      }
      console.warn(`  item may already exist — continuing`);
      // Keep qty in sync if item exists
      const upd = await ebay(env, token, {
        action: "update_item",
        sku: v.sku,
        product: {
          quantity: v.quantity,
          imageUrls: images,
          aspects: { ...SHARED_ASPECTS, Color: [v.option_value] },
        },
        packageWeightAndSize: PACKAGE,
      });
      if (!upd.ok) {
        console.warn(`  update_item warn: ${JSON.stringify(upd.data).slice(0, 400)}`);
      }
    } else {
      console.log("  ok");
    }
  }

  const variantSKUs = publishable.map((v) => v.sku);
  const colorValues = publishable.map((v) => v.option_value);
  const variantQuantities = Object.fromEntries(
    publishable.map((v) => [v.sku, v.quantity]),
  );
  variantQuantities[CODE] = publishable.reduce((s, v) => s + v.quantity, 0);

  const variesBy = {
    aspectsImageVariesBy: ["Color"],
    specifications: [{ name: "Color", values: colorValues }],
  };

  console.log("→ create_item_group", GROUP_KEY);
  let result = await ebay(env, token, {
    action: "create_item_group",
    inventoryItemGroupKey: GROUP_KEY,
    title: TITLE,
    description: DESCRIPTION,
    imageUrls: uniqueGroupImages,
    aspects: SHARED_ASPECTS,
    variantSKUs,
    variesBy,
    baseProductCode: CODE,
  });
  if (!result.ok) {
    const err = JSON.stringify(result.data);
    if (!/already exists|25002|25004/i.test(err)) {
      throw new Error(`create_item_group failed: ${err}`);
    }
    console.warn("Group may already exist — updating");
    result = await ebay(env, token, {
      action: "update_item_group",
      inventoryItemGroupKey: GROUP_KEY,
      title: TITLE,
      description: DESCRIPTION,
      imageUrls: uniqueGroupImages,
      aspects: SHARED_ASPECTS,
      variantSKUs,
      variesBy,
      baseProductCode: CODE,
    });
    if (!result.ok) {
      throw new Error(`update_item_group failed: ${JSON.stringify(result.data)}`);
    }
  }
  console.log("  group ok");

  console.log("→ create_group_offer");
  result = await ebay(env, token, {
    action: "create_group_offer",
    inventoryItemGroupKey: GROUP_KEY,
    variantSKUs,
    categoryId: CATEGORY_ID,
    variantQuantities,
    priceCents: PRICE_CENTS,
    policies,
    storeCategoryNames: ["Headwear"],
    baseProductCode: CODE,
  });
  console.log(JSON.stringify(result.data, null, 2).slice(0, 800));
  if (!result.ok) {
    throw new Error(`create_group_offer failed: ${JSON.stringify(result.data)}`);
  }

  console.log("→ publish_group");
  result = await ebay(env, token, {
    action: "publish_group",
    inventoryItemGroupKey: GROUP_KEY,
    sku: CODE,
    categoryId: CATEGORY_ID,
    priceCents: PRICE_CENTS,
    variantQuantities,
  });
  console.log(JSON.stringify(result.data, null, 2).slice(0, 1200));
  if (!result.ok) {
    throw new Error(`publish_group failed: ${JSON.stringify(result.data)}`);
  }

  const listingId = result.data?.listingId || result.data?.listing_id;
  const c = await connectPgClient();
  try {
    if (listingId) {
      await c.query(
        `
        UPDATE products SET
          ebay_listing_id = $2,
          ebay_item_group_key = $3,
          ebay_status = 'active',
          ebay_category_id = $4,
          ebay_price_cents = $5,
          price = $6,
          updated_at = now()
        WHERE code = $1
      `,
        [CODE, String(listingId), GROUP_KEY, CATEGORY_ID, PRICE_CENTS, PRICE],
      );
    }
    const { rows } = await c.query(
      `
      SELECT code, price, ebay_status, ebay_listing_id, ebay_item_group_key,
             ebay_category_id, ebay_price_cents
      FROM products WHERE code = $1`,
      [CODE],
    );
    const { rows: qtys } = await c.query(
      `
      SELECT sku, option_value,
             public.get_channel_sync_available_qty(id)::int AS avail
      FROM product_variants
      WHERE product_id = (SELECT id FROM products WHERE code = $1)
      ORDER BY sort_order`,
      [CODE],
    );
    console.log(
      JSON.stringify(
        {
          ok: true,
          listing: rows[0],
          variant_avail: qtys,
          published_qty: variantQuantities,
        },
        null,
        2,
      ),
    );
  } finally {
    await c.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
