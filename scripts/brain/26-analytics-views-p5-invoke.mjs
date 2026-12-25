import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
for (const f of [".env", ".env.local"]) { let txt=""; try { txt = readFileSync(join(ROOT, f), "utf8"); } catch { continue; }
  for (const line of txt.split(/\r?\n/)) { const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/); if (!m) continue;
    const val = m[2].replace(/^["']|["']$/g, "").trim(); if (val && (!process.env[m[1]] || !String(process.env[m[1]]).trim())) process.env[m[1]] = val; } }
const { connectPgClient } = await import("../supabase/dbConnect.mjs");
/** KK Brain analytics-views phase 5: call brain-ebay-pulse analytics_compare / analytics_flag with a short-lived admin JWT.
 * Usage: node scripts/brain/26-analytics-views-p5-invoke.mjs compare | flag | flag-on | flag-off
 * Never prints tokens, keys, or emails. No marketplace calls. */
const { createClient } = await import("@supabase/supabase-js");
const env = process.env;
const action = process.argv[2] || "compare";
const body = action === "compare" ? { mode: "analytics_compare" } : action === "flag-on" ? { mode: "analytics_flag", enable: true } : action === "flag-off" ? { mode: "analytics_flag", enable: false } : { mode: "analytics_flag" };
const pg = await connectPgClient();
let anon = null, token = null; const out = { action };
try {
  const { rows: admins } = await pg.query("SELECT email FROM auth.users WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean,false)=true ORDER BY created_at LIMIT 1");
  if (!admins.length) throw new Error("no admin user");
  const svc = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: link, error: lErr } = await svc.auth.admin.generateLink({ type: "magiclink", email: admins[0].email });
  if (lErr) throw lErr;
  anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: sess, error: vErr } = await anon.auth.verifyOtp({ token_hash: link?.properties?.hashed_token, type: "magiclink" });
  if (vErr) throw vErr;
  token = sess.session.access_token;
  const r = await fetch(env.SUPABASE_URL + "/functions/v1/brain-ebay-pulse", { method: "POST",
    headers: { Authorization: "Bearer " + token, apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  out.status = r.status; out.data = await r.json().catch(() => ({}));
} catch (e) { out.error = String(e?.message || e); }
finally { try { if (anon && token) await anon.auth.signOut(); } catch {} await pg.end().catch(() => {}); }
console.log(JSON.stringify(out, null, 2));
process.exit(out.error ? 1 : 0);

