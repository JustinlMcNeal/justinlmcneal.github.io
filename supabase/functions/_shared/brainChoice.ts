/**
 * KK Brain plan 63 (activity choices) phase 3 -- Supabase side of the choice rules in brainChoiceCore.ts.
 *
 *   loadActiveSnoozes      brain_choice_snoozes (until > now). Fails open to [] (table not applied yet -> no snoozes).
 *   loadLiveIssues         open proposed decisions by issue_key (+ their open bell) for one-live-row updates.
 *   applyLiveUpdates       same decision + bell get the new title/detail/metrics/ts; history kept in payload.history.
 *   refreshOpenBell        hold bell writers: update the open bell (and its decision) instead of a new dated copy.
 *   runChoiceMode          brain-safe-act choice_preview / choice_confirm / choice_deny (admin user only).
 *   splitAdvisorDigest     one Needs-me advisor bell per digest suggestion (skips snoozed item keys).
 *
 * No marketplace call, no spend, no settings write, no delete. Deny = dismissed_at (the DB trigger moves the decision
 * proposed -> dismissed) + one snooze upsert. Callers pass a service-role client.
 */

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { insertDecision, transitionDecision } from "./brainLog.ts";
import {
  advisorSnoozeKey,
  type BellLike,
  buildSnoozeRow,
  choiceApproveRoute,
  choiceDeepLink,
  choiceKindFor,
  isSnoozed,
  type LiveIssue,
  type LiveUpdate,
  planChoiceApprove,
  snoozeKeyForBell,
  type SnoozeRow,
  splitAdvisorSuggestions,
} from "./brainChoiceCore.ts";

export const SNOOZE_TABLE = "brain_choice_snoozes";
export const CHOICE_PREVIEW_MODE = "choice_preview";
export const CHOICE_CONFIRM_MODE = "choice_confirm";
export const CHOICE_DENY_MODE = "choice_deny";
export const CHOICE_MODES: readonly string[] = [CHOICE_PREVIEW_MODE, CHOICE_CONFIRM_MODE, CHOICE_DENY_MODE];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BELL_COLS = "id, dedupe_key, theme, severity, sku, title, detail, propose, payload, decision_id, dismissed_at, acted_at, created_at";

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object" && "message" in e) return String((e as { message?: unknown }).message);
  return String(e);
}

/** Live snoozes. Any read error (e.g. 20270250 not applied yet) -> [] so writers keep working. */
export async function loadActiveSnoozes(sb: SupabaseClient, nowMs: number = Date.now()): Promise<{ rows: SnoozeRow[]; error: string | null }> {
  try {
    const { data, error } = await sb.from(SNOOZE_TABLE).select("snooze_key, until").gt("until", new Date(nowMs).toISOString()).limit(2000);
    if (error) return { rows: [], error: error.message };
    return { rows: (data || []) as SnoozeRow[], error: null };
  } catch (e) {
    return { rows: [], error: errMsg(e) };
  }
}

/** issue_key -> live proposed decision (+ open bell). Fails open to an empty map (writers then insert as before). */
export async function loadLiveIssues(sb: SupabaseClient, issueKeys: readonly string[]): Promise<{ live: Map<string, LiveIssue>; error: string | null }> {
  const live = new Map<string, LiveIssue>();
  const keys = [...new Set(issueKeys.filter(Boolean))];
  if (!keys.length) return { live, error: null };
  try {
    const { data, error } = await sb.from("brain_decisions")
      .select("id, issue_key, ts, proposal, rationale, notification_id")
      .eq("status", "proposed").eq("is_test", false).in("issue_key", keys)
      .order("ts", { ascending: false }).limit(2000);
    if (error) return { live, error: error.message };
    const decs = (data || []) as Array<{ id: string; issue_key: string; ts?: string | null; proposal?: string | null; rationale?: string | null; notification_id?: string | null }>;
    const ids = decs.map((d) => d.id);
    const bells = new Map<string, { id: string; title?: string | null; detail?: string | null; payload?: Record<string, unknown> | null }>();
    if (ids.length) {
      const b = await sb.from("brain_notifications").select("id, decision_id, title, detail, payload")
        .in("decision_id", ids).is("dismissed_at", null).is("acted_at", null);
      if (!b.error) for (const r of (b.data || []) as Array<{ id: string; decision_id: string; title?: string; detail?: string; payload?: Record<string, unknown> }>) bells.set(r.decision_id, r);
    }
    for (const d of decs) {
      if (live.has(d.issue_key)) continue; // newest proposed row is the live one
      const bell = bells.get(d.id);
      if (!bell) continue; // no open bell -> handled already; a new row may be proposed
      live.set(d.issue_key, { issue_key: d.issue_key, decision_id: d.id, notification_id: bell.id, title: bell.title ?? d.proposal ?? null, detail: bell.detail ?? d.rationale ?? null, payload: bell.payload ?? null, ts: d.ts ?? null });
    }
    return { live, error: null };
  } catch (e) {
    return { live, error: errMsg(e) };
  }
}

