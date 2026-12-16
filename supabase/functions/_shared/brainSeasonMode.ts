// KK Brain plan 32 phase 8 -- season_scan + season_upsert runners for brain-ebay-pulse.
// Pure TS: no Deno, no URL imports, no node: imports. Supabase client and insertDecision are injected.
// Scan (light): one bell per open season window per ET day, each with a decision (lever season) and an
// idempotent dedupe_key. Upsert (admin JWT only): writes the lever-season decision FIRST; if that fails the
// brain_seasons row is not touched. Never calls a marketplace. Never inserts brain_experiments.
import { clampShare, seasonState, SHARE_MAX, SHARE_MIN, type SeasonRow } from "./brainSeason.ts";
import { buildSeasonProposals, SEASON_LEVER, type SeasonProposal, type SeasonSku } from "./brainSeasonProposals.ts";
// brain/63-activity-choices phase 3: season tilt = one Approve/Deny per open season; Deny snoozes 14 days; one live row.
import { isSnoozed, seasonIssueKey, seasonSnoozeKey, type SnoozeRow } from "./brainChoiceCore.ts";

export const SEASON_SCAN_MODE = "season_scan";
export const SEASON_UPSERT_MODE = "season_upsert";
export const SEASON_ACTOR = "season_engine";
const SEASON_COLS = "slug, name, event_on, lead_days, post_season_days, window_start, window_end, themed_share_pct, active";

// deno-lint-ignore no-explicit-any
type Sb = any;
type DecisionIn = Record<string, unknown>;
export type SeasonDeps = { insertDecision: (sb: Sb, row: DecisionIn) => Promise<{ id: string; created: boolean }> };
export type ModeResult = { http: number; body: Record<string, unknown> };

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function seasonEtDate(d: Date = new Date()): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return g("year") + "-" + g("month") + "-" + g("day");
}

/** One bell key per season per ET day (re-runs the same day write nothing new). */
export function seasonBellKey(slug: string, etDate: string): string {
  return "season:" + slug + ":" + String(etDate).slice(0, 10);
}

/** Group proposals by season; the bell theme is season_tilt while open and season_stop post-season. */
export function seasonBellRows(proposals: SeasonProposal[], etDate: string) {
  const bySlug = new Map<string, SeasonProposal[]>();
  for (const p of proposals) {
    const list = bySlug.get(p.season_slug) ?? [];
    list.push(p);
    bySlug.set(p.season_slug, list);
  }
  const out: { slug: string; bell: Record<string, unknown>; decision: DecisionIn }[] = [];
  for (const [slug, list] of bySlug) {
    const post = list.every((p) => p.state === "post_season");
    const theme = post ? "season_stop" : "season_tilt";
    const head = list.find((p) => p.theme === theme) ?? list[0];
    const key = seasonBellKey(slug, etDate);
    const payload = {
      season_slug: slug, state: head.state, lever: SEASON_LEVER, apply: false,
      url: "/pages/admin/seasons.html",
      // Tilt is a real choice (Approve previews the hand-off, nothing auto-applies); post-season stop stays a note.
      ...(theme === "season_tilt" ? { choice_kind: "season_tilt", propose_only: false, snooze_key: seasonSnoozeKey(slug), auto_apply: false } : {}),
      proposals: list.map((p) => ({ theme: p.theme, kind: p.kind, title: p.title, body: p.body, target_plans: p.target_plans, payload: p.decision.payload })),
    };
    out.push({
      slug,
      bell: {
        dedupe_key: key, theme, severity: "info", sku: null,
        title: head.title, detail: list.map((p) => p.body).join(" | "),
        propose: theme === "season_tilt"
          ? "Approve previews, then hands this tilt to the existing plan 49 / 15 / 53 paths. Nothing is written to eBay by Approve. Deny snoozes it 14 days."
          : "Proposal only. Plans 13-17 confirm; nothing is applied.",
        payload, created_for_date: etDate,
      },
      decision: {
        actor: SEASON_ACTOR, lever: SEASON_LEVER, usage_class: "light", status: "proposed",
        proposal: head.title, rationale: "season " + slug + " " + head.state + " on " + etDate,
        metrics_before: payload, dedupe_key: key, issue_key: seasonIssueKey(slug),
      },
    });
  }
  return out;
}

