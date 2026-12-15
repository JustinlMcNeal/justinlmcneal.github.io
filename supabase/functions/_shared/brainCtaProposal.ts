// KK Brain plan 34 phase 3 -- CTA / packing-insert test proposals (propose-only).
// Pure TS: no Deno, no URL imports, no node: imports. Supabase client and decision helpers are injected.
// Modes on brain-ebay-pulse (dispatched BEFORE runAllSensors, admin JWT only, LIGHT):
//   cta_propose -- validate one lever (offer | insert_copy | qr_placement), refuse when any test is already
//                  open (proposed or active), refuse payloads naming labelPrint.js, promotions, print files or a
//                  new live coupon. Decision FIRST (actor cta_propose, lever cta_offer, status proposed), then one
//                  brain_cta_tests row (status proposed) carrying decision_id. dry_run writes zero rows.
//   cta_close   -- close the one open test: proposed -> cancelled (decision proposed -> dismissed);
//                  active -> closed with outcome keep | revert | inconclusive (decision proposed -> approved,
//                  and -> inconclusive when the outcome is inconclusive). dry_run writes zero rows.
// Never writes promotions, labelPrint.js, imgs/packing-label.png, inserts, banners or coupons. No act path.
// No brain_experiments insert; CTA levers have no windowFor (window_days lives on brain_cta_tests only).

export const CTA_PROPOSE_MODE = "cta_propose";
export const CTA_CLOSE_MODE = "cta_close";
export const CTA_MODES = [CTA_PROPOSE_MODE, CTA_CLOSE_MODE] as const;
export type CtaMode = (typeof CTA_MODES)[number];
export const CTA_ACTOR = "cta_propose";
export const CTA_DECISION_LEVER = "cta_offer";
export const CTA_LEVERS = ["offer", "insert_copy", "qr_placement"] as const;
export type CtaLever = (typeof CTA_LEVERS)[number];
export const CTA_OUTCOMES = ["keep", "revert", "inconclusive"] as const;
export type CtaOutcome = (typeof CTA_OUTCOMES)[number];
export const CTA_CONTROL = "direct15";
export const CTA_WINDOW_DEFAULT = 28;
export const CTA_WINDOW_MIN = 7;
export const CTA_WINDOW_MAX = 120;
export const CTA_TABLE = "brain_cta_tests";
export const CTA_TEXT_MAX = 280;

const PROPOSE_KEYS = new Set(["mode", "dry_run", "is_test", "lever", "label_type", "challenger_label", "coupon_code", "window_days", "notes", "rationale"]);
const CLOSE_KEYS = new Set(["mode", "dry_run", "outcome", "notes", "result"]);
// Anything that would touch a live, customer-facing surface.
const FORBIDDEN_TEXT = /labelprint|packing-label|imgs\/|promotions?\b|print file|banner|usage_count|\.js\b|\.png\b/i;

export function isCtaMode(m: unknown): m is CtaMode {
  return typeof m === "string" && (CTA_MODES as readonly string[]).includes(m);
}
export function isCtaLever(l: unknown): l is CtaLever {
  return typeof l === "string" && (CTA_LEVERS as readonly string[]).includes(l);
}
export function isCtaOutcome(o: unknown): o is CtaOutcome {
  return typeof o === "string" && (CTA_OUTCOMES as readonly string[]).includes(o);
}

/** Admin JWT only: cron secret or a bare service key (no user) is refused. */
export function ctaAuthRefusal(isCron: boolean, adminUserId: string | null | undefined): string | null {
  if (isCron) return "cta_requires_admin_jwt";
  if (!adminUserId || !String(adminUserId).trim()) return "cta_requires_admin_jwt";
  return null;
}

function collectStrings(v: unknown, out: string[], depth = 0): void {
  if (depth > 4 || v == null) return;
  if (typeof v === "string") { out.push(v); return; }
  if (Array.isArray(v)) { for (const x of v) collectStrings(x, out, depth + 1); return; }
  if (typeof v === "object") {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) { out.push(k); collectStrings(x, out, depth + 1); }
  }
}

