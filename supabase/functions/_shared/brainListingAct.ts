import { isKarryKrazeThemed, wrapLegacyDescriptionInTheme } from "./ebayDescriptionTheme.ts";
// KK Brain listing acts -- preview / confirm core (brain/14-listing-acts phase 7).
// Pure: no Deno, no URL imports, no node: imports, no eBay client, no network, no DB.
// brain-safe-act (modes listing_preview / listing_confirm) does the reads and writes and
// asks this module what to do. Every refusal is { ok:false, code, reason } with a
// non-empty plain-English reason. Every check FAILS CLOSED:
//   - preview never calls eBay; it only plans a previewed brain_act_log row and a
//     listing_draft bell (decision_id + idempotent dedupe_key);
//   - confirm re-reads do-not-list, needs brain_settings acts_enabled + the act-type
//     flag + daily cap (unreadable = refuse), refuses a second open experiment on the
//     SKU, and only then builds an update_item body with ONE text field + the live qty;
//   - image gaps are proposals only (no act row, no Apply); this module never builds
//     an image URL list and refuses any request that carries one;
//   - only get_item / update_item may be requested; end/delete actions are refused.

import {
  checkDenyWording,
  checkDoNotList,
  checkEbayAction,
  checkLever,
  guardListingAct,
  type GuardLookup,
  type GuardResult,
  type ListingLever,
} from "./brainListingGuard.ts";
import { buildListingDraft, cleanText, type DraftProductRow, type DraftVariantRow, EBAY_TITLE_MAX } from "./brainListingDraft.ts";
import { buildImageGap, type GapGalleryRow, type GapProductRow, type GapVariantRow, type ImageGap } from "./brainImageGap.ts";
import { canonicalLever, windowFor } from "./brainExperimentCore.ts";
import { buildProposalRow, canMove, type DecisionInsert } from "./brainLogCore.ts";

export const LISTING_ACT_TYPE = "ebay_listing_text";
export const LISTING_THEME = "listing_draft";
export const LISTING_MODES = ["listing_preview", "listing_confirm"] as const;
export const IMAGE_GAP_LEVER = "image_gap";
export const LISTING_ACTOR = "safe-act";
/** eBay inventory item description limit. */
export const EBAY_DESCRIPTION_MAX = 500000;
/** Experiment lever for every listing text lever (plan 07 canonicalLever). */
export const LISTING_EXPERIMENT_LEVER = "title";
export const OPEN_EXPERIMENT_STATUSES = ["proposed", "active"] as const;

export type ListingField = "title" | "description" | "aspects";
export const LEVER_FIELD: Readonly<Record<ListingLever, ListingField>> = Object.freeze({
  ebay_title: "title",
  ebay_description: "description",
  ebay_aspects: "aspects",
});

/** Request keys that would carry images. Any of them anywhere in the body = refuse. */
const IMAGE_KEYS = ["imageurls", "image_urls", "imageurl", "image_url", "images"];

export type ListingRefusal = { ok: false; code: string; reason: string; detail?: string };

