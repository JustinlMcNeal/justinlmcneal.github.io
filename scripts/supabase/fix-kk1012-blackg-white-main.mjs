#!/usr/bin/env node
/**
 * Fix KK-1012-BLACKG search suppress (18644/100588):
 * compose pure-white main (no shadows), upload, patch images,
 * set hat_form_type=beanie via draft submit.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "tmp", "kk1012-white");
mkdirSync(OUT, { recursive: true });

const SELLER_ACCOUNT_ID = "eb9b296d-0a7b-4f7a-ab71-1de48a1afbac";
const MARKETPLACE_ID = "ATVPDKIKX0DER";
const SELLER_SKU = "KK-1012-BLACKG";
const SIZE = 2000;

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

/** Force near-white / light-grey pixels to pure RGB 255 (Amazon HAT requirement). */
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
  // Soft contact shadows + studio greys (not dark hat fibers)
  return (
    avg >= 248 ||
    (avg >= 150 && chroma <= 30) ||
    (avg >= 180 && chroma <= 40) ||
    (min >= 200 && chroma <= 30)
  );
}

/** Dark fiber seeds only — light grey cuff is recovered via dilation. */
function isDarkFiber(r, g, b) {
  const avg = (r + g + b) / 3;
  return avg < 105;
}

/** Dilate a boolean mask by radius (square). */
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

/**
 * Edge flood-fill: wipe shadow/bg pixels connected to canvas border,
 * but never touch dilated product-core pixels (protects light grey cuff).
 */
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
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    if (!isShadowOrBg(r, g, b)) continue;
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
    // Knock out only clear studio white / very light grey (keep cuff)
    if (
      (avg >= 235 && chroma <= 22) ||
      min >= 248 ||
      (avg >= 220 && chroma <= 12)
    ) {
      out[o + 3] = 0;
    }
  }
  // Hard alpha so soft fringes don't reintroduce grey bg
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
  // Lift slightly so contact shadow lands on white canvas, then edge-wipe it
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
  // Grow keep-zone around dark fibers (holds light cuff) but strip
  // protection below the product so contact shadows become wipeable.
  const protectedMask = dilateMask(core, w, h, 22);
  const cutY = Math.min(h - 1, maxDarkY + 2);
  for (let y = cutY; y < h; y++) {
    for (let x = 0; x < w; x++) protectedMask[y * w + x] = 0;
  }
  // Force pure white under the product bottom (kills contact shadow)
  for (let y = cutY; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * ch;
      d[o] = 255;
      d[o + 1] = 255;
      d[o + 2] = 255;
    }
  }
  wipeEdgeConnectedShadows(d, w, h, ch, protectedMask);
  // Any remaining unprotected soft-grey → white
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

