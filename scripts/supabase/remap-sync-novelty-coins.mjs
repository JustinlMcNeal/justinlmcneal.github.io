#!/usr/bin/env node
/**
 * Sync Amazon listings for -NOV coin SKUs, map to KK products/variants, push FBM qty.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SELLER_ACCOUNT_ID = "eb9b296d-0a7b-4f7a-ab71-1de48a1afbac";
const MARKETPLACE_ID = "ATVPDKIKX0DER";

const SKU_MAP = [
  { sellerSku: "KK-0034-PARENT-NOV", code: "KK-0034", qty: null, role: "parent" },
  { sellerSku: "KK-0034-BRONZE-NOV", code: "KK-0034", qty: 3, role: "child" },
  { sellerSku: "KK-0025-SILVER-NOV", code: "KK-0025", qty: 2, role: "child" },
  { sellerSku: "KK-0034B-NOV", code: "KK-0034B", qty: 2, role: "standalone" },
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
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: rows[0].email });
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

  for (const row of SKU_MAP) {
    console.log(`\n=== sync listing ${row.sellerSku} ===`);
    const sync = await callFn(env, token, "amazon-sync-listings", {
      sellerAccountId: SELLER_ACCOUNT_ID,
      syncType: "single_sku",
      sellerSku: row.sellerSku,
      marketplaceIds: [MARKETPLACE_ID],
    });
    console.log(sync.status, {
      ok: sync.data?.ok,
      status: sync.data?.status,
      recordsSeen: sync.data?.recordsSeen,
      recordsUpserted: sync.data?.recordsUpserted,
      error: sync.data?.error,
    });
  }

  const c = await connectPgClient();
  const products = await c.query(`
    SELECT p.code, p.id AS product_id, v.id AS variant_id
    FROM products p
    JOIN product_variants v ON v.product_id = p.id AND COALESCE(v.is_active, true)
    WHERE p.code IN ('KK-0034','KK-0025','KK-0034B')`);
  const byCode = Object.fromEntries(products.rows.map((r) => [r.code, r]));

  // Release old COLLECTIBLE_COINS mappings so -NOV can own the variants
  const OLD_SKUS = ["KK-0034-PARENT", "KK-0034-BRONZE", "KK-0025-SILVER", "KK-0034B"];
  const unmapped = await c.query(
    `UPDATE amazon_listing_mappings m
     SET mapping_status = 'legacy',
         updated_at = NOW(),
         notes = COALESCE(notes, '') || ' | Abandoned for novelty -NOV relist'
     FROM amazon_listings l
     WHERE m.amazon_listing_id = l.id
       AND l.seller_sku = ANY($1::text[])
       AND m.mapping_status = 'mapped'
     RETURNING l.seller_sku, m.id`,
    [OLD_SKUS],
  );
  console.log(
    "unmapped old collectible mappings:",
    unmapped.rows.map((r) => r.seller_sku),
  );

  const listings = await c.query(
    `SELECT id, seller_sku, asin, listing_status, listing_status_buyable, fbm_quantity, product_type
     FROM amazon_listings
     WHERE seller_sku = ANY($1::text[])`,
    [SKU_MAP.map((s) => s.sellerSku)],
  );
  console.log("listings after sync", listings.rows);

  for (const row of SKU_MAP) {
    const listing = listings.rows.find((l) => l.seller_sku === row.sellerSku);
    const prod = byCode[row.code];
    if (!listing || !prod) {
      console.warn("missing listing or product for", row.sellerSku);
      continue;
    }

    // Update listing kk_variant_id for children/standalone
    if (row.role !== "parent") {
      await c.query(
        `UPDATE amazon_listings SET kk_variant_id = $2, updated_at = NOW() WHERE id = $1`,
        [listing.id, prod.variant_id],
      );
    }

    // Upsert mapping
    const existing = await c.query(
      `SELECT id FROM amazon_listing_mappings WHERE amazon_listing_id = $1 LIMIT 1`,
      [listing.id],
    );
    if (existing.rows[0]) {
      await c.query(
        `UPDATE amazon_listing_mappings
         SET kk_product_id = $2,
             kk_variant_id = $3,
             kk_sku = $4,
             mapping_status = 'mapped',
             mapped_at = NOW(),
             updated_at = NOW(),
             notes = 'Novelty TOYS_AND_GAMES relist (-NOV)'
         WHERE id = $1`,
        [
          existing.rows[0].id,
          prod.product_id,
          row.role === "parent" ? null : prod.variant_id,
          row.code,
        ],
      );
    } else {
      await c.query(
        `INSERT INTO amazon_listing_mappings (
           amazon_listing_id, kk_product_id, kk_variant_id, kk_sku,
           mapping_status, mapping_confidence, mapped_at, notes
         ) VALUES ($1,$2,$3,$4,'mapped','manual',NOW(),'Novelty TOYS_AND_GAMES relist (-NOV)')`,
        [
          listing.id,
          prod.product_id,
          row.role === "parent" ? null : prod.variant_id,
          row.code,
        ],
      );
    }
    console.log("mapped", row.sellerSku, "→", row.code, listing.asin);
  }

  // Push quantities for sellable SKUs
  for (const row of SKU_MAP.filter((s) => s.qty != null)) {
    const listing = listings.rows.find((l) => l.seller_sku === row.sellerSku);
    if (!listing) continue;
    console.log(`\n=== set_quantity ${row.sellerSku} → ${row.qty} ===`);
    const patch = await callFn(env, token, "amazon-bulk-patch-listings", {
      amazonListingIds: [listing.id],
      operation: "set_quantity",
      value: row.qty,
      preview: false,
    });
    console.log(JSON.stringify(patch.data, null, 2).slice(0, 1200));

    await c.query(
      `UPDATE amazon_listings
       SET fbm_quantity = $2, quantity_last_source = 'manual', quantity_synced_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [listing.id, row.qty],
    );
  }

  // Final status
  const final = await c.query(
    `SELECT l.seller_sku, l.asin, l.listing_status, l.listing_status_buyable, l.fbm_quantity, l.product_type,
            m.kk_sku, m.kk_variant_id, m.mapping_status,
            l.enforcements, l.raw_listing->'issues' AS issues
     FROM amazon_listings l
     LEFT JOIN amazon_listing_mappings m ON m.amazon_listing_id = l.id
     WHERE l.seller_sku = ANY($1::text[])
     ORDER BY l.seller_sku`,
    [SKU_MAP.map((s) => s.sellerSku)],
  );
  console.log("\n=== FINAL ===");
  for (const r of final.rows) {
    console.log({
      seller_sku: r.seller_sku,
      asin: r.asin,
      status: r.listing_status,
      buyable: r.listing_status_buyable,
      qty: r.fbm_quantity,
      product_type: r.product_type,
      mapped: r.mapping_status,
      kk_sku: r.kk_sku,
      issues: r.issues,
      enforcements: r.enforcements,
    });
  }

  writeFileSync(
    join(ROOT, "tmp/coin-bundle/novelty-relist-remap.json"),
    JSON.stringify(final.rows, null, 2),
  );
  await c.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
