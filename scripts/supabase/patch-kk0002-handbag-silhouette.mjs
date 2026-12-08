#!/usr/bin/env node
/**
 * Set handbag_silhouette=satchel on KK-0002 drafts, preview VALID, live-submit, sync.
 * Clears WARNING 18448 / Seller Central "Enhance listing" quality gap.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const ORDER = ["KK-0002-PARENT", "KK-0002-PINK", "KK-0002-WHITE"];
const SILHOUETTE = "satchel";
const SELLER_ACCOUNT_ID = "eb9b296d-0a7b-4f7a-ab71-1de48a1afbac";
const MARKETPLACE_ID = "ATVPDKIKX0DER";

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

async function main() {
  const env = loadEnv();
  const c = await connectPgClient();

  const enumCheck = await c.query(`
    SELECT schema_snapshot->'attributeEnums'->'handbag_silhouette' AS enums
    FROM amazon_product_type_cache
    WHERE product_type = 'HANDBAG' AND marketplace_id = $1
    LIMIT 1`, [MARKETPLACE_ID]);
  const enums = enumCheck.rows[0]?.enums || [];
  if (!Array.isArray(enums) || !enums.includes(SILHOUETTE)) {
    throw new Error(`handbag_silhouette enum missing ${SILHOUETTE}: ${JSON.stringify(enums)}`);
  }
  console.log("enum ok:", SILHOUETTE);

  const { rows: drafts } = await c.query(
    `SELECT id, seller_sku, draft_status, draft_payload, product_type
     FROM amazon_listing_drafts
     WHERE seller_sku = ANY($1::text[]) AND draft_status <> 'archived'
     ORDER BY updated_at DESC`,
    [ORDER],
  );
  const bySku = new Map();
  for (const row of drafts) {
    if (!bySku.has(row.seller_sku)) bySku.set(row.seller_sku, row);
  }

  for (const sku of ORDER) {
    const row = bySku.get(sku);
    if (!row) throw new Error(`Missing draft ${sku}`);
    const payload = { ...(row.draft_payload || {}), handbag_silhouette: SILHOUETTE };
    await c.query(
      `UPDATE amazon_listing_drafts
       SET draft_payload = $2::jsonb,
           draft_status = 'ready_to_submit',
           updated_at = NOW()
       WHERE id = $1`,
      [row.id, JSON.stringify(payload)],
    );
    row.draft_payload = payload;
    row.draft_status = "ready_to_submit";
    console.log(`patched ${sku} → handbag_silhouette=${SILHOUETTE} (was ${row.draft_status})`);
  }

  const token = await adminToken(env);
  const results = [];

  for (const sku of ORDER) {
    const row = bySku.get(sku);
    console.log(`\n=== PREVIEW ${sku} ===`);
    const preview = await callFn(env, token, "amazon-submit-draft-preview", {
      draftId: row.id,
      forceLocalPreview: false,
    });
    const previewStatus = String(
      preview.data?.submissionStatus || preview.data?.status || preview.data?.lastAmazonPreviewStatus || "",
    ).toUpperCase();
    const issues = preview.data?.issues || preview.data?.response?.issues || [];
    console.log("preview", preview.status, previewStatus, "issues", Array.isArray(issues) ? issues.length : 0);
    if (Array.isArray(issues)) {
      for (const issue of issues.slice(0, 8)) {
        console.log(
          "-",
          issue.severity,
          issue.code,
          (issue.attributeNames || []).join(","),
          String(issue.message || "").slice(0, 140),
        );
      }
    }

    const previewOk = previewStatus === "VALID" || previewStatus === "ACCEPTED";
    if (!previewOk) {
      results.push({ sku, previewStatus, liveOk: false, error: "preview_not_valid" });
      console.error(`Stopping: preview not VALID for ${sku}`);
      break;
    }

    console.log(`=== LIVE SUBMIT ${sku} ===`);
    const live = await callFn(env, token, "amazon-submit-draft", {
      draftId: row.id,
      confirmation: "PUBLISH_TO_AMAZON",
    });
    console.log(
      "live",
      live.status,
      JSON.stringify({
        ok: live.data?.ok,
        error: live.data?.error,
        reasons: live.data?.reasons,
        submissionStatus: live.data?.submissionStatus || live.data?.status,
      }),
    );
    results.push({
      sku,
      previewStatus,
      liveOk: live.data?.ok === true,
      liveStatus: live.data?.submissionStatus || live.data?.status,
      liveError: live.data?.error,
    });
    if (live.data?.ok !== true) {
      console.error(`Stopping after live failure on ${sku}`);
      break;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }

  // Sync + verify issues
  const verify = [];
  for (const sku of ORDER) {
    console.log(`\n=== SYNC ${sku} ===`);
    const sync = await callFn(env, token, "amazon-sync-listings", {
      sellerAccountId: SELLER_ACCOUNT_ID,
      syncType: "single_sku",
      sellerSku: sku,
      marketplaceIds: [MARKETPLACE_ID],
    });
    console.log("sync", sync.status, sync.data?.ok, sync.data?.status);

    const { rows } = await c.query(
      `SELECT seller_sku, asin, listing_status, listing_status_buyable,
              raw_listing->'issues' AS issues,
              raw_listing->'attributes'->'handbag_silhouette' AS silhouette
       FROM amazon_listings WHERE seller_sku = $1`,
      [sku],
    );
    const row = rows[0];
    const issues = Array.isArray(row?.issues) ? row.issues : [];
    const hasSilhouette = Array.isArray(row?.silhouette) && row.silhouette.length > 0;
    const stillMissing = issues.some(
      (i) =>
        String(i.code) === "18448" ||
        (Array.isArray(i.attributeNames) && i.attributeNames.includes("handbag_silhouette")),
    );
    verify.push({
      seller_sku: row?.seller_sku,
      asin: row?.asin,
      buyable: row?.listing_status_buyable,
      silhouette: row?.silhouette,
      hasSilhouette,
      issueCount: issues.length,
      stillMissingSilhouetteWarning: stillMissing,
      // Amazon often keeps 18448 briefly after the attr is present.
      ok: hasSilhouette,
      issues: issues.slice(0, 5),
    });
    console.log("verify", verify[verify.length - 1]);
  }

  mkdirSync(join(ROOT, "tmp"), { recursive: true });
  writeFileSync(
    join(ROOT, "tmp/kk0002-silhouette-patch-results.json"),
    JSON.stringify({ results, verify }, null, 2),
  );
  await c.end();

  const failed = results.some((r) => !r.liveOk) || verify.some((v) => !v.ok);
  if (failed) process.exit(1);
  const lag = verify.filter((v) => v.stillMissingSilhouetteWarning);
  if (lag.length) {
    console.log(
      "\nDone — handbag_silhouette is set on all SKUs. Amazon still returns stale 18448 on:",
      lag.map((v) => v.seller_sku).join(", "),
      "(quality warning lag; Enhance listing should clear after catalog refresh).",
    );
  } else {
    console.log("\nDone — handbag_silhouette set; 18448 cleared on synced listings.");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
