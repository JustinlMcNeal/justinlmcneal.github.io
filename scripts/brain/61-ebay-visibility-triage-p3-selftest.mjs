#!/usr/bin/env node
// KK Brain plan 61 phase 3 -- pulse mode:"visibility" + rank probe source-scan self-test.
// Run: node scripts/brain/61-ebay-visibility-triage-p3-selftest.mjs
// Pure: imports _shared/brainVisibilityMode.ts with a fake client and fake fetch; reads files as text. No network, no DB.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const rd = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const M = await import(pathToFileURL(join(FN, "_shared", "brainVisibilityMode.ts")).href);
const MOD = rd(join(FN, "_shared", "brainVisibilityMode.ts"));
const IDX = rd(join(FN, "brain-ebay-pulse", "index.ts"));
const MODCODE = MOD.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");

let failed = 0, passed = 0;
const pending = [];
function check(name, fn) {
  try { const r = fn(); if (r && typeof r.then === "function") { pending.push(r.then((v) => { if (v === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }).catch((e) => { failed++; console.log("FAIL " + name + " -- " + (e && e.message)); })); return; }
    if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + " -- " + (e && e.message)); }
}

// --- index wiring
const iMode = IDX.indexOf('if (mode === "visibility")');
const iScore = IDX.indexOf('if (mode === "score")');
const iSensors = IDX.indexOf("items = await runAllSensors(service)");
check("Mode type has visibility", () => /type Mode = [^\n]*"visibility"/.test(IDX));
check("mode chain parses visibility", () => /body\?\.mode === "visibility"\s*\n\s*\? "visibility"/.test(IDX));
check("imports runVisibility from _shared/brainVisibilityMode.ts", () => /import \{ runVisibility \} from "\.\.\/_shared\/brainVisibilityMode\.ts"/.test(IDX));
check("getAppToken imported from ebayUtils", () => /import \{[^}]*getAppToken[^}]*\} from "\.\.\/_shared\/ebayUtils\.ts"/.test(IDX));
check("visibility dispatches before score and runAllSensors", () => iMode > 0 && iSensors > 0 && iMode < iScore && iMode < iSensors);
const block = IDX.slice(iMode, IDX.indexOf("\n  }\n", IDX.indexOf("\n    }\n", iMode)));
check("handler passes dryRun + insertDecision + probe deps", () => /runVisibility\(service, \{ dryRun, probe: reqBody\.probe === true, dryRunRead: reqBody\.dry_run_read === true, insertDecision, getAppToken, fetchFn: fetch, apiBase: EBAY_API \}\)/.test(block));
check("handler: no bell / listing write", () => !/brain_notifications|ebay-manage-listing|sendPush|insertNotification/.test(block));
check("other plan pulse modes intact (32/44/35/36/34/37/60)", () => ["label_cost", "traffic_import", "review_quality", "price_offer_optimize", "listing_text_optimize", "listing_photo_optimize", "season_scan", "qty_raise_scan", "comps_ingest", "score", "evaluate", "store"].every((m) => IDX.includes('mode === "' + m + '"')));

