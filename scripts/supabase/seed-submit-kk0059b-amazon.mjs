#!/usr/bin/env node
/**
 * Seed + preview + live-submit KK-0059B KEYCHAIN parent + 2 combo children,
 * then sync, map, and push FBM qty from virtual bundle availability.
 *
 * Usage: node scripts/supabase/seed-submit-kk0059b-amazon.mjs
 * Env: SKIP_SUBMIT=1 seed only; PREVIEW_ONLY=1 skip live publish
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "tmp", "yogurt-2pack");
mkdirSync(OUT, { recursive: true });

const MARKETPLACE_ID = "ATVPDKIKX0DER";
const SELLER_ACCOUNT_ID = "eb9b296d-0a7b-4f7a-ab71-1de48a1afbac";
const PRODUCT_TYPE = "KEYCHAIN";
const PARENT_SKU = "KK-0059B-PARENT";
const ORDER = [PARENT_SKU, "KK-0059B-PNKYEL", "KK-0059B-LTBWHI"];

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

function baseAttrs() {
  return {
    brand: "Generic",
    manufacturer: "Generic",
    country_of_origin: "CN",
    supplier_declared_dg_hz_regulation: "not_applicable",
    supplier_declared_has_product_identifier_exemption: true,
    item_type_keyword: "key-chains",
    conditionType: "new_new",
    department: "Unisex",
    import_designation: "Imported",
    material: "Polyester",
    closure: "Lobster Clasp",
    size: "Small",
    special_feature: "Quick Release",
    style: "Casual",
    theme: "Food",
    target_gender: "unisex",
    fulfillmentChannel: "DEFAULT",
    productType: PRODUCT_TYPE,
    item_package_dimensions: "8 x 6 x 4 in",
    item_package_weight: "4 ounces",
    item_weight: "2.4 ounces",
    generic_keyword:
      "yogurt cup keychain 2 pack, pudding charm set, kawaii bag charm pair, cute food keyring",
  };
}

async function main() {
  const env = loadEnv();
  const skipSubmit = process.env.SKIP_SUBMIT === "1";
  const previewOnly = process.env.PREVIEW_ONLY === "1";
  const c = await connectPgClient();

  const { rows: productRows } = await c.query(`
    SELECT p.id AS product_id, p.code, p.price, p.primary_image_url, p.catalog_image_url,
           v.id AS variant_id, v.sku, v.option_value, v.preview_image_url, v.stock
    FROM products p
    JOIN product_variants v ON v.product_id = p.id AND COALESCE(v.is_active, true)
    WHERE p.code = 'KK-0059B'
    ORDER BY v.sort_order NULLS LAST
  `);
  if (productRows.length < 2) throw new Error("KK-0059B variants missing");
  const productId = productRows[0].product_id;
  const bySku = Object.fromEntries(productRows.map((r) => [r.sku, r]));
  const pnkyel = bySku["KK-0059B-PNKYEL"];
  const ltbwhi = bySku["KK-0059B-LTBWHI"];
  if (!pnkyel || !ltbwhi) throw new Error("Expected PNKYEL and LTBWHI variants");

  async function virtualQty(variantId) {
    const { rows } = await c.query(
      `SELECT public.get_channel_sync_available_qty($1::uuid) AS qty`,
      [variantId],
    );
    const q = Number(rows[0]?.qty);
    return Number.isFinite(q) ? Math.max(0, Math.trunc(q)) : 0;
  }

  let pnkyelQty = await virtualQty(pnkyel.variant_id);
  let ltbwhiQty = await virtualQty(ltbwhi.variant_id);
  // Fallback to min component stock if RPC returns 0 before live mapping
  if (pnkyelQty === 0 || ltbwhiQty === 0) {
    const comps = await c.query(`
      SELECT bv.sku AS bundle_sku, cv.option_value, cv.stock
      FROM inventory_bundle_rules br
      JOIN product_variants bv ON bv.id = br.bundle_variant_id
      JOIN product_variants cv ON cv.id = br.component_variant_id
      WHERE bv.sku IN ('KK-0059B-PNKYEL','KK-0059B-LTBWHI') AND br.is_active
    `);
    const minFor = (sku) => {
      const stocks = comps.rows
        .filter((r) => r.bundle_sku === sku)
        .map((r) => Number(r.stock) || 0);
      return stocks.length ? Math.min(...stocks) : 0;
    };
    if (pnkyelQty === 0) pnkyelQty = minFor("KK-0059B-PNKYEL");
    if (ltbwhiQty === 0) ltbwhiQty = minFor("KK-0059B-LTBWHI");
  }
  console.log({ pnkyelQty, ltbwhiQty });

  const { rows: gallery } = await c.query(
    `SELECT url FROM product_gallery_images
     WHERE product_id = $1 AND is_active
     ORDER BY position`,
    [productId],
  );
  const galleryUrls = gallery.map((g) => g.url);

  // Archive prior attempts
  const archived = await c.query(
    `UPDATE amazon_listing_drafts
     SET draft_status = 'archived', updated_at = NOW()
     WHERE seller_sku = ANY($1::text[])
       AND draft_status <> 'archived'
     RETURNING seller_sku, id`,
    [ORDER],
  );
  if (archived.rows.length) console.log("Archived prior drafts", archived.rows);

  await c.end();

  const token = await adminAccessToken(env);

  const parentImages = [
    pnkyel.preview_image_url || pnkyel.primary_image_url,
    ...galleryUrls,
  ].filter(Boolean);
  const pnkyelImages = [
    pnkyel.preview_image_url,
    ...galleryUrls,
    productRows[0].primary_image_url,
  ].filter(Boolean);
  const ltbwhiImages = [
    ltbwhi.preview_image_url,
    ...galleryUrls,
  ].filter(Boolean);

  console.log("\nCreating parent", PARENT_SKU);
  const parent = await saveDraft(env, token, {
    kkProductId: productId,
    kkSku: "KK-0059B",
    sellerSku: PARENT_SKU,
    marketplaceId: MARKETPLACE_ID,
    sellerAccountId: SELLER_ACCOUNT_ID,
    productType: PRODUCT_TYPE,
    variationRole: "parent",
    variationTheme: "COLOR_NAME",
    draftPayload: {
      ...baseAttrs(),
      title: "Yogurt Cup Charm Keychain 2-Pack - Cute Pudding Bag Charm Set",
      item_name: "Yogurt Cup Charm Keychain 2-Pack - Cute Pudding Bag Charm Set",
      description:
        "Cute yogurt cup / pudding charm keychain 2-pack. Choose a color combo for bags, keys, and zipper pulls.",
      bulletPoints: [
        "2-pack yogurt cup / pudding bag charm keychain set",
        "Choose Pink & Yellow or Light Blue & White",
        "Kawaii food charm style with lobster clasp",
        "Lightweight acrylic and metal accents",
        "Great gift for cute accessory fans",
      ],
      imageUrls: parentImages.slice(0, 1),
      variation_theme: "COLOR_NAME",
      parentage_level: "parent",
      variation_role: "parent",
      model_name: PARENT_SKU,
      model_number: PARENT_SKU,
      part_number: PARENT_SKU,
      number_of_items: "2",
      included_components: "2 keychain charms",
    },
  });
  const parentDraftId = parent.draft?.id || parent.draftId || parent.id;
  console.log("Parent", parentDraftId);

  console.log("Creating Pink & Yellow child...");
  await saveDraft(env, token, {
    kkProductId: productId,
    kkVariantId: pnkyel.variant_id,
    kkSku: "KK-0059B",
    sellerSku: "KK-0059B-PNKYEL",
    marketplaceId: MARKETPLACE_ID,
    sellerAccountId: SELLER_ACCOUNT_ID,
    productType: PRODUCT_TYPE,
    variationRole: "child",
    parentDraftId,
    parentSellerSku: PARENT_SKU,
    variationTheme: "COLOR_NAME",
    draftPayload: {
      ...baseAttrs(),
      title: "Yogurt Cup Charm Keychain 2-Pack - Pink & Yellow Cute Bag Charms",
      item_name: "Yogurt Cup Charm Keychain 2-Pack - Pink & Yellow Cute Bag Charms",
      color: "Pink & Yellow",
      price: 17.99,
      quantity: Math.max(1, pnkyelQty),
      description:
        "Fixed 2-pack: one Pink and one Yellow yogurt cup / pudding charm keychain. Cute kawaii bag charms with lobster clasp — a ready-to-gift color pair.",
      bulletPoints: [
        "Includes one Pink and one Yellow yogurt cup charm keychain",
        "Fixed color combo — exactly as pictured",
        "Kawaii food / pudding style bag charms",
        "Lobster clasp; lightweight everyday carry",
        "Also available as Light Blue & White 2-pack",
      ],
      imageUrls: [...new Set(pnkyelImages)].slice(0, 6),
      variation_theme: "COLOR_NAME",
      parentage_level: "child",
      variation_role: "child",
      child_parent_sku_relationship: PARENT_SKU,
      model_name: "KK-0059B-PNKYEL",
      model_number: "KK-0059B-PNKYEL",
      part_number: "KK-0059B-PNKYEL",
      number_of_items: "2",
      item_package_quantity: "2",
      included_components: "Pink charm, Yellow charm",
    },
  });

  console.log("Creating Light Blue & White child...");
  await saveDraft(env, token, {
    kkProductId: productId,
    kkVariantId: ltbwhi.variant_id,
    kkSku: "KK-0059B",
    sellerSku: "KK-0059B-LTBWHI",
    marketplaceId: MARKETPLACE_ID,
    sellerAccountId: SELLER_ACCOUNT_ID,
    productType: PRODUCT_TYPE,
    variationRole: "child",
    parentDraftId,
    parentSellerSku: PARENT_SKU,
    variationTheme: "COLOR_NAME",
    draftPayload: {
      ...baseAttrs(),
      title: "Yogurt Cup Charm Keychain 2-Pack - Light Blue & White Cute Bag Charms",
      item_name:
        "Yogurt Cup Charm Keychain 2-Pack - Light Blue & White Cute Bag Charms",
      color: "Light Blue & White",
      price: 17.99,
      quantity: Math.max(1, ltbwhiQty),
      description:
        "Fixed 2-pack: one Light Blue and one White yogurt cup / pudding charm keychain. Soft pastel pair for bags, keys, and zipper pulls.",
      bulletPoints: [
        "Includes one Light Blue and one White yogurt cup charm keychain",
        "Fixed color combo — exactly as pictured",
        "Kawaii food / pudding style bag charms",
        "Lobster clasp; lightweight everyday carry",
        "Also available as Pink & Yellow 2-pack",
      ],
      imageUrls: [...new Set(ltbwhiImages)].slice(0, 6),
      variation_theme: "COLOR_NAME",
      parentage_level: "child",
      variation_role: "child",
      child_parent_sku_relationship: PARENT_SKU,
      model_name: "KK-0059B-LTBWHI",
      model_number: "KK-0059B-LTBWHI",
      part_number: "KK-0059B-LTBWHI",
      number_of_items: "2",
      item_package_quantity: "2",
      included_components: "Light Blue charm, White charm",
    },
  });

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
     ORDER BY array_position($1::text[], seller_sku)`,
    [ORDER],
  );
  await c2.end();
  console.log("Seeded drafts", drafts);
  writeFileSync(
    join(OUT, "amazon-seeded.json"),
    JSON.stringify({ pnkyelQty, ltbwhiQty, drafts }, null, 2),
  );

  if (skipSubmit) {
    console.log("SKIP_SUBMIT=1 — stopping after seed");
    return;
  }

  const draftBySku = new Map(drafts.map((d) => [d.seller_sku, d]));
  const results = [];

  for (const sku of ORDER) {
    const row = draftBySku.get(sku);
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
    if (!previewOk) {
      results.push({
        sku,
        draftId: row.id,
        previewStatus: status || preview.data?.error,
        liveOk: false,
        stopped: true,
        issues,
      });
      writeFileSync(
        join(OUT, "amazon-results.json"),
        JSON.stringify({ results, preview: preview.data }, null, 2),
      );
      console.error(`Preview not VALID for ${sku} — stopping`);
      process.exitCode = 2;
      return;
    }

    if (previewOnly) {
      results.push({
        sku,
        draftId: row.id,
        previewStatus: status,
        liveOk: null,
        previewOnly: true,
      });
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
    });
    results.push({
      sku,
      draftId: row.id,
      previewStatus: status,
      liveOk: live.data?.ok !== false && live.status < 400,
      submissionStatus: live.data?.submissionStatus || live.data?.status,
      asin: live.data?.asin,
      live,
    });
    if (live.data?.ok === false || live.status >= 400) {
      writeFileSync(join(OUT, "amazon-results.json"), JSON.stringify({ results }, null, 2));
      console.error(`Live submit failed for ${sku} — stopping`);
      process.exitCode = 2;
      return;
    }
  }

  // Sync + map + qty
  const c3 = await connectPgClient();
  for (const sku of ORDER) {
    console.log(`\n=== sync listing ${sku} ===`);
    const sync = await callFn(env, token, "amazon-sync-listings", {
      sellerAccountId: SELLER_ACCOUNT_ID,
      syncType: "single_sku",
      sellerSku: sku,
      marketplaceIds: [MARKETPLACE_ID],
    });
    console.log(sync.status, {
      ok: sync.data?.ok,
      recordsSeen: sync.data?.recordsSeen,
      warnings: sync.data?.warnings,
    });
  }

  const qtyTargets = [
    { sellerSku: "KK-0059B-PNKYEL", variantId: pnkyel.variant_id, qty: pnkyelQty },
    { sellerSku: "KK-0059B-LTBWHI", variantId: ltbwhi.variant_id, qty: ltbwhiQty },
  ];

  for (const row of qtyTargets) {
    const { rows: listings } = await c3.query(
      `SELECT id, seller_sku, asin, fbm_quantity FROM amazon_listings
       WHERE seller_account_id = $1 AND seller_sku = $2 LIMIT 1`,
      [SELLER_ACCOUNT_ID, row.sellerSku],
    );
    const listing = listings[0];
    if (!listing) {
      console.warn("No listing yet for", row.sellerSku);
      continue;
    }

    const existingMap = await c3.query(
      `SELECT id FROM amazon_listing_mappings WHERE amazon_listing_id = $1 LIMIT 1`,
      [listing.id],
    );
    if (existingMap.rows[0]) {
      await c3.query(
        `UPDATE amazon_listing_mappings SET
           kk_product_id = $2, kk_variant_id = $3, kk_sku = $4,
           mapping_status = 'mapped', mapping_confidence = 'manual',
           mapped_at = NOW(), notes = 'KK-0059B yogurt 2-pack virtual bundle',
           updated_at = NOW()
         WHERE id = $1`,
        [existingMap.rows[0].id, productId, row.variantId, "KK-0059B"],
      );
    } else {
      await c3.query(
        `INSERT INTO amazon_listing_mappings (
           amazon_listing_id, kk_product_id, kk_variant_id, kk_sku,
           mapping_status, mapping_confidence, mapped_at, notes
         ) VALUES ($1,$2,$3,$4,'mapped','manual',NOW(),'KK-0059B yogurt 2-pack virtual bundle')`,
        [listing.id, productId, row.variantId, "KK-0059B"],
      );
    }
    console.log("Mapped", row.sellerSku, "→", row.variantId);

    // Also map parent listing to product (no variant)
    if (row.sellerSku === qtyTargets[0].sellerSku) {
      const { rows: parents } = await c3.query(
        `SELECT id FROM amazon_listings
         WHERE seller_account_id = $1 AND seller_sku = $2 LIMIT 1`,
        [SELLER_ACCOUNT_ID, PARENT_SKU],
      );
      if (parents[0]) {
        const pm = await c3.query(
          `SELECT id FROM amazon_listing_mappings WHERE amazon_listing_id = $1 LIMIT 1`,
          [parents[0].id],
        );
        if (pm.rows[0]) {
          await c3.query(
            `UPDATE amazon_listing_mappings SET
               kk_product_id = $2, kk_variant_id = NULL, kk_sku = 'KK-0059B',
               mapping_status = 'mapped', mapping_confidence = 'manual',
               mapped_at = NOW(), notes = 'KK-0059B parent shell', updated_at = NOW()
             WHERE id = $1`,
            [pm.rows[0].id, productId],
          );
        } else {
          await c3.query(
            `INSERT INTO amazon_listing_mappings (
               amazon_listing_id, kk_product_id, kk_variant_id, kk_sku,
               mapping_status, mapping_confidence, mapped_at, notes
             ) VALUES ($1,$2,NULL,'KK-0059B','mapped','manual',NOW(),'KK-0059B parent shell')`,
            [parents[0].id, productId],
          );
        }
      }
    }

    console.log(`=== set_quantity ${row.sellerSku} → ${row.qty} ===`);
    const patch = await callFn(env, token, "amazon-bulk-patch-listings", {
      amazonListingIds: [listing.id],
      operation: "set_quantity",
      value: row.qty,
      preview: false,
    });
    console.log(JSON.stringify(patch.data).slice(0, 800));
    if (patch.status < 400 && patch.data?.ok !== false) {
      await c3.query(
        `UPDATE amazon_listings
         SET fbm_quantity = $2, quantity_last_source = 'manual',
             quantity_synced_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        [listing.id, row.qty],
      );
    }
  }

  // Prefer channel sync from inventory for virtual qty
  console.log("\n=== sync-amazon-inventory-quantity (bundle variants) ===");
  const invSync = await callFn(env, token, "sync-amazon-inventory-quantity", {
    preview: false,
    mode: "update_qty",
    variantIds: [pnkyel.variant_id, ltbwhi.variant_id],
  });
  console.log(invSync.status, JSON.stringify(invSync.data).slice(0, 1200));

  const { rows: finalListings } = await c3.query(
    `SELECT l.seller_sku, l.asin, l.listing_status, l.listing_status_buyable, l.fbm_quantity,
            m.kk_sku, m.kk_variant_id, m.mapping_status
     FROM amazon_listings l
     LEFT JOIN amazon_listing_mappings m ON m.amazon_listing_id = l.id
     WHERE l.seller_sku = ANY($1::text[])
     ORDER BY l.seller_sku`,
    [ORDER],
  );
  console.log("\n=== FINAL LISTINGS ===");
  console.log(JSON.stringify(finalListings, null, 2));
  writeFileSync(
    join(OUT, "amazon-results.json"),
    JSON.stringify({ results, finalListings, pnkyelQty, ltbwhiQty }, null, 2),
  );
  await c3.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
