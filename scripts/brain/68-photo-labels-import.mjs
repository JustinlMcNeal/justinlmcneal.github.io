#!/usr/bin/env node
/**
 * KK Brain listing photo coverage — label backfill import (plan brain/68 phase 6).
 * Dry run by default; pass --apply to upsert into public.brain_photo_labels via brain-exec-sql.mjs.
 *
 * Usage:
 *   node scripts/brain/68-photo-labels-import.mjs --file <labels.json> [--apply]
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isShotType, isPhotoOrigin } from "../../supabase/functions/_shared/photoCoverageCore.ts";

const _scriptRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const ROOT = process.cwd() && process.cwd() !== _scriptRoot ? process.cwd() : _scriptRoot;

export function validateLabelEntries(entries) {
  if (!Array.isArray(entries)) {
    return { ok: false, errors: ["Input JSON must be an array"], valid: [], countsByShot: {}, unconfirmedCount: 0 };
  }
  const errors = [];
  const valid = [];
  const seen = new Set();
  const countsByShot = {};
  let unconfirmedCount = 0;

  entries.forEach((raw, idx) => {
    const prefix = `row[${idx}]`;
    if (!raw || typeof raw !== "object") {
      errors.push(`${prefix}: not an object`);
      return;
    }
    const product_id = String(raw.product_id || "").trim();
    const live_url = String(raw.live_url || "").trim();
    const shot_type = String(raw.shot_type || "").trim();
    const origin = String(raw.origin || "real").trim();
    const confidence = Number(raw.confidence);

    if (!product_id) errors.push(`${prefix}: missing product_id`);
    if (!live_url) errors.push(`${prefix}: missing live_url`);
    if (!isShotType(shot_type)) errors.push(`${prefix}: invalid shot_type "${shot_type}"`);
    if (!isPhotoOrigin(origin)) errors.push(`${prefix}: invalid origin "${origin}"`);
    if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
      errors.push(`${prefix}: invalid confidence "${raw.confidence}"`);
    }

    const dedupeKey = `${product_id}::${live_url}`;
    if (product_id && live_url) {
      if (seen.has(dedupeKey)) {
        errors.push(`${prefix}: duplicate (product_id, live_url) ${live_url}`);
        return;
      }
      seen.add(dedupeKey);
    }

    if (product_id && live_url && isShotType(shot_type) && isPhotoOrigin(origin) && Number.isFinite(confidence) && confidence >= 0 && confidence <= 1) {
      const confirmed = confidence >= 0.8;
      if (!confirmed) unconfirmedCount++;
      countsByShot[shot_type] = (countsByShot[shot_type] || 0) + 1;
      valid.push({
        product_id,
        live_url,
        source_url: raw.source_url ? String(raw.source_url).trim() : null,
        phash: raw.phash ? String(raw.phash).trim() : null,
        shot_type,
        origin,
        label_source: "agent",
        confidence: Number(confidence.toFixed(3)),
        confirmed,
      });
    }
  });

  return { ok: errors.length === 0, errors, valid, countsByShot, unconfirmedCount };
}

function sqlLit(v) {
  if (v === null || v === undefined) return "NULL";
  return "'" + String(v).replace(/'/g, "''") + "'";
}

function buildUpsertSql(valid) {
  const values = valid.map((r) =>
    `(${sqlLit(r.product_id)}::uuid, ${sqlLit(r.live_url)}, ${sqlLit(r.source_url)}, ${sqlLit(r.phash)}, ${sqlLit(r.shot_type)}, ${sqlLit(r.origin)}, 'agent', ${r.confidence}, ${r.confirmed ? "now()" : "NULL"})`
  );
  return `BEGIN;
INSERT INTO public.brain_photo_labels
  (product_id, live_url, source_url, phash, shot_type, origin, label_source, confidence, confirmed_at)
VALUES
  ${values.join(",\n  ")}
ON CONFLICT (product_id, live_url) DO UPDATE SET
  shot_type    = EXCLUDED.shot_type,
  origin       = EXCLUDED.origin,
  label_source = CASE WHEN public.brain_photo_labels.label_source = 'owner' THEN 'owner' ELSE EXCLUDED.label_source END,
  confidence   = EXCLUDED.confidence,
  confirmed_at = COALESCE(public.brain_photo_labels.confirmed_at, EXCLUDED.confirmed_at),
  updated_at   = now();
COMMIT;
`;
}

function argVal(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const fileArg = argVal("--file");
  const apply = process.argv.includes("--apply");
  if (!fileArg) {
    console.error("Usage: node scripts/brain/68-photo-labels-import.mjs --file <labels.json> [--apply]");
    process.exit(2);
  }
  const raw = JSON.parse(readFileSync(resolve(fileArg), "utf8"));
  const entries = Array.isArray(raw) ? raw : raw.labels;
  const res = validateLabelEntries(entries);
  console.log(JSON.stringify({
    mode: apply ? "apply" : "dry_run",
    ok: res.ok,
    total: Array.isArray(entries) ? entries.length : 0,
    valid: res.valid.length,
    errors: res.errors.length,
    unconfirmed: res.unconfirmedCount,
    countsByShot: res.countsByShot,
  }, null, 2));
  if (!res.ok) {
    console.error("Validation errors:", res.errors.slice(0, 20));
    process.exit(1);
  }
  if (!apply) {
    console.log("Dry run complete; 0 rows written.");
    process.exit(0);
  }
  const tmpSql = join(ROOT, "backups", `.tmp-photo-labels-import-${Date.now()}.sql`);
  writeFileSync(tmpSql, buildUpsertSql(res.valid), "utf8");
  try {
    execFileSync("node", ["scripts/supabase/brain-exec-sql.mjs", "--file", tmpSql], {
      cwd: ROOT,
      stdio: "inherit",
    });
    console.log(`Applied ${res.valid.length} photo label rows (${res.unconfirmedCount} unconfirmed).`);
  } finally {
    try { unlinkSync(tmpSql); } catch {}
  }
}