export const REFUSAL_REASONS: Readonly<Record<string, string>> = Object.freeze({
  invalid_body: "Body must be a JSON object.",
  invalid_product_id: "product_id must be a products uuid.",
  invalid_notification_id: "notification_id must be a listing_draft bell uuid.",
  invalid_date: "Could not work out today's Eastern date for the bell key.",
  image_urls_not_allowed: "Listing acts never send images; image gaps are proposals only.",
  end_listing_not_allowed: "Listing acts never end, withdraw, or delete a listing.",
  ebay_action_forbidden: "That eBay action ends or deletes a listing; listing acts only use get_item and update_item.",
  ebay_action_not_allowed: "Listing acts only use get_item and update_item.",
  ebay_action_missing: "No eBay action was given.",
  lever_missing: "Pick one lever: ebay_title, ebay_description, or ebay_aspects.",
  lever_not_allowed: "Only ebay_title, ebay_description, or ebay_aspects can be changed.",
  lever_must_be_exactly_one: "Change exactly one lever per SKU.",
  do_not_list_lookup_missing: "The do-not-list check did not run, so nothing was changed.",
  do_not_list_lookup_error: "Could not read the do-not-list flag, so nothing was changed (fail closed).",
  product_not_found: "That product was not found.",
  do_not_list_code: "This product is on the eBay do-not-list (DO-NOT-LIST.md).",
  ebay_do_not_list: "This product is flagged ebay_do_not_list.",
  do_not_list_unknown: "The do-not-list flag is not explicitly false, so nothing was changed (fail closed).",
  variation_group_not_supported: "Variation-group listings are not supported in v1 (the group owns the title).",
  deny_list_wording: "The text has do-not-list wording (DO-NOT-LIST.md).",
  guard_input_missing: "The listing guard had no input, so nothing was changed.",
  guard_refused: "The listing guard refused this change.",
  no_ebay_sku: "This product has no eBay SKU, so there is no listing to change.",
  draft_refused: "No draft could be built for this lever.",
  empty_text: "The new text is empty.",
  title_too_long: "eBay titles are at most " + EBAY_TITLE_MAX + " characters.",
  description_too_long: "The description is over eBay's length limit.",
  aspects_invalid: "Aspects must be a JSON object of name -> list of values.",
  no_image_gap: "No image gap found in the KK DB columns, so nothing was written.",
  settings_unavailable: "Brain settings are unreadable, so every act is refused.",
  kill_switch_off: "The Brain kill switch is off (acts_enabled = false).",
  act_type_disabled: "Listing text acts are not enabled in brain_settings.",
  daily_cap_unconfigured: "No valid daily cap is set for listing text acts.",
  daily_cap_reached: "The daily cap for listing text acts is reached.",
  bell_lookup_failed: "Could not read the bell item, so nothing was changed.",
  bell_not_found: "That bell item no longer exists.",
  not_listing_draft: "That bell item is not a listing draft.",
  image_gap_propose_only: "Image gaps are proposals only and have no Apply.",
  bell_dismissed: "That listing draft was dismissed.",
  bell_already_acted: "That listing draft was already applied.",
  preview_lookup_failed: "Could not read the previewed act row, so nothing was changed.",
  preview_row_missing: "No previewed listing act was found for this bell; preview again.",
  preview_mismatch: "The previewed act row does not match this bell; preview again.",
  open_experiment_lookup_failed: "Could not check for an open experiment on this SKU, so nothing was changed (fail closed).",
  open_experiment: "This SKU already has an open experiment; one lever at a time.",
  decision_unavailable: "The decision row is missing or cannot move to approved, so nothing was changed.",
  get_item_failed: "Could not read the live eBay listing first, so nothing was written.",
  live_item_unreadable: "The live eBay listing had no product block, so nothing was written.",
  quantity_unreadable: "Could not read the live eBay quantity, so nothing was written (update_item would reset it).",
  no_change: "The live eBay text already equals the new text.",
  unsafe_update_body: "The update_item body was not exactly one text field plus quantity, so it was not sent.",
  experiment_lever_invalid: "The experiment lever is not the plan 07 title lever.",
  update_failed: "eBay did not accept the listing change.",
  // phase 8 listing_undo
  invalid_act_log_id: "act_log_id must be a brain_act_log uuid.",
  act_lookup_failed: "Could not read the act row, so nothing was changed.",
  act_not_found: "That act row does not exist.",
  not_listing_act: "Only listing text acts can be undone in listing_undo.",
  undo_of_undo: "That row is itself an undo; it cannot be undone.",
  already_undone: "This listing change was already undone.",
  not_applied: "Only applied listing changes can be undone.",
  act_date_unknown: "Could not read when this act ran, so nothing was changed.",
  undo_window_expired: "Listing changes can only be undone within 7 days.",
  nothing_to_restore: "The act has no saved before text, so undo cannot put anything back.",
  undo_lookup_failed: "Could not check for an earlier undo, so nothing was changed (fail closed).",
  live_text_unknown: "The live eBay text could not be read, so nothing was changed.",
  live_text_changed: "The live eBay text no longer matches what Brain wrote; undo by hand.",
});

/** Build a refusal. The reason is never empty. */
export function listingRefusal(code: string, reason?: string | null, detail?: string | null): ListingRefusal {
  const c = String(code || "refused").trim() || "refused";
  const r = (typeof reason === "string" && reason.trim()) ? reason.trim() : (REFUSAL_REASONS[c] ?? ("Refused: " + c + "."));
  const out: ListingRefusal = { ok: false, code: c, reason: r };
  if (detail) out.detail = String(detail);
  return out;
}

/** Guard reason "code[:detail]" -> refusal with a plain reason. Null when the guard passed. */
export function refusalFromGuard(g: GuardResult | null | undefined): ListingRefusal | null {
  if (!g) return listingRefusal("guard_input_missing");
  if (g.ok) return null;
  const raw = String(g.reason || "guard_refused");
  const code = raw.split(":")[0] || "guard_refused";
  const known = Object.prototype.hasOwnProperty.call(REFUSAL_REASONS, code);
  return listingRefusal(known ? code : "guard_refused", known ? REFUSAL_REASONS[code] : null, raw);
}

function hasImageKey(value: unknown, depth = 0): boolean {
  if (!value || typeof value !== "object" || depth > 6) return false;
  if (Array.isArray(value)) return value.some((v) => hasImageKey(v, depth + 1));
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (IMAGE_KEYS.includes(k.toLowerCase())) return true;
    if (hasImageKey(v, depth + 1)) return true;
  }
  return false;
}

/** Request-shape checks for both modes: no images, no end/delete action, one lever. */
export function checkListingRequest(body: unknown): ListingRefusal | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return listingRefusal("invalid_body");
  if (hasImageKey(body)) return listingRefusal("image_urls_not_allowed");
  const b = body as Record<string, unknown>;
  for (const key of ["action", "ebay_action"]) {
    if (b[key] === undefined || b[key] === null || b[key] === "") continue;
    const g = checkEbayAction(b[key]);
    if (!g.ok) {
      return g.reason.startsWith("ebay_action_forbidden")
        ? listingRefusal("end_listing_not_allowed", null, g.reason)
        : refusalFromGuard(g);
    }
  }
  if (Array.isArray(b.lever) && b.lever.length !== 1) return listingRefusal("lever_must_be_exactly_one");
  return null;
}

const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;

