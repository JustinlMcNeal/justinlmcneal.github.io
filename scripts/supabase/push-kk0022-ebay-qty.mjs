#!/usr/bin/env node
/**
 * Push KK-0022 eBay variation child qtys via inventory item + offer update.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const PRODUCT_ID = "e101641d-7ba4-4ee0-b47c-5907e6b56baa";
const TARGETS = [
  { sku: "KK-0022-KHAKI", offerId: "157404874011", qty: 2 },
  { sku: "KK-0022-WHITE", offerId: "157404881011", qty: 0 },
  { sku: "KK-0022-BROWN", offerId: "157404876011", qty: 0 },
];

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

async function adminToken(env) {
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const client = await connectPgClient();
  const { rows } = await client.query(`
    SELECT email FROM auth.users
    WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean, false) = true
    ORDER BY created_at LIMIT 1`);
  await client.end();
  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: rows[0].email,
  });
  if (error) throw error;
  const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: session, error: vErr } = await anon.auth.verifyOtp({
    token_hash: data?.properties?.hashed_token,
    type: "magiclink",
  });
  if (vErr) throw vErr;
  return session.session.access_token;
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
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}

const env = loadEnv();
const token = await adminToken(env);
const c = await connectPgClient();

for (const t of TARGETS) {
  console.log(`\n=== GET item ${t.sku} ===`);
  const get = await callFn(env, token, "ebay-manage-listing", {
    action: "get_item",
    sku: t.sku,
  });
  console.log(get.status, JSON.stringify(get.data).slice(0, 800));

  const item = get.data?.item || get.data?.data || get.data;
  const product = item?.product || {};
  console.log(`\n=== UPDATE item qty ${t.sku} → ${t.qty} ===`);
  const upd = await callFn(env, token, "ebay-manage-listing", {
    action: "update_item",
    sku: t.sku,
    product: {
      title: product.title,
      description: product.description,
      imageUrls: product.imageUrls,
      aspects: product.aspects,
      condition: item?.condition || "NEW",
      quantity: t.qty,
    },
  });
  console.log(upd.status, JSON.stringify(upd.data).slice(0, 800));

  // update_offer uses positiveQuantity (rejects 0) — only push when qty > 0
  if (t.qty > 0) {
    console.log(`\n=== UPDATE offer ${t.offerId} qty ${t.qty} ===`);
    const offer = await callFn(env, token, "ebay-manage-listing", {
      action: "update_offer",
      offerId: t.offerId,
      sku: t.sku,
      expectedSku: t.sku,
      listingId: "377146294377",
      quantity: t.qty,
    });
    console.log(offer.status, JSON.stringify(offer.data).slice(0, 1000));
  } else {
    // Retry variation_child_update_qty for zero (uses bulk_update_price_quantity)
    console.log(`\n=== variation_child_update_qty ${t.sku} → 0 ===`);
    const { rows: v } = await c.query(
      `SELECT variant_id FROM ebay_listing_inventory_cache
       WHERE product_id = $1 AND ebay_sku = $2 LIMIT 1`,
      [PRODUCT_ID, t.sku],
    );
    if (v[0]?.variant_id) {
      const zero = await callFn(env, token, "sync-ebay-inventory-quantity", {
        preview: false,
        mode: "variation_child_update_qty",
        productId: PRODUCT_ID,
        variantId: v[0].variant_id,
        quantity: 0,
      });
      console.log(zero.status, JSON.stringify(zero.data).slice(0, 1000));
    }
  }
}

console.log("\n=== refresh cache ===");
const cache = await callFn(env, token, "sync-ebay-listing-inventory-cache", {
  productIds: [PRODUCT_ID],
});
console.log(cache.status, JSON.stringify(cache.data).slice(0, 800));

const { rows } = await c.query(
  `SELECT ebay_sku, current_qty, available_qty, listing_status
   FROM ebay_listing_inventory_cache WHERE product_id = $1 ORDER BY ebay_sku`,
  [PRODUCT_ID],
);
console.log("CACHE AFTER", rows);
await c.end();
