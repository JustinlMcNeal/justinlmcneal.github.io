#!/usr/bin/env node
// KK Brain plan 54 price, ads and Best Offer optimizer -- phase 5 self-test (nightly mode, cron files, catalog, runbook).
// Run: node scripts/brain/54-price-ads-offer-optimizer-p5-selftest.mjs
// Imports supabase/functions/_shared/priceOfferOptimizeNightly.ts (Node 24 type stripping) and reads the
// brain-ebay-pulse source, cron files, catalog and runbook as text. No network, no eBay, no DB.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const rd = (...p) => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const NIGHTLY_PATH = join(ROOT, "supabase", "functions", "_shared", "priceOfferOptimizeNightly.ts");
const NIGHTLY_SRC = rd("supabase", "functions", "_shared", "priceOfferOptimizeNightly.ts");
const PULSE = rd("supabase", "functions", "brain-ebay-pulse", "index.ts");
const SAFE_ACT = rd("supabase", "functions", "brain-safe-act", "index.ts");
const N = await import(pathToFileURL(NIGHTLY_PATH).href);
const C = await import(pathToFileURL(join(ROOT, "supabase", "functions", "_shared", "priceOfferOptimizeCore.ts")).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const DAY = 86400000;
const NOW = Date.parse("2026-12-14T11:15:00Z"); // 6:15 AM EST
const iso = (ms) => new Date(ms).toISOString();

// ---------------------------------------------------------------------------
// Purity
// ---------------------------------------------------------------------------
check("nightly: only sibling core and cap imports", () => /from "\.\/priceOfferOptimizeCore\.ts";/.test(NIGHTLY_SRC) && /from "\.\/optimizerDailyCap\.ts";/.test(NIGHTLY_SRC) && !/from "(?!\.\/(priceOfferOptimizeCore|optimizerDailyCap)\.ts")[^"]*"/.test(NIGHTLY_SRC));
check("nightly: no Deno, node:, URL imports, fetch", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(/.test(NIGHTLY_SRC));
check("pulse: no node: imports", () => !/from "node:/.test(PULSE));

// ---------------------------------------------------------------------------
// Hour guard (6:15 AM ET via '15 10,11 * * *')
// ---------------------------------------------------------------------------
check("hour: 11:15 UTC in December is 6 AM EST", () => N.shouldRunAtHour(NOW) === true);
check("hour: 10:15 UTC in December (5 AM EST) skips", () => N.shouldRunAtHour(Date.parse("2026-12-14T10:15:00Z")) === false);
check("hour: 10:15 UTC in July is 6 AM EDT", () => N.shouldRunAtHour(Date.parse("2026-07-14T10:15:00Z")) === true);
check("hour: 11:15 UTC in July (7 AM EDT) skips", () => N.shouldRunAtHour(Date.parse("2026-07-14T11:15:00Z")) === false);
check("hour: dry_run and force skip the guard", () => N.shouldRunAtHour(Date.parse("2026-12-14T15:00:00Z"), { dryRun: true }) && N.shouldRunAtHour(Date.parse("2026-12-14T15:00:00Z"), { force: true }));
check("constants: cron name, schedule, mode, hour", () => N.CRON_JOB_NAME === "brain-price-offer-optimize-daily" && N.CRON_SCHEDULE === "15 10,11 * * *" && N.PULSE_MODE === "price_offer_optimize" && N.NIGHTLY_RUN_HOUR_ET === 6);
check("budget: run budget fits the 300000 ms cron timeout", () => N.NIGHTLY_RUN_BUDGET_MS < 300000 && N.NIGHTLY_CALL_TIMEOUT_MS <= N.NIGHTLY_RUN_BUDGET_MS);
check("health key: price-optimize-fail:<eastern_date>", () => N.nightlyHealthKey(Date.parse("2026-12-14T03:00:00Z")) === "price-optimize-fail:2026-12-13");
check("eastern day start: EST midnight", () => N.easternDayStartMs(NOW) === Date.parse("2026-12-14T05:00:00Z"));
check("eastern day start: EDT midnight", () => N.easternDayStartMs(Date.parse("2026-07-14T12:00:00Z")) === Date.parse("2026-07-14T04:00:00Z"));

// ---------------------------------------------------------------------------
// Gate
// ---------------------------------------------------------------------------
const ALL_ON = { ebay_price_optimize_auto: true, ebay_ads_optimize_auto: true, ebay_best_offer_optimize_auto: true, site_price_optimize_auto: true };
const S = (over = {}) => ({ settingsReadable: true, acts_enabled: true, awayKnownOff: true, act_type_enabled: { ...ALL_ON }, daily_caps: {}, ...over });
const T = (product_id, lever, ms, extra = {}) => ({ product_id, lever, kind: "forward", status: "live", is_test: false, written_at: iso(ms), ...extra });

check("gate: all flags on, nothing today => 4 levers open, budget 12", () => {
  const g = N.nightlyGate(S(), [], NOW);
  return g.ok && g.open.length === 4 && g.budget === 12 && g.away === false;
});
check("gate: unreadable settings close everything", () => { const g = N.nightlyGate({ settingsReadable: false }, [], NOW); return !g.ok && g.code === "settings_unavailable" && g.open.length === 0; });
check("gate: null settings close everything", () => { const g = N.nightlyGate(null, [], NOW); return !g.ok && g.open.length === 0; });
check("gate: kill switch off closes everything", () => { const g = N.nightlyGate(S({ acts_enabled: false }), [], NOW); return !g.ok && g.code === "kill_switch_off" && g.open.length === 0; });
check("gate: missing flag = off", () => { const g = N.nightlyGate(S({ act_type_enabled: { ebay_price_optimize_auto: true } }), [], NOW); return g.ok && g.open.join() === "ebay_price" && g.closed.ebay_ads === "flag_off" && g.closed.site_price === "flag_off"; });
check("gate: Amazon flag never opens a lever", () => { const g = N.nightlyGate(S({ act_type_enabled: { amazon_price_optimize_auto: true } }), [], NOW); return !g.ok && g.open.length === 0; });
check("gate: away mode keeps only Best Offer", () => { const g = N.nightlyGate(S({ awayKnownOff: false }), [], NOW); return g.ok && g.away && g.open.join() === "ebay_best_offer" && g.closed.ebay_price === "away_mode" && g.closed.ebay_ads === "away_mode" && g.closed.site_price === "away_mode"; });
check("gate: away unknown treated as away", () => { const g = N.nightlyGate(S({ awayKnownOff: undefined }), [], NOW); return g.away && g.open.join() === "ebay_best_offer"; });
check("gate: per-lever daily cap (ads 8) closes ads only", () => {
  const ads = Array.from({ length: 8 }, (_, i) => T("a" + i, "ebay_ads", NOW - (i + 1) * 1000));
  const g = N.nightlyGate(S(), ads, NOW);
  return g.ok && !g.open.includes("ebay_ads") && g.closed.ebay_ads === "daily_cap_reached" && g.budget === 4;
});
check("gate: settings cap 0 stops that lever", () => { const g = N.nightlyGate(S({ daily_caps: { ebay_price_optimize_auto: 0 } }), [], NOW); return g.closed.ebay_price === "daily_cap_reached"; });
check("gate: 12 writes today => nightly cap reached", () => {
  const writes = Array.from({ length: 12 }, (_, i) => T("p" + i, i % 2 ? "ebay_price" : "site_price", NOW - (i + 1) * 1000));
  const g = N.nightlyGate(S(), writes, NOW);
  return !g.ok && g.code === "nightly_cap_reached" && g.budget === 0 && g.open.length === 0;
});
check("gate: settings nightly cap 0 stops writes; a positive stored cap does not shrink the scaled cap", () => N.nightlyGate(S({ daily_caps: { price_offer_optimize_nightly: 0 } }), [], NOW).budget === 0 && N.nightlyGate(S({ daily_caps: { price_offer_optimize_nightly: 9 } }), [], NOW).budget === 12);
check("gate: yesterday's and test writes do not count", () => {
  const g = N.nightlyGate(S(), [T("a", "ebay_price", NOW - DAY), T("b", "ebay_price", NOW - 1e6, { is_test: true }), T("c", "ebay_price", NOW - 1e6, { status: "refused" }), T("d", "ebay_price", NOW - 1e6, { kind: "restore" })], NOW);
  return g.writesTonight === 0 && g.budget === 12;
});
check("writesLeft: remaining budget minus run writes", () => N.writesLeft({ budget: 12 }, 1) === 11 && N.writesLeft({ budget: 9 }, 0) === 9 && N.writesLeft({ budget: 1 }, 2) === 0);

// ---------------------------------------------------------------------------
// Candidates
// ---------------------------------------------------------------------------
const P = (id, code, extra = {}) => ({ id, code, ebay_sku: code, ebay_status: "active", ebay_listing_id: "L" + id, ebay_offer_id: "O" + id, ebay_price_cents: 1999, ebay_ad_rate_pct: 4, ebay_do_not_list: false, site_only_backorder: false, price: 19.99, is_active: false, unit_cost: 3, weight_g: 100, landedUsd: 5, labelUsd: 4.85, ...extra });
function input(over = {}) {
  const products = over.products ?? [P("p1", "KK-0001"), P("p2", "KK-0002"), P("p3", "KK-0003")];
  return {
    products,
    sellable: over.sellable ?? new Map(products.map((p) => [p.id, 2])),
    siteStock: over.siteStock ?? new Map(products.map((p) => [p.id, 5])),
    openExperimentSkus: over.open ?? new Set(),
    lastTextChangeAt: over.text ?? new Map(),
    trials: over.trials ?? [],
    champions: over.champions ?? [],
    scores: over.scores ?? new Map([["KK-0001", 60], ["KK-0002", 20], ["KK-0003", 40]]),
    profitPerUnit: over.ppu ?? new Map(),
  };
}
const EBAY = ["ebay_ads", "ebay_price", "ebay_best_offer"];
const ALL = [...EBAY, "site_price"];
const skus = (r) => r.picks.map((p) => p.channel + ":" + p.sku).join(",");

check("rank: lowest eBay score first", () => skus(N.buildPriceNightlyCandidates(input(), EBAY, NOW)) === "ebay:KK-0002,ebay:KK-0003,ebay:KK-0001");
check("rank: under-floor listings first", () => skus(N.buildPriceNightlyCandidates(input({ products: [P("p1", "KK-0001"), P("p2", "KK-0002", { ebay_price_cents: 900 })] }), EBAY, NOW)).startsWith("ebay:KK-0002"));
check("missing floor skips floor_unreachable", () => N.buildPriceNightlyCandidates(input({ products: [P("p1", "KK-0001", { landedUsd: null, labelUsd: null })] }), EBAY, NOW).skipped.floor_unreachable === 1);
check("rank: profit per unit breaks score ties", () => {
  const r = N.buildPriceNightlyCandidates(input({ scores: new Map([["KK-0001", 10], ["KK-0002", 10], ["KK-0003", 10]]), ppu: new Map([["ebay:KK-0001", 5], ["ebay:KK-0002", 1], ["ebay:KK-0003", 3]]) }), EBAY, NOW);
  return skus(r) === "ebay:KK-0002,ebay:KK-0003,ebay:KK-0001";
});
check("all eBay levers open => lever left to price_auto_apply (null)", () => N.buildPriceNightlyCandidates(input(), EBAY, NOW).picks.every((p) => p.lever === null));
check("do-not-list true and null both skipped (fail closed)", () => {
  const r = N.buildPriceNightlyCandidates(input({ products: [P("p1", "KK-0001", { ebay_do_not_list: true }), P("p2", "KK-0002", { ebay_do_not_list: null }), P("p3", "KK-0003")] }), EBAY, NOW);
  return skus(r) === "ebay:KK-0003" && r.skipped.do_not_list === 2;
});
check("site-only backorder true and unknown skipped", () => {
  const r = N.buildPriceNightlyCandidates(input({ products: [P("p1", "KK-0001", { site_only_backorder: true }), P("p2", "KK-0002", { site_only_backorder: null }), P("p3", "KK-0003")] }), EBAY, NOW);
  return skus(r) === "ebay:KK-0003" && r.skipped.backorder === 1 && r.skipped.backorder_unknown === 1;
});
check("open real experiment (incl. plan 49 title) skipped", () => {
  const r = N.buildPriceNightlyCandidates(input({ open: new Set(["KK-0002"]) }), EBAY, NOW);
  return !skus(r).includes("KK-0002") && r.skipped.open_experiment === 1;
});
check("text change in the last 7 days skipped; 8 days ago passes", () => {
  const r = N.buildPriceNightlyCandidates(input({ text: new Map([["p2", iso(NOW - 2 * DAY)], ["p3", iso(NOW - 8 * DAY)]]) }), EBAY, NOW);
  return !skus(r).includes("KK-0002") && skus(r).includes("KK-0003") && r.skipped.recent_text_change === 1;
});
check("no stock, no listing id, no price skipped", () => {
  const r = N.buildPriceNightlyCandidates(input({
    products: [P("p1", "KK-0001"), P("p2", "KK-0002", { ebay_listing_id: null, ebay_offer_id: null }), P("p3", "KK-0003", { ebay_price_cents: 0 })],
    sellable: new Map([["p1", 0], ["p2", 3], ["p3", 3]]),
  }), EBAY, NOW);
  return r.picks.length === 0 && r.skipped.no_stock === 1 && r.skipped.no_listing === 1 && r.skipped.no_price === 1;
});
check("inactive eBay listing not considered", () => N.buildPriceNightlyCandidates(input({ products: [P("p1", "KK-0001", { ebay_status: "ended" })] }), EBAY, NOW).considered === 0);
check("churn: price changed 3 days ago => other levers free, lever left to price_auto_apply", () => {
  const r = N.buildPriceNightlyCandidates(input({ products: [P("p1", "KK-0001")], trials: [T("p1", "ebay_price", NOW - 3 * DAY)] }), EBAY, NOW);
  return r.picks.length === 1 && r.picks[0].lever === null;
});
check("churn: all eBay levers changed in 14 days => skipped", () => {
  const r = N.buildPriceNightlyCandidates(input({ products: [P("p1", "KK-0001")], trials: EBAY.map((l) => T("p1", l, NOW - 3 * DAY)) }), EBAY, NOW);
  return r.picks.length === 0 && r.skipped.lever_churn === 1;
});
check("churn: test trials do not count", () => N.buildPriceNightlyCandidates(input({ products: [P("p1", "KK-0001")], trials: EBAY.map((l) => T("p1", l, NOW - 3 * DAY, { is_test: true })) }), EBAY, NOW).picks.length === 1);
check("only Best Offer open (away) => explicit ebay_best_offer", () => N.buildPriceNightlyCandidates(input(), ["ebay_best_offer"], NOW).picks.every((p) => p.lever === "ebay_best_offer"));
check("ads capped => first open lever explicit (ebay_price)", () => N.buildPriceNightlyCandidates(input(), ["ebay_price", "ebay_best_offer"], NOW).picks.every((p) => p.lever === "ebay_price"));
check("site channel only when site_price open; eBay change never picked for site", () => {
  const prods = [P("p1", "KK-0001", { is_active: true }), P("p2", "KK-0002", { is_active: true, ebay_status: "ended" })];
  const onlySite = N.buildPriceNightlyCandidates(input({ products: prods }), ["site_price"], NOW);
  const onlyEbay = N.buildPriceNightlyCandidates(input({ products: prods }), EBAY, NOW);
  return onlySite.picks.every((p) => p.channel === "site" && p.lever === "site_price") && onlySite.picks.length === 2 && onlyEbay.picks.every((p) => p.channel === "ebay") && onlyEbay.picks.length === 1;
});
check("site: do-not-list does not block the KK site price", () => N.buildPriceNightlyCandidates(input({ products: [P("p1", "KK-0099", { is_active: true, ebay_do_not_list: true })] }), ALL, NOW).picks.map((p) => p.channel).join() === "site");
check("site: backorder and no site stock skipped", () => {
  const r = N.buildPriceNightlyCandidates(input({ products: [P("p1", "KK-0001", { is_active: true, site_only_backorder: true, ebay_status: "ended" }), P("p2", "KK-0002", { is_active: true, ebay_status: "ended" })], siteStock: new Map([["p2", 0]]) }), ["site_price"], NOW);
  return r.picks.length === 0 && r.skipped.backorder === 1 && r.skipped.no_stock === 1;
});
check("champion resting on every free lever => skipped", () => {
  const champs = EBAY.map((l) => ({ product_id: "p1", lever: l, next_challenge_at: iso(NOW + 5 * DAY) }));
  const r = N.buildPriceNightlyCandidates(input({ products: [P("p1", "KK-0001")], champions: champs }), EBAY, NOW);
  return r.picks.length === 0 && r.skipped.champion_resting === 1;
});
check("champion due => ranked after fresh, role challenger", () => {
  const champs = EBAY.map((l) => ({ product_id: "p2", lever: l, next_challenge_at: iso(NOW - DAY) }));
  const r = N.buildPriceNightlyCandidates(input({ champions: champs }), EBAY, NOW);
  return skus(r) === "ebay:KK-0003,ebay:KK-0001,ebay:KK-0002" && r.picks[2].role === "challenger";
});
check("champion on one lever only => still fresh (other levers free)", () => {
  const r = N.buildPriceNightlyCandidates(input({ products: [P("p1", "KK-0001")], champions: [{ product_id: "p1", lever: "ebay_price", next_challenge_at: iso(NOW + 5 * DAY) }] }), EBAY, NOW);
  return r.picks.length === 1 && r.picks[0].role === "initial";
});
check("no open lever => nothing considered", () => N.buildPriceNightlyCandidates(input(), [], NOW).considered === 0);
check("pool limit honored", () => N.buildPriceNightlyCandidates(input(), EBAY, NOW, 2).picks.length === 2);
check("leverForCall: all open => null; none => no_lever_open", () => {
  const c = { channel: "ebay", lastLeverChangeAt: {} };
  return N.leverForCall(c, EBAY, NOW).lever === null && N.leverForCall(c, [], NOW).skip === "no_lever_open" && N.leverForCall({ channel: "site", lastLeverChangeAt: {} }, ALL, NOW).lever === "site_price";
});

// ---------------------------------------------------------------------------
// Result classification
// ---------------------------------------------------------------------------
const cl = (h, b) => N.classifyApplyResult(h, b);
check("classify: written + read back", () => cl(200, { ok: true, written: true, read_back: true, lever: "ebay_price" }).kind === "written" && cl(200, { ok: true, written: true, lever: "ebay_price" }).lever === "ebay_price");
check("classify: read-back failure", () => cl(200, { ok: true, written: true, read_back: false }).kind === "readback_failed");
check("classify: dry_run preview", () => cl(200, { ok: true, written: false, dry_run: true }).kind === "preview");
check("classify: idempotent is not a write", () => cl(200, { ok: true, written: false, idempotent: true, dry_run: false }).kind === "idempotent");
check("classify: kill switch / nightly cap stop the loop", () => cl(200, { ok: false, error: "kill_switch_off" }).kind === "stop" && cl(200, { ok: false, error: "nightly_cap_reached" }).kind === "stop");
check("classify: lever cap / away close only that lever", () => cl(200, { ok: false, error: "daily_cap_reached", lever: "ebay_ads" }).kind === "lever_closed" && cl(200, { ok: false, error: "away_mode_price_refused" }).kind === "lever_closed");
check("classify: protected / floor / hold are plain refusals", () => ["protected_promo", "below_floor", "hold", "no_lever_open", "do_not_list", "protected_unknown"].every((e) => cl(200, { ok: false, error: e }).kind === "refused"));
check("classify: 401/403 auth failure", () => cl(401, { ok: false, error: "unauthorized" }).kind === "auth_failed" && cl(403, null).kind === "auth_failed");
check("classify: 5xx, timeout, non-JSON are failures", () => cl(500, { ok: false }).kind === "failed" && cl(null, null).kind === "failed" && cl(200, null).kind === "failed");
check("settleOk: 200 ok / 200 ok:false / 500", () => N.settleOk(200, { ok: true }) && !N.settleOk(200, { ok: false }) && !N.settleOk(500, { ok: true }) && !N.settleOk(null, null));
check("health: run failure first, then read-back, else none", () => N.nightlyHealthReason({ runFailures: ["settle 500"], readbackFailedSkus: ["KK-1"] }).startsWith("nightly run failed") && N.nightlyHealthReason({ runFailures: [], readbackFailedSkus: ["KK-1"] }) === "read-back after write did not match" && N.nightlyHealthReason({ runFailures: [], readbackFailedSkus: [] }) === null);
check("core: nightly cap 3, caps price 3 ads 2 BO 2 site 2", () => C.NIGHTLY_WRITE_CAP === 3 && C.DAILY_CAPS.ebay_price === 3 && C.DAILY_CAPS.ebay_ads === 2 && C.DAILY_CAPS.ebay_best_offer === 2 && C.DAILY_CAPS.site_price === 2);

// ---------------------------------------------------------------------------
// brain-ebay-pulse wiring (text)
// ---------------------------------------------------------------------------
const block = (() => { const a = PULSE.indexOf("// BEGIN brain/54-price-ads-offer-optimizer phase 5"); const b = PULSE.indexOf("// END brain/54-price-ads-offer-optimizer phase 5"); return a >= 0 && b > a ? PULSE.slice(a, b) : ""; })();
check("pulse: plan 54 block present", () => block.length > 1000);
check("pulse: Mode type includes price_offer_optimize", () => /type Mode = [^;]*"price_offer_optimize"/.test(PULSE));
check("pulse: body mode parsed", () => /body\?\.mode === "price_offer_optimize"\s*\n\s*\? "price_offer_optimize"/.test(PULSE));
check("pulse: dispatch before runAllSensors", () => { const d = PULSE.indexOf('if (mode === "price_offer_optimize")'); const s = PULSE.indexOf("await runAllSensors("); return d > 0 && (s < 0 || d < s); });
check("pulse: admin real run refused 403 (cron secret or service key only)", () => /mode === "price_offer_optimize"\) \{\s*\n\s*if \(adminUserId && !dryRun\)[\s\S]{0,200}cron_secret_required[\s\S]{0,200}403\)/.test(PULSE));
check("pulse: calls brain-safe-act price_auto_apply with x-cron-secret", () => /functions\/v1\/brain-safe-act/.test(block) && /mode: PRICE_AUTO_APPLY_MODE/.test(block) && /"x-cron-secret"\] = cronSecret/.test(block));
check("pulse: settle and judge_site before writes", () => { const s = block.indexOf('action: "settle"'); const j = block.indexOf('action: "judge_site"'); const w = block.indexOf('action: "write"'); return s > 0 && j > s && w > j; });
check("pulse: dry_run forwarded to every call", () => (block.match(/dry_run: opts\.dryRun/g) || []).length >= 3);
check("pulse: written count 0 on dry_run", () => /written: opts\.dryRun \? 0 : written/.test(block));
check("pulse: health note never on dry_run and inside try", () => /if \(reason && !opts\.dryRun\) \{\s*\n\s*try \{\s*\n\s*healthNote = await writePriceOptimizeHealthNote/.test(block));
check("pulse: hour guard returns not_eastern_run_hour", () => /not_eastern_run_hour/.test(block) && /priceShouldRunAtHour\(/.test(block));
check("pulse: write cap from the nightly gate", () => /priceWritesLeft\(/.test(block) && /written >= writeCap/.test(block) && /activeListings/.test(block));
check("pulse: no direct eBay or marketplace route in the block", () => !/ebay-manage-listing|ebay-manage-ads|api\.ebay\.com|EBAY_API|getAccessToken/.test(block));
check("pulse: no products.price / ebay_price_cents writes in the block", () => !/\.update\(|\.upsert\(|\.insert\(|\.delete\(/.test(block));
check("pulse: no buyer names selected", () => !/buyer_name|buyer_username|ship_to_name|customer_name/.test(block));
check("safe-act: price_auto still refuses (auto_not_configured kept)", () => /auto_not_configured/.test(SAFE_ACT));
check("safe-act: price_auto_apply unchanged entry (401 for admin)", () => /price_auto_apply runs only from the cron secret or the service key/.test(SAFE_ACT));

// ---------------------------------------------------------------------------
// Cron files
// ---------------------------------------------------------------------------
const SQL_PATH = join(ROOT, "supabase", "SETUP_PRICE_OFFER_OPTIMIZE_CRON.sql");
const MJS_PATH = join(ROOT, "scripts", "supabase", "schedule-price-offer-optimize-cron.mjs");
check("cron files exist", () => existsSync(SQL_PATH) && existsSync(MJS_PATH));
const SQL = existsSync(SQL_PATH) ? rd("supabase", "SETUP_PRICE_OFFER_OPTIMIZE_CRON.sql") : "";
const MJS = existsSync(MJS_PATH) ? rd("scripts", "supabase", "schedule-price-offer-optimize-cron.mjs") : "";
for (const [name, src] of [["sql", SQL], ["mjs", MJS]]) {
  check(name + ": job name, schedule, body, timeout", () => src.includes("brain-price-offer-optimize-daily") && src.includes("15 10,11 * * *") && src.includes('{"mode":"price_offer_optimize"}') && /300000/.test(src));
  check(name + ": x-cron-secret header", () => /'x-cron-secret'/.test(src));
  check(name + ": targets brain-ebay-pulse", () => src.includes("/functions/v1/brain-ebay-pulse"));
  check(name + ": no real secret (no JWT, no long hex)", () => !/eyJ[A-Za-z0-9_-]{20,}/.test(src) && !/sk_(live|test)_/.test(src) && !/[a-f0-9]{40,}/i.test(src));
}
check("sql: placeholders only + NOT RUN header", () => SQL.includes("<CRON_SECRET>") && SQL.includes("<SUPABASE_SERVICE_ROLE_KEY>") && /NOT RUN/.test(SQL));
check("sql: replaces only its own job (unschedule by name)", () => /WHERE jobname = 'brain-price-offer-optimize-daily'/.test(SQL) && !/cron\.unschedule\((96|97|111|11[3-7])\)/.test(SQL));
check("mjs: --dry-run masks secrets and never prints env", () => /buildSql\("<SUPABASE_SERVICE_ROLE_KEY>", "<CRON_SECRET>"\)/.test(MJS) && !/console\.log\([^)]*(serviceKey|cronSecret)/.test(MJS));

// ---------------------------------------------------------------------------
// Catalog + runbook
// ---------------------------------------------------------------------------
const CREW = rd("js", "admin", "brain", "crewAutomations.js");
check("crew catalog: plan 54 entry with cron name", () => /plan: "54"/.test(CREW) && CREW.includes("brain-price-offer-optimize-daily"));
check("crew catalog: Bounded price auto (plan 16) still off", () => /name: "Bounded price auto"[\s\S]{0,300}status: "off"/.test(CREW));
const RB_PATH = join(ROOT, "docs", "ops", "price-ads-offer-optimizer.md");
check("runbook exists", () => existsSync(RB_PATH));
const RB = existsSync(RB_PATH) ? rd("docs", "ops", "price-ads-offer-optimizer.md") : "";
check("runbook: cron, mode, health key, rollback, away mode", () => RB.includes("brain-price-offer-optimize-daily") && RB.includes("price_offer_optimize") && RB.includes("price-optimize-fail:<eastern_date>") && /## Rollback/.test(RB) && /[Aa]way mode/.test(RB));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
