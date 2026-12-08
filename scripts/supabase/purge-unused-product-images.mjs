#!/usr/bin/env node
/**
 * Delete unreferenced leftover PNG/JPEG in the products bucket (plus the
 * _webp-quality-test object). Default is dry-run. Pass --apply to delete.
 *
 * Keep if the storage path appears in known URL columns, Amazon JSON, social
 * posts/assets, or any other public text/jsonb column containing a products
 * Storage URL.
 *
 * Run: node scripts/supabase/purge-unused-product-images.mjs
 *      node scripts/supabase/purge-unused-product-images.mjs --apply
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const APPLY = process.argv.includes("--apply");
const DELETE_BATCH = 40;

const STORAGE_MARKERS = [
  "/storage/v1/object/public/products/",
  "/storage/v1/object/sign/products/",
  "/storage/v1/render/image/public/products/",
];

const KNOWN_TEXT_SQL = [
  `SELECT url FROM product_gallery_images WHERE url IS NOT NULL`,
  `SELECT primary_image_url AS url FROM products WHERE primary_image_url IS NOT NULL`,
  `SELECT catalog_image_url AS url FROM products WHERE catalog_image_url IS NOT NULL`,
  `SELECT catalog_hover_url AS url FROM products WHERE catalog_hover_url IS NOT NULL`,
  `SELECT preview_image_url AS url FROM product_variants WHERE preview_image_url IS NOT NULL`,
  `SELECT photo_url AS url FROM reviews WHERE photo_url IS NOT NULL`,
];

const OPTIONAL_TEXT_SQL = [
  [`public.image_blacklist`, `SELECT image_url AS url FROM image_blacklist WHERE image_url IS NOT NULL`],
  [`public.social_assets`, `SELECT original_image_path AS url FROM social_assets WHERE original_image_path IS NOT NULL`],
  [`public.social_posts`, `SELECT image_url AS url FROM social_posts WHERE image_url IS NOT NULL`],
];

const OPTIONAL_JSON_SQL = [
  [`public.amazon_listing_drafts`, `SELECT draft_payload::text AS url FROM amazon_listing_drafts WHERE draft_payload IS NOT NULL`],
  [`public.amazon_listing_drafts`, `SELECT catalog_snapshot::text AS url FROM amazon_listing_drafts WHERE catalog_snapshot IS NOT NULL`],
  [`public.amazon_listings`, `SELECT raw_listing::text AS url FROM amazon_listings WHERE raw_listing IS NOT NULL`],
];

function loadEnv() {
  for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    const val = m[2].replace(/^["']|["']$/g, "").trim();
    if (val && !process.env[m[1]]) process.env[m[1]] = val;
  }
}

function mb(n) {
  return `${(Number(n) / 1048576).toFixed(2)} MB`;
}

function quoteIdent(name) {
  return `"${String(name).replace(/"/g, '""')}"`;
}

function addPath(set, raw) {
  const path = String(raw || "")
    .trim()
    .split("?")[0]
    .replace(/^\/+/, "");
  if (!path || path.includes("://") || path.length > 500) return;
  try {
    set.add(decodeURIComponent(path));
  } catch {
    set.add(path);
  }
}

function extractProductPathsFromText(text, into) {
  const s = String(text || "");
  if (!s) return;
  for (const marker of STORAGE_MARKERS) {
    let from = 0;
    while (true) {
      const i = s.indexOf(marker, from);
      if (i < 0) break;
      const rest = s.slice(i + marker.length);
      const path = rest.split(/["'?\s,}\\<>]/)[0];
      addPath(into, path);
      from = i + marker.length;
    }
  }
  const direct = s.trim();
  if (
    /^(gallery|catalog|variants|reviews|_webp-quality-test)\//i.test(direct) &&
    !direct.includes("://")
  ) {
    addPath(into, direct);
  }
}

async function tableExists(db, regclass) {
  const { rows } = await db.query(`SELECT to_regclass($1) AS t`, [regclass]);
  return Boolean(rows[0]?.t);
}

async function collectFromSql(db, sql, into, label) {
  try {
    const { rows } = await db.query(sql);
    for (const row of rows) {
      extractProductPathsFromText(row.url, into);
      if (Array.isArray(row.urls)) {
        for (const u of row.urls) extractProductPathsFromText(u, into);
      }
    }
    console.log(`  scanned ${label}: ${rows.length} rows`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`  skip ${label}: ${msg}`);
  }
}

async function collectReferencedPaths(db) {
  const into = new Set();
  console.log("\n=== Collect referenced product paths ===");

  for (const sql of KNOWN_TEXT_SQL) {
    await collectFromSql(db, sql, into, sql.split(" FROM ")[1].split(" ")[0]);
  }

  for (const [regclass, sql] of OPTIONAL_TEXT_SQL) {
    if (!(await tableExists(db, regclass))) {
      console.log(`  skip missing ${regclass}`);
      continue;
    }
    await collectFromSql(db, sql, into, regclass);
  }

  if (await tableExists(db, "public.social_posts")) {
    await collectFromSql(
      db,
      `SELECT unnest(image_urls) AS url FROM social_posts WHERE image_urls IS NOT NULL`,
      into,
      "social_posts.image_urls",
    );
  }

  for (const [regclass, sql] of OPTIONAL_JSON_SQL) {
    if (!(await tableExists(db, regclass))) {
      console.log(`  skip missing ${regclass}`);
      continue;
    }
    await collectFromSql(db, sql, into, sql.slice(0, 80));
  }

  const { rows: cols } = await db.query(`
    SELECT c.table_name, c.column_name, c.data_type, c.udt_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND t.table_type = 'BASE TABLE'
      AND (
        c.data_type IN ('text', 'character varying', 'json', 'jsonb', 'ARRAY')
        OR c.udt_name IN ('text', 'varchar', 'json', 'jsonb', '_text', '_varchar', '_jsonb')
      )
    ORDER BY c.table_name, c.column_name
  `);

  const already = new Set([
    "product_gallery_images.url",
    "products.primary_image_url",
    "products.catalog_image_url",
    "products.catalog_hover_url",
    "product_variants.preview_image_url",
    "reviews.photo_url",
    "image_blacklist.image_url",
    "social_assets.original_image_path",
    "social_posts.image_url",
    "social_posts.image_urls",
    "amazon_listing_drafts.draft_payload",
    "amazon_listing_drafts.catalog_snapshot",
    "amazon_listings.raw_listing",
  ]);

  console.log("\n=== Catch-all public text/json columns ===");
  for (const col of cols) {
    const key = `${col.table_name}.${col.column_name}`;
    if (already.has(key)) continue;
    const table = quoteIdent(col.table_name);
    const column = quoteIdent(col.column_name);
    const sql = `
      SELECT ${column}::text AS url
      FROM public.${table}
      WHERE ${column} IS NOT NULL
        AND ${column}::text LIKE '%/storage/v1/%/products/%'
    `;
    try {
      const { rows } = await db.query(sql);
      if (!rows.length) continue;
      for (const row of rows) extractProductPathsFromText(row.url, into);
      console.log(`  hit ${key}: ${rows.length} rows`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!/does not exist|cannot cast|invalid input/i.test(msg)) {
        console.warn(`  skip ${key}: ${msg.split("\n")[0]}`);
      }
    }
  }

  return into;
}

async function bucketBytes(db) {
  const { rows } = await db.query(`
    SELECT COALESCE(SUM((metadata->>'size')::bigint), 0)::bigint AS bytes
    FROM storage.objects
    WHERE bucket_id = 'products'
  `);
  return Number(rows[0].bytes);
}

async function main() {
  loadEnv();
  const db = await connectPgClient();
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const beforeBytes = await bucketBytes(db);
  console.log(APPLY ? "MODE: apply (delete unreferenced leftovers)" : "MODE: dry-run (no deletes)");
  console.log("products bucket before:", mb(beforeBytes));

  const referenced = await collectReferencedPaths(db);
  console.log(`\nReferenced product paths: ${referenced.size}`);

  const { rows: candidates } = await db.query(`
    SELECT name,
           COALESCE(metadata->>'mimetype', '') AS mime,
           COALESCE((metadata->>'size')::bigint, 0)::bigint AS bytes
    FROM storage.objects
    WHERE bucket_id = 'products'
      AND (
        COALESCE(metadata->>'mimetype', '') IN ('image/png', 'image/jpeg')
        OR name LIKE '_webp-quality-test/%'
      )
    ORDER BY name
  `);

  const keep = [];
  const del = [];
  for (const row of candidates) {
    const used = referenced.has(row.name);
    const item = { name: row.name, mime: row.mime, bytes: Number(row.bytes) };
    if (used) keep.push(item);
    else del.push(item);
  }

  const prefixBytes = new Map();
  for (const row of del) {
    const prefix = String(row.name).split("/")[0] || "(root)";
    const cur = prefixBytes.get(prefix) || { n: 0, bytes: 0 };
    cur.n += 1;
    cur.bytes += row.bytes;
    prefixBytes.set(prefix, cur);
  }

  const delBytes = del.reduce((s, r) => s + r.bytes, 0);
  const keepBytes = keep.reduce((s, r) => s + r.bytes, 0);

  console.log("\n=== Leftover PNG/JPEG + quality-test ===");
  console.log({
    candidates: candidates.length,
    keepReferenced: keep.length,
    keepBytes: mb(keepBytes),
    unreferenced: del.length,
    unreferencedBytes: mb(delBytes),
  });
  console.log("\nUnreferenced by prefix:");
  for (const [prefix, v] of [...prefixBytes.entries()].sort((a, b) => b[1].bytes - a[1].bytes)) {
    console.log({ prefix, n: v.n, mb: mb(v.bytes) });
  }
  console.log("\nSample unreferenced (first 25):");
  for (const row of del.slice(0, 25)) {
    console.log(`  ${mb(row.bytes).padStart(12)}  ${row.name}`);
  }

  let deleted = 0;
  let deletedBytes = 0;
  let failed = 0;
  if (APPLY && del.length) {
    console.log("\n=== Deleting unreferenced objects ===");
    for (let i = 0; i < del.length; i += DELETE_BATCH) {
      const batch = del.slice(i, i + DELETE_BATCH);
      const { error } = await sb.storage.from("products").remove(batch.map((r) => r.name));
      if (error) {
        failed += batch.length;
        console.warn(`  batch ${i} failed: ${error.message}`);
        continue;
      }
      deleted += batch.length;
      deletedBytes += batch.reduce((s, r) => s + r.bytes, 0);
      console.log(`  deleted ${deleted}/${del.length}`);
    }
  }

  const afterBytes = await bucketBytes(db);
  await db.end();

  const report = {
    ok: true,
    mode: APPLY ? "apply" : "dry-run",
    referencedPaths: referenced.size,
    candidates: candidates.length,
    keepReferenced: keep.length,
    unreferenced: del.length,
    unreferencedBytes: mb(delBytes),
    deleted,
    deletedBytes: mb(deletedBytes),
    failed,
    productsBucketBefore: mb(beforeBytes),
    productsBucketAfter: mb(afterBytes),
    productsBucketSaved: mb(beforeBytes - afterBytes),
  };
  console.log("\n=== RESULT ===");
  console.log(JSON.stringify(report, null, 2));
  if (!APPLY) {
    console.log("\nRe-run with --apply to delete the unreferenced files.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
