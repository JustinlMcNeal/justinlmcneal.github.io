// KK Brain bundles engine -- new 2-pack create confirm core (brain/15-bundles-engine phase 7).
// Pure: no Deno, no URL imports, no node: imports, no eBay client, no network, no DB.
// brain-safe-act mode bundle_confirm_create does the reads and writes and asks this module what to do.
// Every refusal is { ok:false, code, reason } with a non-empty plain-English reason. Every check FAILS CLOSED:
//   - the bell must be a bundle_draft of kind new_pack (lever new_bundle) that is not dismissed / acted;
//   - the pack shell (<single code>B, e.g. KK-0042B) must already exist in products with ONE variant and
//     active inventory_bundle_rules (rule_type virtual_bundle) that make it exactly 2 x the drafted single.
//     Locked packs KK-0016B / KK-0017B / KK-0059B and any shell that is already listed are refused
//     (never repriced or relisted);
//   - do-not-list is re-read for the shell AND every component (clear only when ebay_do_not_list === false;
//     a lookup error or a missing row refuses);
//   - brain_settings acts_enabled + act_type_enabled.ebay_bundle_create + daily_caps.ebay_bundle_create
//     (unreadable = refuse, no hard-coded cap), one open experiment per SKU, an approvable decision;
//   - quantity is ONLY get_channel_sync_available_qty for the pack variant: null, an error, NaN or <= 0
//     refuses. Raw stock is never pushed.
// Then, in order and only then: create_item -> create_offer -> publish. Those three are the ONLY
// ebay-manage-listing actions this module names (checkBundleCreateEbayAction). A failed step stops the chain
// and is logged; nothing is rolled back.
//
// NO UNDO (README "Phase 7 notes"): no_undo: create is not reversed by ending the listing. There is no
// end / take-down path for a create, and an undo request on an ebay_bundle_create act row refuses no_undo.
// The act row's error field carries NO_UNDO_NOTE on every create row (applied or failed).
// Lever: the act row and the decision use "new_bundle" (NEW_BUNDLE_LEVER). new_bundle is not a plan 07
// experiment lever, so a create opens no experiment and never names a window length.

import { BUNDLE_DRAFT_THEME, LOCKED_PACK_CODES, NEW_BUNDLE_LEVER } from "./brainBundleDraft.ts";
import { canMove } from "./brainLogCore.ts";

export const BUNDLE_CREATE_ACT_TYPE = "ebay_bundle_create";
export const BUNDLE_CREATE_MODE = "bundle_confirm_create";
/** Decision + act-row lever for a new pack (plan README locks: a create writes lever new_bundle). */
export const BUNDLE_CREATE_LEVER = NEW_BUNDLE_LEVER;
/** The ONLY ebay-manage-listing actions bundle_confirm_create may call, in this order. */
export const BUNDLE_CREATE_EBAY_ACTIONS = ["create_item", "create_offer", "publish"] as const;
export type BundleCreateEbayAction = (typeof BUNDLE_CREATE_EBAY_ACTIONS)[number];
/** Channel qty source (the only one). */
export const BUNDLE_CREATE_QTY_RPC = "get_channel_sync_available_qty";
/** The no-undo note written on every ebay_bundle_create act row. */
export const NO_UNDO_NOTE = "no_undo: create is not reversed by ending the listing";
export const BUNDLE_CREATE_OPEN_EXPERIMENT_STATUSES = ["proposed", "active"] as const;
export const PACK_CODE_SUFFIX = "B";
export const PACK_SIZE = 2;
/** eBay title limit (characters). */
export const EBAY_TITLE_MAX = 80;

export type CreateRefusal = { ok: false; code: string; reason: string; detail?: string };

