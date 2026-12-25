// ebay-sync-orders — Pull eBay orders via Fulfillment API, upsert to orders_raw + line_items_raw
// Now includes: product matching (fuzzy title → KK code), fulfillment/tracking capture
// Plan 47 (brain/47-ebay-order-finance-sync phases 4 and 5):
//   - mode "poll" (cron every 5 min): orders created OR modified in the last 6 hours, merged by
//     orderId; same idempotent insert/update, sale hold (plan 48 enqueue), cancel and refund path;
//     no older-open refresh, no observation refresh.
//   - full runs (2-hour cron 96 / manual): created + modified orders in days_back (days_back or
//     daysBack, clamp 1..90), plus up to 25 older open / untracked ebay_api_ orders, oldest first.
//   - "orders" lock via acquire_ebay_sync_lock (409 sync_in_progress), released in finally.
//   - eBay calls retried on 429/5xx (max 3 tries, Retry-After capped 20 s, else 2 s then 5 s).
//   - one ebay_sync_runs row per run (no token, header or buyer data).
//   - health notes: ebay-order-sync-fail:<ET date>, info bell ebay-unmatched-lines:<ET date>;
//     a failed note never changes the sync result.
//   - auth: admin / service role (requireAdminJson), or CRON_SECRET for mode "poll".
//   - phase 5: after the run row is finished and the lock released, follow-on finance
//     (ebay-sync-finances, service role, days_back 30, trigger after_orders, awaited) after every
//     successful full/manual run, and after a poll only when it changed >= 1 order and the last
//     successful finance run is older than 30 min (shouldRunFollowOnFinance). Never after a
//     failed / 409 / disconnected order sync. A finance failure is recorded in the response and
//     run counts (follow_on_finance) only. Full runs also check ebay-finance-sync-stale and
//     ebay-order-poll-stale health keys.
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import {
  corsHeaders,
  createServiceClient,
  getAccessToken,
  resolveEbayProductCode,
  EBAY_API,
  KKProduct,
} from "../_shared/ebayUtils.ts";
import { upsertEbayCancelObservations } from "../_shared/marketplaceObservationSync.ts";
import { finalizeKkOrderReservations, shouldFinalizeOnLabelStatus } from "../_shared/finalizeKkReservations.ts";
import {
  isEbayOrderCanceled,
  isEbayOrderFullyRefunded,
  updateExistingEbayOrderFromApi,
  type EbayFulfillmentLike,
} from "../_shared/ebayOrderCancelAware.ts";
import { refreshMarketplaceObservationsAfterSync } from "../_shared/marketplaceObservationRefresh.ts";
import { applyEbaySaleHoldsAfterIngest } from "../_shared/marketplaceSaleHold.ts";
import {
  loadEbayVariantHints,
  resolveEbayLineItemVariant,
  type ProductVariantHint,
} from "../_shared/ebayOrderVariantResolve.ts";
import { ebayLinePriceFields, ebayOrderItemCount } from "../_shared/ebayOrderLinePrice.ts";
import { requireCronSecret } from "../_shared/amazonSyncCronUtils.ts";
import { insertDecision } from "../_shared/brainLog.ts";
import {
  clampDaysBack,
  easternDate,
  fullWindow,
  healthDedupeKey,
  HEALTH_KEY_PREFIX,
  mergeOrdersById,
  pickOlderOpenOrders,
  pollWindow,
  isFinanceStale,
  isPollStale,
  retryDelayMs,
  runErrorText,
  shouldRetry,
  shouldRunFollowOnFinance,
  FOLLOW_ON_FINANCE_DAYS_BACK,
  type HealthKind,
  type OlderOpenCandidate,
  type OrderWindow,
  type SyncTrigger,
} from "../_shared/ebaySyncCore.ts";

// deno-lint-ignore no-explicit-any
type Db = any;
type SyncMode = "poll" | "full";

const LOG = "[ebay-sync]";
const FULL_DAYS_BACK_DEFAULT = 7; // unchanged default when no days_back is sent
const UNMATCHED_LOOKBACK_DAYS = 7;

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * GET an eBay URL with retries on 429 / 5xx / network error (max 3 tries total).
 * Retry-After (capped 20 s) else 2 s then 5 s, via ebaySyncCore helpers. Returns the last response.
 */
async function ebayGet(url: string, accessToken: string): Promise<Response> {
  let attempt = 0;
  while (true) {
    attempt++;
    let resp: Response | null = null;
    try {
      resp = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    } catch (err) {
      if (attempt < 3) {
        const wait = retryDelayMs(attempt, null, Date.now());
        console.warn(`${LOG} network error (try ${attempt}), retrying in ${wait} ms: ${errMsg(err)}`);
        await sleep(wait);
        continue;
      }
      throw err;
    }
    if (resp.ok || !shouldRetry(resp.status, attempt)) return resp;
    const wait = retryDelayMs(attempt, resp.headers.get("retry-after"), Date.now());
    console.warn(`${LOG} eBay ${resp.status} (try ${attempt}), retrying in ${wait} ms`);
    try { await resp.body?.cancel(); } catch { /* ignore */ }
    await sleep(wait);
  }
}

