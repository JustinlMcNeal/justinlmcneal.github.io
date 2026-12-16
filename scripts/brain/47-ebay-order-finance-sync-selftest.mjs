#!/usr/bin/env node
// KK Brain plan 47 eBay order and finance sync -- pure core self-test (phase 3) + phase 4 order-sync + phase 5 finance/webhook/cron/settings checks.
// Run: node scripts/brain/47-ebay-order-finance-sync-selftest.mjs
// Imports the pure core (Node 24 type stripping). No network, no eBay calls.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CORE_PATH = join(ROOT, "supabase", "functions", "_shared", "ebaySyncCore.ts");
const SRC = readFileSync(CORE_PATH, "utf8").replace(/\r\n/g, "\n");
const C = await import(pathToFileURL(CORE_PATH).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NOW = Date.parse("2026-12-14T01:00:00Z");
const MIN = 60 * 1000;

// Purity
check("core has no imports", () => !SRC.split("\n").some((l) => /^\s*import\s/.test(l)));
check("no Deno, node:, URL imports or fetch", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:/.test(SRC));

// Days back
check("days_back clamps 1..90", () => C.clampDaysBack({ days_back: 0 }) === 1 && C.clampDaysBack({ days_back: 500 }) === 90);
check("daysBack alias accepted", () => C.clampDaysBack({ daysBack: "7" }) === 7);
check("days_back default 3", () => C.clampDaysBack({}) === 3 && C.clampDaysBack(null) === 3);

// Windows
check("poll window = last 6 hours", () => { const w = C.pollWindow(NOW); return Date.parse(w.toIso) - Date.parse(w.fromIso) === 6 * 3600 * 1000 && w.toIso === new Date(NOW).toISOString(); });
check("poll window has created + modified filters", () => { const f = C.pollWindow(NOW).filters; return f.length === 2 && f[0].startsWith("creationdate:[") && f[1].startsWith("lastmodifieddate:["); });
check("full window days_back", () => { const w = C.fullWindow(NOW, 3); return Date.parse(w.toIso) - Date.parse(w.fromIso) === 3 * 86400 * 1000; });
check("full window clamps to 90", () => { const w = C.fullWindow(NOW, 400); return Date.parse(w.toIso) - Date.parse(w.fromIso) === 90 * 86400 * 1000; });

// Merge
check("merge by orderId keeps newest modified", () => {
  const a = [{ orderId: "1", lastModifiedDate: "2026-12-13T10:00:00Z", v: "old" }, { orderId: "2", lastModifiedDate: "2026-12-13T10:00:00Z" }];
  const b = [{ orderId: "1", lastModifiedDate: "2026-12-13T12:00:00Z", v: "new" }, { orderId: "3" }];
  const m = C.mergeOrdersById(a, b);
  return m.length === 3 && m.find((o) => o.orderId === "1").v === "new" && eq(m.map((o) => o.orderId), ["1", "2", "3"]);
});
check("merge skips missing orderId and null lists", () => C.mergeOrdersById([{ orderId: "" }, { x: 1 }], null).length === 0);

// Older open orders
check("older open: pending/label_purchased/shipped-no-tracking, oldest first, ebay_api_ only", () => {
  const rows = [
    { session_id: "ebay_api_B", label_status: "pending", created_at: "2026-12-02" },
    { session_id: "ebay_api_A", label_status: "shipped", tracking_number: "", created_at: "2026-12-01" },
    { session_id: "ebay_api_C", label_status: "shipped", tracking_number: "1Z", created_at: "2026-11-01" },
    { session_id: "ebay_D", label_status: "pending", created_at: "2026-10-01" },
    { session_id: "ebay_api_E", label_status: "delivered", created_at: "2026-10-01" },
    { session_id: "ebay_api_F", label_status: "label_purchased", created_at: "2026-12-03" },
  ];
  return eq(C.pickOlderOpenOrders(rows), ["A", "B", "F"]);
});
check("older open: cap 25 and excludes already fetched", () => {
  const rows = Array.from({ length: 40 }, (_, i) => ({ session_id: "ebay_api_" + i, label_status: "pending", created_at: new Date(NOW - (40 - i) * MIN).toISOString() }));
  const p = C.pickOlderOpenOrders(rows, ["0"]);
  return p.length === 25 && p[0] === "1";
});

// Follow-on finance
check("follow-on after full cron sync", () => C.shouldRunFollowOnFinance({ trigger: "cron", orderSyncOk: true, nowMs: NOW }).run === true);
check("follow-on after manual sync", () => C.shouldRunFollowOnFinance({ trigger: "manual", orderSyncOk: true, nowMs: NOW }).run === true);
check("no follow-on when order sync failed", () => eq(C.shouldRunFollowOnFinance({ trigger: "cron", orderSyncOk: false, nowMs: NOW }), { run: false, reason: "order_sync_failed" }));
check("no follow-on on 409", () => C.shouldRunFollowOnFinance({ trigger: "cron", orderSyncOk: true, orderStatus: 409, nowMs: NOW }).reason === "sync_in_progress");
check("no follow-on when eBay disconnected", () => C.shouldRunFollowOnFinance({ trigger: "manual", orderSyncOk: true, ebayDisconnected: true, nowMs: NOW }).reason === "ebay_disconnected");
check("poll with no changes: no finance", () => C.shouldRunFollowOnFinance({ trigger: "poll", orderSyncOk: true, changedOrders: 0, nowMs: NOW }).reason === "poll_no_changes");
check("poll changed + finance 10 min ago: no finance", () => C.shouldRunFollowOnFinance({ trigger: "poll", orderSyncOk: true, changedOrders: 2, lastFinanceSuccessAt: new Date(NOW - 10 * MIN).toISOString(), nowMs: NOW }).reason === "finance_recent");
check("poll changed + finance 31 min ago: finance", () => C.shouldRunFollowOnFinance({ trigger: "poll", orderSyncOk: true, changedOrders: 1, lastFinanceSuccessAt: new Date(NOW - 31 * MIN).toISOString(), nowMs: NOW }).run === true);
check("poll changed + never finance: finance", () => C.shouldRunFollowOnFinance({ trigger: "poll", orderSyncOk: true, changedOrders: 1, lastFinanceSuccessAt: null, nowMs: NOW }).run === true);
check("catchup / after_orders never chain", () => !C.shouldRunFollowOnFinance({ trigger: "catchup", orderSyncOk: true, nowMs: NOW }).run && !C.shouldRunFollowOnFinance({ trigger: "after_orders", orderSyncOk: true, nowMs: NOW }).run);

// Session choice
check("session prefers ebay_api_", () => eq(C.chooseFinanceSession("12-3", ["ebay_12-3", "ebay_api_12-3"]), { sessionId: "ebay_api_12-3", reason: "ebay_api" }));
check("session falls back to legacy ebay_", () => C.chooseFinanceSession("12-3", ["ebay_12-3", "x"]).sessionId === "ebay_12-3");
check("session none / ambiguous / no id", () => C.chooseFinanceSession("9", ["ebay_api_8"]).sessionId === null && C.chooseFinanceSession("9", ["ebay_api_9", "ebay_api_9"]).reason === "ambiguous" && C.chooseFinanceSession("", ["ebay_api_"]).reason === "no_order_id");

// Label order id + net
check("label order id from orderId", () => C.labelOrderId({ orderId: "A1", references: [{ referenceType: "ORDER_ID", referenceId: "B2" }] }) === "A1");
check("label order id from ORDER_ID reference", () => C.labelOrderId({ references: [{ referenceType: "ITEM_ID", referenceId: "X" }, { referenceType: "ORDER_ID", referenceId: "B2" }] }) === "B2");
check("label order id null when absent", () => C.labelOrderId({ references: [] }) === null);
check("net label = debits minus credits", () => {
  const m = C.netLabelCostByOrder([
    { transactionType: "SHIPPING_LABEL", bookingEntry: "DEBIT", orderId: "A", amount: { value: "5.25" } },
    { transactionType: "SHIPPING_LABEL", bookingEntry: "CREDIT", references: [{ referenceType: "ORDER_ID", referenceId: "A" }], amount: { value: "1.00" } },
    { transactionType: "SHIPPING_LABEL", bookingEntry: "DEBIT", references: [{ referenceType: "ORDER_ID", referenceId: "B" }], amount: { value: 4.1 } },
    { transactionType: "SALE", bookingEntry: "CREDIT", orderId: "A", amount: { value: "30" } },
  ]);
  return m.get("A") === 425 && m.get("B") === 410 && m.size === 2;
});
check("net label never below 0", () => C.netLabelCostByOrder([{ transactionType: "SHIPPING_LABEL", bookingEntry: "CREDIT", orderId: "A", amount: { value: "3" } }]).get("A") === 0);
check("write label: shipment exists and differs", () => C.shouldWriteLabelCost({ shipmentExists: true, currentCents: 0, netCents: 425 }) === true);
check("no write: same value / missing shipment / shippo", () => !C.shouldWriteLabelCost({ shipmentExists: true, currentCents: 425, netCents: 425 }) && !C.shouldWriteLabelCost({ shipmentExists: false, netCents: 425 }) && !C.shouldWriteLabelCost({ shipmentExists: true, shippoTransactionId: "s1", currentCents: 0, netCents: 425 }));

// Label known + status
check("label known when cost > 0", () => C.isLabelKnown({ labelCostCents: 425, labelStatus: "shipped" }));
check("shipped with cost 0 = unknown", () => !C.isLabelKnown({ labelCostCents: 0, labelStatus: "shipped" }) && !C.isLabelKnown({ labelCostCents: null, labelStatus: "label_purchased" }));
check("pending/delivered with cost 0 = known", () => C.isLabelKnown({ labelCostCents: 0, labelStatus: "pending" }) && C.isLabelKnown({ labelCostCents: null, labelStatus: "delivered" }));
check("finance status partial when SALE + label unknown", () => C.financeStatus({ hasSale: true, labelKnown: false }) === "partial");
check("finance status settled / pending / refunded", () => C.financeStatus({ hasSale: true, labelKnown: true }) === "settled" && C.financeStatus({ hasSale: false, labelKnown: true }) === "pending" && C.financeStatus({ hasSale: true, labelKnown: true, refundedOrCanceled: true }) === "refunded");

// Latest SALE
check("latest SALE by transaction_date then synced_at", () => {
  const rows = [
    { id: 1, transaction_type: "SALE", transaction_date: "2026-12-01", synced_at: "2026-12-02" },
    { id: 2, transaction_type: "SALE", transaction_date: "2026-12-03", synced_at: "2026-12-03T01:00:00Z" },
    { id: 3, transaction_type: "SALE", transaction_date: "2026-12-03", synced_at: "2026-12-03T05:00:00Z" },
    { id: 4, transaction_type: "REFUND", transaction_date: "2026-12-09", synced_at: "2026-12-09" },
  ];
  return C.latestSaleRow(rows).id === 3;
});
check("latest SALE null when none", () => C.latestSaleRow([{ transaction_type: "REFUND" }]) === null && C.latestSaleRow([]) === null);

// Month fees
check("month fee: new month writes", () => C.monthFeeUpdate({ existingCents: null, recomputedCents: 500, windowCoversMonth: false }).write);
check("month fee: unchanged skips", () => C.monthFeeUpdate({ existingCents: 500, recomputedCents: 500, windowCoversMonth: true }).reason === "unchanged");
check("month fee: larger total writes", () => C.monthFeeUpdate({ existingCents: 500, recomputedCents: 700, windowCoversMonth: false }).write);
check("month fee: smaller partial total refused", () => eq(C.monthFeeUpdate({ existingCents: 900, recomputedCents: 400, windowCoversMonth: false }), { write: false, reason: "smaller_partial_total" }));
check("month fee: smaller full-month total writes", () => C.monthFeeUpdate({ existingCents: 900, recomputedCents: 400, windowCoversMonth: true }).write);

// Locks
check("lock fresh at 9 min, stale at 10 min", () => !C.isLockStale(new Date(NOW - 9 * MIN).toISOString(), NOW) && C.isLockStale(new Date(NOW - 10 * MIN).toISOString(), NOW));
check("acquire: free, same owner, stale takeover", () => C.canAcquireLock(null, "a", NOW) && C.canAcquireLock({ owner: "a", locked_at: NOW }, "a", NOW) && C.canAcquireLock({ owner: "b", locked_at: NOW - 11 * MIN }, "a", NOW));
check("acquire: held by other = conflict", () => !C.canAcquireLock({ owner: "b", locked_at: NOW - 2 * MIN }, "a", NOW));

// Retries
check("retryable: 429 and 5xx only", () => C.isRetryableStatus(429) && C.isRetryableStatus(500) && C.isRetryableStatus(503) && !C.isRetryableStatus(400) && !C.isRetryableStatus(404) && !C.isRetryableStatus(200));
check("backoff 2 s then 5 s", () => C.retryDelayMs(1) === 2000 && C.retryDelayMs(2) === 5000 && C.retryDelayMs(5) === 5000);
check("Retry-After seconds honored, capped at 20 s", () => C.retryDelayMs(1, "7") === 7000 && C.retryDelayMs(1, "120") === 20000);
check("Retry-After HTTP date", () => C.retryDelayMs(1, new Date(NOW + 3000).toUTCString(), NOW) === 3000);
check("bad Retry-After falls back", () => C.retryDelayMs(2, "soon") === 5000);
check("max 3 tries total", () => C.shouldRetry(429, 1) && C.shouldRetry(502, 2) && !C.shouldRetry(502, 3) && !C.shouldRetry(400, 1));

// Health
check("eastern date across UTC midnight", () => C.easternDate(Date.parse("2026-12-14T03:00:00Z")) === "2026-12-13" && C.easternDate(Date.parse("2026-12-14T06:00:00Z")) === "2026-12-14");
check("health keys per Eastern day", () => {
  const t = Date.parse("2026-12-14T03:00:00Z");
  return C.healthDedupeKey("order_fail", t) === "ebay-order-sync-fail:2026-12-13"
    && C.healthDedupeKey("finance_fail", t) === "ebay-finance-sync-fail:2026-12-13"
    && C.healthDedupeKey("finance_stale", t) === "ebay-finance-sync-stale:2026-12-13"
    && C.healthDedupeKey("poll_stale", t) === "ebay-order-poll-stale:2026-12-13"
    && C.healthDedupeKey("unmatched_lines", t) === "ebay-unmatched-lines:2026-12-13";
});
check("finance stale over 6 hours", () => !C.isFinanceStale(new Date(NOW - 5 * 60 * MIN).toISOString(), NOW) && C.isFinanceStale(new Date(NOW - 7 * 60 * MIN).toISOString(), NOW) && C.isFinanceStale(null, NOW));
check("poll stale over 30 min only when cron active", () => C.isPollStale(new Date(NOW - 31 * MIN).toISOString(), NOW, true) && !C.isPollStale(new Date(NOW - 20 * MIN).toISOString(), NOW, true) && !C.isPollStale(null, NOW, false));
check("run error trimmed to 300 and bearer redacted", () => { const e = C.runErrorText(new Error("Bearer abc.def " + "x".repeat(400))); return e.length === 300 && !e.includes("abc.def"); });

// ---------- phase 4: existing-order shipment refresh (pure) ----------
check("shipment patch never includes label_cost_cents", () => {
  const r = C.buildExistingShipmentPatch({ label_status: "label_purchased", tracking_number: "" }, "shipped", { shipmentTrackingNumber: "9400", shippingCarrierCode: "USPS", shippingServiceCode: "USPSGround", shippedDate: "2026-12-12T10:00:00Z", label_cost_cents: 999 });
  return !("label_cost_cents" in r.patch) && r.patch.label_status === "shipped" && r.patch.tracking_number === "9400" && r.patch.carrier === "USPS" && r.patch.service === "USPSGround" && r.patch.shipped_at === "2026-12-12T10:00:00Z" && r.trackingChanged && r.statusChanged;
});
check("shipment patch: unchanged tracking = empty patch", () => {
  const r = C.buildExistingShipmentPatch({ label_status: "shipped", tracking_number: "9400", carrier: "USPS", service: "G", shipped_at: "2026-12-12T10:00:00.000Z" }, "shipped", { shipmentTrackingNumber: "9400", shippingCarrierCode: "USPS", shippingServiceCode: "G", shippedDate: "2026-12-12T10:00:00Z" });
  return Object.keys(r.patch).length === 0 && !r.trackingChanged && !r.statusChanged;
});
check("shipment patch: never moves backwards, cancel wins", () =>
  Object.keys(C.buildExistingShipmentPatch({ label_status: "delivered" }, "shipped", null).patch).length === 0
  && Object.keys(C.buildExistingShipmentPatch({ label_status: "shipped" }, "label_purchased", null).patch).length === 0
  && C.buildExistingShipmentPatch({ label_status: "shipped" }, "cancelled", null).patch.label_status === "cancelled");
check("shipment patch: empty eBay values never blank existing tracking", () => {
  const r = C.buildExistingShipmentPatch({ label_status: "shipped", tracking_number: "1Z" }, "shipped", { shipmentTrackingNumber: "", shippingCarrierCode: null });
  return Object.keys(r.patch).length === 0;
});
check("fulfillment fetch only when shipped/label_purchased and tracking or shipped_at missing", () =>
  C.needsFulfillmentFetch({ label_status: "shipped", tracking_number: "" }, "shipped")
  && C.needsFulfillmentFetch(null, "label_purchased")
  && !C.needsFulfillmentFetch({ label_status: "shipped", tracking_number: "1Z", shipped_at: "2026-12-01" }, "shipped")
  && !C.needsFulfillmentFetch({ label_status: "pending" }, "pending")
  && !C.needsFulfillmentFetch({ label_status: "delivered", tracking_number: "1Z", shipped_at: "2026-12-01" }, "shipped"));

// ---------- phase 4: source checks (Deno files, static only) ----------
const FN = join(ROOT, "supabase", "functions");
const ORD = readFileSync(join(FN, "ebay-sync-orders", "index.ts"), "utf8").replace(/\r\n/g, "\n");
const CA = readFileSync(join(FN, "_shared", "ebayOrderCancelAware.ts"), "utf8").replace(/\r\n/g, "\n");
const noNode = (src) => !/from\s+["']node:/.test(src);
check("orders: no node: imports", () => noNode(ORD) && noNode(CA));
check("orders: poll mode + created/modified windows merged", () => /mode === "poll"|=== "poll" \? "poll"/.test(ORD) && /pollWindow\(/.test(ORD) && /fullWindow\(/.test(ORD) && /mergeOrdersById\(/.test(ORD) && /window\.filters/.test(ORD));
check("orders: days_back or daysBack clamped", () => /clampDaysBack\(/.test(ORD));
check("orders: orders lock via RPC, 409 sync_in_progress, release in finally", () =>
  /rpc\("acquire_ebay_sync_lock", \{ p_job: "orders"/.test(ORD) && /rpc\("release_ebay_sync_lock"/.test(ORD)
  && /sync_in_progress/.test(ORD) && /status: 409/.test(ORD) && /finally \{[\s\S]*releaseOrdersLock/.test(ORD));
check("orders: run row in ebay_sync_runs (start + finish)", () => /from\("ebay_sync_runs"\)\s*\.insert\(\{ job: "orders"/.test(ORD) && /finishRunRow\(supabase, runId/.test(ORD) && /runErrorText/.test(ORD));
check("orders: retries via core helpers", () => /shouldRetry\(/.test(ORD) && /retryDelayMs\(/.test(ORD) && /retry-after/i.test(ORD));
check("orders: older open refresh full-only, single failure not fatal", () => /pickOlderOpenOrders\(/.test(ORD) && /if \(mode === "full"\) \{\s*try/.test(ORD) && /olderFailed\+\+/.test(ORD));
check("orders: observation refresh full-only", () => /if \(mode === "full"\) \{\s*obsRefresh = await refreshMarketplaceObservationsAfterSync/.test(ORD));
check("orders: cron secret (poll + full, phase 7) else admin or service role", () => /const cronOk = requireCronSecret\(req\)/.test(ORD) && /requireAdminJson/.test(ORD));
check("orders: plan 48 handoff kept (sale hold then enqueue)", () => /applyEbaySaleHoldsAfterIngest\(/.test(ORD));
check("orders: health notes order-fail + unmatched lines", () => /healthDedupeKey\("order_fail"/.test(ORD) && /healthDedupeKey\("unmatched_lines"/.test(ORD) && /insertDecision\(/.test(ORD));
check("orders: follow-on finance via throttle helper (phase 5)", () =>
  /shouldRunFollowOnFinance\(/.test(ORD) && /functions\/v1\/ebay-sync-finances/.test(ORD)
  && /days_back: FOLLOW_ON_FINANCE_DAYS_BACK, trigger: "after_orders"/.test(ORD) && !/TODO\(plan 47 phase 5\)/.test(ORD));
check("orders: follow-on only after success, lock released + run row finished first", () => {
  const fin = ORD.indexOf("finishRunRow(supabase, runId, ok, orderCounts");
  const rel = ORD.indexOf("releaseOrdersLock(supabase, lockOwner)", fin);
  const notOk = ORD.indexOf("if (!ok) {\n    return new Response(", rel);
  const call = ORD.indexOf("callFollowOnFinance(gate.reason)");
  return fin > 0 && rel > fin && notOk > rel && call > notOk;
});
check("orders: finance failure only recorded (never throws, counts patched)", () =>
  /follow_on_finance: followOn/.test(ORD) && /patchRunCounts\(supabase, runId/.test(ORD) && /async function callFollowOnFinance[\s\S]*?catch \(e\)/.test(ORD));
check("orders: stale health keys on full runs", () => /"finance_stale"/.test(ORD) && /"poll_stale"/.test(ORD) && /isFinanceStale\(/.test(ORD) && /isPollStale\(/.test(ORD));
check("orders: new-order shipment insert never overwrites an existing shipment", () => /ignoreDuplicates: true \}\);\s*\n\s*if \(shipErr\)/.test(ORD));
check("cancel-aware: tracking refresh, no label_cost_cents update, missing-line insert", () =>
  /buildExistingShipmentPatch\(/.test(CA) && /fetchFulfillments/.test(CA) && /buildLineRow/.test(CA)
  && /\.update\(patch\)/.test(CA) && !/upsert\(\{\s*stripe_checkout_session_id: sessionId,[\s\S]{0,200}label_status/.test(CA));
check("cancel-aware: cancel release + refund + variant repair kept", () => /applyEbaySaleReleasesAfterCancel\(/.test(CA) && /applyEbayRefundToOrdersRaw\(/.test(CA) && /repairEbayLineItemVariants\(/.test(CA));
check("cancel-aware: full unshipped refund also releases holds", () => /isEbayOrderFullyRefunded\(/.test(CA) && /shouldReleaseHold/.test(CA) && /eBay full refund before ship/.test(CA) && /localShipmentLooksShipped\(/.test(CA));
check("orders: new fully refunded orders skip the sale hold", () => /isEbayOrderFullyRefunded\(order\)/.test(ORD));
const CRON = readFileSync(join(ROOT, "supabase", "SETUP_EBAY_ORDER_POLL_CRON.sql"), "utf8");
check("poll cron SQL: name, schedule, body, timeout, placeholder secret", () =>
  CRON.includes("'ebay-sync-orders-poll-every-5m'") && CRON.includes("'2-57/5 * * * *'") && CRON.includes(`'{"mode":"poll","trigger":"poll"}'`)
  && /timeout_milliseconds := 120000/.test(CRON) && CRON.includes("<CRON_SECRET>") && CRON.includes("<SUPABASE_SERVICE_ROLE_KEY>"));

// ---------- phase 5: finance, webhook, crons, settings, catalog (static only) ----------
const FIN = readFileSync(join(FN, "ebay-sync-finances", "index.ts"), "utf8").replace(/\r\n/g, "\n");
const WH = readFileSync(join(FN, "ebay-webhook", "index.ts"), "utf8").replace(/\r\n/g, "\n");
check("webhook: new fully refunded orders skip the sale hold", () => /isEbayOrderFullyRefunded\(order\)/.test(WH));
const strip = (src) => src.replace(/\/\/.*$/gm, "");
check("finance: no node: imports; shared getAccessToken + 5 min reuse", () =>
  noNode(FIN) && /import \{ getAccessToken as sharedGetAccessToken \} from "..\/_shared\/ebayUtils.ts"/.test(FIN)
  && /expiresAt - 5 \* 60 \* 1000/.test(FIN) && !/grant_type: "refresh_token"/.test(FIN));
check("finance: cron secret (phase 7) else admin or service role (401, requireAdminJson)", () =>
  /const cronOk = requireCronSecret\(req\)/.test(FIN) && /status: 401/.test(FIN) && /requireAdminJson\(/.test(FIN) && /isServiceRoleBearer\(/.test(FIN));
check("finance: finances lock, 409 sync_in_progress, release in finally", () =>
  /rpc\("acquire_ebay_sync_lock", \{ p_job: "finances"/.test(FIN) && /rpc\("release_ebay_sync_lock", \{ p_job: "finances"/.test(FIN)
  && /sync_in_progress/.test(FIN) && /status: 409/.test(FIN) && /finally \{[\s\S]*releaseFinancesLock/.test(FIN));
check("finance: days_back/daysBack clamp + trigger values", () =>
  /clampDaysBack\(/.test(FIN) && /"after_orders"/.test(FIN) && /"catchup"/.test(FIN));
check("finance: session link + label helpers from core", () =>
  /chooseFinanceSession\(/.test(FIN) && /labelOrderId\(/.test(FIN) && /netLabelCostByOrder\(/.test(FIN) && /shouldWriteLabelCost\(/.test(FIN)
  && /shippo_transaction_id/.test(FIN) && !/if \(!shipment\.label_cost_cents\)/.test(FIN));
check("finance: label rows stored in ebay_finance_transactions", () => /txn\.transactionType === "SHIPPING_LABEL"[\s\S]{0,400}financeRows\.push/.test(FIN));
check("finance: monthly fee update via monthFeeUpdate (no smaller partial)", () => /monthFeeUpdate\(/.test(FIN) && /windowCoversMonth/.test(FIN) && /\.from\("expenses"\)\.update\(/.test(FIN));
check("finance: upsert failure -> 500 success:false", () => /upsertErrors\.length[\s\S]{0,40}throw new Error/.test(FIN) && /success: false[\s\S]{0,120}status: 500/.test(FIN));
check("finance: retries via core helpers", () => /shouldRetry\(/.test(FIN) && /retryDelayMs\(/.test(FIN) && /retry-after/i.test(FIN));
check("finance: run row + fail health note", () =>
  /from\("ebay_sync_runs"\)\s*\.insert\(\{ job: "finances"/.test(FIN) && /finishRunRow\(supabase, runId/.test(FIN)
  && /healthDedupeKey\("finance_fail"/.test(FIN) && /runErrorText/.test(FIN));
check("finance: no buyer or token data in run counts", () => !/buyer|access_token:|refresh_token/.test(strip(FIN).match(/const counts = \(\) => \(\{[\s\S]*?\}\);/)?.[0] || "x buyer"));
check("webhook: existing shipment keeps label_cost_cents (insert only if absent)", () =>
  /from\("fulfillment_shipments"\)\s*\.upsert\(shipmentRow, \{ onConflict: "stripe_checkout_session_id", ignoreDuplicates: true \}\)/.test(WH)
  && !/label_cost_cents\s*:\s*[^0\s]/.test(strip(WH).replace(/label_cost_cents: 0,/g, "")));
const FCRON = readFileSync(join(ROOT, "supabase", "SETUP_EBAY_FINANCES_CRON.sql"), "utf8");
const OCRON = readFileSync(join(ROOT, "supabase", "SETUP_EBAY_SYNC_CRON.sql"), "utf8");
check("finance cron 97: 20 6, 90-day catchup, timeout 120000, placeholder", () =>
  FCRON.includes("'20 6 * * *'") && FCRON.includes(`'{"days_back":90,"trigger":"catchup"}'`) && /timeout_milliseconds := 120000/.test(FCRON)
  && (FCRON.includes("<SUPABASE_SERVICE_ROLE_KEY>") || FCRON.includes("<SUPABASE_ANON_KEY>")) && !/eyJ[A-Za-z0-9_-]{20,}/.test(FCRON));
check("order cron 96: 0 */2, days_back 3, timeout 120000, placeholder", () =>
  OCRON.includes("'0 */2 * * *'") && /"days_back": 3/.test(OCRON) && /timeout_milliseconds := 120000/.test(OCRON)
  && (OCRON.includes("<SUPABASE_SERVICE_ROLE_KEY>") || OCRON.includes("<SUPABASE_ANON_KEY>")) && !/eyJ[A-Za-z0-9_-]{20,}/.test(OCRON));
const SET = readFileSync(join(ROOT, "pages", "admin", "settings.html"), "utf8");
check("settings: eBay sync buttons send the session token, finance 90 days", () =>
  /async function ebaySyncHeaders\(\)[\s\S]{0,300}session\?\.access_token/.test(SET)
  && (SET.match(/headers: await ebaySyncHeaders\(\)/g) || []).length === 2
  && /ebay-sync-finances`[\s\S]{0,200}days_back: 90/.test(SET)
  && !/ebay-sync-(orders|finances)`, \{\s*method: "POST",\s*headers: \{ "Authorization": `Bearer \$\{""\}`/.test(SET));
const JSO = readFileSync(join(ROOT, "js", "admin", "lineItemsOrders", "ebayOrderSync.js"), "utf8");
const JSC = readFileSync(join(ROOT, "js", "admin", "brain", "crewAutomations.js"), "utf8");
check("catalog/UI text: 5-minute poll + finance after orders", () =>
  /poll every 5 min/i.test(JSO) && /finance follows/i.test(JSO)
  && /Poll every 5 minutes/.test(JSC) && /After order syncs, plus daily 06:20 UTC catch-up/.test(JSC));

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
console.log("brain_ebay_order_finance_sync_core_selftest_passed");
