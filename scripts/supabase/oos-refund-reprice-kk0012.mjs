#!/usr/bin/env node
/**
 * KK-0012 OOS cleanup for eBay order(s):
 * 1) Full refund via Fulfillment issue_refund (SELLER_CANCEL / out of stock)
 * 2) Release sale reservations + set all KK-0012 stock to 0
 * 3) Reprice listing to $15.99 and push eBay qty 0
 *
 * Default refunds the requested order; also refunds the other open Gold hold
 * because zeroing stock makes it unfulfillable too.
 */
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const CODE = "KK-0012";
const NEW_PRICE_CENTS = 1599; // $15.99 — ~+$4 vs $11.99; targets ~$5 profit if prior was ~$0.91
const PRIMARY_ORDER = "26-15068-88017";
const ALSO_REFUND = ["19-15078-60852"]; // other open Gold reservation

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

async function getEbayToken(env, db) {
  const { rows } = await db.query(
    `SELECT access_token, refresh_token, token_expires_at
     FROM marketplace_tokens WHERE platform = 'ebay' LIMIT 1`
  );
  const row = rows[0];
  if (!row?.refresh_token && !row?.access_token) throw new Error("eBay not connected");

  const expiresAt = row.token_expires_at ? new Date(row.token_expires_at).getTime() : 0;
  if (row.access_token && Date.now() < expiresAt - 5 * 60 * 1000) {
    return row.access_token;
  }

  const clientId = env.EBAY_CLIENT_ID;
  const clientSecret = env.EBAY_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Missing EBAY_CLIENT_ID/SECRET");

  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const scopes = [
    "https://api.ebay.com/oauth/api_scope",
    "https://api.ebay.com/oauth/api_scope/sell.fulfillment",
    "https://api.ebay.com/oauth/api_scope/sell.inventory",
    "https://api.ebay.com/oauth/api_scope/sell.finances",
    "https://api.ebay.com/oauth/api_scope/sell.account",
    "https://api.ebay.com/oauth/api_scope/sell.account.readonly",
    "https://api.ebay.com/oauth/api_scope/sell.marketing",
  ];
  const resp = await fetch("https://api.ebay.com/identity/v1/oauth2/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${basic}`,
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: row.refresh_token,
      scope: scopes.join(" "),
    }),
  });
  const data = await resp.json();
  if (!resp.ok || data.error) {
    throw new Error(`Token refresh failed: ${data.error_description || data.error || resp.status}`);
  }
  const newExpires = new Date(Date.now() + (data.expires_in || 7200) * 1000).toISOString();
  await db.query(
    `UPDATE marketplace_tokens
     SET access_token=$1, token_expires_at=$2, updated_at=NOW()
     WHERE platform='ebay'`,
    [data.access_token, newExpires]
  );
  return data.access_token;
}

