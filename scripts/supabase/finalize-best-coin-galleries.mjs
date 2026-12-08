#!/usr/bin/env node
/**
 * Curate final best-of galleries from batch + originals, then upload/push.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = join(ROOT, "tmp/coin-bundle");
const BATCH = join(SRC, "batch-variants");
const FINAL = join(SRC, "final-galleries");

for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
  if (!m) continue;
  const val = m[2].replace(/^["']|["']$/g, "").trim();
  if (val && (!process.env[m[1]] || !String(process.env[m[1]]).trim())) process.env[m[1]] = val;
}
Object.assign(process.env, process.env);

function findOne(pred) {
  const hits = readdirSync(BATCH).filter(pred);
  if (!hits.length) return null;
  // prefer higher prefer scores encoded in earlier naming; take last matching high-quality main
  return join(BATCH, hits.sort().at(-1));
}

function pick(sku, patterns) {
  const files = readdirSync(BATCH).filter((f) => f.includes(`-${sku}-`));
  const out = [];
  for (const p of patterns) {
    const hit = files.find((f) => p.test(f));
    if (hit) out.push(join(BATCH, hit));
  }
  return out;
}

rmSync(FINAL, { recursive: true, force: true });
mkdirSync(FINAL, { recursive: true });

const plans = {
  "KK-0034": [
    findOne((f) => f.includes("-KK-0034-main-w1520-y-40") || f.includes("-KK-0034-main-w1680-y-40")),
    join(SRC, "originals/bronze-hand-lifestyle.png"),
    join(SRC, "originals/KK-0034-primary.png"),
    findOne((f) => /KK-0034-bg0-s1280/.test(f)),
    findOne((f) => /KK-0034-infographic/.test(f)),
    findOne((f) => /KK-0034-close1800/.test(f)),
    findOne((f) => /KK-0034-bg1-s1280/.test(f)),
    findOne((f) => /KK-0034-rot-5/.test(f)),
  ],
  "KK-0025": [
    findOne((f) => /KK-0025-main-w1520-y-40/.test(f) || /KK-0025-main-w1680-y-40/.test(f)),
    join(SRC, "originals/KK-0025-primary.png"),
    findOne((f) => /KK-0025-bg0-s1280/.test(f)),
    findOne((f) => /KK-0025-infographic/.test(f)),
    findOne((f) => /KK-0025-close1800/.test(f)),
    findOne((f) => /KK-0025-bg1-s1280/.test(f)),
    findOne((f) => /KK-0025-rot-5/.test(f)),
    findOne((f) => /KK-0025-solid-peach/.test(f)),
  ],
  "KK-0034B": [
    findOne((f) => /KK-0034B-main-pad80/.test(f)),
    findOne((f) => /KK-0034B-includes/.test(f)),
    join(SRC, "originals/KK-0034B-primary.png"),
    findOne((f) => /KK-0034B-bg0-s1280/.test(f)),
    findOne((f) => /KK-0034B-infographic/.test(f)),
    findOne((f) => /KK-0034B-close1800/.test(f)),
    findOne((f) => /KK-0034B-bg1-s1280/.test(f)),
    findOne((f) => /KK-0034B-rot-5/.test(f)),
  ],
};

const curated = {};
for (const [sku, files] of Object.entries(plans)) {
  const dir = join(FINAL, sku);
  mkdirSync(dir, { recursive: true });
  const used = [];
  let i = 1;
  for (const f of files) {
    if (!f || !existsSync(f)) {
      console.warn("missing", sku, f);
      continue;
    }
    const dest = join(dir, `${String(i).padStart(2, "0")}-${basename(f)}`);
    copyFileSync(f, dest);
    used.push(dest);
    i++;
  }
  curated[sku] = used;
  console.log(sku, used.length, "final images");
}

writeFileSync(join(SRC, "final-gallery-plan.json"), JSON.stringify(curated, null, 2));

// ---- upload + push ----
async function adminToken(env) {
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const c = await connectPgClient();
  let email;
  try {
    const { rows } = await c.query(`
      SELECT email FROM auth.users
      WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean, false) = true
      ORDER BY created_at LIMIT 1`);
    email = rows[0]?.email;
  } finally {
    await c.end();
  }
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw new Error(error.message);
  const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: session, error: vErr } = await anon.auth.verifyOtp({
    token_hash: data?.properties?.hashed_token,
    type: "magiclink",
  });
  if (vErr) throw new Error(vErr.message);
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

const amazonSku = {
  "KK-0034": ["KK-0034-BRONZE"],
  "KK-0025": ["KK-0025-SILVER"],
  "KK-0034B": ["KK-0034B"],
};

const env = process.env;
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const token = await adminToken(env);
const c = await connectPgClient();

try {
  for (const [code, files] of Object.entries(curated)) {
    console.log(`\n======== ${code} ========`);
    const { rows } = await c.query(`SELECT id, name, ebay_status, ebay_listing_id FROM products WHERE code=$1`, [code]);
    const row = rows[0];
    if (!row) continue;

    const urls = [];
    for (const filePath of files) {
      const name = basename(filePath);
      const buf = readFileSync(filePath);
      const path = `gallery/${Date.now()}-${code}-${name}`;
      const { error } = await sb.storage.from("products").upload(path, buf, {
        contentType: "image/png",
        upsert: true,
      });
      if (error) throw new Error(error.message);
      urls.push(sb.storage.from("products").getPublicUrl(path).data.publicUrl);
      console.log("  uploaded", name);
    }

    const primary = urls[0];
    await c.query(
      `UPDATE products SET primary_image_url=$2, catalog_image_url=$2, updated_at=now() WHERE id=$1`,
      [row.id, primary],
    );
    await c.query(
      `UPDATE product_variants SET preview_image_url=$2, updated_at=now()
       WHERE product_id=$1 AND COALESCE(is_active,true)=true`,
      [row.id, primary],
    );
    await c.query(`DELETE FROM product_gallery_images WHERE product_id=$1`, [row.id]);
    let pos = 0;
    for (const url of urls) {
      await c.query(
        `INSERT INTO product_gallery_images (product_id, url, position, is_active) VALUES ($1,$2,$3,true)`,
        [row.id, url, pos++],
      );
    }

    const description = `<p>${row.name}. Funny Heads or Tails challenge coin — novelty collectible for desk, gifting, or parties. Pocket-friendly metal coin with detailed relief design.</p>`;
    if (row.ebay_listing_id || row.ebay_status === "active") {
      const ebay = await callFn(env, token, "ebay-manage-listing", {
        action: "update_item",
        sku: code,
        product: { title: row.name, description, imageUrls: urls.slice(0, 12) },
      });
      console.log("  eBay", ebay.status, ebay.data?.success ? "OK" : JSON.stringify(ebay.data).slice(0, 220));
    }

    for (const sellerSku of amazonSku[code] || []) {
      const al = await c.query(`SELECT id FROM amazon_listings WHERE seller_sku=$1 LIMIT 1`, [sellerSku]);
      if (!al.rows[0]) {
        console.log("  Amazon skip", sellerSku);
        continue;
      }
      const amazon = await callFn(env, token, "amazon-patch-listing", {
        amazonListingId: al.rows[0].id,
        imageUrls: urls.slice(0, 9),
        live: true,
      });
      console.log(
        "  Amazon",
        sellerSku,
        amazon.status,
        amazon.data?.submissionStatus || amazon.data?.error || "?",
      );
    }
  }
} finally {
  await c.end();
}

console.log("\nDONE final galleries");