function normalizeAspects(raw: unknown): Record<string, string[]> | null {
  let v: unknown = raw;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Record<string, string[]> = {};
  for (const key of Object.keys(v as Record<string, unknown>).sort()) {
    const name = cleanText(key);
    if (!name) return null;
    const val = (v as Record<string, unknown>)[key];
    const list = Array.isArray(val) ? val : [val];
    const clean = list.map((x) => cleanText(typeof x === "number" ? String(x) : x)).filter(Boolean);
    if (!clean.length) return null;
    out[name] = clean;
  }
  return Object.keys(out).length ? out : null;
}

/** Canonical text for a lever, so before/after compare and store the same way. */
export function canonicalLeverText(lever: ListingLever, raw: unknown): string | null {
  if (lever === "ebay_aspects") {
    const a = normalizeAspects(raw);
    return a ? JSON.stringify(a) : null;
  }
  if (typeof raw !== "string") return null;
  return lever === "ebay_title" ? cleanText(raw) : raw.replace(/\r\n?/g, "\n").trim();
}

/** Justin's edited text (or the template) -> stored after_text, or a refusal. */
export function normalizeAfterText(lever: unknown, raw: unknown): { ok: true; text: string } | ListingRefusal {
  const lg = checkLever(lever);
  if (!lg.ok) return refusalFromGuard(lg) as ListingRefusal;
  const l = lever as ListingLever;
  let text: string;
  if (l === "ebay_title") {
    text = cleanText(raw);
    if (!text) return listingRefusal("empty_text");
    if (text.length > EBAY_TITLE_MAX) return listingRefusal("title_too_long");
  } else if (l === "ebay_description") {
    if (typeof raw !== "string") return listingRefusal("empty_text");
    // 2026-12-23: descriptions are stored in the Karry Kraze theme. Tags are kept only for our own themed
    // HTML (marker data-kk-theme); plain or other HTML is flattened to text as before, then wrapped.
    const keepTheme = isKarryKrazeThemed(raw);
    text = raw
      .replace(/\r\n?/g, "\n")
      .replace(/<\s*(script|style|iframe|object|embed)[\s\S]*?<\s*\/\s*\1\s*>/gi, " ")
      .replace(URL_RE, " ")
      .replace(keepTheme ? /[\u0000-\u0008\u000b-\u001f\u007f]/g : /[\u0000-\u0008\u000b-\u001f\u007f<>]/g, " ")
      .replace(/[ \t]+/g, " ")
      .trim();
    if (keepTheme) text = text.replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    if (text && !keepTheme) text = wrapLegacyDescriptionInTheme(text, { storeUrl: null });
    if (!text) return listingRefusal("empty_text");
    if (text.length > EBAY_DESCRIPTION_MAX) return listingRefusal("description_too_long");
  } else {
    const a = normalizeAspects(raw);
    if (!a) return listingRefusal("aspects_invalid");
    text = JSON.stringify(a);
  }
  const deny = refusalFromGuard(checkDenyWording(text));
  if (deny) return deny;
  return { ok: true, text };
}

