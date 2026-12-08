#!/usr/bin/env node
/**
 * Push new KK-0034B primary gallery images to eBay + Amazon live listings.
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

async function adminToken(env) {
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const c = await connectPgClient();
  let email;
  try {
    const { rows } = await c.query(`
      SELECT email FROM auth.users
      WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean, false) = true
      ORDER BY created_at LIMIT 1`);
    email = rows[0]?.email;
  } finally {
    await c.end();
  }
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw new Error(error.message);
  const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: session, error: vErr } = await anon.auth.verifyOtp({
    token_hash: data?.properties?.hashed_token,
    type: "magiclink",
  });
  if (vErr) throw new Error(vErr.message);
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
const c = await connectPgClient();
let images = [];
let amazonListingId = null;
try {
  const { rows } = await c.query(`
    SELECT p.id, p.primary_image_url, p.ebay_sku, p.ebay_listing_id
    FROM products p WHERE p.code = 'KK-0034B'`);
  const p = rows[0];
  const g = await c.query(`
    SELECT url FROM product_gallery_images
    WHERE product_id = $1 AND is_active ORDER BY position`, [p.id]);
  images = [p.primary_image_url, ...g.rows.map((r) => r.url)].filter(Boolean);
  images = [...new Set(images)];
  console.log("Primary:", images[0]);
  console.log("Gallery count:", images.length);

  const al = await c.query(`
    SELECT id FROM amazon_listings WHERE seller_sku = 'KK-0034B' LIMIT 1`);
  amazonListingId = al.rows[0]?.id || null;
} finally {
  await c.end();
}

const token = await adminToken(env);

console.log("\n→ eBay update_item images");
const ebay = await callFn(env, token, "ebay-manage-listing", {
  action: "update_item",
  sku: "KK-0034B",
  product: {
    imageUrls: images.slice(0, 12),
  },
});
console.log(ebay.status, JSON.stringify(ebay.data).slice(0, 700));

if (amazonListingId) {
  console.log("\n→ Amazon patch images");
  const amazon = await callFn(env, token, "amazon-patch-listing", {
    amazonListingId,
    imageUrls: images.slice(0, 9),
    live: true,
  });
  console.log(amazon.status, JSON.stringify(amazon.data).slice(0, 700));
} else {
  console.log("No amazon_listings row for KK-0034B — skip Amazon patch");
}