/** Returns a refusal code when the payload names a live surface (print file, promotions, banner, coupon write). */
export function forbiddenPayloadReason(body: Record<string, unknown>, allowed: Set<string>): string | null {
  for (const k of Object.keys(body)) if (!allowed.has(k)) return "unknown_field:" + k;
  const strs: string[] = [];
  for (const [k, v] of Object.entries(body)) { if (k !== "mode") collectStrings(v, strs); }
  for (const s of strs) if (FORBIDDEN_TEXT.test(s)) return "live_surface_refused";
  return null;
}

export type CtaProposalInput = {
  lever: CtaLever;
  label_type: "review_cta" | "channel_cta" | null;
  challenger_label: string | null;
  coupon_code: string;
  window_days: number;
  notes: string | null;
  rationale: string | null;
  is_test: boolean;
};

export type Check<T> = { ok: true; value: T } | { ok: false; error: string };

function optText(v: unknown, field: string): Check<string | null> {
  if (v == null || v === "") return { ok: true, value: null };
  if (typeof v !== "string") return { ok: false, error: field + "_not_text" };
  const t = v.trim();
  if (t.length > CTA_TEXT_MAX) return { ok: false, error: field + "_too_long" };
  return { ok: true, value: t || null };
}

/** Validate a cta_propose body. Pure. openCount = rows in brain_cta_tests with status proposed|active. */
export function validateCtaProposal(body: Record<string, unknown>, openCount: number): Check<CtaProposalInput> {
  const bad = forbiddenPayloadReason(body, PROPOSE_KEYS);
  if (bad) return { ok: false, error: bad };
  if (!isCtaLever(body.lever)) return { ok: false, error: "lever_invalid" };
  if (openCount > 0) return { ok: false, error: "open_test_exists" };
  const lt = body.label_type ?? null;
  if (lt !== null && lt !== "review_cta" && lt !== "channel_cta") return { ok: false, error: "label_type_invalid" };
  // A new live coupon is a needs-you step: only the current control code is accepted.
  const code = body.coupon_code == null || body.coupon_code === "" ? CTA_CONTROL : body.coupon_code;
  if (typeof code !== "string" || code.trim().toLowerCase() !== CTA_CONTROL) return { ok: false, error: "new_live_coupon_refused" };
  const wd = body.window_days == null ? CTA_WINDOW_DEFAULT : body.window_days;
  if (typeof wd !== "number" || !Number.isInteger(wd) || wd < CTA_WINDOW_MIN || wd > CTA_WINDOW_MAX) return { ok: false, error: "window_days_invalid" };
  const ch = optText(body.challenger_label, "challenger_label"); if (!ch.ok) return ch;
  const notes = optText(body.notes, "notes"); if (!notes.ok) return notes;
  const why = optText(body.rationale, "rationale"); if (!why.ok) return why;
  if (body.is_test != null && typeof body.is_test !== "boolean") return { ok: false, error: "is_test_not_boolean" };
  return {
    ok: true,
    value: {
      lever: body.lever, label_type: lt as CtaProposalInput["label_type"], challenger_label: ch.value,
      coupon_code: CTA_CONTROL, window_days: wd, notes: notes.value, rationale: why.value, is_test: body.is_test === true,
    },
  };
}

export function ctaTestKey(lever: CtaLever, etDate: string, suffix: string, isTest: boolean): string {
  return "cta-" + lever + "-" + etDate + "-" + suffix.replace(/[^a-z0-9]/gi, "").slice(0, 8).toLowerCase() + (isTest ? "-test" : "");
}

