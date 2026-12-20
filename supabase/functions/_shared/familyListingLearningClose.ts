// KK Brain plan 64 family listing learning -- phase 4.
// Close-path pattern writer. When the plan 45 / 67 review closes a real experiment:
//   plan 67 target_keep            -> family pattern (strength target_keep, status active)
//   real revert                    -> family refusal (and demotes an active pattern with the same key: sibling_revert)
//   family-watch revert (harm)     -> demote that pattern (family_watch_harm) + refusal + transfer reverted
//   family-watch keep              -> transfer kept (confirms only, never a new teacher)
//   inconclusive, neutral_keep, neutral_revert, not_enough_traffic, cancelled, is_test -> nothing
// Observational priors may be stored as weak only (strength observational), never as keep.
// Idempotent on experiment id. Never changes keep/revert math. Never throws from writeFamilyCloses.
// No Deno, no node:, no network imports. Tables come from migration 20270252 (applied in phase 11);
// until then the writer reports tables_missing and writes nothing.

import { DEFAULT_FAMILY_MAP, type FamilyMap, isFrozenTeacher, normSku, teachingSignal } from "./familyListingLearningCore.ts";

export const PHOTO_PRIOR_KINDS = ["main_image_swap", "unused_real_append"] as const;

export interface CloseExperimentRow {
  id: string;
  sku: string;
  lever: string;
  outcome: string | null;
  closed_reason?: string | null;
  status?: string | null;
  is_test?: boolean | null;
  change_text?: string | null;
  policy_flags?: Record<string, unknown> | null;
}

export interface PatternRow {
  family_key: string; lever: string; pattern_key: string; pattern: Record<string, unknown>;
  photo_prior_kind: string | null; strength: "target_keep" | "observational"; status: "active";
  teacher_sku: string; teacher_experiment_id: string | null; taught_closed_reason: "target_keep" | null; is_test: false;
}
export interface RefusalRow {
  family_key: string; lever: string; pattern_key: string; pattern: Record<string, unknown>;
  refused_by_sku: string; refused_experiment_id: string; refusal_reason: "revert" | "family_watch_harm"; active: true; is_test: false;
}
export interface DemotePatch { status: "demoted"; demoted_at: string; demoted_reason: "family_watch_harm" | "sibling_revert"; demoted_by_sku: string; demoted_experiment_id: string }

export type FamilyCloseOp =
  | { op: "pattern"; experiment_id: string; row: PatternRow }
  | { op: "refusal"; experiment_id: string; row: RefusalRow; demote_same_key: DemotePatch }
  | { op: "demote"; experiment_id: string; pattern_id: string | null; family_key: string; lever: string; pattern_key: string; patch: DemotePatch; refusal: RefusalRow; transfer_patch: { status: "reverted"; harm: true; harm_reason: string } }
  | { op: "watch_keep"; experiment_id: string; transfer_patch: { status: "kept" } }
  | { op: "none"; experiment_id: string; reason: string };

/** DB lever name: the core uses "photos", the family tables use "photo". */
export function dbLever(lever: unknown): string {
  const l = String(lever ?? "").toLowerCase();
  return l === "photos" ? "photo" : l;
}
function flagStr(pf: Record<string, unknown>, k: string): string | null {
  const v = pf[k];
  return typeof v === "string" && v.trim() ? v.trim() : null;
}
function cleanKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9_:.-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 120);
}
/** Change kind from the experiment flags (plan 49/51 listing_lever or edit). */
export function changeKind(e: CloseExperimentRow): string | null {
  const pf = (e.policy_flags ?? {}) as Record<string, unknown>;
  return flagStr(pf, "family_change_kind") ?? flagStr(pf, "listing_lever") ?? flagStr(pf, "edit");
}
/** Pattern identity: an explicit policy_flags.family_pattern_key wins, else lever:change_kind. Never an exact title. */
export function patternKeyFor(e: CloseExperimentRow): string {
  const pf = (e.policy_flags ?? {}) as Record<string, unknown>;
  const explicit = flagStr(pf, "family_pattern_key");
  if (explicit) return cleanKey(explicit);
  return cleanKey(dbLever(e.lever) + ":" + (changeKind(e) ?? "change"));
}
export function isFamilyWatch(e: CloseExperimentRow): boolean {
  const pf = (e.policy_flags ?? {}) as Record<string, unknown>;
  return pf.family_watch === true;
}
function patternBody(e: CloseExperimentRow): Record<string, unknown> {
  // Shape only. change_text is kept as teacher evidence; later phases adapt it and refuse clones.
  return { change_kind: changeKind(e), teacher_change_text: e.change_text ?? null, source: "plan64_close_writer" };
}

