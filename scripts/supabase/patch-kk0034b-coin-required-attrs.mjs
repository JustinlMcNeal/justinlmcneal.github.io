#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
  if (!m) continue;
  const val = m[2].replace(/^["']|["']$/g, "").trim();
  if (val && (!process.env[m[1]] || !String(process.env[m[1]]).trim())) process.env[m[1]] = val;
}
if (!process.env.SUPABASE_DB_PASSWORD) process.env.SUPABASE_DB_PASSWORD = process.env.PGPASSWORD;

const SKUS = ["KK-0034-BRONZE", "KK-0025-SILVER", "KK-0034B"];
const c = await connectPgClient();
try {
  const { rows } = await c.query(
    `SELECT id, seller_sku, draft_payload FROM amazon_listing_drafts
     WHERE seller_sku = ANY($1::text[]) AND draft_status <> 'archived'`,
    [SKUS],
  );
  for (const row of rows) {
    const p = { ...(row.draft_payload || {}) };
    p.series_title = "Funny Heads or Tails";
    p.model_year = 2025;
    p.mint_mark = "P";
    p.denomination_unit = "Token";
    p.graded_by = "US Mint";
    p.grade_rating = "Ungraded";
    p.variety = "Thematic";

    await c.query(
      `UPDATE amazon_listing_drafts
       SET draft_payload = $2::jsonb,
           draft_status = 'draft',
           validation_errors = '[]'::jsonb,
           last_validation_result = '{}'::jsonb,
           last_submission_response = '{}'::jsonb,
           updated_at = now()
       WHERE id = $1`,
      [row.id, JSON.stringify(p)],
    );
    await c.query(
      `UPDATE amazon_listing_issues SET status='resolved', updated_at=now()
       WHERE draft_id=$1 AND status='open'`,
      [row.id],
    );
    console.log("Patched required attrs", row.seller_sku);
  }
} finally {
  await c.end();
}
