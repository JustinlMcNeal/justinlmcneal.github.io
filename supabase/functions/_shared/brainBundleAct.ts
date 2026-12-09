// KK Brain bundles engine -- discount preview / confirm / undo core (brain/15-bundles-engine phase 6).
// Pure: no Deno, no URL imports, no node: imports, no eBay client, no network, no DB.
// brain-safe-act (modes bundle_preview / bundle_confirm_discount / bundle_undo_discount) does the
// reads and writes and asks this module what to do. Every refusal is { ok:false, code, reason }
// with a non-empty plain-English reason. Every check FAILS CLOSED:
//   - preview never calls eBay: it plans one bundle_draft bell + its proposed decision (same
//     idempotent dedupe_key). A preview that finds nothing is a refusal and writes zero rows;
//   - confirm re-reads do-not-list for EVERY group member (clear only when ebay_do_not_list === false;
//     a lookup error or a missing member refuses), needs brain_settings acts_enabled + the act-type
//     flag + a daily cap (unreadable = refuse, no hard-coded cap), refuses an open experiment on any
//     member SKU, and only then builds an update_volume_discount body (create_volume_discount only
//     when no promotion exists). The previous percent is stored on the act row (before_qty);
//   - undo writes that stored percent back with update_volume_discount. It never ends a listing;
//   - the only eBay actions this module will name are get/update/create_volume_discount and
//     replace_promotion_discount (2026-12-09: eBay refuses a percent change on a RUNNING/PAUSED promo
//     with 38232, so those go through ebay-manage-listing's end-and-recreate: snapshot -> pause old ->
//     create copy with the new percent -> verify -> delete old; any failure restores the original).
//     The group's promotion id changes on every replace; the live id is read from the newest act row.
// Lever: the act row / bell carry "bundle_discount"; plan 07 canonicalLever("bundle_discount") is
// "bundle", and experiment days come ONLY from windowFor("bundle").
// Phase 7: a new_pack draft's decision uses lever "new_bundle"; it is confirmed by bundle_confirm_create
// (rules in brainBundleCreate.ts). A create has NO undo (no_undo: create is not reversed by ending the
// listing), so evaluateBundleUndo refuses an ebay_bundle_create row with code no_undo.

import {
  BUNDLE_DISCOUNT_LEVER,
  BUNDLE_DRAFT_THEME,
  draftBundleProposal,
  MAX_BUY2_PERCENT,
  NEW_BUNDLE_LEVER,
  type BundleCandidateRow,
  type BundleGroupInput,
  type BundleProposal,
  type BundleRefusal,
  type DoNotListLookup,
} from "./brainBundleDraft.ts";
import { canonicalLever, windowFor } from "./brainExperimentCore.ts";
import { buildProposalRow, canMove, type DecisionInsert } from "./brainLogCore.ts";

export const BUNDLE_ACT_TYPE = "ebay_bundle_discount";
export const BUNDLE_ACTOR = "safe-act";
export const BUNDLE_MODES = ["bundle_preview", "bundle_confirm_discount", "bundle_undo_discount"] as const;
/** Phase 7 create act type (rules in brainBundleCreate.ts). Its undo always refuses no_undo. */
export const BUNDLE_CREATE_ACT_TYPE_REF = "ebay_bundle_create";
/** Act-row / experiment token. canonicalLever(BUNDLE_LEVER_TOKEN) === "bundle" (plan 07). */
export const BUNDLE_LEVER_TOKEN = BUNDLE_DISCOUNT_LEVER;
export const BUNDLE_CANONICAL_LEVER = "bundle";
/** The only ebay-manage-listing actions the bundle discount modes may call. */
export const BUNDLE_EBAY_ACTIONS = ["get_volume_discount", "update_volume_discount", "create_volume_discount", "replace_promotion_discount"] as const;
/** Live promo states eBay will not let us edit in place (38232): these use replace_promotion_discount. */
export const REPLACE_PROMOTION_STATUSES = ["RUNNING", "PAUSED"] as const;
/** Live promo states where update_volume_discount edits the discount in place. */
export const UPDATE_PROMOTION_STATUSES = ["SCHEDULED", "DRAFT"] as const;
export const REPLACEABLE_PROMOTION_TYPES = ["ORDER_DISCOUNT", "VOLUME_DISCOUNT"] as const;
export const BUNDLE_OPEN_EXPERIMENT_STATUSES = ["proposed", "active"] as const;
/** Planned Promoted Listings rate when the request gives none (ebay/01-bundles MATH.md primary tables). */
export const DEFAULT_AD_RATE = 0.10;
/** Buy-2 percent at the 2026-12-05/06 audit (DISCOUNTS-AUDIT.md). Later applied acts override it. */
export const AUDITED_BUY2_PERCENT = 10;

export type BundleGroupDef = { key: "beanies" | "charms"; promotionId: string; memberCodes: string[] };

/** Beanies + Charms buy-2 ORDER_DISCOUNT groups (DISCOUNTS-AUDIT phase 9). Mix & match is absent on purpose. */
export const BUNDLE_GROUPS: readonly BundleGroupDef[] = Object.freeze([
  { key: "beanies", promotionId: "1116287599607@EBAY_US", memberCodes: ["KK-0001", "KK-0016", "KK-0017", "KK-0022", "KK-0035"] },
  { key: "charms", promotionId: "1116296193607@EBAY_US", memberCodes: ["KK-0008", "KK_0066", "KK-0013", "KK-0059", "KK-0023", "KK_0064"] },
]);

export type BundleRefusalResult = { ok: false; code: string; reason: string; detail?: string };

