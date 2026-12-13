// KK Brain image pipeline -- apply / undo core (brain/29-image-pipeline phase 11).
// Pure module: imports only pure siblings (brainImageRules.ts, brainImageExperiment.ts -> brainExperimentCore.ts,
// brainLogCore.ts). No Deno, no URL imports, no node: imports, no network. brain-safe-act wires these
// helpers into modes image_decide, image_preview, image_confirm, and image_undo.
//
// Locks (README + PHASES phase 11):
// - Act type ebay_image_set, lever image. One listing per confirm.
// - Confirm refuses unless brain_settings is readable, acts_enabled === true, and
//   act_type_enabled.ebay_image_set === true (missing flag fails closed).
// - Do-not-list clears only on ebay_do_not_list === false; a lookup error refuses (never the empty-on-error helper).
// - get_item first; abort unless it succeeds and its quantity is readable. update_item then sends exactly
//   { imageUrls, quantity } -- never title, description, aspects, price, or ads. Never update_item_group.
//   A SKU with ebay_item_group_key is refused. Never end a listing.
// - Undo sends brain_image_jobs.before_urls the same way. No away gate and no flag gate on undo.
// - Experiment days only from windowFor('image') (via brainImageExperiment.ts).
// - Keep or revert reads profit from v_order_summary_plus.profit_cents, never revenue.

import { checkImageJobRules, doNotListRefusal, IMAGE_SET_MAX_URLS, noteAsksRecolorOrResize, noteHasBrandOrLogo } from "./brainImageRules.ts";
import { imageWindowDays, planImageExperiment, type PlanImageExperimentResult } from "./brainImageExperiment.ts";
import { canMove } from "./brainLogCore.ts";

export const IMAGE_ACT_TYPE = "ebay_image_set";
export const IMAGE_LEVER = "image";
export const IMAGE_ACTOR = "safe-act";
export const IMAGE_FLAG = "ebay_image_set";
export const IMAGE_MODES = ["image_decide", "image_preview", "image_confirm", "image_undo"] as const;
export type ImageMode = (typeof IMAGE_MODES)[number];
export const IMAGE_PROFIT_SOURCE = "v_order_summary_plus.profit_cents";
/** The only eBay actions an image mode may request. */
export const IMAGE_EBAY_ACTIONS = ["get_item", "update_item"] as const;
/** Always refused from image modes. */
export const IMAGE_FORBIDDEN_EBAY_ACTIONS = ["update_item_group", "end_item", "delete_item", "end_listing", "withdraw_offer", "delete_offer", "delete_inventory_item"] as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Every refusal code an image mode can return (README lists the same set). */
export const IMAGE_REFUSAL_REASONS: Readonly<Record<string, string>> = Object.freeze({
  invalid_mode: "mode must be image_decide, image_preview, image_confirm, or image_undo.",
  invalid_job_id: "job_id must be a brain_image_jobs uuid.",
  invalid_act_log_id: "act_log_id must be a brain_act_log uuid.",
  invalid_decision: "decision must be approved or rejected.",
  job_lookup_failed: "Could not read the image job, so nothing changed.",
  job_not_found: "That image job does not exist.",
  job_not_proposed: "Only a proposed job can be approved or rejected.",
  job_not_previewable: "Only a proposed or approved job can be previewed.",
  job_not_approved: "Only an approved job can be applied.",
  job_update_failed: "Could not save the image job, so nothing was sent to eBay.",
  product_lookup_failed: "Could not read the product, so nothing changed.",
  product_not_found: "No product for this job.",
  no_ebay_sku: "This product has no eBay SKU, so there is no listing to change.",
  sku_mismatch: "The job SKU does not match the product eBay SKU.",
  variation_group_not_supported: "Grouped (variation) listings are out of v1; update_item_group is never called.",
  do_not_list_true: "This SKU is flagged ebay_do_not_list; no eBay image acts.",
  do_not_list_unknown: "ebay_do_not_list is not exactly false; refusing (fail closed).",
  do_not_list_lookup_error: "Could not read ebay_do_not_list; refusing (fail closed).",
  policy_blocked: "Policy guard (checkBrainPolicy) refused this SKU.",
  settings_unreadable: "brain_settings could not be read; refusing (fail closed).",
  acts_disabled: "acts_enabled is not true in brain_settings.",
  image_set_disabled: "act_type_enabled.ebay_image_set is not true (missing flag fails closed).",
  gate_refused: "The seatbelt gate (daily cap / kill switch) refused this act.",
  after_urls_empty: "The new image set is empty.",
  after_urls_invalid: "Every new image URL must be a non-blank string.",
  after_urls_over_24: "The new image set has more than 24 URLs.",
  before_urls_missing_original: "before_urls must keep every original URL (preview stores it).",
  note_recolor_or_resize: "The job note asks to change color or size; truth rules refuse it.",
  note_brand_or_logo: "The job note mentions a brand, logo, trademark, or watermark.",
  blocked_no_experiments: "brain_experiments is missing; refusing (the table is never created here).",
  open_image_experiment_exists: "Another image experiment is open for this SKU.",
  open_lookup_failed: "Could not check for an open image experiment; refusing.",
  window_unavailable: "windowFor('image') returned no window; refusing.",
  lever_not_image: "Experiment lever is not image.",
  sku_missing: "No SKU for the experiment check.",
  decision_missing: "The job has no decision; approve it first (image_decide).",
  decision_lookup_failed: "Could not read the decision, so nothing changed.",
  decision_not_approved: "The decision is not approved.",
  decision_log_failed: "The decision log write failed, so nothing was applied.",
  get_item_failed: "get_item failed, so update_item was not sent (a blind PUT could wipe images and quantity).",
  live_item_unreadable: "get_item returned no product, so nothing was written.",
  quantity_unreadable: "Could not read the live eBay quantity, so nothing was written.",
  no_change: "The live image set already equals the new set.",
  unsafe_update_body: "The update_item body was not exactly imageUrls plus quantity, so it was not sent.",
  ebay_action_forbidden: "That eBay action is never allowed from an image mode.",
  originals_copy_failed: "Could not copy the original URLs, so nothing was sent to eBay.",
  update_failed: "eBay did not accept the image change; the old set should still be live.",
  act_lookup_failed: "Could not read the act row, so nothing changed.",
  act_not_found: "That act row does not exist.",
  act_not_image: "That act row is not an ebay_image_set act.",
  act_not_applied: "Only an applied image act can be undone.",
  act_is_undo: "That row is itself an undo.",
  already_undone: "That image act was already undone.",
  undo_lookup_failed: "Could not check for an earlier undo, so nothing changed.",
  before_urls_empty: "The job has no before_urls to restore.",
  undo_failed: "eBay did not accept the undo; the Brain image set should still be live.",
});

