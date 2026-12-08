#!/usr/bin/env node
/**
 * Fix KK-0043-PARENT search suppress + push 3 color children (KEYCHAIN):
 * assign SKUs → pure-white mains → patch parent → seed/submit kids @ 7.99
 *
 * Usage: node scripts/supabase/fix-kk0043-white-main-and-children.mjs
 * Env: PREVIEW_ONLY=1
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "tmp", "kk0043-white");
mkdirSync(OUT, { recursive: true });

const SELLER_ACCOUNT_ID = "eb9b296d-0a7b-4f7a-ab71-1de48a1afbac";
const MARKETPLACE_ID = "ATVPDKIKX0DER";
const PRODUCT_CODE = "KK-0043";
const PARENT_SKU = "KK-0043-PARENT";
const PARENT_LISTING_ID = "e29e2cd6-7811-4577-91a0-7363b0397a0f";
const PRODUCT_TYPE = "KEYCHAIN";
const PRICE = 7.99;
const SIZE = 2000;

const CHILDREN = [
  { optionValue: "Black/White", sellerSku: "KK-0043-BLAWHI", color: "Black/White" },
  { optionValue: "Pink/White", sellerSku: "KK-0043-PINWHI", color: "Pink/White" },
  { optionValue: "Tan/White", sellerSku: "KK-0043-TANWHI", color: "Tan/White" },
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

/** Keychain-friendly white main: edge flood for studio greys; protect chroma/dark pixels. */
async function composeWhiteMain(srcBuf, outPath) {
  const fitted = await sharp(srcBuf)
    .resize(Math.round(SIZE * 0.88), Math.round(SIZE * 0.88), {
      fit: "contain",
      background: { r: 255, g: 255, b: 255, alpha: 0 },
    })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const fw = fitted.info.width;
  const fh = fitted.info.height;
  const fch = fitted.info.channels;
  const left = Math.max(0, Math.round((SIZE - fw) / 2));
  const top = Math.max(0, Math.round((SIZE - fh) / 2));

  // Soft knock-out of near-white canvas leftovers before composite
  const px = Buffer.from(fitted.data);
  for (let i = 0; i < fw * fh; i++) {
    const o = i * fch;
    const r = px[o];
    const g = px[o + 1];
    const b = px[o + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const avg = (r + g + b) / 3;
    const chroma = max - min;
    if ((avg >= 245 && chroma <= 12) || min >= 250) px[o + 3] = 0;
  }

  const cutPng = await sharp(px, { raw: { width: fw, height: fh, channels: fch } })
    .png()
    .toBuffer();

  const composed = await sharp({
    create: {
      width: SIZE,
      height: SIZE,
      channels: 3,
      background: { r: 255, g: 255, b: 255 },
    },
  })
    .composite([{ input: cutPng, left, top }])
    .raw()
    .toBuffer({ resolveWithObject: true });

  const d = composed.data;
  const w = composed.info.width;
  const h = composed.info.height;
  const ch = composed.info.channels;
  const n = w * h;
  const protectedMask = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * ch;
    const r = d[o];
    const g = d[o + 1];
    const b = d[o + 2];
    const avg = (r + g + b) / 3;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    // Protect fabric/metal: dark OR colored (floral)
    if (avg < 210 || chroma > 22) protectedMask[i] = 1;
  }

  // Dilate protect a bit
  const dil = new Uint8Array(n);
  const R = 6;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let hit = 0;
      for (let dy = -R; dy <= R && !hit; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -R; dx <= R; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          if (protectedMask[yy * w + xx]) {
            hit = 1;
            break;
          }
        }
      }
      dil[y * w + x] = hit;
    }
  }

  const seen = new Uint8Array(n);
  const q = new Int32Array(n);
  let head = 0;
  let tail = 0;
  const push = (i) => {
    if (seen[i]) return;
    seen[i] = 1;
    q[tail++] = i;
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + (w - 1));
  }

  while (head < tail) {
    const i = q[head++];
    if (dil[i]) continue;
    const o = i * ch;
    const r = d[o];
    const g = d[o + 1];
    const b = d[o + 2];
    const avg = (r + g + b) / 3;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (!(avg >= 165 && chroma <= 35) && avg < 248) continue;
    d[o] = 255;
    d[o + 1] = 255;
    d[o + 2] = 255;
    const x = i % w;
    const y = (i / w) | 0;
    if (x > 0) push(i - 1);
    if (x + 1 < w) push(i + 1);
    if (y > 0) push(i - w);
    if (y + 1 < h) push(i + w);
  }

  for (let i = 0; i < n; i++) {
    const o = i * ch;
    const avg = (d[o] + d[o + 1] + d[o + 2]) / 3;
    const chroma = Math.max(d[o], d[o + 1], d[o + 2]) - Math.min(d[o], d[o + 1], d[o + 2]);
    if (avg >= 245 || (avg >= 235 && chroma <= 12)) {
      d[o] = 255;
      d[o + 1] = 255;
      d[o + 2] = 255;
    }
  }

  await sharp(d, { raw: { width: w, height: h, channels: ch } })
    .jpeg({ quality: 95, mozjpeg: true })
    .toFile(outPath);
  console.log("Wrote", outPath);
}

