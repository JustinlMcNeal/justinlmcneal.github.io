#!/usr/bin/env node
// brain/19-new-item-sourcing phase 6 self-test (Node 24). Source scan of brain-ebay-pulse trial modes.
// Does NOT import brain-ebay-pulse/index.ts (Deno + URL imports). Runs the pure policy module natively.
import { readFileSync, readdirSync, statSync } from "fs";
import { join, dirname, resolve } from "path";
import { fileURLToPath, pathToFileURL } from "url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const pulsePath = join(root, "supabase", "functions", "brain-ebay-pulse", "index.ts");
const src = readFileSync(pulsePath, "utf8");
let fails = 0;
const ok = (cond, msg) => { if (cond) console.log("PASS " + msg); else { fails++; console.log("FAIL " + msg); } };

// 1. Mode union keeps existing modes and adds the trial ones.
const unionLine = (src.match(/type Mode = [^;]+;/) || [""])[0];
for (const m of ["preview", "send", "store", "score", "evaluate", "heartbeat", "chat", "support", "restock"]) {
  ok(unionLine.includes('"' + m + '"'), "Mode union keeps " + m);
}
ok(/SiteActMode \| TrialMode/.test(unionLine), "Mode union includes TrialMode");
for (const m of ["trial_preview", "trial_save", "trial_reject"]) {
  ok(new RegExp('type TrialMode = [^;]*"' + m + '"').test(src), "TrialMode has " + m);
}
ok(/: isTrialMode\(body\?\.mode\)\s*\?\s*body\.mode/.test(src), "body parse maps trial modes");

// 2. Branch before runAllSensors inside Deno.serve.
const serveAt = src.indexOf("Deno.serve(");
const branchAt = src.indexOf("if (isTrialMode(mode))", serveAt);
const sensorsAt = src.indexOf("await runAllSensors(", serveAt);
ok(serveAt > 0 && branchAt > serveAt, "trial branch inside Deno.serve");
ok(sensorsAt > 0 && branchAt < sensorsAt, "trial branch is before runAllSensors");
const supportAt = src.indexOf('if (mode === "support")', serveAt);
ok(supportAt > 0 && branchAt < supportAt, "trial branch is before support/chat/heavy modes");

// 3. Trial block scan.
const bStart = src.indexOf("// BEGIN brain/19-new-item-sourcing phase 6");
const bEnd = src.indexOf("// END brain/19-new-item-sourcing phase 6");
ok(bStart > 0 && bEnd > bStart, "trial block markers present");
const block = src.slice(bStart, bEnd);
const code = block.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n");
const banned = [
  [/\bfetch\s*\(/, "fetch("], [/https?:\/\//, "URL literal"], [/getAccessToken/, "eBay token"],
  [/sendPulseEmail|sendActionDigest|functions\.invoke|send-push/, "email/push/invoke"],
  [/brain_experiments/, "experiment row"], [/\.delete\s*\(/, "DELETE"], [/trial_sku/, "trial_sku alias"],
  [/loadEbayDoNotListProductIds|isEbayDoNotListProduct/, "fail-open do-not-list helper"],
  [/\b(14|21)\b/, "hardcoded 14/21"], [/runAllSensors/, "sensors in trial block"],
  [/1688\.com|alibaba\.com|aliexpress\.com|apify/i, "supplier/Apify call"],
];
for (const [re, label] of banned) ok(!re.test(code), "trial block has no " + label);
ok(/acts_enabled !== true/.test(code) && /settings_unreadable/.test(code), "save fails closed on settings / acts_enabled");
ok(/lever: "supplier"/.test(code), "decision lever is supplier");
ok(/status: "proposed"/.test(code) && /usage_class: "light"/.test(code), "decision proposed + light");
ok(/"dismissed"/.test(code) && /=== "proposed"/.test(code), "reject moves decision only proposed -> dismissed");
ok(/status: "rejected"/.test(code), "reject sets candidate rejected (update, row kept)");
ok(/ebay_do_not_list === false/.test(code), "eBay requires direct read ebay_do_not_list === false");
ok(/from\("products"\)/.test(code), "direct products read");
ok(/mode === "trial_preview"[\s\S]{0,200}written: 0/.test(code), "preview returns written 0");
const previewIdx = code.indexOf('mode === "trial_preview"');
const firstWrite = code.search(/\.insert\(|insertDecision\(|\.update\(/);
ok(previewIdx > 0 && (firstWrite < 0 || firstWrite > previewIdx) || /trial_reject/.test(code.slice(0, firstWrite)), "no write before the preview return (except reject branch)");
ok(/isCron\) return refuse\(403/.test(code), "cron refused");
ok(/brainTrialMath\.ts/.test(src) && /brainTrialPolicy\.ts/.test(src), "imports trial math + policy modules");

// 4. No node: imports anywhere under supabase/functions.
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const nodeImp = walk(join(root, "supabase", "functions")).filter((p) => /\.(ts|js|mjs)$/.test(p))
  .filter((p) => /from\s+["']node:|import\(\s*["']node:|require\(\s*["']node:/.test(readFileSync(p, "utf8")));
ok(nodeImp.length === 0, "no node: imports under supabase/functions" + (nodeImp.length ? " (" + nodeImp.join(", ") + ")" : ""));

// 5. Pure policy behavior the save relies on.
const pol = await import(pathToFileURL(join(root, "supabase", "functions", "_shared", "brainTrialPolicy.ts")).href);
const cand = { working_name: "Plain enamel pin", channel_wanted: "ebay", product_code: "KK-0999" };
ok(pol.evaluateTrialCandidate(cand, { error: "boom" }).channel_fit.channel === "site", "lookup error => site");
ok(pol.evaluateTrialCandidate(cand, null).channel_fit.channel === "site", "no read => site");
ok(pol.evaluateTrialCandidate(cand, { row: { code: "KK-0999", name: "Pin", ebay_do_not_list: null } }).channel_fit.channel === "site", "null flag => site");
ok(pol.evaluateTrialCandidate(cand, { row: { code: "KK-0999", name: "Pin", ebay_do_not_list: false } }).channel_fit.channel === "ebay", "false flag => ebay");
ok(pol.evaluateTrialCandidate({ ...cand, product_code: "KK-0025" }, { row: { code: "KK-0025", name: "x", ebay_do_not_list: false } }).channel_fit.channel === "site", "do-not-list code => site");

const math = await import(pathToFileURL(join(root, "supabase", "functions", "_shared", "brainTrialMath.ts")).href);
const mr = math.trialLandedMath({ unitCny: 5, unitWeightG: 40, sellUsd: 12 });
ok(mr.ok === true && typeof mr.trialCostUsd === "number", "math module returns trialCostUsd");

console.log(fails === 0 ? "P6_SELFTEST_PASSED" : "P6_SELFTEST_FAILED (" + fails + ")");
process.exit(fails === 0 ? 0 : 1);