/** Pure: what the close of one experiment teaches the family. */
export function planFamilyClose(e: CloseExperimentRow, nowIso: string, map: FamilyMap = DEFAULT_FAMILY_MAP): FamilyCloseOp {
  const id = String(e.id ?? "");
  if (!id) return { op: "none", experiment_id: id, reason: "no_id" };
  const coreLever = dbLever(e.lever) === "photo" ? "photos" : dbLever(e.lever);
  const watch = isFamilyWatch(e);
  const pf = (e.policy_flags ?? {}) as Record<string, unknown>;
  const sig = teachingSignal({
    id, sku: e.sku, lever: coreLever, outcome: String(e.outcome ?? ""), closed_reason: e.closed_reason ?? null,
    status: e.status ?? null, is_test: e.is_test ?? null, family_watch: watch, pattern_id: flagStr(pf, "family_pattern_id"),
  }, map);
  const sku = normSku(e.sku);
  const lever = dbLever(e.lever);
  const pattern_key = patternKeyFor(e);
  if (sig.kind === "none") {
    if (watch && sig.reason === "watch_keep_confirms_only") return { op: "watch_keep", experiment_id: id, transfer_patch: { status: "kept" } };
    return { op: "none", experiment_id: id, reason: sig.reason };
  }
  let photo_prior_kind: string | null = null;
  if (lever === "photo") {
    const k = changeKind(e);
    if (!k || !(PHOTO_PRIOR_KINDS as readonly string[]).includes(k)) {
      // Brighten-only and reorder are retired (plan 67); they never teach or refuse.
      if (sig.kind !== "demote") return { op: "none", experiment_id: id, reason: "photo_kind_retired" };
    } else photo_prior_kind = k;
  }
  if (sig.kind === "pattern") {
    return {
      op: "pattern", experiment_id: id,
      row: { family_key: sig.family, lever, pattern_key, pattern: patternBody(e), photo_prior_kind, strength: "target_keep", status: "active",
        teacher_sku: sku, teacher_experiment_id: id, taught_closed_reason: "target_keep", is_test: false },
    };
  }
  const refusal = (reason: "revert" | "family_watch_harm"): RefusalRow => ({
    family_key: sig.family, lever, pattern_key, pattern: patternBody(e), refused_by_sku: sku, refused_experiment_id: id,
    refusal_reason: reason, active: true, is_test: false,
  });
  if (sig.kind === "refusal") {
    return { op: "refusal", experiment_id: id, row: refusal("revert"),
      demote_same_key: { status: "demoted", demoted_at: nowIso, demoted_reason: "sibling_revert", demoted_by_sku: sku, demoted_experiment_id: id } };
  }
  // demote: family-watch harm revert
  return {
    op: "demote", experiment_id: id, pattern_id: sig.pattern_id, family_key: sig.family, lever, pattern_key,
    patch: { status: "demoted", demoted_at: nowIso, demoted_reason: "family_watch_harm", demoted_by_sku: sku, demoted_experiment_id: id },
    refusal: refusal("family_watch_harm"),
    transfer_patch: { status: "reverted", harm: true, harm_reason: String(e.closed_reason ?? "harm") },
  };
}

/** Pure: a weak observational prior row. Never a keep (strength observational, no taught_closed_reason). */
export function weakPriorRow(input: { family_key: string; lever: string; pattern_key: string; teacher_sku: string; pattern?: Record<string, unknown>; photo_prior_kind?: string | null }): PatternRow {
  const lever = dbLever(input.lever);
  return {
    family_key: input.family_key, lever, pattern_key: cleanKey(input.pattern_key), pattern: input.pattern ?? {},
    photo_prior_kind: lever === "photo" ? (input.photo_prior_kind ?? null) : null, strength: "observational", status: "active",
    teacher_sku: normSku(input.teacher_sku), teacher_experiment_id: null, taught_closed_reason: null, is_test: false,
  };
}