async function main() {
  const env = loadEnv();
  const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const c = await connectPgClient();

  const { rows: listings } = await c.query(
    `SELECT id, seller_sku, asin, raw_listing
     FROM amazon_listings
     WHERE seller_account_id = $1 AND seller_sku = $2 LIMIT 1`,
    [SELLER_ACCOUNT_ID, SELLER_SKU],
  );
  const listing = listings[0];
  if (!listing) throw new Error("Listing missing");

  const { rows: mapped } = await c.query(
    `SELECT m.kk_product_id, m.kk_variant_id,
            v.preview_image_url, p.primary_image_url, p.catalog_image_url
     FROM amazon_listing_mappings m
     JOIN amazon_listings l ON l.id = m.amazon_listing_id
     LEFT JOIN product_variants v ON v.id = m.kk_variant_id
     LEFT JOIN products p ON p.id = m.kk_product_id
     WHERE l.seller_sku = $1 AND m.mapping_status = 'mapped'
     LIMIT 1`,
    [SELLER_SKU],
  );
  let productId = mapped[0]?.kk_product_id;
  let srcUrl =
    mapped[0]?.preview_image_url ||
    mapped[0]?.primary_image_url ||
    mapped[0]?.catalog_image_url;

  if (!productId) {
    const { rows: p } = await c.query(
      `SELECT id, primary_image_url, catalog_image_url FROM products WHERE code = 'KK-1012'`,
    );
    productId = p[0]?.id;
    srcUrl = srcUrl || p[0]?.primary_image_url || p[0]?.catalog_image_url;
  }
  if (!srcUrl) throw new Error("No source image");
  console.log("Source", srcUrl, "product", productId);

  const outPath = join(OUT, "kk1012-blackg-main-white-v6.jpg");
  await composeWhiteMain(await fetchBuffer(srcUrl), outPath);

  const buf = readFileSync(outPath);
  const storagePath = `gallery/${Date.now()}-kk1012-blackg-main-white-v6.jpg`;
  const { error: upErr } = await sb.storage.from("products").upload(storagePath, buf, {
    contentType: "image/jpeg",
    upsert: true,
  });
  if (upErr) throw new Error(`upload: ${upErr.message}`);
  const { data: pub } = sb.storage.from("products").getPublicUrl(storagePath);
  const mainUrl = pub.publicUrl;
  console.log("Uploaded", mainUrl);

  const { rows: gal } = productId
    ? await c.query(
        `SELECT url FROM product_gallery_images
         WHERE product_id = $1 AND is_active ORDER BY position LIMIT 8`,
        [productId],
      )
    : { rows: [] };
  const imageUrls = [mainUrl, ...gal.map((g) => g.url)].filter(Boolean);
  const unique = [...new Set(imageUrls)].slice(0, 9);

  const token = await adminToken(env);
  console.log("\n=== amazon-patch-listing images ===");
  const imgPatch = await callFn(env, token, "amazon-patch-listing", {
    amazonListingId: listing.id,
    imageUrls: unique,
    preview: false,
  });
  console.log(imgPatch.status, JSON.stringify(imgPatch.data).slice(0, 1000));

  const { rows: drafts } = await c.query(
    `SELECT id, draft_payload FROM amazon_listing_drafts
     WHERE seller_sku = $1 AND draft_status <> 'archived'
     ORDER BY updated_at DESC LIMIT 1`,
    [SELLER_SKU],
  );
  if (drafts[0] && productId) {
    const payload = {
      ...(drafts[0].draft_payload || {}),
      hat_form_type: "beanie",
      imageUrls: unique,
    };
    console.log("\n=== save draft hat_form_type=beanie ===");
    const saved = await callFn(env, token, "amazon-save-draft", {
      action: "save",
      draftId: drafts[0].id,
      kkProductId: productId,
      kkVariantId: mapped[0]?.kk_variant_id || undefined,
      kkSku: "KK-1012",
      sellerSku: SELLER_SKU,
      marketplaceId: MARKETPLACE_ID,
      sellerAccountId: SELLER_ACCOUNT_ID,
      productType: "HAT",
      variationRole: "child",
      parentSellerSku: "KK-1012-PARENT",
      variationTheme: "COLOR_NAME",
      draftPayload: payload,
    });
    console.log(saved.status, JSON.stringify(saved.data).slice(0, 500));
    const draftId = saved.data?.draft?.id || drafts[0].id;

    const preview = await callFn(env, token, "amazon-submit-draft-preview", {
      draftId,
      forceLocalPreview: false,
    });
    const status = String(
      preview.data?.submissionStatus || preview.data?.status || "",
    ).toUpperCase();
    console.log("preview", { http: preview.status, status });
    if (status === "VALID" || status === "ACCEPTED") {
      const live = await callFn(env, token, "amazon-submit-draft", {
        draftId,
        confirmation: "PUBLISH_TO_AMAZON",
      });
      console.log("live", live.status, {
        ok: live.data?.ok,
        submissionStatus: live.data?.submissionStatus || live.data?.status,
      });
    }
  } else {
    console.warn("Skip hat_form_type — missing draft or productId");
  }

  await callFn(env, token, "amazon-sync-listings", {
    sellerAccountId: SELLER_ACCOUNT_ID,
    syncType: "single_sku",
    sellerSku: SELLER_SKU,
    marketplaceIds: [MARKETPLACE_ID],
  });

  const { rows: after } = await c.query(
    `SELECT seller_sku, listing_status, listing_status_discoverable, listing_status_buyable,
            price, fbm_quantity,
            raw_listing->'summaries'->0->>'status' AS summary_status,
            raw_listing->'attributes'->'main_product_image_locator'->0->>'media_location' AS main_image,
            raw_listing->'attributes'->'hat_form_type' AS hat_form_type,
            raw_listing->'issues' AS issues
     FROM amazon_listings WHERE seller_sku = $1`,
    [SELLER_SKU],
  );
  console.log("\n=== AFTER ===");
  console.log(JSON.stringify(after[0], null, 2));
  writeFileSync(
    join(OUT, "result-v6.json"),
    JSON.stringify({ mainUrl, imgPatch: imgPatch.data, after: after[0] }, null, 2),
  );
  await c.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