export const CREATE_REFUSAL_REASONS: Readonly<Record<string, string>> = Object.freeze({
  invalid_body: "Body must be a JSON object.",
  invalid_notification_id: "notification_id must be a bundle_draft bell uuid.",
  ebay_action_not_allowed: "bundle_confirm_create only uses create_item, create_offer and publish.",
  bell_lookup_failed: "Could not read the bundle_draft bell, so nothing was created.",
  bell_not_found: "That bundle_draft bell no longer exists.",
  not_bundle_draft: "Only bundle_draft bell items can be confirmed here.",
  not_create_draft: "This bundle draft is not a new 2-pack; bundle_confirm_create only creates a new pack listing.",
  bell_dismissed: "This bell item was dismissed.",
  bell_already_acted: "This bundle draft was already confirmed.",
  decision_unavailable: "This bundle draft has no usable decision row, so nothing was created.",
  draft_payload_invalid: "The new-pack draft is missing its product, SKU, pack size, price or new_bundle lever, so nothing was created.",
  locked_pack: "That pack is one of the shipped 2-packs (KK-0016B / KK-0017B / KK-0059B); they are never repriced or relisted here.",
  pack_shell_lookup_failed: "Could not read the pack shell product, so nothing was created.",
  pack_shell_missing: "The pack shell product (<code>B) does not exist yet. Set it up as a virtual bundle (product, one variant, inventory_bundle_rules virtual_bundle) first.",
  pack_already_listed: "The pack shell already has an eBay listing; Brain never relists it.",
  pack_variant_lookup_failed: "Could not read the pack shell's variant, so nothing was created.",
  pack_variant_missing: "The pack shell has no variant, so its channel qty is unknown; nothing was created.",
  pack_variant_ambiguous: "The pack shell has more than one variant; a 2-pack must have exactly one.",
  components_lookup_failed: "Could not read the pack's inventory_bundle_rules components, so nothing was created.",
  pack_not_virtual_bundle: "The pack shell has no active virtual_bundle rule, so its qty would not be derived; nothing was created.",
  component_missing: "A pack component variant was not found, so do-not-list is unknown; nothing was created.",
  pack_components_mismatch: "The pack's bundle rules are not exactly 2 x the drafted single, so nothing was created.",
  do_not_list_lookup_missing: "Do-not-list was not checked, so nothing was created.",
  do_not_list_lookup_error: "Could not read ebay_do_not_list for the pack and every component, so nothing was created.",
  do_not_list_member_missing: "The pack or a component was not found in products, so do-not-list is unknown; nothing was created.",
  ebay_do_not_list: "The pack or a component is flagged ebay_do_not_list; bundle acts are refused.",
  do_not_list_unknown: "The pack's or a component's ebay_do_not_list is not exactly false; refusing (fail closed).",
  settings_unavailable: "Brain settings are unreadable, so nothing was created.",
  open_experiment_lookup_failed: "Could not check for open experiments on the single or the pack SKU, so nothing was created.",
  open_experiment: "The single or the pack SKU already has an open experiment (one lever per SKU).",
  qty_lookup_failed: "get_channel_sync_available_qty failed for the pack variant, so nothing was created.",
  qty_unknown: "get_channel_sync_available_qty returned no usable number for the pack variant, so nothing was created.",
  qty_zero: "The pack's channel qty is 0, so there is nothing to list.",
  pack_listing_incomplete: "The pack shell is missing a title, a picture or an eBay category, so nothing was created.",
  title_too_long: "The pack title is longer than eBay's 80 characters; shorten it on the shell first.",
  offer_id_missing: "create_offer returned no offer id, so publish was not attempted.",
  no_undo: "A bundle create has no undo (no_undo: create is not reversed by ending the listing). Nothing was changed.",
});

export function createRefusal(code: string, reason?: string | null, detail?: string | null): CreateRefusal {
  const c = String(code || "refused").trim() || "refused";
  const r = (typeof reason === "string" && reason.trim()) ? reason.trim() : (CREATE_REFUSAL_REASONS[c] ?? ("Refused: " + c + "."));
  const out: CreateRefusal = { ok: false, code: c, reason: r };
  if (detail) out.detail = String(detail);
  return out;
}

export type CreateActionCheck = { ok: true } | { ok: false; reason: string };

