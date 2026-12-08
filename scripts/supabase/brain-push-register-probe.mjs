#!/usr/bin/env node
/**
 * Plan 11 follow-up: register_admin_device auth probes (no push is ever sent; no row is written).
 * 1) no auth -> 401; 2) anon key as bearer (not a user session) -> 401; 3) real service-role bearer -> 403
 * (service_role is not an admin user session, so the register mode refuses). Never prints secrets.
 * Reads SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from .env/.env.local; anon key is the public one in js/shared/pwa.js.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
for (const name of [".env", ".env.local"]) {
  let txt = ""; try { txt = readFileSync(join(ROOT, name), "utf8"); } catch { continue; }
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
  }
}
const base = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const srk = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const anon = (readFileSync(join(ROOT, "js/shared/pwa.js"), "utf8").match(/SUPABASE_ANON_KEY\s*=\s*'([^']+)'/) || [])[1] || "";
if (!base || !srk || !anon) { console.error("missing SUPABASE_URL, service role env, or anon key"); process.exit(2); }
const url = base + "/functions/v1/send-push-notification";
const body = {
  mode: "register_admin_device",
  subscription: { endpoint: "https://example.invalid/push/probe-not-a-real-endpoint", keys: { p256dh: "probe-p256dh-key-not-real-0000", auth: "probe-auth-0000" } },
};
async function probe(label, headers, want) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  const t = (await r.text()).slice(0, 200);
  const ok = r.status === want;
  console.log((ok ? "PASS" : "FAIL") + " " + label + " -> HTTP " + r.status + " " + t);
  return ok;
}
let all = true;
all = (await probe("unauthenticated", {}, 401)) && all;
all = (await probe("anon key as bearer", { authorization: "Bearer " + anon, apikey: anon }, 401)) && all;
all = (await probe("service-role bearer (not an admin session)", { authorization: "Bearer " + srk, apikey: srk }, 403)) && all;
console.log(all ? "REGISTER_PROBES_PASSED" : "REGISTER_PROBES_FAILED");
process.exit(all ? 0 : 1);
