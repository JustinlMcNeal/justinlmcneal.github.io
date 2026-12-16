#!/usr/bin/env node
// KK Brain plan 48 sale channel qty sync -- pure core self-test (phase 3) + worker/target source checks (phase 4).
// Run: node scripts/brain/48-sale-channel-qty-sync-selftest.mjs
// Imports the pure core (Node 24 type stripping). No network, no eBay or Amazon calls.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CORE_PATH = join(ROOT, "supabase", "functions", "_shared", "saleChannelSyncCore.ts");
const SRC = readFileSync(CORE_PATH, "utf8").replace(/\r\n/g, "\n");
const C = await import(pathToFileURL(CORE_PATH).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const R = (channel, status, message, extra = {}) => ({ channel, path: channel + "_x", status, message, ...extra });

// Purity
check("core imports nothing but saleChannelSyncTypes (type only)", () => {
  const imports = SRC.split("\n").filter((l) => /^\s*import\s/.test(l));
  return imports.length === 1 && /^import type .* from "\.\/saleChannelSyncTypes\.ts";$/.test(imports[0]);
});
check("no Deno, node:, URL imports or fetch", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:/.test(SRC));

// Current quantity
check("view qty chosen first", () => eq(C.chooseCurrentSellableQty({ viewQty: 4, fnQty: 9 }), { ok: true, qty: 4, source: "view" }));
check("view qty string parsed", () => C.chooseCurrentSellableQty({ viewQty: "3" }).qty === 3);
check("function fallback when view missing", () => eq(C.chooseCurrentSellableQty({ viewQty: null, fnQty: 2 }), { ok: true, qty: 2, source: "function" }));
check("negative function qty clamps to 0", () => C.chooseCurrentSellableQty({ fnQty: -3 }).qty === 0);
check("negative view qty clamps to 0", () => C.chooseCurrentSellableQty({ viewQty: -1 }).qty === 0);
check("fractional qty floors", () => C.chooseCurrentSellableQty({ viewQty: 2.7 }).qty === 2);
check("missing read = failed", () => eq(C.chooseCurrentSellableQty({}), { ok: false, error: "current_qty_read_failed" }));
check("NaN read = failed", () => C.chooseCurrentSellableQty({ viewQty: "abc", fnQty: undefined }).ok === false);

// Direction
check("lower when target below listing", () => C.resolveSyncDirection(5, 2) === "lower");
check("raise when target above listing", () => C.resolveSyncDirection(1, 4) === "raise");
check("match when equal", () => C.resolveSyncDirection(3, 3) === "match");
check("unknown listing + zero target = lower", () => C.resolveSyncDirection(null, 0) === "lower");
check("unknown listing + positive target = raise (guarded)", () => C.resolveSyncDirection(undefined, 2) === "raise");
check("isAlreadyMatched", () => C.isAlreadyMatched(2, 2) && !C.isAlreadyMatched(null, 0) && !C.isAlreadyMatched(1, 2));

// Raise guard
const okRaise = { ebayDoNotList: false, siteOnlyBackorder: false, listingActive: true, actsEnabled: true, raisesToday: 0, raiseCap: 50 };
check("raise allowed when all clear", () => C.evaluateRaiseGuard(okRaise).allowed === true);
check("raise blocked: do-not-list", () => C.evaluateRaiseGuard({ ...okRaise, ebayDoNotList: true }).reason === "do_not_list");
check("raise blocked: site-only backorder", () => C.evaluateRaiseGuard({ ...okRaise, siteOnlyBackorder: true }).reason === "site_only_backorder");
check("raise blocked: listing inactive", () => C.evaluateRaiseGuard({ ...okRaise, listingActive: false }).reason === "listing_inactive");
check("raise blocked: kill switch", () => C.evaluateRaiseGuard({ ...okRaise, actsEnabled: false }).reason === "acts_disabled");
check("raise blocked: cap reached", () => C.evaluateRaiseGuard({ ...okRaise, raisesToday: 50 }).reason === "raise_cap_reached");
check("raise allowed under cap", () => C.evaluateRaiseGuard({ ...okRaise, raisesToday: 49 }).allowed);
check("blocked raise carries raise_deferred hint", () => C.evaluateRaiseGuard({ ...okRaise, actsEnabled: false }).hint === "raise_deferred");
check("missing cap defaults to 50", () => C.resolveRaiseCap(undefined) === 50 && C.evaluateRaiseGuard({ ...okRaise, raiseCap: null, raisesToday: 50 }).allowed === false);
check("raised cap honored", () => C.evaluateRaiseGuard({ ...okRaise, raiseCap: 200, raisesToday: 120 }).allowed);
check("raise never above current sellable", () => C.boundRaiseTarget(9, 4) === 4 && C.boundRaiseTarget(2, 4) === 2);

// Lower guard
check("lower never gated by acts or cap", () => C.evaluateLowerGuard({ listingActive: true }).allowed && C.evaluateLowerGuard({}).allowed);
check("lower skips an ended listing only", () => C.evaluateLowerGuard({ listingActive: false }).allowed === false);

// Ordering
const jobs = [
  { id: "raise5", queuedQty: 5, direction: "raise", availableAt: "2026-12-13T10:00:00Z", createdAt: "2026-12-13T10:00:00Z" },
  { id: "lower3", queuedQty: 3, direction: "lower", availableAt: "2026-12-13T11:00:00Z", createdAt: "2026-12-13T11:00:00Z" },
  { id: "zeroRaiseLate", queuedQty: 0, direction: null, availableAt: "2026-12-13T12:00:00Z", createdAt: "2026-12-13T12:00:00Z" },
  { id: "lower1", queuedQty: 1, direction: "lower", availableAt: "2026-12-13T12:00:00Z", createdAt: "2026-12-13T12:00:00Z" },
  { id: "zeroEarly", queuedQty: 0, direction: "lower", availableAt: "2026-12-13T09:00:00Z", createdAt: "2026-12-13T09:00:00Z" },
  { id: "match2", queuedQty: 2, direction: "match", availableAt: "2026-12-13T08:00:00Z", createdAt: "2026-12-13T08:00:00Z" },
];
const order = C.sortJobsForSend(jobs).map((j) => j.id);
check("zero stock first, then lowers by qty, then match, then raise", () => eq(order, ["zeroEarly", "zeroRaiseLate", "lower1", "lower3", "match2", "raise5"]));
check("sort does not mutate input", () => jobs[0].id === "raise5");
check("ties break by available_at then created_at", () => eq(
  C.sortJobsForSend([
    { id: "b", queuedQty: 2, direction: "lower", availableAt: "2026-12-13T10:00:00Z", createdAt: "2026-12-13T10:00:00Z" },
    { id: "a", queuedQty: 2, direction: "lower", availableAt: "2026-12-13T09:00:00Z", createdAt: "2026-12-13T11:00:00Z" },
    { id: "c", queuedQty: 2, direction: "lower", availableAt: "2026-12-13T10:00:00Z", createdAt: "2026-12-13T09:30:00Z" },
  ]).map((j) => j.id), ["a", "c", "b"]));

// Status aggregation
const ebayOk = R("ebay", "success", "patched qty=2");
const amzGateOff = R("amazon", "dry_run", "Amazon live patch off", { warnings: ["sale_sync_gate_off"] });
const amzAuthPaused = R("amazon", "skipped", "sale_sync_amazon_auth_paused");
check("eBay success + Amazon gate-off dry run = success", () => C.aggregateCoreSyncStatus([ebayOk, amzGateOff]) === "success");
check("eBay success + Amazon auth paused = success", () => C.aggregateCoreSyncStatus([ebayOk, amzAuthPaused]) === "success");
check("gate-off normalizes to skipped", () => C.normalizeTargetResult(amzGateOff).status === "skipped");
check("eBay dry run (gate hint) is not an Amazon pause", () => C.isAmazonPausedResult(R("ebay", "dry_run", "sale_sync_gate_off")) === false);
check("any failed = failed", () => C.aggregateCoreSyncStatus([ebayOk, R("amazon", "failed", "boom")]) === "failed");
check("failed + gate-off = failed", () => C.aggregateCoreSyncStatus([R("ebay", "failed", "x"), amzGateOff]) === "failed");
check("success + manual = partial", () => C.aggregateCoreSyncStatus([ebayOk, R("amazon", "manual", "mapping manual")]) === "partial");
check("all success = success", () => C.aggregateCoreSyncStatus([ebayOk, R("amazon", "success", "ok")]) === "success");
check("preview dry runs = dry_run", () => C.aggregateCoreSyncStatus([R("ebay", "dry_run", "preview"), amzGateOff]) === "dry_run");
check("all paused/skipped = skipped", () => C.aggregateCoreSyncStatus([R("ebay", "skipped", "do_not_list"), amzAuthPaused]) === "skipped");
check("empty = skipped", () => C.aggregateCoreSyncStatus([]) === "skipped");
check("queue status map", () => C.mapCoreStatusToQueueStatus("success") === "succeeded" && C.mapCoreStatusToQueueStatus("partial") === "partial" && C.mapCoreStatusToQueueStatus("failed") === "failed" && C.mapCoreStatusToQueueStatus("skipped") === "skipped" && C.mapCoreStatusToQueueStatus("dry_run") === "dry_run");

// Already matched
check("already-matched result is success", () => C.alreadyMatchedResult("ebay", "ebay_cache", 3).status === "success");
check("variation child already-matched skip = success", () => C.normalizeTargetResult(R("ebay", "skipped", "variation child already matched")).status === "success");
check("Amazon already_matched skip = success", () => C.aggregateCoreSyncStatus([C.normalizeTargetResult(R("amazon", "skipped", "already_matched qty=2")), ebayOk]) === "success");
check("unrelated skip stays skipped", () => C.normalizeTargetResult(R("ebay", "skipped", "do_not_list")).status === "skipped");

// Retry and dead
const now = new Date("2026-12-13T21:00:00Z");
check("backoff table 30/60/120/300/600", () => eq([...C.SALE_SYNC_RETRY_BACKOFF_SECONDS], [30, 60, 120, 300, 600]));
check("retry 1 waits 30s", () => eq(C.nextRetry(1, 6, now), { status: "pending", delaySeconds: 30, availableAt: "2026-12-13T21:00:30.000Z" }));
check("retry 3 waits 120s", () => C.nextRetry(3, 6, now).delaySeconds === 120);
check("retry beyond table caps at 600s", () => C.nextRetry(7, 10, now).delaySeconds === 600);
check("dead at max_attempts", () => C.nextRetry(5, 5, now).status === "dead" && C.nextRetry(6, 5, now).status === "dead");

// Stuck and stale
check("processing 15 min old is stuck", () => C.isStuckProcessing("processing", "2026-12-13T20:45:00Z", now));
check("processing 14 min old is not stuck", () => !C.isStuckProcessing("processing", "2026-12-13T20:46:00Z", now));
check("processing without lock time is stuck", () => C.isStuckProcessing("processing", null, now));
check("pending is never stuck", () => !C.isStuckProcessing("pending", "2026-12-13T10:00:00Z", now));
check("pending older than 30 min is stale", () => C.isStalePending("pending", "2026-12-13T20:29:00Z", now) && !C.isStalePending("pending", "2026-12-13T20:31:00Z", now));

// Health keys (Eastern date)
check("dead key uses Eastern date", () => C.healthDedupeKey("dead", new Date("2026-12-14T03:00:00Z")) === "sale-channel-sync-dead:2026-12-13");
check("stale key uses Eastern date", () => C.healthDedupeKey("stale", new Date("2026-12-14T06:00:00Z")) === "sale-channel-sync-stale:2026-12-14");
check("drift key drift:<variant>:<date>:<hour>", () => C.buildDriftIdempotencyKey("v1", now) === "drift:v1:2026-12-13:16");
check("constants: superseded, raise_deferred", () => C.SALE_SYNC_SUPERSEDED === "superseded" && C.SALE_SYNC_RAISE_DEFERRED_HINT === "raise_deferred");

// ---------- Phase 4: worker + targets (source checks + types runtime) ----------
const FN = join(ROOT, "supabase", "functions");
const rd = (...p) => readFileSync(join(FN, ...p), "utf8").replace(/\r\n/g, "\n");
const ORCH = rd("_shared", "saleChannelSyncOrchestrator.ts");
const TYPES = rd("_shared", "saleChannelSyncTypes.ts");
const EBAY = rd("_shared", "saleChannelSyncEbayTarget.ts");
const AMZ = rd("_shared", "saleChannelSyncAmazonTarget.ts");
const QUEUE = rd("_shared", "saleSyncQueue.ts");
const WORKER = rd("process-sale-channel-sync-queue", "index.ts");
const T = await import(pathToFileURL(join(FN, "_shared", "saleChannelSyncTypes.ts")).href);

check("types: aggregate delegates to core rules", () => /aggregateCoreSyncStatus\(results\)/.test(TYPES) && /mapCoreStatusToQueueStatus\(status\)/.test(TYPES));
check("types runtime: eBay success + Amazon gate-off = success", () => T.aggregateSaleSyncStatus([ebayOk, amzGateOff]) === "success");
check("types runtime: queue map success -> succeeded", () => T.mapOrchestratorStatusToQueueStatus("success") === "succeeded");
check("types runtime: drift job targets eBay only", () => eq(T.filterSaleTargetChannels("kk", ["ebay"]), ["ebay"]) && eq(T.filterSaleTargetChannels("kk", []), ["amazon", "ebay"]));
check("types: drift trigger source", () => /"drift"/.test(TYPES) && /drift_scan/.test(TYPES));

check("orch: reads current sellable at send time (view, then function)", () => /v_inventory_channel_sync_candidates/.test(ORCH) && /available_qty_nonneg/.test(ORCH) && /get_channel_sync_available_qty/.test(ORCH) && /chooseCurrentSellableQty/.test(ORCH));
check("orch: failed read fails the job", () => /current_qty_read_failed/.test(ORCH) && /status: "failed"/.test(ORCH));
check("orch: null product id read from product_variants", () => /from\("product_variants"\)/.test(ORCH) && /product_id_read_failed/.test(ORCH));
check("orch: direction computed and stored", () => /resolveSyncDirection\(/.test(ORCH) && /direction,/.test(ORCH) && /pushedQty: qty/.test(ORCH) && /queuedQty/.test(ORCH));
check("orch: raise guard (do-not-list, backorder, active, acts_enabled, cap)", () => /evaluateRaiseGuard\(/.test(ORCH) && /ebay_do_not_list/.test(ORCH) && /site_only_backorder/.test(ORCH) && /acts_enabled/.test(ORCH) && /sale_sync_raises_today/.test(ORCH) && /sale_sync_raise/.test(ORCH));
check("orch: do-not-list fails closed for raises", () => /ebayDoNotList: p\.ebay_do_not_list !== false/.test(ORCH));
check("orch: deferred raise ends skipped with raise_deferred", () => /SALE_SYNC_RAISE_DEFERRED_HINT/.test(ORCH) && /hint: SALE_SYNC_RAISE_DEFERRED_HINT/.test(ORCH));
check("orch: lowers are not guarded by acts or cap", () => /if \(direction === "raise"\) \{\n\s+const guard = await checkRaiseAllowed/.test(ORCH));
check("orch: raises counted within a run", () => /raisesThisRun\+\+/.test(ORCH));
check("orch: respects job target_channels", () => /input\.targetChannels/.test(ORCH) && /filterSaleTargetChannels\(job\.source_channel, job\.target_channels\)/.test(ORCH));

check("ebay: do-not-list skip kept and runs first", () => EBAY.indexOf("isEbayDoNotListProduct(") > 0 && EBAY.indexOf("isEbayDoNotListProduct(") < EBAY.indexOf("ebay_cache_matched"));
check("ebay: ended listing manual skip kept", () => /ended_needs_relist/.test(EBAY) && /ebay_ended_skip/.test(EBAY));
check("ebay: site-only backorder guard kept", () => /checkSiteBackorderGuard\(/.test(EBAY));
check("ebay: cache already at target = success", () => /isAlreadyMatched\(row\.ebay_current_qty, targetNow\)/.test(EBAY) && /alreadyMatchedResult\("ebay", "ebay_cache_matched"/.test(EBAY));
check("ebay: variation child already-matched = success", () => /already match\/i/.test(EBAY));
check("amazon: AFN/FBA skip and backorder guard kept", () => /isAfn/.test(AMZ) && /checkSiteBackorderGuard\(/.test(AMZ));
check("amazon: gate-off dry run kept (counts as skipped via core)", () => /sale_sync_gate_off/.test(AMZ));
check("amazon: at target with live on skips the write", () => /!effectivePreview && currentQtys\.length && currentQtys\.every\(\(q\) => isAlreadyMatched\(q, targetQty\)\)/.test(AMZ));

check("queue: reclaim RPC + core retry", () => /reclaim_stale_inventory_sale_sync_jobs/.test(QUEUE) && /nextRetry\(/.test(QUEUE) && /nextStatus = "dead"/.test(QUEUE));
check("worker: reclaim at start, limit default 25", () => /reclaimStaleSaleSyncJobs\(serviceClient, 15\)/.test(WORKER) && /DEFAULT_LIMIT = 25/.test(WORKER) && WORKER.indexOf("reclaimStaleSaleSyncJobs(serviceClient") < WORKER.indexOf("claimSaleSyncJobs({"));
check("worker: lowers first inside the batch", () => /sortJobsForSend\(/.test(WORKER) && /expectedDirection\(job\)/.test(WORKER));
check("worker: summary counts every status", () => ["succeeded", "dryRun", "skipped", "partial", "failed", "retrying", "dead", "raiseDeferred", "reclaimed"].every((k) => WORKER.includes(k + ": 0") || WORKER.includes(k + ",")));
check("worker: health notes via brainLog with daily keys", () => /from "\.\.\/_shared\/brainLog\.ts"/.test(WORKER) && /insertDecision\(/.test(WORKER) && /healthDedupeKey\(kind\)/.test(WORKER) && /theme: "health"/.test(WORKER));
check("worker: health note failure is caught (never changes a job)", () => /health_note_failed/.test(WORKER) && /health_read_failed/.test(WORKER));
check("worker: stores queued qty, pushed qty, direction on last_result", () => /queued_qty:/.test(WORKER) && /pushed_qty:/.test(WORKER) && /direction: result\.direction/.test(WORKER));
check("worker: preview default and 401 kept", () => /body\.preview === false/.test(WORKER) && /"unauthorized" \}, 401/.test(WORKER));
check("worker: ads OOS pause after jobs, errors never fail the run", () => /pauseAdsAtZeroSellable\(serviceClient/.test(WORKER) && /ads_oos_pause_failed/.test(WORKER) && WORKER.indexOf("runSaleChannelSync(") < WORKER.indexOf("pauseAdsAtZeroSellable(serviceClient"));
check("no node: imports or brain-safe-act in phase 4 files", () => [ORCH, TYPES, EBAY, AMZ, QUEUE, WORKER].every((s) => !/from "node:/.test(s) && !/brain-safe-act/.test(s)));

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
console.log("brain_sale_channel_qty_sync_core_selftest_passed");
