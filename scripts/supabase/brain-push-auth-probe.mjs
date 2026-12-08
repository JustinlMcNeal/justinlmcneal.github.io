#!/usr/bin/env node
/**
 * Plan 11 phase 10: send-push-notification auth probes (no live push).
 * 1) no auth -> expect 401; 2) forged unsigned {"role":"service_role"} JWT -> expect 401;
 * 3) real service-role, Stripe-shaped body with dryRun:true -> expect 200 dryRun (nothing sent).
 * Reads SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from .env/.env.local. Never prints secrets.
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
if (!base || !srk) { console.error("missing SUPABASE_URL or service role env"); process.exit(2); }
const url = base + "/functions/v1/send-push-notification";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const forged = b64({ alg: "none", typ: "JWT" }) + "." + b64({ role: "service_role", iss: "supabase" }) + ".";
const stripeBody = { target: "admin", title: "Probe (dryRun)", body: "auth probe - not sent", url: "/pages/admin/orders.html", dryRun: true };
async function probe(label, headers, expect) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(stripeBody) });
  const t = (await r.text()).slice(0, 300);
  const ok = expect(r.status, t);
  console.log((ok ? "PASS" : "FAIL") + " " + label + " -> HTTP " + r.status + " " + t);
  return ok;
}
let all = true;
all = (await probe("unauthenticated", {}, (s) => s === 401)) && all;
all = (await probe("forged unsigned service_role JWT", { authorization: "Bearer " + forged }, (s) => s === 401)) && all;
all = (await probe("real service-role Stripe-shaped dryRun", { authorization: "Bearer " + srk, apikey: srk }, (s, t) => s === 200 && t.includes('"dryRun":true'))) && all;
console.log(all ? "PUSH_AUTH_PROBES_PASSED" : "PUSH_AUTH_PROBES_FAILED");
process.exit(all ? 0 : 1);
