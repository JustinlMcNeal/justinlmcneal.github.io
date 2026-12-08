#!/usr/bin/env node
/**
 * Black Friday / Cyber Monday markdown sale on every active eBay listing with stock.
 *
 * Each listing gets the biggest of SALE_STEPS that keeps estimated profit at or above
 * MIN_PROFIT_USD (FVF + ad rate + free-shipping label + unit cost + inbound freight).
 * Listings that can't take even the smallest step stay at full price.
 *
 *   node scripts/supabase/ebay-holiday-sale.mjs                dry run
 *   node scripts/supabase/ebay-holiday-sale.mjs --apply        start the sale
 *   node scripts/supabase/ebay-holiday-sale.mjs --status       show each listing's sale state
 *   node scripts/supabase/ebay-holiday-sale.mjs --end --apply  remove every listing from its KK sale
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
}
const env = process.env;
const APPLY = process.argv.includes("--apply");
const END = process.argv.includes("--end");
const STATUS = process.argv.includes("--status");

// End of Cyber Monday, US Eastern.
const SALE_END = "2026-12-01T07:59:00Z";
const SALE_STEPS = [20, 15, 10];
const MIN_PROFIT_USD = 2.5;
// The last unit or two sells without a deep cut.
const LOW_STOCK = 2;
const LOW_STOCK_MAX_PCT = 10;
const FVF_PCT = 13.25;
const FVF_FIXED = 0.4;
// Inbound parcel freight per gram, from the fitted planner model (27.36 CNY/kg × 1.26 / 7.21).
const INBOUND_USD_PER_G = 0.0048;

// Same tiers as estimateLabelCost in js/admin/ebayListings/profitPreview.js.
function labelUsd(weightG) {
  const oz = (Number(weightG) || 50) / 28.35;
  if (oz <= 4) return 4.85;
  if (oz <= 8) return 5.3;
  if (oz <= 12) return 5.75;
  if (oz <= 15.99) return 6.2;
  return 6.5;
}

function profitAt(p, pct) {
  const sale = (p.ebay_price_cents / 100) * (1 - pct / 100);
  const fees = sale * (FVF_PCT + Number(p.ebay_ad_rate_pct || 0)) / 100 + FVF_FIXED;
  const landed = Number(p.unit_cost || 1) + Number(p.weight_g || 50) * INBOUND_USD_PER_G;
  return { sale, profit: sale - fees - labelUsd(p.weight_g) - landed };
}

const db = await connectPgClient();
const { rows: products } = await db.query(`
  SELECT p.code, p.ebay_listing_id, p.ebay_price_cents, p.unit_cost, p.weight_g, p.ebay_ad_rate_pct,
    (SELECT COALESCE(sum(stock), 0) FROM product_variants v WHERE v.product_id = p.id AND COALESCE(v.is_active, true)) AS stock
  FROM products p
  WHERE p.ebay_status = 'active' AND p.ebay_listing_id IS NOT NULL AND NOT COALESCE(p.ebay_do_not_list, false)
  ORDER BY p.code`);
const { rows: [admin] } = await db.query(`
  SELECT email FROM auth.users
  WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean, false) = true
  ORDER BY created_at LIMIT 1`);
await db.end();

const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { data: link } = await sb.auth.admin.generateLink({ type: "magiclink", email: admin.email });
const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const { data: session } = await anon.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "magiclink" });
const jwt = session.session.access_token;

async function listing(body) {
  const r = await fetch(`${env.SUPABASE_URL}/functions/v1/ebay-manage-listing`, {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}`, apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok && data.success !== false, data };
}

for (const p of products) {
  const base = { listingId: p.ebay_listing_id, productCode: p.code };
  if (STATUS) {
    const r = await listing({ action: "sync_listing_markdown", ...base });
    const d = r.data;
    console.log(`${p.code.padEnd(8)} ${d.inSale ? `${d.status} -${d.percentOff}% until ${String(d.endDate).slice(0, 10)}` : r.ok ? "not in a sale" : `ERROR ${JSON.stringify(d).slice(0, 200)}`}`);
    continue;
  }
  if (END) {
    if (!APPLY) {
      console.log(`${p.code}: remove from sale (dry run)`);
      continue;
    }
    const r = await listing({ action: "remove_listing_markdown", ...base });
    console.log(`${p.code}: ${r.ok ? "removed" : `FAILED ${JSON.stringify(r.data).slice(0, 300)}`}`);
    continue;
  }
  if (Number(p.stock) <= 0) {
    console.log(`${p.code.padEnd(8)} no stock, skipped`);
    continue;
  }
  const maxPct = Number(p.stock) <= LOW_STOCK ? LOW_STOCK_MAX_PCT : Infinity;
  const pct = SALE_STEPS.find((s) => s <= maxPct && profitAt(p, s).profit >= MIN_PROFIT_USD);
  const full = profitAt(p, 0);
  if (!pct) {
    console.log(`${p.code.padEnd(8)} $${full.sale.toFixed(2)} profit ~$${full.profit.toFixed(2)} at full price, too thin for a sale`);
    continue;
  }
  const { sale, profit } = profitAt(p, pct);
  const line = `${p.code.padEnd(8)} $${full.sale.toFixed(2)} -> $${sale.toFixed(2)} (-${pct}%) profit ~$${profit.toFixed(2)} (stock ${p.stock})`;
  if (!APPLY) {
    console.log(`${line}  (dry run)`);
    continue;
  }
  const r = await listing({ action: "set_listing_markdown", ...base, percentOff: pct, endDate: SALE_END });
  console.log(`${line}  ${r.ok ? `ok ${r.data.promotionId}` : `FAILED ${JSON.stringify(r.data).slice(0, 300)}`}`);
}
if (!APPLY && !STATUS) console.log("\nDry run. Re-run with --apply.");
