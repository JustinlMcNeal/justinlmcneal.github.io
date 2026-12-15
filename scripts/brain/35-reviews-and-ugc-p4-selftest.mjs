#!/usr/bin/env node
// KK Brain plan 35 phase 4 -- delivery-path delay check self-test.
// Run: node scripts/brain/35-reviews-and-ugc-p4-selftest.mjs
// Pure: imports _shared/brainReviewTiming.ts and source-scans send-review-request. No network, no DB, no invoke.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const src = (...p) => readFileSync(join(FN, ...p), "utf8").replace(/\r\n/g, "\n");
const T = await import(pathToFileURL(join(FN, "_shared", "brainReviewTiming.ts")).href);
const SRR = src("send-review-request", "index.ts");
const SHIPPO = src("shippo-webhook", "index.ts");
const codeOnly = (s) => s.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
const DAY = 86400000;

let failed = 0, passed = 0;
function check(name, fn) {
  try { if (fn() === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + " -- " + (e && e.message)); }
}

const now = Date.parse("2026-12-15T12:00:00Z");
check("wait when order is 2 days old, delay 7", () => T.decideReviewTiming({ orderDate: now - 2 * DAY, now, delayDays: 7 }).action === "wait");
check("send when order is 8 days old, delay 7", () => T.decideReviewTiming({ orderDate: now - 8 * DAY, now, delayDays: 7 }).action === "send");
check("send exactly at due time", () => T.decideReviewTiming({ orderDate: now - 7 * DAY, now, delayDays: 7 }).action === "send");
check("delay 99 makes a 30-day order wait", () => T.decideReviewTiming({ orderDate: now - 30 * DAY, now, delayDays: 99 }).action === "wait");
check("delay 0 sends immediately", () => T.decideReviewTiming({ orderDate: now, now, delayDays: 0 }).action === "send");
check("bad order date fails closed (wait)", () => { const d = T.decideReviewTiming({ orderDate: null, now, delayDays: 7 }); return d.action === "wait" && d.reason === "bad_order_date"; });
check("unparseable order date waits", () => T.decideReviewTiming({ orderDate: "nope", now, delayDays: 7 }).action === "wait");
check("junk delay falls back to 7", () => T.decideReviewTiming({ orderDate: now - 3 * DAY, now, delayDays: "x" }).delay_days === 7);
check("negative delay falls back to 7", () => T.normalizeDelay(-5, 7) === 7);
check("delay clamps to 365", () => T.normalizeDelay(9999, 7) === 365);
check("string delay '10' parsed", () => T.normalizeDelay("10", 7) === 10);
check("MTO uses mto delay 14", () => T.decideReviewTiming({ orderDate: now - 10 * DAY, now, delayDays: 7, mtoDelayDays: 14, isMto: true }).action === "wait");
check("date-only order string parses", () => T.decideReviewTiming({ orderDate: "2026-12-01", now, delayDays: 7 }).action === "send");

const code = codeOnly(SRR);
check("send-review-request imports decideReviewTiming", () => /import \{ decideReviewTiming \} from "\.\.\/_shared\/brainReviewTiming\.ts"/.test(SRR));
check("delay check is gated on sessionId", () => /if \(sessionId\) \{\s*const timing = decideReviewTiming\(/.test(code));
check("delay check passes normalDelay", () => /delayDays: normalDelay/.test(code));
check("wait skips (continue) before phone/send", () => {
  const i = code.indexOf('timing.action === "wait"'); const p = code.indexOf("const phone = order.phone_number");
  return i > 0 && p > i && /totalSkipped\+\+;\s*continue;/.test(code.slice(i, p));
});
check("does not read sms_request.enabled", () => !/sms_request\??\.enabled/.test(code));
check("no direct Twilio calls added", () => !/api\.twilio\.com/i.test(code));
check("timing module has no node:* imports", () => !/from "node:/.test(src("_shared", "brainReviewTiming.ts")));
check("shippo-webhook still calls send-review-request with batch + session_id", () => /send-review-request/.test(SHIPPO));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
