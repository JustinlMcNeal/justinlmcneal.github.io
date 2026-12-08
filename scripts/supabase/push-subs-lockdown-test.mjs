#!/usr/bin/env node
/**
 * push_subscriptions lockdown tests (live, anon key as a normal client). Never sends a push. Never prints secrets.
 * Uses only test endpoints under https://example.invalid/push/lockdown-test- and deletes them via service role after.
 * Reads SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from .env/.env.local; anon key = public key in js/shared/pwa.js.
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
if (!base || !srk || !anon) { console.error("missing env or anon key"); process.exit(2); }
const rest = base + "/rest/v1/push_subscriptions";
const fn = base + "/functions/v1/send-push-notification";
const P = "https://example.invalid/push/lockdown-test-";
const KEYS = { p256dh: "lockdown-test-p256dh-key-0000000000", auth: "lockdown-test-auth-000" };
const h = (key, extra = {}) => ({ "content-type": "application/json", apikey: key, authorization: "Bearer " + key, ...extra });
const results = [];
function rec(name, pass, detail) { results.push(pass); console.log((pass ? "PASS" : "FAIL") + " " + name + " -> " + detail); }
async function call(url, method, key, body, extra) {
  const r = await fetch(url, { method, headers: h(key, extra), body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text();
  return { status: r.status, text: t.slice(0, 220) };
}
const svcRows = async (ep) => JSON.parse((await call(rest + "?endpoint=eq." + encodeURIComponent(ep) + "&select=endpoint,is_admin,is_active,keys_p256dh", "GET", srk)).text || "[]");

// 1 anon insert is_admin=true
let r = await call(rest, "POST", anon, { endpoint: P + "insert-admin", is_admin: true });
let rows = await svcRows(P + "insert-admin");
rec("anon REST insert with is_admin=true rejected or forced false", (r.status >= 400 && rows.length === 0) || (rows.length === 1 && rows[0].is_admin === false), "HTTP " + r.status + " " + r.text + " rows=" + rows.length + " is_admin=" + rows[0]?.is_admin);

// 2 normal customer opt-in insert (old direct REST path, is_admin omitted)
r = await call(rest, "POST", anon, { endpoint: P + "customer", keys_p256dh: KEYS.p256dh, keys_auth: KEYS.auth, is_active: true });
rows = await svcRows(P + "customer");
rec("anon REST customer opt-in insert succeeds as non-admin", (r.status === 201 || r.status === 200) && rows.length === 1 && rows[0].is_admin === false, "HTTP " + r.status + " " + r.text + " rows=" + JSON.stringify(rows.map(x => ({ is_admin: x.is_admin, is_active: x.is_active }))));

// 3 anon update setting is_admin
r = await call(rest + "?endpoint=eq." + encodeURIComponent(P + "customer"), "PATCH", anon, { is_admin: true }, { Prefer: "return=representation" });
rows = await svcRows(P + "customer");
rec("anon REST update setting is_admin=true blocked", (r.status === 401 || r.status === 403 || r.status === 404) && rows[0]?.is_admin === false, "HTTP " + r.status + " " + r.text + " is_admin=" + rows[0]?.is_admin);

// 4 anon select
r = await call(rest + "?select=endpoint,keys_p256dh,keys_auth", "GET", anon);
rec("anon REST select blocked or empty", r.status === 401 || r.status === 403 || r.text.trim() === "[]", "HTTP " + r.status + " " + r.text);

// 5 anon delete
r = await call(rest + "?endpoint=eq." + encodeURIComponent(P + "customer"), "DELETE", anon);
rows = await svcRows(P + "customer");
rec("anon REST delete blocked", (r.status === 401 || r.status === 403 || r.status === 404) && rows.length === 1, "HTTP " + r.status + " " + r.text + " rows=" + rows.length);

// 6 function upsert_subscription with anon key (new pwa.js opt-in)
r = await call(fn, "POST", anon, { mode: "upsert_subscription", subscription: { endpoint: P + "fn", keys: KEYS } });
rows = await svcRows(P + "fn");
rec("fn upsert_subscription (anon) creates non-admin row", r.status === 200 && rows.length === 1 && rows[0].is_admin === false && rows[0].is_active === true, "HTTP " + r.status + " " + r.text);

// 7 upsert trying to smuggle is_admin
r = await call(fn, "POST", anon, { mode: "upsert_subscription", is_admin: true, subscription: { endpoint: P + "fn-smuggle", is_admin: true, keys: KEYS } });
rows = await svcRows(P + "fn-smuggle");
rec("fn upsert_subscription ignores is_admin in body", r.status === 200 && rows.length === 1 && rows[0].is_admin === false, "HTTP " + r.status + " is_admin=" + rows[0]?.is_admin);

// 8 refresh: deactivate via unsubscribe then upsert re-activates, keys refreshed
r = await call(fn, "POST", anon, { mode: "unsubscribe", endpoint: P + "fn" });
rows = await svcRows(P + "fn");
rec("fn unsubscribe (anon) sets is_active=false", r.status === 200 && rows[0]?.is_active === false, "HTTP " + r.status + " " + r.text + " is_active=" + rows[0]?.is_active);
r = await call(fn, "POST", anon, { mode: "upsert_subscription", subscription: { endpoint: P + "fn", keys: { p256dh: KEYS.p256dh + "-refreshed", auth: KEYS.auth } } });
rows = await svcRows(P + "fn");
rec("fn upsert_subscription refresh reactivates + updates keys", r.status === 200 && rows[0]?.is_active === true && String(rows[0]?.keys_p256dh).endsWith("-refreshed") && rows[0]?.is_admin === false, "HTTP " + r.status + " " + r.text);

// 9 send modes still require auth
r = await call(fn, "POST", anon, { title: "lockdown probe", body: "not sent", target: "admin", dryRun: true });
rec("fn send with anon bearer still 401", r.status === 401, "HTTP " + r.status + " " + r.text);
r = await call(fn, "POST", anon, { mode: "register_admin_device", subscription: { endpoint: P + "reg", keys: KEYS } });
rows = await svcRows(P + "reg");
rec("fn register_admin_device with anon bearer still 401", r.status === 401 && rows.length === 0, "HTTP " + r.status + " " + r.text);

// cleanup test rows via service role
const del = await call(rest + "?endpoint=like." + encodeURIComponent(P + "*"), "DELETE", srk);
const left = JSON.parse((await call(rest + "?endpoint=like." + encodeURIComponent(P + "*") + "&select=id", "GET", srk)).text || "[]");
console.log("cleanup: HTTP " + del.status + " " + " remaining_test_rows=" + left.length);
console.log(results.every(Boolean) && left.length === 0 ? "LOCKDOWN_TESTS_PASSED" : "LOCKDOWN_TESTS_FAILED");