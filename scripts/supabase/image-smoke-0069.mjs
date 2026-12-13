#!/usr/bin/env node
// KK-0069 koi mirror job helper (2026-12-10). Usage: node koi-mirror.mjs read | write <plan.json>
import { readFileSync, writeFileSync } from "node:fs";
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
  Object.assign(process.env, env);
  return env;
}
async function adminAccessToken(env) {
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const client = await connectPgClient();
  const { rows } = await client.query(`SELECT email FROM auth.users WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean,false)=true ORDER BY created_at LIMIT 1`);
  await client.end();
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: rows[0].email });
  if (error) throw new Error(error.message);
  const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: s, error: e2 } = await anon.auth.verifyOtp({ token_hash: data?.properties?.hashed_token, type: "magiclink" });
  if (e2) throw new Error(e2.message);
  return s.session.access_token;
}
async function call(env, token, body) {
  const r = await fetch(`${env.SUPABASE_URL}/functions/v1/ebay-manage-listing`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  return { status: r.status, data };
}
const env = loadEnv();
const token = await adminAccessToken(env);
const mode = process.argv[2];
if (mode === "safeact") {
  const body = JSON.parse(readFileSync(process.argv[3], "utf8"));
  const r = await fetch(`${env.SUPABASE_URL}/functions/v1/brain-safe-act`, { method: "POST", headers: { Authorization: `Bearer ${token}`, apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  console.log(r.status, JSON.stringify(j));
  if (process.argv[4]) writeFileSync(process.argv[4], JSON.stringify({ at: new Date().toISOString(), request: body, status: r.status, response: j }, null, 2));
  process.exit(0);
}
if (mode === "ads") {
  const body = JSON.parse(/\.json$/i.test(process.argv[3]) ? readFileSync(process.argv[3], "utf8") : process.argv[3]);
  const r = await fetch(`${env.SUPABASE_URL}/functions/v1/ebay-manage-ads`, { method: "POST", headers: { Authorization: `Bearer ${token}`, apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  console.log(r.status, JSON.stringify(j, null, 1));
  if (process.argv[4]) writeFileSync(process.argv[4], JSON.stringify({ body, status: r.status, data: j }, null, 2));
  process.exit(0);
}
if (mode === "tax") {
  const r = await fetch(`${env.SUPABASE_URL}/functions/v1/ebay-taxonomy`, { method: "POST", headers: { Authorization: `Bearer ${token}`, apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ action: "get_aspects", categoryId: process.argv[3] }) });
  const j = await r.json().catch(() => ({}));
  writeFileSync(process.argv[4], JSON.stringify(j, null, 2));
  console.log(r.status, JSON.stringify(j).slice(0, 200));
  process.exit(0);
}
if (mode === "readsku") {
  const out = {};
  for (const sku of process.argv[3].split(",")) out[sku] = { item: (await call(env, token, { action: "get_item", sku })).data, offers: (await call(env, token, { action: "get_offers", sku })).data };
  writeFileSync(process.argv[4], JSON.stringify({ takenAt: new Date().toISOString(), ...out }, null, 2));
  console.log("wrote", process.argv[4]);
  process.exit(0);
}
if (mode === "read") {
  const out = {};
  for (const sku of ["KK-0067", "KK-0069"]) {
    out[sku] = { item: (await call(env, token, { action: "get_item", sku })).data, offers: (await call(env, token, { action: "get_offers", sku })).data };
  }
  writeFileSync(process.argv[3], JSON.stringify({ takenAt: new Date().toISOString(), ...out }, null, 2));
  console.log("wrote", process.argv[3]);
} else if (mode === "write") {
  const plan = JSON.parse(readFileSync(process.argv[3], "utf8"));
  const results = [];
  for (const step of plan.steps) { const r = await call(env, token, step); results.push({ action: step.action, ...r }); console.log(step.action, r.status, JSON.stringify(r.data).slice(0, 600)); if (!(r.data && r.data.success)) { if (plan.stopOnFail) break; } }
  writeFileSync(process.argv[3].replace(/\.json$/, ".result.json"), JSON.stringify(results, null, 2));
}






