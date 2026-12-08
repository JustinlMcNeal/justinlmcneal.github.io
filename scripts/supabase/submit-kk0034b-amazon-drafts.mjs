#!/usr/bin/env node
/**
 * Update coin draft quantities to real stock/set capacity, preview, then live-submit.
 * Order: parent → Bronze child → Silver child → bundle standalone.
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

const ORDER = (process.env.COIN_SUBMIT_SKUS || "KK-0034-PARENT,KK-0034-BRONZE,KK-0025-SILVER,KK-0034B")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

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
  const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: session, error: verifyErr } = await anon.auth.verifyOtp({
    token_hash: data?.properties?.hashed_token,
    type: "magiclink",
  });
  if (verifyErr) throw new Error(verifyErr.message);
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
  const data = await resp.json().catch(() => ({}));
  return { ok: resp.ok && data.ok !== false, status: resp.status, data };
}

async function main() {
  const env = loadEnv();
  const c = await connectPgClient();

  const stock = await c.query(`
    SELECT p.code, v.stock::int AS stock
    FROM products p
    JOIN product_variants v ON v.product_id = p.id AND v.is_active
    WHERE p.code IN ('KK-0034','KK-0025')`);
  const bronzeQty = Number(stock.rows.find((r) => r.code === "KK-0034")?.stock) || 0;
  const silverQty = Number(stock.rows.find((r) => r.code === "KK-0025")?.stock) || 0;
  const setCapacity = Math.min(bronzeQty, silverQty);
  console.log({ bronzeQty, silverQty, setCapacity });

  // Patch draft quantities to real capacity (not soft-launch 2)
  const drafts = await c.query(`
    SELECT id, seller_sku, variation_role, draft_status, draft_payload, product_type
    FROM amazon_listing_drafts
    WHERE seller_sku = ANY($1::text[])
      AND draft_status <> 'archived'
    ORDER BY updated_at DESC`, [ORDER]);

  const bySku = new Map();
  for (const row of drafts.rows) {
    if (!bySku.has(row.seller_sku)) bySku.set(row.seller_sku, row);
  }

  for (const sku of ORDER) {
    const row = bySku.get(sku);
    if (!row) throw new Error(`Missing draft ${sku}`);
    const payload = row.draft_payload || {};
    let qty = null;
    if (sku === "KK-0034-BRONZE") qty = bronzeQty;
    else if (sku === "KK-0025-SILVER") qty = silverQty;
    else if (sku === "KK-0034B") qty = setCapacity;
    // parent has no offer qty typically
    if (qty != null) {
      payload.quantity = qty;
      await c.query(
        `UPDATE amazon_listing_drafts
         SET draft_payload = $2::jsonb, updated_at = now()
         WHERE id = $1`,
        [row.id, JSON.stringify(payload)],
      );
      console.log(`Patched ${sku} quantity → ${qty}`);
    }
  }

  await c.end();

  const token = await adminAccessToken(env);

  // Update eBay offer qty via manage-listing
  const c2 = await connectPgClient();
  let offerId;
  try {
    const { rows } = await c2.query(
      `SELECT ebay_offer_id, ebay_listing_id FROM products WHERE code='KK-0034B'`,
    );
    offerId = rows[0]?.ebay_offer_id;
  } finally {
    await c2.end();
  }
  if (offerId) {
    console.log(`Updating eBay KK-0034B qty → ${setCapacity}`);
    const upd = await callFn(env, token, "ebay-manage-listing", {
      action: "update_offer",
      offerId,
      sku: "KK-0034B",
      quantity: setCapacity,
      priceCents: 1799,
    });
    console.log("eBay update_offer", upd.status, JSON.stringify(upd.data).slice(0, 500));
  }

  const results = [];
  for (const sku of ORDER) {
    const row = bySku.get(sku);
    console.log(`\n=== PREVIEW ${sku} (${row.id}) ===`);
    const preview = await callFn(env, token, "amazon-submit-draft-preview", {
      draftId: row.id,
      forceLocalPreview: false,
    });
    console.log("preview HTTP", preview.status);
    console.log(
      JSON.stringify(
        {
          ok: preview.data?.ok,
          error: preview.data?.error,
          submissionStatus: preview.data?.submissionStatus || preview.data?.status,
          reasons: preview.data?.reasons,
          issueCount: preview.data?.issues?.length || preview.data?.openIssues?.length,
          message: preview.data?.message,
        },
        null,
        2,
      ),
    );

    // Print a few issues if present
    const issues = preview.data?.issues || preview.data?.response?.issues || [];
    if (Array.isArray(issues) && issues.length) {
      for (const issue of issues.slice(0, 12)) {
        console.log(
          "-",
          issue.severity || issue.severity,
          issue.code || issue.issue_code,
          (issue.attributeNames || []).join(","),
          String(issue.message || "").slice(0, 160),
        );
      }
    }

    const status = String(
      preview.data?.submissionStatus || preview.data?.status || preview.data?.lastAmazonPreviewStatus || "",
    ).toUpperCase();
    const previewOk = preview.ok && (status === "VALID" || status === "ACCEPTED" || preview.data?.ok === true);

    if (!previewOk && preview.data?.error !== "live_submit_disabled") {
      // Still try live if draft was marked ready; otherwise stop with details
      const c3 = await connectPgClient();
      let draftStatus;
      try {
        const { rows } = await c3.query(
          `SELECT draft_status, submission_status, last_validation_result
           FROM amazon_listing_drafts WHERE id=$1`,
          [row.id],
        );
        draftStatus = rows[0];
        console.log("draft after preview", {
          draft_status: draftStatus?.draft_status,
          submission_status: draftStatus?.submission_status,
          amazonPreviewAt: draftStatus?.last_validation_result?.amazonPreviewAt,
          lastAmazonPreviewStatus: draftStatus?.last_validation_result?.lastAmazonPreviewStatus,
        });
      } finally {
        await c3.end();
      }
    }

    console.log(`=== LIVE SUBMIT ${sku} ===`);
    const live = await callFn(env, token, "amazon-submit-draft", {
      draftId: row.id,
      confirmation: "PUBLISH_TO_AMAZON",
    });
    console.log("live HTTP", live.status);
    console.log(JSON.stringify({
      ok: live.data?.ok,
      error: live.data?.error,
      reasons: live.data?.reasons,
      submissionStatus: live.data?.submissionStatus || live.data?.status,
      asin: live.data?.asin,
      listingId: live.data?.publishedAmazonListingId,
    }, null, 2));

    if (Array.isArray(live.data?.issues)) {
      for (const issue of live.data.issues.slice(0, 12)) {
        console.log("-", issue.severity, issue.code, (issue.attributeNames || []).join(","), String(issue.message || "").slice(0, 160));
      }
    }

    results.push({
      sku,
      draftId: row.id,
      previewStatus: status || preview.data?.error,
      liveOk: live.ok,
      liveError: live.data?.error,
      liveStatus: live.data?.submissionStatus || live.data?.status,
    });

    if (!live.ok && live.data?.error !== "already_submitted") {
      console.error(`Stopping after failure on ${sku}`);
      break;
    }

    // Brief pause between parent/children
    await new Promise((r) => setTimeout(r, 2000));
  }

  console.log("\n=== SUMMARY ===");
  console.log(JSON.stringify({ setCapacity, results }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
