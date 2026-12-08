#!/usr/bin/env node
/**
 * Seed + preview + live-submit KK-0022-KHAKI under KK-0022-PARENT (HAT / COLOR_NAME).
 * Then sync, map, set_quantity=2.
 *
 * Usage: node scripts/supabase/seed-submit-kk0022-khaki.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "tmp", "kk0022-khaki");
mkdirSync(OUT, { recursive: true });

const MARKETPLACE_ID = "ATVPDKIKX0DER";
const SELLER_ACCOUNT_ID = "eb9b296d-0a7b-4f7a-ab71-1de48a1afbac";
const PARENT_SKU = "KK-0022-PARENT";
const CHILD_SKU = "KK-0022-KHAKI";
const PRODUCT_TYPE = "HAT";

function loadEnv() {
  const env = { ...process.env };
  for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    const val = m[2].replace(/^["']|["']$/g, "").trim();
    if (val && (!env[m[1]] || !String(env[m[1]]).trim())) env[m[1]] = val;
  }
  if (!env.SUPABASE_DB_PASSWORD && env.PGPASSWORD) {
    env.SUPABASE_DB_PASSWORD = env.PGPASSWORD;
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
  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: rows[0].email,
  });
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
  const data = await resp.json().catch(() => ({}));
  return { ok: resp.ok && data.ok !== false, status: resp.status, data };
}

async function saveDraft(env, token, body) {
  const res = await callFn(env, token, "amazon-save-draft", {
    action: "save",
    ...body,
  });
  if (!res.ok) {
    throw new Error(
      `save-draft failed: ${JSON.stringify(res.data)} status=${res.status}`,
    );
  }
  return res.data;
}

async function main() {
  const env = loadEnv();
  const previewOnly = process.env.PREVIEW_ONLY === "1";
  const c = await connectPgClient();

  const { rows: khakiRows } = await c.query(`
    SELECT p.id AS product_id, p.primary_image_url, p.catalog_image_url,
           v.id AS variant_id, v.option_value, v.preview_image_url, v.stock
    FROM products p
    JOIN product_variants v ON v.product_id = p.id
    WHERE p.code = 'KK-0022' AND v.option_value = 'Khaki'
    LIMIT 1`);
  const khaki = khakiRows[0];
  if (!khaki) throw new Error("Khaki variant missing");

  const { rows: whiteRows } = await c.query(`
    SELECT id, draft_payload, parent_seller_sku
    FROM amazon_listing_drafts
    WHERE seller_sku = 'KK-0022-WHITE' AND draft_status <> 'archived'
    ORDER BY updated_at DESC LIMIT 1`);
  const white = whiteRows[0];
  if (!white?.draft_payload) throw new Error("WHITE draft missing");

  const { rows: parentDrafts } = await c.query(`
    SELECT id FROM amazon_listing_drafts
    WHERE seller_sku = $1 AND draft_status <> 'archived'
    ORDER BY updated_at DESC LIMIT 1`, [PARENT_SKU]);
  const parentDraftId = parentDrafts[0]?.id || null;

  const { rows: gallery } = await c.query(
    `SELECT url FROM product_gallery_images
     WHERE product_id = $1 AND is_active ORDER BY position`,
    [khaki.product_id],
  );

  // Archive prior khaki attempts
  await c.query(
    `UPDATE amazon_listing_drafts
     SET draft_status = 'archived', updated_at = NOW()
     WHERE seller_sku = $1 AND draft_status <> 'archived'`,
    [CHILD_SKU],
  );

  const base = { ...white.draft_payload };
  const imageUrls = [
    khaki.preview_image_url,
    khaki.catalog_image_url || khaki.primary_image_url,
    khaki.primary_image_url,
    ...gallery.map((g) => g.url),
    ...(Array.isArray(base.imageUrls) ? base.imageUrls : []),
  ].filter(Boolean);
  const uniqueImages = [...new Set(imageUrls)].slice(0, 9);

  const qty = Math.max(0, Number(khaki.stock) || 0);
  const title = "Leopard Print Faux Fur Cat Ear Beanie, Khaki";

  const draftPayload = {
    ...base,
    color: "Khaki",
    title,
    item_name: title,
    price: 12.83,
    quantity: qty || 2,
    imageUrls: uniqueImages,
    model_name: CHILD_SKU,
    model_number: CHILD_SKU,
    part_number: CHILD_SKU,
    parentage_level: "child",
    variation_role: "child",
    variation_theme: "COLOR_NAME",
    child_parent_sku_relationship: PARENT_SKU,
    productType: PRODUCT_TYPE,
    bulletPoints: [
      "Ultra-soft faux fur with bold leopard print for cozy warmth and luxe texture.",
      "Playful cat ear design adds a cute, on-trend accent for selfies and street style.",
      "Fold-over cuff provides extra ear coverage and a flexible One Size fits most design.",
      "Khaki leopard tone pairs easily with winter outfits and everyday streetwear.",
      "Hand wash only care; lightweight and packable for travel — great gift for trendsetters.",
    ],
    description:
      "Get cozy and cute with this Leopard Print Faux Fur Cat Ear Beanie in Khaki. Ultra-soft plush faux fur and a playful cat-ear silhouette bring instant personality to any cold-weather outfit. The bold leopard pattern and folded cuff create a chic, on-trend look perfect for streetwear, campus days, or gifting.\n\nStretchy one-size design fits most adults comfortably while the fold-over cuff adds extra warmth around ears. Hand wash only to preserve the faux fur pile.",
  };

  await c.end();

  const token = await adminAccessToken(env);
  console.log("Creating", CHILD_SKU, "under", PARENT_SKU, "qty", draftPayload.quantity);

  const saved = await saveDraft(env, token, {
    kkProductId: khaki.product_id,
    kkVariantId: khaki.variant_id,
    kkSku: "KK-0022",
    sellerSku: CHILD_SKU,
    marketplaceId: MARKETPLACE_ID,
    sellerAccountId: SELLER_ACCOUNT_ID,
    productType: PRODUCT_TYPE,
    variationRole: "child",
    parentDraftId,
    parentSellerSku: PARENT_SKU,
    variationTheme: "COLOR_NAME",
    draftPayload,
  });
  const draftId = saved.draft?.id || saved.draftId || saved.id;
  console.log("Draft", draftId);

  const c2 = await connectPgClient();
  await c2.query(
    `UPDATE amazon_listing_drafts SET product_type = $1, updated_at = NOW()
     WHERE id = $2`,
    [PRODUCT_TYPE, draftId],
  );
  await c2.end();

  console.log("\n=== PREVIEW ===");
  const preview = await callFn(env, token, "amazon-submit-draft-preview", {
    draftId,
    forceLocalPreview: false,
  });
  const issues =
    preview.data?.amazonIssues ||
    preview.data?.validationErrors ||
    preview.data?.issues ||
    preview.data?.response?.issues ||
    [];
  const status = String(
    preview.data?.submissionStatus ||
      preview.data?.status ||
      preview.data?.lastAmazonPreviewStatus ||
      "",
  ).toUpperCase();
  console.log({
    http: preview.status,
    ok: preview.data?.ok,
    status,
    error: preview.data?.error,
    issueCount: issues.length,
  });
  for (const issue of issues.slice(0, 20)) {
    console.log(
      "-",
      issue.severity || issue.severity,
      issue.field || issue.code || issue.issue_code,
      (issue.attributeNames || []).join(","),
      String(issue.message || "").slice(0, 220),
    );
  }

  const previewOk = status === "VALID" || status === "ACCEPTED";
  writeFileSync(
    join(OUT, "preview.json"),
    JSON.stringify({ preview: preview.data, draftId }, null, 2),
  );
  if (!previewOk) {
    console.error("Preview not VALID — stopping");
    process.exitCode = 2;
    return;
  }
  if (previewOnly) {
    console.log("PREVIEW_ONLY=1 — done");
    return;
  }

  console.log("\n=== LIVE SUBMIT ===");
  const live = await callFn(env, token, "amazon-submit-draft", {
    draftId,
    confirmation: "PUBLISH_TO_AMAZON",
  });
  console.log({
    http: live.status,
    ok: live.data?.ok,
    error: live.data?.error,
    submissionStatus: live.data?.submissionStatus || live.data?.status,
    asin: live.data?.asin,
  });
  writeFileSync(join(OUT, "live.json"), JSON.stringify(live.data, null, 2));
  if (live.data?.ok === false || live.status >= 400) {
    process.exitCode = 2;
    return;
  }

  console.log("\n=== sync listing ===");
  const sync = await callFn(env, token, "amazon-sync-listings", {
    sellerAccountId: SELLER_ACCOUNT_ID,
    syncType: "single_sku",
    sellerSku: CHILD_SKU,
    marketplaceIds: [MARKETPLACE_ID],
  });
  console.log(sync.status, {
    ok: sync.data?.ok,
    recordsSeen: sync.data?.recordsSeen,
    warnings: sync.data?.warnings,
  });

  // Also refresh parent so childSkus update
  await callFn(env, token, "amazon-sync-listings", {
    sellerAccountId: SELLER_ACCOUNT_ID,
    syncType: "single_sku",
    sellerSku: PARENT_SKU,
    marketplaceIds: [MARKETPLACE_ID],
  });

  const c3 = await connectPgClient();
  const { rows: listings } = await c3.query(
    `SELECT id, seller_sku, asin, fbm_quantity, listing_status
     FROM amazon_listings
     WHERE seller_account_id = $1 AND seller_sku = $2 LIMIT 1`,
    [SELLER_ACCOUNT_ID, CHILD_SKU],
  );
  const listing = listings[0];
  if (!listing) {
    console.warn("No amazon_listings row yet for", CHILD_SKU);
  } else {
    const existingMap = await c3.query(
      `SELECT id FROM amazon_listing_mappings WHERE amazon_listing_id = $1 LIMIT 1`,
      [listing.id],
    );
    if (existingMap.rows[0]) {
      await c3.query(
        `UPDATE amazon_listing_mappings SET
           kk_product_id = $2, kk_variant_id = $3, kk_sku = 'KK-0022',
           mapping_status = 'mapped', mapping_confidence = 'manual',
           mapped_at = NOW(), notes = 'KK-0022 Khaki child under PARENT',
           updated_at = NOW()
         WHERE id = $1`,
        [existingMap.rows[0].id, khaki.product_id, khaki.variant_id],
      );
    } else {
      await c3.query(
        `INSERT INTO amazon_listing_mappings (
           amazon_listing_id, kk_product_id, kk_variant_id, kk_sku,
           mapping_status, mapping_confidence, mapped_at, notes
         ) VALUES ($1,$2,$3,'KK-0022','mapped','manual',NOW(),'KK-0022 Khaki child under PARENT')`,
        [listing.id, khaki.product_id, khaki.variant_id],
      );
    }
    console.log("Mapped", CHILD_SKU, "→", khaki.variant_id);

    const targetQty = qty || 2;
    console.log(`\n=== set_quantity ${CHILD_SKU} → ${targetQty} ===`);
    const patch = await callFn(env, token, "amazon-bulk-patch-listings", {
      amazonListingIds: [listing.id],
      operation: "set_quantity",
      value: targetQty,
      preview: false,
    });
    console.log(JSON.stringify(patch.data).slice(0, 800));
    if (patch.status < 400 && patch.data?.ok !== false) {
      await c3.query(
        `UPDATE amazon_listings
         SET fbm_quantity = $2, quantity_last_source = 'manual',
             quantity_synced_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        [listing.id, targetQty],
      );
    }
  }

  // eBay sync with productIds
  console.log("\n=== sync-ebay-inventory-quantity (productIds) ===");
  const ebay = await callFn(env, token, "sync-ebay-inventory-quantity", {
    preview: false,
    productIds: [khaki.product_id],
  });
  console.log(ebay.status, JSON.stringify(ebay.data).slice(0, 1200));

  const { rows: final } = await c3.query(
    `SELECT l.seller_sku, l.asin, l.listing_status, l.listing_status_buyable, l.fbm_quantity,
            (l.raw_listing->'relationships'->0->'relationships'->0->'childSkus') AS child_skus,
            (l.raw_listing->'relationships'->0->'relationships'->0->'parentSkus') AS parent_skus,
            m.mapping_status, m.kk_variant_id
     FROM amazon_listings l
     LEFT JOIN amazon_listing_mappings m ON m.amazon_listing_id = l.id
     WHERE l.seller_sku IN ('KK-0022-PARENT','KK-0022-KHAKI','KK-0022-BROWN','KK-0022-WHITE')
       AND l.amazon_sku_absent_at IS NULL
     ORDER BY l.seller_sku`,
  );
  console.log("\n=== FINAL ===");
  console.log(JSON.stringify(final, null, 2));
  writeFileSync(join(OUT, "final.json"), JSON.stringify(final, null, 2));
  await c3.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