export function buildCtaDecision(p: CtaProposalInput, testKey: string): Record<string, unknown> {
  const what = p.challenger_label ? p.challenger_label : "(challenger to be named by Justin)";
  return {
    actor: CTA_ACTOR,
    lever: CTA_DECISION_LEVER,
    usage_class: "light",
    status: "proposed",
    platform: "site",
    proposal: "CTA test (" + p.lever + "): " + CTA_CONTROL + " vs " + what + ", " + p.window_days + " days. Justin swaps the insert by hand.",
    rationale: p.rationale ?? "One lever at a time; measure scans and site coupon use. Propose-only.",
    metrics_before: { control_label: CTA_CONTROL, coupon_code: CTA_CONTROL, window_days: p.window_days, label_type: p.label_type },
    policy_flags: { propose_only: true, no_promotions_write: true, no_print_file_edit: true },
    dedupe_key: "cta_propose:" + testKey,
    is_test: p.is_test,
  };
}

export function buildCtaTestRow(p: CtaProposalInput, testKey: string, decisionId: string | null): Record<string, unknown> {
  return {
    test_key: testKey,
    lever: p.lever,
    status: "proposed",
    label_type: p.label_type,
    control_label: CTA_CONTROL,
    challenger_label: p.challenger_label,
    coupon_code: CTA_CONTROL,
    window_days: p.window_days,
    is_test: p.is_test,
    decision_id: decisionId,
    baseline: { control_label: CTA_CONTROL, coupon_code: CTA_CONTROL },
    notes: p.notes,
  };
}

export type OpenCtaTest = { id: string; status: "proposed" | "active"; decision_id: string | null; test_key: string };
export type CtaClosePlan = {
  test_patch: Record<string, unknown>;
  decision_moves: { to: "dismissed" | "approved" | "inconclusive"; note: string }[];
};

/** Plan a cta_close. Pure. proposed -> cancelled; active -> closed + outcome. */
export function planCtaClose(body: Record<string, unknown>, open: OpenCtaTest | null, nowIso: string): Check<CtaClosePlan> {
  const bad = forbiddenPayloadReason(body, CLOSE_KEYS);
  if (bad) return { ok: false, error: bad };
  if (!open) return { ok: false, error: "no_open_test" };
  const notes = optText(body.notes, "notes"); if (!notes.ok) return notes;
  const result = body.result == null ? {} : body.result;
  if (typeof result !== "object" || Array.isArray(result)) return { ok: false, error: "result_not_object" };
  if (open.status === "proposed") {
    if (body.outcome != null) return { ok: false, error: "outcome_needs_active_test" };
    return {
      ok: true,
      value: {
        test_patch: { status: "cancelled", ended_at: nowIso, updated_at: nowIso, ...(notes.value ? { notes: notes.value } : {}) },
        decision_moves: [{ to: "dismissed", note: "cta test cancelled before start" }],
      },
    };
  }
  if (!isCtaOutcome(body.outcome)) return { ok: false, error: "outcome_invalid" };
  const moves: CtaClosePlan["decision_moves"] = [{ to: "approved", note: "cta test ran (Justin activated by hand); closed: " + body.outcome }];
  if (body.outcome === "inconclusive") moves.push({ to: "inconclusive", note: "cta test closed inconclusive" });
  return {
    ok: true,
    value: {
      test_patch: { status: "closed", outcome: body.outcome, result, ended_at: nowIso, updated_at: nowIso, ...(notes.value ? { notes: notes.value } : {}) },
      decision_moves: moves,
    },
  };
}

// ---- runner (I/O injected) -------------------------------------------------

// deno-lint-ignore no-explicit-any
type Sb = any;
export type CtaDeps = {
  insertDecision: (sb: Sb, row: Record<string, unknown>) => Promise<{ id: string; created: boolean }>;
  transitionDecision: (sb: Sb, id: string, to: "dismissed" | "approved" | "inconclusive" | "expired", note: string | null, extra?: Record<string, unknown>) => Promise<unknown>;
};
export type CtaCtx = { isCron: boolean; adminUserId: string | null; body: Record<string, unknown>; now?: Date; suffix?: string };
export type CtaResult = { http: number; body: Record<string, unknown> };