export async function runSeasonScan(sb: Sb, opts: { dryRun: boolean; today?: string }, deps: SeasonDeps): Promise<ModeResult> {
  const etDate = opts.today ?? seasonEtDate();
  const base = { ok: true, mode: SEASON_SCAN_MODE, dry_run: opts.dryRun, et_date: etDate };
  const sr = await sb.from("brain_seasons").select(SEASON_COLS).eq("active", true);
  if (sr.error) return { http: 500, body: { ...base, ok: false, error: "seasons_read_failed", detail: sr.error.message, written: 0 } };
  const rows = (sr.data || []) as SeasonRow[];
  const open = rows.filter((r) => { const s = seasonState(r, etDate); return s.in_lead || s.in_window || s.post_season; });
  if (!open.length) return { http: 200, body: { ...base, open: [], written: 0, proposed: [] } };

  // Tags (best effort). eBay-facing tilt drops ebay_do_not_list SKUs inside the proposal builder.
  let skusBySlug: Record<string, SeasonSku[]> | undefined;
  const tr = await sb.from("brain_sku_season_tags").select("season_slug, product_id, products(code, ebay_do_not_list)")
    .in("season_slug", open.map((r) => r.slug));
  if (!tr.error) {
    skusBySlug = {};
    for (const t of (tr.data || []) as { season_slug: string; product_id: string; products?: { code?: string; ebay_do_not_list?: boolean } | null }[]) {
      (skusBySlug[t.season_slug] ??= []).push({ product_id: t.product_id, code: t.products?.code ?? null, ebay_do_not_list: t.products?.ebay_do_not_list ?? null });
    }
  }
  const { proposals, refused } = buildSeasonProposals(open, etDate, { skusBySlug });
  const bells = seasonBellRows(proposals, etDate);
  const proposed: Record<string, unknown>[] = [];
  const skipped: Record<string, unknown>[] = [];
  let written = 0;
  // Deny snoozes (fail open: table missing -> none) and the open live row per season (update, not a second copy).
  let snoozes: SnoozeRow[] = [];
  try {
    const sz = await sb.from("brain_choice_snoozes").select("snooze_key, until").gt("until", new Date().toISOString()).limit(500);
    if (!sz.error) snoozes = (sz.data || []) as SnoozeRow[];
  } catch { snoozes = []; }
  for (const b of bells) {
    if (isSnoozed(seasonSnoozeKey(b.slug), snoozes, Date.now())) { skipped.push({ slug: b.slug, reason: "snoozed" }); continue; }
    if (!opts.dryRun) {
      const nowIso = new Date().toISOString();
      let cur: any = null; // fail open: lookup error -> the normal insert path (dedupe_key still blocks same-day copies)
      try {
        const ob = await sb.from("brain_notifications").select("id, dedupe_key, decision_id, title, detail, payload, created_at")
          .eq("theme", b.bell.theme).eq("payload->>season_slug", b.slug).is("dismissed_at", null).is("acted_at", null)
          .order("created_at", { ascending: false }).limit(1);
        cur = !ob.error && Array.isArray(ob.data) && ob.data.length ? ob.data[0] : null;
      } catch { cur = null; }
      if (cur && cur.dedupe_key !== b.bell.dedupe_key) {
        const prev = cur.payload && typeof cur.payload === "object" ? cur.payload : {};
        const hist = Array.isArray(prev.history) ? prev.history : [];
        const changed = cur.title !== b.bell.title || cur.detail !== b.bell.detail;
        const payload = { ...(b.bell.payload as Record<string, unknown>), history: changed ? [{ at: cur.created_at ?? null, title: cur.title ?? null, detail: cur.detail ?? null }, ...hist].slice(0, 10) : hist, live_since: prev.live_since ?? cur.created_at ?? null, last_seen: nowIso };
        const up = await sb.from("brain_notifications").update({ title: b.bell.title, detail: b.bell.detail, propose: b.bell.propose, payload, created_at: nowIso, created_for_date: etDate }).eq("id", cur.id);
        if (!up.error && cur.decision_id) await sb.from("brain_decisions").update({ ts: nowIso, proposal: b.decision.proposal, rationale: b.decision.rationale }).eq("id", cur.decision_id).eq("status", "proposed");
        if (!up.error) { proposed.push({ slug: b.slug, dedupe_key: b.bell.dedupe_key, theme: b.bell.theme, decision_id: cur.decision_id ?? null, bell_written: false, live_updated: true }); continue; }
      }
    }
    if (opts.dryRun) { proposed.push({ slug: b.slug, dedupe_key: b.bell.dedupe_key, theme: b.bell.theme, decision_id: null, bell_written: false }); continue; }
    let decisionId: string;
    try { decisionId = (await deps.insertDecision(sb, b.decision)).id; } catch (e) { skipped.push({ slug: b.slug, reason: "decision_failed", detail: errMsg(e) }); continue; }
    const { data, error } = await sb.from("brain_notifications")
      .upsert({ ...b.bell, decision_id: decisionId }, { onConflict: "dedupe_key", ignoreDuplicates: true }).select("dedupe_key");
    if (error) { skipped.push({ slug: b.slug, reason: "bell_failed", detail: error.message }); continue; }
    const n = (data || []).length;
    written += n;
    proposed.push({ slug: b.slug, dedupe_key: b.bell.dedupe_key, theme: b.bell.theme, decision_id: decisionId, bell_written: n > 0 });
  }
  return { http: 200, body: { ...base, ok: skipped.length === 0, open: open.map((r) => r.slug), written, proposed, skipped, refused } };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EDITABLE = ["name", "event_on", "window_start", "window_end", "themed_share_pct", "lead_days", "post_season_days", "active"] as const;

/** Validate a phone save. Returns the patch or an error code. */
export function buildSeasonPatch(body: Record<string, unknown>): { ok: true; slug: string; patch: Record<string, unknown> } | { ok: false; error: string } {
  const slug = typeof body.slug === "string" ? body.slug.trim() : "";
  if (!/^[a-z0-9_]+$/.test(slug)) return { ok: false, error: "bad_slug" };
  const src = (body.season && typeof body.season === "object" ? body.season : body) as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  for (const k of EDITABLE) {
    if (!(k in src)) continue;
    const v = src[k];
    if (k === "event_on" || k === "window_start" || k === "window_end") {
      if (v === null || v === "") patch[k] = null;
      else if (typeof v === "string" && DATE_RE.test(v)) patch[k] = v;
      else return { ok: false, error: "bad_" + k };
    } else if (k === "themed_share_pct") {
      const n = Number(v);
      if (!Number.isFinite(n) || n < SHARE_MIN || n > SHARE_MAX) return { ok: false, error: "share_out_of_range" };
      patch[k] = clampShare(n);
    } else if (k === "lead_days" || k === "post_season_days") {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 365) return { ok: false, error: "bad_" + k };
      patch[k] = n;
    } else if (k === "active") {
      if (typeof v !== "boolean") return { ok: false, error: "bad_active" };
      patch[k] = v;
    } else if (k === "name") {
      const s = String(v ?? "").trim();
      if (!s || s.length > 80) return { ok: false, error: "bad_name" };
      patch[k] = s;
    }
  }
  if (!Object.keys(patch).length) return { ok: false, error: "nothing_to_save" };
  const ws = (patch.window_start ?? null) as string | null, we = (patch.window_end ?? null) as string | null;
  if (ws && we && ws > we) return { ok: false, error: "window_start_after_end" };
  return { ok: true, slug, patch };
}

