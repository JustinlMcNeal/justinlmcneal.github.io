#!/usr/bin/env node
/**
 * After parcel 301338 receive: push Amazon + eBay qty for restocked variants
 * KK-0025 Silver, KK-0034 Bronze, KK-0023 Red/Blue/Purple.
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

async function main() {
  const env = loadEnv();
  const token = await adminAccessToken(env);
  const c = await connectPgClient();

  const { rows: variants } = await c.query(`
    SELECT p.code, p.id AS product_id, v.id AS variant_id, v.option_value, v.stock,
           public.get_channel_sync_available_qty(v.id) AS avail
    FROM products p
    JOIN product_variants v ON v.product_id = p.id AND COALESCE(v.is_active, true)
    WHERE p.code IN ('KK-0025','KK-0034','KK-0023')
    ORDER BY p.code, v.option_value`);
  console.log("variants", variants);

  const variantIds = variants.map((v) => v.variant_id);
  const productIds = [...new Set(variants.map((v) => v.product_id))];

  console.log("\n=== sync-amazon-inventory-quantity ===");
  const amz = await callFn(env, token, "sync-amazon-inventory-quantity", {
    preview: false,
    mode: "update_qty",
    variantIds,
  });
  console.log(amz.status, JSON.stringify(amz.data).slice(0, 2000));

  for (const productId of productIds) {
    console.log("\n=== sync-ebay-listing-inventory-cache", productId, "===");
    const cache = await callFn(env, token, "sync-ebay-listing-inventory-cache", {
      productId,
    });
    console.log(cache.status, JSON.stringify(cache.data).slice(0, 600));
  }

  console.log("\n=== sync-ebay-inventory-quantity ===");
  const ebay = await callFn(env, token, "sync-ebay-inventory-quantity", {
    preview: false,
    variantIds,
  });
  console.log(ebay.status, JSON.stringify(ebay.data).slice(0, 2000));

  await c.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