function etDate(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function loadOpen(sb: Sb): Promise<OpenCtaTest[]> {
  const { data, error } = await sb.from(CTA_TABLE).select("id, status, decision_id, test_key").in("status", ["proposed", "active"]).limit(5);
  if (error) throw new Error("cta_open_read_failed: " + error.message);
  return (data || []) as OpenCtaTest[];
}

export async function runCtaMode(sb: Sb, mode: CtaMode, ctx: CtaCtx, deps: CtaDeps): Promise<CtaResult> {
  const dryRun = ctx.body.dry_run === true;
  const base = { mode, dry_run: dryRun, propose_only: true };
  const refusal = ctaAuthRefusal(ctx.isCron, ctx.adminUserId);
  if (refusal) return { http: 403, body: { ...base, ok: false, error: refusal, written: 0 } };
  const now = ctx.now ?? new Date();
  let open: OpenCtaTest[];
  try { open = await loadOpen(sb); } catch (e) { return { http: 500, body: { ...base, ok: false, error: "cta_open_read_failed", detail: errMsg(e), written: 0 } }; }

  if (mode === CTA_PROPOSE_MODE) {
    const v = validateCtaProposal(ctx.body, open.length);
    if (!v.ok) return { http: v.error === "open_test_exists" ? 409 : 400, body: { ...base, ok: false, error: v.error, open: open.map((o) => o.test_key), written: 0 } };
    const key = ctaTestKey(v.value.lever, etDate(now), ctx.suffix ?? crypto.randomUUID(), v.value.is_test);
    const decision = buildCtaDecision(v.value, key);
    if (dryRun) return { http: 200, body: { ...base, ok: true, test_key: key, would_insert: { decision, test: buildCtaTestRow(v.value, key, null) }, written: 0 } };
    let decisionId: string;
    try { decisionId = (await deps.insertDecision(sb, decision)).id; } catch (e) { return { http: 500, body: { ...base, ok: false, error: "decision_failed", detail: errMsg(e), written: 0 } }; }
    const { data, error } = await sb.from(CTA_TABLE).insert(buildCtaTestRow(v.value, key, decisionId)).select("id, test_key, status").maybeSingle();
    if (error || !data) {
      try { await deps.transitionDecision(sb, decisionId, "expired", "cta test row insert failed"); } catch { /* best effort */ }
      return { http: error?.code === "23505" ? 409 : 500, body: { ...base, ok: false, error: "cta_test_insert_failed", detail: error?.message ?? "no row", decision_id: decisionId, written: 1 } };
    }
    return { http: 200, body: { ...base, ok: true, test_key: key, test_id: data.id, status: data.status, decision_id: decisionId, written: 2 } };
  }

  // cta_close
  const plan = planCtaClose(ctx.body, open[0] ?? null, now.toISOString());
  if (!plan.ok) return { http: plan.error === "no_open_test" ? 404 : 400, body: { ...base, ok: false, error: plan.error, written: 0 } };
  const t = open[0];
  if (dryRun) return { http: 200, body: { ...base, ok: true, test_key: t.test_key, would_patch: plan.value.test_patch, decision_moves: plan.value.decision_moves, written: 0 } };
  const { data, error } = await sb.from(CTA_TABLE).update(plan.value.test_patch).eq("id", t.id).eq("status", t.status).select("id");
  if (error) return { http: 500, body: { ...base, ok: false, error: "cta_close_failed", detail: error.message, written: 0 } };
  if (!Array.isArray(data) || data.length === 0) return { http: 409, body: { ...base, ok: false, error: "cta_test_changed", written: 0 } };
  const moved: string[] = [];
  const skipped: string[] = [];
  if (t.decision_id) {
    for (const m of plan.value.decision_moves) {
      try { await deps.transitionDecision(sb, t.decision_id, m.to, m.note); moved.push(m.to); } catch (e) { skipped.push(m.to + ": " + errMsg(e)); break; }
    }
  }
  return { http: 200, body: { ...base, ok: skipped.length === 0, test_key: t.test_key, status: plan.value.test_patch.status, decision_id: t.decision_id, decision_moves: moved, decision_skipped: skipped, written: 1 + moved.length } };
}