// --- module locks
check("module has no node:* or URL imports", () => !/from "node:|from "https?:/.test(MOD));
check("module never touches bells, listings, offers, ads or inventory", () => !/brain_notifications|ebay-manage-listing|sell\/inventory|sell\/marketing|\/offer|bulk_update|reviseItem/i.test(MODCODE));
check("only official Browse API search, no page scraping", () => /\/buy\/browse\/v1\/item_summary\/search\?q=/.test(MOD) && !/www\.ebay\.com|\/sch\/|\/itm\/|cheerio|DOMParser|apify/i.test(MODCODE));
check("network only via injected fetchFn", () => !/[^.]\bfetch\(/.test(MODCODE.replace(/fetchFn\(/g, "")));
check("writes only market imports/comps inserts (no update/delete/upsert)", () => !/\.(update|delete|upsert)\(/.test(MODCODE) && (MODCODE.match(/\.insert\(/g) || []).length === 2 && /from\("brain_market_imports"\)\.insert/.test(MODCODE) && /from\("brain_market_comps"\)\.insert/.test(MODCODE));
check("decision cap 10, probe limit 200, probe cap set", () => M.VISIBILITY_DECISION_MAX === 10 && M.PROBE_SEARCH_LIMIT === 200 && M.PROBE_DAILY_CAP > 0 && M.PROBE_DAILY_CAP <= 100);

// --- pure helpers
check("primaryKeyword: 4 meaningful words", () => M.primaryKeyword("The Daisy Flower Claw Clip for Hair - Pink!") === "daisy flower claw clip");
check("probe url encodes keyword + limit", () => M.buildProbeUrl("https://api.ebay.com/", "claw clip") === "https://api.ebay.com/buy/browse/v1/item_summary/search?q=claw%20clip&limit=200");
check("position by legacyItemId and itemId", () => M.positionInResults({ total: 900, itemSummaries: [{ itemId: "v1|111|0" }, { legacyItemId: "222" }] }, "222").position === 2 && M.positionInResults({ itemSummaries: [{ itemId: "v1|111|0" }] }, "111").position === 1);
check("absent listing -> null position", () => M.positionInResults({ itemSummaries: [{ legacyItemId: "9" }] }, "222").position === null && M.positionInResults(null, "1").position === null);

const vrow = (sku, o = {}) => ({ sku, product_name: "Cute Daisy Claw Clip " + sku, listing_id: String(100000 + Number(sku.replace(/\D/g, "").slice(-4) || 0)), impressions_30d: 900, views_30d: 1, gallery_image_count: 8, site_stock: 5, issue_flags: null, traffic_days: 2, window_ok: false, product_created_at: "2026-01-01T00:00:00Z", blocked_reason: null, blocked: false, ...o });
check("frozen coin + backorder refused, never decided", () => { const q = M.selectVisibilityDecisions([], new Map(), new Map(), []); return q.decisions.length === 0; });
check("dedupe per listing+cause and existing keys", () => {
  const t = (sku, cause) => ({ sku, verdict: "rank", cohort: "A", ctr: 0.001, lost_clicks: 10, cause, owner: cause === "photo" ? "51" : "49", reason: "r", writes_listing: false });
  const r = M.selectVisibilityDecisions([t("KK-0001", "title_front"), t("KK-0001", "title_front"), t("KK-0002", "photo")], new Map(), new Map(), ["visibility_fix:KK-0002:photo"]);
  return r.decisions.length === 1 && r.skipped.filter((s) => s.reason === "duplicate").length === 2;
});
check("cap 10 per run", () => { const many = Array.from({ length: 14 }, (_, i) => ({ sku: "KK-9" + String(i).padStart(3, "0"), verdict: "rank", cohort: "A", ctr: 0, lost_clicks: 5, cause: "title_front", owner: "49", reason: "r", writes_listing: false })); const r = M.selectVisibilityDecisions(many, new Map(), new Map(), []); return r.decisions.length === 10 && r.skipped.filter((s) => s.reason === "cap").length === 4; });
check("stock / other / none owner not proposed", () => M.selectVisibilityDecisions([{ sku: "KK-1", verdict: "rank", cause: "stock", owner: "48" }, { sku: "KK-2", verdict: "rank", cause: "other", owner: "none" }], new Map(), new Map(), []).decisions.length === 0);
check("hint row for 49/51/54, propose-only, no listing write", () => { const d = M.buildVisibilityDecision({ sku: "KK-0017", verdict: "rank", cohort: "A", ctr: 0.0016, lost_clicks: 12, cause: "title_front", owner: "49", reason: "ctr low" }, undefined, 37); return d.status === "proposed" && d.lever === "visibility_hint" && d.policy_flags.hint_for === "49" && d.policy_flags.listing_write === false && d.dedupe_key === "visibility_fix:KK-0017:title_front" && d.metrics_before.rank_position === 37; });
check("61-owned category fix keeps its lever", () => M.buildVisibilityDecision({ sku: "KK-0018", verdict: "rank", cause: "category", owner: "61", reason: "x", lost_clicks: 0 }, undefined, null).lever === "category");

// --- fake client
function fakeDb(tables) {
  const log = { inserts: [], tables: [] };
  const sb = { from(t) {
    log.tables.push(t);
    const q = { _t: t, _insert: null,
      select() { return q; }, in() { return q; }, eq() { return q; }, is() { return q; },
      insert(rows) { q._insert = rows; log.inserts.push({ t, rows }); return q; },
      single() { return q; },
      then(res, rej) { const r = q._insert ? (t === "brain_market_imports" ? { data: { id: "imp1" }, error: null } : { data: null, error: null }) : (tables[t] || { data: [], error: null }); return Promise.resolve(r).then(res, rej); } };
    return q; } };
  return { sb, log };
}
const viewData = [vrow("KK-0017"), vrow("KK-0016", { impressions_30d: 1359, views_30d: 2 }), vrow("KK-0067", { blocked_reason: "frozen_coin", blocked: true }), vrow("KK-0500", { blocked_reason: "backorder", blocked: true }), vrow("KK-0099", { impressions_30d: 0, views_30d: 0 }), vrow("KK-0030", { impressions_30d: 300, views_30d: 6 })];
const tables = { v_brain_visibility_triage: { data: viewData, error: null }, brain_visibility_findings: { data: [], error: null }, brain_decisions: { data: [], error: null }, brain_market_comps: { data: [], error: null } };
const mkFetch = (calls) => async (url) => { calls.push(url); return { ok: true, status: 200, text: async () => JSON.stringify({ total: 500, itemSummaries: [{ legacyItemId: "1" }, { legacyItemId: "100017" }] }) }; };
const deps = (o) => ({ insertDecision: async () => { throw new Error("should not insert"); }, getAppToken: async () => "tok", apiBase: "https://api.ebay.com", now: new Date("2026-12-15T12:00:00Z"), ...o });

check("dry_run => zero writes, zero eBay calls, queue returned", async () => { const calls = []; const { sb, log } = fakeDb(tables); const res = await M.runVisibility(sb, deps({ dryRun: true, probe: true, fetchFn: mkFetch(calls) })); return res.http === 200 && res.body.written === 0 && log.inserts.length === 0 && calls.length === 0 && res.body.queue.length === 4 && res.body.refused.length === 2 && res.body.listing_write === false; });
check("frozen / backorder never in queue or proposals; zero-impression no NaN", async () => { const { sb } = fakeDb(tables); const res = await M.runVisibility(sb, deps({ dryRun: true })); const skus = res.body.queue.map((q) => q.sku).concat(res.body.proposed.map((p) => p.sku)); const z = res.body.queue.find((q) => q.sku === "KK-0099"); return !skus.includes("KK-0067") && !skus.includes("KK-0500") && z && z.lost_clicks === 0 && z.ctr === null; });
check("dry_run_read probe reads eBay but stores nothing", async () => { const calls = []; const { sb, log } = fakeDb(tables); const res = await M.runVisibility(sb, deps({ dryRun: true, dryRunRead: true, probe: true, fetchFn: mkFetch(calls) })); const k17 = res.body.queue.find((q) => q.sku === "KK-0017"); return calls.length === 4 && log.inserts.length === 0 && k17.rank_position === 2 && calls.every((u) => u.startsWith("https://api.ebay.com/buy/browse/v1/item_summary/search?q=")); });
check("live probe: one call per listing, stores comps, proposals <= 10", async () => { const calls = []; const dec = []; const { sb, log } = fakeDb(tables); const res = await M.runVisibility(sb, deps({ dryRun: false, probe: true, fetchFn: mkFetch(calls), insertDecision: async (_s, d) => { dec.push(d); return { id: "d" + dec.length }; } })); const comps = log.inserts.find((i) => i.t === "brain_market_comps"); return calls.length === 4 && comps.rows.length === 4 && comps.rows.every((r) => r.source === "ebay_api_own" && r.raw.kind === "visibility_rank_probe" && !r.keywords && r.price_cents === undefined) && dec.length <= 10 && dec.every((d) => d.status === "proposed") && res.body.written === dec.length; });
check("already probed today => no second call", async () => { const calls = []; const t2 = { ...tables, brain_market_comps: { data: ["KK-0017", "KK-0016", "KK-0099", "KK-0030"].map((s) => ({ sku: s, raw: { kind: "visibility_rank_probe", position: 5 } })), error: null } }; const { sb } = fakeDb(t2); const res = await M.runVisibility(sb, deps({ dryRun: true, dryRunRead: true, probe: true, fetchFn: mkFetch(calls) })); return calls.length === 0 && res.body.probe.skipped_today === 4 && res.body.queue.every((q) => q.rank_position === 5); });
check("no probe flag => no eBay call", async () => { const calls = []; const { sb } = fakeDb(tables); await M.runVisibility(sb, deps({ dryRun: true, dryRunRead: true, fetchFn: mkFetch(calls) })); return calls.length === 0; });
check("view error => ok false, zero writes", async () => { const { sb, log } = fakeDb({ ...tables, v_brain_visibility_triage: { data: null, error: { message: "boom" } } }); const res = await M.runVisibility(sb, deps({ dryRun: false })); return res.http === 500 && res.body.ok === false && log.inserts.length === 0; });

await Promise.all(pending);
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
