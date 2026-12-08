/**
 * KK Brain decision log — Supabase helper (brain/05-decision-log phase 5).
 *
 * Writes brain_decisions / brain_metric_snapshots and stamps decision_id on
 * brain_notifications. Pure rules live in brainLogCore.ts. Callers pass a
 * service-role client (RLS: service role writes, admins read). This module
 * holds no secrets, reads no env, and never calls a marketplace.
 *
 * Status moves always go through the DB guard trigger
 * (20261209_brain_decisions_triggers.sql), which writes the
 * brain_decision_events row; we check canMove first so the caller gets a
 * clear error instead of a raw DB exception.
 *
 * Idempotency note: brain_decisions_dedupe_key_uidx is a non-partial unique
 * index on dedupe_key (Justin, 12:53 PM ET 2026-12-07, option 2). NULLs are
 * allowed; Postgres unique treats them as distinct. PostgREST's
 * `upsert(..., {onConflict: "dedupe_key", ignoreDuplicates: true})` emits
 * `ON CONFLICT (dedupe_key) DO NOTHING`, which matches that index. A second
 * call with the same key returns the existing id (created=false) after a
 * lookup when the upsert writes nothing.
 */

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  assertMove,
  buildProposalRow,
  type DecisionInsert,
  type DecisionStatus,
  isStatus,
  type NotificationLike,
  validateDecisionInsert,
} from "./brainLogCore.ts";

export type InsertDecisionResult = { id: string; created: boolean };

type PgError = { code?: string; message?: string } | null;

function errText(e: PgError | unknown): string {
  if (!e) return "unknown error";
  if (typeof e === "object" && e && "message" in e) return String((e as { message?: unknown }).message);
  return String(e);
}

async function findByDedupeKey(sb: SupabaseClient, dedupeKey: string): Promise<string | null> {
  const { data, error } = await sb
    .from("brain_decisions")
    .select("id")
    .eq("dedupe_key", dedupeKey)
    .maybeSingle();
  if (error) throw new Error(`brain_log: decision lookup failed: ${errText(error)}`);
  return (data as { id?: string } | null)?.id ?? null;
}

/**
 * Insert one decision. Requires actor, lever and usage_class (light|heavy).
 * With a dedupe_key it is idempotent: a second call returns the existing
 * row's id with created=false and writes nothing.
 */
export async function insertDecision(sb: SupabaseClient, input: DecisionInsert): Promise<InsertDecisionResult> {
  const row = validateDecisionInsert(input);
  const dedupeKey = typeof row.dedupe_key === "string" && row.dedupe_key.trim() ? row.dedupe_key.trim() : null;

  if (!dedupeKey) {
    const { data, error } = await sb.from("brain_decisions").insert(row).select("id").single();
    if (error || !data) throw new Error(`brain_log: decision insert failed: ${errText(error)}`);
    return { id: (data as { id: string }).id, created: true };
  }

  const keyed = { ...row, dedupe_key: dedupeKey };
  const up = await sb
    .from("brain_decisions")
    .upsert(keyed, { onConflict: "dedupe_key", ignoreDuplicates: true })
    .select("id");
  if (up.error) throw new Error(`brain_log: decision upsert failed: ${errText(up.error)}`);
  const rows = (up.data as { id: string }[] | null) ?? [];
  if (rows.length > 0) return { id: rows[0].id, created: true };
  // ignoreDuplicates wrote nothing: return the existing row's id.
  const existing = await findByDedupeKey(sb, dedupeKey);
  if (!existing) throw new Error(`brain_log: no decision for dedupe_key ${dedupeKey} after upsert`);
  return { id: existing, created: false };
}

export type NotificationForDecision = NotificationLike & { id: string; decision_id?: string | null };

/**
 * Return the bell row's decision id. Uses notification.decision_id (or the
 * stored one if the caller did not select it); otherwise inserts a proposed
 * decision keyed by the bell dedupe_key and stamps decision_id on the bell
 * row (only while it is still null). Throws if it can neither find nor
 * create one — safe-act must fail closed on that.
 */
