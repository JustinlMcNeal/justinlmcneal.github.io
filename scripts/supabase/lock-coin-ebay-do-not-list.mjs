#!/usr/bin/env node
/**
 * Permanently opt coin products out of eBay auto qty / relist / migrate-link.
 * Does not refund orders, does not change KK website or Amazon.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const CODES = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054"];

function loadEnv() {
  for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    const val = m[2].replace(/^["']|["']$/g, "").trim();
    if (val && !process.env[m[1]]) process.env[m[1]] = val;
  }
}

async function main() {
  loadEnv();
  const db = await connectPgClient();

  await db.query(`
    ALTER TABLE public.products
      ADD COLUMN IF NOT EXISTS ebay_do_not_list boolean NOT NULL DEFAULT false
  `);

  const before = (
    await db.query(
      `SELECT code, name, ebay_status, ebay_sku, ebay_listing_id, ebay_offer_id, ebay_do_not_list
       FROM products WHERE code = ANY($1::text[]) ORDER BY code`,
      [CODES],
    )
  ).rows;
  console.log("BEFORE", before);

  const locked = (
    await db.query(
      `
      UPDATE products
      SET ebay_do_not_list = true,
          ebay_status = 'not_listed',
          ebay_listing_id = NULL,
          ebay_offer_id = NULL
      WHERE code = ANY($1::text[])
      RETURNING code, ebay_status, ebay_sku, ebay_listing_id, ebay_offer_id, ebay_do_not_list
      `,
      [CODES],
    )
  ).rows;
  console.log("LOCKED", locked);

  const cache = await db.query(
    `
    DELETE FROM ebay_listing_inventory_cache
    WHERE product_id IN (SELECT id FROM products WHERE code = ANY($1::text[]))
    RETURNING product_id, ebay_sku
    `,
    [CODES],
  );
  console.log("CACHE_DELETED", cache.rowCount, cache.rows);

  const actions = (
    await db.query(
      `
      SELECT p.code, sc.ebay_sync_action, sc.ebay_listing_id, sc.ebay_offer_id
      FROM v_inventory_channel_sync_candidates sc
      JOIN products p ON p.id = sc.product_id
      WHERE p.code = ANY($1::text[])
      ORDER BY p.code
      `,
      [CODES],
    )
  ).rows;
  console.log("CANDIDATES", actions);

  await db.end();
  const bad = locked.filter((r) => !r.ebay_do_not_list || r.ebay_listing_id || r.ebay_offer_id || r.ebay_status !== "not_listed");
  if (bad.length) throw new Error(`Lock incomplete: ${JSON.stringify(bad)}`);
  const stillPush = actions.filter((r) => ["update_qty", "ended_needs_relist"].includes(r.ebay_sync_action));
  if (stillPush.length) throw new Error(`Still eBay-pushable: ${JSON.stringify(stillPush)}`);
  console.log("OK — coin SKUs disconnected from eBay auto-push");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
