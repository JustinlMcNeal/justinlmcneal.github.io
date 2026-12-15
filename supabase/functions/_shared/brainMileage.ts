// KK Brain plan 36 phase 3 -- mileage module + mileage bell modes (propose / dry-run).
// Pure TS: no Deno, no URL imports, no node: imports. Supabase client and insertDecision are injected.
// mileage_prompt (light): recent outbound labels (fulfillment_shipments.label_purchased_at, ET day) with no
//   Mileage expense that day -> one propose-only bell "Did you drop these?" per day (theme mileage, severity
//   action, lever mileage). Decision FIRST (status proposed), then the bell with decision_id + dedupe_key.
//   Nothing found => zero rows. Never hooks the label-purchase function.
// mileage_confirm: dry_run defaults TRUE. Live insert of ONE expenses row (category Mileage) only when
//   dry_run === false AND an admin JWT (Justin on the phone). Decision logged first (lever mileage, status
//   proposed, usage_class light); a confirm that cannot log does not insert. Notes carry the decision id
//   and the is_test marker.
// mileage_void: dry_run defaults TRUE. Deletes only an expenses row this mode inserted (category Mileage,
//   notes carry the marker + decision id + is_test). Never deletes or transitions brain_decisions.
// No Plaid, no marketplace call, no experiments, no windowFor.

export const MILEAGE_MODES = ["mileage_prompt", "mileage_confirm", "mileage_void"] as const;
export type MileageMode = (typeof MILEAGE_MODES)[number];
export const MILEAGE_ACTOR = "mileage";
export const MILEAGE_THEME = "mileage";
export const MILEAGE_LEVER = "mileage";
export const MILEAGE_CATEGORY = "Mileage";
export const MILEAGE_NOTE_MARKER = "brain_mileage";
export const MILEAGE_TEST_MARKER = "is_test";
export const MILEAGE_BELL_TITLE = "Did you drop these?";
export const MILEAGE_LOOKBACK_DAYS = 3;
export const MILEAGE_MAX_BELLS = 7;
export const MILEAGE_MAX_MILES = 500;
export const MILEAGE_MAX_RATE_CENTS = 200;
const SKIP_LABEL_STATUS = ["void", "voided", "refunded", "refund_pending", "cancelled", "canceled", "error"];

// deno-lint-ignore no-explicit-any
type Sb = any;
type DecisionIn = Record<string, unknown>;
export type MileageDeps = { insertDecision: (sb: Sb, row: DecisionIn) => Promise<{ id: string; created: boolean }> };
export type ModeResult = { http: number; body: Record<string, unknown> };
export type MileageOpts = { isCron: boolean; adminUserId: string | null; body: Record<string, unknown>; today?: string; now?: Date };
export type LabelRow = { id?: unknown; order_id?: unknown; label_purchased_at?: string | null; shipped_at?: string | null; label_status?: string | null };

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isMileageMode(m: unknown): m is MileageMode {
  return typeof m === "string" && (MILEAGE_MODES as readonly string[]).includes(m);
}

export function mileageEtDate(d: Date = new Date()): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return g("year") + "-" + g("month") + "-" + g("day");
}

/** confirm / void: dry_run is TRUE unless the body says dry_run === false. */
export function mileageDryRun(body: Record<string, unknown> | null | undefined): boolean {
  return !(body && body.dry_run === false);
}

/** Miles must be a finite number > 0 (capped). Returns null when invalid. */
export function parseMiles(v: unknown): number | null {
  if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > MILEAGE_MAX_MILES) return null;
  return Math.round(n * 10) / 10;
}

/** Rate is cents per mile (e.g. 70 = $0.70). Finite, > 0, capped. Null when invalid. */
export function parseRateCents(v: unknown): number | null {
  if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > MILEAGE_MAX_RATE_CENTS) return null;
  return Math.round(n * 100) / 100;
}

export function mileageAmountCents(miles: number, rateCents: number): number {
  return Math.round(miles * rateCents);
}

/** Notes always carry the marker + decision id; is_test rows carry the test marker too. */
export function mileageNotes(decisionId: string, isTest: boolean): string {
  return MILEAGE_NOTE_MARKER + " decision:" + decisionId + (isTest ? " " + MILEAGE_TEST_MARKER : "") +
    " -- logged from the Brain mileage bell";
}