/**
 * Allowlist: create_item, create_offer, publish only. Every other action is refused, including the
 * listing-ending and delete actions (withdraw, delete_item, delete_offer, end_item) -- a create is
 * never taken down by Brain (no_undo).
 */
export function checkBundleCreateEbayAction(action: unknown): CreateActionCheck {
  const a = String(action ?? "").trim();
  if (!a) return { ok: false, reason: "ebay_action_missing" };
  if (!(BUNDLE_CREATE_EBAY_ACTIONS as readonly string[]).includes(a)) return { ok: false, reason: "ebay_action_not_allowed:" + a };
  return { ok: true };
}

/** Request shape: an object; any action key must be on the create allowlist. */
export function checkBundleCreateRequest(body: unknown): CreateRefusal | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return createRefusal("invalid_body");
  const b = body as Record<string, unknown>;
  for (const key of ["action", "ebay_action"]) {
    if (b[key] === undefined || b[key] === null || b[key] === "") continue;
    const g = checkBundleCreateEbayAction(b[key]);
    if (!g.ok) return createRefusal("ebay_action_not_allowed", null, g.reason);
  }
  return null;
}

const normCode = (c: unknown) => String(c ?? "").trim().toUpperCase().replace(/_/g, "-");
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : "");

function errDetail(e: unknown): string {
  return String((e as { message?: unknown })?.message ?? e);
}

/** Pack shell code for a single: "<single code>B" (KK-0017 -> KK-0017B). Empty for a code that is already a pack. */
export function packCodeFor(singleCode: unknown): string {
  const c = str(singleCode);
  if (!c || c.toUpperCase().endsWith(PACK_CODE_SUFFIX)) return "";
  return c + PACK_CODE_SUFFIX;
}

export function isLockedPackCode(code: unknown): boolean {
  const n = normCode(code);
  return (LOCKED_PACK_CODES as readonly string[]).some((l) => normCode(l) === n);
}

export type CreatePayload = {
  ok: true;
  singleProductId: string;
  singleSku: string;
  packCode: string;
  packPrice: number;
  priceCents: number;
  isTest: boolean;
};

/** Read the new-pack draft (phase 5/6 preview payload). kind new_pack, lever new_bundle, pack of 2, price > 0. */
export function readCreatePayload(payload: Record<string, unknown> | null | undefined): CreatePayload | CreateRefusal {
  const p = payload && typeof payload === "object" ? payload : {};
  if (p.kind !== "new_pack") return createRefusal("not_create_draft");
  const singleProductId = str(p.product_id);
  const singleSku = str(p.sku);
  const packSize = Number(p.pack_size);
  const packPrice = Number(p.pack_price);
  if (!singleProductId || !singleSku || packSize !== PACK_SIZE || !Number.isFinite(packPrice) || packPrice <= 0) {
    return createRefusal("draft_payload_invalid");
  }
  if (p.lever !== BUNDLE_CREATE_LEVER) return createRefusal("draft_payload_invalid", null, "lever " + String(p.lever));
  const packCode = packCodeFor(singleSku);
  if (!packCode) return createRefusal("draft_payload_invalid", null, "sku " + singleSku + " is not a single");
  if (isLockedPackCode(packCode)) return createRefusal("locked_pack", null, packCode);
  return {
    ok: true,
    singleProductId,
    singleSku,
    packCode,
    packPrice,
    priceCents: Math.round(packPrice * 100),
    isTest: p.is_test === true,
  };
}

export type PackListing = {
  title: string;
  description: string | null;
  pictureUrls: string[];
  categoryId: string;
  aspects: Record<string, unknown> | null;
};