/** Fetch one filter's orders from eBay Fulfillment API (paged). */
async function fetchEbayOrdersByFilter(accessToken: string, filter: string): Promise<Record<string, unknown>[]> {
  const orders: Record<string, unknown>[] = [];
  let offset = 0;
  const limit = 50;

  while (true) {
    const url = `${EBAY_API}/sell/fulfillment/v1/order?filter=${encodeURIComponent(filter)}&limit=${limit}&offset=${offset}`;
    const resp = await ebayGet(url, accessToken);

    if (!resp.ok) {
      const errText = await resp.text();
      console.error(`${LOG} API error ${resp.status}:`, errText.slice(0, 500));
      throw new Error(`eBay API ${resp.status}: ${errText.slice(0, 200)}`);
    }

    const data = await resp.json();
    const pageOrders = (data.orders || []) as Record<string, unknown>[];
    orders.push(...pageOrders);

    console.log(`${LOG} Fetched ${pageOrders.length} orders (${filter.split(":")[0]}, offset=${offset}, total=${data.total})`);

    if (offset + limit >= (data.total || 0)) break;
    offset += limit;
  }

  return orders;
}

/** Created + modified orders in the window, merged by orderId (newest modified copy kept). */
async function fetchEbayOrdersWindow(accessToken: string, window: OrderWindow): Promise<Record<string, unknown>[]> {
  const lists: Record<string, unknown>[][] = [];
  for (const filter of window.filters) {
    lists.push(await fetchEbayOrdersByFilter(accessToken, filter));
  }
  return mergeOrdersById(...(lists as { orderId?: string | null; lastModifiedDate?: string | null }[][])) as Record<
    string,
    unknown
  >[];
}

/** Fetch one order by id (older open refresh). Throws on failure (caller logs, not fatal). */
async function fetchEbayOrderById(accessToken: string, orderId: string): Promise<Record<string, unknown>> {
  const resp = await ebayGet(`${EBAY_API}/sell/fulfillment/v1/order/${encodeURIComponent(orderId)}`, accessToken);
  if (!resp.ok) {
    const t = await resp.text();
    throw new Error(`eBay API ${resp.status}: ${t.slice(0, 120)}`);
  }
  return (await resp.json()) as Record<string, unknown>;
}

/** Convert cents from eBay amount string (e.g., "12.99") */
function toCents(amount: string | number | undefined): number {
  if (amount == null) return 0;
  return Math.round(parseFloat(String(amount)) * 100);
}

/** Fetch shipping fulfillments (tracking) for a specific order */
async function fetchOrderFulfillments(
  accessToken: string,
  orderId: string
): Promise<Record<string, unknown>[]> {
  try {
    const url = `${EBAY_API}/sell/fulfillment/v1/order/${orderId}/shipping_fulfillment`;
    const resp = await ebayGet(url, accessToken);
    if (!resp.ok) return [];
    const data = await resp.json();
    return (data.fulfillments || []) as Record<string, unknown>[];
  } catch {
    return [];
  }
}

/** Build a line_items_raw row for an eBay line item (shared by new orders and missing-line insert). */
function buildEbayLineRow(
  sessionId: string,
  order: Record<string, unknown>,
  item: Record<string, unknown>,
  products: KKProduct[],
  variantHints: ProductVariantHint[],
): { row: Record<string, unknown>; matched: boolean; productCode: string | null; title: string } {
  const ebayTitle = (item.title as string) || "Unknown";
  const productCode = resolveEbayProductCode(ebayTitle, (item.sku as string) || null, products);
  const matchedProduct = productCode ? products.find((p) => p.code === productCode) : null;
  const resolvedVariant = resolveEbayLineItemVariant(item, productCode, variantHints);
  const row = {
    stripe_checkout_session_id: sessionId,
    stripe_line_item_id: `ebay_li_${item.lineItemId}`,
    product_id: productCode || null,
    product_name: matchedProduct?.name || ebayTitle,
    variant: resolvedVariant.variant,
    variant_sku: resolvedVariant.variant_sku,
    variant_title: resolvedVariant.variant_title,
    variant_id: resolvedVariant.variant_id,
    selected_options: resolvedVariant.selected_options,
    ...ebayLinePriceFields(item),
    order_date: order.creationDate as string,
  };
  return { row, matched: !!productCode, productCode, title: ebayTitle };
}

// ---------- lock, run row, health (never expose tokens / headers / buyer data) ----------

type LockResult = { ok: true; held: boolean } | { ok: false; conflict: boolean; error?: string };

function isMissingFunction(err: { code?: string; message?: string } | null): boolean {
  const code = String(err?.code || "");
  const msg = String(err?.message || "");
  return code === "PGRST202" || code === "42883" || /could not find the function/i.test(msg);
}

async function acquireOrdersLock(sb: Db, owner: string): Promise<LockResult> {
  const { data, error } = await sb.rpc("acquire_ebay_sync_lock", { p_job: "orders", p_owner: owner });
  if (error) {
    if (isMissingFunction(error)) {
      // Migration 20270232 not applied yet: run without a lock rather than stop order sync.
      console.warn(`${LOG} lock function missing; running without lock`);
      return { ok: true, held: false };
    }
    return { ok: false, conflict: false, error: error.message };
  }
  return data === true ? { ok: true, held: true } : { ok: false, conflict: true };
}

async function releaseOrdersLock(sb: Db, owner: string): Promise<void> {
  try {
    const { error } = await sb.rpc("release_ebay_sync_lock", { p_job: "orders", p_owner: owner });
    if (error) console.warn(`${LOG} lock release failed: ${error.message}`);
  } catch (e) {
    console.warn(`${LOG} lock release failed: ${errMsg(e)}`);
  }
}

