// ebay-sync-finances — Pull eBay financial transactions (fees, shipping labels, refunds)
// via the Finances API into ebay_finance_transactions + expenses, and settle label costs on
// fulfillment_shipments.
//
// Plan 47 (brain/47-ebay-order-finance-sync phase 5):
//   - auth: admin or service role (401 missing auth, 403 non-admin).
//   - token: shared getAccessToken (row re-read before any refresh; reused if > 5 min left).
//   - "finances" lock via acquire_ebay_sync_lock (409 sync_in_progress), released in finally.
//   - session link: exactly one order session ebay_api_<orderId> or ebay_<orderId>, prefer ebay_api_.
//   - label cost: net SHIPPING_LABEL debits minus credits (>= 0), label order id = orderId else
//     references ORDER_ID; written only when the shipment exists, is not a Shippo label and
//     differs; every label row stored in ebay_finance_transactions.
//   - monthly fee row: updated only when the recomputed total differs, never replaced by a
//     smaller partial-window total.
//   - retries on 429 / 5xx (max 3 tries; Retry-After capped 20 s, else 2 s then 5 s).
//   - one ebay_sync_runs row per run (job finances; trigger cron/manual/after_orders/catchup).
//   - upsert or API failure returns 500 success:false; a failed run writes one
//     ebay-finance-sync-fail:<eastern_date> health note (a failed note never changes the result).
//   - days_back or daysBack, clamp 1..90 (default 30).
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { refreshMarketplaceObservationsAfterSync } from "../_shared/marketplaceObservationRefresh.ts";
import { getAccessToken as sharedGetAccessToken } from "../_shared/ebayUtils.ts";
import { insertDecision } from "../_shared/brainLog.ts";
import {
  chooseFinanceSession,
  clampDaysBack,
  easternDate,
  healthDedupeKey,
  HEALTH_KEY_PREFIX,
  labelOrderId,
  monthFeeUpdate,
  netLabelCostByOrder,
  retryDelayMs,
  runErrorText,
  shouldRetry,
  shouldWriteLabelCost,
  type SyncTrigger,
} from "../_shared/ebaySyncCore.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, apikey, x-client-info",
  "Content-Type": "application/json",
};

// Finances API lives on apiz.ebay.com (token from the shared helper works for it).
const EBAY_API = "https://apiz.ebay.com";
const LOG = "[ebay-fin]";
const FINANCE_DAYS_BACK_DEFAULT = 30;
const UPSERT_CHUNK = 200;

// deno-lint-ignore no-explicit-any
type Db = any;

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Plan 47 token rule: read the token row; reuse it when more than 5 minutes remain. Otherwise
 * call the shared getAccessToken, which re-reads the row (another job may have refreshed it)
 * and refreshes only when it is still near expiry.
 */
async function getAccessToken(supabase: Db): Promise<string> {
  const { data: tokenRow } = await supabase
    .from("marketplace_tokens")
    .select("access_token, token_expires_at")
    .eq("platform", "ebay")
    .maybeSingle();
  if (!tokenRow?.access_token) throw new Error("eBay not connected");
  const expiresAt = new Date(tokenRow.token_expires_at).getTime();
  if (Number.isFinite(expiresAt) && Date.now() < expiresAt - 5 * 60 * 1000) {
    return tokenRow.access_token as string;
  }
  return await sharedGetAccessToken(supabase);
}

