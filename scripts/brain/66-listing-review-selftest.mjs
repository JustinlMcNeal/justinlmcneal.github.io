#!/usr/bin/env node
// KK Brain plan 66 listing diagnosis -- phase 7 selftest (pulse mode listing_review).
// Module: supabase/functions/_shared/listingReviewMode.ts. Fake rows + fake writer only.
// No network, eBay, model, or DB. Run: node scripts/brain/66-listing-review-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MOD_PATH = join(ROOT, "supabase", "functions", "_shared", "listingReviewMode.ts");
const SRC = readFileSync(MOD_PATH, "utf8");
const PULSE = readFileSync(join(ROOT, "supabase", "functions", "brain-ebay-pulse", "index.ts"), "utf8");
const M = await import(pathToFileURL(MOD_PATH).href);

let failed = 0, passed = 0;
const out = [];
async function check(name, fn) {
  try { if ((await fn()) === false) throw new Error("assertion false"); passed++; out.push("ok   " + name); }
  catch (e) { failed++; out.push("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };

const NOW = new Date("2026-12-20T08:40:00Z"); // 3:40 AM ET
const DAY = "2026-12-20";
const row = (id, sku, cause, lever, rank, ev = {}) => ({ id, diag_date: DAY, ebay_listing_id: "L" + id, sku, cause, lever, rank, review_status: "pending", evidence: ev });
const ROWS = () => [
  row("1", "KK-1001", "low_ctr", "photos", 1),
  row("2", "KK-1002", "under_floor", "price", 2),
  row("3", "KK-1003", "low_impressions", "title", 3, { family_frozen_levers: ["ads"] }),
  row("4", "KK-1004", "healthy", null, 4),
];
function harness({ rows = ROWS(), ctx = { away_mode: false, kk_listings_enabled: false }, failWrite = false } = {}) {
  const writes = [];
  const listingCalls = [];
  const io = {
    async loadDiagnoses(d) { eq(d, DAY, "diag_date"); return rows; },
    async loadContext() { return ctx; },
    async writeReviews(u) { if (failWrite) throw new Error("boom"); writes.push(...u); return u.length; },
    // A listing write hook that must never be called.
    listingWrite() { listingCalls.push(1); },
  };
  return { io, writes, listingCalls };
}
const by = (ws, sku) => ws.find((w) => w.sku === sku);

await check("smojo review: no KK Listings -> reviewer smojo, all pending rows confirmed, levers kept", async () => {
  const h = harness();
  const res = await M.runListingReview(h.io, { dryRun: false, now: NOW, usagePct: 40 });
  eq(res.http, 200); eq(res.body.ok, true); eq(res.body.reviewer, "smojo"); eq(res.body.status, "reviewed");
  eq(h.writes.length, 4); eq(res.body.written, 4);
  for (const w of h.writes) { eq(w.reviewed_by, "smojo"); eq(w.review_status, "confirmed"); eq(w.reviewed_lever, null); eq(w.reviewed_rank, null); if (!w.reviewed_at) throw new Error("reviewed_at"); }
  eq(res.body.marketplace_writes, 0); eq(res.body.listing_writes, 0); eq(h.listingCalls.length, 0);
});

await check("agent lever change with data reason -> changed, reviewed_lever + reason stored", async () => {
  const h = harness({ ctx: { away_mode: false, kk_listings_enabled: true } });
  const res = await M.runListingReview(h.io, { dryRun: false, now: NOW, usagePct: 20,
    review: { lever_changes: [{ sku: "KK-1001", lever: "title", reason: "CTR 0.4% vs cohort 1.3%; photos refreshed 9d ago" }] } });
  eq(res.body.reviewer, "kk_listings");
  const w = by(h.writes, "KK-1001");
  eq(w.review_status, "changed"); eq(w.reviewed_by, "kk_listings"); eq(w.reviewed_lever, "title");
  if (!/CTR 0\.4%/.test(w.review_reason)) throw new Error("reason not stored");
  eq(by(h.writes, "KK-1002").review_status, "confirmed"); eq(res.body.changed, 1); eq(h.listingCalls.length, 0);
});

await check("agent change with no reason is refused; diagnosis lever kept", async () => {
  const h = harness({ ctx: { away_mode: false, kk_listings_enabled: true } });
  const res = await M.runListingReview(h.io, { dryRun: false, now: NOW, usagePct: 20,
    review: { lever_changes: [{ sku: "KK-1001", lever: "title", reason: "  " }, { sku: "KK-1002", lever: "ads" }], order: [{ sku: "KK-1003" }] } });
  eq(res.body.refused, ["lever:KK-1001:no_reason", "lever:KK-1002:no_reason", "order:KK-1003:no_reason"]);
  for (const w of h.writes) { eq(w.review_status, "confirmed", w.sku); eq(w.reviewed_lever, null); eq(w.reviewed_rank, null); }
  eq(res.body.changed, 0);
});

await check("lever change outside cause, family-frozen, or on a hold row is refused", async () => {
  const h = harness({ ctx: { away_mode: false, kk_listings_enabled: true } });
  const res = await M.runListingReview(h.io, { dryRun: true, now: NOW, usagePct: 0,
    review: { lever_changes: [
      { sku: "KK-1002", lever: "title", reason: "x" },  // under_floor -> price only
      { sku: "KK-1003", lever: "ads", reason: "x" },    // family freeze on ads
      { sku: "KK-1004", lever: "title", reason: "x" },  // healthy hold
    ] } });
  eq(res.body.refused, ["lever:KK-1002:outside_cause", "lever:KK-1003:family_freeze", "lever:KK-1004:hold_row"]);
  eq(h.writes.length, 0, "dry run");
});

await check("agent reorder with reason -> reviewed_rank, shifted rows confirmed with new rank", async () => {
  const h = harness({ ctx: { away_mode: false, kk_listings_enabled: true } });
  await M.runListingReview(h.io, { dryRun: false, now: NOW, usagePct: 10, review: { order: [{ sku: "KK-1003", reason: "3 watchers added in 7d; title is the gap" }] } });
  const a = by(h.writes, "KK-1003"); eq(a.review_status, "changed"); eq(a.reviewed_rank, 1);
  eq(by(h.writes, "KK-1001").reviewed_rank, 2); eq(by(h.writes, "KK-1001").review_status, "confirmed");
  eq(by(h.writes, "KK-1002").reviewed_rank, 3); eq(by(h.writes, "KK-1004").reviewed_rank, null);
});

await check("usage >= 70% skips: status skipped, diagnosis lever and rank kept, review ignored", async () => {
  const h = harness({ ctx: { away_mode: false, kk_listings_enabled: true } });
  const res = await M.runListingReview(h.io, { dryRun: false, now: NOW, usagePct: 70,
    review: { lever_changes: [{ sku: "KK-1001", lever: "title", reason: "data" }], order: [{ sku: "KK-1003", reason: "data" }] } });
  eq(res.body.status, "skipped"); eq(res.body.skip_reason, "usage_70");
  eq(h.writes.length, 4);
  for (const w of h.writes) { eq(w.review_status, "skipped"); eq(w.reviewed_lever, null); eq(w.reviewed_rank, null); }
});

await check("away mode skips (and 69% does not)", async () => {
  const h = harness({ ctx: { away_mode: true, kk_listings_enabled: false } });
  const res = await M.runListingReview(h.io, { dryRun: false, now: NOW, usagePct: 5 });
  eq(res.body.skip_reason, "away"); eq(h.writes.every((w) => w.review_status === "skipped"), true);
  const h2 = harness();
  const r2 = await M.runListingReview(h2.io, { dryRun: false, now: NOW, usagePct: 69 });
  eq(r2.body.status, "reviewed");
});

await check("dry run writes nothing; already-reviewed rows are left alone", async () => {
  const rows = ROWS(); rows[0].review_status = "confirmed";
  const h = harness({ rows });
  const res = await M.runListingReview(h.io, { dryRun: true, now: NOW, usagePct: 0 });
  eq(h.writes.length, 0); eq(res.body.written, 0); eq(res.body.pending, 3); eq(res.body.already_reviewed, 1);
});

await check("no diagnosis today -> ok false, nothing written (fail closed)", async () => {
  const h = harness({ rows: [] });
  const res = await M.runListingReview(h.io, { dryRun: false, now: NOW });
  eq(res.body.ok, false); eq(res.body.error, "no_diagnosis_today"); eq(h.writes.length, 0);
});

await check("write failure -> 500, written 0", async () => {
  const h = harness({ failWrite: true });
  const res = await M.runListingReview(h.io, { dryRun: false, now: NOW, usagePct: 0 });
  eq(res.http, 500); eq(res.body.written, 0);
});

await check("module: no Deno, node:*, network, safe-act, or listing write; only review-column update", () => {
  if (/Deno\.|from\s+["']node:|fetch\(|ebay\.com|brain-safe-act|reviseItem|ReviseFixedPrice/.test(SRC)) throw new Error("forbidden token in module");
  const writes = [...SRC.matchAll(/\.(insert|upsert|update|delete)\(/g)].map((m) => m[1]);
  eq(writes, ["update"]);
  if (!SRC.includes("sb.from(DIAGNOSIS_TABLE).update(cols)")) throw new Error("update not on diagnosis table");
});

await check("pulse: mode listing_review wired before sensors dispatch", () => {
  if (!PULSE.includes('body?.mode === "listing_review"')) throw new Error("mode parse missing");
  if (!PULSE.includes('"listing_review" |')) throw new Error("Mode union missing");
  const at = PULSE.indexOf("if (mode === LISTING_REVIEW_MODE)");
  if (at < 0) throw new Error("dispatch missing");
  const sensors = PULSE.indexOf("runAllSensors(", PULSE.indexOf("const service = createClient"));
  if (sensors > 0 && at > sensors) throw new Error("dispatch after sensors");
});

console.log(out.join("\n"));
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
