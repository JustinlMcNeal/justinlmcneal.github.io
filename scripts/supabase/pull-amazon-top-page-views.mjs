#!/usr/bin/env node
/**
 * Pull top Amazon listings by Sales & Traffic page views (last N days).
 * Usage: node scripts/supabase/pull-amazon-top-page-views.mjs [days=30] [topN=5]
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
  if (!m) continue;
  const val = m[2].replace(/^["']|["']$/g, "").trim();
  if (val && (!process.env[m[1]] || !String(process.env[m[1]]).trim())) {
    process.env[m[1]] = val;
  }
}
const env = process.env;
const SELLER = "eb9b296d-0a7b-4f7a-ab71-1de48a1afbac";
const days = Number(process.argv[2]) || 30;
const topN = Number(process.argv[3]) || 5;

async function adminToken() {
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

const token = await adminToken();
console.log(`Requesting Sales & Traffic top ${topN} for last ${days} days...`);
const resp = await fetch(`${env.SUPABASE_URL}/functions/v1/amazon-sales-traffic`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    apikey: env.SUPABASE_ANON_KEY,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    sellerAccountId: SELLER,
    marketplaceId: "ATVPDKIKX0DER",
    days,
    topN,
  }),
});
const data = await resp.json().catch(() => ({}));
console.log("HTTP", resp.status);
console.log(JSON.stringify(data, null, 2));
if (!resp.ok || !data.ok) process.exit(1);