async function startRunRow(sb: Db, trigger: SyncTrigger, daysBack: number | null): Promise<string | null> {
  try {
    const { data, error } = await sb
      .from("ebay_sync_runs")
      .insert({ job: "orders", trigger, days_back: daysBack, started_at: new Date().toISOString() })
      .select("id")
      .single();
    if (error) {
      console.warn(`${LOG} run row insert failed: ${error.message}`);
      return null;
    }
    return (data as { id: string }).id;
  } catch (e) {
    console.warn(`${LOG} run row insert failed: ${errMsg(e)}`);
    return null;
  }
}

async function finishRunRow(
  sb: Db,
  runId: string | null,
  ok: boolean,
  counts: Record<string, unknown>,
  error: string | null,
): Promise<void> {
  if (!runId) return;
  try {
    const { error: upErr } = await sb
      .from("ebay_sync_runs")
      .update({ finished_at: new Date().toISOString(), ok, counts, error: error ? runErrorText(error) : null })
      .eq("id", runId);
    if (upErr) console.warn(`${LOG} run row finish failed: ${upErr.message}`);
  } catch (e) {
    console.warn(`${LOG} run row finish failed: ${errMsg(e)}`);
  }
}

/** One health decision + bell per Eastern day (ebay-order-sync-fail:<date>). Never throws. */
async function writeOrderSyncFailNote(
  sb: Db,
  info: { mode: SyncMode; trigger: SyncTrigger; error: string },
  nowMs: number,
): Promise<{ written: boolean; error: string | null }> {
  const dedupeKey = healthDedupeKey("order_fail", nowMs);
  const etDate = easternDate(nowMs);
  const title = "eBay order sync failed";
  const detail = `The eBay order sync (${info.mode}, ${info.trigger}) failed: ${runErrorText(info.error).slice(0, 200)}. New eBay sales may reach the qty sync late until the next successful run.`;
  const propose = "Check ebay_sync_runs (job orders) and the ebay-sync-orders logs; the next poll or 2-hour run retries automatically.";
  try {
    const res = await insertDecision(sb, {
      actor: "ebay-order-sync",
      lever: "health",
      usage_class: "light",
      status: "proposed",
      platform: "ebay",
      dedupe_key: dedupeKey,
      issue_key: HEALTH_KEY_PREFIX.order_fail,
      proposal: propose,
      rationale: detail,
      metrics_before: { plan: "brain/47", mode: info.mode, trigger: info.trigger, et_date: etDate },
    });
    const { data, error } = await sb
      .from("brain_notifications")
      .upsert({
        dedupe_key: dedupeKey,
        theme: "health",
        severity: "action",
        sku: null,
        title,
        detail,
        propose,
        created_for_date: etDate,
        decision_id: res.id,
        payload: { item_id: HEALTH_KEY_PREFIX.order_fail, propose_only: true, plan: "brain/47", mode: info.mode, trigger: info.trigger },
      }, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("dedupe_key");
    if (error) return { written: false, error: error.message };
    return { written: (data || []).length > 0, error: null };
  } catch (e) {
    const msg = errMsg(e);
    console.warn(`${LOG} health_note_failed order_fail: ${msg}`);
    return { written: false, error: msg };
  }
}

/** Info bell when eBay lines in the last 7 days have no product match (ebay-unmatched-lines:<date>). Never throws. */
async function writeUnmatchedLinesNote(sb: Db, nowMs: number): Promise<{ written: boolean; count: number; error: string | null }> {
  const dedupeKey = healthDedupeKey("unmatched_lines", nowMs);
  const etDate = easternDate(nowMs);
  try {
    const since = new Date(nowMs - UNMATCHED_LOOKBACK_DAYS * 86400 * 1000).toISOString();
    const { count, error: cErr } = await sb
      .from("line_items_raw")
      .select("stripe_line_item_id", { count: "exact", head: true })
      .like("stripe_checkout_session_id", "ebay%")
      .is("product_id", null)
      .gte("order_date", since);
    if (cErr) return { written: false, count: 0, error: cErr.message };
    const n = Number(count || 0);
    if (n <= 0) return { written: false, count: 0, error: null };
    const { data, error } = await sb
      .from("brain_notifications")
      .upsert({
        dedupe_key: dedupeKey,
        theme: "health",
        severity: "info",
        sku: null,
        title: "eBay order lines without a product match",
        detail: `${n} eBay order line(s) from the last ${UNMATCHED_LOOKBACK_DAYS} days have no KK product match, so their sale holds and profit may be missing.`,
        propose: "Match the eBay titles or seller SKUs to KK product codes (line_items_raw.product_id is null).",
        created_for_date: etDate,
        payload: { item_id: HEALTH_KEY_PREFIX.unmatched_lines, propose_only: true, plan: "brain/47", count: n },
      }, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("dedupe_key");
    if (error) return { written: false, count: n, error: error.message };
    return { written: (data || []).length > 0, count: n, error: null };
  } catch (e) {
    const msg = errMsg(e);
    console.warn(`${LOG} health_note_failed unmatched_lines: ${msg}`);
    return { written: false, count: 0, error: msg };
  }
}

/** Full runs: up to 25 older open / untracked ebay_api_ order ids, oldest first. */
async function loadOlderOpenOrderIds(sb: Db, excludeIds: string[]): Promise<string[]> {
  const { data: ships, error } = await sb
    .from("fulfillment_shipments")
    .select("stripe_checkout_session_id, label_status, tracking_number")
    .like("stripe_checkout_session_id", "ebay_api_%")
    .in("label_status", ["pending", "label_purchased", "shipped"])
    .limit(1000);
  if (error) throw new Error(`older open lookup failed: ${error.message}`);
  const rows = (ships || []) as { stripe_checkout_session_id: string; label_status: string | null; tracking_number: string | null }[];
  if (!rows.length) return [];
  const sessionIds = rows.map((r) => r.stripe_checkout_session_id);
  const dates = new Map<string, string | null>();
  for (let i = 0; i < sessionIds.length; i += 100) {
    const { data: ords, error: oErr } = await sb
      .from("orders_raw")
      .select("stripe_checkout_session_id, order_date")
      .in("stripe_checkout_session_id", sessionIds.slice(i, i + 100));
    if (oErr) throw new Error(`older open order dates failed: ${oErr.message}`);
    for (const o of (ords || []) as { stripe_checkout_session_id: string; order_date: string | null }[]) {
      dates.set(o.stripe_checkout_session_id, o.order_date);
    }
  }
  const candidates: OlderOpenCandidate[] = rows
    .filter((r) => dates.has(r.stripe_checkout_session_id))
    .map((r) => ({
      session_id: r.stripe_checkout_session_id,
      label_status: r.label_status,
      tracking_number: r.tracking_number,
      created_at: dates.get(r.stripe_checkout_session_id) ?? null,
    }));
  return pickOlderOpenOrders(candidates, excludeIds);
}

// ---------- plan 47 phase 5: follow-on finance + stale health ----------

const FOLLOW_ON_TIMEOUT_MS = 110000;
const POLL_ACTIVE_LOOKBACK_MS = 24 * 3600 * 1000;

/** Latest finished_at of a successful run for a job (optionally one trigger); null when none or table missing. */
async function lastSuccessAt(sb: Db, job: "orders" | "finances", trigger?: SyncTrigger): Promise<string | null> {
  try {
    let q = sb.from("ebay_sync_runs").select("finished_at").eq("job", job).eq("ok", true);
    if (trigger) q = q.eq("trigger", trigger);
    const { data, error } = await q.order("finished_at", { ascending: false }).limit(1);
    if (error) {
      console.warn(`${LOG} last ${job} run lookup failed: ${error.message}`);
      return null;
    }
    return ((data || [])[0] as { finished_at?: string } | undefined)?.finished_at ?? null;
  } catch (e) {
    console.warn(`${LOG} last ${job} run lookup failed: ${errMsg(e)}`);
    return null;
  }
}

type FollowOnResult = {
  run: boolean;
  reason: string;
  status?: number;
  ok?: boolean;
  error?: string;
  run_id?: string | null;
  transactions?: number;
  label_costs_updated?: number;
};

/**
 * Call ebay-sync-finances with the service role (days_back 30, trigger after_orders) and wait.
 * Never throws: a finance failure is only recorded in the order response / run counts.
 */
async function callFollowOnFinance(reason: string): Promise<FollowOnResult> {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !key) return { run: true, reason, ok: false, error: "server_misconfigured" };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FOLLOW_ON_TIMEOUT_MS);
  try {
    const resp = await fetch(`${url}/functions/v1/ebay-sync-finances`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ days_back: FOLLOW_ON_FINANCE_DAYS_BACK, trigger: "after_orders" }),
      signal: ctrl.signal,
    });
    let data: Record<string, unknown> = {};
    try { data = await resp.json(); } catch { /* non-JSON body */ }
    const ok = resp.ok && data.success === true;
    return {
      run: true,
      reason,
      status: resp.status,
      ok,
      run_id: (data.run_id as string | null | undefined) ?? null,
      transactions: Number(data.transactions_processed ?? 0) || 0,
      label_costs_updated: Number(data.label_costs_updated ?? 0) || 0,
      ...(ok ? {} : { error: runErrorText(String(data.error ?? `http_${resp.status}`)).slice(0, 160) }),
    };
  } catch (e) {
    const aborted = ctrl.signal.aborted;
    return { run: true, reason, ok: false, error: aborted ? "follow_on_timeout" : runErrorText(e).slice(0, 160) };
  } finally {
    clearTimeout(timer);
  }
}

