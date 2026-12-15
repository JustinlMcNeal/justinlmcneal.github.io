#!/usr/bin/env node
// KK Brain plan 35 phase 2 -- review views, timing module, test table self-test.
// Run: node scripts/brain/35-reviews-and-ugc-p2-selftest.mjs
// Pure: imports _shared/brainReviewTiming.ts (Node 24 type stripping) and reads the three
// 20270222 migrations as text. No network, no DB. Migrations are NOT applied.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const T = await import(pathToFileURL(join(ROOT, "supabase", "functions", "_shared", "brainReviewTiming.ts")).href);
const MIG = join(ROOT, "supabase", "migrations");
const rd = (f) => readFileSync(join(MIG, f), "utf8").replace(/\r\n/g, "\n");
const SENT = rd("20270222_v_brain_review_sentiment.sql");
const COUP = rd("20270222b_v_brain_review_coupons.sql");
const TEST = rd("20270222c_brain_review_tests.sql");
const TS_SRC = readFileSync(join(ROOT, "supabase", "functions", "_shared", "brainReviewTiming.ts"), "utf8");
const code = (s) => s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").toLowerCase();

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const D = 86400000;
const ORDER = "2026-12-01T00:00:00Z";
const at = (days) => new Date(Date.parse(ORDER) + days * D).toISOString();

// Timing module
check("defaults 7 / MTO 14", () => T.DEFAULT_DELAY_DAYS === 7 && T.DEFAULT_MTO_DELAY_DAYS === 14);
check("day 6 waits (default 7)", () => T.decideReviewTiming({ orderDate: ORDER, now: at(6) }).action === "wait");
check("day 7 sends (default 7)", () => T.decideReviewTiming({ orderDate: ORDER, now: at(7) }).action === "send");
check("MTO day 13 waits", () => T.decideReviewTiming({ orderDate: ORDER, now: at(13), isMto: true }).action === "wait");
check("MTO day 14 sends", () => T.decideReviewTiming({ orderDate: ORDER, now: at(14), isMto: true }).action === "send");
check("delay_days 10 honored", () => T.decideReviewTiming({ orderDate: ORDER, now: at(9), delayDays: 10 }).action === "wait" && T.decideReviewTiming({ orderDate: ORDER, now: at(10), delayDays: 10 }).action === "send");
check("delay_days 99 waits on day 30", () => T.decideReviewTiming({ orderDate: ORDER, now: at(30), delayDays: 99 }).action === "wait");
check("delay_days 0 sends now", () => T.decideReviewTiming({ orderDate: ORDER, now: ORDER, delayDays: 0 }).action === "send");
check("string delay parsed", () => T.decideReviewTiming({ orderDate: ORDER, now: at(4), delayDays: "3" }).action === "send");
check("bad delay falls back to default", () => [null, undefined, -1, NaN, "x", {}].every((v) => T.normalizeDelay(v, 7) === 7));
check("delay clamped to 365", () => T.normalizeDelay(5000, 7) === 365);
check("fractional delay floored", () => T.normalizeDelay(7.9, 7) === 7);
check("bad order date waits (fail closed)", () => { const d = T.decideReviewTiming({ orderDate: "nope", now: at(30) }); return d.action === "wait" && d.reason === "bad_order_date"; });
check("missing order date waits", () => T.decideReviewTiming({ orderDate: null, now: at(30) }).action === "wait");
check("date-only order_date works", () => T.decideReviewTiming({ orderDate: "2026-12-01", now: at(7) }).action === "send");
check("due_at and wait_ms", () => { const d = T.decideReviewTiming({ orderDate: ORDER, now: at(5) }); return d.due_at === at(7) && d.wait_ms === 2 * D; });
check("module is pure (no node:, no fetch, no supabase)", () => !/node:|fetch\(|createClient|Deno\./.test(TS_SRC.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n")));

// Migrations (files only, not applied)
for (const [n, s] of [["sentiment", SENT], ["coupons", COUP]]) {
  check(n + " view security_invoker", () => /with \(security_invoker = true\)/.test(code(s)));
  check(n + " revokes anon/public", () => /revoke all on public\.v_brain_review_\w+ from public, anon/.test(code(s)));
  check(n + " joins products.code", () => /p\.code = r(v)?\.product/.test(code(s)));
}
check("sentiment view name", () => code(SENT).includes("create or replace view public.v_brain_review_sentiment"));
check("coupons view name", () => code(COUP).includes("create or replace view public.v_brain_review_coupons"));
check("coupons redemption = used_at is not null", () => code(COUP).includes("rc.used_at is not null"));
check("coupons view hides codes and order ids", () => !/rc\.code\b|used_order_id|coupon_code/.test(code(COUP)));
check("test table RLS on", () => code(TEST).includes("alter table public.brain_review_tests enable row level security"));
check("test table admin select + service all", () => /for select to authenticated using \(coalesce\(public\.is_admin\(\), false\)\)/.test(code(TEST)) && /for all to service_role/.test(code(TEST)));
check("test table revokes anon/public", () => code(TEST).includes("revoke all on table public.brain_review_tests from public, anon, authenticated"));
check("test table coupon capped at 5%", () => code(TEST).includes("coupon_percent between 0 and 5"));
for (const [n, s] of [["sentiment", SENT], ["coupons", COUP], ["tests", TEST]]) {
  check(n + ": no email/phone/name/body columns", () => !/email|phone|reviewer_name|first_name|last_name|\bbody\b|review_text/.test(code(s).split("\n").filter((l) => !/^(comment on|')/.test(l.trim())).join("\n")));
  check(n + ": no brain_experiments insert", () => !/insert\s+into\s+public\.brain_experiments/.test(code(s)));
  check(n + ": no review_settings write", () => !/(update|insert into)\s+public\.review_settings/.test(code(s)));
}

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