export async function ensureDecisionForNotification(
  sb: SupabaseClient,
  notification: NotificationForDecision,
  opts: { actor?: string } = {},
): Promise<string> {
  if (!notification || typeof notification.id !== "string" || !notification.id) {
    throw new Error("brain_log: notification id is required");
  }
  if (typeof notification.decision_id === "string" && notification.decision_id) return notification.decision_id;

  let bell: NotificationForDecision = notification;
  if (notification.decision_id === undefined || !notification.dedupe_key) {
    const { data, error } = await sb
      .from("brain_notifications")
      .select("id, dedupe_key, theme, severity, sku, title, detail, payload, decision_id")
      .eq("id", notification.id)
      .maybeSingle();
    if (error) throw new Error(`brain_log: notification lookup failed: ${errText(error)}`);
    if (!data) throw new Error(`brain_log: notification ${notification.id} not found`);
    bell = data as NotificationForDecision;
    if (typeof bell.decision_id === "string" && bell.decision_id) return bell.decision_id;
  }

  const row = buildProposalRow(bell, opts.actor ?? "safe-act");
  const { id } = await insertDecision(sb, { ...row, notification_id: bell.id });

  const { data: stamped, error: stampErr } = await sb
    .from("brain_notifications")
    .update({ decision_id: id })
    .eq("id", bell.id)
    .is("decision_id", null)
    .select("decision_id");
  if (stampErr) throw new Error(`brain_log: notification stamp failed: ${errText(stampErr)}`);
  if (Array.isArray(stamped) && stamped.length > 0) return id;

  // Someone stamped it first (pulse, backfill, another confirm): use theirs.
  const { data: again, error: againErr } = await sb
    .from("brain_notifications")
    .select("decision_id")
    .eq("id", bell.id)
    .maybeSingle();
  if (againErr) throw new Error(`brain_log: notification re-read failed: ${errText(againErr)}`);
  const current = (again as { decision_id?: string | null } | null)?.decision_id;
  if (!current) throw new Error(`brain_log: could not stamp decision on notification ${bell.id}`);
  return current;
}

export type TransitionExtra = {
  metrics_after?: Record<string, unknown>;
  metrics_before?: Record<string, unknown>;
};

/**
 * Move a decision to `to` with a status_note. Checks canMove against the
 * current status first and throws a clear error on an illegal or unknown
 * move. The update is conditional on the status it read, so a concurrent
 * move makes this throw instead of silently skipping a step.
 */
export async function transitionDecision(
  sb: SupabaseClient,
  id: string,
  to: DecisionStatus,
  note: string | null,
  extra: TransitionExtra = {},
): Promise<{ id: string; from: DecisionStatus; to: DecisionStatus }> {
  if (!id) throw new Error("brain_log: decision id is required");
  const { data, error } = await sb.from("brain_decisions").select("id, status").eq("id", id).maybeSingle();
  if (error) throw new Error(`brain_log: decision read failed: ${errText(error)}`);
  if (!data) throw new Error(`brain_log: decision ${id} not found`);
  const from = (data as { status: unknown }).status;
  if (!isStatus(from)) throw new Error(`brain_log: decision ${id} has unknown status "${String(from)}"`);
  assertMove(from, to);

  const patch: Record<string, unknown> = { status: to, status_note: note ?? null };
  if (extra.metrics_after) patch.metrics_after = extra.metrics_after;
  if (extra.metrics_before) patch.metrics_before = extra.metrics_before;

  const { data: moved, error: moveErr } = await sb
    .from("brain_decisions")
    .update(patch)
    .eq("id", id)
    .eq("status", from)
    .select("id");
  if (moveErr) throw new Error(`brain_log: move ${from} -> ${to} failed: ${errText(moveErr)}`);
  if (!Array.isArray(moved) || moved.length === 0) {
    throw new Error(`brain_log: decision ${id} changed status during move ${from} -> ${to}`);
  }
  return { id, from, to };
}

/** One brain_metric_snapshots row (e.g. label act_before / act_after, source live_read). */
export async function recordSnapshot(
  sb: SupabaseClient,
  decisionId: string,
  label: string,
  metrics: Record<string, unknown>,
  source: string,
  opts: { sku?: string | null; platform?: string | null } = {},
): Promise<string> {
  if (!decisionId) throw new Error("brain_log: snapshot decision id is required");
  if (!label) throw new Error("brain_log: snapshot label is required");
  if (!source) throw new Error("brain_log: snapshot source is required");
  const { data, error } = await sb
    .from("brain_metric_snapshots")
    .insert({
      decision_id: decisionId,
      window_label: label,
      metrics: metrics ?? {},
      source,
      sku: opts.sku ?? null,
      platform: opts.platform ?? "ebay",
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`brain_log: snapshot insert failed: ${errText(error)}`);
  return (data as { id: string }).id;
}