/** GET with retries on 429 / 5xx / network error (max 3 tries), via ebaySyncCore helpers. */
async function ebayGet(url: string, accessToken: string): Promise<Response> {
  let attempt = 0;
  while (true) {
    attempt++;
    let resp: Response | null = null;
    try {
      resp = await fetch(url, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "X-EBAY-C-MARKETPLACE-ID": "EBAY_US",
        },
      });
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

interface FinTransaction {
  transactionId: string;
  orderId?: string;
  transactionType: string;
  transactionStatus: string;
  transactionDate: string;
  transactionMemo?: string;
  bookingEntry: string;
  amount: { value: string; currency: string };
  totalFeeAmount?: { value: string; currency: string };
  orderLineItems?: Array<{
    lineItemId: string;
    feeBasisAmount?: { value: string; currency: string };
    marketplaceFees?: Array<{
      feeType: string;
      amount: { value: string; currency: string };
    }>;
  }>;
  // eBay uses `references` array on NON_SALE_CHARGE transactions (instead of orderId directly)
  // to link the charge to the originating sale order.
  references?: Array<{ referenceId: string; referenceType: string }>;
}

interface ClassifiedFees {
  fee_final_value_cents: number;
  fee_ad_cents: number;
  fee_regulatory_cents: number;
  fee_international_cents: number;
  fee_other_cents: number;
}

/**
 * Classify marketplace fees by type into bucketed columns.
 * Unrecognised fee types go into fee_other_cents so they are preserved and visible.
 */
function classifyFees(
  orderLineItems: FinTransaction["orderLineItems"]
): ClassifiedFees {
  const result: ClassifiedFees = {
    fee_final_value_cents: 0,
    fee_ad_cents: 0,
    fee_regulatory_cents: 0,
    fee_international_cents: 0,
    fee_other_cents: 0,
  };

  for (const oli of orderLineItems || []) {
    for (const fee of oli.marketplaceFees || []) {
      const cents = absAmountCents(fee.amount);
      const type = (fee.feeType || "").toUpperCase();

      if (
        type === "FINAL_VALUE_FEE" ||
        type === "FINAL_VALUE_FEE_FIXED_PER_ORDER" ||
        type === "FINAL_VALUE_SHIPPING_FEE"
      ) {
        result.fee_final_value_cents += cents;
      } else if (type === "AD_FEES" || type === "PROMOTED_LISTING_FEE") {
        result.fee_ad_cents += cents;
      } else if (type === "REGULATORY_OP_FEE") {
        result.fee_regulatory_cents += cents;
      } else if (type === "INTERNATIONAL_FEE") {
        result.fee_international_cents += cents;
      } else {
        result.fee_other_cents += cents;
      }
    }
  }

  return result;
}

function toCents(amount: string | number | undefined): number {
  if (amount == null) return 0;
  return Math.round(parseFloat(String(amount)) * 100);
}

function absAmountCents(amount: { value: string } | undefined): number {
  if (!amount) return 0;
  return Math.abs(toCents(amount.value));
}

/** Fetch financial transactions from eBay Finances API (paged, retried). */
async function fetchTransactions(
  accessToken: string,
  sinceIso: string,
  nowIso: string,
): Promise<FinTransaction[]> {
  const transactions: FinTransaction[] = [];
  let offset = 0;
  const limit = 200;

  while (true) {
    const filterParts = `transactionDate:[${sinceIso}..${nowIso}]`;
    const url = `${EBAY_API}/sell/finances/v1/transaction?filter=${encodeURIComponent(filterParts)}&limit=${limit}&offset=${offset}`;
    const resp = await ebayGet(url, accessToken);

    // 204 = no transactions in this range
    if (resp.status === 204) break;

    if (!resp.ok) {
      const errText = await resp.text();
      console.error(`${LOG} API error ${resp.status}`);
      throw new Error(`eBay Finances API ${resp.status}: ${errText.slice(0, 200)}`);
    }

    const data = await resp.json();
    const pageTxns = (data.transactions || []) as FinTransaction[];
    transactions.push(...pageTxns);
    console.log(`${LOG} Fetched ${pageTxns.length} transactions (offset=${offset}, total=${data.total})`);

    if (!pageTxns.length || offset + limit >= (data.total || 0)) break;
    offset += limit;
  }

  return transactions;
}

type LockResult = { ok: true; held: boolean } | { ok: false; conflict: boolean; error?: string };

function isMissingFunction(err: { code?: string; message?: string } | null): boolean {
  const code = String(err?.code || "");
  const msg = String(err?.message || "");
  return code === "PGRST202" || code === "42883" || /could not find the function/i.test(msg);
}

async function acquireFinancesLock(sb: Db, owner: string): Promise<LockResult> {
  const { data, error } = await sb.rpc("acquire_ebay_sync_lock", { p_job: "finances", p_owner: owner });
  if (error) {
    if (isMissingFunction(error)) {
      // Migration 20270232 not applied yet: run without a lock rather than stop finance sync.
      console.warn(`${LOG} lock function missing; running without lock`);
      return { ok: true, held: false };
    }
    return { ok: false, conflict: false, error: error.message };
  }
  return data === true ? { ok: true, held: true } : { ok: false, conflict: true };
}

async function releaseFinancesLock(sb: Db, owner: string): Promise<void> {
  try {
    const { error } = await sb.rpc("release_ebay_sync_lock", { p_job: "finances", p_owner: owner });
    if (error) console.warn(`${LOG} lock release failed: ${error.message}`);
  } catch (e) {
    console.warn(`${LOG} lock release failed: ${errMsg(e)}`);
  }
}

async function startRunRow(sb: Db, trigger: SyncTrigger, daysBack: number): Promise<string | null> {
  try {
    const { data, error } = await sb
      .from("ebay_sync_runs")
      .insert({ job: "finances", trigger, days_back: daysBack, started_at: new Date().toISOString() })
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

/** One health decision + bell per Eastern day (ebay-finance-sync-fail:<date>). Never throws. */
async function writeFinanceSyncFailNote(
  sb: Db,
  info: { trigger: SyncTrigger; error: string },
  nowMs: number,
): Promise<{ written: boolean; error: string | null }> {
  const dedupeKey = healthDedupeKey("finance_fail", nowMs);
  const etDate = easternDate(nowMs);
  const title = "eBay finance sync failed";
  const detail = `The eBay finance sync (${info.trigger}) failed: ${runErrorText(info.error).slice(0, 200)}. Fees, label costs and refunds may lag in profit views until the next successful run. Orders are not affected.`;
  const propose = "Check ebay_sync_runs (job finances) and the ebay-sync-finances logs; the next order sync or the 06:20 UTC catch-up retries automatically.";
  try {
    const res = await insertDecision(sb, {
      actor: "ebay-finance-sync",
      lever: "health",
      usage_class: "light",
      status: "proposed",
      platform: "ebay",
      dedupe_key: dedupeKey,
      issue_key: HEALTH_KEY_PREFIX.finance_fail,
      proposal: propose,
      rationale: detail,
      metrics_before: { plan: "brain/47", trigger: info.trigger, et_date: etDate },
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
        payload: { item_id: HEALTH_KEY_PREFIX.finance_fail, propose_only: true, plan: "brain/47", trigger: info.trigger },
      }, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("dedupe_key");
    if (error) return { written: false, error: error.message };
    return { written: (data || []).length > 0, error: null };
  } catch (e) {
    const msg = errMsg(e);
    console.warn(`${LOG} health_note_failed finance_fail: ${msg}`);
    return { written: false, error: msg };
  }
}

/**
 * Session link (plan 47): for each eBay order id, the order session when exactly one orders_raw
 * row matches ebay_api_<id> (preferred) or ebay_<id>. Falls back to ebay_api_<id> (legacy
 * default; relink_ebay_finance_sessions() moves it once the order lands).
 */
async function loadSessionLinks(sb: Db, orderIds: string[]): Promise<{ links: Map<string, string>; unmatched: Set<string> }> {
  const out = new Map<string, string>();
  const unmatched = new Set<string>();
  const ids = [...new Set(orderIds.filter(Boolean))];
  const found: string[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const candidates = chunk.flatMap((id) => [`ebay_api_${id}`, `ebay_${id}`]);
    const { data, error } = await sb
      .from("orders_raw")
      .select("stripe_checkout_session_id")
      .in("stripe_checkout_session_id", candidates);
    if (error) throw new Error(`session link lookup failed: ${error.message}`);
    for (const r of (data || []) as { stripe_checkout_session_id: string }[]) found.push(r.stripe_checkout_session_id);
  }
  const uniqueFound = [...new Set(found)];
  for (const id of ids) {
    const pick = chooseFinanceSession(id, uniqueFound);
    if (!pick.sessionId) unmatched.add(id);
    out.set(id, pick.sessionId ?? `ebay_api_${id}`);
  }
  return { links: out, unmatched };
}

function parseTrigger(raw: unknown, serviceRole: boolean): SyncTrigger {
  const t = String(raw ?? "").trim();
  if (t === "cron" || t === "manual" || t === "after_orders" || t === "catchup") return t;
  return serviceRole ? "cron" : "manual";
}

function baseFinanceRow(txn: FinTransaction, orderId: string, sessionId: string) {
  return {
    transaction_id: txn.transactionId,
    ebay_order_id: orderId,
    stripe_checkout_session_id: sessionId,
    transaction_type: txn.transactionType,
    transaction_status: txn.transactionStatus || null,
    transaction_date: txn.transactionDate || null,
    booking_entry: txn.bookingEntry || null,
    raw_payload: txn,
    synced_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

const ZERO_FEES = {
  fee_final_value_cents: 0,
  fee_ad_cents: 0,
  fee_regulatory_cents: 0,
  fee_international_cents: 0,
  fee_other_cents: 0,
};

function refOrderId(txn: FinTransaction): string | null {
  return txn.orderId || txn.references?.find((r) => r.referenceType === "ORDER_ID")?.referenceId || null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const authHeader = req.headers.get("authorization");

  if (!supabaseUrl || !serviceKey || !supabaseAnonKey) {
    return new Response(
      JSON.stringify({ success: false, error: "server_misconfigured" }),
      { status: 500, headers: corsHeaders },
    );
  }

  // Auth: CRON_SECRET (cron 97), else admin or service role (401 missing / invalid, 403 non-admin).
  const { requireCronSecret } = await import("../_shared/amazonSyncCronUtils.ts");
  const cronOk = requireCronSecret(req);
  if (!cronOk && !authHeader) {
    return new Response(
      JSON.stringify({ success: false, error: "unauthorized" }),
      { status: 401, headers: corsHeaders },
    );
  }
  const { requireAdminJson, isServiceRoleBearer } = await import("../_shared/amazonAuthUtils.ts");
  const admin = cronOk
    ? ({ ok: true, userId: null } as const)
    : await requireAdminJson(createClient, supabaseUrl, supabaseAnonKey, authHeader as string, "[ebay-sync-finances]");
  if (!admin.ok) {
    const errBody = await admin.response.text();
    return new Response(errBody, { status: admin.response.status, headers: corsHeaders });
  }
  const serviceRole = cronOk || isServiceRoleBearer(authHeader);

  // days_back or daysBack, clamp 1..90 (default 30); optional trigger.
  let body: Record<string, unknown> = {};
  try {
    const parsed = await req.json();
    if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>;
  } catch { /* no body is fine */ }
  const daysBack = clampDaysBack(body as { days_back?: unknown; daysBack?: unknown }, FINANCE_DAYS_BACK_DEFAULT);
  const trigger = parseTrigger(body.trigger, serviceRole);

  const supabase = createClient(supabaseUrl, serviceKey);
  const lockOwner = `finances:${trigger}:${crypto.randomUUID()}`;
  const lock = await acquireFinancesLock(supabase, lockOwner);
  if (!lock.ok) {
    if (lock.conflict) {
      console.log(`${LOG} sync_in_progress (${trigger}); skipping`);
      return new Response(
        JSON.stringify({ success: false, error: "sync_in_progress", trigger }),
        { status: 409, headers: corsHeaders },
      );
    }
    console.error(`${LOG} lock error: ${lock.error}`);
    return new Response(
      JSON.stringify({ success: false, error: "lock_error", trigger }),
      { status: 500, headers: corsHeaders },
    );
  }

  const runId = await startRunRow(supabase, trigger, daysBack);
  const startedMs = Date.now();

  let transactionsProcessed = 0;
  let ebayFinUpserted = 0;
  let upsertFailed = 0;
  let feeMonthsInserted = 0;
  let feeMonthsUpdated = 0;
  let feeMonthsSkippedPartial = 0;
  let nonSaleInserted = 0;
  let labelRows = 0;
  let labelOrders = 0;
  let labelUpdated = 0;
  let labelSkippedShippo = 0;
  let labelNoShipment = 0;
  let labelUpdateFailed = 0;
  let unlinked = 0;
  const counts = () => ({
    days_back: daysBack,
    transactions: transactionsProcessed,
    finance_rows_upserted: ebayFinUpserted,
    finance_rows_failed: upsertFailed,
    fee_months_inserted: feeMonthsInserted,
    fee_months_updated: feeMonthsUpdated,
    fee_months_skipped_partial: feeMonthsSkippedPartial,
    non_sale_charges_inserted: nonSaleInserted,
    label_rows: labelRows,
    label_orders: labelOrders,
    label_costs_updated: labelUpdated,
    label_skipped_shippo: labelSkippedShippo,
    label_no_shipment: labelNoShipment,
    label_update_failed: labelUpdateFailed,
    unlinked_sessions: unlinked,
    ms: Date.now() - startedMs,
  });

  let ok = false;
  let failure: string | null = null;
  try {
    const accessToken = await getAccessToken(supabase);

    const nowMs = Date.now();
    const sinceMs = nowMs - daysBack * 24 * 60 * 60 * 1000;
    const transactions = await fetchTransactions(accessToken, new Date(sinceMs).toISOString(), new Date(nowMs).toISOString());
    transactionsProcessed = transactions.length;

    // Session link for every order-linked transaction (one lookup, exact-one rule, prefer ebay_api_).
    const linkedOrderIds = transactions.map((t) => refOrderId(t) || "").filter(Boolean);
    const { links: sessionByOrder, unmatched: unmatchedOrders } = await loadSessionLinks(supabase, linkedOrderIds);
    const sessionFor = (orderId: string): string => sessionByOrder.get(orderId) ?? `ebay_api_${orderId}`;

    // Group SALE transactions to aggregate fees per month
    const monthlyFees: Map<
      string,
      { totalCents: number; orderCount: number; feeBreakdown: Map<string, number> }
    > = new Map();

    // Per-order finance rows for ebay_finance_transactions (SALE, NON_SALE_CHARGE, REFUND/CREDIT/REVERSAL, SHIPPING_LABEL)
    const financeRows: Record<string, unknown>[] = [];

    for (const txn of transactions) {
      const txnDate = txn.transactionDate
        ? txn.transactionDate.slice(0, 10)
        : new Date().toISOString().slice(0, 10);
      const monthKey = txnDate.slice(0, 7); // "YYYY-MM"

      if (txn.transactionType === "SALE") {
        const totalFee = absAmountCents(txn.totalFeeAmount);
        if (totalFee > 0) {
          if (!monthlyFees.has(monthKey)) {
            monthlyFees.set(monthKey, { totalCents: 0, orderCount: 0, feeBreakdown: new Map() });
          }
          const month = monthlyFees.get(monthKey)!;
          month.totalCents += totalFee;
          month.orderCount++;
          for (const oli of txn.orderLineItems || []) {
            for (const fee of oli.marketplaceFees || []) {
              const feeType = fee.feeType || "OTHER";
              month.feeBreakdown.set(feeType, (month.feeBreakdown.get(feeType) || 0) + absAmountCents(fee.amount));
            }
          }
        }

        if (txn.orderId) {
          const feeArr: object[] = (txn.orderLineItems || []).flatMap(
            (oli) => (oli.marketplaceFees || []).map((f) => ({
              feeType: f.feeType,
              amount: f.amount,
              lineItemId: oli.lineItemId,
            })),
          );
          financeRows.push({
            ...baseFinanceRow(txn, txn.orderId, sessionFor(txn.orderId)),
            amount_cents: absAmountCents(txn.amount),
            total_fee_cents: absAmountCents(txn.totalFeeAmount),
            ...classifyFees(txn.orderLineItems),
            fee_breakdown: feeArr,
          });
        }
      } else if (txn.transactionType === "SHIPPING_LABEL") {
        // Stored per row; the net per order (debits minus credits) is computed below.
        const oid = labelOrderId(txn);
        if (oid) {
          labelRows++;
          financeRows.push({
            ...baseFinanceRow(txn, oid, sessionFor(oid)),
            amount_cents: absAmountCents(txn.amount),
            total_fee_cents: 0,
            ...ZERO_FEES,
            fee_breakdown: txn.transactionMemo ? [{ memo: txn.transactionMemo, amount: txn.amount }] : [],
          });
        }
      } else if (txn.transactionType === "NON_SALE_CHARGE") {
        const refId = `ebay_api_fee_${txn.transactionId}`;
        const amountCents = absAmountCents(txn.amount);
        if (amountCents === 0) continue;

        // NON_SALE_CHARGE (e.g. Promoted Listings - General) links to the order via references ORDER_ID.
        const chargeOrderId = refOrderId(txn);
        if (chargeOrderId) {
          financeRows.push({
            ...baseFinanceRow(txn, chargeOrderId, sessionFor(chargeOrderId)),
            amount_cents: amountCents,
            total_fee_cents: amountCents,
            ...ZERO_FEES,
            fee_ad_cents: amountCents,
            fee_breakdown: txn.transactionMemo ? [{ memo: txn.transactionMemo, amount: txn.amount }] : [],
          });
        }

        // Dedup check for expenses ledger
        const { data: existingFee } = await supabase
          .from("expenses")
          .select("id")
          .ilike("notes", `%${refId}%`)
          .maybeSingle();
        if (existingFee) continue;

        const desc = txn.transactionMemo ? `eBay — ${txn.transactionMemo}` : "eBay — Non-sale charge";
        const { error: feeErr } = await supabase.from("expenses").insert({
          expense_date: txnDate,
          category: "Software",
          description: desc,
          amount_cents: amountCents,
          vendor: "eBay",
          notes: `Auto-imported from eBay Finances API. Ref: ${refId}`,
        });
        if (feeErr) {
          console.error(`${LOG} Fee insert error:`, feeErr.message);
        } else {
          nonSaleInserted++;
        }
      } else if (["REFUND", "CREDIT", "REVERSAL"].includes(txn.transactionType)) {
        const refundOrderId = refOrderId(txn);
        if (refundOrderId) {
          financeRows.push({
            ...baseFinanceRow(txn, refundOrderId, sessionFor(refundOrderId)),
            amount_cents: absAmountCents(txn.amount),
            total_fee_cents: 0,
            ...ZERO_FEES,
            fee_breakdown: txn.orderLineItems
              ? txn.orderLineItems.map((oli) => ({
                  lineItemId: oli.lineItemId,
                  // deno-lint-ignore no-explicit-any
                  amount: (oli as any).refunds?.length ? (oli as any).refunds : oli,
                }))
              : [],
          });
        }
      }
    }

    unlinked = unmatchedOrders.size;

    // Upsert finance rows (idempotent on transaction_id). A failed chunk fails the run (500).
    const upsertErrors: string[] = [];
    for (let i = 0; i < financeRows.length; i += UPSERT_CHUNK) {
      const chunk = financeRows.slice(i, i + UPSERT_CHUNK);
      const { error: upsertErr } = await supabase
        .from("ebay_finance_transactions")
        .upsert(chunk, { onConflict: "transaction_id" });
      if (upsertErr) {
        upsertFailed += chunk.length;
        upsertErrors.push(upsertErr.message);
        console.error(`${LOG} ebay_finance_transactions upsert error: ${upsertErr.message}`);
      } else {
        ebayFinUpserted += chunk.length;
      }
    }

    // Monthly selling fees: insert new months; update when the recomputed total differs, never
    // replacing a stored total with a smaller partial-window total.
    for (const [month, data] of monthlyFees) {
      if (data.totalCents === 0) continue;
      const refId = `ebay_api_selling_fees_${month}`;
      const monthStartMs = Date.parse(`${month}-01T00:00:00Z`);
      const windowCoversMonth = Number.isFinite(monthStartMs) && sinceMs <= monthStartMs;

      const { data: existingMonth, error: monthLookupErr } = await supabase
        .from("expenses")
        .select("id, amount_cents")
        .ilike("notes", `%${refId}%`)
        .maybeSingle();
      if (monthLookupErr) {
        console.error(`${LOG} Monthly fee lookup error for ${month}: ${monthLookupErr.message}`);
        continue;
      }

      const decision = monthFeeUpdate({
        existingCents: existingMonth ? existingMonth.amount_cents : null,
        recomputedCents: data.totalCents,
        windowCoversMonth,
      });
      if (!decision.write) {
        if (decision.reason === "smaller_partial_total") feeMonthsSkippedPartial++;
        continue;
      }

      const breakdownParts: string[] = [];
      for (const [feeType, cents] of data.feeBreakdown) {
        breakdownParts.push(`${feeType}: $${(cents / 100).toFixed(2)}`);
      }
      const fields = {
        description: `eBay Selling Fees — ${month} (${data.orderCount} orders)`,
        amount_cents: data.totalCents,
        notes: `Auto-imported from eBay Finances API. ${breakdownParts.join(", ")}. Ref: ${refId}`,
      };

      if (existingMonth) {
        const { error: upErr } = await supabase.from("expenses").update(fields).eq("id", existingMonth.id);
        if (upErr) console.error(`${LOG} Monthly fee update error for ${month}: ${upErr.message}`);
        else feeMonthsUpdated++;
      } else {
        const { error: monthErr } = await supabase.from("expenses").insert({
          expense_date: `${month}-01`,
          category: "Fees",
          vendor: "eBay",
          ...fields,
        });
        if (monthErr) console.error(`${LOG} Monthly fee insert error for ${month}: ${monthErr.message}`);
        else feeMonthsInserted++;
      }
    }

    // Label costs: net per order (debits minus credits, >= 0). Write only when the shipment
    // exists, is not a Shippo label, and the stored value differs.
    const labelNet = netLabelCostByOrder(transactions);
    labelOrders = labelNet.size;
    for (const [ebayOrderId, netCents] of labelNet) {
      const { data: ships, error: shipErr } = await supabase
        .from("fulfillment_shipments")
        .select("id, stripe_checkout_session_id, label_cost_cents, shippo_transaction_id")
        .in("stripe_checkout_session_id", [`ebay_api_${ebayOrderId}`, `ebay_${ebayOrderId}`]);
      if (shipErr) {
        labelUpdateFailed++;
        console.error(`${LOG} Label shipment lookup error for ${ebayOrderId}: ${shipErr.message}`);
        continue;
      }
      const rows = (ships || []) as { id: string; stripe_checkout_session_id: string; label_cost_cents: number | null; shippo_transaction_id: string | null }[];
      const pick = chooseFinanceSession(ebayOrderId, rows.map((r) => r.stripe_checkout_session_id));
      const shipment = pick.sessionId ? rows.find((r) => r.stripe_checkout_session_id === pick.sessionId) ?? null : null;
      if (!shipment) { labelNoShipment++; continue; }
      if (String(shipment.shippo_transaction_id ?? "").trim()) { labelSkippedShippo++; continue; }
      if (!shouldWriteLabelCost({
        shipmentExists: true,
        shippoTransactionId: shipment.shippo_transaction_id,
        currentCents: shipment.label_cost_cents,
        netCents,
      })) continue;

      const { error: updateErr } = await supabase
        .from("fulfillment_shipments")
        .update({ label_cost_cents: netCents, updated_at: new Date().toISOString() })
        .eq("id", shipment.id);
      if (updateErr) {
        labelUpdateFailed++;
        console.error(`${LOG} Label cost update error for ${pick.sessionId}: ${updateErr.message}`);
      } else {
        labelUpdated++;
      }
    }

    if (upsertErrors.length) {
      throw new Error(`ebay_finance_transactions upsert failed (${upsertFailed} rows): ${upsertErrors[0].slice(0, 200)}`);
    }

    console.log(`${LOG} Done (${trigger}): ${JSON.stringify(counts())}`);

    const obsRefresh = await refreshMarketplaceObservationsAfterSync(supabase, {
      channel: "ebay",
      daysBack,
      logPrefix: LOG,
    });

    ok = true;
    return new Response(
      JSON.stringify({
        success: true,
        trigger,
        run_id: runId,
        days_back: daysBack,
        transactions_processed: transactionsProcessed,
        ebay_fin_txns_upserted: ebayFinUpserted,
        fee_months_inserted: feeMonthsInserted,
        fee_months_updated: feeMonthsUpdated,
        fee_months_skipped_partial: feeMonthsSkippedPartial,
        non_sale_charges_inserted: nonSaleInserted,
        label_rows: labelRows,
        label_costs_updated: labelUpdated,
        label_costs_found: labelOrders,
        label_skipped_shippo: labelSkippedShippo,
        label_no_shipment: labelNoShipment,
        unlinked_sessions: unlinked,
        ...(transactionsProcessed ? {} : { message: "No transactions found" }),
        observation_refresh: obsRefresh,
      }),
      { headers: corsHeaders },
    );
  } catch (err: unknown) {
    failure = runErrorText(err);
    console.error(`${LOG} Error:`, failure);
    return new Response(
      JSON.stringify({ success: false, trigger, run_id: runId, error: failure, counts: counts() }),
      { status: 500, headers: corsHeaders },
    );
  } finally {
    await finishRunRow(supabase, runId, ok, counts(), ok ? null : failure ?? "unknown error");
    if (!ok) {
      // Never changes the result: the helper swallows its own errors.
      await writeFinanceSyncFailNote(supabase, { trigger, error: failure ?? "unknown error" }, Date.now());
    }
    if (lock.held) await releaseFinancesLock(supabase, lockOwner);
  }
});