// ---------------- store + writer ----------------

export interface StoredPattern { id: string; status: string; strength: string; teacher_experiment_id: string | null; demoted_experiment_id: string | null; keep_count: number }
export interface FamilyStore {
  loadExperiments(ids: string[]): Promise<CloseExperimentRow[]>;
  findPattern(family_key: string, lever: string, pattern_key: string): Promise<StoredPattern | null>;
  findPatternById(id: string): Promise<(StoredPattern & { family_key: string; lever: string; pattern_key: string }) | null>;
  insertPattern(row: PatternRow): Promise<void>;
  updatePattern(id: string, patch: Record<string, unknown>): Promise<void>;
  refusalExists(experiment_id: string, family_key: string, lever: string, pattern_key: string): Promise<boolean>;
  insertRefusal(row: RefusalRow): Promise<void>;
  updateTransferByExperiment(experiment_id: string, patch: Record<string, unknown>): Promise<number>;
}

export type FamilyWriteRow = { experiment_id: string; op: FamilyCloseOp["op"]; result: string };
export type FamilyWriteResult = { dry_run: boolean; considered: number; wrote: number; rows: FamilyWriteRow[]; skipped: string | null; errors: string[] };

export function isMissingTableError(msg: string): boolean {
  return /brain_family_|42P01|does not exist|schema cache|relation .* not found/i.test(msg);
}

export async function applyFamilyOp(store: FamilyStore, op: FamilyCloseOp, nowIso: string): Promise<string> {
  if (op.op === "none") return "none:" + op.reason;
  if (op.op === "watch_keep") {
    const n = await store.updateTransferByExperiment(op.experiment_id, { ...op.transfer_patch, updated_at: nowIso });
    return n ? "transfer_kept" : "no_transfer_row";
  }
  if (op.op === "pattern") {
    const r = op.row;
    const cur = await store.findPattern(r.family_key, r.lever, r.pattern_key);
    if (!cur) { await store.insertPattern(r); return "pattern_inserted"; }
    if (cur.teacher_experiment_id === op.experiment_id) return "pattern_exists";
    await store.updatePattern(cur.id, {
      status: "active", strength: "target_keep", taught_closed_reason: "target_keep", teacher_sku: r.teacher_sku,
      teacher_experiment_id: op.experiment_id, taught_at: nowIso, keep_count: Number(cur.keep_count ?? 0) + 1,
      demoted_at: null, demoted_reason: null, demoted_by_sku: null, demoted_experiment_id: null, pattern: r.pattern, updated_at: nowIso,
    });
    return cur.status === "demoted" ? "pattern_restored" : "pattern_reinforced";
  }
  if (op.op === "refusal") {
    const r = op.row;
    let out = "refusal_exists";
    if (!(await store.refusalExists(op.experiment_id, r.family_key, r.lever, r.pattern_key))) { await store.insertRefusal(r); out = "refusal_inserted"; }
    const cur = await store.findPattern(r.family_key, r.lever, r.pattern_key);
    if (cur && cur.status === "active" && cur.teacher_experiment_id !== op.experiment_id) {
      await store.updatePattern(cur.id, { ...op.demote_same_key, updated_at: nowIso });
      out += "+pattern_demoted";
    }
    return out;
  }
  // demote
  let target: StoredPattern | null = op.pattern_id ? await store.findPatternById(op.pattern_id) : null;
  if (!target) target = await store.findPattern(op.family_key, op.lever, op.pattern_key);
  const parts: string[] = [];
  if (!target) parts.push("no_pattern");
  else if (target.status === "demoted" && target.demoted_experiment_id === op.experiment_id) parts.push("demote_exists");
  else { await store.updatePattern(target.id, { ...op.patch, updated_at: nowIso }); parts.push("pattern_demoted"); }
  const rf = op.refusal;
  if (!(await store.refusalExists(op.experiment_id, rf.family_key, rf.lever, rf.pattern_key))) { await store.insertRefusal(rf); parts.push("refusal_inserted"); }
  else parts.push("refusal_exists");
  const n = await store.updateTransferByExperiment(op.experiment_id, { ...op.transfer_patch, updated_at: nowIso });
  parts.push(n ? "transfer_reverted" : "no_transfer_row");
  return parts.join("+");
}