export const REFUSAL_REASONS: Readonly<Record<string, string>> = Object.freeze({
  invalid_body: "Body must be a JSON object.",
  invalid_notification_id: "notification_id must be a bundle_draft bell uuid.",
  invalid_act_log_id: "act_log_id must be a brain_act_log uuid.",
  invalid_date: "Could not work out today's Eastern date for the bell key.",
  invalid_ad_rate: "ad_rate must be a fraction from 0 up to (not including) 1, e.g. 0.10.",
  invalid_prefer: "prefer must be discount, pack, or auto.",
  ebay_action_not_allowed: "Bundle discount modes only use get_volume_discount, update_volume_discount, create_volume_discount and replace_promotion_discount.",
  group_promotion_unknown: "The last bundle act could not confirm which promotion is live for this group; check Seller Hub before any more bundle acts.",
  promotion_replaced: "This group's promotion was replaced after that act, so it cannot be undone here; undo by hand.",
  promotion_not_editable: "The live promotion is not in a state Brain can change (needs RUNNING, PAUSED, SCHEDULED or DRAFT ORDER_DISCOUNT/VOLUME_DISCOUNT), so nothing was changed.",
  settings_unavailable: "Brain settings are unreadable, so nothing was changed.",
  candidates_lookup_failed: "Could not read brain_bundle_candidates(), so no draft was written.",
  do_not_list_lookup_failed: "Could not read ebay_do_not_list for the candidates, so no draft was written.",
  act_log_lookup_failed: "Could not read earlier bundle acts (current buy-2 percent unknown), so no draft was written.",
  nothing_clears: "No bundle or buy-2 change clears the profit bar right now; nothing was written.",
  bell_lookup_failed: "Could not read the bundle_draft bell, so nothing was changed.",
  bell_not_found: "That bundle_draft bell no longer exists.",
  not_bundle_draft: "Only bundle_draft bell items can be confirmed here.",
  not_discount_draft: "This bundle draft is not a buy-2 discount change; discount confirm only changes a buy-2 percent.",
  bell_dismissed: "This bell item was dismissed.",
  bell_already_acted: "This bundle draft was already confirmed.",
  decision_unavailable: "This bundle draft has no usable decision row, so nothing was changed.",
  draft_payload_invalid: "The bundle draft is missing its promotion, percents or members, so nothing was changed.",
  do_not_list_lookup_missing: "Do-not-list was not checked, so nothing was changed.",
  do_not_list_lookup_error: "Could not read ebay_do_not_list for every member, so nothing was changed.",
  do_not_list_member_missing: "A group member was not found in products, so do-not-list is unknown; nothing was changed.",
  ebay_do_not_list: "A group member is flagged ebay_do_not_list; bundle acts are refused.",
  do_not_list_unknown: "A group member's ebay_do_not_list is not exactly false; refusing (fail closed).",
  open_experiment_lookup_failed: "Could not check for open experiments on the member SKUs, so nothing was changed.",
  open_experiment: "A member SKU already has an open experiment (one lever per SKU).",
  live_read_failed: "Could not read the live buy-2 discount with get_volume_discount, so nothing was changed.",
  live_percent_unknown: "The live promotion has no readable buy-2 percent, so nothing was changed.",
  multi_tier_promotion: "The live promotion has more than one tier at quantity 2+; a one-tier update would drop tiers, so nothing was changed.",
  live_percent_changed: "The live buy-2 percent no longer matches the draft; preview again.",
  no_change: "The live buy-2 percent already equals the proposed percent.",
  percent_out_of_range: "The proposed percent is outside 1-" + MAX_BUY2_PERCENT + "%.",
  act_lookup_failed: "Could not read that act row, so nothing was changed.",
  act_not_found: "That act row no longer exists.",
  not_bundle_act: "Only an ebay_bundle_discount act can be undone here.",
  undo_of_undo: "That row is itself an undo; undo the original act instead.",
  not_applied: "Only an applied bundle discount act can be undone.",
  already_undone: "That bundle discount act was already undone.",
  undo_lookup_failed: "Could not check for an earlier undo, so nothing was changed.",
  nothing_to_restore: "The act row has no stored previous percent (before_qty), so there is nothing to restore.",
  live_percent_drift: "The live buy-2 percent no longer equals what Brain wrote; undo by hand.",
  experiment_lever_invalid: "The bundle lever token does not map to canonical lever bundle, or windowFor('bundle') has no window.",
  no_undo: "A bundle create has no undo (no_undo: create is not reversed by ending the listing). Nothing was changed.",
});

export function bundleRefusal(code: string, reason?: string | null, detail?: string | null): BundleRefusalResult {
  const c = String(code || "refused").trim() || "refused";
  const r = (typeof reason === "string" && reason.trim()) ? reason.trim() : (REFUSAL_REASONS[c] ?? ("Refused: " + c + "."));
  const out: BundleRefusalResult = { ok: false, code: c, reason: r };
  if (detail) out.detail = String(detail);
  return out;
}

export type ActionCheck = { ok: true } | { ok: false; reason: string };

/** Allowlist: get/update/create_volume_discount only. Anything else (including every listing-ending action) is refused. */
export function checkBundleEbayAction(action: unknown): ActionCheck {
  const a = String(action ?? "").trim();
  if (!a) return { ok: false, reason: "ebay_action_missing" };
  if (!(BUNDLE_EBAY_ACTIONS as readonly string[]).includes(a)) return { ok: false, reason: "ebay_action_not_allowed:" + a };
  return { ok: true };
}

/** Request shape for every bundle mode: an object, and any action key must be on the bundle allowlist. */
export function checkBundleRequest(body: unknown): BundleRefusalResult | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return bundleRefusal("invalid_body");
  const b = body as Record<string, unknown>;
  for (const key of ["action", "ebay_action"]) {
    if (b[key] === undefined || b[key] === null || b[key] === "") continue;
    const g = checkBundleEbayAction(b[key]);
    if (!g.ok) return bundleRefusal("ebay_action_not_allowed", null, g.reason);
  }
  return null;
}

export type GateLike = { ok: true; cap?: unknown } | { ok: false; code: string; reason: string };

