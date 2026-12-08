#!/usr/bin/env node
/**
 * Amazon novelty coin relist:
 * 1) Archive old COLLECTIBLE_COINS drafts (leave Amazon ASINs inactive)
 * 2) Seed -NOV SKUs under TOYS_AND_GAMES + gag-and-practical-joke-toys
 * 3) Preview then live-submit PARENT → BRONZE → SILVER → BUNDLE
 *
 * Usage: node scripts/supabase/relist-kk0034-novelty-amazon.mjs
 * Env: SKIP_SUBMIT=1 to seed only; PREVIEW_ONLY=1 to skip live publish
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "tmp", "coin-bundle");

const MARKETPLACE_ID = "ATVPDKIKX0DER";
const SELLER_ACCOUNT_ID = "eb9b296d-0a7b-4f7a-ab71-1de48a1afbac";
const PRODUCT_TYPE = "TOYS_AND_GAMES";
const ITEM_TYPE = "gag-and-practical-joke-toys";

const OLD_SKUS = ["KK-0034-PARENT", "KK-0034-BRONZE", "KK-0025-SILVER", "KK-0034B"];
const ORDER = [
  "KK-0034-PARENT-NOV",
  "KK-0034-BRONZE-NOV",
  "KK-0025-SILVER-NOV",
  "KK-0034B-NOV",
];

function loadEnv() {
  const env = { ...process.env };
  for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    const val = m[2].replace(/^["']|["']$/g, "").trim();
    if (val && (!env[m[1]] || !String(env[m[1]]).trim())) env[m[1]] = val;
  }
  if (!env.SUPABASE_DB_PASSWORD && env.PGPASSWORD) env.SUPABASE_DB_PASSWORD = env.PGPASSWORD;
  Object.assign(process.env, env);
  return env;
}

async function adminAccessToken(env) {
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const client = await connectPgClient();
  let email;
  try {
    const { rows } = await client.query(`
      SELECT email FROM auth.users
      WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean, false) = true
      ORDER BY created_at LIMIT 1`);
    email = rows[0]?.email;
  } finally {
    await client.end();
  }
  if (!email) throw new Error("No admin email");
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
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
    generic_keyword: "novelty challenge coin gag joke flip coin funny gift",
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

  // ── stock ──
  const stock = await c.query(`
    SELECT p.code, v.stock::int AS stock, p.id AS product_id, v.id AS variant_id,
           p.name, p.price, p.primary_image_url, p.catalog_image_url,
           (SELECT jsonb_agg(url ORDER BY position)
              FROM product_gallery_images g
             WHERE g.product_id = p.id AND g.is_active) AS gallery
    FROM products p
    JOIN product_variants v ON v.product_id = p.id AND COALESCE(v.is_active, true)
    WHERE p.code IN ('KK-0034','KK-0025','KK-0034B')
    ORDER BY p.code`);
  const byCode = Object.fromEntries(stock.rows.map((r) => [r.code, r]));
  const bronze = byCode["KK-0034"];
  const silver = byCode["KK-0025"];
  const bundle = byCode["KK-0034B"];
  if (!bronze || !silver || !bundle) throw new Error("Missing coin products");

  const bronzeQty = Math.max(0, Number(bronze.stock) || 0);
  const silverQty = Math.max(0, Number(silver.stock) || 0);
  const setCapacity = Math.min(bronzeQty, silverQty);
  console.log({ bronzeQty, silverQty, setCapacity, productType: PRODUCT_TYPE, itemType: ITEM_TYPE });

  // ── 1. Archive old drafts ──
  const archived = await c.query(
    `UPDATE amazon_listing_drafts
     SET draft_status = 'archived', updated_at = NOW()
     WHERE seller_sku = ANY($1::text[])
       AND draft_status <> 'archived'
     RETURNING seller_sku, id`,
    [OLD_SKUS],
  );
  console.log("Archived old drafts", archived.rows);

  // Also archive any prior -NOV attempts
  const archivedNov = await c.query(
    `UPDATE amazon_listing_drafts
     SET draft_status = 'archived', updated_at = NOW()
     WHERE seller_sku = ANY($1::text[])
       AND draft_status <> 'archived'
     RETURNING seller_sku, id`,
    [ORDER],
  );
  if (archivedNov.rows.length) console.log("Archived prior NOV drafts", archivedNov.rows);

  await c.end();

  const token = await adminAccessToken(env);

  const bronzeImages = [
    bronze.primary_image_url || bronze.catalog_image_url,
    ...(Array.isArray(bronze.gallery) ? bronze.gallery : []),
  ].filter(Boolean);
  const silverImages = [
    silver.primary_image_url || silver.catalog_image_url,
    ...(Array.isArray(silver.gallery) ? silver.gallery : []),
  ].filter(Boolean);
  const bundleImages = [
    bundle.primary_image_url || bundle.catalog_image_url,
    ...(Array.isArray(bundle.gallery) ? bundle.gallery : []),
  ].filter(Boolean);

  // ── 2. Seed NOV drafts ──
  console.log("\nCreating parent KK-0034-PARENT-NOV...");
  const parent = await saveDraft(env, token, {
    kkProductId: bronze.product_id,
    kkSku: "KK-0034",
    sellerSku: "KK-0034-PARENT-NOV",
    marketplaceId: MARKETPLACE_ID,
    sellerAccountId: SELLER_ACCOUNT_ID,
    productType: PRODUCT_TYPE,
    variationRole: "parent",
    variationTheme: "COLOR_NAME",
    draftPayload: {
      ...baseAttrs(),
      title: "Funny Heads or Tails Challenge Coin Bronze or Silver Novelty Gag Coin",
      item_name: "Funny Heads or Tails Challenge Coin Bronze or Silver Novelty Gag Coin",
      description:
        "Funny Heads or Tails novelty challenge coin — choose bronze or silver finish. Playful gag coin for gifts, desks, and silly decisions.",
      product_description:
        "Funny Heads or Tails novelty challenge coin — choose bronze or silver finish. Playful gag coin for gifts, desks, and silly decisions.",
      bullet_point: [
        "Funny Heads or Tails novelty challenge coin",
        "Available in bronze or silver finish",
        "Gag & practical joke style novelty coin",
        "Also available as a bronze and silver 2-pack set",
      ],
      imageUrls: bronzeImages.slice(0, 1),
      variation_theme: "COLOR_NAME",
      parentage_level: "parent",
    },
  });
  const parentDraftId = parent.draft?.id || parent.draftId || parent.id;
  console.log("Parent", parentDraftId);

  console.log("Creating Bronze child...");
  const bronzeDraft = await saveDraft(env, token, {
    kkProductId: bronze.product_id,
    kkVariantId: bronze.variant_id,
    kkSku: "KK-0034",
    sellerSku: "KK-0034-BRONZE-NOV",
    marketplaceId: MARKETPLACE_ID,
    sellerAccountId: SELLER_ACCOUNT_ID,
    productType: PRODUCT_TYPE,
    variationRole: "child",
    parentDraftId,
    parentSellerSku: "KK-0034-PARENT-NOV",
    variationTheme: "COLOR_NAME",
    draftPayload: {
      ...baseAttrs(),
      title: "Funny Heads or Tails Challenge Coin Bronze Novelty Gag Coin",
      item_name: "Funny Heads or Tails Challenge Coin Bronze Novelty Gag Coin",
      color: "Bronze",
      price: 9.99,
      quantity: bronzeQty || 1,
      description:
        "Bronze Funny Heads or Tails novelty challenge coin — a playful gag coin for flipping decisions, gifting, or desk laughs.",
      product_description:
        "Bronze Funny Heads or Tails novelty challenge coin — a playful gag coin for flipping decisions, gifting, or desk laughs.",
      bullet_point: [
        "Bronze finish Funny Heads or Tails novelty challenge coin",
        "Gag & practical joke novelty coin for gifts and everyday fun",
        "Compact pocket-friendly metal coin",
        "Also available in silver and as a bronze+silver set",
      ],
      imageUrls: bronzeImages.slice(0, 6),
      variation_theme: "COLOR_NAME",
      parentage_level: "child",
      child_parent_sku_relationship: "KK-0034-PARENT-NOV",
      model_name: "KK-0034-BRONZE-NOV",
      model_number: "KK-0034-BRONZE-NOV",
      number_of_items: 1,
      item_package_quantity: 1,
    },
  });
  console.log("Bronze", bronzeDraft.draft?.id || bronzeDraft.draftId);

  console.log("Creating Silver child...");
  const silverDraft = await saveDraft(env, token, {
    kkProductId: silver.product_id,
    kkVariantId: silver.variant_id,
    kkSku: "KK-0025",
    sellerSku: "KK-0025-SILVER-NOV",
    marketplaceId: MARKETPLACE_ID,
    sellerAccountId: SELLER_ACCOUNT_ID,
    productType: PRODUCT_TYPE,
    variationRole: "child",
    parentDraftId,
    parentSellerSku: "KK-0034-PARENT-NOV",
    variationTheme: "COLOR_NAME",
    draftPayload: {
      ...baseAttrs(),
      title: "Funny Heads or Tails Challenge Coin Silver Novelty Gag Coin",
      item_name: "Funny Heads or Tails Challenge Coin Silver Novelty Gag Coin",
      color: "Silver",
      price: 9.99,
      quantity: silverQty || 1,
      description:
        "Silver Funny Heads or Tails novelty challenge coin — a playful gag coin for flipping decisions, gifting, or desk laughs.",
      product_description:
        "Silver Funny Heads or Tails novelty challenge coin — a playful gag coin for flipping decisions, gifting, or desk laughs.",
      bullet_point: [
        "Silver finish Funny Heads or Tails novelty challenge coin",
        "Gag & practical joke novelty coin for gifts and everyday fun",
        "Compact pocket-friendly metal coin",
        "Also available in bronze and as a bronze+silver set",
      ],
      imageUrls: silverImages.slice(0, 6),
      variation_theme: "COLOR_NAME",
      parentage_level: "child",
      child_parent_sku_relationship: "KK-0034-PARENT-NOV",
      model_name: "KK-0025-SILVER-NOV",
      model_number: "KK-0025-SILVER-NOV",
      number_of_items: 1,
      item_package_quantity: 1,
    },
  });
  console.log("Silver", silverDraft.draft?.id || silverDraft.draftId);

  console.log("Creating Bundle standalone...");
  const bundleDraft = await saveDraft(env, token, {
    kkProductId: bundle.product_id,
    kkVariantId: bundle.variant_id,
    kkSku: "KK-0034B",
    sellerSku: "KK-0034B-NOV",
    marketplaceId: MARKETPLACE_ID,
    sellerAccountId: SELLER_ACCOUNT_ID,
    productType: PRODUCT_TYPE,
    variationRole: "standalone",
    draftPayload: {
      ...baseAttrs(),
      title: "Funny Heads or Tails Challenge Coin Set Bronze & Silver 2 Pack Novelty Gag Gift",
      item_name: "Funny Heads or Tails Challenge Coin Set Bronze & Silver 2 Pack Novelty Gag Gift",
      color: "Multicolor",
      price: 17.99,
      quantity: setCapacity || 1,
      description:
        "Get both finishes in one set. This Funny Heads or Tails novelty challenge coin bundle includes one bronze and one silver gag coin for gifting or matching desk laughs.",
      product_description:
        "Get both finishes in one set. This Funny Heads or Tails novelty challenge coin bundle includes one bronze and one silver gag coin for gifting or matching desk laughs.",
      bullet_point: [
        "Includes one bronze and one silver Funny Heads or Tails novelty challenge coin",
        "Classic heads-or-tails gag coin design",
        "Two complementary metal finishes in one set",
        "Compact novelty gift pair",
        "Sold as a complete 2-coin set",
      ],
      imageUrls: bundleImages.slice(0, 6),
      model_name: "KK-0034B-NOV",
      model_number: "KK-0034B-NOV",
      number_of_items: 2,
      item_package_quantity: 2,
    },
  });
  console.log("Bundle", bundleDraft.draft?.id || bundleDraft.draftId);

  // Ensure product_type column matches
  const c2 = await connectPgClient();
  await c2.query(
    `UPDATE amazon_listing_drafts
     SET product_type = $1, updated_at = NOW()
     WHERE seller_sku = ANY($2::text[]) AND draft_status <> 'archived'`,
    [PRODUCT_TYPE, ORDER],
  );
  const { rows: drafts } = await c2.query(
    `SELECT id, seller_sku, draft_status, product_type, variation_role, parent_seller_sku
     FROM amazon_listing_drafts
     WHERE seller_sku = ANY($1::text[]) AND draft_status <> 'archived'
     ORDER BY seller_sku`,
    [ORDER],
  );
  await c2.end();
  console.log("Seeded drafts", drafts);

  writeFileSync(
    join(OUT, "novelty-relist-seeded.json"),
    JSON.stringify({ productType: PRODUCT_TYPE, itemType: ITEM_TYPE, bronzeQty, silverQty, setCapacity, drafts }, null, 2),
  );

  if (skipSubmit) {
    console.log("SKIP_SUBMIT=1 — stopping after seed");
    return;
  }

  // ── 3. Preview + submit ──
  const bySku = new Map(drafts.map((d) => [d.seller_sku, d]));
  const results = [];

  for (const sku of ORDER) {
    const row = bySku.get(sku);
    if (!row) throw new Error(`Missing draft ${sku}`);

    console.log(`\n=== PREVIEW ${sku} (${row.id}) ===`);
    const preview = await callFn(env, token, "amazon-submit-draft-preview", {
      draftId: row.id,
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
      message: preview.data?.message,
      issueCount: issues.length,
    });
    for (const issue of issues.slice(0, 15)) {
      console.log(
        "-",
        issue.severity || issue.severity,
        issue.field || issue.code || issue.issue_code,
        (issue.attributeNames || []).join(","),
        String(issue.message || "").slice(0, 200),
      );
    }

    const previewOk = status === "VALID" || status === "ACCEPTED";

    if (!previewOk) {
      results.push({
        sku,
        draftId: row.id,
        previewStatus: status || preview.data?.error,
        liveOk: false,
        stopped: true,
        issues,
      });
      console.error(`Preview not VALID for ${sku} — stopping before live submit`);
      writeFileSync(join(OUT, "novelty-relist-results.json"), JSON.stringify({ results, preview: preview.data }, null, 2));
      process.exitCode = 2;
      return;
    }

    if (previewOnly) {
      results.push({ sku, draftId: row.id, previewStatus: status, liveOk: null, previewOnly: true });
      continue;
    }

    console.log(`=== LIVE SUBMIT ${sku} ===`);
    const live = await callFn(env, token, "amazon-submit-draft", {
      draftId: row.id,
      confirmation: "PUBLISH_TO_AMAZON",
    });
    console.log({
      http: live.status,
      ok: live.data?.ok,
      error: live.data?.error,
      submissionStatus: live.data?.submissionStatus || live.data?.status,
      asin: live.data?.asin,
      listingId: live.data?.publishedAmazonListingId,
    });
    if (Array.isArray(live.data?.issues)) {
      for (const issue of live.data.issues.slice(0, 12)) {
        console.log("-", issue.severity, issue.code, (issue.attributeNames || []).join(","), String(issue.message || "").slice(0, 160));
      }
    }

    results.push({
      sku,
      draftId: row.id,
      previewStatus: status,
      liveOk: live.ok,
      liveError: live.data?.error,
      liveStatus: live.data?.submissionStatus || live.data?.status,
      asin: live.data?.asin,
    });

    if (!live.ok && live.data?.error !== "already_submitted") {
      console.error(`Stopping after failure on ${sku}`);
      writeFileSync(join(OUT, "novelty-relist-results.json"), JSON.stringify({ results }, null, 2));
      process.exitCode = 3;
      return;
    }

    await new Promise((r) => setTimeout(r, 2500));
  }

  writeFileSync(
    join(OUT, "novelty-relist-results.json"),
    JSON.stringify({ productType: PRODUCT_TYPE, itemType: ITEM_TYPE, bronzeQty, silverQty, setCapacity, results }, null, 2),
  );
  console.log("\n=== SUMMARY ===");
  console.log(JSON.stringify(results, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