/** True only for a row this mode inserted for that decision (and, when required, flagged is_test). */
export function isVoidableMileageRow(row: { category?: unknown; notes?: unknown } | null | undefined, decisionId: string, requireTest = true): boolean {
  if (!row || row.category !== MILEAGE_CATEGORY || typeof row.notes !== "string" || !decisionId) return false;
  const n = row.notes;
  if (!n.includes(MILEAGE_NOTE_MARKER + " decision:" + decisionId)) return false;
  if (requireTest && !n.split(/\s+/).includes(MILEAGE_TEST_MARKER)) return false;
  return true;
}

export function mileagePromptDedupeKey(day: string): string {
  return String(day).slice(0, 10) + ":mileage-prompt";
}

export function mileageConfirmDedupeKey(day: string, isTest: boolean, nonce: string): string {
  return String(day).slice(0, 10) + ":mileage-confirm" + (isTest ? ":test" : "") + ":" + nonce;
}

/** ET day of a label (label_purchased_at, else shipped_at). Skips void/refunded labels. */
export function labelDay(r: LabelRow): string | null {
  const st = String(r.label_status ?? "").toLowerCase();
  if (st && SKIP_LABEL_STATUS.includes(st)) return null;
  const ts = r.label_purchased_at || r.shipped_at;
  if (!ts) return null;
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? null : mileageEtDate(d);
}