function refusalFromGate(gate: GateLike | null | undefined): BundleRefusalResult | null {
  if (!gate) return bundleRefusal("settings_unavailable");
  if (gate.ok === true) return null;
  return bundleRefusal(gate.code || "settings_unavailable", gate.reason);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Idempotent bell key: "<ET date>[-smoke]:<draft key>" (same draft, same day = same bell). */
export function bundleDedupeKey(i: { etDate: string; draftKey: string; isTest?: boolean }): string {
  if (!DATE_RE.test(String(i.etDate))) throw new Error("brain_bundle_act: etDate must be YYYY-MM-DD");
  const key = String(i.draftKey ?? "").trim();
  if (!key) throw new Error("brain_bundle_act: draft key is required");
  return i.etDate + (i.isTest === true ? "-smoke" : "") + ":" + key;
}

function asInt(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function parseJsonObject(v: unknown): Record<string, unknown> | null {
  if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  if (typeof v !== "string" || !v.trim()) return null;
  try {
    const o = JSON.parse(v);
    return o && typeof o === "object" && !Array.isArray(o) ? o as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/** Act-row text column for one side of a discount act (promotion + percent), stored as JSON. extra = snapshot / replace log. */
export function discountSideText(i: { promotionId: string; percent: number; groupKey?: string | null; memberProductIds?: string[]; extra?: Record<string, unknown> | null }): string {
  return JSON.stringify({
    promotion_id: i.promotionId,
    percent: i.percent,
    group_key: i.groupKey ?? null,
    member_product_ids: i.memberProductIds ?? [],
    ...(i.extra ?? {}),
  });
}

export type GroupPromotionState = Record<string, { promotionId: string; percent: number | null }>;

/**
 * Live promotion id + buy-2 percent per group from ebay_bundle_discount act rows, newest first (any
 * status but previewed). An end-and-recreate gives the group a NEW promotion id, written to that act's
 * after_text (applied: the new id; failed: whatever is live after the restore; "" = unknown). The
 * newest row per group wins. Groups never touched keep BUNDLE_GROUPS.
 */
export function groupPromotionsFromActs(rows: Array<{ after_qty?: unknown; after_text?: unknown; status?: unknown; created_at?: unknown }> | null | undefined): GroupPromotionState {
  const list = (rows ?? []).filter((r) => r && r.status !== "previewed").slice();
  list.sort((a, b) => (Date.parse(String(b?.created_at ?? "")) || 0) - (Date.parse(String(a?.created_at ?? "")) || 0));
  const out: GroupPromotionState = {};
  for (const r of list) {
    const side = parseJsonObject(r?.after_text);
    const key = typeof side?.group_key === "string" ? side.group_key : "";
    if (!key || Object.prototype.hasOwnProperty.call(out, key)) continue;
    if (!side || !("promotion_id" in side)) continue;
    const pid = typeof side.promotion_id === "string" ? side.promotion_id.trim() : "";
    out[key] = { promotionId: pid, percent: asInt(r?.after_qty) ?? asInt(side.percent) };
  }
  return out;
}

/** The group's live promotion id (act-log state first, else the fallback). "" in the state = unknown = refuse. */
export function resolveGroupPromotion(state: GroupPromotionState, groupKey: string | null | undefined, fallback: string | null):
  { ok: true; promotionId: string | null; fromActs: boolean } | BundleRefusalResult {
  const key = typeof groupKey === "string" ? groupKey : "";
  if (key && Object.prototype.hasOwnProperty.call(state, key)) {
    const pid = state[key].promotionId;
    if (!pid) return bundleRefusal("group_promotion_unknown", null, key);
    return { ok: true, promotionId: pid, fromActs: true };
  }
  return { ok: true, promotionId: fallback, fromActs: false };
}

/** Which write the live promo needs: RUNNING/PAUSED -> replace (eBay 38232), SCHEDULED/DRAFT -> update. */
export function discountWriteMode(resp: unknown): { ok: true; mode: "update" | "replace"; status: string; type: string } | BundleRefusalResult {
  const r = resp && typeof resp === "object" ? resp as Record<string, unknown> : null;
  const promo = r && r.promotion && typeof r.promotion === "object" ? r.promotion as Record<string, unknown> : null;
  if (!r || r.success !== true || !promo) return bundleRefusal("live_read_failed");
  const status = String(promo.promotionStatus ?? "");
  const type = String(promo.promotionType ?? "");
  if (!(REPLACEABLE_PROMOTION_TYPES as readonly string[]).includes(type)) return bundleRefusal("promotion_not_editable", null, type || "type?");
  if ((REPLACE_PROMOTION_STATUSES as readonly string[]).includes(status)) return { ok: true, mode: "replace", status, type };
  if ((UPDATE_PROMOTION_STATUSES as readonly string[]).includes(status)) return { ok: true, mode: "update", status, type };
  return bundleRefusal("promotion_not_editable", null, status || "status?");
}

export type DiscountWriteOutcome = {
  wrote: boolean;
  replaced: boolean;
  /** Promotion that carries the discount after the write ("" = unknown). */
  afterPromotionId: string;
  restored: boolean;
  code: string;
  error: string | null;
  /** Compact replace log for the act row (null for update/create). */
  replace: Record<string, unknown> | null;
  snapshot: Record<string, unknown> | null;
};

/** Read an ebay-manage-listing answer for the write body. Fails closed on the promotion id when unsure. */
export function discountWriteOutcome(
  body: { action: string; promotionId?: string | null },
  put: { httpStatus: number; data: unknown; threw: string | null },
): DiscountWriteOutcome {
  const d = put.data && typeof put.data === "object" ? put.data as Record<string, unknown> : {};
  const ok2xx = !put.threw && put.httpStatus >= 200 && put.httpStatus < 300;
  const before = typeof body.promotionId === "string" ? body.promotionId : "";
  if (body.action !== "replace_promotion_discount") {
    const wrote = ok2xx && d.success === true;
    const pid = before || (typeof d.promotionId === "string" ? d.promotionId : "");
    return {
      wrote, replaced: false, afterPromotionId: pid, restored: false,
      code: wrote ? "updated" : "update_failed",
      error: wrote ? null : (put.threw ?? ("HTTP " + put.httpStatus + " " + String(d.error ?? "")).trim()),
      replace: null, snapshot: null,
    };
  }
  const structured = typeof d.oldPromotionId === "string" && Array.isArray(d.steps);
  const newId = typeof d.newPromotionId === "string" ? d.newPromotionId : "";
  const wrote = ok2xx && structured && d.success === true && !!newId;
  // Unknown state = "" (the group then refuses until checked): the call threw, or it answered without a log.
  let after = "";
  if (wrote) after = newId;
  else if (structured) after = typeof d.livePromotionId === "string" ? d.livePromotionId : "";
  else if (!put.threw && put.httpStatus > 0) after = before; // ebay-manage-listing refused before any eBay call
  const steps = Array.isArray(d.steps)
    ? (d.steps as Array<Record<string, unknown>>).map((s) => ({ step: s?.step, ok: s?.ok, status: s?.status, ...(s?.promotion_id ? { promotion_id: s.promotion_id } : {}), ...(s?.detail ? { detail: String(s.detail).slice(0, 200) } : {}) }))
    : [];
  const replace = {
    code: typeof d.code === "string" ? d.code : (put.threw ? "call_threw" : "no_log"),
    old_promotion_id: before,
    new_promotion_id: newId || null,
    live_promotion_id: after || null,
    restored: d.restored === true,
    restore_mode: d.restoreMode ?? null,
    verified_status: d.verifiedStatus ?? null,
    warnings: Array.isArray(d.warnings) ? d.warnings : [],
    steps,
  };
  const errorText = wrote ? null : String(
    put.threw ?? (structured ? (String(d.code ?? "replace_failed") + ": " + String(d.error ?? "")) : ("HTTP " + put.httpStatus + " " + String(d.error ?? ""))),
  ).trim();
  return {
    wrote, replaced: true, afterPromotionId: after, restored: d.restored === true,
    code: replace.code, error: errorText, replace,
    snapshot: d.snapshot && typeof d.snapshot === "object" ? d.snapshot as Record<string, unknown> : null,
  };
}

/**
 * Current buy-2 percent per promotion from applied ebay_bundle_discount rows (newest first,
 * undo rows included, since an undo's after_text is the restored percent). Promotions never
 * touched by Brain keep the audited percent.
 */
export function currentPercentsFromActs(rows: Array<{ after_qty?: unknown; after_text?: unknown }> | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows ?? []) {
    const side = parseJsonObject(r?.after_text);
    const pid = typeof side?.promotion_id === "string" ? side.promotion_id : "";
    const pct = asInt(r?.after_qty) ?? asInt(side?.percent);
    if (!pid || pct === null || Object.prototype.hasOwnProperty.call(out, pid)) continue;
    out[pid] = pct;
  }
  return out;
}

export function buildGroupsInput(current: Record<string, number>, state?: GroupPromotionState | null): BundleGroupInput[] {
  return BUNDLE_GROUPS.map((g) => {
    const s = state && Object.prototype.hasOwnProperty.call(state, g.key) ? state[g.key] : null;
    const promotionId = s && s.promotionId ? s.promotionId : g.promotionId;
    const fromState = s && s.promotionId && s.percent !== null ? s.percent : null;
    return {
      key: g.key,
      promotionId,
      currentPercent: fromState !== null ? fromState
        : Object.prototype.hasOwnProperty.call(current, promotionId) ? current[promotionId] : AUDITED_BUY2_PERCENT,
      memberCodes: [...g.memberCodes],
    };
  });
}

/** products rows -> fail-closed lookup. Any read error => ok:false. Only an explicit boolean is kept. */
export function doNotListFromProducts(
  rows: Array<{ id?: unknown; ebay_do_not_list?: unknown }> | null | undefined,
  error: unknown,
): DoNotListLookup {
  if (error || !Array.isArray(rows)) return { ok: false, error: String((error as { message?: unknown })?.message ?? error ?? "rows_missing") };
  const flags: Record<string, boolean | null> = {};
  for (const r of rows) {
    if (typeof r?.id !== "string") continue;
    flags[r.id] = typeof r.ebay_do_not_list === "boolean" ? r.ebay_do_not_list : null;
  }
  return { ok: true, flags };
}

const normCode = (c: unknown) => String(c ?? "").trim().toUpperCase().replace(/_/g, "-");

export type BundleBellRow = {
  dedupe_key: string;
  theme: string;
  severity: string;
  sku: string;
  title: string;
  detail: string;
  propose: string;
  payload: Record<string, unknown>;
  created_for_date: string;
};

export type BundlePreviewPlan = {
  ok: true;
  kind: BundleProposal["kind"];
  sku: string;
  dedupeKey: string;
  proposal: BundleProposal;
  bell: BundleBellRow;
  decision: DecisionInsert;
  refusals: BundleRefusal[];
};

export type BundlePreviewInput = {
  requestBody?: unknown;
  gate: GateLike | null | undefined;
  candidates: BundleCandidateRow[] | null | undefined;
  candidatesError?: unknown;
  products: Array<{ id?: unknown; code?: unknown; ebay_do_not_list?: unknown; weight_g?: unknown }> | null | undefined;
  productsError?: unknown;
  acts: Array<{ after_qty?: unknown; after_text?: unknown }> | null | undefined;
  actsError?: unknown;
  etDate: string;
  isTest?: boolean;
};

function errDetail(e: unknown): string {
  return String((e as { message?: unknown })?.message ?? e);
}

/**
 * DB-only preview plan: one bundle_draft bell (theme lever "bundle") + its proposed decision.
 * Never touches eBay. Nothing that clears = refusal (the caller writes zero rows).
 */
export function planBundlePreview(input: BundlePreviewInput): BundlePreviewPlan | BundleRefusalResult {
  if (!input) return bundleRefusal("invalid_body");
  const req = checkBundleRequest(input.requestBody ?? {});
  if (req) return req;
  const body = (input.requestBody ?? {}) as Record<string, unknown>;
  const gate = refusalFromGate(input.gate);
  if (gate) return gate;

  let adRate = DEFAULT_AD_RATE;
  if (body.ad_rate !== undefined && body.ad_rate !== null && body.ad_rate !== "") {
    const n = Number(body.ad_rate);
    if (!Number.isFinite(n) || n < 0 || n >= 1) return bundleRefusal("invalid_ad_rate");
    adRate = n;
  }
  const preferRaw = body.prefer === undefined || body.prefer === null || body.prefer === "" ? "discount" : String(body.prefer);
  if (!["discount", "pack", "auto"].includes(preferRaw)) return bundleRefusal("invalid_prefer");
  const prefer = preferRaw as "discount" | "pack" | "auto";

  if (input.candidatesError || !Array.isArray(input.candidates)) {
    return bundleRefusal("candidates_lookup_failed", null, input.candidatesError ? errDetail(input.candidatesError) : "rows_missing");
  }
  if (input.productsError || !Array.isArray(input.products)) {
    return bundleRefusal("do_not_list_lookup_failed", null, input.productsError ? errDetail(input.productsError) : "rows_missing");
  }
  if (input.actsError || !Array.isArray(input.acts)) {
    return bundleRefusal("act_log_lookup_failed", null, input.actsError ? errDetail(input.actsError) : "rows_missing");
  }

  const doNotList = doNotListFromProducts(input.products, null);
  const weightG: Record<string, number | null> = {};
  for (const p of input.products) {
    if (typeof p?.id !== "string") continue;
    const w = Number(p.weight_g);
    weightG[p.id] = Number.isFinite(w) && w > 0 ? w : null;
  }
  const groups = buildGroupsInput(currentPercentsFromActs(input.acts), groupPromotionsFromActs(input.acts));
  const draft = draftBundleProposal({ candidates: input.candidates, doNotList, groups, options: { adRate, weightG, prefer } });
  if (!draft.ok) {
    return { ...bundleRefusal("nothing_clears", null, draft.reason), refusals: draft.refusals } as BundleRefusalResult;
  }
  const p = draft.proposal;
  const byId = new Map<string, BundleCandidateRow>();
  for (const c of input.candidates) if (c && typeof c.product_id === "string") byId.set(c.product_id, c);
  const rawCode = String(byId.get(p.productId)?.code ?? p.code);
  const isTest = input.isTest === true;
  let dedupeKey: string;
  try {
    dedupeKey = bundleDedupeKey({ etDate: input.etDate, draftKey: p.dedupeKey, isTest });
  } catch {
    return bundleRefusal("invalid_date");
  }

  let payload: Record<string, unknown>;
  let title: string;
  let propose: string;
  let detail: string;
  const m = p.math;
  const mathLine = "profit $" + String(m.bundleProfit ?? "?") + " vs two singles $" + String(m.singlesProfit ?? "?") + " (edge $" + String(m.edge ?? "?") + ")";
  if (p.kind === "buy2_discount") {
    const memberProductIds: string[] = [];
    const memberSkus: string[] = [];
    for (const c of input.candidates) {
      if (p.memberCodes.includes(normCode(c.code))) {
        memberProductIds.push(c.product_id);
        memberSkus.push(String(c.code));
      }
    }
    payload = {
      kind: p.kind,
      item_id: "bundle-discount-" + p.groupKey + "-" + p.previousPercent + "-" + p.proposedPercent,
      act_type: BUNDLE_ACT_TYPE,
      lever: BUNDLE_LEVER_TOKEN,
      confirm_mode: "bundle_confirm_discount",
      group_key: p.groupKey,
      promotion_id: p.promotionId,
      previous_percent: p.previousPercent,
      proposed_percent: p.proposedPercent,
      member_codes: p.memberCodes,
      member_skus: memberSkus,
      member_product_ids: memberProductIds,
      product_id: p.productId,
      sku: rawCode,
      ad_rate: adRate,
      math: m,
      undo: p.undo,
      propose_only: false,
      is_test: isTest,
    };
    title = "Bundle draft: " + p.groupKey + " buy-2 " + p.previousPercent + "% -> " + p.proposedPercent + "%";
    detail = "Weakest member " + rawCode + ": " + mathLine + ".";
    propose = "Confirm to change only the " + p.groupKey + " buy-2 percent to " + p.proposedPercent + "%. Undo puts " + p.previousPercent + "% back.";
  } else {
    payload = {
      kind: p.kind,
      item_id: "bundle-pack-" + p.productId + "-" + p.packPrice,
      act_type: BUNDLE_CREATE_ACT_TYPE_REF,
      lever: p.lever,
      confirm_mode: "bundle_confirm_create",
      product_id: p.productId,
      sku: rawCode,
      pack_size: p.packSize,
      pack_price: p.packPrice,
      channel_qty: p.channelQty,
      qty_source: p.qtySource,
      ad_rate: adRate,
      math: m,
      undo: p.undo,
      propose_only: true,
      is_test: isTest,
    };
    title = "Bundle draft: new 2-pack of " + rawCode + " at $" + p.packPrice;
    detail = mathLine + ". A new listing has no automatic undo.";
    propose = "Confirm creates the " + rawCode + "B 2-pack listing via bundle_confirm_create (needs the virtual bundle shell). No undo: a create is not reversed by ending the listing.";
  }
  const bell: BundleBellRow = {
    dedupe_key: dedupeKey,
    theme: BUNDLE_DRAFT_THEME,
    severity: "action",
    sku: rawCode,
    title,
    detail,
    propose,
    payload,
    created_for_date: input.etDate,
  };
  const proposalRow = buildProposalRow(bell, BUNDLE_ACTOR);
  // A new pack is a create: its decision lever is new_bundle (README locks). Discounts keep the theme lever bundle.
  const decision: DecisionInsert = p.kind === "new_pack" ? { ...proposalRow, lever: NEW_BUNDLE_LEVER } : proposalRow;
  return { ok: true, kind: p.kind, sku: rawCode, dedupeKey, proposal: p, bell, decision, refusals: draft.refusals };
}

// ---------------------------------------------------------------------------
// Confirm
// ---------------------------------------------------------------------------

export type BundleConfirmBell = {
  id?: string | null;
  theme?: string | null;
  sku?: string | null;
  dismissed_at?: string | null;
  acted_at?: string | null;
  decision_id?: string | null;
  payload?: Record<string, unknown> | null;
} | null;

export type MemberGuard = { rows: Array<{ id?: unknown; code?: unknown; ebay_do_not_list?: unknown }> | null; error?: unknown } | null | undefined;

/** Every member product id must be read without error AND have ebay_do_not_list === false. */
export function checkMembersDoNotList(memberIds: string[], guard: MemberGuard): BundleRefusalResult | null {
  if (!guard) return bundleRefusal("do_not_list_lookup_missing");
  if (guard.error || !Array.isArray(guard.rows)) return bundleRefusal("do_not_list_lookup_error", null, guard.error ? errDetail(guard.error) : "rows_missing");
  if (!memberIds.length) return bundleRefusal("do_not_list_member_missing", null, "no members");
  const byId = new Map<string, unknown>();
  for (const r of guard.rows) if (typeof r?.id === "string") byId.set(r.id, r.ebay_do_not_list);
  for (const id of memberIds) {
    if (!byId.has(id)) return bundleRefusal("do_not_list_member_missing", null, id);
    const flag = byId.get(id);
    if (flag === true) return bundleRefusal("ebay_do_not_list", null, id);
    if (flag !== false) return bundleRefusal("do_not_list_unknown", null, id);
  }
  return null;
}

export type BundleConfirmInput = {
  requestBody?: unknown;
  bell: BundleConfirmBell | undefined;
  bellError?: unknown;
  guard: MemberGuard;
  gate: GateLike | null | undefined;
  /** brain_experiments open rows (proposed/active, non-test) on any member SKU. null = not read. */
  openExperiments: { rows?: Array<{ id?: string | null }> | null; error?: unknown } | null | undefined;
  decision: { status?: unknown; error?: unknown } | null | undefined;
};

export type BundleConfirmPlan = {
  ok: true;
  decisionId: string;
  decisionStatus: string;
  needsApprove: boolean;
  promotionId: string | null;
  listingId: string | null;
  groupKey: string | null;
  previousPercent: number;
  proposedPercent: number;
  memberProductIds: string[];
  memberSkus: string[];
  productId: string | null;
  sku: string;
  isTest: boolean;
};

/** Read the draft fields a confirm needs from the bell payload. */
export function readDiscountPayload(payload: Record<string, unknown> | null | undefined):
  | { ok: true; promotionId: string | null; listingId: string | null; groupKey: string | null; previousPercent: number; proposedPercent: number; memberProductIds: string[]; memberSkus: string[]; productId: string | null; sku: string }
  | BundleRefusalResult {
  const p = payload && typeof payload === "object" ? payload : {};
  if (p.kind !== "buy2_discount") return bundleRefusal("not_discount_draft");
  const promotionId = typeof p.promotion_id === "string" && p.promotion_id.trim() ? p.promotion_id.trim() : null;
  const listingId = typeof p.listing_id === "string" && p.listing_id.trim() ? p.listing_id.trim() : null;
  const prev = asInt(p.previous_percent);
  const next = asInt(p.proposed_percent);
  const ids = Array.isArray(p.member_product_ids) ? p.member_product_ids.filter((x): x is string => typeof x === "string" && !!x) : [];
  const skus = Array.isArray(p.member_skus) ? p.member_skus.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()) : [];
  const sku = typeof p.sku === "string" ? p.sku.trim() : "";
  if ((!promotionId && !listingId) || prev === null || next === null || !ids.length || !sku) {
    return bundleRefusal("draft_payload_invalid");
  }
  if (next < 1 || next > MAX_BUY2_PERCENT || prev < 0) return bundleRefusal("percent_out_of_range", null, prev + " -> " + next);
  if (next === prev) return bundleRefusal("no_change");
  if (!skus.includes(sku)) skus.push(sku);
  return {
    ok: true,
    promotionId,
    listingId,
    groupKey: typeof p.group_key === "string" ? p.group_key : null,
    previousPercent: prev,
    proposedPercent: next,
    memberProductIds: ids,
    memberSkus: skus,
    productId: typeof p.product_id === "string" ? p.product_id : null,
    sku,
  };
}

/**
 * Every pre-eBay confirm check, in order. First refusal wins. Unreadable anything = refuse.
 * request -> bell -> payload -> do-not-list (every member, fail closed) -> settings gate
 * (acts_enabled, act-type flag, daily cap) -> one open experiment per member SKU -> decision.
 */
export function evaluateBundleConfirm(input: BundleConfirmInput): BundleConfirmPlan | BundleRefusalResult {
  if (!input) return bundleRefusal("invalid_body");
  const req = checkBundleRequest(input.requestBody ?? {});
  if (req) return req;
  if (input.bellError) return bundleRefusal("bell_lookup_failed", null, errDetail(input.bellError));
  const bell = input.bell;
  if (!bell) return bundleRefusal("bell_not_found");
  if (bell.theme !== BUNDLE_DRAFT_THEME) return bundleRefusal("not_bundle_draft");
  if (bell.dismissed_at) return bundleRefusal("bell_dismissed");
  if (bell.acted_at) return bundleRefusal("bell_already_acted");
  const decisionId = typeof bell.decision_id === "string" ? bell.decision_id.trim() : "";
  if (!decisionId) return bundleRefusal("decision_unavailable");
  const payload = bell.payload && typeof bell.payload === "object" ? bell.payload : {};
  const d = readDiscountPayload(payload);
  if (!d.ok) return d;

  const dnl = checkMembersDoNotList(d.memberProductIds, input.guard);
  if (dnl) return dnl;
  const gate = refusalFromGate(input.gate);
  if (gate) return gate;

  const open = input.openExperiments;
  if (!open || open.error || !Array.isArray(open.rows)) return bundleRefusal("open_experiment_lookup_failed");
  if (open.rows.length > 0) return bundleRefusal("open_experiment", null, String(open.rows[0]?.id ?? ""));

  const dec = input.decision;
  if (!dec || dec.error) return bundleRefusal("decision_unavailable", "Could not read the decision row, so nothing was changed.");
  const status = typeof dec.status === "string" ? dec.status : "";
  if (status !== "approved" && !canMove(status, "approved")) {
    return bundleRefusal("decision_unavailable", "The decision is " + (status || "missing") + ", not approvable; nothing was changed.");
  }
  return {
    ok: true,
    decisionId,
    decisionStatus: status,
    needsApprove: status !== "approved",
    promotionId: d.promotionId,
    listingId: d.listingId,
    groupKey: d.groupKey,
    previousPercent: d.previousPercent,
    proposedPercent: d.proposedPercent,
    memberProductIds: d.memberProductIds,
    memberSkus: d.memberSkus,
    productId: d.productId,
    sku: d.sku,
    isTest: payload.is_test === true,
  };
}

/**
 * get_volume_discount response -> the one buy-2+ percent. Refuses on a failed read, no readable
 * tier, or more than one tier at quantity 2+ (a one-tier update would silently drop the others).
 */
export function readLivePercent(resp: unknown): { ok: true; percent: number } | BundleRefusalResult {
  const r = resp && typeof resp === "object" ? resp as Record<string, unknown> : null;
  if (!r || r.success !== true) return bundleRefusal("live_read_failed", null, r && r.error ? String(r.error) : "no response");
  const promo = r.promotion && typeof r.promotion === "object" ? r.promotion as Record<string, unknown> : null;
  const rules = promo && Array.isArray(promo.discountRules) ? promo.discountRules as Array<Record<string, unknown>> : null;
  if (!rules) return bundleRefusal("live_percent_unknown", null, "no discountRules");
  const tiers: Array<{ minQ: number; pct: number | null }> = [];
  for (const rule of rules) {
    const spec = rule?.discountSpecification as Record<string, unknown> | undefined;
    const ben = rule?.discountBenefit as Record<string, unknown> | undefined;
    const minQ = asInt(spec?.minQuantity);
    if (minQ === null || minQ < 2) continue;
    const raw = ben?.percentageOffOrder ?? ben?.percentageOffItem;
    const pct = raw === undefined || raw === null || raw === "" ? null : Number(raw);
    tiers.push({ minQ, pct: pct !== null && Number.isFinite(pct) ? pct : null });
  }
  if (tiers.length > 1) return bundleRefusal("multi_tier_promotion", null, tiers.length + " tiers");
  if (tiers.length === 0 || tiers[0].pct === null) return bundleRefusal("live_percent_unknown");
  return { ok: true, percent: tiers[0].pct as number };
}

export type DiscountWriteBody =
  | { action: "update_volume_discount"; promotionId: string; tiers: Array<{ minQuantity: number; percentOff: number }> }
  | { action: "replace_promotion_discount"; promotionId: string; minQuantity: number; percentOff: number; expectPercent: number | null }
  | { action: "create_volume_discount"; listingId: string; productCode: string; tiers: Array<{ minQuantity: number; percentOff: number }> };

/**
 * Existing promotion: update_volume_discount (SCHEDULED/DRAFT, mode "update") or replace_promotion_discount
 * (RUNNING/PAUSED, mode "replace": end-and-recreate, expectPercent = the live percent it must still have).
 * create_volume_discount only when no promotion exists. One buy-2 tier.
 */
export function buildDiscountWriteBody(i: { promotionId: string | null; listingId?: string | null; productCode?: string | null; percent: number; mode?: "update" | "replace"; expectPercent?: number | null }):
  | { ok: true; body: DiscountWriteBody }
  | BundleRefusalResult {
  const pct = asInt(i.percent);
  if (pct === null || pct < 0 || pct > MAX_BUY2_PERCENT) return bundleRefusal("percent_out_of_range", null, String(i.percent));
  const tiers = [{ minQuantity: 2, percentOff: pct }];
  if (i.promotionId && i.mode === "replace") {
    const expect = i.expectPercent === null || i.expectPercent === undefined ? null : asInt(i.expectPercent);
    return { ok: true, body: { action: "replace_promotion_discount", promotionId: i.promotionId, minQuantity: 2, percentOff: pct, expectPercent: expect } };
  }
  if (i.promotionId) return { ok: true, body: { action: "update_volume_discount", promotionId: i.promotionId, tiers } };
  if (pct < 1) return bundleRefusal("percent_out_of_range", null, String(i.percent));
  if (i.listingId && i.productCode) {
    return { ok: true, body: { action: "create_volume_discount", listingId: i.listingId, productCode: i.productCode, tiers } };
  }
  return bundleRefusal("draft_payload_invalid", null, "no promotion id and no listing id");
}

/** brain_act_log row for a confirm outcome. before_qty = the previous percent (undo restores it). */
export function buildBundleActRow(i: {
  status: "applied" | "failed";
  plan: Pick<BundleConfirmPlan, "decisionId" | "productId" | "sku" | "groupKey" | "memberProductIds">;
  promotionId: string;
  previousPercent: number;
  newPercent: number;
  notificationId: string | null;
  createdBy: string;
  error?: string | null;
  /** Promotion live after the write (a replace gives a new id; a failed replace = whatever was restored, "" = unknown). */
  afterPromotionId?: string | null;
  beforeExtra?: Record<string, unknown> | null;
  afterExtra?: Record<string, unknown> | null;
}): Record<string, unknown> {
  const afterId = i.afterPromotionId === undefined || i.afterPromotionId === null ? i.promotionId : i.afterPromotionId;
  const side = (percent: number, promotionId: string, extra?: Record<string, unknown> | null) =>
    discountSideText({ promotionId, percent, groupKey: i.plan.groupKey, memberProductIds: i.plan.memberProductIds, extra });
  return {
    notification_id: i.notificationId,
    act_type: BUNDLE_ACT_TYPE,
    product_id: i.plan.productId,
    sku: i.plan.sku,
    lever: BUNDLE_LEVER_TOKEN,
    before_qty: i.previousPercent,
    after_qty: i.status === "applied" ? i.newPercent : i.previousPercent,
    before_text: side(i.previousPercent, i.promotionId, i.beforeExtra),
    after_text: side(i.status === "applied" ? i.newPercent : i.previousPercent, afterId, i.afterExtra),
    status: i.status,
    error: i.status === "failed" ? (i.error || "discount_update_failed") : null,
    created_by: i.createdBy,
    decision_id: i.plan.decisionId,
  };
}

/** proposeExperiment input: canonicalLever(bundle_discount) must be "bundle"; days ONLY from windowFor("bundle"). */
export function buildBundleExperimentPlan(i: {
  sku: string;
  previousPercent: number;
  newPercent: number;
  promotionId: string;
  /** New promotion id after an end-and-recreate (defaults to promotionId). */
  afterPromotionId?: string | null;
  groupKey: string | null;
  decisionId: string;
  isTest?: boolean;
}): { ok: true; input: Record<string, unknown>; windowDays: number } | BundleRefusalResult {
  const canon = canonicalLever(BUNDLE_LEVER_TOKEN);
  if (canon !== BUNDLE_CANONICAL_LEVER) return bundleRefusal("experiment_lever_invalid");
  const days = windowFor(BUNDLE_CANONICAL_LEVER);
  if (typeof days !== "number" || !(days > 0)) return bundleRefusal("experiment_lever_invalid");
  const group = i.groupKey || "buy-2";
  return {
    ok: true,
    windowDays: days,
    input: {
      sku: i.sku,
      lever: canon,
      platform: "ebay",
      hypothesis: "A " + i.newPercent + "% " + group + " buy-2 discount (was " + i.previousPercent + "%) lifts multi-unit profit",
      change_text: group + " buy-2 percent " + i.previousPercent + " -> " + i.newPercent,
      before_patch: { buy2_percent: i.previousPercent, promotion_id: i.promotionId },
      after_patch: { buy2_percent: i.newPercent, promotion_id: i.afterPromotionId || i.promotionId },
      actor: BUNDLE_ACTOR,
      rationale: "bundle_confirm_discount on decision " + i.decisionId,
      dedupe_key: "experiment:bundle:" + i.decisionId,
      is_test: i.isTest === true,
      window_days: days,
      policy_flags: { source: "bundle_confirm_discount", lever_token: BUNDLE_LEVER_TOKEN, group_key: i.groupKey, decision_id: i.decisionId },
    },
  };
}

// ---------------------------------------------------------------------------
// Undo
// ---------------------------------------------------------------------------

export type BundleUndoActRow = {
  id?: string | null;
  notification_id?: string | null;
  act_type?: string | null;
  status?: string | null;
  lever?: string | null;
  sku?: string | null;
  product_id?: string | null;
  before_qty?: unknown;
  after_qty?: unknown;
  before_text?: unknown;
  after_text?: unknown;
  undo_of?: string | null;
  decision_id?: string | null;
} | null;

export type BundleUndoInput = {
  requestBody?: unknown;
  actRow: BundleUndoActRow | undefined;
  actRowError?: unknown;
  priorUndos: { rows?: Array<{ id?: string | null }> | null; error?: unknown } | null | undefined;
  guard: MemberGuard;
  gate: GateLike | null | undefined;
};

export type BundleUndoPlan = {
  ok: true;
  actLogId: string;
  notificationId: string | null;
  decisionId: string | null;
  promotionId: string;
  groupKey: string | null;
  memberProductIds: string[];
  productId: string | null;
  sku: string;
  /** Percent Brain wrote (after_qty). The live percent must still equal it. */
  appliedPercent: number;
  /** Stored previous percent (before_qty) that undo writes back. */
  restorePercent: number;
};

/** Member ids stored on the act row (before_text JSON), for the do-not-list re-read. */
export function memberIdsFromActRow(row: BundleUndoActRow | undefined): string[] {
  const side = parseJsonObject(row?.before_text) ?? parseJsonObject(row?.after_text);
  const ids = Array.isArray(side?.member_product_ids) ? (side?.member_product_ids as unknown[]).filter((x): x is string => typeof x === "string" && !!x) : [];
  if (!ids.length && typeof row?.product_id === "string" && row.product_id) ids.push(row.product_id);
  return ids;
}

/**
 * Every pre-eBay undo check. applied, not itself an undo, no earlier undo, stored previous
 * percent present, still not do-not-list (every member), settings + cap allow it.
 */
export function evaluateBundleUndo(input: BundleUndoInput): BundleUndoPlan | BundleRefusalResult {
  if (!input) return bundleRefusal("invalid_body");
  const req = checkBundleRequest(input.requestBody ?? {});
  if (req) return req;
  if (input.actRowError) return bundleRefusal("act_lookup_failed", null, errDetail(input.actRowError));
  const act = input.actRow;
  if (!act) return bundleRefusal("act_not_found");
  // Phase 7: a create act has no undo (no_undo: create is not reversed by ending the listing).
  if (act.act_type === BUNDLE_CREATE_ACT_TYPE_REF) return bundleRefusal("no_undo");
  if (act.act_type !== BUNDLE_ACT_TYPE) return bundleRefusal("not_bundle_act");
  if (act.undo_of) return bundleRefusal("undo_of_undo");
  if (act.status === "undone") return bundleRefusal("already_undone");
  if (act.status !== "applied") return bundleRefusal("not_applied");
  const prior = input.priorUndos;
  if (!prior || prior.error || !Array.isArray(prior.rows)) return bundleRefusal("undo_lookup_failed");
  if (prior.rows.length > 0) return bundleRefusal("already_undone", null, String(prior.rows[0]?.id ?? ""));

  const restore = asInt(act.before_qty);
  const applied = asInt(act.after_qty);
  const side = parseJsonObject(act.after_text) ?? parseJsonObject(act.before_text);
  const promotionId = typeof side?.promotion_id === "string" && side.promotion_id ? side.promotion_id : "";
  if (restore === null || restore < 0 || restore > MAX_BUY2_PERCENT) return bundleRefusal("nothing_to_restore");
  if (applied === null || !promotionId) return bundleRefusal("nothing_to_restore", null, "applied percent or promotion id missing");
  const sku = typeof act.sku === "string" ? act.sku.trim() : "";
  const memberIds = memberIdsFromActRow(act);

  const dnl = checkMembersDoNotList(memberIds, input.guard);
  if (dnl) return dnl;
  const gate = refusalFromGate(input.gate);
  if (gate) return gate;

  return {
    ok: true,
    actLogId: String(act.id ?? ""),
    notificationId: typeof act.notification_id === "string" && act.notification_id ? act.notification_id : null,
    decisionId: typeof act.decision_id === "string" && act.decision_id ? act.decision_id : null,
    promotionId,
    groupKey: typeof side?.group_key === "string" ? side.group_key : null,
    memberProductIds: memberIds,
    productId: typeof act.product_id === "string" ? act.product_id : null,
    sku,
    appliedPercent: applied,
    restorePercent: restore,
  };
}

/** Live percent (readLivePercent) must still equal what Brain wrote; else refuse. */
export function checkLivePercentMatches(livePercent: number | null | undefined, appliedPercent: number): BundleRefusalResult | null {
  if (typeof livePercent !== "number" || !Number.isFinite(livePercent)) return bundleRefusal("live_percent_unknown");
  if (Math.round(livePercent) !== Math.round(appliedPercent)) return bundleRefusal("live_percent_drift", null, livePercent + " vs " + appliedPercent);
  return null;
}

/** New brain_act_log row for an undo outcome: undo_of = original; before = live (applied) percent, after = restored. */
export function buildBundleUndoActRow(i: {
  status: "applied" | "failed";
  plan: Pick<BundleUndoPlan, "actLogId" | "notificationId" | "decisionId" | "promotionId" | "groupKey" | "memberProductIds" | "productId" | "sku" | "appliedPercent" | "restorePercent">;
  createdBy: string;
  error?: string | null;
  /** Promotion live after the undo write (a replace gives a new id; failed = restored id, "" = unknown). */
  afterPromotionId?: string | null;
  beforeExtra?: Record<string, unknown> | null;
  afterExtra?: Record<string, unknown> | null;
}): Record<string, unknown> {
  const afterId = i.afterPromotionId === undefined || i.afterPromotionId === null ? i.plan.promotionId : i.afterPromotionId;
  const side = (percent: number, promotionId: string, extra?: Record<string, unknown> | null) =>
    discountSideText({ promotionId, percent, groupKey: i.plan.groupKey, memberProductIds: i.plan.memberProductIds, extra });
  const after = i.status === "applied" ? i.plan.restorePercent : i.plan.appliedPercent;
  return {
    notification_id: i.plan.notificationId,
    act_type: BUNDLE_ACT_TYPE,
    product_id: i.plan.productId,
    sku: i.plan.sku,
    lever: BUNDLE_LEVER_TOKEN,
    before_qty: i.plan.appliedPercent,
    after_qty: after,
    before_text: side(i.plan.appliedPercent, i.plan.promotionId, i.beforeExtra),
    after_text: side(after, afterId, i.afterExtra),
    status: i.status,
    undo_of: i.plan.actLogId,
    error: i.status === "failed" ? (i.error || "undo_failed") : null,
    created_by: i.createdBy,
    decision_id: i.plan.decisionId,
  };
}
