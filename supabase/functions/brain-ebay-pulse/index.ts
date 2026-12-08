// brain-ebay-pulse — KK Brain eBay Pulse v1 (sense → propose email; actionable gate).
// mode:"store" (brain/03-notifications phase 3) writes today's items to brain_notifications
// for the admin bell; dry_run:true returns the rows without writing. Email path is parked/unchanged.
// brain/05-decision-log phase 7: store also logs one proposed brain_decisions row per bell row
// (dedupe_key = bell key, so re-runs add zero decisions) and stamps decision_id on the bell.
// Proposals fail open: a decision error never blocks the bell write (decision_errors in JSON).
// Phase 8: store (not preview/dry_run) then calls brain_expire_open_decisions (14-day age rule only,
// p_apply_cleared always false) and reports expired_count; an RPC error is logged, never fatal.
// brain/06-sku-score phase 7: mode:"score" (light class) runs the nightly SKU score job BEFORE sensors
// (no sensors, no email, no eBay). dry_run:true writes nothing; a source/compute abort returns 500.
// brain/06-sku-score phase 8: store/preview/send rank sensor items with rankPulseItemsByScore (severity
// tier first) using loadSkuScoresForPulse (fail-open: missing/stale/error => sensor order), stamp score
// meta on SKU bell payloads, and report score_ranking in store/preview JSON.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeadersJson, json, requireAdminJson } from "../_shared/amazonAuthUtils.ts";
import { runAllSensors } from "../_shared/brainPulseSensors.ts";
import {
  buildNotificationRows,
  buildPulsePackage,
  easternDateKey,
  formatPulseHtml,
  formatPulseText,
  pulseEmailConfigured,
  pulseEmailTo,
  sendPulseEmail,
  shouldSendPulse,
} from "../_shared/brainPulseUtils.ts";
import type { BrainNotificationRow } from "../_shared/brainPulseUtils.ts";
import { insertDecision } from "../_shared/brainLog.ts";
import { loadSkuScoresForPulse, runSkuScore, type PulseSkuScores } from "../_shared/brainScore.ts";
import { rankPulseItemsByScore } from "../_shared/brainScoreCore.ts";
import { buildProposalRow, type DecisionInsert } from "../_shared/brainLogCore.ts";
import { autoRevertAllowed, cancelStaleProposals, evaluateActiveExperiments } from "../_shared/brainExperiment.ts";
import { runRevivePass } from "../_shared/brainRevive.ts";

const LOG_PREFIX = "[brain-ebay-pulse]";

/** "score" = light class (brain/06-sku-score): same CRON_SECRET / admin-JWT auth as the other modes. */
/** "evaluate" = light class (brain/07-learning-loop): nightly experiment judge, same auth, runs before sensors. */
type Mode = "preview" | "send" | "store" | "score" | "evaluate";

/** Cron auth: x-cron-secret header or Bearer CRON_SECRET (same contract as other digests). */
function requireCronSecret(req: Request): boolean {
  const secret = Deno.env.get("CRON_SECRET");
  if (!secret) return false;
  if (req.headers.get("x-cron-secret") === secret) return true;
  return (req.headers.get("authorization") || "") === `Bearer ${secret}`;
}

// ---------------------------------------------------------------
// Decision log (brain/05-decision-log phase 7) — mode:"store" only
// ---------------------------------------------------------------

const PULSE_ACTOR = "pulse";

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object" && "message" in e) return String((e as { message?: unknown }).message);
  return String(e);
}

type DecisionStep = {
  /** bell dedupe_key -> brain_decisions.id */
  ids: Map<string, string>;
  created: number;
  errors: string[];
};

/** Bell rows -> proposed decisions (actor pulse, light, dedupe_key = bell key). Pure. */
function buildStoreProposals(rows: BrainNotificationRow[], errors: string[]): DecisionInsert[] {
  const out: DecisionInsert[] = [];
  for (const r of rows) {
    try {
      out.push(buildProposalRow(r, PULSE_ACTOR));
    } catch (e) {
      errors.push(`proposal_build ${r.dedupe_key}: ${errMsg(e)}`);
    }
  }
  return out;
}

