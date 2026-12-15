#!/usr/bin/env node
// KK Brain plan 34 phase 2 -- CTA views + test table self-test.
// Run: node scripts/brain/34-cta-ab-rotation-p2-selftest.mjs
// Pure: reads the three 20270221 migrations as text. No network, no DB. Not applied.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MIG = join(ROOT, "supabase", "migrations");
const rd = (f) => readFileSync(join(MIG, f), "utf8").replace(/\r\n/g, "\n");
const WEEK = rd("20270221_v_brain_cta_weekly.sql");
const PUR = rd("20270221b_v_brain_cta_purchases.sql");
const TEST = rd("20270221c_brain_cta_tests.sql");
const code = (s) => s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").toLowerCase();
const noComment = (s) => code(s).split("\n").filter((l) => !/^(comment on|')/.test(l.trim())).join("\n");

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
function balanced(s) { let d = 0; for (const c of code(s)) { if (c === "(") d++; if (c === ")") d--; if (d < 0) return false; } return d === 0; }

for (const [n, s, v] of [["weekly", WEEK, "v_brain_cta_weekly"], ["purchases", PUR, "v_brain_cta_purchases"]]) {
  check(n + " view name", () => code(s).includes("create or replace view public." + v));
  check(n + " security_invoker", () => /with \(security_invoker = true\)/.test(code(s)));
  check(n + " revokes anon/public", () => code(s).includes("revoke all on public." + v + " from public, anon"));
  check(n + " grants authenticated select", () => code(s).includes("grant select on public." + v + " to authenticated"));
  check(n + " admin/service gate", () => code(s).includes("coalesce(public.is_admin(), false) or auth.role() = 'service_role'"));
}
check("weekly reads prints + scans", () => code(WEEK).includes("from public.cta_label_prints") && code(WEEK).includes("from public.cta_label_scans"));
check("weekly groups by iso week + label_type", () => code(WEEK).includes("date_trunc('week'") && code(WEEK).includes("label_type"));
check("weekly channel_cta = direct15", () => code(WEEK).includes("when 'channel_cta' then 'direct15'"));
check("weekly hides token/ip/ua/session", () => !/ip_hash|user_agent|session_id|kk_order_id|referrer/.test(noComment(WEEK)) && !/select[^;]*\bs\.token\b\s+as/.test(noComment(WEEK)));
check("purchases reads orders_raw coupon_code_used", () => code(PUR).includes("from public.orders_raw") && code(PUR).includes("coupon_code_used"));
check("purchases excludes THANKS-", () => code(PUR).includes("not like 'thanks-%'"));
check("purchases case-insensitive direct15", () => code(PUR).includes("upper(btrim(o.coupon_code_used)) = 'direct15'"));
check("purchases no PII", () => !/email|phone|first_name|last_name|street|zip|stripe_customer|stripe_checkout|kk_order_id/.test(noComment(PUR)));
check("table name + RLS", () => code(TEST).includes("create table if not exists public.brain_cta_tests") && code(TEST).includes("alter table public.brain_cta_tests enable row level security"));
check("levers offer/insert_copy/qr_placement", () => code(TEST).includes("lever in ('offer', 'insert_copy', 'qr_placement')"));
check("one open row index", () => /create unique index if not exists brain_cta_tests_one_open\s+on public\.brain_cta_tests \(\(true\)\) where status in \('proposed', 'active'\)/.test(code(TEST)));
check("outcome keep/revert/inconclusive", () => code(TEST).includes("outcome in ('keep', 'revert', 'inconclusive')"));
check("window_days default 28", () => /window_days\s+integer not null default 28/.test(code(TEST)));
check("control defaults direct15", () => /control_label\s+text not null default 'direct15'/.test(code(TEST)));
check("is_test column", () => /is_test\s+boolean not null default false/.test(code(TEST)));
check("admin select + service all", () => /for select to authenticated using \(coalesce\(public\.is_admin\(\), false\)\)/.test(code(TEST)) && /for all to service_role/.test(code(TEST)));
check("table revokes anon/public", () => code(TEST).includes("revoke all on table public.brain_cta_tests from public, anon, authenticated"));
for (const [n, s] of [["weekly", WEEK], ["purchases", PUR], ["tests", TEST]]) {
  check(n + ": parens balanced", () => balanced(s));
  check(n + ": no promotions write", () => !/(insert\s+into|update|delete\s+from|alter\s+table)\s+(public\.)?promotions/.test(code(s)));
  check(n + ": no label_type check change", () => !/alter\s+table\s+(public\.)?cta_label_(prints|links|scans)/.test(code(s)));
  check(n + ": no brain_experiments insert", () => !/insert\s+into\s+(public\.)?brain_experiments/.test(code(s)));
  check(n + ": no drop table / truncate", () => !/drop\s+table|truncate/.test(code(s)));
}

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