/** Pure: days with labels but no Mileage expense, newest first, with label counts. */
export function daysNeedingMileage(labels: LabelRow[], mileageDays: Iterable<string>): { day: string; labels: number }[] {
  const have = new Set<string>();
  for (const d of mileageDays) if (d) have.add(String(d).slice(0, 10));
  const counts = new Map<string, number>();
  for (const r of labels) {
    const d = labelDay(r);
    if (d) counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  return [...counts.entries()].filter(([d]) => !have.has(d)).map(([day, n]) => ({ day, labels: n }))
    .sort((a, b) => b.day.localeCompare(a.day));
}

/** Pure: the decision + bell for one day. */
export function mileagePromptRows(day: string, labels: number): { bell: Record<string, unknown>; decision: DecisionIn } {
  const key = mileagePromptDedupeKey(day);
  const detail = labels + " outbound label(s) on " + day + " and no Mileage expense logged that day.";
  const propose = "If you drove these to the post office, type the miles on the phone. Nothing is logged until you confirm.";
  const issue = "mileage:" + day;
  return {
    bell: {
      dedupe_key: key,
      theme: MILEAGE_THEME,
      severity: "action",
      title: MILEAGE_BELL_TITLE,
      detail,
      propose,
      created_for_date: day,
      payload: { item_id: issue, propose_only: true, plan: "brain/36", day, labels },
    },
    decision: {
      actor: MILEAGE_ACTOR,
      lever: MILEAGE_LEVER,
      usage_class: "light",
      status: "proposed",
      platform: "all",
      dedupe_key: key,
      issue_key: issue,
      proposal: propose,
      rationale: MILEAGE_BELL_TITLE + " " + detail,
      metrics_before: { plan: "brain/36", day, labels },
    },
  };
}

function addDays(day: string, n: number): string {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** mileage_prompt: cron secret or admin. dry_run => zero writes. */
export async function runMileagePrompt(sb: Sb, opts: MileageOpts & { dryRun: boolean }, deps: MileageDeps): Promise<ModeResult> {
  const today = opts.today ?? mileageEtDate(opts.now);
  const base = { ok: true, mode: "mileage_prompt", dry_run: opts.dryRun, et_date: today };
  const rawDays = Number(opts.body?.lookback_days);
  const lookback = Number.isFinite(rawDays) && rawDays >= 1 && rawDays <= 14 ? Math.floor(rawDays) : MILEAGE_LOOKBACK_DAYS;
  const fromDay = addDays(today, -lookback);
  const sinceIso = new Date(fromDay + "T00:00:00Z").toISOString();
  const lab = await sb.from("fulfillment_shipments").select("id, order_id, label_purchased_at, shipped_at, label_status")
    .gte("label_purchased_at", sinceIso).limit(2000);
  if (lab.error) return { http: 500, body: { ...base, ok: false, error: "labels_read_failed", detail: String(lab.error.message ?? lab.error), written: 0 } };
  const exp = await sb.from("expenses").select("expense_date").eq("category", MILEAGE_CATEGORY).gte("expense_date", fromDay).limit(2000);
  if (exp.error) return { http: 500, body: { ...base, ok: false, error: "expenses_read_failed", detail: String(exp.error.message ?? exp.error), written: 0 } };
  const days = daysNeedingMileage((lab.data || []) as LabelRow[], ((exp.data || []) as { expense_date: string }[]).map((r) => r.expense_date))
    .filter((d) => d.day >= fromDay && d.day <= today);
  if (!days.length) return { http: 200, body: { ...base, days: 0, written: 0, proposed: [], skipped: [] } };
  const proposed: Record<string, unknown>[] = [];
  const skipped: Record<string, unknown>[] = [];
  let written = 0;
  for (const [i, d] of days.entries()) {
    const b = mileagePromptRows(d.day, d.labels);
    if (i >= MILEAGE_MAX_BELLS) { skipped.push({ day: d.day, reason: "cap" }); continue; }
    if (opts.dryRun) { proposed.push({ day: d.day, labels: d.labels, dedupe_key: b.bell.dedupe_key, decision_id: null, bell_written: false }); continue; }
    let decisionId: string;
    try { decisionId = (await deps.insertDecision(sb, b.decision)).id; } catch (e) { skipped.push({ day: d.day, reason: "decision_failed", detail: errMsg(e) }); continue; }
    if (!decisionId) { skipped.push({ day: d.day, reason: "decision_id_missing" }); continue; }
    const { data, error } = await sb.from("brain_notifications")
      .upsert({ ...b.bell, decision_id: decisionId }, { onConflict: "dedupe_key", ignoreDuplicates: true }).select("dedupe_key");
    if (error) { skipped.push({ day: d.day, reason: "bell_failed", detail: error.message }); continue; }
    const n = (data || []).length;
    written += n;
    proposed.push({ day: d.day, labels: d.labels, dedupe_key: b.bell.dedupe_key, decision_id: decisionId, bell_written: n > 0 });
  }
  const hardFail = skipped.some((s) => s.reason !== "cap");
  return { http: 200, body: { ...base, ok: !hardFail, days: days.length, written, proposed, skipped } };
}

/** Newest Mileage row's rate (cents per mile), or null. */
export async function newestMileageRate(sb: Sb): Promise<number | null> {
  const { data, error } = await sb.from("expenses").select("mileage_rate, expense_date").eq("category", MILEAGE_CATEGORY)
    .not("mileage_rate", "is", null).order("expense_date", { ascending: false }).order("created_at", { ascending: false }).limit(1);
  if (error || !data || !data.length) return null;
  return parseRateCents((data[0] as { mileage_rate: unknown }).mileage_rate);
}

/** mileage_confirm: dry_run default true; live only with admin JWT. */
export async function runMileageConfirm(sb: Sb, opts: MileageOpts, deps: MileageDeps): Promise<ModeResult> {
  const body = opts.body || {};
  const dryRun = mileageDryRun(body);
  const isTest = body.is_test === true;
  const today = opts.today ?? mileageEtDate(opts.now);
  const base = { ok: true, mode: "mileage_confirm", dry_run: dryRun, is_test: isTest, et_date: today };
  const miles = parseMiles(body.miles);
  if (miles === null) return { http: 400, body: { ...base, ok: false, error: "miles_invalid", detail: "miles must be > 0 and <= " + MILEAGE_MAX_MILES, written: 0 } };
  const day = typeof body.date === "string" && DATE_RE.test(body.date) ? body.date : today;
  if (day > today) return { http: 400, body: { ...base, ok: false, error: "date_in_future", written: 0 } };
  let rate = parseRateCents(body.rate_cents);
  let rateSource = "typed";
  if (rate === null) {
    if (body.rate_cents !== undefined && body.rate_cents !== null && body.rate_cents !== "") {
      return { http: 400, body: { ...base, ok: false, error: "rate_invalid", written: 0 } };
    }
    rate = await newestMileageRate(sb);
    rateSource = "newest_mileage_row";
  }
  if (rate === null) return { http: 400, body: { ...base, ok: false, error: "rate_required", detail: "No Mileage row has a rate yet; type cents per mile.", written: 0 } };
  const bellDecision = typeof body.decision_id === "string" && UUID_RE.test(body.decision_id) ? body.decision_id : null;
  const amount = mileageAmountCents(miles, rate);
  const preview = { expense_date: day, category: MILEAGE_CATEGORY, miles, mileage_rate: rate, amount_cents: amount, rate_source: rateSource, bell_decision_id: bellDecision };
  if (dryRun) return { http: 200, body: { ...base, preview, decision_id: null, expense_id: null, written: 0 } };
  if (opts.isCron || !opts.adminUserId) return { http: 403, body: { ...base, ok: false, error: "mileage_confirm_requires_admin_jwt", written: 0 } };
  const nonce = crypto.randomUUID().slice(0, 8);
  const key = mileageConfirmDedupeKey(day, isTest, nonce);
  const rationale = "Justin confirmed " + miles + " mi on " + day + " at " + rate + " c/mi (" + amount + " cents).";
  let decisionId: string;
  try {
    decisionId = (await deps.insertDecision(sb, {
      actor: MILEAGE_ACTOR, lever: MILEAGE_LEVER, usage_class: "light", status: "proposed", platform: "all",
      dedupe_key: key, issue_key: "mileage:" + day, proposal: "Log Mileage expense " + amount + " cents.", rationale,
      metrics_before: { plan: "brain/36", ...preview, is_test: isTest },
    })).id;
  } catch (e) {
    return { http: 500, body: { ...base, ok: false, error: "decision_failed", detail: errMsg(e), written: 0 } };
  }
  if (!decisionId) return { http: 500, body: { ...base, ok: false, error: "decision_id_missing", written: 0 } };
  const row = {
    expense_date: day, category: MILEAGE_CATEGORY, description: "Post office drop-off (" + miles + " mi)",
    amount_cents: amount, miles, mileage_rate: rate, notes: mileageNotes(decisionId, isTest),
  };
  const { data, error } = await sb.from("expenses").insert(row).select("id").single();
  if (error || !data) return { http: 500, body: { ...base, ok: false, error: "expense_insert_failed", detail: String(error?.message ?? "no row"), decision_id: decisionId, written: 0 } };
  return { http: 200, body: { ...base, preview, decision_id: decisionId, expense_id: (data as { id: string }).id, written: 1 } };
}

/** mileage_void: dry_run default true; deletes only the one test row this mode inserted. */
export async function runMileageVoid(sb: Sb, opts: MileageOpts): Promise<ModeResult> {
  const body = opts.body || {};
  const dryRun = mileageDryRun(body);
  const base = { ok: true, mode: "mileage_void", dry_run: dryRun };
  const expenseId = typeof body.expense_id === "string" && UUID_RE.test(body.expense_id) ? body.expense_id : null;
  const decisionId = typeof body.decision_id === "string" && UUID_RE.test(body.decision_id) ? body.decision_id : null;
  if (!expenseId || !decisionId) return { http: 400, body: { ...base, ok: false, error: "expense_id_and_decision_id_required", written: 0 } };
  if (body.is_test !== true) return { http: 400, body: { ...base, ok: false, error: "void_requires_is_test", written: 0 } };
  if (!dryRun && (opts.isCron || !opts.adminUserId)) return { http: 403, body: { ...base, ok: false, error: "mileage_void_requires_admin_jwt", written: 0 } };
  const { data, error } = await sb.from("expenses").select("id, category, notes, amount_cents, expense_date").eq("id", expenseId).maybeSingle();
  if (error) return { http: 500, body: { ...base, ok: false, error: "expense_read_failed", detail: String(error.message ?? error), written: 0 } };
  if (!data) return { http: 404, body: { ...base, ok: false, error: "expense_not_found", written: 0 } };
  if (!isVoidableMileageRow(data as { category?: unknown; notes?: unknown }, decisionId, true)) {
    return { http: 409, body: { ...base, ok: false, error: "not_a_mileage_test_row", written: 0 } };
  }
  if (dryRun) return { http: 200, body: { ...base, would_delete: expenseId, deleted: 0, written: 0 } };
  const del = await sb.from("expenses").delete().eq("id", expenseId).eq("category", MILEAGE_CATEGORY).like("notes", "%" + MILEAGE_NOTE_MARKER + " decision:" + decisionId + "%").select("id");
  if (del.error) return { http: 500, body: { ...base, ok: false, error: "expense_delete_failed", detail: String(del.error.message ?? del.error), written: 0 } };
  const n = (del.data || []).length;
  return { http: 200, body: { ...base, ok: n === 1, deleted: n, decision_id: decisionId, written: n } };
}

export async function runMileageMode(sb: Sb, mode: MileageMode, opts: MileageOpts & { dryRun: boolean }, deps: MileageDeps): Promise<ModeResult> {
  if (mode === "mileage_prompt") return runMileagePrompt(sb, opts, deps);
  if (mode === "mileage_confirm") return runMileageConfirm(sb, opts, deps);
  return runMileageVoid(sb, opts);
}