/**
 * Upsert proposed decisions with ignoreDuplicates (existing dedupe_key => nothing written),
 * then read ids back by dedupe_key. brain_decisions_dedupe_key_uidx is a partial unique index,
 * so PostgREST's ON CONFLICT may be rejected (42P10); in that case fall back to insertDecision
 * per row, which is insert + 23505 lookup (see _shared/brainLog.ts). Never throws.
 */
async function logStoreProposals(sb: SupabaseClient, rows: BrainNotificationRow[]): Promise<DecisionStep> {
  const step: DecisionStep = { ids: new Map(), created: 0, errors: [] };
  try {
    const proposals = buildStoreProposals(rows, step.errors);
    if (proposals.length === 0) return step;
    const keys = proposals.map((p) => String(p.dedupe_key));

    const up = await sb
      .from("brain_decisions")
      .upsert(proposals, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("id");
    if (up.error) {
      const code = (up.error as { code?: string }).code;
      const noArbiter = code === "42P10" || /ON CONFLICT specification/i.test(up.error.message ?? "");
      if (!noArbiter) {
        step.errors.push(`decision_upsert: ${up.error.message}`);
        return step;
      }
      for (const p of proposals) {
        try {
          const res = await insertDecision(sb, p);
          step.ids.set(String(p.dedupe_key), res.id);
          if (res.created) step.created += 1;
        } catch (e) {
          step.errors.push(`decision_insert ${p.dedupe_key}: ${errMsg(e)}`);
        }
      }
    } else {
      step.created = (up.data || []).length;
    }

    // Read ids back by dedupe_key (covers rows that already existed from an earlier run).
    const { data, error } = await sb
      .from("brain_decisions")
      .select("id, dedupe_key")
      .in("dedupe_key", keys);
    if (error) {
      step.errors.push(`decision_readback: ${error.message}`);
    } else {
      for (const d of (data || []) as { id: string; dedupe_key: string }[]) step.ids.set(d.dedupe_key, d.id);
    }
  } catch (e) {
    step.errors.push(`decision_step: ${errMsg(e)}`);
  }
  return step;
}

/** Stamp decision_id on existing bell rows that have none (only the keys handled this run). Never throws. */
async function linkExistingBellRows(
  sb: SupabaseClient,
  ids: Map<string, string>,
  errors: string[],
): Promise<number> {
  let linked = 0;
  for (const [dedupeKey, decisionId] of ids) {
    try {
      const { data, error } = await sb
        .from("brain_notifications")
        .update({ decision_id: decisionId })
        .eq("dedupe_key", dedupeKey)
        .is("decision_id", null)
        .select("id");
      if (error) errors.push(`bell_link ${dedupeKey}: ${error.message}`);
      else linked += (data || []).length;
    } catch (e) {
      errors.push(`bell_link ${dedupeKey}: ${errMsg(e)}`);
    }
  }
  return linked;
}

// ---------------------------------------------------------------
// Expiry (brain/05-decision-log phase 8) — mode:"store" (non-dry-run) only
// ---------------------------------------------------------------

/**
 * Cleared rule stays OFF: Phase 1 found no per-sensor health flag in the pulse package, so we
 * cannot tell "issue gone" from "sensor quiet". Only the 14-day age rule applies.
 */
const EXPIRE_APPLY_CLEARED = false as const;

/** Today's emitted issue keys (same derivation as the proposals). Pure; never throws. */
function liveIssueKeys(rows: BrainNotificationRow[]): string[] {
  const keys = new Set<string>();
  for (const r of rows) {
    try {
      const k = buildProposalRow(r, PULSE_ACTOR).issue_key;
      if (typeof k === "string" && k) keys.add(k);
    } catch {
      // skip: a row that cannot build a proposal has no issue key
    }
  }
  return [...keys];
}

/**
 * Expire stale proposed decisions via brain_expire_open_decisions (service role).
 * The RPC only touches status 'proposed' (never approved) and skips is_test rows.
 * Runs after a successful store step, including a non-actionable day, so the age rule always applies.
 * Never throws: on error it logs and returns expired_count null so store still succeeds.
 */
async function runExpiry(
  sb: SupabaseClient,
  today: string,
  rows: BrainNotificationRow[],
): Promise<{ expired_count: number | null; expire_error: string | null }> {
  try {
    const { data, error } = await sb.rpc("brain_expire_open_decisions", {
      p_today: today,
      p_live_issue_keys: liveIssueKeys(rows),
      p_apply_cleared: EXPIRE_APPLY_CLEARED,
    });
    if (error) {
      console.error(LOG_PREFIX, "decision_expire_failed", error.message);
      return { expired_count: null, expire_error: error.message };
    }
    const n = typeof data === "number" ? data : Number(data);
    return { expired_count: Number.isFinite(n) ? n : 0, expire_error: null };
  } catch (e) {
    const msg = errMsg(e);
    console.error(LOG_PREFIX, "decision_expire_failed", msg);
    return { expired_count: null, expire_error: msg };
  }
}

/** Fail-open score read for Pulse ranking (brain/06-sku-score phase 8). Never throws. */
async function loadPulseScores(sb: SupabaseClient): Promise<PulseSkuScores> {
  try {
    return await loadSkuScoresForPulse(sb);
  } catch (e) {
    const msg = errMsg(e);
    console.error(LOG_PREFIX, "score_read_failed_open", msg);
    return {
      status: "error",
      scores: new Map(),
      meta: new Map(),
      scored_items: 0,
      age_hours: null,
      staleWarn: true,
      staleFallback: true,
      coefficients_version: null,
      error: msg,
    };
  }
}

/** score_ranking summary for store/preview JSON. */
function scoreRankingSummary(s: PulseSkuScores) {
  return {
    status: s.status,
    ranked: !s.staleFallback,
    scored_items: s.scored_items,
    stale: s.staleWarn,
    age_hours: s.age_hours,
    coefficients_version: s.coefficients_version,
    ...(s.error ? { error: s.error } : {}),
  };
}

/** Read-only: how many of these bell keys have no decision yet (dry_run would_log). */
async function countWouldLog(
  sb: SupabaseClient,
  rows: BrainNotificationRow[],
): Promise<{ would_log: number; decision_check: string }> {
  if (rows.length === 0) return { would_log: 0, decision_check: "skipped_no_rows" };
  const { data, error } = await sb
    .from("brain_decisions")
    .select("dedupe_key")
    .in("dedupe_key", rows.map((r) => r.dedupe_key));
  if (error) return { would_log: rows.length, decision_check: `unavailable:${error.message}` };
  const have = new Set(((data || []) as { dedupe_key: string }[]).map((d) => d.dedupe_key));
  return { would_log: rows.filter((r) => !have.has(r.dedupe_key)).length, decision_check: "ok" };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeadersJson });
  }
  if (req.method !== "POST") {
    return json({ ok: false, error: "method_not_allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const cronSecret = Deno.env.get("CRON_SECRET");

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
    return json({ ok: false, error: "server_misconfigured" }, 500);
  }

  const isCron = Boolean(cronSecret && requireCronSecret(req));
  if (!isCron) {
    const authHeader = req.headers.get("authorization") || "";
    const admin = await requireAdminJson(
      createClient,
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
      LOG_PREFIX,
    );
    if (!admin.ok) return admin.response;
  }

  let mode: Mode = "preview";
  let confirm = false;
  let dryRun = false;
  let autoRevertRequested = false;
  let includeTest = false;
  let skipRevive = false;
  try {
    const body = await req.json();
    mode = body?.mode === "send"
      ? "send"
      : body?.mode === "store"
      ? "store"
      : body?.mode === "score"
      ? "score"
      : body?.mode === "evaluate"
      ? "evaluate"
      : "preview";
    confirm = Boolean(body?.confirm);
    dryRun = body?.dry_run === true;
    autoRevertRequested = body?.auto_revert === true;
    includeTest = body?.include_test === true;
    skipRevive = body?.skip_revive === true;
  } catch {
    // empty body = preview
  }

  const service = createClient(supabaseUrl, supabaseServiceKey);

  // brain/06-sku-score phase 7 — nightly SKU score (light). Runs before sensors so a sensor
  // error can never fail scoring; store/preview/send paths below are untouched.
  if (mode === "score") {
    try {
      const result = await runSkuScore(service, { dryRun });
      if (!result.ok) {
        console.error(LOG_PREFIX, "score_aborted", result.error);
        return json(result, 500);
      }
      return json(result, 200);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(LOG_PREFIX, "score_failed", msg);
      return json({ ok: false, mode: "score", dry_run: dryRun, error: "score_failed", detail: msg }, 500);
    }
  }

  // brain/07-learning-loop phase 8 — nightly experiment evaluator (light). Dispatches BEFORE
  // runAllSensors so no sensor queries run at 3 AM ET and a sensor error can never block evaluation.
  // Auth is the same cron-secret / admin-JWT gate as store/score above. Zero eBay / brain-safe-act calls.
  if (mode === "evaluate") {
    try {
      // Clamp: auto-revert only counts as requested when the body asks AND brain_settings allows it.
      // Even then this plan executes no channel revert (auto_revert_executed is always false).
      const autoRevert = autoRevertRequested && await autoRevertAllowed(service);
      let stale: Awaited<ReturnType<typeof cancelStaleProposals>> | null = null;
      if (!dryRun && !includeTest) {
        try {
          stale = await cancelStaleProposals(service, { dryRun });
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          console.error(LOG_PREFIX, "stale_sweep_failed", msg);
          stale = { stale: 0, cancelled: 0, decisions_expired: 0, ids: [], errors: [msg] };
        }
      }
      const result = await evaluateActiveExperiments(service, { dryRun, includeTest, autoRevert });
      // Plan 08 (brain/08-revive-workflow): revive pass runs AFTER evaluation so steps see freshly
      // closed experiments. Fail-open: a revive error never rolls back or fails tonight's closures.
      let revive: Awaited<ReturnType<typeof runRevivePass>> | null = null;
      let reviveError: string | null = null;
      if (!skipRevive) {
        try {
          revive = await runRevivePass(service, { dryRun, includeTest, cap: 5 });
        } catch (e) {
          reviveError = e instanceof Error ? e.message : String(e);
          console.error(LOG_PREFIX, "revive_failed", reviveError);
        }
      }
      return json({
        ...result,
        mode: "evaluate",
        auto_revert_requested: autoRevertRequested,
        auto_revert_allowed: autoRevert,
        auto_revert_executed: false,
        stale_sweep: stale,
        revive,
        revive_skipped: skipRevive,
        revive_error: reviveError,
      }, result.ok ? 200 : 500);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(LOG_PREFIX, "evaluate_failed", msg);
      return json({ ok: false, mode: "evaluate", dry_run: dryRun, include_test: includeTest, auto_revert_executed: false, error: "evaluate_failed", detail: msg }, 500);
    }
  }

  let items;
  try {
    items = await runAllSensors(service);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(LOG_PREFIX, "sensors_failed", msg);
    return json({ ok: false, error: "sensors_failed", detail: msg }, 500);
  }

  // brain/06-sku-score phase 8 — score-aware ranking (severity first; never drops items).
  const skuScores = await loadPulseScores(service);
  if (skuScores.status !== "ok") console.warn(LOG_PREFIX, "score_ranking", skuScores.status, skuScores.error ?? "");
  const ranked = rankPulseItemsByScore(items, skuScores.scores, { staleFallback: skuScores.staleFallback });
  const pkg = buildPulsePackage(ranked);
  const scoreRanking = scoreRankingSummary(skuScores);

  // brain/03-notifications phase 3 — store today's items for the admin bell (no email, no eBay).
  if (mode === "store") {
    const createdForDate = easternDateKey(new Date(pkg.generatedAtIso));
    const rows = buildNotificationRows(pkg, createdForDate, skuScores);

    if (dryRun) {
      // Read-only check of which keys already exist (re-run safety). Table may not exist yet.
      let alreadyStored: string[] = [];
      let existingCheck = rows.length ? "ok" : "skipped_no_rows";
      if (rows.length) {
        const { data, error } = await service
          .from("brain_notifications")
          .select("dedupe_key")
          .in("dedupe_key", rows.map((r) => r.dedupe_key));
        if (error) {
          existingCheck = `unavailable:${error.message}`;
        } else {
          alreadyStored = (data || []).map((r: { dedupe_key: string }) => r.dedupe_key);
        }
      }
      const stored = new Set(alreadyStored);
      // Decision log: report only, insert nothing.
      const { would_log, decision_check } = await countWouldLog(service, rows);
      return json({
        ok: true,
        mode: "store",
        dry_run: true,
        created_for_date: createdForDate,
        actionable: pkg.actionable,
        row_count: rows.length,
        would_write: rows.filter((r) => !stored.has(r.dedupe_key)).length,
        already_stored: alreadyStored,
        existing_check: existingCheck,
        would_log,
        decision_check,
        score_ranking: scoreRanking,
        rows,
      });
    }

    // Empty or non-actionable day writes nothing to the bell, but the 14-day age rule still runs (phase 8).
    if (rows.length === 0) {
      const expiry = await runExpiry(service, createdForDate, rows);
      return json({
        ok: true,
        mode: "store",
        dry_run: false,
        created_for_date: createdForDate,
        written: 0,
        skipped: "not_actionable",
        expired_count: expiry.expired_count,
        expire_error: expiry.expire_error,
        score_ranking: scoreRanking,
      });
    }

    // Decision log (phase 7): proposals first so new bell rows carry decision_id on insert.
    // Fails open: on any error the bell is still stored with decision_id null; the next run links it.
    const decisions = await logStoreProposals(service, rows);
    const bellRows = rows.map((r) => {
      const decisionId = decisions.ids.get(r.dedupe_key);
      return decisionId ? { ...r, decision_id: decisionId } : r;
    });

    // ignoreDuplicates => ON CONFLICT (dedupe_key) DO NOTHING: re-runs add no duplicates
    // and never reset dismissed_at / acted_at on rows Justin already handled.
    const { data, error } = await service
      .from("brain_notifications")
      .upsert(bellRows, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("dedupe_key");
    if (error) {
      console.error(LOG_PREFIX, "store_failed", error.message);
      return json({ ok: false, error: "store_failed", detail: error.message }, 500);
    }
    const written = (data || []).length;

    // Existing bell rows (ignored by the upsert) that still have no decision get linked now.
    const decisionsLinked = decisions.ids.size
      ? await linkExistingBellRows(service, decisions.ids, decisions.errors)
      : 0;
    if (decisions.errors.length) {
      console.error(LOG_PREFIX, "decision_log_failed_open", decisions.errors.join(" | "));
    }

    // Expiry (phase 8): after the store step; fails open (store still succeeds).
    const expiry = await runExpiry(service, createdForDate, rows);

    return json({
      ok: true,
      mode: "store",
      dry_run: false,
      created_for_date: createdForDate,
      row_count: rows.length,
      written,
      skipped_existing: rows.length - written,
      decisions_created: decisions.created,
      decisions_linked_existing: decisionsLinked,
      decision_errors: decisions.errors,
      expired_count: expiry.expired_count,
      expire_error: expiry.expire_error,
      score_ranking: scoreRanking,
    });
  }
  const text = formatPulseText(pkg);
  const html = formatPulseHtml(pkg);
  const gated = shouldSendPulse(pkg);

  if (mode === "preview" || !confirm) {
    return json({
      ok: true,
      mode: "preview",
      actionable: gated,
      would_send: gated,
      to: pulseEmailTo(),
      email_configured: pulseEmailConfigured(),
      item_count: pkg.items.length,
      // Decision log: preview inserts nothing; this is how many proposals store would build.
      would_log: buildNotificationRows(pkg, easternDateKey(new Date(pkg.generatedAtIso)), skuScores).length,
      score_ranking: scoreRanking,
      package: pkg,
      text_preview: text.slice(0, 4000),
    });
  }

  // Actionable gate — empty run produces no email
  if (!gated) {
    return json({
      ok: true,
      mode: "send",
      sent: false,
      skipped: "not_actionable",
      item_count: 0,
    });
  }

  if (!pulseEmailConfigured()) {
    return json({ ok: false, error: "email_not_configured" }, 500);
  }

  try {
    const subject = `KK Brain eBay Pulse — ${pkg.items.length} item(s)`;
    await sendPulseEmail(subject, text, html);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(LOG_PREFIX, "send_failed", msg);
    return json({ ok: false, error: "send_failed", detail: msg }, 500);
  }

  return json({
    ok: true,
    mode: "send",
    sent: true,
    to: pulseEmailTo(),
    item_count: pkg.items.length,
  });
});