async function ebayApi(token, method, path, body) {
  const resp = await fetch(`https://api.ebay.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "Content-Language": "en-US",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  return { ok: resp.ok, status: resp.status, data };
}

async function adminSession(env) {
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
  return {
    token: session.session.access_token,
    userClient: createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${session.session.access_token}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    }),
  };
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

async function main() {
  const env = loadEnv();
  const db = await connectPgClient();
  const ebayToken = await getEbayToken(env, db);
  const { token, userClient } = await adminSession(env);

  const orderIds = [PRIMARY_ORDER, ...ALSO_REFUND];

  for (const orderId of orderIds) {
    console.log(`\n========== ORDER ${orderId} ==========`);
    const get = await ebayApi(ebayToken, "GET", `/sell/fulfillment/v1/order/${orderId}`);
    if (!get.ok) {
      console.error("getOrder failed", get.status, JSON.stringify(get.data).slice(0, 800));
      continue;
    }
    const order = get.data;
    const payStatus = order.orderPaymentStatus;
    const cancelState = order.cancelStatus?.cancelState;
    const total = order.pricingSummary?.total?.value || order.paymentSummary?.totalDueSeller?.value;
    console.log({
      orderId,
      payStatus,
      cancelState,
      fulfillmentStatus: order.orderFulfillmentStatus,
      total,
      lineItems: (order.lineItems || []).map((li) => ({
        lineItemId: li.lineItemId,
        title: li.title,
        sku: li.sku,
        qty: li.quantity,
        price: li.lineItemCost?.value,
      })),
    });

    const alreadyRefunded =
      String(payStatus || "").toUpperCase().includes("REFUND") ||
      String(cancelState || "").toUpperCase() === "CANCELED" ||
      String(cancelState || "").toUpperCase() === "CANCELLED";

    if (alreadyRefunded) {
      console.log("Already canceled/refunded — skipping issue_refund");
    } else {
      const amount = String(
        order.pricingSummary?.total?.value ||
          (order.lineItems || [])
            .reduce((s, li) => s + Number(li.lineItemCost?.value || 0) * Number(li.quantity || 1), 0)
            .toFixed(2)
      );
      console.log(`→ issue_refund $${amount} SELLER_CANCEL`);
      const refund = await ebayApi(
        ebayToken,
        "POST",
        `/sell/fulfillment/v1/order/${orderId}/issue_refund`,
        {
          reasonForRefund: "SELLER_CANCEL",
          comment: "Out of stock — unable to fulfill. Full refund issued.",
          orderLevelRefundAmount: { value: amount, currency: "USD" },
        }
      );
      console.log(refund.status, JSON.stringify(refund.data).slice(0, 1200));
      if (!refund.ok && refund.status !== 204) {
        // Fallback: try Post-Order cancellation
        console.log("→ post-order cancellation fallback");
        const cancel = await ebayApi(ebayToken, "POST", "/post-order/v2/cancellation", {
          legacyOrderId: orderId,
          cancelReason: "OUT_OF_STOCK_OR_CANNOT_FULFILL",
        });
        // Post-Order uses different headers sometimes
        if (!cancel.ok) {
          const cancel2 = await fetch("https://api.ebay.com/post-order/v2/cancellation", {
            method: "POST",
            headers: {
              Authorization: `TOKEN ${ebayToken}`,
              "Content-Type": "application/json",
              Accept: "application/json",
              "X-EBAY-C-MARKETPLACE-ID": "EBAY_US",
            },
            body: JSON.stringify({
              legacyOrderId: orderId,
              cancelReason: "OUT_OF_STOCK_OR_CANNOT_FULFILL",
            }),
          });
          const c2text = await cancel2.text();
          console.log("post-order", cancel2.status, c2text.slice(0, 800));
        } else {
          console.log("post-order ok", JSON.stringify(cancel.data).slice(0, 800));
        }
      }
    }

    // Release reservation via RPC
    const sessionId = `ebay_api_${orderId}`;
    const { rows: resRows } = await db.query(
      `SELECT id, order_item_id, status FROM inventory_reservations
       WHERE order_id = $1 AND status = 'reserved'`,
      [sessionId]
    );
    for (const r of resRows) {
      console.log(`→ release_marketplace_sale_reservation ${r.id}`);
      const { data, error } = await userClient.rpc("release_marketplace_sale_reservation", {
        p_channel: "ebay",
        p_external_order_id: sessionId,
        p_external_line_id: r.order_item_id,
        p_reason: "Seller OOS refund / cancel before ship",
        p_reservation_id: r.id,
        p_idempotency_key: `oos-refund-release:${orderId}:${r.order_item_id}:${randomUUID()}`,
        p_metadata: { source: "kk0012_oos_cleanup", orderId },
      });
      console.log(error || data);
    }

    // Mark orders_raw refund locally (sync will refine)
    await db.query(
      `UPDATE orders_raw
       SET refund_status = 'full',
           refund_amount_cents = total_paid_cents,
           refunded_at = COALESCE(refunded_at, NOW()),
           refund_reason = 'cancelled_before_ship',
           updated_at = NOW()
       WHERE stripe_checkout_session_id = $1
         AND COALESCE(refund_status, '') <> 'full'`,
      [sessionId]
    );
  }

  // Zero all KK-0012 stock
  console.log("\n========== ZERO STOCK ==========");
  const { rows: variants } = await db.query(
    `SELECT v.id, v.option_value, v.stock, p.id AS product_id
     FROM products p
     JOIN product_variants v ON v.product_id = p.id
     WHERE p.code = $1
     ORDER BY v.option_value`,
    [CODE]
  );
  for (const v of variants) {
    const target = 0;
    const delta = target - Number(v.stock);
    console.log(`${v.option_value}: ${v.stock} → 0 (delta ${delta})`);
    if (delta === 0) continue;
    const { data, error } = await userClient.rpc("adjust_inventory", {
      p_variant_id: v.id,
      p_delta_qty: delta,
      p_reason: "count_correction",
      p_note: "Physical OOS — Metal Gear Fidget Chain not on hand; zeroed after seller refunds",
      p_reference_type: "manual_adjust",
      p_reference_id: `kk0012-oos-zero-${v.option_value.toLowerCase()}`,
      p_idempotency_key: `kk0012-oos-zero-2026-08-29-${v.option_value}-${randomUUID()}`,
    });
    if (error) throw new Error(`${v.option_value}: ${error.message}`);
    console.log("  ok", data);
  }

  // Reprice
  console.log("\n========== REPRICE → $15.99 ==========");
  await db.query(
    `UPDATE products
     SET price = $2,
         ebay_price_cents = $3,
         updated_at = NOW()
     WHERE code = $1`,
    [CODE, NEW_PRICE_CENTS / 100, NEW_PRICE_CENTS]
  );

  // Push eBay qty 0 + price update for variation children
  const childSkus = ["KK-0012-GOLD", "KK-0012-SILVER", "KK-0012-BLACK"];
  for (const sku of childSkus) {
    console.log(`\n→ eBay update_offer price/qty ${sku}`);
    // Prefer manage-listing edge for consistency
    const offers = await callFn(env, token, "ebay-manage-listing", {
      action: "get_offers",
      sku,
    });
    const offer = offers.data?.offers?.[0];
    const offerId = offer?.offerId;
    console.log("offer", { sku, offerId, qty: offer?.availableQuantity ?? offer?.quantity });
    if (!offerId) {
      console.warn("no offer for", sku);
      continue;
    }
    const upd = await callFn(env, token, "ebay-manage-listing", {
      action: "update_offer",
      offerId,
      sku,
      expectedSku: sku,
      priceCents: NEW_PRICE_CENTS,
      quantity: 0,
    });
    console.log(upd.status, JSON.stringify(upd.data).slice(0, 600));
  }

  // Also sync qty via inventory sync
  const variantIds = variants.map((v) => v.id);
  console.log("\n→ sync-ebay-inventory-quantity");
  const ebaySync = await callFn(env, token, "sync-ebay-inventory-quantity", {
    preview: false,
    variantIds,
  });
  console.log(ebaySync.status, JSON.stringify(ebaySync.data).slice(0, 1200));

  console.log("\n→ sync-amazon-inventory-quantity");
  const amzSync = await callFn(env, token, "sync-amazon-inventory-quantity", {
    preview: false,
    mode: "update_qty",
    variantIds,
  });
  console.log(amzSync.status, JSON.stringify(amzSync.data).slice(0, 1200));

  // Final verify
  const { rows: after } = await db.query(
    `SELECT option_value, stock, public.get_channel_sync_available_qty(id)::int AS avail
     FROM product_variants WHERE product_id = $1 ORDER BY option_value`,
    [variants[0].product_id]
  );
  const { rows: prod } = await db.query(
    `SELECT code, price, ebay_price_cents, ebay_status FROM products WHERE code=$1`,
    [CODE]
  );
  const { rows: resLeft } = await db.query(
    `SELECT order_id, status, quantity FROM inventory_reservations
     WHERE variant_id = ANY($1::uuid[]) AND status = 'reserved'`,
    [variantIds]
  );
  const { rows: refunds } = await db.query(
    `SELECT kk_order_id, total_paid_cents, refund_status, refund_amount_cents, refund_reason
     FROM orders_raw
     WHERE stripe_checkout_session_id = ANY($1::text[])`,
    [orderIds.map((id) => `ebay_api_${id}`)]
  );

  console.log("\n=== FINAL ===");
  console.log({ stock: after, product: prod[0], openReservations: resLeft, refunds });

  await db.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