/** Merge extra keys into a finished run row's counts. Never throws. */
async function patchRunCounts(sb: Db, runId: string | null, counts: Record<string, unknown>): Promise<void> {
  if (!runId) return;
  try {
    const { error } = await sb.from("ebay_sync_runs").update({ counts }).eq("id", runId);
    if (error) console.warn(`${LOG} run counts patch failed: ${error.message}`);
  } catch (e) {
    console.warn(`${LOG} run counts patch failed: ${errMsg(e)}`);
  }
}

/** Generic once-per-Eastern-day health decision + bell. Never throws. */
async function writeStaleNote(
  sb: Db,
  kind: HealthKind,
  info: { title: string; detail: string; propose: string; extra?: Record<string, unknown> },
  nowMs: number,
): Promise<{ kind: HealthKind; written: boolean; error: string | null }> {
  const dedupeKey = healthDedupeKey(kind, nowMs);
  const etDate = easternDate(nowMs);
  try {
    const res = await insertDecision(sb, {
      actor: "ebay-order-sync",
      lever: "health",
      usage_class: "light",
      status: "proposed",
      platform: "ebay",
      dedupe_key: dedupeKey,
      issue_key: HEALTH_KEY_PREFIX[kind],
      proposal: info.propose,
      rationale: info.detail,
      metrics_before: { plan: "brain/47", et_date: etDate, ...(info.extra || {}) },
    });
    const { data, error } = await sb
      .from("brain_notifications")
      .upsert({
        dedupe_key: dedupeKey,
        theme: "health",
        severity: "action",
        sku: null,
        title: info.title,
        detail: info.detail,
        propose: info.propose,
        created_for_date: etDate,
        decision_id: res.id,
        payload: { item_id: HEALTH_KEY_PREFIX[kind], propose_only: true, plan: "brain/47", ...(info.extra || {}) },
      }, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("dedupe_key");
    if (error) return { kind, written: false, error: error.message };
    return { kind, written: (data || []).length > 0, error: null };
  } catch (e) {
    const msg = errMsg(e);
    console.warn(`${LOG} health_note_failed ${kind}: ${msg}`);
    return { kind, written: false, error: msg };
  }
}

/**
 * Full runs only: finance stale (no successful finance run in 6 hours) and poll stale (no
 * successful poll in 30 minutes while the poll is active = a poll run started in the last 24 h).
 * Never throws and never changes the order result.
 */
async function checkStaleHealth(sb: Db, nowMs: number): Promise<unknown[]> {
  const notes: unknown[] = [];
  try {
    const lastFin = await lastSuccessAt(sb, "finances");
    if (isFinanceStale(lastFin, nowMs)) {
      notes.push(await writeStaleNote(sb, "finance_stale", {
        title: "eBay finance sync is stale",
        detail: `No successful eBay finance sync in the last 6 hours (last success: ${lastFin ?? "none"}). Fees, label costs and refunds may lag in profit views.`,
        propose: "Check ebay_sync_runs (job finances) and the ebay-sync-finances logs; run Sync Finances on the settings page if needed.",
        extra: { last_success_at: lastFin },
      }, nowMs));
    }
    const { data: recentPoll, error: pErr } = await sb
      .from("ebay_sync_runs")
      .select("id")
      .eq("job", "orders")
      .eq("trigger", "poll")
      .gte("started_at", new Date(nowMs - POLL_ACTIVE_LOOKBACK_MS).toISOString())
      .limit(1);
    const pollActive = !pErr && (recentPoll || []).length > 0;
    const lastPoll = pollActive ? await lastSuccessAt(sb, "orders", "poll") : null;
    if (isPollStale(lastPoll, nowMs, pollActive)) {
      notes.push(await writeStaleNote(sb, "poll_stale", {
        title: "eBay order poll is stale",
        detail: `No successful 5-minute eBay order poll in the last 30 minutes (last success: ${lastPoll ?? "none"}). New eBay sales reach the qty sync only on the 2-hour run until the poll recovers.`,
        propose: "Check cron ebay-sync-orders-poll-every-5m and ebay_sync_runs (job orders, trigger poll).",
        extra: { last_success_at: lastPoll },
      }, nowMs));
    }
  } catch (e) {
    console.warn(`${LOG} stale health check failed: ${errMsg(e)}`);
  }
  return notes;
}

function parseTrigger(raw: unknown, mode: SyncMode, serviceOrCron: boolean): SyncTrigger {
  const t = String(raw ?? "").trim();
  if (t === "cron" || t === "poll" || t === "manual") return t;
  if (mode === "poll") return "poll";
  return serviceOrCron ? "cron" : "manual";
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const authHeader = req.headers.get("authorization");

  if (!supabaseUrl || !supabaseAnonKey) {
    return new Response(
      JSON.stringify({ success: false, error: "server_misconfigured" }),
      { status: 500, headers: corsHeaders },
    );
  }

  // Body first (mode decides whether the cron secret is accepted).
  let body: Record<string, unknown> = {};
  try {
    const parsed = await req.json();
    if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>;
  } catch { /* no body is fine */ }
  const mode: SyncMode = String(body.mode ?? "").toLowerCase() === "poll" ? "poll" : "full";

  // Auth: CRON_SECRET for poll, else the existing admin / service-role check.
  // CRON_SECRET accepted for poll and full runs (crons 96/116): the stored service JWT no longer equals the
  // function env service key, so bearer-only cron calls got 401 (2-hour import stopped 2026-12-10).
  const cronOk = requireCronSecret(req);
  let serviceRole = false;
  if (!cronOk) {
    if (!authHeader) {
      return new Response(
        JSON.stringify({ success: false, error: "unauthorized" }),
        { status: 401, headers: corsHeaders },
      );
    }
    const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
    const { requireAdminJson, isServiceRoleBearer } = await import("../_shared/amazonAuthUtils.ts");
    const admin = await requireAdminJson(
      createClient,
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
      "[ebay-sync-orders]",
    );
    if (!admin.ok) {
      const errBody = await admin.response.text();
      return new Response(errBody, {
        status: admin.response.status,
        headers: corsHeaders,
      });
    }
    serviceRole = isServiceRoleBearer(authHeader);
  }

  const trigger = parseTrigger(body.trigger, mode, cronOk || serviceRole);
  // Full: days_back or daysBack, clamp 1..90 (default 7 as before). Poll: 6-hour window.
  const daysBack = mode === "full" ? clampDaysBack(body as { days_back?: unknown; daysBack?: unknown }, FULL_DAYS_BACK_DEFAULT) : null;

  const supabase = createServiceClient();
  const lockOwner = `orders:${mode}:${crypto.randomUUID()}`;
  const lock = await acquireOrdersLock(supabase, lockOwner);
  if (!lock.ok) {
    if (lock.conflict) {
      console.log(`${LOG} sync_in_progress (${mode}); skipping`);
      return new Response(
        JSON.stringify({ success: false, error: "sync_in_progress", mode, trigger }),
        { status: 409, headers: corsHeaders },
      );
    }
    console.error(`${LOG} lock error: ${lock.error}`);
    return new Response(
      JSON.stringify({ success: false, error: "lock_error", mode, trigger }),
      { status: 500, headers: corsHeaders },
    );
  }

  const runId = await startRunRow(supabase, trigger, daysBack);
  const startedMs = Date.now();

  let synced = 0;
  let skipped = 0;
  let updated = 0;
  let changedExisting = 0;
  let canceledUpdated = 0;
  let refundUpdated = 0;
  let trackingUpdated = 0;
  let linesInserted = 0;
  let matched = 0;
  let unmatched = 0;
  let variantsRepaired = 0;
  let fetched = 0;
  let olderPicked = 0;
  let olderFetched = 0;
  let olderFailed = 0;
  const counts = () => ({
    mode,
    fetched,
    synced,
    updated,
    changed: synced + changedExisting,
    canceled_updated: canceledUpdated,
    refund_updated: refundUpdated,
    tracking_updated: trackingUpdated,
    lines_inserted: linesInserted,
    skipped,
    matched,
    unmatched,
    variants_repaired: variantsRepaired,
    older_picked: olderPicked,
    older_fetched: olderFetched,
    older_failed: olderFailed,
    ms: Date.now() - startedMs,
  });

  let ok = false;
  let failure: string | null = null;
  let successBody: Record<string, unknown> | null = null;
  let orderCounts: Record<string, unknown> = {};
  try {
    const accessToken = await getAccessToken(supabase);
    const window = mode === "poll" ? pollWindow(Date.now()) : fullWindow(Date.now(), daysBack ?? FULL_DAYS_BACK_DEFAULT);
    const ebayOrders = await fetchEbayOrdersWindow(accessToken, window);
    fetched = ebayOrders.length;

    // Full runs only: refresh up to 25 older open / untracked orders (single failure not fatal).
    if (mode === "full") {
      try {
        const seen = ebayOrders.map((o) => String(o.orderId || "")).filter(Boolean);
        const olderIds = await loadOlderOpenOrderIds(supabase, seen);
        olderPicked = olderIds.length;
        for (const oid of olderIds) {
          try {
            ebayOrders.push(await fetchEbayOrderById(accessToken, oid));
            olderFetched++;
          } catch (e) {
            olderFailed++;
            console.warn(`${LOG} older open fetch failed for ${oid}: ${runErrorText(e).slice(0, 160)}`);
          }
        }
      } catch (e) {
        console.warn(`${LOG} older open refresh skipped: ${runErrorText(e).slice(0, 160)}`);
      }
    }

    if (ebayOrders.length) {
      // Load all products for fuzzy matching + variants for SKU → option labels
      const { data: allProducts } = await supabase
        .from("products")
        .select("code, name");
      const products: KKProduct[] = (allProducts || []) as KKProduct[];
      const variantHints = await loadEbayVariantHints(supabase);
      const resolveProductCode = (title: string, sellerSku?: string | null) =>
        resolveEbayProductCode(title, sellerSku ?? null, products);
      console.log(
        `${LOG} Loaded ${products.length} products, ${variantHints.length} variants for matching`,
      );

      for (const order of ebayOrders) {
        const orderId = order.orderId as string;
        if (!orderId) { skipped++; continue; }
        const sessionId = `ebay_api_${orderId}`;
        const isCanceled = isEbayOrderCanceled(order);

        const { data: existing } = await supabase
          .from("orders_raw")
          .select("stripe_checkout_session_id")
          .or(`stripe_checkout_session_id.eq.ebay_${orderId},stripe_checkout_session_id.eq.${sessionId}`)
          .maybeSingle();

        if (existing) {
          const updateResult = await updateExistingEbayOrderFromApi(supabase, order, {
            syncSource: "order_sync",
            resolveProductCode,
            variantHints,
            fetchFulfillments: async (oid) =>
              (await fetchOrderFulfillments(accessToken, oid)) as EbayFulfillmentLike[],
            buildLineRow: (sid, item) => {
              const built = buildEbayLineRow(sid, order, item, products, variantHints);
              return { row: built.row, matched: built.matched };
            },
          });
          variantsRepaired += updateResult.variantsRepaired || 0;
          linesInserted += updateResult.linesInserted || 0;
          unmatched += updateResult.linesUnmatched || 0;
          matched += (updateResult.linesInserted || 0) - (updateResult.linesUnmatched || 0);
          if (updateResult.trackingUpdated) trackingUpdated++;
          if (updateResult.refundUpdated) refundUpdated++;
          if (updateResult.changed) changedExisting++;
          if (updateResult.canceled) canceledUpdated++;
          else updated++;
          continue;
        }

        // Extract buyer info
        const shippingAddr =
          ((order.fulfillmentStartInstructions as unknown[]) || [])[0] as
            | Record<string, unknown>
            | undefined;
        const shipTo =
          (shippingAddr?.shippingStep as Record<string, unknown>)?.shipTo as
            | Record<string, unknown>
            | undefined;
        const contactAddr = shipTo?.contactAddress as Record<string, unknown> | undefined;
        const fullName = (shipTo?.fullName as string) || "";
        const nameParts = fullName.split(" ");
        const firstName = nameParts[0] || "";
        const lastName = nameParts.slice(1).join(" ") || "";

        const pricingSummary = order.pricingSummary as Record<string, unknown> || {};

        // Build order row
        const orderRow = {
          stripe_checkout_session_id: sessionId,
          kk_order_id: `EBAY-${orderId}`,
          first_name: firstName,
          last_name: lastName,
          email: "", // eBay doesn't expose email via Fulfillment API
          street_address: [
            (contactAddr?.addressLine1 as string) || "",
            (contactAddr?.addressLine2 as string) || "",
          ].filter(Boolean).join(", "),
          city: (contactAddr?.city as string) || "",
          state: (contactAddr?.stateOrProvince as string) || "",
          zip: (contactAddr?.postalCode as string) || "",
          country: (contactAddr?.countryCode as string) || "US",
          order_date: order.creationDate as string,
          total_paid_cents: toCents((pricingSummary.total as Record<string, unknown>)?.value as string),
          subtotal_paid_cents: toCents((pricingSummary.priceSubtotal as Record<string, unknown>)?.value as string),
          tax_cents: toCents((pricingSummary.tax as Record<string, unknown>)?.value as string),
          shipping_paid_cents: toCents((pricingSummary.deliveryCost as Record<string, unknown>)?.value as string),
          total_items: ebayOrderItemCount(order.lineItems),
        };

        const { error: orderErr } = await supabase
          .from("orders_raw")
          .insert(orderRow);

        if (orderErr) {
          // Idempotent: a concurrent insert of the same session is not an error worth failing on.
          console.error(`${LOG} Order insert error for ${orderId}:`, orderErr.message);
          skipped++;
          continue;
        }

        // Insert line items WITH product matching
        const lineItems = (order.lineItems as Record<string, unknown>[]) || [];
        for (const item of lineItems) {
          const built = buildEbayLineRow(sessionId, order, item, products, variantHints);
          if (built.matched) {
            matched++;
            console.log(`${LOG} Matched line ${String(item.lineItemId || "")} → ${built.productCode}`);
          } else {
            unmatched++;
            console.log(`${LOG} Unmatched line ${String(item.lineItemId || "")}`);
          }

          const { error: lineErr } = await supabase
            .from("line_items_raw")
            .insert(built.row);

          if (lineErr) {
            console.error(`${LOG} Line item insert error:`, lineErr.message);
          }
        }

        // Extract fulfillment/tracking data from eBay order
        const orderFulfillmentStatus = order.orderFulfillmentStatus as string || "";

        let labelStatus = "pending";
        if (isCanceled) labelStatus = "cancelled";
        else if (orderFulfillmentStatus === "FULFILLED") labelStatus = "shipped";
        else if (orderFulfillmentStatus === "IN_PROGRESS") labelStatus = "label_purchased";

        // Fetch actual tracking info from eBay shipping fulfillments endpoint
        let carrier: string | null = "eBay";
        let service: string | null = "eBay Shipping";
        let trackingNumber: string | null = null;
        let shippedAt: string | null = null;

        if (orderFulfillmentStatus === "FULFILLED" || orderFulfillmentStatus === "IN_PROGRESS") {
          const fulfillments = await fetchOrderFulfillments(accessToken, orderId);
          if (fulfillments.length > 0) {
            const ff = fulfillments[0];
            trackingNumber = (ff.shipmentTrackingNumber as string) || null;
            carrier = (ff.shippingCarrierCode as string) || "eBay";
            service = (ff.shippingServiceCode as string) || service;
            shippedAt = (ff.shippedDate as string) || null;
            console.log(`${LOG} Tracking for ${orderId}: ${carrier} ${trackingNumber ? "(tracking set)" : "(no tracking)"}`);
          }
        }

        // Build fulfillment_shipments row (new order only; existing shipments never get label_cost_cents)
        const shipmentRow: Record<string, unknown> = {
          stripe_checkout_session_id: sessionId,
          kk_order_id: `EBAY-${orderId}`,
          label_status: labelStatus,
          label_cost_cents: 0, // Handled by Finances API sync
          carrier,
          service,
          tracking_number: trackingNumber,
          notes: `eBay order ${orderId}, fulfillment status: ${orderFulfillmentStatus || "UNKNOWN"}`,
        };

        if (shippedAt) {
          shipmentRow.shipped_at = shippedAt;
        } else if (labelStatus === "shipped") {
          shipmentRow.shipped_at = order.creationDate as string;
        }

        // Insert only if absent (ignoreDuplicates) so an existing shipment's label cost is never reset.
        const { error: shipErr } = await supabase
          .from("fulfillment_shipments")
          .upsert(shipmentRow, { onConflict: "stripe_checkout_session_id", ignoreDuplicates: true });

        if (shipErr) {
          console.error(`${LOG} Shipment upsert error for ${orderId}:`, shipErr.message);
        }

        // Plan 48 handoff: sale hold, then enqueue sale sync after a successful hold.
        // Skip the hold when the order is already canceled or fully refunded.
        if (!isCanceled && !isEbayOrderFullyRefunded(order)) {
          const holdResult = await applyEbaySaleHoldsAfterIngest(
            supabase,
            order,
            sessionId,
            isCanceled,
            (title, sellerSku) => resolveEbayProductCode(title, sellerSku ?? null, products),
          );
          console.log(
            `${LOG} Sale hold ${orderId}: attempted=${holdResult.attempted} reserved=${holdResult.reserved} skipped=${holdResult.skipped}`,
          );
        
          if (shouldFinalizeOnLabelStatus(labelStatus, "pending")) {
            try {
              const fin = await finalizeKkOrderReservations(supabase, sessionId, trackingNumber || sessionId, "ebay_order_fulfilled");
              if (fin && (fin.finalized_count ?? 0) > 0) {
                console.log(LOG + " Finalized reservations on fulfilled ingest " + orderId + ": units=" + fin.finalized_units);
              }
            } catch (finErr) {
              console.error(LOG + " Fulfilled ingest finalize failed (non-fatal) " + orderId + ":", finErr instanceof Error ? finErr.message : String(finErr));
            }
          }
        }

        if (isCanceled) {
          await upsertEbayCancelObservations(supabase, {
            sourceOrderId: sessionId,
            observedAt: String(order.creationDate || new Date().toISOString()),
            orderPayload: order,
            lineItemIds: lineItems.map((item) => String(item.lineItemId || "")).filter(Boolean),
          });
          canceledUpdated++;
        }

        synced++;
      }
    }

    console.log(`${LOG} Done (${mode}/${trigger}): ${JSON.stringify(counts())}`);

    // Observation refresh: full runs only (poll skips heavy steps).
    let obsRefresh: unknown = null;
    if (mode === "full") {
      obsRefresh = await refreshMarketplaceObservationsAfterSync(supabase, {
        channel: "ebay",
        daysBack: daysBack ?? FULL_DAYS_BACK_DEFAULT,
        logPrefix: LOG,
      });
    }

    ok = true;
    let unmatchedNote: unknown = null;
    if (unmatched > 0 || mode === "full") {
      unmatchedNote = await writeUnmatchedLinesNote(supabase, Date.now());
    }

    successBody = {
      success: true,
      mode,
      trigger,
      run_id: runId,
      days_back: daysBack,
      synced,
      updated,
      changed: synced + changedExisting,
      canceledUpdated,
      refundUpdated,
      trackingUpdated,
      linesInserted,
      skipped,
      matched,
      unmatched,
      variantsRepaired,
      olderPicked,
      olderFetched,
      olderFailed,
      total: ebayOrders.length,
      ...(ebayOrders.length ? {} : { message: "No orders found" }),
      observation_refresh: obsRefresh,
      unmatched_note: unmatchedNote,
    };
  } catch (err: unknown) {
    failure = runErrorText(err);
    console.error(`${LOG} Error:`, failure);
    return new Response(
      JSON.stringify({ success: false, mode, trigger, run_id: runId, error: failure }),
      { status: 500, headers: corsHeaders }
    );
  } finally {
    orderCounts = counts();
    await finishRunRow(supabase, runId, ok, orderCounts, ok ? null : failure ?? "unknown error");
    if (!ok) {
      await writeOrderSyncFailNote(supabase, { mode, trigger, error: failure ?? "unknown error" }, Date.now());
    }
    if (lock.held) await releaseOrdersLock(supabase, lockOwner);
  }

  if (!ok) {
    return new Response(
      JSON.stringify({ success: false, mode, trigger, run_id: runId, error: failure ?? "unknown error" }),
      { status: 500, headers: corsHeaders },
    );
  }

  // Order sync succeeded, its run row is finished and the orders lock released. Follow-on
  // finance (plan 47): after every successful full/manual run; after a poll only when it changed
  // >= 1 order and the last successful finance run is older than 30 minutes. A failed or 409
  // order sync, or a disconnected eBay, returned above and never reaches here.
  const nowMs = Date.now();
  const changedOrders = Number(successBody?.changed ?? 0) || 0;
  // Throttle by mode: any poll-mode run uses the poll rule; full runs use cron/manual.
  const gateTrigger: SyncTrigger = mode === "poll" ? "poll" : (trigger === "manual" ? "manual" : "cron");
  const lastFinance = gateTrigger === "poll" && changedOrders >= 1 ? await lastSuccessAt(supabase, "finances") : null;
  const gate = shouldRunFollowOnFinance({
    trigger: gateTrigger,
    orderSyncOk: ok,
    orderStatus: 200,
    ebayDisconnected: false,
    changedOrders,
    lastFinanceSuccessAt: lastFinance,
    nowMs,
  });
  const followOn: FollowOnResult = gate.run ? await callFollowOnFinance(gate.reason) : { run: false, reason: gate.reason };
  if (gate.run) console.log(`${LOG} follow-on finance: ${JSON.stringify(followOn)}`);

  const healthNotes = mode === "full" ? await checkStaleHealth(supabase, Date.now()) : [];
  await patchRunCounts(supabase, runId, { ...orderCounts, follow_on_finance: followOn });

  return new Response(
    JSON.stringify({ ...(successBody || { success: true, mode, trigger, run_id: runId }), follow_on_finance: followOn, health_notes: healthNotes }),
    { headers: corsHeaders },
  );
});
