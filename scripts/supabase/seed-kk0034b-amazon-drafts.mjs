#!/usr/bin/env node
/**
 * Seed Amazon listing drafts for Funny Heads coins:
 * - KK-0034-PARENT (parent)
 * - KK-0034-BRONZE (child)
 * - KK-0025-SILVER (child)
 * - KK-0034B (standalone bundle)
 *
 * Soft-launch FBM qty = 2 for sellable offers.
 * Does not live-submit (operator previews/submits in Amazon admin).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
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

const MARKETPLACE_ID = "ATVPDKIKX0DER";
const SOFT_QTY = 2;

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
  const tokenHash = data?.properties?.hashed_token;
  const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: session, error: verifyErr } = await anon.auth.verifyOtp({
    token_hash: tokenHash,
    type: "magiclink",
  });
  if (verifyErr) throw new Error(verifyErr.message);
  return session.session.access_token;
}

async function saveDraft(env, token, body) {
  const resp = await fetch(`${env.SUPABASE_URL}/functions/v1/amazon-save-draft`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: env.SUPABASE_ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || data.ok === false) {
    throw new Error(`save-draft failed: ${JSON.stringify(data)} status=${resp.status}`);
  }
  return data;
}

async function main() {
  const env = loadEnv();
  const c = await connectPgClient();
  let rows;
  try {
    const r = await c.query(`
      SELECT p.id AS product_id, p.code, p.name, p.price, p.primary_image_url, p.catalog_image_url,
             v.id AS variant_id, v.option_value,
             (SELECT jsonb_agg(url ORDER BY position)
                FROM product_gallery_images g
               WHERE g.product_id = p.id AND g.is_active) AS gallery
      FROM products p
      JOIN product_variants v ON v.product_id = p.id AND v.is_active = true
      WHERE p.code IN ('KK-0034','KK-0025','KK-0034B')
      ORDER BY p.code`);
    rows = r.rows;
  } finally {
    await c.end();
  }

  const byCode = Object.fromEntries(rows.map((r) => [r.code, r]));
  const bronze = byCode["KK-0034"];
  const silver = byCode["KK-0025"];
  const bundle = byCode["KK-0034B"];
  if (!bronze || !silver || !bundle) throw new Error("Missing coin products");

  const token = await adminAccessToken(env);
  const sellerAccountId = "eb9b296d-0a7b-4f7a-ab71-1de48a1afbac";

  const bronzeImages = [
    bronze.primary_image_url,
    ...(Array.isArray(bronze.gallery) ? bronze.gallery : []),
  ].filter(Boolean);
  const silverImages = [
    silver.primary_image_url,
    ...(Array.isArray(silver.gallery) ? silver.gallery : []),
  ].filter(Boolean);
  const bundleImages = [
    bundle.primary_image_url,
    ...(Array.isArray(bundle.gallery) ? bundle.gallery : []),
  ].filter(Boolean);

  // PRODUCT_TYPE: novelty/collectible — operator can refine via Recommend in admin.
  const productType = "NOVELTY_MAGNET"; // placeholder; admin should set correct coin type before submit
  // Use a safer generic type often used for novelty metal items if available — leave as COLLECTIBLE_COIN attempt
  const coinType = "COLLECTIBLE_COIN";

  console.log("Creating parent draft KK-0034-PARENT...");
  const parent = await saveDraft(env, token, {
    action: "save",
    kkProductId: bronze.product_id,
    kkSku: "KK-0034",
    sellerSku: "KK-0034-PARENT",
    marketplaceId: MARKETPLACE_ID,
    sellerAccountId,
    productType: coinType,
    variationRole: "parent",
    variationTheme: "COLOR_NAME",
    draftPayload: {
      title: "Funny Heads or Tails Challenge Coin Bronze or Silver Collectible",
      brand: "Generic",
      description:
        "Funny Heads or Tails challenge coin — choose bronze or silver finish. Playful novelty collectible for gifts, desks, and decisions.",
      bullet_point: [
        "Funny Heads or Tails novelty challenge coin",
        "Available in bronze or silver finish",
        "Compact collectible for gifts and desk display",
        "Karry Kraze shoppable novelty style",
      ],
      imageUrls: bronzeImages.slice(0, 1),
      variation_theme: "COLOR_NAME",
      parentage_level: "parent",
      productType: coinType,
    },
  });
  const parentDraftId = parent.draft?.id || parent.draftId || parent.id;
  console.log("Parent draft", parentDraftId, parent);

  console.log("Creating Bronze child...");
  const bronzeDraft = await saveDraft(env, token, {
    action: "save",
    kkProductId: bronze.product_id,
    kkVariantId: bronze.variant_id,
    kkSku: "KK-0034",
    sellerSku: "KK-0034-BRONZE",
    marketplaceId: MARKETPLACE_ID,
    sellerAccountId,
    productType: coinType,
    variationRole: "child",
    parentDraftId,
    parentSellerSku: "KK-0034-PARENT",
    variationTheme: "COLOR_NAME",
    draftPayload: {
      title: "Funny Heads or Tails Challenge Coin Bronze Collectible Novelty Coin",
      brand: "Generic",
      color: "Bronze",
      price: Number(bronze.price),
      quantity: SOFT_QTY,
      description:
        "Bronze Funny Heads or Tails challenge coin — a playful novelty collectible for flipping decisions, gifting, or desk display.",
      bullet_point: [
        "Bronze finish Funny Heads or Tails challenge coin",
        "Novelty collectible for gifts and everyday fun",
        "Compact pocket-friendly size",
        "Also available in silver and as a bronze+silver set",
      ],
      imageUrls: bronzeImages.slice(0, 6),
      variation_theme: "COLOR_NAME",
      parentage_level: "child",
      child_parent_sku_relationship: "KK-0034-PARENT",
      productType: coinType,
    },
  });
  console.log("Bronze draft", bronzeDraft.draft?.id || bronzeDraft.draftId || bronzeDraft);

  console.log("Creating Silver child...");
  const silverDraft = await saveDraft(env, token, {
    action: "save",
    kkProductId: silver.product_id,
    kkVariantId: silver.variant_id,
    kkSku: "KK-0025",
    sellerSku: "KK-0025-SILVER",
    marketplaceId: MARKETPLACE_ID,
    sellerAccountId,
    productType: coinType,
    variationRole: "child",
    parentDraftId,
    parentSellerSku: "KK-0034-PARENT",
    variationTheme: "COLOR_NAME",
    draftPayload: {
      title: "Funny Heads or Tails Challenge Coin Silver Collectible Novelty Coin",
      brand: "Generic",
      color: "Silver",
      price: Number(silver.price),
      quantity: SOFT_QTY,
      description:
        "Silver Funny Heads or Tails challenge coin — a playful novelty collectible for flipping decisions, gifting, or desk display.",
      bullet_point: [
        "Silver finish Funny Heads or Tails challenge coin",
        "Novelty collectible for gifts and everyday fun",
        "Compact pocket-friendly size",
        "Also available in bronze and as a bronze+silver set",
      ],
      imageUrls: silverImages.slice(0, 6),
      variation_theme: "COLOR_NAME",
      parentage_level: "child",
      child_parent_sku_relationship: "KK-0034-PARENT",
      productType: coinType,
    },
  });
  console.log("Silver draft", silverDraft.draft?.id || silverDraft.draftId || silverDraft);

  console.log("Creating Bundle standalone...");
  const bundleDraft = await saveDraft(env, token, {
    action: "save",
    kkProductId: bundle.product_id,
    kkVariantId: bundle.variant_id,
    kkSku: "KK-0034B",
    sellerSku: "KK-0034B",
    marketplaceId: MARKETPLACE_ID,
    sellerAccountId,
    productType: coinType,
    variationRole: "standalone",
    draftPayload: {
      title:
        "Funny Heads or Tails Challenge Coin Set Bronze & Silver 2 Pack Collectible Coin Gift",
      brand: "Generic",
      color: "Bronze & Silver",
      price: Number(bundle.price),
      quantity: SOFT_QTY,
      description:
        "Get both finishes in one set. This Funny Heads or Tails challenge coin bundle includes one bronze coin and one silver coin so you can flip in style, gift a pair, or keep a matching duo on your desk.",
      bullet_point: [
        "Includes one bronze and one silver Funny Heads or Tails challenge coin",
        "Classic heads-or-tails decision coin design",
        "Two complementary metal finishes in one set",
        "Compact collectible gift pair",
        "Sold as a complete 2-coin set",
      ],
      imageUrls: bundleImages.slice(0, 6),
      parentage_level: "standalone",
      productType: coinType,
      item_package_quantity: 2,
    },
  });
  console.log("Bundle draft", bundleDraft.draft?.id || bundleDraft.draftId || bundleDraft);

  console.log(JSON.stringify({
    ok: true,
    note: "Drafts saved locally. Open Amazon admin → Drafts to set correct product type attributes, preview, then submit. Soft qty=2.",
    parentDraftId,
    unusedPlaceholder: productType,
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
