#!/usr/bin/env node
// KK Brain plan 35 phase 3 -- score why.review_sentiment + low-rating quality bell self-test.
// Run: node scripts/brain/35-reviews-and-ugc-p3-selftest.mjs
// Pure: imports _shared/brainReviewQuality.ts (Node 24 type stripping) with a fake Supabase client, and
// source-scans the pulse / score / bell files. No network, no DB, nothing deployed or invoked.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const src = (...p) => readFileSync(join(FN, ...p), "utf8").replace(/\r\n/g, "\n");
const Q = await import(pathToFileURL(join(FN, "_shared", "brainReviewQuality.ts")).href);
const MOD = src("_shared", "brainReviewQuality.ts");
const IDX = src("brain-ebay-pulse", "index.ts");
const CORE = src("_shared", "brainLogCore.ts");
const UTILS = src("_shared", "brainPulseUtils.ts");
const SCORE = src("_shared", "brainScore.ts");
const SCORE_CORE = src("_shared", "brainScoreCore.ts");
const codeOnly = (s) => s.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");

let failed = 0, passed = 0;
async function check(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

function fakeSb({ sent = [], sentErr = null } = {}) {
  const log = { bells: [], tables: [] };
  const keys = new Set();
  return {
    log,
    from(t) {
      log.tables.push(t);
      if (t === "v_brain_review_sentiment") {
        const res = { data: sentErr ? null : sent, error: sentErr };
        const b = { select() { return b; }, limit() { return b; }, then(ok, ko) { return Promise.resolve(res).then(ok, ko); } };
        return b;
      }
      if (t === "brain_notifications") {
        return { upsert(row) {
          const fresh = !keys.has(row.dedupe_key);
          if (fresh) { keys.add(row.dedupe_key); log.bells.push(row); }
          return { select() { return Promise.resolve({ data: fresh ? [{ dedupe_key: row.dedupe_key }] : [], error: null }); } };
        } };
      }
      throw new Error("unexpected table " + t);
    },
  };
}
function fakeDeps() {
  const rows = [];
  const byKey = new Map();
  return { rows, insertDecision: async (_sb, row) => {
    if (byKey.has(row.dedupe_key)) return { id: byKey.get(row.dedupe_key), created: false };
    const id = "dec-" + (rows.length + 1); rows.push(row); byKey.set(row.dedupe_key, id); return { id, created: true };
  } };
}
const LOW = { product_code: "KK-0101", reviews_total: 4, avg_rating: 2.75, low_count: 2, low_count_90d: 2, sentiment: "low", last_low_at: "2026-12-10T00:00:00Z" };
const OK = { product_code: "KK-0102", reviews_total: 3, avg_rating: 4.67, low_count: 0, low_count_90d: 0, sentiment: "good" };
const OLD = { product_code: "KK-0103", reviews_total: 2, avg_rating: 3, low_count: 1, low_count_90d: 0, sentiment: "mixed" };
const DAY = "2026-12-15";

// Pure helpers
await check("dedupe key YYYY-MM-DD:<sku>:review-quality", () => Q.reviewQualityDedupeKey(DAY, "KK-0101") === "2026-12-15:KK-0101:review-quality");
await check("ET date helper", () => Q.reviewEtDate(new Date("2026-12-15T03:00:00Z")) === "2026-12-14");
await check("theme quality, lever supplier", () => Q.REVIEW_QUALITY_THEME === "quality" && Q.REVIEW_QUALITY_LEVER === "supplier");
await check("low list = rating <= 2 in 90d only", () => { const l = Q.lowRatingSkus([OK, LOW, OLD]); return l.length === 1 && l[0].product_code === "KK-0101"; });
await check("bell text says stop restock + better supplier", () => {
  const b = Q.reviewQualityRows(LOW, DAY).bell;
  return /stop restock/i.test(b.title + b.propose) && /better supplier/i.test(b.propose) && b.theme === "quality" && b.payload.propose_only === true;
});
await check("decision is proposed/light/supplier with same dedupe key", () => {
  const { bell, decision } = Q.reviewQualityRows(LOW, DAY);
  return decision.status === "proposed" && decision.usage_class === "light" && decision.lever === "supplier" && decision.dedupe_key === bell.dedupe_key;
});
await check("bell row has no PII fields", () => !/email|phone|reviewer_name/i.test(JSON.stringify(Q.reviewQualityRows(LOW, DAY))));

// Score annotation
await check("annotate sets why.review_sentiment, null when no reviews", () => {
  const rows = [{ sku: "KK-0101", why: {}, score: 50 }, { sku: "KK-9999", why: {}, score: 60 }];
  const r = Q.annotateReviewSentiment(rows, [LOW, OK]);
  return r.available && r.annotated === 1 && rows[0].why.review_sentiment.sentiment === "low" && rows[0].why.review_sentiment.avg_rating === 2.75 &&
    rows[1].why.review_sentiment === null && rows[0].score === 50 && rows[1].score === 60;
});
await check("annotate fails open when view missing (null)", () => {
  const rows = [{ sku: "KK-0101", why: { a: 1 } }];
  const r = Q.annotateReviewSentiment(rows, null);
  return !r.available && rows[0].why.review_sentiment === null && rows[0].why.a === 1;
});
await check("load fails open on read error", async () => (await Q.loadReviewSentiment(fakeSb({ sentErr: { message: "relation does not exist" } }))).rows === null);

// review_quality runner
await check("no low rating => zero writes", async () => {
  const sb = fakeSb({ sent: [OK, OLD] }); const d = fakeDeps();
  const r = await Q.runReviewQuality(sb, { dryRun: false, today: DAY }, d);
  return r.http === 200 && r.body.written === 0 && d.rows.length === 0 && sb.log.bells.length === 0;
});
await check("dry_run => zero writes", async () => {
  const sb = fakeSb({ sent: [LOW] }); const d = fakeDeps();
  const r = await Q.runReviewQuality(sb, { dryRun: true, today: DAY }, d);
  return r.body.written === 0 && d.rows.length === 0 && sb.log.bells.length === 0 && r.body.proposed.length === 1;
});
await check("one low SKU => one decision then one bell with decision_id", async () => {
  const sb = fakeSb({ sent: [LOW, OK] }); const d = fakeDeps();
  const r = await Q.runReviewQuality(sb, { dryRun: false, today: DAY }, d);
  const b = sb.log.bells[0];
  return r.body.ok && r.body.written === 1 && d.rows.length === 1 && sb.log.bells.length === 1 && b.decision_id === "dec-1" &&
    b.dedupe_key === "2026-12-15:KK-0101:review-quality" && b.theme === "quality";
});
await check("same-day re-run writes zero new rows", async () => {
  const sb = fakeSb({ sent: [LOW] }); const d = fakeDeps();
  await Q.runReviewQuality(sb, { dryRun: false, today: DAY }, d);
  const r2 = await Q.runReviewQuality(sb, { dryRun: false, today: DAY }, d);
  return r2.body.written === 0 && d.rows.length === 1 && sb.log.bells.length === 1;
});
await check("decision failure => no bell (no null decision_id)", async () => {
  const sb = fakeSb({ sent: [LOW] });
  const r = await Q.runReviewQuality(sb, { dryRun: false, today: DAY }, { insertDecision: async () => { throw new Error("boom"); } });
  return sb.log.bells.length === 0 && r.body.ok === false;
});
await check("runner touches only the view and brain_notifications", async () => {
  const sb = fakeSb({ sent: [LOW] }); await Q.runReviewQuality(sb, { dryRun: false, today: DAY }, fakeDeps());
  return sb.log.tables.every((t) => t === "v_brain_review_sentiment" || t === "brain_notifications");
});

// Source scans
const m = codeOnly(MOD);
await check("module: no node: / URL imports, no Deno", () => !/from\s+["'](node:|https?:)/.test(MOD) && !/\bDeno\./.test(m));
await check("module: no listing end / stock / SMS / marketplace / experiments", () =>
  !/ebay-manage-listing|end_listing|endListing|twilio|sms_sends|send-review-request|brain_experiments|windowFor|transitionDecision|\.delete\(|\.update\(|quantity|fetch\(/i.test(m));
await check("bell theme union has quality", () => /\|\s*"quality"/.test(UTILS));
await check("THEME_LEVERS.quality -> supplier", () => /\bquality:\s*"supplier"/.test(CORE));
await check("pulse Mode union + parser have review_quality", () => /type Mode = [^;]*"review_quality"/.test(IDX) && /body\?\.mode === "review_quality"\s*\n\s*\? "review_quality"/.test(IDX));
await check("review_quality dispatches before runAllSensors", () => {
  const a = IDX.indexOf('if (mode === "review_quality")'); const b = IDX.indexOf("items = await runAllSensors(");
  return a > 0 && b > a;
});
await check("plan 32 season + plan 44 traffic modes intact", () =>
  IDX.includes('if (mode === "season_scan")') && IDX.includes('if (mode === "season_upsert")') && IDX.includes('if (mode === "traffic_import")') && IDX.includes("runTrafficImport("));
await check("score annotates inside runSkuScore (fail open)", () => /annotateReviewSentiment\(rows, \(await loadReviewSentiment\(sb\)\)\.rows\)/.test(SCORE));
await check("no weight / COEFFICIENTS_VERSION change (score core untouched by plan 35)", () =>
  SCORE_CORE.includes('COEFFICIENTS_VERSION = "2026-12-v3"') && !/brainReviewQuality/.test(SCORE_CORE) && /reserved = \{ review_sentiment: null,/.test(SCORE_CORE));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
