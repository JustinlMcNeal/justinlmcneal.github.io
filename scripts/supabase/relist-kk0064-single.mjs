#!/usr/bin/env node
/**
 * Relist KK_0064 Blue Bell charm as a single-SKU eBay listing.
 *
 * The old listing was a variation group (KK_0064-GROUP) with only one child, KK_0064-PURPLE,
 * which eBay won't republish (a group needs 2+ variants). Steps: detach the SKU by deleting the
 * group, set the inventory qty to our stock, publish the existing offer on its own.
 *
 * Usage: node scripts/supabase/relist-kk0064-single.mjs [--apply]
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
const INV_API = "https://api.ebay.com/sell/inventory/v1";
const CODE = "KK_0064";
const SKU = "KK_0064-PURPLE";
const GROUP = "KK_0064-GROUP";
const OFFER_ID = "154361298011";
const TITLE = "Lily of the Valley Keychain Pink Purple Flower Bag Charm Gold Kawaii Purse Gift";
// Only the purple/gold color is in stock; the other site photos show the sold-out white and silver ones.
const IMAGES = ["https://yxdzvzscufkvewecvagq.supabase.co/storage/v1/object/public/products/variants/1768524876438-cq6ekwi.webp"];
const BEST_OFFER = { autoAccept: "9.49", autoDecline: "8.49" };
const AD_RATE = 10;

const db = await connectPgClient();
const { rows: [stockRow] } = await db.query(
  `SELECT COALESCE(sum(v.stock), 0)::int AS stock FROM product_variants v JOIN products p ON p.id = v.product_id
   WHERE p.code = $1 AND COALESCE(v.is_active, true)`,
  [CODE],
);
const { rows: [admin] } = await db.query(`
  SELECT email FROM auth.users
  WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean, false) = true
  ORDER BY created_at LIMIT 1`);
await db.end();
const stock = stockRow.stock;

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

// get_item also makes the edge function refresh the access token in marketplace_tokens.
await listing({ action: "get_item", sku: SKU });
const { data: tokenRow } = await sb.from("marketplace_tokens").select("access_token").eq("platform", "ebay").single();

async function inv(method, path, body) {
  const resp = await fetch(`${INV_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${tokenRow.access_token}`,
      "Content-Type": "application/json",
      "Content-Language": "en-US",
      "Accept-Language": "en-US",
      "X-EBAY-C-MARKETPLACE-ID": "EBAY_US",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: resp.ok, status: resp.status, data };
}

const item = await inv("GET", `/inventory_item/${encodeURIComponent(SKU)}`);
const offer = await inv("GET", `/offer/${OFFER_ID}`);
const group = await inv("GET", `/inventory_item_group/${encodeURIComponent(GROUP)}`);
console.log("Stock:", stock);
for (const r of [item, offer, group]) if (!r.ok) console.log("eBay error:", JSON.stringify(r.data).slice(0, 300));
console.log("Item:", item.status, JSON.stringify({
  title: item.data?.product?.title, qty: item.data?.availability?.shipToLocationAvailability?.quantity,
  images: item.data?.product?.imageUrls?.length, groups: item.data?.groupIds, aspects: item.data?.product?.aspects,
}));
console.log("Offer:", offer.status, JSON.stringify({
  status: offer.data?.status, price: offer.data?.pricingSummary?.price, qty: offer.data?.availableQuantity,
  category: offer.data?.categoryId, policies: offer.data?.listingPolicies, listingId: offer.data?.listing?.listingId,
}));
console.log("Group:", group.status, JSON.stringify({ title: group.data?.title, skus: group.data?.variantSKUs, variesBy: group.data?.variesBy }));

if (!APPLY) {
  console.log("\nDry run. Re-run with --apply.");
  process.exit(0);
}
if (stock <= 0) throw new Error("No stock to list");

if (group.ok) {
  const del = await inv("DELETE", `/inventory_item_group/${encodeURIComponent(GROUP)}`);
  console.log("Delete group:", del.status, del.ok ? "ok" : JSON.stringify(del.data));
  if (!del.ok) process.exit(1);
}

const product = {
  ...item.data.product,
  title: TITLE,
  imageUrls: IMAGES,
  aspects: { ...item.data.product.aspects, Color: ["Purple"], Theme: ["Floral", "Flowers"] },
};
if (!product.description && group.data?.description) product.description = group.data.description;
const put = await inv("PUT", `/inventory_item/${encodeURIComponent(SKU)}`, {
  product,
  condition: item.data.condition || "NEW",
  availability: { shipToLocationAvailability: { quantity: stock } },
  ...(item.data.packageWeightAndSize ? { packageWeightAndSize: item.data.packageWeightAndSize } : {}),
});
console.log("Update item:", put.status, put.ok ? `ok (title "${product.title}", qty ${stock})` : JSON.stringify(put.data));
if (!put.ok) process.exit(1);

const { offerId: _id, status: _status, listing: _listing, ...offerBody } = offer.data;
offerBody.listingPolicies = {
  ...offerBody.listingPolicies,
  bestOfferTerms: {
    bestOfferEnabled: true,
    autoAcceptPrice: { value: BEST_OFFER.autoAccept, currency: "USD" },
    autoDeclinePrice: { value: BEST_OFFER.autoDecline, currency: "USD" },
  },
};
offerBody.availableQuantity = stock;
const offerPut = await inv("PUT", `/offer/${OFFER_ID}`, offerBody);
console.log("Update offer:", offerPut.status, offerPut.ok ? "ok (Best Offer on)" : JSON.stringify(offerPut.data));
if (!offerPut.ok) process.exit(1);

const pub = await listing({ action: "publish", offerId: OFFER_ID, sku: SKU, quantity: stock });
console.log("Publish:", JSON.stringify(pub.data));
if (!pub.ok) process.exit(1);

const listingId = pub.data.listingId;
const { error } = await sb.from("products").update({
  ebay_listing_id: listingId,
  ebay_status: "active",
  ebay_item_group_key: null,
  updated_at: new Date().toISOString(),
}).eq("code", CODE);
console.log(`Live: https://www.ebay.com/itm/${listingId}`, error ? `(DB update failed: ${error.message})` : "(DB updated)");

const adResp = await fetch(`${env.SUPABASE_URL}/functions/v1/ebay-manage-ads`, {
  method: "POST",
  headers: { Authorization: `Bearer ${jwt}`, apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" },
  body: JSON.stringify({ action: "set_listing_ad", listingId, productCode: CODE, bidPercentage: AD_RATE }),
});
console.log(`Promoted at ${AD_RATE}%:`, JSON.stringify(await adResp.json().catch(() => ({}))).slice(0, 300));