export type ImageRefusal = { ok: false; code: string; reason: string; detail?: string };

export function imageRefusal(code: string, detail?: string | null): ImageRefusal {
  const reason = IMAGE_REFUSAL_REASONS[code] ?? code;
  return detail ? { ok: false, code, reason, detail: String(detail) } : { ok: false, code, reason };
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

export function isUuid(v: unknown): boolean {
  return typeof v === "string" && UUID_RE.test(v.trim());
}

/** Clean URL list: strings only, trimmed, deduped, order kept. Null when not an array. */
export function cleanUrls(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const out: string[] = [];
  for (const u of v) {
    if (typeof u !== "string" || !u.trim()) return null;
    const t = u.trim();
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

export function sameUrlSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((u, i) => u === b[i]);
}

// ---------------------------------------------------------------------------
// eBay action guard + update body
// ---------------------------------------------------------------------------

export function checkImageEbayAction(action: unknown): { ok: true } | { ok: false; reason: string } {
  const a = str(action);
  if ((IMAGE_FORBIDDEN_EBAY_ACTIONS as readonly string[]).includes(a)) return { ok: false, reason: "ebay_action_forbidden:" + a };
  if (!(IMAGE_EBAY_ACTIONS as readonly string[]).includes(a)) return { ok: false, reason: "ebay_action_not_allowed:" + (a || "(none)") };
  return { ok: true };
}

export type ImageUpdateBody = { action: "update_item"; sku: string; product: { imageUrls: string[]; quantity: number } };

/** Exactly { action:"update_item", sku, product:{ imageUrls (1..24), quantity } }. No other key anywhere. */
export function assertSafeImageBody(body: unknown): ImageRefusal | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return imageRefusal("unsafe_update_body");
  const b = body as Record<string, unknown>;
  const keys = Object.keys(b).sort().join(",");
  if (keys !== "action,product,sku") return imageRefusal("unsafe_update_body", "keys " + keys);
  if (b.action !== "update_item") return imageRefusal("unsafe_update_body", "action " + String(b.action));
  if (!str(b.sku)) return imageRefusal("unsafe_update_body", "sku");
  const p = b.product as Record<string, unknown> | null;
  if (!p || typeof p !== "object" || Array.isArray(p)) return imageRefusal("unsafe_update_body", "product");
  const pk = Object.keys(p).sort().join(",");
  if (pk !== "imageUrls,quantity") return imageRefusal("unsafe_update_body", "product keys " + pk);
  const urls = cleanUrls(p.imageUrls);
  if (!urls || urls.length === 0) return imageRefusal("after_urls_empty");
  if (urls.length > IMAGE_SET_MAX_URLS) return imageRefusal("after_urls_over_24");
  if (!Number.isInteger(p.quantity) || (p.quantity as number) < 0) return imageRefusal("quantity_unreadable");
  return null;
}

export function buildImageUpdateBody(i: { sku: string; imageUrls: unknown; quantity: number }): { ok: true; body: ImageUpdateBody } | ImageRefusal {
  const urls = cleanUrls(i?.imageUrls);
  if (!urls || urls.length === 0) return imageRefusal("after_urls_empty");
  const body: ImageUpdateBody = { action: "update_item", sku: str(i.sku), product: { imageUrls: urls, quantity: i.quantity } };
  const bad = assertSafeImageBody(body);
  if (bad) return bad;
  return { ok: true, body };
}

/** get_item response -> live imageUrls + quantity. Abort unless success and a readable quantity. */
export function readLiveImages(resp: unknown): { ok: true; imageUrls: string[]; quantity: number } | ImageRefusal {
  const r = resp as { success?: unknown; item?: unknown; error?: unknown } | null;
  if (!r || r.success !== true || !r.item || typeof r.item !== "object") {
    return imageRefusal("get_item_failed", r && r.error ? String(r.error) : "no item");
  }
  const item = r.item as Record<string, unknown>;
  const product = item.product;
  if (!product || typeof product !== "object" || Array.isArray(product)) return imageRefusal("live_item_unreadable");
  const avail = item.availability as Record<string, unknown> | undefined;
  const ship = avail && typeof avail === "object" ? (avail.shipToLocationAvailability as Record<string, unknown> | undefined) : undefined;
  const q = ship && typeof ship === "object" ? Number(ship.quantity) : NaN;
  if (!Number.isInteger(q) || q < 0) return imageRefusal("quantity_unreadable");
  const raw = (product as Record<string, unknown>).imageUrls;
  const urls = Array.isArray(raw) ? raw.filter((u): u is string => typeof u === "string" && !!u.trim()).map((u) => u.trim()) : [];
  return { ok: true, imageUrls: [...new Set(urls)], quantity: q };
}

// ---------------------------------------------------------------------------
// Settings, do-not-list, group
// ---------------------------------------------------------------------------

/** Fail closed: unreadable settings, acts_enabled not true, or a missing / non-true ebay_image_set flag refuse. */
export function checkImageSettings(settings: unknown, readError?: unknown): ImageRefusal | null {
  if (readError || !settings || typeof settings !== "object") return imageRefusal("settings_unreadable", readError ? String((readError as { message?: unknown })?.message ?? readError) : null);
  const s = settings as Record<string, unknown>;
  if (s.acts_enabled !== true) return imageRefusal("acts_disabled");
  const flags = s.act_type_enabled;
  if (!flags || typeof flags !== "object" || Array.isArray(flags)) return imageRefusal("image_set_disabled");
  if ((flags as Record<string, unknown>)[IMAGE_FLAG] !== true) return imageRefusal("image_set_disabled");
  return null;
}

export type ImageGuardRow = { id?: string | null; code?: string | null; ebay_do_not_list?: unknown; ebay_item_group_key?: string | null };

/** Do-not-list (exact false only; lookup error refuses) then group refusal. */
export function checkImageProductGuard(lookup: { row?: ImageGuardRow | null; error?: unknown } | null | undefined): ImageRefusal | null {
  if (!lookup) return imageRefusal("do_not_list_lookup_error", "lookup missing");
  if (lookup.error) return imageRefusal("do_not_list_lookup_error", String((lookup.error as { message?: unknown })?.message ?? lookup.error));
  const row = lookup.row;
  if (!row) return imageRefusal("product_not_found");
  const dnl = doNotListRefusal(row.ebay_do_not_list, null);
  if (dnl) return imageRefusal(dnl);
  if (str(row.ebay_item_group_key)) return imageRefusal("variation_group_not_supported");
  return null;
}

// ---------------------------------------------------------------------------
// image_decide
// ---------------------------------------------------------------------------

export type ImageJobRow = {
  id?: string | null;
  product_id?: string | null;
  sku?: string | null;
  role?: string | null;
  status?: string | null;
  before_urls?: unknown;
  after_urls?: unknown;
  note?: string | null;
  tool?: string | null;
  cost_cents?: number | null;
  decision_id?: string | null;
  act_log_id?: string | null;
};

export function checkDecideRequest(body: unknown): { ok: true; jobId: string; decision: "approved" | "rejected" } | ImageRefusal {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (!isUuid(b.job_id)) return imageRefusal("invalid_job_id");
  const d = str(b.decision);
  if (d !== "approved" && d !== "rejected") return imageRefusal("invalid_decision");
  return { ok: true, jobId: str(b.job_id), decision: d };
}

export type DecidePlan = {
  ok: true;
  jobId: string;
  decision: "approved" | "rejected";
  /** brain_decisions target: approved, or dismissed for a reject. */
  decisionStatus: "approved" | "dismissed";
  existingDecisionId: string | null;
  needsInsert: boolean;
  sku: string | null;
};

/** Decide stores approved or rejected on a proposed job. Approve also re-checks the note and URL rules. */
export function planDecide(i: {
  jobId: string;
  decision: "approved" | "rejected";
  job: ImageJobRow | null | undefined;
  jobError?: unknown;
  decisionRow?: { status?: unknown } | null;
  decisionError?: unknown;
}): DecidePlan | ImageRefusal {
  if (i.jobError) return imageRefusal("job_lookup_failed", String((i.jobError as { message?: unknown })?.message ?? i.jobError));
  if (!i.job) return imageRefusal("job_not_found");
  if (i.job.status !== "proposed") return imageRefusal("job_not_proposed", "status " + String(i.job.status));
  const target: "approved" | "dismissed" = i.decision === "approved" ? "approved" : "dismissed";
  if (i.decision === "approved") {
    if (noteAsksRecolorOrResize(i.job.note)) return imageRefusal("note_recolor_or_resize");
    if (noteHasBrandOrLogo(i.job.note)) return imageRefusal("note_brand_or_logo");
    const after = Array.isArray(i.job.after_urls) ? i.job.after_urls : null;
    if (!after || after.length === 0) return imageRefusal("after_urls_empty");
    if (after.length > IMAGE_SET_MAX_URLS) return imageRefusal("after_urls_over_24");
    if (!cleanUrls(after)) return imageRefusal("after_urls_invalid");
  }
  const existing = isUuid(i.job.decision_id) ? str(i.job.decision_id) : null;
  if (existing) {
    if (i.decisionError) return imageRefusal("decision_lookup_failed");
    const from = i.decisionRow?.status;
    if (from !== target && !canMove(from, target)) return imageRefusal("decision_log_failed", "cannot move " + String(from) + " -> " + target);
  }
  return {
    ok: true,
    jobId: i.jobId,
    decision: i.decision,
    decisionStatus: target,
    existingDecisionId: existing,
    needsInsert: !existing,
    sku: str(i.job.sku) || null,
  };
}

export function decideDecisionInsert(i: { jobId: string; sku: string | null; isTest?: boolean }) {
  return {
    actor: IMAGE_ACTOR,
    lever: IMAGE_LEVER,
    usage_class: "light" as const,
    status: "proposed" as const,
    sku: i.sku,
    platform: "ebay",
    proposal: "Image set job " + i.jobId + (i.sku ? " for " + i.sku : ""),
    rationale: "image_decide: staged image job awaiting Justin's approve/reject",
    dedupe_key: "image_job:" + i.jobId,
    is_test: i.isTest === true,
  };
}

// ---------------------------------------------------------------------------
// image_preview (DB-only)
// ---------------------------------------------------------------------------

export type PreviewProductRow = {
  id?: string | null;
  code?: string | null;
  ebay_sku?: string | null;
  catalog_image_url?: string | null;
  primary_image_url?: string | null;
  catalog_hover_url?: string | null;
};

/** Same order as buildImageUrlsFromProduct: catalog, primary, hover, then active gallery by position; slice 24. */
export function currentUrlsFromDb(product: PreviewProductRow, gallery: readonly { url?: unknown; is_active?: unknown; position?: unknown }[]): string[] {
  const out: string[] = [];
  const add = (u: unknown) => { if (typeof u === "string" && u.trim() && !out.includes(u.trim())) out.push(u.trim()); };
  add(product.catalog_image_url);
  add(product.primary_image_url);
  add(product.catalog_hover_url);
  const rows = [...gallery].filter((g) => g && g.is_active !== false).sort((a, b) => (Number(a.position) || 0) - (Number(b.position) || 0));
  for (const g of rows) add(g.url);
  return out.slice(0, IMAGE_SET_MAX_URLS);
}

export type PreviewPlan = { ok: true; jobId: string; sku: string; productId: string; beforeUrls: string[]; afterUrls: string[]; refusals: string[] };

/** DB-only: compute before_urls from product + gallery, run the truth rules for display. No eBay call. */
export function planImagePreview(i: {
  jobId: string;
  job: ImageJobRow | null | undefined;
  jobError?: unknown;
  guardLookup: { row?: ImageGuardRow | null; error?: unknown } | null | undefined;
  product: PreviewProductRow | null | undefined;
  productError?: unknown;
  gallery: readonly { url?: unknown; is_active?: unknown; position?: unknown }[] | null;
  galleryError?: unknown;
}): PreviewPlan | ImageRefusal {
  if (i.jobError) return imageRefusal("job_lookup_failed");
  if (!i.job) return imageRefusal("job_not_found");
  if (i.job.status !== "proposed" && i.job.status !== "approved") return imageRefusal("job_not_previewable", "status " + String(i.job.status));
  const guard = checkImageProductGuard(i.guardLookup);
  if (guard) return guard;
  if (i.productError) return imageRefusal("product_lookup_failed");
  if (!i.product) return imageRefusal("product_not_found");
  const sku = str(i.product.ebay_sku);
  if (!sku) return imageRefusal("no_ebay_sku");
  if (str(i.job.sku) && str(i.job.sku) !== sku) return imageRefusal("sku_mismatch", str(i.job.sku) + " vs " + sku);
  if (i.galleryError || !i.gallery) return imageRefusal("product_lookup_failed", "gallery unreadable");
  const beforeUrls = currentUrlsFromDb(i.product, i.gallery);
  const afterUrls = cleanUrls(i.job.after_urls) ?? [];
  const rules = checkImageJobRules({ afterUrls: i.job.after_urls, beforeUrls, note: i.job.note, ebayDoNotList: i.guardLookup?.row?.ebay_do_not_list });
  return { ok: true, jobId: str(i.job.id), sku, productId: str(i.product.id), beforeUrls, afterUrls, refusals: rules.refusals };
}

// ---------------------------------------------------------------------------
// image_confirm
// ---------------------------------------------------------------------------

export type ConfirmPlan = {
  ok: true;
  jobId: string;
  productId: string;
  sku: string;
  decisionId: string;
  afterUrls: string[];
  storedBeforeUrls: string[];
  windowDays: number;
  isTest: boolean;
};

/** Every pre-write check for image_confirm, in order. First refusal wins; nothing is written on refusal. */
export function evaluateImageConfirm(i: {
  jobId: string;
  job: ImageJobRow | null | undefined;
  jobError?: unknown;
  settings: unknown;
  settingsError?: unknown;
  gate: { ok: true } | { ok: false; code: string; reason: string };
  guardLookup: { row?: ImageGuardRow | null; error?: unknown } | null | undefined;
  productSku: string | null | undefined;
  originalUrls?: readonly string[] | null;
  experiment: PlanImageExperimentResult | null | undefined;
  decision: { status?: unknown } | null | undefined;
  decisionError?: unknown;
  isTest?: boolean;
}): ConfirmPlan | ImageRefusal {
  if (i.jobError) return imageRefusal("job_lookup_failed");
  if (!i.job) return imageRefusal("job_not_found");
  if (i.job.status !== "approved") return imageRefusal("job_not_approved", "status " + String(i.job.status));
  const settings = checkImageSettings(i.settings, i.settingsError);
  if (settings) return settings;
  if (!i.gate.ok) return imageRefusal("gate_refused", i.gate.code + ": " + i.gate.reason);
  const guard = checkImageProductGuard(i.guardLookup);
  if (guard) return guard;
  const sku = str(i.productSku);
  if (!sku) return imageRefusal("no_ebay_sku");
  if (str(i.job.sku) && str(i.job.sku) !== sku) return imageRefusal("sku_mismatch");
  const rules = checkImageJobRules({
    afterUrls: i.job.after_urls,
    beforeUrls: i.job.before_urls,
    originalUrls: i.originalUrls && i.originalUrls.length ? [...i.originalUrls] : undefined,
    note: i.job.note,
    ebayDoNotList: i.guardLookup?.row?.ebay_do_not_list,
    doNotListError: i.guardLookup?.error,
  });
  if (!rules.ok) return imageRefusal(rules.refusals[0], rules.refusals.join(","));
  if (!i.experiment) return imageRefusal("open_lookup_failed");
  if (!i.experiment.ok) return imageRefusal(i.experiment.reason, i.experiment.open_experiment_id ?? null);
  if (!isUuid(i.job.decision_id)) return imageRefusal("decision_missing");
  if (i.decisionError) return imageRefusal("decision_lookup_failed");
  if (!i.decision || i.decision.status !== "approved") return imageRefusal("decision_not_approved", "status " + String(i.decision?.status));
  return {
    ok: true,
    jobId: i.jobId,
    productId: str(i.job.product_id),
    sku,
    decisionId: str(i.job.decision_id),
    afterUrls: cleanUrls(i.job.after_urls) ?? [],
    storedBeforeUrls: cleanUrls(i.job.before_urls) ?? [],
    windowDays: i.experiment.payload.window_days,
    isTest: i.isTest === true,
  };
}

/** The set undo must restore: the live set read by get_item when it has URLs, else the stored preview set. */
export function resolveBeforeUrls(live: readonly string[], stored: readonly string[]): string[] {
  return live.length ? [...live] : [...stored];
}

/** Insert-only rows for brain_image_originals (upsert ignoreDuplicates on product_id,url). */
export function buildOriginalsRows(productId: string, sku: string, urls: readonly string[]): Array<{ product_id: string; sku: string; url: string; source: string }> {
  const seen: string[] = [];
  for (const u of urls) if (typeof u === "string" && u.trim() && !seen.includes(u.trim())) seen.push(u.trim());
  return seen.map((url) => ({ product_id: productId, sku, url, source: "listing" }));
}

export function buildImageActRow(i: {
  status: "applied" | "failed";
  productId: string;
  sku: string;
  decisionId: string | null;
  createdBy: string;
  error?: string | null;
  undoOf?: string | null;
}) {
  return {
    notification_id: null,
    act_type: IMAGE_ACT_TYPE,
    product_id: i.productId || null,
    variant_id: null,
    sku: i.sku,
    status: i.status,
    error: i.error ?? null,
    created_by: i.createdBy,
    decision_id: i.decisionId,
    lever: IMAGE_LEVER,
    undo_of: i.undoOf ?? null,
  };
}

/** Experiment proposal for brainExperiment.proposeExperiment: lever image, days only from windowFor('image'). */
export function buildImageExperimentInput(i: { sku: string; beforeUrls: readonly string[]; afterUrls: readonly string[]; decisionId: string; jobId: string; isTest?: boolean }) {
  const days = imageWindowDays();
  return {
    windowDays: days,
    input: {
      sku: i.sku,
      lever: IMAGE_LEVER,
      platform: "ebay",
      hypothesis: "An improved image set lifts profit (" + IMAGE_PROFIT_SOURCE + ") for " + i.sku + ".",
      change_text: "image set " + i.beforeUrls.length + " -> " + i.afterUrls.length + " URLs (job " + i.jobId + ")",
      before_patch: { imageUrls: [...i.beforeUrls] },
      after_patch: { imageUrls: [...i.afterUrls] },
      actor: IMAGE_ACTOR,
      rationale: "image_confirm decision " + i.decisionId + "; judged on " + IMAGE_PROFIT_SOURCE + ", not revenue",
      dedupe_key: "image_experiment:" + i.jobId,
      is_test: i.isTest === true,
    },
  };
}

/** Re-export so callers plan the open-experiment check through one module. */
export { planImageExperiment };

// ---------------------------------------------------------------------------
// image_undo (no away gate, no flag gate)
// ---------------------------------------------------------------------------

export type UndoActRow = {
  id?: string | null;
  act_type?: string | null;
  status?: string | null;
  sku?: string | null;
  product_id?: string | null;
  undo_of?: string | null;
  decision_id?: string | null;
};

export type UndoPlan = { ok: true; actLogId: string; jobId: string; sku: string; productId: string; decisionId: string | null; restoreUrls: string[]; appliedUrls: string[] };

export function evaluateImageUndo(i: {
  actLogId: string;
  actRow: UndoActRow | null | undefined;
  actRowError?: unknown;
  priorUndos: { rows: unknown[] | null; error?: unknown } | null | undefined;
  job: ImageJobRow | null | undefined;
  jobError?: unknown;
  guardLookup: { row?: ImageGuardRow | null; error?: unknown } | null | undefined;
}): UndoPlan | ImageRefusal {
  if (i.actRowError) return imageRefusal("act_lookup_failed");
  const a = i.actRow;
  if (!a) return imageRefusal("act_not_found");
  if (a.act_type !== IMAGE_ACT_TYPE) return imageRefusal("act_not_image");
  if (a.undo_of) return imageRefusal("act_is_undo");
  if (a.status === "undone") return imageRefusal("already_undone");
  if (a.status !== "applied") return imageRefusal("act_not_applied", "status " + String(a.status));
  if (!i.priorUndos || i.priorUndos.error || !Array.isArray(i.priorUndos.rows)) return imageRefusal("undo_lookup_failed");
  if (i.priorUndos.rows.length > 0) return imageRefusal("already_undone");
  if (i.jobError) return imageRefusal("job_lookup_failed");
  if (!i.job) return imageRefusal("job_not_found");
  // Grouped listings are never written (update_item_group is out of v1). Do-not-list is NOT re-checked here:
  // undo only restores the prior set and is never refused for flags, away mode, or a later do-not-list flip.
  if (i.guardLookup && !i.guardLookup.error && i.guardLookup.row && str(i.guardLookup.row.ebay_item_group_key)) {
    return imageRefusal("variation_group_not_supported");
  }
  const restore = cleanUrls(i.job.before_urls);
  if (!restore || restore.length === 0) return imageRefusal("before_urls_empty");
  if (restore.length > IMAGE_SET_MAX_URLS) return imageRefusal("after_urls_over_24");
  const sku = str(a.sku) || str(i.job.sku);
  if (!sku) return imageRefusal("no_ebay_sku");
  return {
    ok: true,
    actLogId: i.actLogId,
    jobId: str(i.job.id),
    sku,
    productId: str(a.product_id) || str(i.job.product_id),
    decisionId: isUuid(a.decision_id) ? str(a.decision_id) : null,
    restoreUrls: restore,
    appliedUrls: cleanUrls(i.job.after_urls) ?? [],
  };
}

export function undoDecisionInsert(i: { actLogId: string; sku: string; isTest?: boolean }) {
  return {
    actor: IMAGE_ACTOR,
    lever: IMAGE_LEVER,
    usage_class: "light" as const,
    status: "approved" as const,
    sku: i.sku,
    platform: "ebay",
    proposal: "Undo image set act " + i.actLogId + " on " + i.sku + " (restore before_urls)",
    rationale: "image_undo: Justin asked to restore the prior image set",
    dedupe_key: "image_undo:" + i.actLogId,
    is_test: i.isTest === true,
  };
}

// ---------------------------------------------------------------------------
// Keep or revert: profit only (v_order_summary_plus.profit_cents), never revenue
// ---------------------------------------------------------------------------

export type ImageOutcomeInput = {
  /** Sum of v_order_summary_plus.profit_cents for the SKU before the change (same window length). */
  profitBeforeCents: number | null | undefined;
  /** Same sum inside the experiment window after the change. */
  profitAfterCents: number | null | undefined;
  /** Ignored on purpose: revenue never decides keep or revert. */
  revenueBeforeCents?: unknown;
  revenueAfterCents?: unknown;
};

/** keep when profit did not drop, revert when it dropped, inconclusive when either side is unknown. */
export function judgeImageOutcome(i: ImageOutcomeInput): { outcome: "keep" | "revert" | "inconclusive"; source: string; delta_cents: number | null } {
  const b = i.profitBeforeCents, a = i.profitAfterCents;
  if (typeof b !== "number" || typeof a !== "number" || !Number.isFinite(b) || !Number.isFinite(a)) {
    return { outcome: "inconclusive", source: IMAGE_PROFIT_SOURCE, delta_cents: null };
  }
  const d = Math.round(a - b);
  return { outcome: d >= 0 ? "keep" : "revert", source: IMAGE_PROFIT_SOURCE, delta_cents: d };
}
