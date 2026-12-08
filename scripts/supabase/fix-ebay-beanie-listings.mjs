#!/usr/bin/env node
/**
 * Repair broken eBay image URLs (PNG/JPG originals deleted by the WebP conversion)
 * and refresh titles on the beanie listings (plus the KK-0059 yogurt charm).
 *
 * Usage:
 *   node scripts/supabase/fix-ebay-beanie-listings.mjs            # dry run
 *   node scripts/supabase/fix-ebay-beanie-listings.mjs --apply    # write to eBay
 *   node scripts/supabase/fix-ebay-beanie-listings.mjs --apply --only=KK-0016
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const APPLY = process.argv.includes("--apply");
const ONLY = process.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",");

// eBay titles max 80 chars.
const LISTINGS = [
  { code: "KK-0017", group: "KK-0017-GROUP", title: "Cat Ear Beanie Chunky Ribbed Knit Cuffed Winter Hat Women Cute Kitty Ears Y2K" },
  { code: "KK-0016", group: "KK-0016-GROUP", title: "Fuzzy Cat Ear Beanie Shaggy Knit Winter Hat Women Y2K Emo Grunge Cute Kitty" },
  { code: "KK-0001", group: "KK-0001-GROUP", title: "Bunny Ear Earflap Beanie Ribbed Knit Winter Hat Women Cute Long Bunny Ears" },
  { code: "KK-0022", group: "KK-0022-GROUP", title: "Leopard Print Faux Fur Cat Ear Beanie Plush Fuzzy Winter Hat Women Cute" },
  { code: "KK-0035", sku: "KK-0035", title: "Black Cat Beanie Faux Fur Ears Embroidered Whiskers Knit Winter Hat Women" },
  // eBay stores weight 0 on these items and rejects revisions until it is set.
  { code: "KK-0059", group: "KK-0059-GROUP", weightLb: 0.1, title: "Yogurt Cup Charm Keychain Kawaii Strawberry Bag Charm Cute Food Keyring Gift" },
];

// eBay shows 0 but get_channel_sync_available_qty() has stock.
const QTY_RESTORE = {};
const SKIP_SKUS = new Set();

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
  if (!rows[0]?.email) throw new Error("No admin email");
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: rows[0].email });
  if (error) throw new Error(error.message);
  const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: session, error: verifyErr } = await anon.auth.verifyOtp({
    token_hash: data?.properties?.hashed_token,
    type: "magiclink",
  });
  if (verifyErr) throw new Error(verifyErr.message);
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

const urlOkCache = new Map();
async function urlOk(url) {
  if (urlOkCache.has(url)) return urlOkCache.get(url);
  let ok = false;
  try {
    ok = (await fetch(url, { method: "HEAD" })).ok;
  } catch {
    ok = false;
  }
  urlOkCache.set(url, ok);
  return ok;
}

async function repairUrls(urls) {
  const out = [];
  const report = [];
  for (const url of urls || []) {
    if (await urlOk(url)) {
      out.push(url);
      continue;
    }
    const webp = url.replace(/\.(png|jpe?g)(\?.*)?$/i, ".webp");
    if (webp !== url && (await urlOk(webp))) {
      out.push(webp);
      report.push(`swap ${url.split("/").pop()} -> .webp`);
    } else {
      report.push(`drop ${url.split("/").pop()} (no replacement)`);
    }
  }
  return { urls: [...new Set(out)], report };
}

async function fixItem(env, token, sku, { title, fallbackDescription, weightLb } = {}) {
  if (SKIP_SKUS.has(sku)) {
    console.log(`  item ${sku}: skipped (offer has no price)`);
    return;
  }
  const got = await ebay(env, token, { action: "get_item", sku });
  if (!got.ok) throw new Error(`get_item ${sku}: ${JSON.stringify(got.data)}`);
  const product = got.data.item?.product || {};
  const qty = Number(got.data.item?.availability?.shipToLocationAvailability?.quantity) || 0;
  const { urls, report } = await repairUrls(product.imageUrls);
  const titleChange = title && title !== product.title;
  const pkg = got.data.item?.packageWeightAndSize;
  const weightFix = weightLb && pkg && !(Number(pkg.weight?.value) > 0)
    ? { ...pkg, weight: { value: weightLb, unit: "POUND" } }
    : null;
  console.log(`  item ${sku} (qty ${qty}): ${product.imageUrls?.length || 0} imgs -> ${urls.length} | ${report.join("; ") || "all ok"}${titleChange ? ` | title -> "${title}"` : ""}${weightFix ? ` | weight 0 -> ${weightLb} lb` : ""}`);
  const restockQty = QTY_RESTORE[sku];
  // eBay rejects inventory item revisions on published variations with quantity 0.
  if (qty < 1 && !restockQty) {
    console.log(`    skipped: eBay quantity is 0`);
    return;
  }
  if (restockQty) console.log(`    quantity ${qty} -> ${restockQty}`);
  if (!urls.length) throw new Error(`${sku}: no working images left`);
  if (!report.length && !titleChange && !restockQty && !weightFix) return;
  if (!APPLY) return;
  const res = await ebay(env, token, {
    action: "update_item",
    sku,
    product: {
      imageUrls: urls.slice(0, 12),
      ...(titleChange ? { title } : {}),
      ...(restockQty ? { quantity: restockQty } : {}),
      ...(!product.description && fallbackDescription ? { description: fallbackDescription } : {}),
    },
    ...(weightFix ? { packageWeightAndSize: weightFix } : {}),
  });
  if (!res.ok) throw new Error(`update_item ${sku}: ${JSON.stringify(res.data)}`);
}

async function fixGroup(env, token, cfg) {
  const got = await ebay(env, token, { action: "get_item_group", inventoryItemGroupKey: cfg.group });
  if (!got.ok) throw new Error(`get_item_group ${cfg.group}: ${JSON.stringify(got.data)}`);
  const g = got.data.itemGroup;
  const { urls, report } = await repairUrls(g.imageUrls);
  console.log(`  group: ${g.imageUrls?.length || 0} imgs -> ${urls.length} | ${report.join("; ") || "all ok"}`);
  console.log(`  title: "${g.title}" -> "${cfg.title}" (${cfg.title.length} chars)`);

  for (const sku of g.variantSKUs || []) await fixItem(env, token, sku, { fallbackDescription: g.description, weightLb: cfg.weightLb });

  if (!APPLY) return;
  const res = await ebay(env, token, {
    action: "update_item_group",
    inventoryItemGroupKey: cfg.group,
    title: cfg.title,
    description: g.description,
    imageUrls: urls.slice(0, 12),
    aspects: g.aspects,
    variantSKUs: g.variantSKUs,
    variesBy: g.variesBy,
  });
  if (!res.ok) throw new Error(`update_item_group ${cfg.group}: ${JSON.stringify(res.data)}`);
}

async function main() {
  const env = loadEnv();
  const token = await adminAccessToken(env);
  console.log(APPLY ? "APPLY MODE" : "DRY RUN (pass --apply to write)");
  for (const cfg of LISTINGS) {
    if (ONLY && !ONLY.includes(cfg.code)) continue;
    if (cfg.title.length > 80) throw new Error(`${cfg.code} title too long`);
    console.log(`\n== ${cfg.code}`);
    if (cfg.group) await fixGroup(env, token, cfg);
    else await fixItem(env, token, cfg.sku, { title: cfg.title });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
