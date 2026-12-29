#!/usr/bin/env node
/**
 * Send discount offers to eBay watchers / interested buyers (Negotiation API).
 *
 * Lists every listing eBay says has interested buyers, prices the offer per product,
 * skips any offer whose estimated profit falls under MIN_PROFIT_USD, then sends.
 * eBay allows one listing per call and one open seller offer per listing at a time.
 *
 * Usage: node scripts/supabase/send-ebay-watcher-offers.mjs [--apply] [--pct=15]
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const APPLY = process.argv.includes("--apply");
const DEFAULT_PCT = Number(process.argv.find((a) => a.startsWith("--pct="))?.split("=")[1] || 15);
const NEG_API = "https://api.ebay.com/sell/negotiation/v1";
const MIN_PROFIT_USD = 2;
// Low stock with many watchers: a smaller discount is enough.
const PCT_OVERRIDES = { "KK-0001": 10, "KK-0006": 10 };
const FVF_PCT = 13.25;
const FVF_FIXED = 0.4;
// Inbound parcel shipping per gram, from the fitted planner model (27.36 CNY/kg × 1.26 / 7.21).
const INBOUND_USD_PER_G = 0.0048;
// Same warm per-item message, 4-day duration and counter-offer setting as the Brain tick (plan 42).
const { buildOfferMessage } = await import("../../supabase/functions/_shared/brainSellerOfferPolicy.ts");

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

function labelUsd(weightG) {
  const oz = (Number(weightG) || 50) / 28.35 + 1;
  if (oz <= 4) return 4.0;
  if (oz <= 8) return 4.6;
  if (oz <= 12) return 5.3;
  return 6.2;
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

async function ebayAccessToken(env, products) {
  const wakeCode = products.find((p) => p.ebay_volume_promo_id);
  if (wakeCode) {
    const token = await adminToken(env);
    await fetch(`${env.SUPABASE_URL}/functions/v1/ebay-manage-listing`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "get_volume_discount", promotionId: wakeCode.ebay_volume_promo_id }),
    });
  }
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await admin
    .from("marketplace_tokens")
    .select("access_token, token_expires_at")
    .eq("platform", "ebay")
    .single();
  if (error || !data?.access_token) throw new Error("No eBay access token in marketplace_tokens");
  if (new Date(data.token_expires_at).getTime() < Date.now() + 60_000) throw new Error("eBay access token is expired");
  return data.access_token;
}

async function neg(accessToken, method, path, body) {
  const resp = await fetch(`${NEG_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "X-EBAY-C-MARKETPLACE-ID": "EBAY_US",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: resp.ok, status: resp.status, data };
}

async function main() {
  const env = loadEnv();
  const c = await connectPgClient();
  const { rows: products } = await c.query(`
    SELECT code, name, ebay_listing_id, ebay_price_cents, unit_cost, weight_g, ebay_ad_rate_pct, ebay_volume_promo_id, ebay_do_not_list
    FROM products WHERE ebay_listing_id IS NOT NULL AND ebay_status = 'active'`);
  await c.end();
  const byListing = Object.fromEntries(products.map((p) => [String(p.ebay_listing_id), p]));

  const accessToken = await ebayAccessToken(env, products);
  const eligible = [];
  for (let offset = 0; ; offset += 200) {
    const r = await neg(accessToken, "GET", `/find_eligible_items?limit=200&offset=${offset}`);
    if (r.status === 204) break;
    if (!r.ok) throw new Error(`find_eligible_items failed (${r.status}): ${JSON.stringify(r.data)}`);
    eligible.push(...(r.data?.eligibleItems || []).map((i) => i.listingId));
    if (!r.data?.next) break;
  }
  console.log(`Eligible listings: ${eligible.length}`);

  for (const listingId of eligible) {
    const p = byListing[listingId];
    if (!p) {
      console.log(`${listingId}: not an active product in the DB, skipping`);
      continue;
    }
    if (p.ebay_do_not_list !== false) {
      console.log(`${p.code} ${listingId}: ebay_do_not_list (or unknown), skipping`);
      continue;
    }
    const price = p.ebay_price_cents / 100;
    const pct = PCT_OVERRIDES[p.code] ?? DEFAULT_PCT;
    const sale = price * (1 - pct / 100);
    const fees = sale * (FVF_PCT / 100) + FVF_FIXED + sale * (Number(p.ebay_ad_rate_pct || 0) / 100);
    const landed = Number(p.unit_cost || 1) + Number(p.weight_g || 50) * INBOUND_USD_PER_G;
    const profit = sale - fees - labelUsd(p.weight_g) - landed;
    const line = `${p.code.padEnd(8)} ${listingId} $${price.toFixed(2)} -${pct}% = $${sale.toFixed(2)} profit ~$${profit.toFixed(2)}`;
    if (profit < MIN_PROFIT_USD) {
      console.log(`${line}  SKIP (under $${MIN_PROFIT_USD})`);
      continue;
    }
    if (!APPLY) {
      console.log(`${line}  (dry run)`);
      continue;
    }
    const r = await neg(accessToken, "POST", "/send_offer_to_interested_buyers", {
      allowCounterOffer: true,
      message: buildOfferMessage(p.name, pct, listingId),
      offerDuration: { unit: "DAY", value: 4 },
      offeredItems: [{ listingId, discountPercentage: String(pct), quantity: 1 }],
    });
    const sent = r.data?.offers?.length || 0;
    console.log(`${line}  ${r.ok ? `SENT to ${sent} buyer(s)` : `FAILED ${r.status} ${JSON.stringify(r.data?.errors?.[0]?.message || r.data)}`}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
