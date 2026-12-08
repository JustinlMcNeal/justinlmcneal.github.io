#!/usr/bin/env node
/**
 * Soft-disconnect Amazon SP-API auth (preserves listing history).
 * Run: node scripts/supabase/pause-amazon-disconnect.mjs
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
    const val = m[2].replace(/^[\"']|[\"']$/g, "").trim();
    if (val && (!env[m[1]] || !String(env[m[1]]).trim())) env[m[1]] = val;
  }
  Object.assign(process.env, env);
  return env;
}

async function adminAccessToken(env, db) {
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { rows } = await db.query(`
    SELECT email FROM auth.users
    WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean, false) = true
    ORDER BY created_at LIMIT 1
  `);
  const email = rows[0]?.email;
  if (!email) throw new Error("No admin email");

  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  if (error) throw error;

  const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: session, error: verifyErr } = await anon.auth.verifyOtp({
    token_hash: data?.properties?.hashed_token,
    type: "magiclink",
  });
  if (verifyErr) throw verifyErr;
  return session.session.access_token;
}

async function main() {
  const env = loadEnv();
  const db = await connectPgClient();

  const before = await db.query(`
    SELECT id, seller_id, is_active, token_status
    FROM amazon_seller_accounts
    ORDER BY updated_at DESC NULLS LAST
    LIMIT 5
  `);
  console.log("Accounts before:", before.rows);

  const token = await adminAccessToken(env, db);
  const resp = await fetch(`${env.SUPABASE_URL}/functions/v1/amazon-auth-disconnect`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: env.SUPABASE_ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });
  const data = await resp.json().catch(() => ({}));
  console.log("disconnect HTTP", resp.status, data);

  const after = await db.query(`
    SELECT id, seller_id, is_active, token_status
    FROM amazon_seller_accounts
    ORDER BY updated_at DESC NULLS LAST
    LIMIT 5
  `);
  console.log("Accounts after:", after.rows);

  await db.end();
  if (!resp.ok || data.ok === false) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