type ReviewRows = { dry_run: boolean; rows: { experiment_id: string; is_test: boolean; action: string; closed_written?: boolean }[] };

/** Close-path hook: after evaluateActiveExperiments. Real, written closes only. Dry runs plan and write nothing. Never throws. */
export async function writeFamilyCloses(store: FamilyStore, res: ReviewRows, now: Date = new Date(), map: FamilyMap = DEFAULT_FAMILY_MAP): Promise<FamilyWriteResult> {
  const out: FamilyWriteResult = { dry_run: res.dry_run === true, considered: 0, wrote: 0, rows: [], skipped: null, errors: [] };
  const nowIso = now.toISOString();
  try {
    const ids = [...new Set((res.rows ?? [])
      .filter((r) => r.action === "close" && !r.is_test && (res.dry_run || r.closed_written === true))
      .map((r) => r.experiment_id).filter(Boolean))].sort();
    out.considered = ids.length;
    if (!ids.length) return out;
    const exps = await store.loadExperiments(ids);
    for (const e of exps.sort((a, b) => a.id.localeCompare(b.id))) {
      const op = planFamilyClose(e, nowIso, map);
      if (out.dry_run || op.op === "none") { out.rows.push({ experiment_id: e.id, op: op.op, result: op.op === "none" ? "none:" + op.reason : "planned" }); continue; }
      try {
        const r = await applyFamilyOp(store, op, nowIso);
        out.rows.push({ experiment_id: e.id, op: op.op, result: r });
        if (/inserted|demoted|restored|reinforced|kept|reverted/.test(r)) out.wrote++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (isMissingTableError(msg)) { out.skipped = "tables_missing"; return out; }
        out.errors.push(e.id + ": " + msg);
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (isMissingTableError(msg)) out.skipped = "tables_missing"; else out.errors.push(msg);
  }
  return out;
}

// ---------------- Supabase adapter ----------------

// deno-lint-ignore no-explicit-any
type Sb = any;
function must<T>(r: { data: T; error: { message?: string } | null }): T {
  if (r.error) throw new Error(r.error.message ?? String(r.error));
  return r.data;
}
const PAT_COLS = "id, status, strength, teacher_experiment_id, demoted_experiment_id, keep_count, family_key, lever, pattern_key";

export function supabaseFamilyStore(sb: Sb): FamilyStore {
  return {
    async loadExperiments(ids) {
      const data = must(await sb.from("brain_experiments").select("id, sku, lever, outcome, closed_reason, status, is_test, change_text, policy_flags").in("id", ids));
      return (data ?? []) as CloseExperimentRow[];
    },
    async findPattern(f, l, k) {
      return must(await sb.from("brain_family_patterns").select(PAT_COLS).eq("family_key", f).eq("lever", l).eq("pattern_key", k).maybeSingle()) ?? null;
    },
    async findPatternById(id) {
      return must(await sb.from("brain_family_patterns").select(PAT_COLS).eq("id", id).maybeSingle()) ?? null;
    },
    async insertPattern(row) { must(await sb.from("brain_family_patterns").insert(row)); },
    async updatePattern(id, patch) { must(await sb.from("brain_family_patterns").update(patch).eq("id", id)); },
    async refusalExists(eid, f, l, k) {
      const a = must(await sb.from("brain_family_refusals").select("id").eq("refused_experiment_id", eid).limit(1)) as unknown[];
      if (a && a.length) return true;
      const b = must(await sb.from("brain_family_refusals").select("id").eq("family_key", f).eq("lever", l).eq("pattern_key", k).eq("active", true).limit(1)) as unknown[];
      return !!(b && b.length);
    },
    async insertRefusal(row) { must(await sb.from("brain_family_refusals").insert(row)); },
    async updateTransferByExperiment(eid, patch) {
      const d = must(await sb.from("brain_family_transfers").update(patch).eq("experiment_id", eid).eq("status", "active").select("id")) as unknown[];
      return d ? d.length : 0;
    },
  };
}

export function isFrozenNeverTeachesKeep(sku: string): boolean { return isFrozenTeacher(sku); }
