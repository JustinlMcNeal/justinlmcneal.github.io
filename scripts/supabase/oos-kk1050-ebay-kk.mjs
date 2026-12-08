#!/usr/bin/env node
/**
 * KK-1050 Plush Flower Bouquet — physical OOS for future sales.
 * Finalize completed sale holds (no refunds), count-correct KK to 0,
 * hide on KK website, push eBay qty 0. Does not touch Amazon.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const CODE = "KK-1050";

function loadEnv() {
  for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    const val = m[2].replace(/^["']|["']$/g, "").trim();
    if (val && !process.env[m[1]]) process.env[m[1]] = val;
  }
}

async function adminClients(env, db) {
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { rows } = await db.query(`
    SELECT email FROM auth.users
    WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean, false) = true
    ORDER BY created_at LIMIT 1
  `);
  const email = rows[0]?.email;
  if (!email) throw new Error("No admin email");
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: session, error: vErr } = await anon.auth.verifyOtp({
    token_hash: data?.properties?.hashed_token,
    type: "magiclink",
  });
  if (vErr) throw vErr;
  const token = session.session.access_token;
  const userClient = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return { token, userClient };
}

async function callEdge(env, token, name, body) {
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

async function snapshot(db, variantId) {
  const { rows } = await db.query(
    `
    SELECT p.id AS product_id, p.code, p.name, p.is_active,
           v.id AS variant_id, v.option_value, v.stock::int AS on_hand,
           public.get_channel_sync_available_qty(v.id)::int AS available
    FROM products p
    JOIN product_variants v ON v.product_id = p.id
    WHERE v.id = $1
    `,
    [variantId],
  );
  const reserved = (
    await db.query(
      `
      SELECT COALESCE(SUM(quantity), 0)::int AS qty
      FROM inventory_reservations
      WHERE variant_id = $1 AND status = 'reserved' AND COALESCE(is_shadow, false) = false
      `,
      [variantId],
    )
  ).rows[0].qty;
  return { ...rows[0], reserved };
}

async function main() {
  loadEnv();
  const env = process.env;
  const db = await connectPgClient();

  const product = (
    await db.query(
      `SELECT id, code, name, is_active, ebay_sku, ebay_listing_id, ebay_offer_id
       FROM products WHERE code = $1`,
      [CODE],
    )
  ).rows[0];
  if (!product) throw new Error(`Missing ${CODE}`);

  const variant = (
    await db.query(
      `SELECT id, option_value FROM product_variants
       WHERE product_id = $1 AND COALESCE(is_active, true) = true
       ORDER BY sort_order NULLS LAST, option_value`,
      [product.id],
    )
  ).rows[0];
  if (!variant) throw new Error(`No active variant for ${CODE}`);

  const holds = (
    await db.query(
      `
      SELECT id, channel, order_id, order_item_id, quantity, status
      FROM inventory_reservations
      WHERE variant_id = $1
        AND status = 'reserved'
        AND COALESCE(is_shadow, false) = false
      ORDER BY created_at
      `,
      [variant.id],
    )
  ).rows;

  console.log("=== BEFORE ===");
  console.log(await snapshot(db, variant.id));
  console.log("holds", holds);

  const { token, userClient } = await adminClients(env, db);

  console.log("\n=== FINALIZE HOLDS (no refunds) ===");
  for (const hold of holds) {
    const { data, error } = await userClient.rpc("finalize_kk_order_reservations", {
      p_order_id: hold.order_id,
      p_reference_id: `oos-kk1050-${hold.id.slice(0, 8)}`,
      p_source: "fulfillment",
      p_reservation_id: hold.id,
    });
    if (error) throw new Error(`finalize ${hold.order_id}: ${error.message}`);
    console.log(hold.channel, hold.order_id, data);
  }

  const afterFinalize = await snapshot(db, variant.id);
  console.log("\n=== AFTER FINALIZE ===", afterFinalize);

  const delta = 0 - Number(afterFinalize.on_hand);
  if (delta !== 0) {
    console.log("\n=== COUNT CORRECT TO 0 ===", { on_hand: afterFinalize.on_hand, delta });
    const { data, error } = await userClient.rpc("adjust_inventory", {
      p_variant_id: variant.id,
      p_delta_qty: delta,
      p_reason: "count_correction",
      p_note: "Physical count 0 after last KK-1050 package; leftover book qty was phantom. No refunds.",
      p_reference_type: "manual_adjust",
      p_reference_id: "oos-kk1050-physical-zero",
      p_idempotency_key: `oos-kk1050-zero-${randomUUID()}`,
    });
    if (error) throw new Error(`adjust_inventory: ${error.message}`);
    console.log("adjust_inventory", data);
  }

  console.log("\n=== HIDE ON KK WEBSITE ===");
  const hide = await db.query(
    `UPDATE products SET is_active = false, updated_at = now() WHERE id = $1 RETURNING code, is_active`,
    [product.id],
  );
  console.log(hide.rows[0]);

  console.log("\n=== PUSH EBAY QTY 0 ===");
  await callEdge(env, token, "sync-ebay-listing-inventory-cache", {
    productId: product.id,
  });
  const ebaySync = await callEdge(env, token, "sync-ebay-inventory-quantity", {
    preview: false,
    mode: "update_qty",
    variantIds: [variant.id],
  });
  console.log("sync-ebay-inventory-quantity", ebaySync.status, JSON.stringify(ebaySync.data).slice(0, 1200));

  const getItem = await callEdge(env, token, "ebay-manage-listing", {
    action: "get_item",
    sku: product.ebay_sku || CODE,
  });
  const item = getItem.data?.item || getItem.data?.data || getItem.data;
  const productPayload = item?.product || {};
  if (productPayload.title) {
    const upd = await callEdge(env, token, "ebay-manage-listing", {
      action: "update_item",
      sku: product.ebay_sku || CODE,
      product: {
        title: productPayload.title,
        description: productPayload.description,
        imageUrls: productPayload.imageUrls,
        aspects: productPayload.aspects,
        condition: item?.condition || "NEW",
        quantity: 0,
      },
    });
    console.log("update_item qty 0", upd.status, JSON.stringify(upd.data).slice(0, 800));
  } else {
    console.log("get_item missing product payload", getItem.status, JSON.stringify(getItem.data).slice(0, 500));
  }

  await callEdge(env, token, "sync-ebay-listing-inventory-cache", {
    productId: product.id,
  });

  const after = await snapshot(db, variant.id);
  const cache = (
    await db.query(
      `SELECT ebay_sku, current_qty, available_qty, listing_status, last_synced_at
       FROM ebay_listing_inventory_cache
       WHERE product_id = $1
       ORDER BY last_synced_at DESC NULLS LAST`,
      [product.id],
    )
  ).rows;
  const leftoverHolds = (
    await db.query(
      `SELECT id, channel, order_id, status
       FROM inventory_reservations
       WHERE variant_id = $1 AND status = 'reserved' AND COALESCE(is_shadow, false) = false`,
      [variant.id],
    )
  ).rows;

  console.log("\n=== AFTER ===");
  console.log({ kk: after, ebayCache: cache, leftoverHolds, amazonUntouched: true });

  await db.end();
  if (after.on_hand !== 0 || after.available !== 0 || after.is_active !== false) {
    throw new Error("KK OOS verify failed");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