/** Write planned live-row updates. Never throws; returns counts + errors. */
export async function applyLiveUpdates<T>(sb: SupabaseClient, updates: readonly LiveUpdate<T>[]): Promise<{ updated: number; errors: string[] }> {
  let updated = 0;
  const errors: string[] = [];
  for (const u of updates) {
    try {
      const d = await sb.from("brain_decisions").update(u.decision_patch).eq("id", u.decision_id).eq("status", "proposed");
      if (d.error) { errors.push(`live_decision ${u.issue_key}: ${d.error.message}`); continue; }
      if (u.notification_id) {
        const b = await sb.from("brain_notifications").update(u.bell_patch).eq("id", u.notification_id).is("dismissed_at", null).is("acted_at", null);
        if (b.error) { errors.push(`live_bell ${u.issue_key}: ${b.error.message}`); continue; }
      }
      updated++;
    } catch (e) {
      errors.push(`live ${u.issue_key}: ${errMsg(e)}`);
    }
  }
  return { updated, errors };
}

/**
 * Hold bell writers: when an open bell of `theme` already matches payload[matchKey] = matchValue, update it (title,
 * detail, propose, payload + history, created_at) and its proposed decision (ts, proposal, rationale) instead of a new
 * dated row. Returns the bell id, or null when there is no open bell (caller inserts as before). Fails open (null).
 */
export async function refreshOpenBell(sb: SupabaseClient, i: {
  theme: string; matchKey: string; matchValue: string; title: string; detail: string; propose: string | null;
  payload: Record<string, unknown>; nowIso: string; createdForDate: string;
}): Promise<{ notification_id: string; decision_id: string | null } | null> {
  try {
    const { data, error } = await sb.from("brain_notifications").select("id, decision_id, title, detail, payload, created_at")
      .eq("theme", i.theme).is("dismissed_at", null).is("acted_at", null)
      .eq(`payload->>${i.matchKey}`, i.matchValue)
      .order("created_at", { ascending: false }).limit(1);
    if (error || !data || !data.length) return null;
    const cur = data[0] as { id: string; decision_id?: string | null; title?: string | null; detail?: string | null; payload?: Record<string, unknown> | null; created_at?: string | null };
    const prev = cur.payload && typeof cur.payload === "object" ? cur.payload : {};
    const prevHist = Array.isArray(prev.history) ? prev.history : [];
    const changed = (cur.title ?? "") !== i.title || (cur.detail ?? "") !== i.detail;
    const history = changed ? [{ at: cur.created_at ?? null, title: cur.title ?? null, detail: cur.detail ?? null }, ...prevHist].slice(0, 10) : prevHist;
    const payload = { ...i.payload, history, live_since: prev.live_since ?? cur.created_at ?? null, last_seen: i.nowIso };
    const up = await sb.from("brain_notifications").update({ title: i.title, detail: i.detail, propose: i.propose, payload, created_at: i.nowIso, created_for_date: i.createdForDate }).eq("id", cur.id);
    if (up.error) return null;
    if (cur.decision_id) {
      await sb.from("brain_decisions").update({ ts: i.nowIso, proposal: i.propose ?? i.title, rationale: i.detail }).eq("id", cur.decision_id).eq("status", "proposed");
    }
    return { notification_id: cur.id, decision_id: cur.decision_id ?? null };
  } catch {
    return null;
  }
}

type ModeResult = { status: number; body: Record<string, unknown> };
const refuseChoice = (mode: string, error: string, extra: Record<string, unknown> = {}, status = 200): ModeResult =>
  ({ status, body: { ok: false, mode, error, rows_written: 0, ...extra } });

/**
 * brain-safe-act choice modes (admin user only; the caller already checked admin auth).
 *   choice_preview { notification_id }  dry: what Approve would record / hand off. Writes nothing.
 *   choice_confirm { notification_id }  decision proposed -> approved, bell acted_at + payload.approved. No marketplace,
 *                                       no spend, no settings. under_2 (price_draft) and parcel_receive are refused here
 *                                       (they use price_preview/price_confirm and the Receive link).
 *   choice_deny    { notification_id }  bell dismissed_at (trigger -> decision dismissed) + 14-day snooze upsert.
 *                                       Works for any bell; a missing snooze table still dismisses (snooze_error set).
 */
