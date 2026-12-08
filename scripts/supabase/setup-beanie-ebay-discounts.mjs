#!/usr/bin/env node
/**
 * Beanie eBay discounts:
 *   1. VOLUME_DISCOUNT "buy 2, save 10%" on KK-0001, KK-0016, KK-0017 (creates or updates).
 *   2. One ORDER_DISCOUNT ("buy 2+ beanies, save 10%") across all active beanie listings.
 *
 * ebay-manage-listing has no order-discount action, so step 2 calls the Marketing API
 * directly with the access token the edge function keeps in marketplace_tokens
 * (a get_volume_discount call first makes the function refresh it).
 *
 * Usage: node scripts/supabase/setup-beanie-ebay-discounts.mjs [--apply] [--status]
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const APPLY = process.argv.includes("--apply");
const MKTG_API = "https://api.ebay.com/sell/marketing/v1";

const TOKEN_WAKE_CODE = "KK-0001";
const VOLUME_CODES = ["KK-0001", "KK-0016", "KK-0017"];
const VOLUME_TIERS = [{ minQuantity: 2, percentOff: 10 }];
const ORDER_DISCOUNT_CODES = ["KK-0001", "KK-0016", "KK-0017", "KK-0022", "KK-0035"];
const ORDER_DISCOUNT = {
  name: "Beanies - buy 2+ save 10%",
  description: "Buy 2+ beanies, save 10%",
  minQuantity: 2,
  percentOff: 10,
  imageGroup: "KK-0017-GROUP",
};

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

async function ebay(env, token, body) {
  const resp = await fetch(`${env.SUPABASE_URL}/functions/v1/ebay-manage-listing`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  return { ok: resp.ok && data.success !== false, status: resp.status, data };
}

async function marketing(accessToken, method, path, body) {
  const resp = await fetch(`${MKTG_API}${path}`, {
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
  return { ok: resp.ok, status: resp.status, data, location: resp.headers.get("Location") };
}

async function main() {
  const env = loadEnv();
  const c = await connectPgClient();
  const { rows: products } = await c.query(
    `SELECT code, ebay_listing_id, ebay_status, ebay_price_cents, ebay_volume_promo_id
     FROM products WHERE code = ANY($1) ORDER BY code`,
    [ORDER_DISCOUNT_CODES]
  );
  await c.end();
  const byCode = Object.fromEntries(products.map((p) => [p.code, p]));
  for (const code of ORDER_DISCOUNT_CODES) {
    const p = byCode[code];
    if (!p?.ebay_listing_id || p.ebay_status !== "active") throw new Error(`${code} is not an active eBay listing`);
  }

  const token = await adminToken(env);

  // Makes the edge function refresh the access token in marketplace_tokens if needed.
  const wake = await ebay(env, token, {
    action: "get_volume_discount",
    promotionId: byCode[TOKEN_WAKE_CODE].ebay_volume_promo_id,
  });
  if (!wake.ok) throw new Error(`Edge function call failed: ${JSON.stringify(wake.data)}`);

  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: tokenRow, error: tErr } = await admin
    .from("marketplace_tokens")
    .select("access_token, token_expires_at")
    .eq("platform", "ebay")
    .single();
  if (tErr || !tokenRow?.access_token) throw new Error("No eBay access token in marketplace_tokens");
  if (new Date(tokenRow.token_expires_at).getTime() < Date.now() + 60_000) throw new Error("eBay access token is expired");
  const accessToken = tokenRow.access_token;

  // 1. Volume pricing
  for (const code of VOLUME_CODES) {
    const p = byCode[code];
    if (p.ebay_volume_promo_id) {
      const cur = await ebay(env, token, { action: "get_volume_discount", promotionId: p.ebay_volume_promo_id });
      const rules = (cur.data?.promotion?.discountRules || [])
        .filter((r) => Number(r.discountSpecification?.minQuantity) >= 2)
        .map((r) => `${r.discountSpecification.minQuantity}:${r.discountBenefit?.percentageOffOrder}`)
        .join(",");
      const want = VOLUME_TIERS.map((t) => `${t.minQuantity}:${t.percentOff}`).join(",");
      if (rules === want) {
        console.log(`${code}: volume promo ${p.ebay_volume_promo_id} already ${want}, skipping`);
        continue;
      }
      // eBay rejects discount changes on a RUNNING promo (38232) and only deletes paused/ended ones (38216).
      console.log(`${code}: replace volume promo ${p.ebay_volume_promo_id} ${rules} → ${want}`, APPLY ? "" : "(dry run)");
      if (!APPLY) continue;
      const pause = await marketing(accessToken, "POST", `/promotion/${encodeURIComponent(p.ebay_volume_promo_id)}/pause`);
      console.log(`  pause → ${pause.ok ? "ok" : "FAILED"}`, pause.ok ? "" : JSON.stringify(pause.data));
      if (!pause.ok) continue;
      const del = await ebay(env, token, { action: "delete_volume_discount", promotionId: p.ebay_volume_promo_id, productCode: code });
      console.log(`  delete → ${del.ok ? "ok" : "FAILED"}`, JSON.stringify(del.data));
      if (!del.ok) continue;
    }
    console.log(`${code}: create_volume_discount listing ${p.ebay_listing_id}`, APPLY ? "" : "(dry run)");
    if (!APPLY) continue;
    const r = await ebay(env, token, { action: "create_volume_discount", listingId: p.ebay_listing_id, productCode: code, tiers: VOLUME_TIERS });
    console.log(`  → ${r.ok ? "ok" : "FAILED"}`, JSON.stringify(r.data));
  }

  // 2. Order discount
  const existing = [];
  for (const status of ["RUNNING", "SCHEDULED", "PAUSED", "DRAFT"]) {
    const r = await marketing(accessToken, "GET", `/promotion?marketplace_id=EBAY_US&promotion_type=ORDER_DISCOUNT&promotion_status=${status}&limit=50`);
    if (!r.ok) throw new Error(`List promotions failed (${r.status}): ${JSON.stringify(r.data)}`);
    existing.push(...(r.data?.promotions || []));
  }
  if (process.argv.includes("--status")) {
    for (const code of VOLUME_CODES) {
      const id = byCode[code].ebay_volume_promo_id;
      const r = id ? await marketing(accessToken, "GET", `/item_promotion/${encodeURIComponent(id)}`) : null;
      console.log(`${code} volume ${id}: ${r?.data?.promotionStatus}`, JSON.stringify(r?.data?.discountRules));
    }
  }
  console.log("Existing order discounts:", existing.map((p) => `${p.promotionId} ${p.promotionStatus} "${p.name}"`));
  const dupe = existing.find((p) => p.name === ORDER_DISCOUNT.name);
  if (dupe) {
    console.log(`Order discount "${ORDER_DISCOUNT.name}" already exists (${dupe.promotionId}), skipping`);
    return;
  }

  const group = await ebay(env, token, { action: "get_item_group", inventoryItemGroupKey: ORDER_DISCOUNT.imageGroup });
  const promotionImageUrl = group.data?.itemGroup?.imageUrls?.[0];
  if (!promotionImageUrl) throw new Error(`No image on ${ORDER_DISCOUNT.imageGroup}: ${JSON.stringify(group.data).slice(0, 300)}`);

  const now = new Date();
  const promo = {
    name: ORDER_DISCOUNT.name,
    description: ORDER_DISCOUNT.description,
    marketplaceId: "EBAY_US",
    promotionStatus: "SCHEDULED",
    promotionType: "ORDER_DISCOUNT",
    promotionImageUrl,
    startDate: new Date(now.getTime() + 60_000).toISOString(),
    endDate: new Date(now.getTime() + 365 * 86400000).toISOString(),
    discountRules: [{
      ruleOrder: 1,
      discountSpecification: { minQuantity: ORDER_DISCOUNT.minQuantity },
      discountBenefit: { percentageOffOrder: String(ORDER_DISCOUNT.percentOff) },
    }],
    inventoryCriterion: {
      inventoryCriterionType: "INVENTORY_BY_VALUE",
      listingIds: ORDER_DISCOUNT_CODES.map((code) => byCode[code].ebay_listing_id),
    },
  };
  console.log("Order discount payload:", JSON.stringify(promo, null, 2));
  if (!APPLY) {
    console.log("(dry run — pass --apply to create)");
    return;
  }
  const created = await marketing(accessToken, "POST", "/item_promotion", promo);
  if (!created.ok) throw new Error(`Create order discount failed (${created.status}): ${JSON.stringify(created.data)}`);
  const promotionId = created.data?.promotionId || created.location?.split("/").pop();
  console.log("Created order discount", promotionId);
  const check = await marketing(accessToken, "GET", `/item_promotion/${encodeURIComponent(promotionId)}`);
  console.log("Live:", JSON.stringify({ status: check.data?.promotionStatus, name: check.data?.name, rules: check.data?.discountRules, listings: check.data?.inventoryCriterion?.listingIds }));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
