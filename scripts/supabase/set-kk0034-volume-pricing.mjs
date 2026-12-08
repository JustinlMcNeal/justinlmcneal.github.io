#!/usr/bin/env node
/**
 * Create eBay VOLUME_DISCOUNT on KK-0034 bronze challenge coin.
 * Tiers: buy 2+ → 10% off, buy 3+ → 15% off, buy 4+ → 20% off
 * (eBay VOLUME_DISCOUNT requires consecutive minQuantity 1..N; no skipping to 5)
 * (vs $13.32 sticker → ~$11.99 / ~$11.32 / ~$10.66 each)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const CODE = "KK-0034";
const TIERS = [
  { minQuantity: 2, percentOff: 10 },
  { minQuantity: 3, percentOff: 15 },
  { minQuantity: 4, percentOff: 20 },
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
  return { ok: resp.ok && data.success !== false, status: resp.status, data };
}

async function main() {
  const env = loadEnv();
  const c = await connectPgClient();
  const { rows } = await c.query(
    `SELECT code, ebay_listing_id, ebay_status, ebay_price_cents, ebay_volume_promo_id
     FROM products WHERE code = $1`,
    [CODE]
  );
  const product = rows[0];
  await c.end();
  if (!product?.ebay_listing_id) throw new Error("KK-0034 has no eBay listing");
  if (product.ebay_status !== "active") throw new Error(`KK-0034 ebay_status=${product.ebay_status}`);

  const token = await adminToken(env);
  const listingId = product.ebay_listing_id;
  const sticker = (Number(product.ebay_price_cents) || 1332) / 100;

  console.log({
    code: CODE,
    listingId,
    sticker,
    existingPromo: product.ebay_volume_promo_id,
    tiers: TIERS,
    approx: TIERS.map((t) => ({
      ...t,
      each: Number((sticker * (1 - t.percentOff / 100)).toFixed(2)),
      forQty: Number((sticker * (1 - t.percentOff / 100) * t.minQuantity).toFixed(2)),
    })),
  });

  // If a promo already exists, update it; else create
  let result;
  if (product.ebay_volume_promo_id) {
    console.log("→ update_volume_discount", product.ebay_volume_promo_id);
    result = await ebay(env, token, {
      action: "update_volume_discount",
      promotionId: product.ebay_volume_promo_id,
      listingId,
      tiers: TIERS,
    });
  } else {
    console.log("→ create_volume_discount");
    result = await ebay(env, token, {
      action: "create_volume_discount",
      listingId,
      tiers: TIERS,
      productCode: CODE,
    });
  }
  console.log(JSON.stringify(result.data, null, 2));
  if (!result.ok) throw new Error(`Volume pricing failed: ${JSON.stringify(result.data)}`);

  const promoId = result.data?.promotionId || product.ebay_volume_promo_id;
  if (promoId) {
    const get = await ebay(env, token, {
      action: "get_volume_discount",
      promotionId: promoId,
    });
    console.log("\n=== LIVE PROMO ===");
    console.log(
      JSON.stringify(
        {
          promotionId: promoId,
          status: get.data?.promotion?.promotionStatus,
          name: get.data?.promotion?.name,
          rules: get.data?.promotion?.discountRules,
        },
        null,
        2
      )
    );
  }

  const c2 = await connectPgClient();
  const { rows: after } = await c2.query(
    `SELECT code, ebay_listing_id, ebay_volume_promo_id FROM products WHERE code = $1`,
    [CODE]
  );
  console.log("\nDB", after[0]);
  await c2.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
