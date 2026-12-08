#!/usr/bin/env node
/**
 * Seed + submit standalone Amazon novelty draft for KK-0054 (Silver Red Enamel).
 * Seller SKU: KK-0054-SILVER-RED-NOV under TOYS_AND_GAMES / gag-and-practical-joke-toys.
 * Does NOT attach to KK-0034-PARENT-NOV family.
 *
 * Usage: node scripts/supabase/seed-submit-kk0054-amazon.mjs
 *        PREVIEW_ONLY=1  SKIP_SUBMIT=1
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "tmp", "kk0054");
const MARKETPLACE_ID = "ATVPDKIKX0DER";
const SELLER_ACCOUNT_ID = "eb9b296d-0a7b-4f7a-ab71-1de48a1afbac";
const PRODUCT_TYPE = "TOYS_AND_GAMES";
const ITEM_TYPE = "gag-and-practical-joke-toys";
const SELLER_SKU = "KK-0054-SILVER-RED-NOV";
const CODE = "KK-0054";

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
  const res = await callFn(env, token, "amazon-save-draft", { action: "save", ...body });
  if (!res.ok) throw new Error(`save-draft failed: ${JSON.stringify(res.data)} status=${res.status}`);
  return res.data;
}

function baseAttrs() {
  return {
    brand: "Generic",
    manufacturer: "Generic",
    country_of_origin: "CN",
    supplier_declared_dg_hz_regulation: "not_applicable",
    supplier_declared_has_product_identifier_exemption: true,
    item_type_keyword: ITEM_TYPE,
    condition_type: "new_new",
    material: "Metal",
    target_audience_keyword: "Unisex Adult",
    cpsia_cautionary_statement: "no_warning_applicable",
    batteries_required: false,
    are_batteries_included: false,
    is_assembly_required: false,
    target_gender: "unisex",
    age_range_description: "Adult",
    manufacturer_minimum_age: 216,
    manufacturer_maximum_age: 1200,
    educational_objective: "Not Applicable",
    safety_warning: "no_warning_applicable",
    included_components: "Novelty challenge coin",
    generic_keyword: "novelty challenge coin gag joke flip coin funny gift red enamel",
    item_dimensions: "1.6 x 1.6 x 0.12 inches",
    productType: PRODUCT_TYPE,
  };
}

async function main() {
  const env = loadEnv();
  mkdirSync(OUT, { recursive: true });
  const skipSubmit = process.env.SKIP_SUBMIT === "1";
  const previewOnly = process.env.PREVIEW_ONLY === "1";

  const c = await connectPgClient();
  const { rows } = await c.query(`
    SELECT p.id AS product_id, v.id AS variant_id, p.name, p.price,
           p.primary_image_url, p.catalog_image_url, v.stock::int AS stock,
           public.get_channel_sync_available_qty(v.id)::int AS avail,
           (SELECT jsonb_agg(url ORDER BY position)
              FROM product_gallery_images g
             WHERE g.product_id = p.id AND g.is_active) AS gallery
    FROM products p
    JOIN product_variants v ON v.product_id = p.id AND COALESCE(v.is_active, true)
    WHERE p.code = $1
    LIMIT 1`, [CODE]);
  const row = rows[0];
  if (!row) throw new Error("KK-0054 missing");

  const qty = Math.max(1, Number(row.avail ?? row.stock) || 0);
  const images = [
    row.primary_image_url || row.catalog_image_url,
    ...(Array.isArray(row.gallery) ? row.gallery : []),
  ].filter(Boolean);

  // Archive any prior attempt for this seller SKU
  await c.query(
    `UPDATE amazon_listing_drafts
     SET draft_status = 'archived', updated_at = NOW()
     WHERE seller_sku = $1 AND draft_status <> 'archived'`,
    [SELLER_SKU]
  );
  await c.end();

  const token = await adminAccessToken(env);
  console.log({ sellerSku: SELLER_SKU, qty, imageCount: images.length });

  const draft = await saveDraft(env, token, {
    kkProductId: row.product_id,
    kkVariantId: row.variant_id,
    kkSku: CODE,
    sellerSku: SELLER_SKU,
    marketplaceId: MARKETPLACE_ID,
    sellerAccountId: SELLER_ACCOUNT_ID,
    productType: PRODUCT_TYPE,
    variationRole: "standalone",
    draftPayload: {
      ...baseAttrs(),
      title: "Funny Heads or Tails Challenge Coin Silver Red Enamel Novelty Gag Coin",
      item_name: "Funny Heads or Tails Challenge Coin Silver Red Enamel Novelty Gag Coin",
      color: "Silver Red",
      price: 9.99,
      quantity: qty,
      description:
        "Silver Funny Heads or Tails novelty challenge coin with bold red enamel accents — a playful gag coin for flipping decisions, gifting, or desk laughs.",
      product_description:
        "Silver Funny Heads or Tails novelty challenge coin with bold red enamel accents — a playful gag coin for flipping decisions, gifting, or desk laughs.",
      bullet_point: [
        "Silver finish Funny Heads or Tails novelty challenge coin with red enamel accents",
        "Gag & practical joke novelty coin for gifts and everyday fun",
        "Compact pocket-friendly metal coin",
        "Distinct red-enamel edition alongside silver and bronze finishes",
        "Adult novelty gag coin — not a legal tender collectible",
      ],
      imageUrls: images.slice(0, 6),
      model_name: SELLER_SKU,
      model_number: SELLER_SKU,
      part_number: SELLER_SKU,
      number_of_items: 1,
      item_package_quantity: 1,
    },
  });

  const draftId = draft.draft?.id || draft.draftId || draft.id;
  console.log("Draft", draftId);

  const c2 = await connectPgClient();
  await c2.query(
    `UPDATE amazon_listing_drafts SET product_type = $1, updated_at = NOW() WHERE id = $2`,
    [PRODUCT_TYPE, draftId]
  );
  const { rows: drafts } = await c2.query(
    `SELECT id, seller_sku, draft_status, product_type, variation_role
     FROM amazon_listing_drafts WHERE id = $1`,
    [draftId]
  );
  await c2.end();
  writeFileSync(join(OUT, "amazon-seed.json"), JSON.stringify({ qty, drafts }, null, 2));

  if (skipSubmit) {
    console.log("SKIP_SUBMIT=1 — stopping after seed");
    return;
  }

  console.log(`\n=== PREVIEW ${SELLER_SKU} ===`);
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
      ""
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
      String(issue.message || "").slice(0, 220)
    );
  }

  const previewOk = status === "VALID" || status === "ACCEPTED";
  if (!previewOk) {
    writeFileSync(join(OUT, "amazon-preview.json"), JSON.stringify(preview.data, null, 2));
    throw new Error(`Preview not VALID for ${SELLER_SKU}: ${status || preview.data?.error}`);
  }

  if (previewOnly) {
    console.log("PREVIEW_ONLY=1 — skipping live submit");
    return;
  }

  console.log(`=== LIVE SUBMIT ${SELLER_SKU} ===`);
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
  if (Array.isArray(live.data?.issues)) {
    for (const issue of live.data.issues.slice(0, 12)) {
      console.log(
        "-",
        issue.severity,
        issue.code,
        (issue.attributeNames || []).join(","),
        String(issue.message || "").slice(0, 160)
      );
    }
  }
  writeFileSync(join(OUT, "amazon-submit.json"), JSON.stringify(live.data, null, 2));
  if (!live.ok && live.data?.error !== "already_submitted") {
    throw new Error(`Live submit failed: ${JSON.stringify(live.data)}`);
  }

  // Sync listing + map + push qty
  console.log("\n=== sync listing ===");
  const sync = await callFn(env, token, "amazon-sync-listings", {
    sellerAccountId: SELLER_ACCOUNT_ID,
    syncType: "single_sku",
    sellerSku: SELLER_SKU,
    marketplaceIds: [MARKETPLACE_ID],
  });
  console.log(sync.status, {
    ok: sync.data?.ok,
    recordsUpserted: sync.data?.recordsUpserted,
    error: sync.data?.error,
  });

  const c3 = await connectPgClient();
  const { rows: listings } = await c3.query(
    `SELECT id, seller_sku, asin, listing_status, fbm_quantity
     FROM amazon_listings WHERE seller_sku = $1 LIMIT 1`,
    [SELLER_SKU]
  );
  const listing = listings[0];
  if (listing) {
    await c3.query(
      `UPDATE amazon_listings SET kk_variant_id = $2, updated_at = NOW() WHERE id = $1`,
      [listing.id, row.variant_id]
    );
    const existing = await c3.query(
      `SELECT id FROM amazon_listing_mappings WHERE amazon_listing_id = $1 LIMIT 1`,
      [listing.id]
    );
    if (existing.rows[0]) {
      await c3.query(
        `UPDATE amazon_listing_mappings
         SET kk_product_id=$2, kk_variant_id=$3, kk_sku=$4, mapping_status='mapped',
             mapped_at=NOW(), updated_at=NOW(),
             notes='Standalone novelty KK-0054 silver red enamel'
         WHERE id=$1`,
        [existing.rows[0].id, row.product_id, row.variant_id, CODE]
      );
    } else {
      await c3.query(
        `INSERT INTO amazon_listing_mappings (
           amazon_listing_id, kk_product_id, kk_variant_id, kk_sku,
           mapping_status, mapping_confidence, mapped_at, notes
         ) VALUES ($1,$2,$3,$4,'mapped','manual',NOW(),'Standalone novelty KK-0054 silver red enamel')`,
        [listing.id, row.product_id, row.variant_id, CODE]
      );
    }

    console.log(`=== set_quantity ${SELLER_SKU} → ${qty} ===`);
    const patch = await callFn(env, token, "amazon-bulk-patch-listings", {
      amazonListingIds: [listing.id],
      operation: "set_quantity",
      value: qty,
      preview: false,
    });
    console.log(JSON.stringify(patch.data, null, 2).slice(0, 1000));
    await c3.query(
      `UPDATE amazon_listings
       SET fbm_quantity=$2, quantity_last_source='manual', quantity_synced_at=NOW(), updated_at=NOW()
       WHERE id=$1`,
      [listing.id, qty]
    );
  } else {
    console.warn("No amazon_listings row yet for", SELLER_SKU, "— may still be processing");
  }
  await c3.end();
  console.log({ ok: true, draftId, listing });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