export async function runChoiceMode(sb: SupabaseClient, body: unknown, userId: string, nowMs: number = Date.now()): Promise<ModeResult> {
  const b = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const mode = String(b.mode || "");
  if (!CHOICE_MODES.includes(mode)) return refuseChoice(mode, "invalid_mode", {}, 400);
  const nid = typeof b.notification_id === "string" ? b.notification_id.trim() : "";
  if (!UUID_RE.test(nid)) return refuseChoice(mode, "invalid_notification_id", {}, 400);
  const { data, error } = await sb.from("brain_notifications").select(BELL_COLS).eq("id", nid).maybeSingle();
  if (error) return refuseChoice(mode, "notification_lookup_failed", { detail: error.message }, 500);
  if (!data) return refuseChoice(mode, "notification_not_found", {}, 404);
  const bell = data as BellLike & { id: string };
  const nowIso = new Date(nowMs).toISOString();
  const kind = choiceKindFor(bell);

  if (mode === CHOICE_DENY_MODE) {
    if (bell.dismissed_at || bell.acted_at) return refuseChoice(mode, "already_handled", { notification_id: nid });
    const dis = await sb.from("brain_notifications").update({ dismissed_at: nowIso }).eq("id", nid).is("dismissed_at", null).is("acted_at", null).select("id");
    if (dis.error) return refuseChoice(mode, "dismiss_failed", { detail: dis.error.message }, 500);
    const key = snoozeKeyForBell(bell);
    let snoozeError: string | null = null;
    let until: string | null = null;
    if (key) {
      try {
        const row = buildSnoozeRow({ key, lever: kind ?? (bell.theme ?? null), sku: bell.sku ?? null, decisionId: bell.decision_id ?? null, createdBy: userId, nowMs });
        until = row.until;
        const up = await sb.from(SNOOZE_TABLE).upsert(row, { onConflict: "snooze_key" });
        if (up.error) snoozeError = up.error.message;
      } catch (e) {
        snoozeError = errMsg(e);
      }
    }
    return { status: 200, body: { ok: true, mode, notification_id: nid, kind, denied_by: userId, snooze_key: key, snooze_until: until, snooze_error: snoozeError, rows_written: (dis.data || []).length + (key && !snoozeError ? 1 : 0), marketplace_write: false } };
  }

  const route = choiceApproveRoute(kind);
  if (route === "price_confirm" && mode === CHOICE_CONFIRM_MODE && b.after_price_confirm === true) {
    // under_2: the change itself already went through price_preview -> price_confirm (kill switch, caps, floor). This
    // only closes the original per-SKU row so it does not reprint. No marketplace call here.
    if (bell.dismissed_at || bell.acted_at) return refuseChoice(mode, "already_handled", { notification_id: nid });
    if (bell.decision_id) {
      try { await transitionDecision(sb, bell.decision_id, "approved", "Approved on Activity; applied via price_confirm."); } catch { /* already moved */ }
    }
    const p = bell.payload && typeof bell.payload === "object" ? bell.payload : {};
    const up = await sb.from("brain_notifications").update({ acted_at: nowIso, payload: { ...p, approved: { at: nowIso, kind, via: "price_confirm" } } }).eq("id", nid).is("acted_at", null).select("id");
    if (up.error) return refuseChoice(mode, "bell_update_failed", { detail: up.error.message }, 500);
    return { status: 200, body: { ok: true, mode, notification_id: nid, kind, closed_after_price_confirm: true, rows_written: (up.data || []).length, marketplace_write: false } };
  }
  if (route === "price_confirm") return refuseChoice(mode, "use_price_confirm", { notification_id: nid, kind });
  if (route === "receive_link") return refuseChoice(mode, "receive_in_parcel_import", { notification_id: nid, kind, deep_link: choiceDeepLink(kind, bell) });
  const plan = planChoiceApprove(bell, nowIso);
  if (!plan.ok) return refuseChoice(mode, plan.reason, { notification_id: nid, kind });
  if (mode === CHOICE_PREVIEW_MODE) {
    return { status: 200, body: { ok: true, mode, notification_id: nid, kind, dry_run: true, rows_written: 0, marketplace_write: false, spend: false, deep_link: plan.deep_link, preview: plan.preview } };
  }
  // confirm: decision first (fails closed), then the bell.
  let decisionId = bell.decision_id ?? null;
  if (decisionId) {
    try {
      await transitionDecision(sb, decisionId, "approved", `Approved on Activity (${plan.kind}); no marketplace write, no spend.`);
    } catch (e) {
      return refuseChoice(mode, "decision_move_failed", { detail: errMsg(e), notification_id: nid }, 409);
    }
  }
  const up = await sb.from("brain_notifications").update(plan.bell_patch).eq("id", nid).is("dismissed_at", null).is("acted_at", null).select("id");
  if (up.error) return refuseChoice(mode, "bell_update_failed", { detail: up.error.message, decision_id: decisionId }, 500);
  return { status: 200, body: { ok: true, mode, notification_id: nid, kind, decision_id: decisionId, approved_by: userId, deep_link: plan.deep_link, preview: plan.preview, rows_written: 1 + (decisionId ? 1 : 0), marketplace_write: false, spend: false } };
}

