#!/usr/bin/env node
/**
 * Fix KK-0016-PARENT search suppress + push 5 color children:
 * 1) Assign variant SKUs
 * 2) Compose/upload pure-white mains; patch parent main
 * 3) Seed+submit HAT children under KK-0016-PARENT @ 9.97
 *
 * Usage: node scripts/supabase/fix-kk0016-white-main-and-children.mjs
 * Env: PREVIEW_ONLY=1 skip live publish; SKIP_CHILDREN=1 image-only
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "tmp", "kk0016-white");
mkdirSync(OUT, { recursive: true });

const SELLER_ACCOUNT_ID = "eb9b296d-0a7b-4f7a-ab71-1de48a1afbac";
const MARKETPLACE_ID = "ATVPDKIKX0DER";
const PRODUCT_CODE = "KK-0016";
const PARENT_SKU = "KK-0016-PARENT";
const PARENT_LISTING_ID = "fb785499-90ed-46c9-9253-abca827a40b3";
const PRODUCT_TYPE = "HAT";
const PRICE = 9.97;
const SIZE = 2000;

const CHILDREN = [
  { optionValue: "Black", sellerSku: "KK-0016-BLACK", color: "Black" },
  { optionValue: "Black/White", sellerSku: "KK-0016-BLAWHI", color: "Black/White" },
  { optionValue: "White/Pink", sellerSku: "KK-0016-WHIPIN", color: "White/Pink" },
  { optionValue: "Black/Red", sellerSku: "KK-0016-BLARED", color: "Black/Red" },
  { optionValue: "Black/Green", sellerSku: "KK-0016-BLAGRN", color: "Black/Green" },
];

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
  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: rows[0].email,
  });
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
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}

async function fetchBuffer(url) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`fetch ${url}: ${resp.status}`);
  return Buffer.from(await resp.arrayBuffer());
}

function forcePureWhiteRgb(data, width, height, channels) {
  for (let i = 0; i < width * height; i++) {
    const o = i * channels;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const avg = (r + g + b) / 3;
    const chroma = max - min;
    if (avg >= 245 || (avg >= 230 && chroma <= 18) || min >= 240) {
      data[o] = 255;
      data[o + 1] = 255;
      data[o + 2] = 255;
      if (channels === 4) data[o + 3] = 255;
    }
  }
}

function isShadowOrBg(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const avg = (r + g + b) / 3;
  const chroma = max - min;
  return (
    avg >= 248 ||
    (avg >= 150 && chroma <= 30) ||
    (avg >= 180 && chroma <= 40) ||
    (min >= 200 && chroma <= 30)
  );
}

function isDarkFiber(r, g, b) {
  return (r + g + b) / 3 < 105;
}

function dilateMask(mask, width, height, radius) {
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let hit = 0;
      for (let dy = -radius; dy <= radius && !hit; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -radius; dx <= radius; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= width) continue;
          if (mask[yy * width + xx]) {
            hit = 1;
            break;
          }
        }
      }
      out[y * width + x] = hit;
    }
  }
  return out;
}

function wipeEdgeConnectedShadows(data, width, height, channels, protectedMask) {
  const n = width * height;
  const seen = new Uint8Array(n);
  const q = new Int32Array(n);
  let head = 0;
  let tail = 0;
  const push = (i) => {
    if (seen[i]) return;
    seen[i] = 1;
    q[tail++] = i;
  };
  for (let x = 0; x < width; x++) {
    push(x);
    push((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    push(y * width);
    push(y * width + (width - 1));
  }
  while (head < tail) {
    const i = q[head++];
    if (protectedMask[i]) continue;
    const o = i * channels;
    if (!isShadowOrBg(data[o], data[o + 1], data[o + 2])) continue;
    data[o] = 255;
    data[o + 1] = 255;
    data[o + 2] = 255;
    const x = i % width;
    const y = (i / width) | 0;
    if (x > 0) push(i - 1);
    if (x + 1 < width) push(i + 1);
    if (y > 0) push(i - width);
    if (y + 1 < height) push(i + width);
  }
}

async function composeWhiteMain(srcBuf, outPath) {
  const { data, info } = await sharp(srcBuf)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const out = Buffer.from(data);
  for (let i = 0; i < width * height; i++) {
    const o = i * channels;
    const r = out[o];
    const g = out[o + 1];
    const b = out[o + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const avg = (r + g + b) / 3;
    const chroma = max - min;
    if (
      (avg >= 235 && chroma <= 22) ||
      min >= 248 ||
      (avg >= 220 && chroma <= 12) ||
      // grey studio backdrops like KK-0016 amazon main
      (avg >= 190 && chroma <= 18)
    ) {
      out[o + 3] = 0;
    }
  }
  for (let i = 0; i < width * height; i++) {
    out[i * channels + 3] = out[i * channels + 3] < 200 ? 0 : 255;
  }

  const cut = await sharp(out, { raw: { width, height, channels: 4 } })
    .trim({ threshold: 6 })
    .png()
    .toBuffer();
  const fitted = await sharp(cut)
    .resize(Math.round(SIZE * 0.82), Math.round(SIZE * 0.82), {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();
  const meta = await sharp(fitted).metadata();
  const left = Math.max(0, Math.round((SIZE - (meta.width || 0)) / 2));
  const top = Math.max(0, Math.round((SIZE - (meta.height || 0)) / 2) - 50);

  const composed = await sharp({
    create: {
      width: SIZE,
      height: SIZE,
      channels: 3,
      background: { r: 255, g: 255, b: 255 },
    },
  })
    .composite([{ input: fitted, left, top }])
    .raw()
    .toBuffer({ resolveWithObject: true });

  const d = composed.data;
  const w = composed.info.width;
  const h = composed.info.height;
  const ch = composed.info.channels;

  const core = new Uint8Array(w * h);
  let maxDarkY = 0;
  for (let i = 0; i < w * h; i++) {
    const o = i * ch;
    if (isDarkFiber(d[o], d[o + 1], d[o + 2])) {
      core[i] = 1;
      const y = (i / w) | 0;
      if (y > maxDarkY) maxDarkY = y;
    }
  }
  const protectedMask = dilateMask(core, w, h, 22);
  const cutY = Math.min(h - 1, maxDarkY + 2);
  for (let y = cutY; y < h; y++) {
    for (let x = 0; x < w; x++) protectedMask[y * w + x] = 0;
  }
  for (let y = cutY; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * ch;
      d[o] = 255;
      d[o + 1] = 255;
      d[o + 2] = 255;
    }
  }
  wipeEdgeConnectedShadows(d, w, h, ch, protectedMask);
  for (let i = 0; i < w * h; i++) {
    if (protectedMask[i]) continue;
    const o = i * ch;
    if (isShadowOrBg(d[o], d[o + 1], d[o + 2])) {
      d[o] = 255;
      d[o + 1] = 255;
      d[o + 2] = 255;
    }
  }
  forcePureWhiteRgb(d, w, h, ch);

  await sharp(d, { raw: { width: w, height: h, channels: ch } })
    .jpeg({ quality: 95, mozjpeg: true })
    .toFile(outPath);
  console.log("Wrote", outPath);
}

function childTitle(color) {
  return `Cat Ear Fuzzy Beanie - ${color} Knit Winter Hat for Women & Teens`;
}

async function main() {
  const env = loadEnv();
  const previewOnly = process.env.PREVIEW_ONLY === "1";
  const skipChildren = process.env.SKIP_CHILDREN === "1";
  const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const c = await connectPgClient();
  const token = await adminToken(env);
  const results = { children: [], parentPatch: null, whiteUrls: {} };

  const { rows: products } = await c.query(
    `SELECT id, code, name, price, primary_image_url, catalog_image_url
     FROM products WHERE code = $1`,
    [PRODUCT_CODE],
  );
  const product = products[0];
  if (!product) throw new Error("KK-0016 product missing");

  // --- 1) Assign SKUs ---
  console.log("\n=== assign variant SKUs ===");
  for (const child of CHILDREN) {
    const { rows } = await c.query(
      `SELECT id, sku, option_value, preview_image_url, stock,
              public.get_channel_sync_available_qty(id) AS avail
       FROM product_variants
       WHERE product_id = $1 AND option_value = $2
       LIMIT 1`,
      [product.id, child.optionValue],
    );
    const v = rows[0];
    if (!v) throw new Error(`Missing variant ${child.optionValue}`);
    if (v.sku && v.sku !== child.sellerSku) {
      console.warn(`SKU already set to ${v.sku}; leaving as-is for ${child.optionValue}`);
      child.variantId = v.id;
      child.existingSku = v.sku;
    } else {
      await c.query(
        `UPDATE product_variants
         SET sku = $2, title = COALESCE(NULLIF(title,''), $3), updated_at = NOW()
         WHERE id = $1`,
        [v.id, child.sellerSku, child.optionValue],
      );
      console.log(`Assigned ${child.sellerSku} ← ${child.optionValue}`);
      child.variantId = v.id;
    }
    child.previewUrl = v.preview_image_url;
    child.qty = Math.max(1, Math.trunc(Number(v.avail) || Number(v.stock) || 1));
  }

  // --- 2) Compose + upload white mains ---
  console.log("\n=== compose/upload white mains ===");
  for (const child of CHILDREN) {
    const srcUrl = child.previewUrl || product.catalog_image_url || product.primary_image_url;
    if (!srcUrl) throw new Error(`No source image for ${child.sellerSku}`);
    const outPath = join(OUT, `${child.sellerSku}-main-white.jpg`);
    await composeWhiteMain(await fetchBuffer(srcUrl), outPath);
    const buf = readFileSync(outPath);
    const storagePath = `gallery/${Date.now()}-${child.sellerSku}-main-white.jpg`;
    const { error: upErr } = await sb.storage.from("products").upload(storagePath, buf, {
      contentType: "image/jpeg",
      upsert: true,
    });
    if (upErr) throw new Error(`upload ${child.sellerSku}: ${upErr.message}`);
    const { data: pub } = sb.storage.from("products").getPublicUrl(storagePath);
    child.whiteMainUrl = pub.publicUrl;
    results.whiteUrls[child.sellerSku] = child.whiteMainUrl;
    console.log("Uploaded", child.sellerSku, child.whiteMainUrl);
  }

  // Parent uses Black white main as hero
  const parentWhite = CHILDREN.find((c) => c.optionValue === "Black")?.whiteMainUrl;
  const { rows: parentDrafts } = await c.query(
    `SELECT id, draft_payload FROM amazon_listing_drafts
     WHERE seller_sku = $1 AND draft_status <> 'archived'
     ORDER BY updated_at DESC LIMIT 1`,
    [PARENT_SKU],
  );
  const parentDraft = parentDrafts[0];
  if (!parentDraft) throw new Error("Parent draft missing");
  const parentPayload = parentDraft.draft_payload || {};
  const parentSecondaries = [
    ...(Array.isArray(parentPayload.imageUrls) ? parentPayload.imageUrls : []),
    product.catalog_image_url,
    product.primary_image_url,
  ].filter((u) => u && !String(u).includes("m.media-amazon.com"));
  const parentImageUrls = [
    parentWhite,
    ...parentSecondaries.filter((u) => u !== parentWhite),
  ];
  const uniqueParentImages = [...new Set(parentImageUrls.filter(Boolean))].slice(0, 9);

  console.log("\n=== patch parent main image ===");
  const parentPatch = await callFn(env, token, "amazon-patch-listing", {
    amazonListingId: PARENT_LISTING_ID,
    imageUrls: uniqueParentImages,
    preview: false,
  });
  console.log(parentPatch.status, JSON.stringify(parentPatch.data).slice(0, 800));
  results.parentPatch = parentPatch.data;

  // Update parent draft with white main + hat_form_type
  const parentSaved = await callFn(env, token, "amazon-save-draft", {
    action: "save",
    draftId: parentDraft.id,
    kkProductId: product.id,
    kkSku: PRODUCT_CODE,
    sellerSku: PARENT_SKU,
    marketplaceId: MARKETPLACE_ID,
    sellerAccountId: SELLER_ACCOUNT_ID,
    productType: PRODUCT_TYPE,
    variationRole: "parent",
    parentSellerSku: PARENT_SKU,
    variationTheme: "COLOR_NAME",
    draftPayload: {
      ...parentPayload,
      imageUrls: uniqueParentImages,
      hat_form_type: "beanie",
      parentage_level: "parent",
      variation_role: "parent",
      variation_theme: "COLOR_NAME",
      productType: PRODUCT_TYPE,
    },
  });
  console.log("parent draft save", parentSaved.status, parentSaved.data?.ok);
  const parentDraftId = parentSaved.data?.draft?.id || parentDraft.id;

  if (!skipChildren) {
    // Parent re-submit optional — children are the buyable offers
    const parentPreview = await callFn(env, token, "amazon-submit-draft-preview", {
      draftId: parentDraftId,
      forceLocalPreview: false,
    });
    const parentStatus = String(
      parentPreview.data?.submissionStatus || parentPreview.data?.status || "",
    ).toUpperCase();
    console.log("parent preview", parentStatus);
    if (!previewOnly && (parentStatus === "VALID" || parentStatus === "ACCEPTED")) {
      const parentLive = await callFn(env, token, "amazon-submit-draft", {
        draftId: parentDraftId,
        confirmation: "PUBLISH_TO_AMAZON",
      });
      console.log("parent live", parentLive.status, {
        ok: parentLive.data?.ok,
        submissionStatus: parentLive.data?.submissionStatus || parentLive.data?.status,
      });
    }

    // --- 3) Seed + submit children ---
    console.log("\n=== seed+submit children ===");
    for (const child of CHILDREN) {
      await c.query(
        `UPDATE amazon_listing_drafts
         SET draft_status = 'archived', updated_at = NOW()
         WHERE seller_sku = $1 AND draft_status <> 'archived'`,
        [child.sellerSku],
      );

      const title = childTitle(child.color);
      const imageUrls = [
        child.whiteMainUrl,
        child.previewUrl,
        product.catalog_image_url,
        product.primary_image_url,
        ...uniqueParentImages.slice(1),
      ];
      const uniqueImages = [...new Set(imageUrls.filter(Boolean))].slice(0, 9);

      const draftPayload = {
        ...parentPayload,
        color: child.color,
        title,
        item_name: title,
        price: PRICE,
        quantity: child.qty,
        imageUrls: uniqueImages,
        hat_form_type: "beanie",
        model_name: child.sellerSku,
        model_number: child.sellerSku,
        part_number: child.sellerSku,
        parentage_level: "child",
        variation_role: "child",
        variation_theme: "COLOR_NAME",
        child_parent_sku_relationship: PARENT_SKU,
        parent_seller_sku: PARENT_SKU,
        productType: PRODUCT_TYPE,
        bulletPoints: parentPayload.bulletPoints || [
          "Ultra-soft fuzzy knit beanie with playful cat-ear silhouette for cozy winter style.",
          "Stretchy one-size design fits most teens and women comfortably.",
          "Fold-over cuff adds extra warmth around the ears for cold days.",
          `${child.color} colorway pairs easily with everyday streetwear and outfits.`,
          "Lightweight and packable — a cute gift for beanie lovers.",
        ],
      };

      console.log(`\n--- ${child.sellerSku} color=${child.color} qty=${child.qty} ---`);
      const saved = await callFn(env, token, "amazon-save-draft", {
        action: "save",
        kkProductId: product.id,
        kkVariantId: child.variantId,
        kkSku: PRODUCT_CODE,
        sellerSku: child.sellerSku,
        marketplaceId: MARKETPLACE_ID,
        sellerAccountId: SELLER_ACCOUNT_ID,
        productType: PRODUCT_TYPE,
        variationRole: "child",
        parentDraftId,
        parentSellerSku: PARENT_SKU,
        variationTheme: "COLOR_NAME",
        draftPayload,
      });
      if (saved.data?.ok === false || saved.status >= 400) {
        console.error("save failed", JSON.stringify(saved.data).slice(0, 800));
        results.children.push({ sku: child.sellerSku, error: "save_failed", saved });
        continue;
      }
      const draftId = saved.data?.draft?.id || saved.data?.draftId;
      await c.query(
        `UPDATE amazon_listing_drafts
         SET product_type = $1, requirements = 'LISTING', push_workflow = NULL, updated_at = NOW()
         WHERE id = $2`,
        [PRODUCT_TYPE, draftId],
      );

      const preview = await callFn(env, token, "amazon-submit-draft-preview", {
        draftId,
        forceLocalPreview: false,
      });
      const status = String(
        preview.data?.submissionStatus || preview.data?.status || "",
      ).toUpperCase();
      console.log("preview", status, JSON.stringify(preview.data?.amazonIssues || []).slice(0, 400));
      if (!(status === "VALID" || status === "ACCEPTED")) {
        results.children.push({ sku: child.sellerSku, draftId, preview: preview.data });
        continue;
      }
      if (previewOnly) {
        results.children.push({ sku: child.sellerSku, draftId, previewOnly: true });
        continue;
      }

      const live = await callFn(env, token, "amazon-submit-draft", {
        draftId,
        confirmation: "PUBLISH_TO_AMAZON",
      });
      console.log("live", live.status, {
        ok: live.data?.ok,
        submissionStatus: live.data?.submissionStatus || live.data?.status,
      });

      await callFn(env, token, "amazon-sync-listings", {
        sellerAccountId: SELLER_ACCOUNT_ID,
        syncType: "single_sku",
        sellerSku: child.sellerSku,
        marketplaceIds: [MARKETPLACE_ID],
      });

      const { rows: listings } = await c.query(
        `SELECT id, seller_sku, asin, listing_status, fbm_quantity
         FROM amazon_listings
         WHERE seller_account_id = $1 AND seller_sku = $2
           AND amazon_sku_absent_at IS NULL
         LIMIT 1`,
        [SELLER_ACCOUNT_ID, child.sellerSku],
      );
      const listing = listings[0];
      if (listing) {
        const existingMap = await c.query(
          `SELECT id FROM amazon_listing_mappings WHERE amazon_listing_id = $1 LIMIT 1`,
          [listing.id],
        );
        if (existingMap.rows[0]) {
          await c.query(
            `UPDATE amazon_listing_mappings SET
               kk_product_id = $2, kk_variant_id = $3, kk_sku = $4,
               mapping_status = 'mapped', mapping_confidence = 'manual',
               mapped_at = NOW(), notes = 'KK-0016 color child under PARENT',
               updated_at = NOW()
             WHERE id = $1`,
            [existingMap.rows[0].id, product.id, child.variantId, PRODUCT_CODE],
          );
        } else {
          await c.query(
            `INSERT INTO amazon_listing_mappings (
               amazon_listing_id, kk_product_id, kk_variant_id, kk_sku,
               mapping_status, mapping_confidence, mapped_at, notes
             ) VALUES ($1,$2,$3,$4,'mapped','manual',NOW(),'KK-0016 color child under PARENT')`,
            [listing.id, product.id, child.variantId, PRODUCT_CODE],
          );
        }
      }

      results.children.push({
        sku: child.sellerSku,
        draftId,
        live: live.data,
        listingId: listing?.id || null,
        asin: listing?.asin || null,
      });
    }
  }

  // Sync parent last for relationships
  await callFn(env, token, "amazon-sync-listings", {
    sellerAccountId: SELLER_ACCOUNT_ID,
    syncType: "single_sku",
    sellerSku: PARENT_SKU,
    marketplaceIds: [MARKETPLACE_ID],
  });

  const skus = [PARENT_SKU, ...CHILDREN.map((c) => c.sellerSku)];
  const { rows: after } = await c.query(
    `SELECT seller_sku, asin, listing_status, listing_status_buyable, listing_status_discoverable,
            price, fbm_quantity,
            raw_listing->'summaries'->0->>'status' AS summary_status,
            jsonb_array_length(COALESCE(raw_listing->'offers','[]'::jsonb)) AS offer_count,
            raw_listing->'relationships' AS relationships,
            raw_listing->'attributes'->'color'->0->>'value' AS color,
            raw_listing->'attributes'->'hat_form_type' AS hat_form_type,
            raw_listing->'attributes'->'main_product_image_locator'->0->>'media_location' AS main_image,
            (
              SELECT jsonb_agg(jsonb_build_object(
                'code', i->>'code', 'severity', i->>'severity',
                'message', left(i->>'message', 160)
              ))
              FROM jsonb_array_elements(COALESCE(raw_listing->'issues','[]'::jsonb)) i
            ) AS issues
     FROM amazon_listings
     WHERE seller_account_id = $1 AND seller_sku = ANY($2::text[])
       AND amazon_sku_absent_at IS NULL
     ORDER BY seller_sku`,
    [SELLER_ACCOUNT_ID, skus],
  );
  console.log("\n=== AFTER ===");
  console.log(JSON.stringify(after, null, 2));
  writeFileSync(join(OUT, "results.json"), JSON.stringify({ results, after }, null, 2));
  await c.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
