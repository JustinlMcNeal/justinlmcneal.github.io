#!/usr/bin/env node
/**
 * Reconcile + push OOS for order `KKO-460640` / product `KK_0066` (Black).
 *
 * Why reconcile: computed available != 0, but you want marketplace qty = 0.
 * We make computed available become 0 by setting on-hand stock = total active
 * non-shadow reserved quantity for the variant (so on_hand - reserved = 0).
 *
 * Then we:
 *  - sync-amazon-inventory-quantity (mode:update_qty)
 *  - sync-ebay-listing-inventory-cache + sync-ebay-inventory-quantity
 *
 * Finally verify:
 *  - Amazon fbm_quantity for mapped listings
 *  - rely on eBay sync output (targetQty / availableQty)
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
    const val = m[2].replace(/^[\"']|[\"']$/g, "").trim();
    if (val && (!env[m[1]] || !String(env[m[1]]).trim())) env[m[1]] = val;
  }
  Object.assign(process.env, env);
  return env;
}

const ORDER_KKO = "KKO-460640";
const PRODUCT_CODES = ["KK_0066", "KK-0066"];
const TARGET_COLOR = "Black";

function loadProductCodes() {
  return PRODUCT_CODES;
}

async function adminAccessToken(env, db) {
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

  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  if (error) throw error;

  const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: session, error: verifyErr } = await anon.auth.verifyOtp({
    token_hash: data?.properties?.hashed_token,
    type: "magiclink",
  });
  if (verifyErr) throw verifyErr;

  const token = session.session.access_token;
  const userClient = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  return { token, userClient };
}

async function callEdge(env, token, fnName, body) {
  const resp = await fetch(`${env.SUPABASE_URL}/functions/v1/${fnName}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: env.SUPABASE_ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  return { status: resp.status, data };
}

async function main() {
  const env = loadEnv();
  const db = await connectPgClient();

  const orderRow = (
    await db.query(
      `
      SELECT id, kk_order_id, stripe_checkout_session_id
      FROM orders_raw
      WHERE kk_order_id = $1
      LIMIT 1
      `,
      [ORDER_KKO],
    )
  ).rows[0];
  if (!orderRow?.stripe_checkout_session_id) throw new Error(`No order found for ${ORDER_KKO}`);

  const stripeSessionId = orderRow.stripe_checkout_session_id;

  // Resolve the exact variant_id for KK_0066 Black from this KK order.
  const targetLines = (
    await db.query(
      `
      SELECT li.stripe_line_item_id,
             li.variant_id,
             v.option_value,
             p.code
      FROM line_items_raw li
      LEFT JOIN product_variants v ON v.id = li.variant_id
      LEFT JOIN products p ON p.id = v.product_id
      WHERE li.stripe_checkout_session_id = $1
        AND p.code = ANY($2::text[])
      `,
      [stripeSessionId, loadProductCodes()],
    )
  ).rows;

  const blackLine = targetLines.find(
    (r) => r.variant_id && String(r.option_value || "").toLowerCase() === TARGET_COLOR.toLowerCase(),
  );

  if (!blackLine?.variant_id) {
    throw new Error(`Could not find ${TARGET_COLOR} variant_id for ${ORDER_KKO}`);
  }

  const variantId = blackLine.variant_id;
  const lineItemId = blackLine.stripe_line_item_id || null;

  const variantInfo = (
    await db.query(
      `
      SELECT p.code,
             p.id AS product_id,
             v.id AS variant_id,
             v.option_value,
             v.stock::int AS on_hand,
             public.get_channel_sync_available_qty(v.id)::int AS available
      FROM products p
      JOIN product_variants v ON v.product_id = p.id
      WHERE v.id = $1
      LIMIT 1
      `,
      [variantId],
    )
  ).rows[0];

  if (!variantInfo) throw new Error("Missing variantInfo");

  const reservedTotals = (
    await db.query(
      `
      SELECT
        COALESCE(SUM(quantity::int),0) AS reserved_qty_non_shadow
      FROM inventory_reservations
      WHERE variant_id = $1
        AND status = 'reserved'
        AND is_shadow = false
      `,
      [variantId],
    )
  ).rows[0];
  const reservedQty = Number(reservedTotals.reserved_qty_non_shadow) || 0;

  console.log("=== BEFORE RECONCILE ===");
  console.log({
    ORDER_KKO,
    stripeSessionId,
    lineItemId,
    variant: { code: variantInfo.code, option_value: variantInfo.option_value, variantId },
    on_hand: variantInfo.on_hand,
    available: variantInfo.available,
    reservedQtyNonShadow: reservedQty,
  });

  // Make available become 0 by setting on-hand = reserved non-shadow.
  const targetOnHand = reservedQty;
  const delta = targetOnHand - variantInfo.on_hand;

  const { token: edgeToken, userClient } = await adminAccessToken(env, db);

  if (delta !== 0) {
    console.log("\n=== ADJUST INVENTORY (on_hand -> reservedQty) ===");
    console.log({ targetOnHand, delta });

    const idempotencyKey = `oos_reconcile:${ORDER_KKO}:${variantId}:${targetOnHand}:${Date.now()}`;
    const adj = await userClient.rpc("adjust_inventory", {
      p_variant_id: variantId,
      p_delta_qty: delta,
      p_reason: "count_correction",
      p_note: `Set on_hand to total reserved qty so available becomes 0 for marketplace OOS push (order ${ORDER_KKO}).`,
      p_reference_type: "manual_adjust",
      p_reference_id: `oos-kk0066-black-${ORDER_KKO}`,
      p_idempotency_key: idempotencyKey,
    });

    if (adj.error) throw new Error(adj.error.message || String(adj.error));
    console.log("adjust_inventory ok", adj.data ?? adj);
    // Re-read available
    const after = (
      await db.query(
        `
        SELECT v.stock::int AS on_hand,
               public.get_channel_sync_available_qty(v.id)::int AS available
        FROM product_variants v
        WHERE v.id = $1
        `,
        [variantId],
      )
    ).rows[0];
    console.log("=== AFTER RECONCILE ===", after);

  } else {
    console.log("\n=== NO ADJUST NEEDED ===");
  }

  console.log("\n=== SYNC AMAZON FBM QTY ===");
  const amz = await callEdge(env, edgeToken, "sync-amazon-inventory-quantity", {
    preview: false,
    mode: "update_qty",
    variantIds: [variantId],
  });
  console.log("amazon sync", amz.status, amz.data);

  console.log("\n=== SYNC EBAY QTY ===");
  // Refresh cache for the variant’s product_id
  await callEdge(env, edgeToken, "sync-ebay-listing-inventory-cache", {
    productId: variantInfo.product_id,
  });

  const ebay = await callEdge(env, edgeToken, "sync-ebay-inventory-quantity", {
    preview: false,
    variantIds: [variantId],
  });
  console.log("ebay sync", ebay.status, JSON.stringify(ebay.data, null, 2));

  // Verification reads
  console.log("\n=== VERIFY AMAZON LISTINGS ===");
  const amzRows = (
    await db.query(
      `
      SELECT l.seller_sku,
             l.listing_status,
             l.listing_status_buyable,
             l.fbm_quantity,
             l.asin,
             m.mapping_status,
             m.kk_sku,
             m.kk_variant_id
      FROM amazon_listings l
      LEFT JOIN amazon_listing_mappings m ON m.amazon_listing_id = l.id
      WHERE m.kk_variant_id = $1
         OR l.kk_variant_id = $1
      ORDER BY l.updated_at DESC
      LIMIT 20
      `,
      [variantId],
    )
  ).rows;
  console.log(JSON.stringify(amzRows, null, 2));

  await db.end();
}

main().catch((e) => {
  console.error("OOS sync failed:", e);
  process.exit(1);
});