export async function runSeasonUpsert(
  sb: Sb, opts: { isCron: boolean; adminUserId: string | null; body: Record<string, unknown>; dryRun: boolean }, deps: SeasonDeps,
): Promise<ModeResult> {
  const base = { mode: SEASON_UPSERT_MODE, dry_run: opts.dryRun };
  if (opts.isCron || !opts.adminUserId) return { http: 403, body: { ...base, ok: false, error: "admin_only", written: 0 } };
  const v = buildSeasonPatch(opts.body);
  if (!v.ok) return { http: 400, body: { ...base, ok: false, error: v.error, written: 0 } };
  const cur = await sb.from("brain_seasons").select(SEASON_COLS).eq("slug", v.slug).maybeSingle();
  if (cur.error) return { http: 500, body: { ...base, ok: false, error: "season_read_failed", detail: cur.error.message, written: 0 } };
  if (!cur.data) return { http: 404, body: { ...base, ok: false, error: "season_not_found", written: 0 } };
  const next = { ...(cur.data as Record<string, unknown>), ...v.patch };
  if (next.window_start && next.window_end && String(next.window_start) > String(next.window_end)) {
    return { http: 400, body: { ...base, ok: false, error: "window_start_after_end", written: 0 } };
  }
  if (opts.dryRun) return { http: 200, body: { ...base, ok: true, slug: v.slug, patch: v.patch, decision_id: null, written: 0 } };
  // Decision FIRST (lever season, status proposed). Failure => the row is not updated.
  let decisionId: string;
  try {
    decisionId = (await deps.insertDecision(sb, {
      actor: "admin:" + opts.adminUserId, lever: SEASON_LEVER, usage_class: "light", status: "proposed",
      proposal: "Season calendar save: " + v.slug, rationale: "phone season_upsert",
      metrics_before: { season: cur.data }, metrics_after: { patch: v.patch },
    })).id;
  } catch (e) {
    return { http: 500, body: { ...base, ok: false, error: "decision_failed", detail: errMsg(e), written: 0 } };
  }
  const up = await sb.from("brain_seasons").update({ ...v.patch, updated_at: new Date().toISOString() }).eq("slug", v.slug).select(SEASON_COLS);
  if (up.error) return { http: 500, body: { ...base, ok: false, error: "season_update_failed", detail: up.error.message, decision_id: decisionId, written: 0 } };
  const n = (up.data || []).length;
  return { http: n === 1 ? 200 : 500, body: { ...base, ok: n === 1, slug: v.slug, season: (up.data || [])[0] ?? null, decision_id: decisionId, written: n } };
}
