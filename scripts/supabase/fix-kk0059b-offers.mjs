#!/usr/bin/env node
/**
 * Restore Amazon FBM offers on KK-0059B children (price 17.99 + virtual qty).
 * Uses amazon-patch-listing (PATCH when offer attrs already exist; PUT only for
 * true skeleton restores — PUT replaces the whole listings item).
 *
 * Usage: node scripts/supabase/fix-kk0059b-offers.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "tmp", "kk0059b-offers");
mkdirSync(OUT, { recursive: true });

const SELLER_ACCOUNT_ID = "eb9b296d-0a7b-4f7a-ab71-1de48a1afbac";
const MARKETPLACE_ID = "ATVPDKIKX0DER";
const PRICE = 17.99;
const CHILDREN = [
  { sellerSku: "KK-0059B-PNKYEL", variantSku: "KK-0059B-PNKYEL" },
  { sellerSku: "KK-0059B-LTBWHI", variantSku: "KK-0059B-LTBWHI" },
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

async function main() {
  const env = loadEnv();
  const token = await adminToken(env);
  const c = await connectPgClient();
  const results = [];

  for (const child of CHILDREN) {
    const { rows: variants } = await c.query(
      `SELECT id, stock, public.get_channel_sync_available_qty(id) AS avail
       FROM product_variants WHERE sku = $1 LIMIT 1`,
      [child.variantSku],
    );
    const variant = variants[0];
    if (!variant) throw new Error(`Missing variant ${child.variantSku}`);
    let qty = Math.max(0, Math.trunc(Number(variant.avail) || 0));
    if (qty === 0) {
      // fallback min component stock
      const { rows: comps } = await c.query(
        `SELECT cv.stock FROM inventory_bundle_rules br
         JOIN product_variants cv ON cv.id = br.component_variant_id
         WHERE br.bundle_variant_id = $1 AND br.is_active`,
        [variant.id],
      );
      const stocks = comps.map((r) => Number(r.stock) || 0);
      qty = stocks.length ? Math.min(...stocks) : 1;
    }
    qty = Math.max(1, qty);

    const { rows: listings } = await c.query(
      `SELECT id, seller_sku, asin, listing_status, listing_status_buyable, price, fbm_quantity
       FROM amazon_listings
       WHERE seller_account_id = $1 AND seller_sku = $2
         AND amazon_sku_absent_at IS NULL
       LIMIT 1`,
      [SELLER_ACCOUNT_ID, child.sellerSku],
    );
    const listing = listings[0];
    if (!listing) throw new Error(`Missing listing ${child.sellerSku}`);

    // Include KK storage image URLs so amazon-patch-listing uses PATCH (not
    // LISTING_OFFER_ONLY PUT). PUT fully replaces the listings item and can wipe
    // catalog attributes. Amazon CDN URLs are rejected by the patch validator.
    const { rows: drafts } = await c.query(
      `SELECT draft_payload FROM amazon_listing_drafts
       WHERE seller_sku = $1 AND draft_status <> 'archived'
       ORDER BY updated_at DESC LIMIT 1`,
      [child.sellerSku],
    );
    const payload = drafts[0]?.draft_payload || {};
    const imageUrls = [];
    if (payload.mainImageUrl) imageUrls.push(payload.mainImageUrl);
    if (Array.isArray(payload.imageUrls)) imageUrls.push(...payload.imageUrls);
    const { rows: gal } = await c.query(
      `SELECT g.url FROM product_gallery_images g
       JOIN products p ON p.id = g.product_id
       WHERE p.code = 'KK-0059B' AND g.is_active
       ORDER BY g.position LIMIT 8`,
    );
    for (const g of gal) imageUrls.push(g.url);
    const { rows: prod } = await c.query(
      `SELECT primary_image_url, catalog_image_url FROM products WHERE code = 'KK-0059B'`,
    );
    if (prod[0]?.primary_image_url) imageUrls.unshift(prod[0].primary_image_url);
    if (prod[0]?.catalog_image_url) imageUrls.push(prod[0].catalog_image_url);
    const uniqueImages = [...new Set(imageUrls.filter((u) => String(u).startsWith("http")))].slice(
      0,
      9,
    );

    console.log(
      `\n=== patch ${child.sellerSku} price=${PRICE} qty=${qty} images=${uniqueImages.length} (was price=${listing.price} qty=${listing.fbm_quantity}) ===`,
    );
    const patchBody = {
      amazonListingId: listing.id,
      price: PRICE,
      quantity: qty,
      preview: false,
    };
    if (uniqueImages.length) patchBody.imageUrls = uniqueImages;
    const patch = await callFn(env, token, "amazon-patch-listing", patchBody);
    console.log(patch.status, JSON.stringify(patch.data).slice(0, 1200));
    results.push({ sku: child.sellerSku, qty, patch });

    console.log(`=== sync ${child.sellerSku} ===`);
    await callFn(env, token, "amazon-sync-listings", {
      sellerAccountId: SELLER_ACCOUNT_ID,
      syncType: "single_sku",
      sellerSku: child.sellerSku,
      marketplaceIds: [MARKETPLACE_ID],
    });
  }

  const { rows: after } = await c.query(
    `SELECT seller_sku, asin, listing_status, listing_status_buyable, price, fbm_quantity,
            raw_listing->'summaries'->0->>'status' AS summary_status,
            jsonb_array_length(COALESCE(raw_listing->'offers','[]'::jsonb)) AS offer_count
     FROM amazon_listings
     WHERE seller_sku IN ('KK-0059B-PNKYEL','KK-0059B-LTBWHI','KK-0059B-PARENT')
     ORDER BY seller_sku`,
  );
  console.log("\n=== AFTER ===");
  console.log(JSON.stringify(after, null, 2));
  writeFileSync(join(OUT, "results.json"), JSON.stringify({ results, after }, null, 2));
  await c.end();

  const kids = after.filter((r) => r.seller_sku !== "KK-0059B-PARENT");
  const ok = kids.every(
    (r) =>
      Number(r.price) === PRICE &&
      Number(r.fbm_quantity) > 0 &&
      (r.listing_status_buyable === true ||
        String(r.summary_status || "").includes("BUYABLE")),
  );
  if (!ok) {
    console.warn("Children not fully BUYABLE yet — Amazon may still be indexing offers");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
