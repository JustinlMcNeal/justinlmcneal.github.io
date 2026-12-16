// process-sale-channel-sync-queue — Worker for sale-triggered channel sync queue (Phase 061B.2).
// Service role + CRON_SECRET or admin auth.
// Plan 48 (brain/48-sale-channel-qty-sync phase 4): reclaims stuck jobs at start, sends lowers and
// zero-stock jobs before raises, pushes current sellable at send time, counts every status, and
// writes one dead / stale health note per Eastern day through brainLog.ts (never changes a job result).

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeadersJson, json, requireAdminJson } from "../_shared/amazonAuthUtils.ts";
import { requireCronSecret } from "../_shared/amazonSyncCronUtils.ts";
import { insertDecision } from "../_shared/brainLog.ts";
import { pauseAdsAtZeroSellable, restoreAdsAfterRestock } from "../_shared/adsOosPause.ts";
import {
  runSaleChannelSync,
  saleSyncInputFromQueueJob,
  type SaleSyncRaiseRunState,
} from "../_shared/saleChannelSyncOrchestrator.ts";
import {
  claimSaleSyncJobs,
  markSaleSyncJobResult,
  reclaimStaleSaleSyncJobs,
  type SaleSyncQueueJob,
} from "../_shared/saleSyncQueue.ts";
import { mapOrchestratorStatusToQueueStatus } from "../_shared/saleChannelSyncTypes.ts";
import {
  easternDate,
  healthDedupeKey,
  HEALTH_DEAD_PREFIX,
  HEALTH_STALE_PREFIX,
  sortJobsForSend,
  type SyncDirection,
} from "../_shared/saleChannelSyncCore.ts";

const LOG_PREFIX = "[process-sale-channel-sync-queue]";
const DEFAULT_LIMIT = 25;

type Payload = {
  limit?: unknown;
  preview?: unknown;
  workerId?: unknown;
};

function parseLimit(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_LIMIT;
  return Math.min(Math.trunc(n), 50);
}

function defaultPreview(body: Payload): boolean {
  if (body.preview === false) return false;
  return true;
}

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object" && "message" in e) return String((e as { message?: unknown }).message);
  return String(e);
}

/** Expected direction before send: drift metadata, else sale = lower, cancel release = raise. */
function expectedDirection(job: SaleSyncQueueJob): SyncDirection | null {
  const meta = (job.metadata || {}) as Record<string, unknown>;
  if (meta.direction === "lower" || meta.direction === "raise" || meta.direction === "match") {
    return meta.direction;
  }
  const ctx = (job.sync_context || {}) as Record<string, unknown>;
  if (ctx.trigger_source === "sale_release") return "raise";
  if (ctx.trigger_source === "sale" || !ctx.trigger_source) return "lower";
  return null;
}

/**
 * One proposed health decision + one health action bell per Eastern day per kind.
 * A later event with a new count updates the bell detail and payload count.
 */
async function writeHealthNote(
  sb: SupabaseClient,
  kind: "dead" | "stale",
  count: number,
): Promise<{ kind: string; written: boolean; error?: string }> {
  try {
    const etDate = easternDate();
    const dedupeKey = healthDedupeKey(kind);
    const issueKey = kind === "dead" ? HEALTH_DEAD_PREFIX : HEALTH_STALE_PREFIX;

    const { data: existing } = await sb
      .from("brain_notifications")
      .select("id, payload")
      .eq("dedupe_key", dedupeKey)
      .maybeSingle();
    const prev = Number(((existing as { payload?: Record<string, unknown> } | null)?.payload || {}).count ?? -1);
    if (existing && prev === count) return { kind, written: false };

    const title = kind === "dead"
      ? "Sale channel qty sync: job(s) dead"
      : "Sale channel qty sync: queue stale";
    const detail = kind === "dead"
      ? count + " sale sync job(s) ran out of retries today, so a channel quantity may be off."
      : count + " sale sync job(s) have waited more than 30 minutes, so channel quantities may lag.";
    const propose = "Check v_sale_channel_sync_health and the process-sale-channel-sync-queue logs; the drift scan re-queues fixes.";

    const { id: decisionId } = await insertDecision(sb, {
      actor: "sale-channel-sync",
      lever: "health",
      usage_class: "light",
      status: "proposed",
      platform: "all",
      dedupe_key: dedupeKey,
      issue_key: issueKey,
      proposal: propose,
      rationale: detail,
      metrics_before: { kind, count, et_date: etDate },
    });

    const payload = { item_id: issueKey, propose_only: true, kind, count, plan: "brain/48" };
    if (!existing) {
      const { error } = await sb.from("brain_notifications").upsert({
        dedupe_key: dedupeKey,
        theme: "health",
        severity: "action",
        sku: null,
        title,
        detail,
        propose,
        created_for_date: etDate,
        decision_id: decisionId,
        payload,
      }, { onConflict: "dedupe_key", ignoreDuplicates: true });
      if (error) throw error;
    } else {
      const { error } = await sb.from("brain_notifications")
        .update({ detail, payload })
        .eq("dedupe_key", dedupeKey);
      if (error) throw error;
    }
    await sb.from("brain_notifications").update({ decision_id: decisionId })
      .eq("dedupe_key", dedupeKey).is("decision_id", null);
    return { kind, written: true };
  } catch (e) {
    const msg = errMsg(e);
    console.warn(`${LOG_PREFIX} health_note_failed ${kind}:`, msg);
    return { kind, written: false, error: msg };
  }
}