/** Listing text / pictures / category from the pack shell row (products select *). Missing title, picture or category refuses. */
export function listingFromShell(
  shell: Record<string, unknown> | null | undefined,
  galleryUrls: unknown[] = [],
): { ok: true; listing: PackListing } | CreateRefusal {
  const s = shell ?? {};
  const title = str(s.ebay_title) || str(s.title) || str(s.name);
  const description = str(s.ebay_description) || str(s.description) || null;
  const pics: string[] = [];
  const add = (u: unknown) => {
    const v = str(u);
    if (/^https:\/\//i.test(v) && !pics.includes(v)) pics.push(v);
  };
  for (const key of ["ebay_image_urls", "image_urls", "images"]) {
    const arr = s[key];
    if (Array.isArray(arr)) for (const u of arr) add(typeof u === "object" && u ? (u as Record<string, unknown>).url : u);
  }
  add(s.primary_image_url);
  add(s.catalog_image_url);
  for (const u of galleryUrls ?? []) add(u);
  const categoryId = str(s.ebay_category_id) || (typeof s.ebay_category_id === "number" ? String(s.ebay_category_id) : "");
  const aspects = s.ebay_aspects && typeof s.ebay_aspects === "object" && !Array.isArray(s.ebay_aspects)
    ? s.ebay_aspects as Record<string, unknown>
    : null;
  const missing = [!title && "title", !pics.length && "picture", !categoryId && "ebay_category_id"].filter(Boolean);
  if (missing.length) return createRefusal("pack_listing_incomplete", null, missing.join(", "));
  if (title.length > EBAY_TITLE_MAX) return createRefusal("title_too_long", null, title.length + " chars");
  return { ok: true, listing: { title, description, pictureUrls: pics.slice(0, 24), categoryId, aspects } };
}

/** Shell listing state: an existing listing id or a live status means it is already on eBay (never relist). */
export function isShellListed(shell: Record<string, unknown> | null | undefined): boolean {
  const s = shell ?? {};
  if (str(s.ebay_listing_id)) return true;
  const st = str(s.ebay_status).toLowerCase();
  return st === "active" || st === "listed" || st === "published";
}

/**
 * Channel qty from get_channel_sync_available_qty (the only source). An RPC error, null, a non-number
 * or <= 0 refuses with a reason. Returns the whole-number qty to list.
 */
export function checkChannelQty(r: { data?: unknown; error?: unknown } | null | undefined): { ok: true; qty: number } | CreateRefusal {
  if (!r) return createRefusal("qty_lookup_failed", null, "not read");
  if (r.error) return createRefusal("qty_lookup_failed", null, errDetail(r.error));
  if (r.data === null || r.data === undefined || r.data === "") return createRefusal("qty_unknown", null, "null");
  const n = typeof r.data === "number" ? r.data : Number(r.data);
  if (!Number.isFinite(n)) return createRefusal("qty_unknown", null, String(r.data));
  const qty = Math.trunc(n);
  if (qty <= 0) return createRefusal("qty_zero", null, String(qty));
  return { ok: true, qty };
}

export type RowsRead<T> = { rows: T[] | null; error?: unknown } | null | undefined;
export type GateLike = { ok: true; cap?: unknown } | { ok: false; code: string; reason: string };

/** Shell + every component must be read without error AND have ebay_do_not_list === false. */
export function checkCreateDoNotList(
  productIds: string[],
  guard: RowsRead<{ id?: unknown; ebay_do_not_list?: unknown }>,
): CreateRefusal | null {
  if (!guard) return createRefusal("do_not_list_lookup_missing");
  if (guard.error || !Array.isArray(guard.rows)) return createRefusal("do_not_list_lookup_error", null, guard.error ? errDetail(guard.error) : "rows_missing");
  if (!productIds.length) return createRefusal("do_not_list_member_missing", null, "no products");
  const byId = new Map<string, unknown>();
  for (const r of guard.rows) if (typeof r?.id === "string") byId.set(r.id, r.ebay_do_not_list);
  for (const id of productIds) {
    if (!byId.has(id)) return createRefusal("do_not_list_member_missing", null, id);
    const flag = byId.get(id);
    if (flag === true) return createRefusal("ebay_do_not_list", null, id);
    if (flag !== false) return createRefusal("do_not_list_unknown", null, id);
  }
  return null;
}

/**
 * Components of the pack variant from inventory_bundle_rules (+ product_variants for product ids).
 * Must be active virtual_bundle rules that add up to exactly PACK_SIZE x the drafted single.
 */
export function checkPackComponents(i: {
  singleProductId: string;
  rules: RowsRead<{ component_variant_id?: unknown; component_qty?: unknown; rule_type?: unknown; is_active?: unknown }>;
  componentVariants: RowsRead<{ id?: unknown; product_id?: unknown }>;
}): { ok: true; componentProductIds: string[]; componentVariantIds: string[] } | CreateRefusal {
  const rules = i.rules;
  if (!rules || rules.error || !Array.isArray(rules.rows)) {
    return createRefusal("components_lookup_failed", null, rules?.error ? errDetail(rules.error) : "rules not read");
  }
  const live = rules.rows.filter((r) => r && r.rule_type === "virtual_bundle" && r.is_active !== false && typeof r.component_variant_id === "string");
  if (!live.length) return createRefusal("pack_not_virtual_bundle");
  const cv = i.componentVariants;
  if (!cv || cv.error || !Array.isArray(cv.rows)) {
    return createRefusal("components_lookup_failed", null, cv?.error ? errDetail(cv.error) : "variants not read");
  }
  const productOf = new Map<string, string>();
  for (const v of cv.rows) if (typeof v?.id === "string" && typeof v.product_id === "string") productOf.set(v.id, v.product_id);
  const productIds: string[] = [];
  const variantIds: string[] = [];
  let unitsOfSingle = 0;
  for (const r of live) {
    const vid = r.component_variant_id as string;
    const pid = productOf.get(vid);
    if (!pid) return createRefusal("component_missing", null, vid);
    if (pid !== i.singleProductId) return createRefusal("pack_components_mismatch", null, "component product " + pid);
    const q = Number(r.component_qty);
    if (!Number.isFinite(q) || q <= 0) return createRefusal("pack_components_mismatch", null, "component_qty " + String(r.component_qty));
    unitsOfSingle += q;
    if (!variantIds.includes(vid)) variantIds.push(vid);
    if (!productIds.includes(pid)) productIds.push(pid);
  }
  if (unitsOfSingle !== PACK_SIZE) return createRefusal("pack_components_mismatch", null, unitsOfSingle + " units of the single");
  return { ok: true, componentProductIds: productIds, componentVariantIds: variantIds };
}

export type BundleCreateBell = {
  id?: string | null;
  theme?: string | null;
  sku?: string | null;
  dismissed_at?: string | null;
  acted_at?: string | null;
  decision_id?: string | null;
  payload?: Record<string, unknown> | null;
} | null;

export type BundleCreateInput = {
  requestBody?: unknown;
  bell: BundleCreateBell | undefined;
  bellError?: unknown;
  shell: { row: Record<string, unknown> | null; error?: unknown } | null | undefined;
  /** product_variants of the pack shell; rows with is_active === false are ignored. */
  variants: RowsRead<{ id?: unknown; is_active?: unknown }>;
  /** product_gallery_images urls of the pack shell (optional pictures; a read error only means fewer pictures). */
  gallery?: RowsRead<{ url?: unknown; is_active?: unknown }>;
  rules: RowsRead<{ component_variant_id?: unknown; component_qty?: unknown; rule_type?: unknown; is_active?: unknown }>;
  componentVariants: RowsRead<{ id?: unknown; product_id?: unknown }>;
  guard: RowsRead<{ id?: unknown; ebay_do_not_list?: unknown }>;
  gate: GateLike | null | undefined;
  openExperiments: RowsRead<{ id?: string | null }>;
  decision: { status?: unknown; lever?: unknown; error?: unknown } | null | undefined;
  /** get_channel_sync_available_qty({p_variant_id: pack variant}) result. */
  qty: { data?: unknown; error?: unknown } | null | undefined;
};

export type BundleCreatePlan = {
  ok: true;
  decisionId: string;
  decisionStatus: string;
  needsApprove: boolean;
  /** The decision row's lever is not new_bundle yet (older bell); the caller sets it before acting. */
  needsLeverFix: boolean;
  singleProductId: string;
  singleSku: string;
  packCode: string;
  packProductId: string;
  packVariantId: string;
  componentProductIds: string[];
  packPrice: number;
  priceCents: number;
  qty: number;
  listing: PackListing;
  isTest: boolean;
};

/** Pack shell product id + variant id, for the caller's reads (do-not-list / qty) before evaluate. */
export function shellIdsFrom(input: Pick<BundleCreateInput, "shell" | "variants">): { packProductId: string | null; packVariantId: string | null } {
  const id = input.shell?.row && typeof input.shell.row.id === "string" ? input.shell.row.id : null;
  const rows = activeRows(input.variants && Array.isArray(input.variants.rows) ? input.variants.rows : []);
  const vid = rows.length === 1 && typeof rows[0]?.id === "string" ? rows[0].id as string : null;
  return { packProductId: id, packVariantId: vid };
}

function activeRows<T extends { is_active?: unknown }>(rows: T[]): T[] {
  return rows.filter((r) => r && r.is_active !== false);
}

function refusalFromGate(gate: GateLike | null | undefined): CreateRefusal | null {
  if (!gate) return createRefusal("settings_unavailable");
  if (gate.ok === true) return null;
  return createRefusal(gate.code || "settings_unavailable", gate.reason);
}

/**
 * Every pre-eBay create check, in order. First refusal wins. Unreadable anything = refuse.
 * request -> bell -> payload (new_pack, new_bundle, not a locked pack) -> pack shell (exists, not listed,
 * one variant, virtual_bundle = 2 x single) -> do-not-list (shell + every component, fail closed) ->
 * settings gate (acts_enabled, ebay_bundle_create flag, daily cap) -> one open experiment per SKU ->
 * decision -> channel qty (get_channel_sync_available_qty only) -> listing content.
 */
export function evaluateBundleCreate(input: BundleCreateInput): BundleCreatePlan | CreateRefusal {
  if (!input) return createRefusal("invalid_body");
  const req = checkBundleCreateRequest(input.requestBody ?? {});
  if (req) return req;
  if (input.bellError) return createRefusal("bell_lookup_failed", null, errDetail(input.bellError));
  const bell = input.bell;
  if (!bell) return createRefusal("bell_not_found");
  if (bell.theme !== BUNDLE_DRAFT_THEME) return createRefusal("not_bundle_draft");
  if (bell.dismissed_at) return createRefusal("bell_dismissed");
  if (bell.acted_at) return createRefusal("bell_already_acted");
  const decisionId = typeof bell.decision_id === "string" ? bell.decision_id.trim() : "";
  if (!decisionId) return createRefusal("decision_unavailable");
  const payload = bell.payload && typeof bell.payload === "object" ? bell.payload : {};
  const d = readCreatePayload(payload);
  if (!d.ok) return d;

  const sh = input.shell;
  if (!sh || sh.error) return createRefusal("pack_shell_lookup_failed", null, sh?.error ? errDetail(sh.error) : "not read");
  const shell = sh.row;
  if (!shell || typeof shell.id !== "string") return createRefusal("pack_shell_missing", null, d.packCode);
  if (normCode(shell.code) !== normCode(d.packCode)) return createRefusal("pack_shell_missing", null, "code " + String(shell.code));
  if (isLockedPackCode(shell.code)) return createRefusal("locked_pack", null, String(shell.code));
  if (isShellListed(shell)) return createRefusal("pack_already_listed", null, String(shell.ebay_listing_id ?? shell.ebay_status ?? ""));
  const v = input.variants;
  if (!v || v.error || !Array.isArray(v.rows)) return createRefusal("pack_variant_lookup_failed", null, v?.error ? errDetail(v.error) : "not read");
  const liveVariants = activeRows(v.rows);
  if (liveVariants.length === 0) return createRefusal("pack_variant_missing");
  if (liveVariants.length > 1) return createRefusal("pack_variant_ambiguous", null, liveVariants.length + " variants");
  const packVariantId = typeof liveVariants[0]?.id === "string" ? liveVariants[0].id as string : "";
  if (!packVariantId) return createRefusal("pack_variant_missing");

  const comps = checkPackComponents({ singleProductId: d.singleProductId, rules: input.rules, componentVariants: input.componentVariants });
  if (!comps.ok) return comps;

  const dnl = checkCreateDoNotList([shell.id, ...comps.componentProductIds], input.guard);
  if (dnl) return dnl;
  const gate = refusalFromGate(input.gate);
  if (gate) return gate;

  const open = input.openExperiments;
  if (!open || open.error || !Array.isArray(open.rows)) return createRefusal("open_experiment_lookup_failed");
  if (open.rows.length > 0) return createRefusal("open_experiment", null, String(open.rows[0]?.id ?? ""));

  const dec = input.decision;
  if (!dec || dec.error) return createRefusal("decision_unavailable", "Could not read the decision row, so nothing was created.");
  const status = typeof dec.status === "string" ? dec.status : "";
  if (status !== "approved" && !canMove(status, "approved")) {
    return createRefusal("decision_unavailable", "The decision is " + (status || "missing") + ", not approvable; nothing was created.");
  }

  const q = checkChannelQty(input.qty);
  if (!q.ok) return q;

  const gal = input.gallery && !input.gallery.error && Array.isArray(input.gallery.rows)
    ? activeRows(input.gallery.rows).map((g) => g?.url)
    : [];
  const l = listingFromShell(shell, gal);
  if (!l.ok) return l;

  return {
    ok: true,
    decisionId,
    decisionStatus: status,
    needsApprove: status !== "approved",
    needsLeverFix: dec.lever !== BUNDLE_CREATE_LEVER,
    singleProductId: d.singleProductId,
    singleSku: d.singleSku,
    packCode: d.packCode,
    packProductId: shell.id,
    packVariantId,
    componentProductIds: comps.componentProductIds,
    packPrice: d.packPrice,
    priceCents: d.priceCents,
    qty: q.qty,
    listing: l.listing,
    isTest: d.isTest,
  };
}

// ---------------------------------------------------------------------------
// ebay-manage-listing bodies (create_item -> create_offer -> publish)
// ---------------------------------------------------------------------------

type PlanForBodies = Pick<BundleCreatePlan, "packCode" | "priceCents" | "qty" | "listing">;

/** create_item body: PUT inventory_item for the pack SKU, qty = channel qty (never raw stock). */
export function buildCreateItemBody(plan: PlanForBodies): Record<string, unknown> {
  const product: Record<string, unknown> = {
    title: plan.listing.title,
    imageUrls: [...plan.listing.pictureUrls],
    condition: "NEW",
    quantity: plan.qty,
  };
  if (plan.listing.description) product.description = plan.listing.description;
  if (plan.listing.aspects) product.aspects = plan.listing.aspects;
  return { action: "create_item", sku: plan.packCode, product };
}

/** create_offer body: fixed price at the drafted pack price, qty = channel qty. Policies come from the function's defaults. */
export function buildCreateOfferBody(plan: PlanForBodies): Record<string, unknown> {
  return { action: "create_offer", sku: plan.packCode, categoryId: plan.listing.categoryId, priceCents: plan.priceCents, quantity: plan.qty };
}

/** publish body. Refuses without an offer id (publish is never attempted blind). */
export function buildPublishBody(plan: PlanForBodies, offerId: unknown): { ok: true; body: Record<string, unknown> } | CreateRefusal {
  const id = str(offerId);
  if (!id) return createRefusal("offer_id_missing");
  return { ok: true, body: { action: "publish", offerId: id, sku: plan.packCode, priceCents: plan.priceCents, quantity: plan.qty } };
}

export type StepCall = { httpStatus: number; data: unknown; threw: string | null };

/** One step's outcome: ok only on HTTP 2xx + success === true (+ offerId for create_offer). */
export function readStepResult(step: BundleCreateEbayAction, call: StepCall | null | undefined):
  { ok: true; offerId: string | null; listingId: string | null } | { ok: false; error: string } {
  if (!call) return { ok: false, error: step + "_failed: not called" };
  const data = call.data && typeof call.data === "object" ? call.data as Record<string, unknown> : null;
  const good = !call.threw && call.httpStatus >= 200 && call.httpStatus < 300 && data?.success === true;
  if (!good) {
    const why = call.threw ?? ("HTTP " + call.httpStatus + " " + String(data?.error ?? "")).trim();
    return { ok: false, error: (step + "_failed: " + why).slice(0, 400) };
  }
  const offerId = str(data?.offerId) || null;
  const listingId = str(data?.listingId) || null;
  if (step === "create_offer" && !offerId) return { ok: false, error: "create_offer_failed: no offerId in the response" };
  return { ok: true, offerId, listingId };
}

/**
 * brain_act_log row for a create outcome. NO UNDO: error always carries NO_UNDO_NOTE
 * (applied rows: the note alone; failed rows: "<step>_failed: ...; no_undo: ..."), after_text JSON has
 * undo "none". lever new_bundle. before = not listed; after_qty = listed qty when applied.
 */
export function buildBundleCreateActRow(i: {
  status: "applied" | "failed";
  plan: Pick<BundleCreatePlan, "decisionId" | "packProductId" | "packCode" | "singleSku" | "priceCents" | "qty" | "componentProductIds">;
  notificationId: string | null;
  createdBy: string;
  stepsDone: string[];
  offerId?: string | null;
  listingId?: string | null;
  error?: string | null;
}): Record<string, unknown> {
  const failNote = i.status === "failed"
    ? (str(i.error) || "create_failed") + (i.stepsDone.length ? " (done before the failure: " + i.stepsDone.join(", ") + "; nothing rolled back)" : "") + "; "
    : "";
  return {
    notification_id: i.notificationId,
    act_type: BUNDLE_CREATE_ACT_TYPE,
    product_id: i.plan.packProductId,
    sku: i.plan.packCode,
    lever: BUNDLE_CREATE_LEVER,
    before_qty: 0,
    after_qty: i.status === "applied" ? i.plan.qty : 0,
    before_text: JSON.stringify({ pack_sku: i.plan.packCode, listed: false }),
    after_text: JSON.stringify({
      pack_sku: i.plan.packCode,
      single_sku: i.plan.singleSku,
      component_product_ids: i.plan.componentProductIds,
      price_cents: i.plan.priceCents,
      qty: i.plan.qty,
      offer_id: i.offerId ?? null,
      listing_id: i.listingId ?? null,
      steps_done: i.stepsDone,
      undo: "none",
      note: NO_UNDO_NOTE,
    }),
    status: i.status,
    error: (failNote + NO_UNDO_NOTE).slice(0, 500),
    created_by: i.createdBy,
    decision_id: i.plan.decisionId,
  };
}

/** Decision metrics_after for a create (lever new_bundle, no_undo note). */
export function buildCreateDecisionMetrics(i: { plan: Pick<BundleCreatePlan, "packCode" | "priceCents" | "qty">; actLogId: string | null; offerId: string | null; listingId: string | null }): Record<string, unknown> {
  return {
    lever: BUNDLE_CREATE_LEVER,
    pack_sku: i.plan.packCode,
    price_cents: i.plan.priceCents,
    qty: i.plan.qty,
    offer_id: i.offerId,
    listing_id: i.listingId,
    act_log_id: i.actLogId,
    undo: "none",
    note: NO_UNDO_NOTE,
  };
}

/** True for an ebay_bundle_create act row (its undo always refuses no_undo). */
export function isCreateActRow(row: { act_type?: unknown } | null | undefined): boolean {
  return !!row && row.act_type === BUNDLE_CREATE_ACT_TYPE;
}

/** Undo of a create act: always refuses (no_undo: create is not reversed by ending the listing). */
export function refuseCreateUndo(): CreateRefusal {
  return createRefusal("no_undo");
}