/** FNV-1a 32-bit hex. Same text -> same key, so a repeat preview is idempotent. */
export function textFingerprint(text: unknown): string {
  const s = String(text ?? "");
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function keyPrefix(etDate: string, isTest: boolean): string {
  if (!DATE_RE.test(String(etDate))) throw new Error("brain_listing_act: etDate must be YYYY-MM-DD");
  return etDate + (isTest ? "-smoke" : "") + ":";
}

function keySku(sku: string): string {
  return String(sku).trim().replace(/[^A-Za-z0-9_-]+/g, "_");
}

export function listingItemId(sku: string, lever: string, afterText: string): string {
  return "listing-draft-" + lever + "-" + keySku(sku) + "-" + textFingerprint(afterText);
}

export function listingDraftDedupeKey(i: { etDate: string; sku: string; lever: string; afterText: string; isTest?: boolean }): string {
  return keyPrefix(i.etDate, i.isTest === true) + listingItemId(i.sku, i.lever, i.afterText);
}

export function imageGapItemId(sku: string): string {
  return "listing-image-gap-" + keySku(sku);
}

export function imageGapDedupeKey(i: { etDate: string; sku: string; isTest?: boolean }): string {
  return keyPrefix(i.etDate, i.isTest === true) + imageGapItemId(i.sku);
}

/** Seatbelt gate result as brain-safe-act's loadActGate returns it. */
export type GateLike = { ok: true; cap?: unknown } | { ok: false; code: string; reason: string };

function refusalFromGate(gate: GateLike | null | undefined): ListingRefusal | null {
  if (!gate) return listingRefusal("settings_unavailable");
  if (gate.ok === true) return null;
  return listingRefusal(gate.code || "settings_unavailable", gate.reason);
}

export type BellRow = {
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

export type PreviewActRow = {
  act_type: string;
  status: "previewed";
  product_id: string | null;
  sku: string;
  lever: ListingLever;
  before_text: null;
  after_text: string;
};

export type TextPreviewPlan = {
  ok: true;
  kind: "text";
  lever: ListingLever;
  field: ListingField;
  sku: string;
  productId: string | null;
  afterText: string;
  draftSource: "template" | "owner_edit";
  draftReason: string;
  dedupeKey: string;
  bell: BellRow;
  decision: DecisionInsert;
  actRow: PreviewActRow;
};

export type ImageGapPlan = {
  ok: true;
  kind: "image_gap";
  sku: string;
  productId: string | null;
  dedupeKey: string;
  gaps: ImageGap[];
  bell: BellRow;
  decision: DecisionInsert;
  /** Image gaps are proposals only: never an act row. */
  actRow: null;
};

export type PreviewProduct = DraftProductRow & { id?: string | null };

export type TextPreviewInput = {
  requestBody?: unknown;
  lever: unknown;
  guardLookup: GuardLookup | null | undefined;
  gate: GateLike | null | undefined;
  product: PreviewProduct | null | undefined;
  variants?: DraftVariantRow[] | null;
  /** Justin's edited text; when absent the template draft is used. */
  afterText?: unknown;
  etDate: string;
  isTest?: boolean;
};

function preview(text: string, max = 160): string {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > max ? one.slice(0, max - 3) + "..." : one;
}

function skuOf(product: { ebay_sku?: string | null } | null | undefined): string {
  return typeof product?.ebay_sku === "string" ? product.ebay_sku.trim() : "";
}

/**
 * Plan a DB-only text preview: one previewed act row + one listing_draft bell + its
 * proposed decision (same dedupe_key). Never touches eBay. before_text stays null:
 * the live text is only on eBay and is read by get_item inside confirm.
 */
export function planTextPreview(input: TextPreviewInput): TextPreviewPlan | ListingRefusal {
  if (!input) return listingRefusal("invalid_body");
  const req = checkListingRequest(input.requestBody ?? {});
  if (req) return req;
  const leverIn = Array.isArray(input.lever) ? input.lever[0] : input.lever;
  const lg = refusalFromGuard(checkLever(input.lever));
  if (lg) return lg;
  const lever = leverIn as ListingLever;
  const g = refusalFromGuard(guardListingAct({ lookup: input.guardLookup, lever, ebayAction: "update_item" }));
  if (g) return g;
  const gate = refusalFromGate(input.gate);
  if (gate) return gate;
  const product = input.product;
  if (!product) return listingRefusal("product_not_found");
  const sku = skuOf(product);
  if (!sku) return listingRefusal("no_ebay_sku");

  let afterRaw: unknown;
  let draftSource: "template" | "owner_edit";
  let draftReason: string;
  if (input.afterText !== undefined && input.afterText !== null && input.afterText !== "") {
    afterRaw = input.afterText;
    draftSource = "owner_edit";
    draftReason = "owner-edited " + LEVER_FIELD[lever];
  } else {
    const d = buildListingDraft({ product, lever, variants: input.variants ?? [] });
    if (!d.after) return listingRefusal("draft_refused", null, d.reason);
    afterRaw = lever === "ebay_aspects" ? JSON.parse(d.after) : d.after;
    draftSource = "template";
    draftReason = d.reason;
  }
  const norm = normalizeAfterText(lever, afterRaw);
  if (!norm.ok) return norm;
  const afterText = norm.text;
  const wording = refusalFromGuard(guardListingAct({ lookup: input.guardLookup, lever, ebayAction: "update_item", value: afterText }));
  if (wording) return wording;

  const isTest = input.isTest === true;
  let dedupeKey: string;
  try {
    dedupeKey = listingDraftDedupeKey({ etDate: input.etDate, sku, lever, afterText, isTest });
  } catch {
    return listingRefusal("invalid_date");
  }
  const field = LEVER_FIELD[lever];
  const productId = typeof product.id === "string" && product.id ? product.id : null;
  const bell: BellRow = {
    dedupe_key: dedupeKey,
    theme: LISTING_THEME,
    severity: "action",
    sku,
    title: "Listing draft: new eBay " + field + " for " + sku,
    detail: "Current eBay " + field + ": shown after Review change. New: " + preview(afterText),
    propose: "Confirm to change only the eBay " + field + " on " + sku + ". Undo puts the old text back.",
    payload: {
      kind: "text",
      item_id: listingItemId(sku, lever, afterText),
      act_type: LISTING_ACT_TYPE,
      lever,
      field,
      product_id: productId,
      before_text: null,
      after_text: afterText,
      draft_source: draftSource,
      draft_reason: draftReason,
      propose_only: false,
      is_test: isTest,
    },
    created_for_date: input.etDate,
  };
  const decision = buildProposalRow(bell, LISTING_ACTOR);
  const actRow: PreviewActRow = {
    act_type: LISTING_ACT_TYPE,
    status: "previewed",
    product_id: productId,
    sku,
    lever,
    before_text: null,
    after_text: afterText,
  };
  return { ok: true, kind: "text", lever, field, sku, productId, afterText, draftSource, draftReason, dedupeKey, bell, decision, actRow };
}

export type ImageGapPreviewInput = {
  requestBody?: unknown;
  guardLookup: GuardLookup | null | undefined;
  product: (GapProductRow & { id?: string | null }) | null | undefined;
  variants?: GapVariantRow[] | null;
  gallery?: GapGalleryRow[] | null;
  galleryImageCount?: number | null;
  etDate: string;
  isTest?: boolean;
};

/** Image-gap path: a propose-only bell + proposed decision. No act row, no Apply, no URLs. */
export function planImageGapPreview(input: ImageGapPreviewInput): ImageGapPlan | ListingRefusal {
  if (!input) return listingRefusal("invalid_body");
  const req = checkListingRequest(input.requestBody ?? {});
  if (req) return req;
  const dnl = refusalFromGuard(checkDoNotList(input.guardLookup));
  if (dnl) return dnl;
  const product = input.product;
  if (!product) return listingRefusal("product_not_found");
  const gap = buildImageGap({
    product,
    variants: input.variants ?? [],
    gallery: input.gallery,
    galleryImageCount: input.galleryImageCount,
  });
  const sku = gap.sku ?? "";
  if (!sku) return listingRefusal("no_ebay_sku");
  if (!gap.gaps.length) return listingRefusal("no_image_gap");
  const isTest = input.isTest === true;
  let dedupeKey: string;
  try {
    dedupeKey = imageGapDedupeKey({ etDate: input.etDate, sku, isTest });
  } catch {
    return listingRefusal("invalid_date");
  }
  const productId = typeof product.id === "string" && product.id ? product.id : null;
  const bell: BellRow = {
    dedupe_key: dedupeKey,
    theme: LISTING_THEME,
    severity: "info",
    sku,
    title: "Image gap on " + sku + " (proposal only)",
    detail: gap.reason + ". " + gap.gaps.map((x) => x.code + (x.sku ? " (" + x.sku + ")" : "")).join(", "),
    propose: "Add the missing images by hand when the creative decision is made. No Apply.",
    payload: {
      kind: "image_gap",
      item_id: imageGapItemId(sku),
      act_type: null,
      product_id: productId,
      propose_only: true,
      apply: false,
      gaps: gap.gaps,
      notes: gap.notes,
      is_test: isTest,
    },
    created_for_date: input.etDate,
  };
  const decision = buildProposalRow(bell, LISTING_ACTOR);
  return { ok: true, kind: "image_gap", sku, productId, dedupeKey, gaps: gap.gaps, bell, decision, actRow: null };
}

export type ConfirmBell = {
  id?: string | null;
  theme?: string | null;
  sku?: string | null;
  dismissed_at?: string | null;
  acted_at?: string | null;
  decision_id?: string | null;
  payload?: Record<string, unknown> | null;
} | null;

export type ConfirmActRow = {
  id?: string | null;
  act_type?: string | null;
  status?: string | null;
  lever?: string | null;
  sku?: string | null;
  product_id?: string | null;
  after_text?: string | null;
} | null;

export type ConfirmInput = {
  requestBody?: unknown;
  bell: ConfirmBell | undefined;
  bellError?: unknown;
  actRow: ConfirmActRow | undefined;
  actRowError?: unknown;
  guardLookup: GuardLookup | null | undefined;
  gate: GateLike | null | undefined;
  /** brain_experiments open rows on the SKU (proposed/active, non-test). null = not read. */
  openExperiments: { rows?: Array<{ id?: string | null }> | null; error?: unknown } | null | undefined;
  decision: { status?: unknown; error?: unknown } | null | undefined;
};

export type ConfirmPlan = {
  ok: true;
  lever: ListingLever;
  field: ListingField;
  sku: string;
  productId: string;
  afterText: string;
  decisionId: string;
  decisionStatus: string;
  needsApprove: boolean;
  actRowId: string | null;
  isTest: boolean;
};

/**
 * Every pre-eBay confirm check, in order. First refusal wins. Unreadable anything = refuse.
 * Order: request -> bell -> previewed act row -> do-not-list/guard (re-read) -> settings gate
 * (acts_enabled, act-type flag, daily cap) -> one open experiment per SKU -> decision.
 */
export function evaluateListingConfirm(input: ConfirmInput): ConfirmPlan | ListingRefusal {
  if (!input) return listingRefusal("invalid_body");
  const req = checkListingRequest(input.requestBody ?? {});
  if (req) return req;

  if (input.bellError) return listingRefusal("bell_lookup_failed", null, String((input.bellError as { message?: unknown })?.message ?? input.bellError));
  const bell = input.bell;
  if (!bell) return listingRefusal("bell_not_found");
  if (bell.theme !== LISTING_THEME) return listingRefusal("not_listing_draft");
  const payload = bell.payload && typeof bell.payload === "object" ? bell.payload : {};
  if (payload.kind === "image_gap" || payload.propose_only === true) return listingRefusal("image_gap_propose_only");
  if (bell.dismissed_at) return listingRefusal("bell_dismissed");
  if (bell.acted_at) return listingRefusal("bell_already_acted");
  const decisionId = typeof bell.decision_id === "string" ? bell.decision_id.trim() : "";
  if (!decisionId) return listingRefusal("decision_unavailable", "This listing draft has no decision row, so nothing was changed.");

  if (input.actRowError) return listingRefusal("preview_lookup_failed", null, String((input.actRowError as { message?: unknown })?.message ?? input.actRowError));
  const act = input.actRow;
  if (!act || act.status !== "previewed" || act.act_type !== LISTING_ACT_TYPE) return listingRefusal("preview_row_missing");
  const lg = refusalFromGuard(checkLever(act.lever));
  if (lg) return lg;
  const lever = act.lever as ListingLever;
  const afterText = typeof act.after_text === "string" ? act.after_text : "";
  if (!afterText.trim()) return listingRefusal("empty_text");
  const sku = typeof act.sku === "string" ? act.sku.trim() : "";
  if (!sku) return listingRefusal("no_ebay_sku");
  if (bell.sku && String(bell.sku).trim() !== sku) return listingRefusal("preview_mismatch");
  if (payload.lever && payload.lever !== lever) return listingRefusal("preview_mismatch");
  const productId = typeof act.product_id === "string" ? act.product_id : "";
  if (!productId) return listingRefusal("product_not_found");

  const guard = refusalFromGuard(guardListingAct({ lookup: input.guardLookup, lever, ebayAction: "update_item", value: afterText }));
  if (guard) return guard;
  const rowId = input.guardLookup?.row?.id;
  if (rowId && rowId !== productId) return listingRefusal("preview_mismatch");

  const gate = refusalFromGate(input.gate);
  if (gate) return gate;

  const open = input.openExperiments;
  if (!open || open.error || !Array.isArray(open.rows)) return listingRefusal("open_experiment_lookup_failed");
  if (open.rows.length > 0) return listingRefusal("open_experiment", null, String(open.rows[0]?.id ?? ""));

  const d = input.decision;
  if (!d || d.error) return listingRefusal("decision_unavailable", "Could not read the decision row, so nothing was changed.");
  const status = typeof d.status === "string" ? d.status : "";
  if (status !== "approved" && !canMove(status, "approved")) {
    return listingRefusal("decision_unavailable", "The decision is " + (status || "missing") + ", not approvable; nothing was changed.");
  }
  return {
    ok: true,
    lever,
    field: LEVER_FIELD[lever],
    sku,
    productId,
    afterText,
    decisionId,
    decisionStatus: status,
    needsApprove: status !== "approved",
    actRowId: typeof act.id === "string" ? act.id : null,
    isTest: payload.is_test === true,
  };
}

/** ebay-manage-listing get_item response -> live before text + live qty, or a refusal. */
export function readLiveListing(
  resp: unknown,
  lever: ListingLever,
): { ok: true; beforeText: string | null; quantity: number } | ListingRefusal {
  const r = resp as { success?: unknown; item?: unknown; error?: unknown } | null;
  if (!r || r.success !== true || !r.item || typeof r.item !== "object") {
    return listingRefusal("get_item_failed", null, r && r.error ? String(r.error) : "no item");
  }
  const item = r.item as Record<string, unknown>;
  const product = item.product;
  if (!product || typeof product !== "object" || Array.isArray(product)) return listingRefusal("live_item_unreadable");
  const avail = item.availability as Record<string, unknown> | undefined;
  const ship = avail && typeof avail === "object" ? (avail.shipToLocationAvailability as Record<string, unknown> | undefined) : undefined;
  const q = ship && typeof ship === "object" ? Number(ship.quantity) : NaN;
  if (!Number.isInteger(q) || q < 0) return listingRefusal("quantity_unreadable");
  let raw = (product as Record<string, unknown>)[LEVER_FIELD[lever]];
  // Single-SKU listings can carry the buyer-facing HTML on offer.listingDescription (ebay-manage-listing
  // get_item returns it as listingDescription). Prefer it so optimizers and rollback snapshots see it.
  if (lever === "ebay_description") {
    const offerDesc = (r as Record<string, unknown>).listingDescription;
    if (typeof offerDesc === "string" && offerDesc.trim() !== "") raw = offerDesc;
  }
  const beforeText = raw === undefined || raw === null ? null : canonicalLeverText(lever, raw);
  return { ok: true, beforeText, quantity: q };
}

/** True when the live text already equals the new text (no write needed). */
export function isNoChange(lever: ListingLever, beforeText: string | null, afterText: string): boolean {
  if (beforeText === null) return false;
  return canonicalLeverText(lever, beforeText) === canonicalLeverText(lever, afterText);
}

export type UpdateItemBody = {
  action: "update_item";
  sku: string;
  product: Record<string, unknown>;
};

/**
 * Last check before the one live write: exactly { action:"update_item", sku, product },
 * product = exactly one text field + quantity, no image key anywhere.
 */
export function assertSafeUpdateBody(body: unknown): ListingRefusal | null {
  if (!body || typeof body !== "object") return listingRefusal("unsafe_update_body");
  const b = body as Record<string, unknown>;
  const keys = Object.keys(b).sort();
  if (keys.join(",") !== "action,product,sku") return listingRefusal("unsafe_update_body", null, "keys " + keys.join(","));
  const act = checkEbayAction(b.action);
  if (!act.ok || b.action !== "update_item") return listingRefusal("unsafe_update_body", null, "action " + String(b.action));
  if (typeof b.sku !== "string" || !b.sku.trim()) return listingRefusal("unsafe_update_body", null, "sku");
  if (hasImageKey(b)) return listingRefusal("image_urls_not_allowed");
  const p = b.product as Record<string, unknown> | null;
  if (!p || typeof p !== "object" || Array.isArray(p)) return listingRefusal("unsafe_update_body", null, "product");
  const pk = Object.keys(p);
  const textKeys = pk.filter((k) => k !== "quantity");
  if (!pk.includes("quantity") || textKeys.length !== 1 || !(["title", "description", "aspects"] as string[]).includes(textKeys[0])) {
    return listingRefusal("unsafe_update_body", null, "product keys " + pk.join(","));
  }
  if (!Number.isInteger(p.quantity) || (p.quantity as number) < 0) return listingRefusal("quantity_unreadable");
  return null;
}

/** The one update_item body: one changed text field + the live quantity from get_item. */
export function buildUpdateItemBody(i: { sku: string; lever: ListingLever; afterText: string; quantity: number }): { ok: true; body: UpdateItemBody } | ListingRefusal {
  const lg = refusalFromGuard(checkLever(i?.lever));
  if (lg) return lg;
  const field = LEVER_FIELD[i.lever];
  let value: unknown = i.afterText;
  if (i.lever === "ebay_aspects") {
    const a = normalizeAspects(i.afterText);
    if (!a) return listingRefusal("aspects_invalid");
    value = a;
  } else if (typeof value !== "string" || !value.trim()) {
    return listingRefusal("empty_text");
  }
  const body: UpdateItemBody = {
    action: "update_item",
    sku: String(i.sku ?? "").trim(),
    product: { [field]: value, quantity: i.quantity },
  };
  const bad = assertSafeUpdateBody(body);
  if (bad) return bad;
  return { ok: true, body };
}

/** brain_act_log row for a confirm outcome (applied or failed). */
export function buildConfirmActRow(i: {
  status: "applied" | "failed";
  plan: Pick<ConfirmPlan, "lever" | "sku" | "productId" | "afterText" | "decisionId">;
  beforeText: string | null;
  notificationId: string | null;
  createdBy: string;
  error?: string | null;
}): Record<string, unknown> {
  return {
    notification_id: i.notificationId,
    act_type: LISTING_ACT_TYPE,
    product_id: i.plan.productId,
    sku: i.plan.sku,
    lever: i.plan.lever,
    before_text: i.beforeText,
    after_text: i.plan.afterText,
    status: i.status,
    error: i.status === "failed" ? (i.error || "update_failed") : null,
    created_by: i.createdBy,
    decision_id: i.plan.decisionId,
  };
}

/** proposeExperiment input: canonicalLever title, window from windowFor('title') only. */
export function buildExperimentPlan(i: {
  sku: string;
  lever: ListingLever;
  beforeText: string | null;
  afterText: string;
  decisionId: string;
  isTest?: boolean;
}): { ok: true; input: Record<string, unknown>; windowDays: number } | ListingRefusal {
  const canon = canonicalLever(i.lever);
  if (canon !== LISTING_EXPERIMENT_LEVER) return listingRefusal("experiment_lever_invalid");
  const days = windowFor(LISTING_EXPERIMENT_LEVER);
  if (typeof days !== "number" || !(days > 0)) return listingRefusal("experiment_lever_invalid", "windowFor('title') returned no window.");
  const field = LEVER_FIELD[i.lever];
  return {
    ok: true,
    windowDays: days,
    input: {
      sku: i.sku,
      lever: canon,
      platform: "ebay",
      hypothesis: "A clearer eBay " + field + " lifts sales on " + i.sku,
      change_text: field + ": " + preview(i.afterText, 200),
      before_patch: { [i.lever]: i.beforeText },
      after_patch: { [i.lever]: i.afterText },
      actor: LISTING_ACTOR,
      rationale: "listing_confirm on decision " + i.decisionId,
      dedupe_key: "experiment:listing:" + i.decisionId,
      is_test: i.isTest === true,
      window_days: days,
      policy_flags: { source: "listing_confirm", listing_lever: i.lever, decision_id: i.decisionId },
    },
  };
}
// ---------------------------------------------------------------------------
// Phase 8: listing_undo (brain/14-listing-acts). Pure rules; brain-safe-act does the reads/writes.
// Undo puts the saved before_text back with update_item (one text field + live qty). It never ends
// a listing. Allowed only for an applied, non-undo ebay_listing_text act under 7 days whose live text
// still equals after_text, while the SKU is still not do-not-list and settings + cap still allow it.
// ---------------------------------------------------------------------------

export const LISTING_UNDO_MODE = "listing_undo";
export const LISTING_UNDO_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;


export type UndoActRow = {
  id?: string | null;
  notification_id?: string | null;
  act_type?: string | null;
  status?: string | null;
  lever?: string | null;
  sku?: string | null;
  product_id?: string | null;
  before_text?: string | null;
  after_text?: string | null;
  undo_of?: string | null;
  created_at?: string | null;
  decision_id?: string | null;
} | null;

export type UndoInput = {
  requestBody?: unknown;
  actRow: UndoActRow | undefined;
  actRowError?: unknown;
  /** brain_act_log rows with undo_of = this act and status applied. null = not read. */
  priorUndos: { rows?: Array<{ id?: string | null }> | null; error?: unknown } | null | undefined;
  guardLookup: GuardLookup | null | undefined;
  gate: GateLike | null | undefined;
  now?: Date;
};

export type UndoPlan = {
  ok: true;
  actLogId: string;
  notificationId: string | null;
  lever: ListingLever;
  field: ListingField;
  sku: string;
  productId: string;
  /** Text Brain wrote (must still be live). */
  appliedText: string;
  /** Text to put back. */
  restoreText: string;
  decisionId: string | null;
};

function errDetail(e: unknown): string {
  return String((e as { message?: unknown })?.message ?? e);
}

/**
 * Every pre-eBay undo check, in order. First refusal wins. Unreadable anything = refuse.
 * Order: request -> act row (type, not an undo, applied, < 7 days, texts) -> no earlier undo ->
 * do-not-list/guard (re-read, restore text wording) -> settings gate (acts_enabled, flag, cap).
 */
export function evaluateListingUndo(input: UndoInput): UndoPlan | ListingRefusal {
  if (!input) return listingRefusal("invalid_body");
  const req = checkListingRequest(input.requestBody ?? {});
  if (req) return req;

  if (input.actRowError) return listingRefusal("act_lookup_failed", null, errDetail(input.actRowError));
  const act = input.actRow;
  if (!act || typeof act.id !== "string" || !act.id) return listingRefusal("act_not_found");
  if (act.act_type !== LISTING_ACT_TYPE) return listingRefusal("not_listing_act", null, String(act.act_type ?? ""));
  if (act.undo_of) return listingRefusal("undo_of_undo");
  if (act.status === "undone") return listingRefusal("already_undone");
  if (act.status !== "applied") return listingRefusal("not_applied", null, String(act.status ?? ""));

  const createdMs = Date.parse(String(act.created_at ?? ""));
  if (!Number.isFinite(createdMs)) return listingRefusal("act_date_unknown");
  const nowMs = (input.now ?? new Date()).getTime();
  if (nowMs - createdMs >= LISTING_UNDO_WINDOW_MS) return listingRefusal("undo_window_expired");

  const lg = refusalFromGuard(checkLever(act.lever));
  if (lg) return lg;
  const lever = act.lever as ListingLever;
  const appliedText = typeof act.after_text === "string" ? act.after_text : "";
  if (!appliedText.trim()) return listingRefusal("empty_text");
  const restoreText = typeof act.before_text === "string" ? act.before_text : "";
  if (!restoreText.trim()) return listingRefusal("nothing_to_restore");
  if (canonicalLeverText(lever, restoreText) === null) return listingRefusal("nothing_to_restore", null, "before_text unreadable");
  const sku = typeof act.sku === "string" ? act.sku.trim() : "";
  if (!sku) return listingRefusal("no_ebay_sku");
  const productId = typeof act.product_id === "string" ? act.product_id : "";
  if (!productId) return listingRefusal("product_not_found");

  const prior = input.priorUndos;
  if (!prior || prior.error || !Array.isArray(prior.rows)) return listingRefusal("undo_lookup_failed");
  if (prior.rows.length > 0) return listingRefusal("already_undone", null, String(prior.rows[0]?.id ?? ""));

  const guard = refusalFromGuard(guardListingAct({ lookup: input.guardLookup, lever, ebayAction: "update_item", value: restoreText }));
  if (guard) return guard;
  const rowId = input.guardLookup?.row?.id;
  if (rowId && rowId !== productId) return listingRefusal("preview_mismatch");

  const gate = refusalFromGate(input.gate);
  if (gate) return gate;

  return {
    ok: true,
    actLogId: act.id,
    notificationId: typeof act.notification_id === "string" && act.notification_id ? act.notification_id : null,
    lever,
    field: LEVER_FIELD[lever],
    sku,
    productId,
    appliedText,
    restoreText,
    decisionId: typeof act.decision_id === "string" && act.decision_id ? act.decision_id : null,
  };
}

/** Live text (from readLiveListing) must still equal what Brain wrote; else refuse. */
export function checkLiveMatchesApplied(lever: ListingLever, liveText: string | null, appliedText: string): ListingRefusal | null {
  if (liveText === null || liveText === undefined) return listingRefusal("live_text_unknown");
  const live = canonicalLeverText(lever, liveText);
  const applied = canonicalLeverText(lever, appliedText);
  if (live === null || applied === null) return listingRefusal("live_text_unknown");
  if (live !== applied) return listingRefusal("live_text_changed");
  return null;
}

/** New brain_act_log row for an undo outcome: undo_of = original, before = live (applied) text, after = restored text. */
export function buildUndoActRow(i: {
  status: "applied" | "failed";
  plan: Pick<UndoPlan, "actLogId" | "notificationId" | "lever" | "sku" | "productId" | "appliedText" | "restoreText" | "decisionId">;
  liveText: string | null;
  createdBy: string;
  error?: string | null;
}): Record<string, unknown> {
  return {
    notification_id: i.plan.notificationId,
    act_type: LISTING_ACT_TYPE,
    product_id: i.plan.productId,
    sku: i.plan.sku,
    lever: i.plan.lever,
    before_text: i.liveText,
    after_text: i.status === "applied" ? i.plan.restoreText : i.liveText,
    status: i.status,
    undo_of: i.plan.actLogId,
    error: i.status === "failed" ? (i.error || "undo_failed") : null,
    created_by: i.createdBy,
    decision_id: i.plan.decisionId,
  };
}