function childTitle(color) {
  return `Daisy Floral Wristlet Keychain, ${color}`;
}

async function main() {
  const env = loadEnv();
  const previewOnly = process.env.PREVIEW_ONLY === "1";
  const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const c = await connectPgClient();
  const token = await adminToken(env);

  const { rows: products } = await c.query(
    `SELECT id, code, name, price, primary_image_url, catalog_image_url
     FROM products WHERE code = $1`,
    [PRODUCT_CODE],
  );
  const product = products[0];
  if (!product) throw new Error("KK-0043 missing");

  console.log("\n=== assign SKUs ===");
  for (const child of CHILDREN) {
    const { rows } = await c.query(
      `SELECT id, sku, option_value, preview_image_url, stock,
              public.get_channel_sync_available_qty(id) AS avail
       FROM product_variants
       WHERE product_id = $1 AND option_value = $2 LIMIT 1`,
      [product.id, child.optionValue],
    );
    const v = rows[0];
    if (!v) throw new Error(`Missing variant ${child.optionValue}`);
    if (!v.sku || v.sku === child.sellerSku) {
      await c.query(
        `UPDATE product_variants
         SET sku = $2, title = COALESCE(NULLIF(title,''), $3), updated_at = NOW()
         WHERE id = $1`,
        [v.id, child.sellerSku, child.optionValue],
      );
      console.log("Assigned", child.sellerSku);
    } else {
      console.warn("SKU exists", v.sku, "for", child.optionValue);
    }
    child.variantId = v.id;
    child.previewUrl = v.preview_image_url;
    child.qty = Math.max(1, Math.trunc(Number(v.avail) || Number(v.stock) || 1));
  }

  console.log("\n=== compose/upload white mains ===");
  for (const child of CHILDREN) {
    const src = child.previewUrl || product.catalog_image_url || product.primary_image_url;
    const outPath = join(OUT, `${child.sellerSku}-main-white.jpg`);
    await composeWhiteMain(await fetchBuffer(src), outPath);
    const buf = readFileSync(outPath);
    const storagePath = `gallery/${Date.now()}-${child.sellerSku}-main-white.jpg`;
    const { error: upErr } = await sb.storage.from("products").upload(storagePath, buf, {
      contentType: "image/jpeg",
      upsert: true,
    });
    if (upErr) throw new Error(upErr.message);
    child.whiteMainUrl = sb.storage.from("products").getPublicUrl(storagePath).data.publicUrl;
    console.log("Uploaded", child.sellerSku, child.whiteMainUrl);
  }

  const { rows: parentDrafts } = await c.query(
    `SELECT id, draft_payload FROM amazon_listing_drafts
     WHERE seller_sku = $1 AND draft_status <> 'archived'
     ORDER BY updated_at DESC LIMIT 1`,
    [PARENT_SKU],
  );
  const parentDraft = parentDrafts[0];
  if (!parentDraft) throw new Error("Parent draft missing");
  const parentPayload = parentDraft.draft_payload || {};
  const parentWhite = CHILDREN[0].whiteMainUrl;
  const parentImages = [
    parentWhite,
    ...(Array.isArray(parentPayload.imageUrls) ? parentPayload.imageUrls : []),
    product.catalog_image_url,
    product.primary_image_url,
  ];
  const uniqueParentImages = [
    ...new Set(
      parentImages.filter(
        (u) => u && String(u).startsWith("http") && !String(u).includes("m.media-amazon.com"),
      ),
    ),
  ].slice(0, 9);

  console.log("\n=== patch parent main ===");
  const parentPatch = await callFn(env, token, "amazon-patch-listing", {
    amazonListingId: PARENT_LISTING_ID,
    imageUrls: uniqueParentImages,
    preview: false,
  });
  console.log(parentPatch.status, parentPatch.data?.submissionStatus, parentPatch.data?.ok);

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
      parentage_level: "parent",
      variation_role: "parent",
      variation_theme: "COLOR_NAME",
      productType: PRODUCT_TYPE,
    },
  });
  const parentDraftId = parentSaved.data?.draft?.id || parentDraft.id;
  console.log("parent save", parentSaved.status, parentSaved.data?.ok);

  const parentPreview = await callFn(env, token, "amazon-submit-draft-preview", {
    draftId: parentDraftId,
    forceLocalPreview: false,
  });
  const parentStatus = String(
    parentPreview.data?.submissionStatus || parentPreview.data?.status || "",
  ).toUpperCase();
  console.log("parent preview", parentStatus);
  if (!previewOnly && (parentStatus === "VALID" || parentStatus === "ACCEPTED")) {
    const live = await callFn(env, token, "amazon-submit-draft", {
      draftId: parentDraftId,
      confirmation: "PUBLISH_TO_AMAZON",
    });
    console.log("parent live", live.status, live.data?.submissionStatus || live.data?.status);
  }

  console.log("\n=== seed+submit children ===");
  const results = [];
  for (const child of CHILDREN) {
    await c.query(
      `UPDATE amazon_listing_drafts
       SET draft_status = 'archived', updated_at = NOW()
       WHERE seller_sku = $1 AND draft_status <> 'archived'`,
      [child.sellerSku],
    );

    const title = childTitle(child.color);
    const imageUrls = [
      ...new Set(
        [
          child.whiteMainUrl,
          child.previewUrl,
          product.catalog_image_url,
          product.primary_image_url,
          ...uniqueParentImages.slice(1),
        ].filter(Boolean),
      ),
    ].slice(0, 9);

    const draftPayload = {
      ...parentPayload,
      theme: parentPayload.theme || "Floral",
      color: child.color,
      title,
      item_name: title,
      title_differentiation: child.color,
      price: PRICE,
      quantity: child.qty,
      imageUrls,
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
        "Soft floral daisy fabric wristlet keychain with secure lobster clasp.",
        "Keeps keys handy on your wrist — great for hands-free errands.",
        `${child.color} daisy print pairs with bags, totes, and everyday outfits.`,
        "Lightweight and compact — easy to toss in a purse or clip to a zipper.",
        "Cute gift idea for friends, teens, and floral accessory lovers.",
      ],
    };

    console.log(`\n--- ${child.sellerSku} qty=${child.qty} ---`);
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
      console.error("save failed", JSON.stringify(saved.data).slice(0, 600));
      results.push({ sku: child.sellerSku, error: "save_failed" });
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
    console.log("preview", status);
    if (!(status === "VALID" || status === "ACCEPTED")) {
      console.log(JSON.stringify(preview.data).slice(0, 800));
      results.push({ sku: child.sellerSku, draftId, preview: preview.data });
      continue;
    }
    if (previewOnly) {
      results.push({ sku: child.sellerSku, draftId, previewOnly: true });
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
      `SELECT id, asin FROM amazon_listings
       WHERE seller_account_id = $1 AND seller_sku = $2
         AND amazon_sku_absent_at IS NULL LIMIT 1`,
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
             mapped_at = NOW(), notes = 'KK-0043 color child under PARENT',
             updated_at = NOW()
           WHERE id = $1`,
          [existingMap.rows[0].id, product.id, child.variantId, PRODUCT_CODE],
        );
      } else {
        await c.query(
          `INSERT INTO amazon_listing_mappings (
             amazon_listing_id, kk_product_id, kk_variant_id, kk_sku,
             mapping_status, mapping_confidence, mapped_at, notes
           ) VALUES ($1,$2,$3,$4,'mapped','manual',NOW(),'KK-0043 color child under PARENT')`,
          [listing.id, product.id, child.variantId, PRODUCT_CODE],
        );
      }

      // Force price/qty via PATCH with KK images (avoid offer-restore PUT wipe)
      const patch = await callFn(env, token, "amazon-patch-listing", {
        amazonListingId: listing.id,
        price: PRICE,
        quantity: child.qty,
        imageUrls,
        preview: false,
      });
      console.log("offer patch", patch.status, {
        ok: patch.data?.ok,
        submissionStatus: patch.data?.submissionStatus,
        offerRestore: patch.data?.offerRestore,
      });
    }

    results.push({
      sku: child.sellerSku,
      draftId,
      listingId: listing?.id || null,
      asin: listing?.asin || null,
      live: live.data,
    });
  }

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
            raw_listing->'relationships'->0->'relationships'->0->'childSkus' AS child_skus,
            raw_listing->'attributes'->'color'->0->>'value' AS color,
            (
              SELECT jsonb_agg(jsonb_build_object('code', i->>'code', 'severity', i->>'severity',
                'message', left(i->>'message', 140)))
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
