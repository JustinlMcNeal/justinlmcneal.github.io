#!/usr/bin/env node
/**
 * KK Brain listing photo coverage — read-only live photo export (plan brain/68 phase 6).
 * Lists every live eBay photo on every active listing, downloads thumbnails to a temp folder,
 * and writes manifest.json. Makes zero DB or eBay writes.
 *
 * Usage:
 *   node scripts/brain/68-photo-labels-export.mjs [--out <dir>] [--skip-download]
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const _scriptRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const ROOT = process.cwd() && process.cwd() !== _scriptRoot ? process.cwd() : _scriptRoot;

function loadEnv() {
  for (const name of [".env", ".env.local"]) {
    try {
      for (const line of readFileSync(join(ROOT, name), "utf8").split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        const m = t.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
        if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
      }
    } catch {}
  }
}

function argVal(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null;
}

async function callManage(supabaseUrl, body) {
  const headers = { "Content-Type": "application/json" };
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    headers["Authorization"] = "Bearer " + process.env.SUPABASE_SERVICE_ROLE_KEY;
    headers["apikey"] = process.env.SUPABASE_SERVICE_ROLE_KEY;
  }
  const r = await fetch(supabaseUrl + "/functions/v1/ebay-manage-listing", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const json = await r.json().catch(() => null);
  return { ok: r.ok, status: r.status, json };
}

async function main() {
  loadEnv();
  const outDir = resolve(ROOT, argVal("--out") || "backups/plan68-label-thumbs");
  const skipDownload = process.argv.includes("--skip-download");
  mkdirSync(outDir, { recursive: true });

  const sql = `
    SELECT id AS product_id, code AS sku, name, ebay_sku, ebay_item_group_key, ebay_category_id
    FROM public.products
    WHERE lower(coalesce(ebay_status, '')) = 'active'
    ORDER BY code
  `;
  const raw = execFileSync("node", ["scripts/supabase/brain-exec-sql.mjs", "--query", sql], {
    cwd: ROOT,
    encoding: "utf8",
  });
  const rows = JSON.parse(raw);
  const supabaseUrl = process.env.SUPABASE_URL || "https://yxdzvzscufkvewecvagq.supabase.co";

  const photos = [];
  let idx = 0;
  for (let i = 0; i < rows.length; i += 4) {
    const batch = rows.slice(i, i + 4);
    const results = await Promise.all(batch.map(async (row) => {
      const isGroup = !!row.ebay_item_group_key;
      const res = await callManage(
        supabaseUrl,
        isGroup
          ? { action: "get_item_group", inventoryItemGroupKey: row.ebay_item_group_key }
          : { action: "get_item", sku: row.ebay_sku },
      );
      if (!res.ok || !res.json) {
        return { row, urls: [], err: `HTTP ${res.status}` };
      }
      const urls = isGroup
        ? (res.json.itemGroup?.imageUrls || res.json.group?.imageUrls || res.json.data?.imageUrls || res.json.imageUrls || [])
        : (res.json.item?.product?.imageUrls || res.json.product?.imageUrls || res.json.imageUrls || []);
      return { row, urls: [...new Set(urls.filter(Boolean))], err: null };
    }));

    for (const r of results) {
      for (let pos = 0; pos < r.urls.length; pos++) {
        idx++;
        const live_url = r.urls[pos];
        const extMatch = live_url.match(/\.(jpg|jpeg|png|webp)(?:\?|$)/i);
        const ext = extMatch ? extMatch[1].toLowerCase() : "jpg";
        const thumbFile = `${String(idx).padStart(3, "0")}_${r.row.sku.replace(/[^A-Za-z0-9_-]/g, "_")}_p${pos}.${ext}`;
        const thumbPath = join(outDir, thumbFile);
        if (!skipDownload && !existsSync(thumbPath)) {
          try {
            const imgRes = await fetch(live_url);
            if (imgRes.ok) {
              const buf = Buffer.from(await imgRes.arrayBuffer());
              writeFileSync(thumbPath, buf);
            }
          } catch {}
        }
        photos.push({
          index: idx,
          product_id: r.row.product_id,
          sku: r.row.sku,
          name: r.row.name,
          category_id: r.row.ebay_category_id,
          position: pos,
          live_url,
          thumb_file: thumbFile,
        });
      }
    }
  }

  const manifest = {
    generated_at: new Date().toISOString(),
    listings_count: rows.length,
    photos_count: photos.length,
    out_dir: outDir,
    photos,
  };
  const manifestPath = join(outDir, "manifest.json");
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`Exported ${photos.length} live photos across ${rows.length} active listings -> ${manifestPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