/**
 * Advisor digest split: for the newest published digest whose bell is still open, write one advisor bell per
 * suggestion (choice_kind advisor_item, decision proposed, issue advisor|<item_key>), skipping snoozed keys, and mark the
 * digest bell as a note (payload.split = true). Dry run reports only. Never throws.
 */
export async function splitAdvisorDigest(sb: SupabaseClient, opts: { dryRun: boolean; nowMs?: number; actor?: string }): Promise<Record<string, unknown>> {
  const nowMs = opts.nowMs ?? Date.now();
  try {
    const dg = await sb.from("brain_advisor_digests").select("id, week_start, body, suggestions, notification_id, status")
      .eq("status", "published").order("created_at", { ascending: false }).limit(1);
    if (dg.error) return { ok: false, error: "digest_read_failed", detail: dg.error.message };
    const d = (dg.data || [])[0] as { id: string; week_start?: string; body?: string; suggestions?: unknown; notification_id?: string | null } | undefined;
    if (!d) return { ok: true, skipped: "no_digest" };
    const items = splitAdvisorSuggestions(d.suggestions, d.body);
    const snz = await loadActiveSnoozes(sb, nowMs);
    const todo = items.filter((it) => !isSnoozed(advisorSnoozeKey(it.item_key), snz.rows, nowMs));
    if (opts.dryRun) return { ok: true, dry_run: true, digest_id: d.id, items: items.length, would_write: todo.length, snoozed: items.length - todo.length };
    let written = 0;
    const errors: string[] = [];
    const week = String(d.week_start || "").slice(0, 10);
    for (const it of todo) {
      const dedupe = `advisor-item:${week}:${it.item_key}`;
      const ex = await sb.from("brain_notifications").select("id").eq("dedupe_key", dedupe).maybeSingle();
      if (!ex.error && ex.data) continue;
      try {
        const dec = await insertDecision(sb, {
          actor: opts.actor ?? "pulse", lever: "advisor", usage_class: "light", status: "proposed", platform: "all",
          proposal: it.text, rationale: "Advisor digest " + week + (it.section ? " · " + it.section : ""),
          metrics_before: { digest_id: d.id, item_key: it.item_key, gate_raise: it.gate_raise },
          dedupe_key: dedupe, issue_key: "advisor|" + it.item_key,
        });
        const up = await sb.from("brain_notifications").upsert({
          dedupe_key: dedupe, theme: "advisor", severity: "info", sku: null, title: it.text.slice(0, 160), detail: it.text,
          propose: it.gate_raise ? "Gate raise: sentence only. Approve records it; nothing is written to settings." : "Approve marks it accepted and opens the owning page. Deny snoozes it 14 days.",
          created_for_date: new Date(nowMs).toISOString().slice(0, 10), decision_id: dec.id,
          payload: { choice_kind: "advisor_item", item_key: it.item_key, section: it.section, gate_raise: it.gate_raise, digest_id: d.id, url: it.url, snooze_key: advisorSnoozeKey(it.item_key), propose_only: false, auto_apply: false },
        }, { onConflict: "dedupe_key", ignoreDuplicates: true }).select("id");
        if (up.error) errors.push(`advisor_item ${it.item_key}: ${up.error.message}`);
        else written += (up.data || []).length;
      } catch (e) {
        errors.push(`advisor_item ${it.item_key}: ${errMsg(e)}`);
      }
    }
    if (d.notification_id) {
      const nb = await sb.from("brain_notifications").select("payload").eq("id", d.notification_id).maybeSingle();
      const p = nb.data && (nb.data as { payload?: Record<string, unknown> }).payload || {};
      if (!nb.error && p.split !== true) await sb.from("brain_notifications").update({ payload: { ...p, split: true, status_event: true, items: items.length } }).eq("id", d.notification_id);
    }
    return { ok: errors.length === 0, digest_id: d.id, items: items.length, written, snoozed: items.length - todo.length, errors, snooze_error: snz.error };
  } catch (e) {
    return { ok: false, error: "advisor_split_failed", detail: errMsg(e) };
  }
}