Deno.serve(async (req) => {
  console.log(`${LOG_PREFIX} start`);

  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeadersJson });
  }
  if (req.method !== "POST") {
    return json({ ok: false, error: "method_not_allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !supabaseServiceKey) {
    return json({ ok: false, error: "server_misconfigured" }, 500);
  }

  const cronOk = requireCronSecret(req);
  const authHeader = req.headers.get("authorization");
  let adminOk = false;
  if (!cronOk && authHeader && supabaseAnonKey) {
    const admin = await requireAdminJson(
      createClient,
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
      LOG_PREFIX,
    );
    adminOk = admin.ok;
  }
  if (!cronOk && !adminOk) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }

  let body: Payload = {};
  try {
    body = (await req.json()) as Payload;
  } catch {
    body = {};
  }

  const limit = parseLimit(body.limit);
  const preview = defaultPreview(body);
  const workerId = typeof body.workerId === "string" && body.workerId.trim()
    ? body.workerId.trim()
    : "process-sale-channel-sync-queue";

  const serviceClient = createClient(supabaseUrl, supabaseServiceKey);

  try {
    // Plan 48: processing jobs stuck 15 minutes go back to pending first.
    let reclaimed = 0;
    let reclaimError: string | undefined;
    try {
      reclaimed = await reclaimStaleSaleSyncJobs(serviceClient, 15);
    } catch (e) {
      reclaimError = errMsg(e);
      console.warn(`${LOG_PREFIX} reclaim_failed:`, reclaimError);
    }

    const claimed = await claimSaleSyncJobs({
      supabase: serviceClient,
      limit,
      workerId,
    });

    // Lowers and zero-stock jobs before raises inside the batch.
    const jobs = sortJobsForSend(claimed.map((job) => ({
      job,
      queuedQty: job.available_qty,
      direction: expectedDirection(job),
      availableAt: job.available_at ?? null,
      createdAt: job.created_at ?? null,
    }))).map((x) => x.job);

    const summary = {
      reclaimed,
      claimed: jobs.length,
      processed: 0,
      succeeded: 0,
      dryRun: 0,
      skipped: 0,
      partial: 0,
      failed: 0,
      retrying: 0,
      dead: 0,
      raiseDeferred: 0,
      lowers: 0,
      raises: 0,
      matches: 0,
      results: [] as Record<string, unknown>[],
    };
    const raiseState: SaleSyncRaiseRunState = { raisesThisRun: 0 };

    const countStored = (status: string) => {
      if (status === "succeeded") summary.succeeded++;
      else if (status === "dry_run") summary.dryRun++;
      else if (status === "skipped") summary.skipped++;
      else if (status === "partial") summary.partial++;
      else if (status === "dead") summary.dead++;
      else if (status === "pending") summary.retrying++;
      else if (status === "failed") summary.failed++;
    };

    for (const job of jobs) {
      summary.processed++;
      try {
        const input = saleSyncInputFromQueueJob(job);
        const result = await runSaleChannelSync(serviceClient, input, { preview, raiseState });
        const queueStatus = mapOrchestratorStatusToQueueStatus(result.status);

        if (result.direction === "lower") summary.lowers++;
        else if (result.direction === "raise") summary.raises++;
        else if (result.direction === "match") summary.matches++;
        if (result.hint === "raise_deferred") summary.raiseDeferred++;

        const lastResult = {
          ...result,
          queued_qty: result.queuedQty ?? job.available_qty,
          pushed_qty: result.pushedQty ?? null,
          direction: result.direction ?? null,
          hint: result.hint ?? null,
        };

        const stored = await markSaleSyncJobResult({
          supabase: serviceClient,
          jobId: job.id,
          status: queueStatus,
          result: lastResult as unknown as Record<string, unknown>,
          error: result.status === "failed"
            ? [...(result.issueHints || []), ...result.results.map((r) => r.message)].join("; ") || "failed"
            : result.hint === "raise_deferred"
            ? "raise_deferred"
            : null,
        });
        if (result.status === "failed") summary.failed++;
        countStored(stored.status === "failed" ? "pending" : stored.status);

        summary.results.push({
          jobId: job.id,
          variantId: job.variant_id,
          sourceChannel: job.source_channel,
          status: result.status,
          queueStatus: stored.status,
          queuedQty: lastResult.queued_qty,
          pushedQty: lastResult.pushed_qty,
          direction: lastResult.direction,
          hint: lastResult.hint,
          results: result.results,
        });
      } catch (err) {
        const message = errMsg(err);
        console.warn(`${LOG_PREFIX} job ${job.id} error:`, message);
        summary.failed++;
        try {
          const stored = await markSaleSyncJobResult({
            supabase: serviceClient,
            jobId: job.id,
            status: "failed",
            result: null,
            error: message,
          });
          countStored(stored.status === "failed" ? "pending" : stored.status);
        } catch (markErr) {
          console.warn(`${LOG_PREFIX} job ${job.id} mark_failed:`, errMsg(markErr));
        }
        summary.results.push({ jobId: job.id, status: "failed", error: message });
      }
    }

    // Ads hygiene: pause Promoted Listings when listing-level sellable is 0. Never changes a job result.
    let adsPause: Record<string, unknown> | null = null;
    try {
      adsPause = await pauseAdsAtZeroSellable(serviceClient, {
        preview,
        supabaseUrl,
        serviceKey: supabaseServiceKey,
      }) as unknown as Record<string, unknown>;
    } catch (e) {
      const msg = errMsg(e);
      console.warn(`${LOG_PREFIX} ads_oos_pause_failed:`, msg);
      adsPause = { ok: false, error: msg };
    }
    // brain/63 phase 3: restore the stored prior rate once sellable returns (plan 54 ads write; never a job result).
    let adsRestore: Record<string, unknown> | null = null;
    try {
      adsRestore = await restoreAdsAfterRestock(serviceClient, { preview, supabaseUrl, serviceKey: supabaseServiceKey }) as unknown as Record<string, unknown>;
    } catch (e) {
      const msg = errMsg(e);
      console.warn(`${LOG_PREFIX} ads_oos_restore_failed:`, msg);
      adsRestore = { ok: false, error: msg };
    }

    // Health notes (live runs only). A failed note write never changes a job result.
    const health: Record<string, unknown>[] = [];
    if (!preview) {
      try {
        const { data: h, error: hErr } = await serviceClient
          .from("v_sale_channel_sync_health")
          .select("dead_today, stale_pending")
          .limit(1)
          .maybeSingle();
        if (hErr) throw hErr;
        const deadToday = Number((h as { dead_today?: unknown } | null)?.dead_today ?? summary.dead) || 0;
        const stalePending = Number((h as { stale_pending?: unknown } | null)?.stale_pending ?? 0) || 0;
        if (deadToday > 0) health.push(await writeHealthNote(serviceClient, "dead", deadToday));
        if (stalePending > 0) health.push(await writeHealthNote(serviceClient, "stale", stalePending));
      } catch (e) {
        const msg = errMsg(e);
        console.warn(`${LOG_PREFIX} health_read_failed:`, msg);
        if (summary.dead > 0) health.push(await writeHealthNote(serviceClient, "dead", summary.dead));
        health.push({ kind: "read", written: false, error: msg });
      }
    }

    console.log(
      `${LOG_PREFIX} done processed=${summary.processed} succeeded=${summary.succeeded} dryRun=${summary.dryRun} skipped=${summary.skipped} partial=${summary.partial} failed=${summary.failed} dead=${summary.dead} reclaimed=${summary.reclaimed}`,
    );

    return json({ ok: true, preview, ...summary, reclaimError, health, adsPause, adsRestore });
  } catch (err) {
    console.error(`${LOG_PREFIX} fatal`, err);
    return json({
      ok: false,
      error: errMsg(err),
    }, 500);
  }
});
