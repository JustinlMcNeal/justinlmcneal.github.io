// KK Brain pricing and ads -- preview / confirm core (brain/16-pricing-ads-acts phase 6).
// Pure: no Deno, no URL imports, no node: imports, no eBay client, no network, no DB.
// brain-safe-act (modes price_preview / price_confirm) does the reads and writes and asks this
// module what to do. Every refusal is { ok:false, code, reason } with a non-empty plain-English
// reason. Every check FAILS CLOSED:
//   - preview is DB-only: it reads the STORED products.ebay_price_cents / ebay_ad_rate_pct (never
//     get_listing_ad / sync_listing_ad, which write product ad fields, and never update_offer, which
//     has no dry-run flag). It plans one price_draft bell + its proposed decision (same idempotent
//     dedupe_key). A preview that finds nothing to change is a refusal and writes zero rows;
//   - confirm re-reads the product: do-not-list clears ONLY when ebay_do_not_list === false (a lookup
//     error or a missing row refuses; the empty-on-error loadEbayDoNotListProductIds helper is never
//     used), brain_settings acts_enabled + act-type flag + daily cap (unreadable = refuse), recomputes
//     the floor (negative profit = refusal), the stored before value must still match the draft, the
//     daily $25 absolute price movement and 5-listing caps, one open experiment per SKU, then ONE call:
//     ebay-manage-listing update_offer (price or Best Offer) or ebay-manage-ads set_listing_ad /
//     remove_listing_ad (0% = remove, never a 0 bid);
//   - the only eBay actions this module will name are update_offer, set_listing_ad and
//     remove_listing_ad. It never names an end / withdraw / delete action.
// Levers: ebay_price -> price, ebay_ads -> ads, best_offer -> ship_offer (live canonicalLever).
// Experiment days come ONLY from windowFor(canonicalLever(lever)).

import { draftLeverChange, isDraftLever, type BestOfferTerms, type DraftLever, type DraftResult } from "./brainAdsOfferDraft.ts";
import { canonicalLever, windowFor } from "./brainExperimentCore.ts";
import { buildProposalRow, canMove, type DecisionInsert } from "./brainLogCore.ts";

export const PRICE_ACT_TYPE = "ebay_price_act";
export const PRICE_ACTOR = "safe-act";
export const PRICE_DRAFT_THEME = "price_draft";
export const PRICE_MODES = ["price_preview", "price_confirm", "price_undo"] as const;
export const PRICE_OPEN_EXPERIMENT_STATUSES = ["proposed", "active"] as const;
/** Owner shrug defaults (README Open owner questions): $25 absolute price movement and 5 listings per ET day. */
export const DAILY_PRICE_DELTA_CAP_CENTS = 2500;
export const DAILY_LISTING_CAP = 5;

/** The only marketplace function/action pairs a price act may call. */
export const PRICE_EBAY_CALLS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  "ebay-manage-listing": Object.freeze(["update_offer"]),
  "ebay-manage-ads": Object.freeze(["set_listing_ad", "remove_listing_ad"]),
});

export type PriceRefusal = { ok: false; code: string; reason: string; detail?: string };

export const PRICE_REFUSAL_REASONS: Readonly<Record<string, string>> = Object.freeze({
  invalid_body: "The request body must be a JSON object.",
  ebay_action_not_allowed: "Price acts only call update_offer, set_listing_ad or remove_listing_ad; that action is not allowed.",
  invalid_product_id: "product_id must be a products uuid.",
  invalid_notification_id: "notification_id must be a brain_notifications uuid.",
  unknown_lever: "lever must be ebay_price, ebay_ads or best_offer.",
  nothing_to_propose: "No new price, ad percent or Best Offer terms were given, so there is nothing to propose and nothing was written.",
  product_lookup_failed: "Could not read the product, so nothing was written or changed.",
  product_not_found: "No product with that id, so nothing was written or changed.",
  do_not_list_lookup_failed: "Could not read ebay_do_not_list for this product, so the act is refused (fail closed).",
  ebay_do_not_list: "This SKU is on the eBay do-not-list, so Brain will not touch its eBay price, ad or offer.",
  do_not_list_unknown: "ebay_do_not_list is not explicitly false for this SKU, so the act is refused (fail closed).",
  settings_unavailable: "Brain settings are unreadable, so every act is refused.",
  invalid_price: "The new price must be a whole number of cents above zero.",
  invalid_ad_pct: "The ad percent must be a number of 0 or more.",
  ad_below_min: "eBay bids start at 2%. Use 0 to remove the ad instead of a lower bid.",
  ad_above_max: "eBay bids top out at 100%.",
  invalid_best_offer: "The Best Offer terms are not valid (amounts must be whole cents above zero).",
  auto_accept_below_floor: "The Best Offer auto-accept price is below the break-even floor, so it is refused.",
  auto_accept_not_below_price: "The Best Offer auto-accept price must sit below the list price.",
  auto_decline_not_below_accept: "The Best Offer auto-decline price must sit below the auto-accept price.",
  floor_unknown: "The profit floor could not be computed (missing unit cost, weight or label), so the act is refused.",
  negative_profit: "That change would make a sale lose money after fees, ad, label and landed cost, so it is refused.",
  no_change: "The proposed value equals the stored value, so there is nothing to change and nothing was written.",
  missing_offer_id: "The product has no stored eBay offer id, so a price or Best Offer change cannot be targeted.",
  missing_listing_id: "The product has no stored eBay listing id, so the ad cannot be targeted.",
  variant_offers_lookup_failed: "Could not read the listing's variant offers, so a price or Best Offer change is refused (fail closed).",
  variant_offers_unresolved: "Could not resolve every variant offer (SKU + offer id) of this listing, so the change is refused instead of updating only some variants.",
  variant_offers_mismatch: "The stored offer id is not one of the listing's variant offers, so the change is refused (relink the listing).",
  missing_current_price: "The product has no stored eBay price, so the floor cannot be checked.",
  invalid_date: "Could not build the bell key for today's Eastern date.",
  bell_lookup_failed: "Could not read the bell row, so nothing was changed.",
  bell_not_found: "That bell row does not exist, so nothing was changed.",
  not_price_draft: "That bell is not a price_draft, so price_confirm will not act on it.",
  bell_dismissed: "That price draft was dismissed, so nothing was changed.",
  bell_already_acted: "That price draft was already confirmed, so nothing was changed.",
  draft_payload_invalid: "The price draft payload is incomplete, so nothing was changed.",
  stored_value_changed: "The stored price or ad rate changed since the draft was made; preview again before confirming.",
  daily_activity_lookup_failed: "Could not read today's price acts, so the daily caps cannot be checked and the act is refused.",
  daily_price_delta_cap: "Today's absolute price movement would pass $25, so the act is refused.",
  daily_listing_cap: "Today's changed-listing count would pass 5, so the act is refused.",
  open_experiment_lookup_failed: "Could not check for an open experiment on this SKU, so nothing was changed.",
  open_experiment: "This SKU already has an open experiment (one lever per SKU), so nothing was changed.",
  decision_unavailable: "The decision row is missing or not approvable, so nothing was changed.",
  experiment_lever_invalid: "The lever has no experiment window, so no experiment was planned.",
});

export function priceRefusal(code: string, reason?: string | null, detail?: string | null): PriceRefusal {
  const text = (typeof reason === "string" && reason.trim()) ? reason.trim()
    : (PRICE_REFUSAL_REASONS[code] ?? ("Refused: " + code + "."));
  const r: PriceRefusal = { ok: false, code, reason: text };
  if (detail) r.detail = String(detail);
  return r;
}

export type ActionCheck = { ok: true } | { ok: false; reason: string };

/** Allow-list: ebay-manage-listing update_offer, ebay-manage-ads set_listing_ad / remove_listing_ad. Nothing else. */
export function checkPriceEbayCall(fn: unknown, action: unknown): ActionCheck {
  const f = typeof fn === "string" ? fn : "";
  const a = typeof action === "string" ? action : "";
  const allowed = Object.prototype.hasOwnProperty.call(PRICE_EBAY_CALLS, f) ? PRICE_EBAY_CALLS[f] : null;
  if (!allowed || !allowed.includes(a)) {
    return { ok: false, reason: "price acts may not call " + (f || "?") + " " + (a || "?") };
  }
  return { ok: true };
}

/** Listing-function action check for callManageListing (update_offer only). */
export function checkPriceListingAction(action: unknown): ActionCheck {
  return checkPriceEbayCall("ebay-manage-listing", action);
}

/** A caller may not smuggle a marketplace action into a price request. */
export function checkPriceRequest(body: unknown): PriceRefusal | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return priceRefusal("invalid_body");
  const b = body as Record<string, unknown>;
  for (const key of ["action", "ebay_action"]) {
    if (b[key] === undefined || b[key] === null || b[key] === "") continue;
    return priceRefusal("ebay_action_not_allowed", null, String(b[key]));
  }
  return null;
}

export type GateLike = { ok: true; cap?: unknown } | { ok: false; code: string; reason: string };

function refusalFromGate(gate: GateLike | null | undefined): PriceRefusal | null {
  if (!gate) return priceRefusal("settings_unavailable");
  if (gate.ok === true) return null;
  return priceRefusal(gate.code || "settings_unavailable", gate.reason);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const nz = (s: unknown): string | null => (typeof s === "string" && s.trim() ? s.trim() : null);

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function errDetail(e: unknown): string {
  return String((e as { message?: unknown })?.message ?? e);
}

/** CNY -> USD and supplier-ship formula shared with js/admin/pStorage/profitCalc.js and the finance view. */
export const CNY_TO_USD = 0.1437;

/** Landed CPI per unit (USD) = unit_cost + supplier ship per unit from weight. Null when unit_cost is missing. */
export function landedFromProduct(row: { unit_cost?: unknown; weight_g?: unknown } | null | undefined): number | null {
  if (!row) return null;
  const unit = toNum(row.unit_cost);
  if (unit === null || unit < 0) return null;
  const w = toNum(row.weight_g);
  let ship = 0;
  if (w !== null && w > 0) {
    const total = w * 30;
    ship = total <= 2000 ? ((88 + total * 0.12) * CNY_TO_USD) / 30 : ((297 + total * 0.0523) * CNY_TO_USD) / 30;
  }
  return Math.round((unit + ship) * 100) / 100;
}

export type PriceProductRow = {
  id?: unknown;
  code?: unknown;
  ebay_sku?: unknown;
  ebay_offer_id?: unknown;
  ebay_listing_id?: unknown;
  ebay_price_cents?: unknown;
  ebay_ad_rate_pct?: unknown;
  ebay_do_not_list?: unknown;
  unit_cost?: unknown;
  weight_g?: unknown;
} | null | undefined;

/** Clear ONLY when the row was read without error and ebay_do_not_list === false. */
export function checkProductDoNotList(row: PriceProductRow, error: unknown): PriceRefusal | null {
  if (error) return priceRefusal("do_not_list_lookup_failed", null, errDetail(error));
  if (!row) return priceRefusal("product_not_found");
  if (row.ebay_do_not_list === true) return priceRefusal("ebay_do_not_list", null, String(row.code ?? row.id ?? ""));
  if (row.ebay_do_not_list !== false) return priceRefusal("do_not_list_unknown", null, String(row.code ?? row.id ?? ""));
  return null;
}

/** Stored ad rate (products.ebay_ad_rate_pct). Null / missing = no ad (0). Never read live. */
export function storedAdPct(row: PriceProductRow): number {
  const n = toNum(row?.ebay_ad_rate_pct);
  return n !== null && n > 0 ? n : 0;
}

export function storedPriceCents(row: PriceProductRow): number | null {
  const n = toNum(row?.ebay_price_cents);
  return n !== null && Number.isInteger(n) && n > 0 ? n : null;
}

function readBestOffer(v: unknown): BestOfferTerms | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const acc = toNum(o.auto_accept_cents ?? o.autoAcceptCents);
  const dec = toNum(o.auto_decline_cents ?? o.autoDeclineCents);
  return { enabled: o.enabled === true, autoAcceptCents: acc, autoDeclineCents: dec };
}

function bestOfferJson(b: BestOfferTerms | null | undefined): Record<string, unknown> | null {
  if (!b) return null;
  return { enabled: b.enabled === true, auto_accept_cents: b.autoAcceptCents ?? null, auto_decline_cents: b.autoDeclineCents ?? null };
}

/** Target the caller asked for, by lever. */
export type PriceTarget = { priceCents?: number | null; adPct?: number | null; bestOffer?: BestOfferTerms | null };

export function readTarget(lever: DraftLever, src: Record<string, unknown>): PriceTarget | null {
  if (lever === "ebay_price") {
    const v = src.price_cents ?? src.proposed_price_cents;
    return v === undefined || v === null || v === "" ? null : { priceCents: toNum(v) };
  }
  if (lever === "ebay_ads") {
    const v = src.ad_pct ?? src.proposed_ad_pct;
    return v === undefined || v === null || v === "" ? null : { adPct: toNum(v) };
  }
  const v = src.best_offer ?? src.proposed_best_offer;
  if (v === undefined || v === null) return null;
  return { bestOffer: readBestOffer(v) };
}

/** Idempotent bell key: "<ET date>[-smoke]:price_draft:<lever>:<product id>:<target>". */
export function priceDedupeKey(i: { etDate: string; productId: string; lever: DraftLever; target: string; isTest?: boolean }): string {
  if (!DATE_RE.test(String(i.etDate))) throw new Error("brain_price_act: etDate must be YYYY-MM-DD");
  const pid = String(i.productId ?? "").trim();
  if (!pid) throw new Error("brain_price_act: product id is required");
  return i.etDate + (i.isTest === true ? "-smoke" : "") + ":" + PRICE_DRAFT_THEME + ":" + i.lever + ":" + pid + ":" + String(i.target);
}

function targetKey(lever: DraftLever, t: PriceTarget): string {
  if (lever === "ebay_price") return String(t.priceCents);
  if (lever === "ebay_ads") return "ad" + String(t.adPct);
  const b = t.bestOffer;
  return b ? (b.enabled ? "on-" + String(b.autoAcceptCents ?? "x") + "-" + String(b.autoDeclineCents ?? "x") : "off") : "none";
}

const usd = (cents: number | null | undefined): string => (isNum(cents) ? "$" + (cents / 100).toFixed(2) : "?");

/** Run the phase 5 draft from STORED product values (DB-only). */
export function runDraft(i: {
  lever: DraftLever;
  product: NonNullable<PriceProductRow>;
  target: PriceTarget;
  currentBestOffer?: BestOfferTerms | null;
  bundleProfit?: number | null;
  landed?: number | null;
  label?: number | null;
  /** Standard Envelope rule (brainPriceFloor LabelShipContext). */
  standardEnvelope?: boolean | null;
  envelopePaidUsd?: number | null;
}): DraftResult {
  const p = i.product;
  return draftLeverChange({
    lever: i.lever,
    ebayDoNotList: p.ebay_do_not_list as boolean | null | undefined,
    productCode: nz(p.code),
    sku: nz(p.ebay_sku) ?? nz(p.code),
    offerId: nz(p.ebay_offer_id),
    listingId: nz(p.ebay_listing_id),
    current: { priceCents: storedPriceCents(p), adPct: storedAdPct(p), bestOffer: i.currentBestOffer ?? null },
    priceCents: i.target.priceCents ?? null,
    adPct: i.target.adPct ?? null,
    bestOffer: i.target.bestOffer ?? null,
    landed: i.landed === undefined ? landedFromProduct(p) : (isNum(i.landed) ? i.landed : null),
    label: i.label === undefined ? null : (isNum(i.label) ? i.label : null),
    standardEnvelope: i.standardEnvelope ?? null,
    envelopePaidUsd: i.envelopePaidUsd ?? null,
    weightG: toNum(p.weight_g),
    bundleProfit: isNum(i.bundleProfit) ? i.bundleProfit : null,
  });
}

function draftRefusal(d: DraftResult): PriceRefusal {
  const detail = d.floor && isNum(d.floor.profit) ? "profit $" + d.floor.profit.toFixed(2) + (isNum(d.floorPrice) ? ", break-even $" + d.floorPrice.toFixed(2) : "") : null;
  return priceRefusal(d.reason, null, detail);
}

export type PriceBellRow = {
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

export type PricePreviewPlan = {
  ok: true;
  lever: DraftLever;
  canonical: string;
  windowDays: number;
  sku: string;
  dedupeKey: string;
  draft: DraftResult;
  bell: PriceBellRow;
  decision: DecisionInsert;
};

export type PricePreviewInput = {
  requestBody?: unknown;
  gate: GateLike | null | undefined;
  product: PriceProductRow;
  productError?: unknown;
  etDate: string;
  isTest?: boolean;
  /** Plan 65 conservative landed CPI / label. Null refuses the draft. Undefined keeps landedFromProduct. */
  landed?: number | null;
  label?: number | null;
  /** Standard Envelope rule (brainPriceFloor LabelShipContext). */
  standardEnvelope?: boolean | null;
  envelopePaidUsd?: number | null;
};

function snapshotJson(s: DraftResult["before"]): Record<string, unknown> | null {
  if (!s) return null;
  return { price_cents: s.priceCents ?? null, ad_pct: s.adPct ?? 0, best_offer: bestOfferJson(s.bestOffer) };
}

function describe(lever: DraftLever, d: DraftResult): { title: string; propose: string } {
  const b = d.before, a = d.after;
  if (lever === "ebay_price") {
    return {
      title: "Price draft: " + usd(b?.priceCents) + " -> " + usd(a?.priceCents),
      propose: "Confirm changes only the eBay price to " + usd(a?.priceCents) + ". Undo puts " + usd(b?.priceCents) + " back.",
    };
  }
  if (lever === "ebay_ads") {
    const to = a?.adPct ?? 0;
    return {
      title: "Ad draft: " + String(b?.adPct ?? 0) + "% -> " + (to === 0 ? "remove ad" : to + "%"),
      propose: to === 0
        ? "Confirm removes the promoted listing ad (0% is a remove, never a 0 bid). Undo puts the " + String(b?.adPct ?? 0) + "% bid back."
        : "Confirm sets only the ad bid to " + to + "%. Undo puts the previous bid back.",
    };
  }
  const bo = a?.bestOffer;
  return {
    title: "Best Offer draft: " + (bo?.enabled ? "on" + (isNum(bo.autoAcceptCents) ? ", auto-accept " + usd(bo.autoAcceptCents) : "") : "off"),
    propose: "Confirm changes only the Best Offer terms. Auto-accept stays on or above the floor. Undo puts the previous terms back.",
  };
}

/**
 * DB-only preview plan: one price_draft bell (theme lever "price") + its proposed decision, which
 * stamps the real lever token (ebay_price / ebay_ads / best_offer). Never touches eBay.
 * Nothing to change, or nothing that clears the floor = refusal (the caller writes zero rows).
 */
export function planPricePreview(input: PricePreviewInput): PricePreviewPlan | PriceRefusal {
  if (!input) return priceRefusal("invalid_body");
  const req = checkPriceRequest(input.requestBody ?? {});
  if (req) return req;
  const body = (input.requestBody ?? {}) as Record<string, unknown>;
  const gate = refusalFromGate(input.gate);
  if (gate) return gate;
  const lever = isDraftLever(body.lever) ? body.lever : null;
  if (!lever || canonicalLever(lever) === null) return priceRefusal("unknown_lever");
  const target = readTarget(lever, body);
  if (!target) return priceRefusal("nothing_to_propose");
  if (input.productError) return priceRefusal("product_lookup_failed", null, errDetail(input.productError));
  const dnl = checkProductDoNotList(input.product, null);
  if (dnl) return dnl;
  const product = input.product as NonNullable<PriceProductRow>;
  const currentBestOffer = readBestOffer(body.current_best_offer);
  const bundleProfit = toNum(body.bundle_profit);
  const draft = runDraft({ lever, product, target, currentBestOffer, bundleProfit, landed: input.landed, label: input.label, standardEnvelope: input.standardEnvelope ?? null, envelopePaidUsd: input.envelopePaidUsd ?? null });
  if (!draft.ok || !draft.call) return draftRefusal(draft);
  const canonical = canonicalLever(lever) as string;
  const windowDays = windowFor(canonical);
  if (!isNum(windowDays) || windowDays <= 0) return priceRefusal("experiment_lever_invalid");

  const isTest = input.isTest === true;
  const productId = String(product.id ?? "");
  const sku = nz(product.code) ?? productId;
  let dedupeKey: string;
  try {
    dedupeKey = priceDedupeKey({ etDate: input.etDate, productId, lever, target: targetKey(lever, target), isTest });
  } catch {
    return priceRefusal("invalid_date");
  }
  const { title, propose } = describe(lever, draft);
  const f = draft.floor;
  const detail = "Floor: profit " + (f && isNum(f.profit) ? "$" + f.profit.toFixed(2) : "?") +
    " per sale (break-even " + (isNum(draft.floorPrice) ? "$" + draft.floorPrice.toFixed(2) : "?") + ")" +
    (draft.flags.length ? "; flags " + draft.flags.join(", ") : "") + ". Ad rate read from the stored products row, not eBay.";
  const payload: Record<string, unknown> = {
    kind: "price_change",
    item_id: "price-" + lever + "-" + productId + "-" + targetKey(lever, target),
    act_type: PRICE_ACT_TYPE,
    lever,
    canonical_lever: canonical,
    window_days: windowDays,
    confirm_mode: "price_confirm",
    product_id: productId,
    sku,
    offer_id: nz(product.ebay_offer_id),
    listing_id: nz(product.ebay_listing_id),
    before: snapshotJson(draft.before),
    after: snapshotJson(draft.after),
    target: { price_cents: target.priceCents ?? null, ad_pct: target.adPct ?? null, best_offer: bestOfferJson(target.bestOffer ?? null) },
    current_best_offer: bestOfferJson(currentBestOffer),
    bundle_profit: bundleProfit,
    floor: f ? { profit: f.profit, reason: f.reason, flags: f.flags, break_even: draft.floorPrice } : null,
    call: { fn: draft.call.fn, action: draft.call.action },
    ad_source: "products.ebay_ad_rate_pct",
    propose_only: false,
    is_test: isTest,
  };
  const bell: PriceBellRow = {
    dedupe_key: dedupeKey,
    theme: PRICE_DRAFT_THEME,
    severity: "action",
    sku,
    title,
    detail,
    propose,
    payload,
    created_for_date: input.etDate,
  };
  const proposalRow = buildProposalRow(bell, PRICE_ACTOR);
  const decision: DecisionInsert = {
    ...proposalRow,
    lever,
    status: "proposed",
    is_test: isTest || proposalRow.is_test === true,
    metrics_before: { ...(proposalRow.metrics_before ?? {}), before: payload.before, floor: payload.floor },
  };
  return { ok: true, lever, canonical, windowDays, sku, dedupeKey, draft, bell, decision };
}

// ---------------------------------------------------------------------------
// Daily caps ($25 absolute price movement, 5 listings)
// ---------------------------------------------------------------------------

export type TodayActRow = {
  product_id?: unknown;
  sku?: unknown;
  lever?: unknown;
  status?: unknown;
  before_price_cents?: unknown;
  after_price_cents?: unknown;
};

export type DailyUsage = { deltaCents: number; listings: string[] };

/** Applied + undone price acts since the ET day start: sum |after - before| price cents and the distinct listings. */
export function dailyPriceUsage(rows: TodayActRow[]): DailyUsage {
  let delta = 0;
  const set = new Set<string>();
  for (const r of rows) {
    if (!r || (r.status !== "applied" && r.status !== "undone")) continue;
    const key = nz(r.product_id) ?? nz(r.sku);
    if (key) set.add(key);
    const b = toNum(r.before_price_cents), a = toNum(r.after_price_cents);
    if (b !== null && a !== null) delta += Math.abs(a - b);
  }
  return { deltaCents: delta, listings: [...set] };
}

/** Refuse when this act would push today's movement past $25 or today's listings past 5. */
export function checkDailyPriceCaps(
  rows: TodayActRow[] | null | undefined,
  rowsError: unknown,
  act: { productId: string; deltaCents: number },
): PriceRefusal | null {
  if (rowsError || !Array.isArray(rows)) {
    return priceRefusal("daily_activity_lookup_failed", null, rowsError ? errDetail(rowsError) : "rows_missing");
  }
  const u = dailyPriceUsage(rows);
  const d = Math.abs(isNum(act.deltaCents) ? act.deltaCents : 0);
  if (u.deltaCents + d > DAILY_PRICE_DELTA_CAP_CENTS) {
    return priceRefusal("daily_price_delta_cap", null, "today " + u.deltaCents + "c + this " + d + "c > " + DAILY_PRICE_DELTA_CAP_CENTS + "c");
  }
  if (!u.listings.includes(act.productId) && u.listings.length + 1 > DAILY_LISTING_CAP) {
    return priceRefusal("daily_listing_cap", null, "today " + u.listings.length + " listings, cap " + DAILY_LISTING_CAP);
  }
  return null;
}

// ---------------------------------------------------------------------------
// Confirm
// ---------------------------------------------------------------------------

export type PriceConfirmBell = {
  id?: string | null;
  theme?: string | null;
  sku?: string | null;
  dismissed_at?: string | null;
  acted_at?: string | null;
  decision_id?: string | null;
  payload?: Record<string, unknown> | null;
} | null;

export type PriceDraftPayload = {
  lever: DraftLever;
  productId: string;
  sku: string;
  target: PriceTarget;
  before: { priceCents: number | null; adPct: number };
  currentBestOffer: BestOfferTerms | null;
  bundleProfit: number | null;
  isTest: boolean;
};

/** Read the draft fields a confirm needs from the bell payload. */
export function readPricePayload(payload: Record<string, unknown> | null | undefined): ({ ok: true } & PriceDraftPayload) | PriceRefusal {
  const p = payload && typeof payload === "object" ? payload : {};
  if (p.kind !== "price_change") return priceRefusal("not_price_draft");
  const lever = isDraftLever(p.lever) ? p.lever : null;
  if (!lever) return priceRefusal("unknown_lever");
  const productId = nz(p.product_id);
  const sku = nz(p.sku);
  const t = p.target && typeof p.target === "object" ? p.target as Record<string, unknown> : null;
  const target = t ? readTarget(lever, t) : null;
  const b = p.before && typeof p.before === "object" ? p.before as Record<string, unknown> : null;
  if (!productId || !sku || !target || !b) return priceRefusal("draft_payload_invalid");
  const bp = toNum(b.price_cents);
  const ba = toNum(b.ad_pct);
  return {
    ok: true,
    lever,
    productId,
    sku,
    target,
    before: { priceCents: bp, adPct: ba !== null && ba > 0 ? ba : 0 },
    currentBestOffer: readBestOffer(p.current_best_offer),
    bundleProfit: toNum(p.bundle_profit),
    isTest: p.is_test === true,
  };
}

export type PriceConfirmInput = {
  requestBody?: unknown;
  bell: PriceConfirmBell | undefined;
  bellError?: unknown;
  product: PriceProductRow;
  productError?: unknown;
  gate: GateLike | null | undefined;
  todayActs: TodayActRow[] | null | undefined;
  todayActsError?: unknown;
  /** brain_experiments open rows (proposed/active, non-test) on the SKU. null = not read. */
  openExperiments: { rows?: Array<{ id?: string | null }> | null; error?: unknown } | null | undefined;
  decision: { status?: unknown; error?: unknown } | null | undefined;
  landed?: number | null;
  label?: number | null;
  /** Standard Envelope rule (brainPriceFloor LabelShipContext). */
  standardEnvelope?: boolean | null;
  envelopePaidUsd?: number | null;
};

export type PriceConfirmPlan = {
  ok: true;
  decisionId: string;
  decisionStatus: string;
  needsApprove: boolean;
  lever: DraftLever;
  canonical: string;
  windowDays: number;
  productId: string;
  sku: string;
  call: { fn: "ebay-manage-listing" | "ebay-manage-ads"; action: "update_offer" | "set_listing_ad" | "remove_listing_ad"; body: Record<string, unknown> };
  before: { priceCents: number | null; adPct: number; bestOffer: BestOfferTerms | null };
  after: { priceCents: number | null; adPct: number; bestOffer: BestOfferTerms | null };
  priceDeltaCents: number;
  floor: DraftResult["floor"];
  floorPrice: number | null;
  isTest: boolean;
};

/**
 * Every pre-eBay confirm check, in order. First refusal wins. Unreadable anything = refuse.
 * request -> bell -> payload -> do-not-list (fail closed) -> settings gate -> stored value still
 * matches the draft -> floor recompute (negative profit refused) -> daily $25 / 5-listing caps ->
 * one open experiment per SKU -> decision approvable.
 */
export function evaluatePriceConfirm(input: PriceConfirmInput): PriceConfirmPlan | PriceRefusal {
  if (!input) return priceRefusal("invalid_body");
  const req = checkPriceRequest(input.requestBody ?? {});
  if (req) return req;
  if (input.bellError) return priceRefusal("bell_lookup_failed", null, errDetail(input.bellError));
  const bell = input.bell;
  if (!bell) return priceRefusal("bell_not_found");
  if (bell.theme !== PRICE_DRAFT_THEME) return priceRefusal("not_price_draft");
  if (bell.dismissed_at) return priceRefusal("bell_dismissed");
  if (bell.acted_at) return priceRefusal("bell_already_acted");
  const decisionId = typeof bell.decision_id === "string" ? bell.decision_id.trim() : "";
  if (!decisionId) return priceRefusal("decision_unavailable");
  const d = readPricePayload(bell.payload ?? null);
  if (!d.ok) return d;

  if (input.productError) return priceRefusal("do_not_list_lookup_failed", null, errDetail(input.productError));
  const dnl = checkProductDoNotList(input.product, null);
  if (dnl) return dnl;
  const product = input.product as NonNullable<PriceProductRow>;
  if (String(product.id ?? "") !== d.productId) return priceRefusal("draft_payload_invalid", null, "product id mismatch");

  const gate = refusalFromGate(input.gate);
  if (gate) return gate;

  if (storedPriceCents(product) !== d.before.priceCents || storedAdPct(product) !== d.before.adPct) {
    return priceRefusal("stored_value_changed", null,
      "draft " + String(d.before.priceCents) + "c/" + d.before.adPct + "% vs stored " + String(storedPriceCents(product)) + "c/" + storedAdPct(product) + "%");
  }

  const draft = runDraft({ lever: d.lever, product, target: d.target, currentBestOffer: d.currentBestOffer, bundleProfit: d.bundleProfit, landed: input.landed, label: input.label, standardEnvelope: input.standardEnvelope ?? null, envelopePaidUsd: input.envelopePaidUsd ?? null });
  if (!draft.ok || !draft.call || !draft.before || !draft.after) return draftRefusal(draft);
  const allowed = checkPriceEbayCall(draft.call.fn, draft.call.action);
  if (!allowed.ok) return priceRefusal("ebay_action_not_allowed", null, allowed.reason);

  const canonical = canonicalLever(d.lever);
  const windowDays = canonical ? windowFor(canonical) : null;
  if (!canonical || !isNum(windowDays) || windowDays <= 0) return priceRefusal("experiment_lever_invalid");

  const priceDeltaCents = d.lever === "ebay_price" && isNum(draft.before.priceCents) && isNum(draft.after.priceCents)
    ? Math.abs(draft.after.priceCents - draft.before.priceCents)
    : 0;
  const caps = checkDailyPriceCaps(input.todayActs, input.todayActsError, { productId: d.productId, deltaCents: priceDeltaCents });
  if (caps) return caps;

  const open = input.openExperiments;
  if (!open || open.error || !Array.isArray(open.rows)) return priceRefusal("open_experiment_lookup_failed");
  if (open.rows.length > 0) return priceRefusal("open_experiment", null, String(open.rows[0]?.id ?? ""));

  const dec = input.decision;
  if (!dec || dec.error) return priceRefusal("decision_unavailable", "Could not read the decision row, so nothing was changed.");
  const status = typeof dec.status === "string" ? dec.status : "";
  if (status !== "approved" && !canMove(status, "approved")) {
    return priceRefusal("decision_unavailable", "The decision is " + (status || "missing") + ", not approvable; nothing was changed.");
  }
  const snap = (s: NonNullable<DraftResult["before"]>) => ({ priceCents: s.priceCents ?? null, adPct: isNum(s.adPct) ? s.adPct : 0, bestOffer: s.bestOffer ?? null });
  return {
    ok: true,
    decisionId,
    decisionStatus: status,
    needsApprove: status !== "approved",
    lever: d.lever,
    canonical,
    windowDays,
    productId: d.productId,
    sku: d.sku,
    call: draft.call as PriceConfirmPlan["call"],
    before: snap(draft.before),
    after: snap(draft.after),
    priceDeltaCents,
    floor: draft.floor,
    floorPrice: draft.floorPrice,
    isTest: d.isTest,
  };
}

/** Did the one write land? success:true, and the lever's own change was not skipped by a sale lock. */
export function priceWriteOutcome(
  call: { action: string },
  lever: DraftLever,
  res: { httpStatus: number; data: unknown; threw: string | null },
): { wrote: boolean; error: string | null; note: string | null } {
  if (res.threw) return { wrote: false, error: res.threw, note: null };
  const data = (res.data && typeof res.data === "object" ? res.data : {}) as Record<string, unknown>;
  if (res.httpStatus < 200 || res.httpStatus >= 300 || data.success !== true) {
    const msg = typeof data.error === "string" ? data.error : typeof data.message === "string" ? data.message : "http " + res.httpStatus;
    const code = typeof data.code === "string" ? data.code + ": " : "";
    return { wrote: false, error: code + msg, note: null };
  }
  if (call.action === "update_offer" && lever === "ebay_price" && data.priceUpdateSkipped === true) {
    return { wrote: false, error: "price_update_skipped: eBay sale/markdown lock left the price unchanged", note: null };
  }
  if (call.action === "update_offer" && lever === "best_offer" && data.bestOfferUpdateSkipped === true) {
    return { wrote: false, error: "best_offer_update_skipped: eBay sale/markdown lock left the Best Offer terms unchanged", note: null };
  }
  if (call.action === "remove_listing_ad" && data.removed === false) {
    return { wrote: true, error: null, note: "ad already absent (" + String(data.reason ?? "unknown") + ")" };
  }
  return { wrote: true, error: null, note: null };
}

/** Snapshot ad column value: null means no ad (0% / removed). */
function adCol(pct: number): number | null {
  return isNum(pct) && pct > 0 ? pct : null;
}

/** brain_act_log row for one price / ad / Best Offer act (numeric snapshot columns from 20270203). */
export function buildPriceActRow(i: {
  variants?: PriceVariantOffer[] | null;
  status: "applied" | "failed";
  plan: Pick<PriceConfirmPlan, "decisionId" | "productId" | "sku" | "lever" | "before" | "after">;
  notificationId: string | null;
  createdBy: string;
  error?: string | null;
}): Record<string, unknown> {
  const applied = i.status === "applied";
  const after = applied ? i.plan.after : i.plan.before;
  const offers = variantsJson(i.variants);
  const side = (s: PriceConfirmPlan["before"]) => JSON.stringify({ lever: i.plan.lever, price_cents: s.priceCents ?? null, ad_pct: s.adPct ?? 0, best_offer: bestOfferJson(s.bestOffer), ...(offers ? { offers } : {}) });
  return {
    notification_id: i.notificationId,
    act_type: PRICE_ACT_TYPE,
    product_id: i.plan.productId,
    sku: i.plan.sku,
    lever: i.plan.lever,
    before_price_cents: i.plan.before.priceCents ?? null,
    after_price_cents: after.priceCents ?? null,
    before_ad_pct: adCol(i.plan.before.adPct),
    after_ad_pct: adCol(after.adPct),
    before_text: side(i.plan.before),
    after_text: side(after),
    status: i.status,
    error: applied ? null : (i.error || "price_write_failed"),
    created_by: i.createdBy,
    decision_id: i.plan.decisionId,
  };
}

/** proposeExperiment input: lever = canonicalLever(token); days ONLY from windowFor(canonicalLever(token)). */
export function buildPriceExperimentPlan(i: {
  plan: Pick<PriceConfirmPlan, "decisionId" | "sku" | "lever" | "before" | "after" | "isTest">;
}): { ok: true; input: Record<string, unknown>; windowDays: number } | PriceRefusal {
  const canon = canonicalLever(i.plan.lever);
  if (!canon) return priceRefusal("experiment_lever_invalid");
  const days = windowFor(canon);
  if (!isNum(days) || !(days > 0)) return priceRefusal("experiment_lever_invalid");
  const b = i.plan.before, a = i.plan.after;
  const patch = (s: PriceConfirmPlan["before"]) =>
    i.plan.lever === "ebay_price" ? { price_cents: s.priceCents ?? null }
    : i.plan.lever === "ebay_ads" ? { ad_pct: s.adPct ?? 0 }
    : { best_offer: bestOfferJson(s.bestOffer) };
  const change = i.plan.lever === "ebay_price" ? "price " + usd(b.priceCents) + " -> " + usd(a.priceCents)
    : i.plan.lever === "ebay_ads" ? "ad " + String(b.adPct ?? 0) + "% -> " + String(a.adPct ?? 0) + "%"
    : "best offer " + JSON.stringify(bestOfferJson(b.bestOffer)) + " -> " + JSON.stringify(bestOfferJson(a.bestOffer));
  return {
    ok: true,
    windowDays: days,
    input: {
      sku: i.plan.sku,
      lever: canon,
      platform: "ebay",
      hypothesis: "Changing " + change + " lifts profit per day inside the floor",
      change_text: change,
      before_patch: patch(b),
      after_patch: patch(a),
      actor: PRICE_ACTOR,
      rationale: "price_confirm on decision " + i.plan.decisionId,
      dedupe_key: "experiment:price:" + i.plan.decisionId,
      is_test: i.plan.isTest === true,
      window_days: days,
      policy_flags: { source: "price_confirm", lever_token: i.plan.lever, decision_id: i.plan.decisionId },
    },
  };
}

// ---------------------------------------------------------------------------
// Undo (brain/16-pricing-ads-acts phase 7): mode price_undo
// ---------------------------------------------------------------------------
// Restore the logged before side of ONE applied price act with ONE call:
//   ebay_price -> update_offer { priceCents: before_price_cents }
//   ebay_ads   -> set_listing_ad at the old percent, or remove_listing_ad when the ad was off (never a 0 bid)
//   best_offer -> update_offer { bestOfferTerms: previous terms }
// Refuses (fail closed) when the live value no longer equals the logged after value, the SKU is
// do-not-list (cleared ONLY when ebay_do_not_list === false), settings are unreadable / the kill switch
// is off, a later price act changed the same lever, or the act was already undone. Never ends a listing.
// Live value: products.ebay_price_cents (update_offer writes it) and products.ebay_ad_rate_pct
// (set_listing_ad / remove_listing_ad write it). Best Offer has no stored column, so its live value is the
// newest applied best_offer act on the SKU (a later act on that lever = refuse).

export const PRICE_UNDO_MODE = "price_undo";
export const PRICE_UNDO_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const PRICE_UNDO_ACT_COLUMNS =
  "id, notification_id, act_type, status, lever, sku, product_id, before_price_cents, after_price_cents, before_ad_pct, after_ad_pct, before_text, after_text, undo_of, created_at, decision_id";

export const PRICE_UNDO_REFUSAL_REASONS: Readonly<Record<string, string>> = Object.freeze({
  invalid_act_log_id: "act_log_id must be a brain_act_log uuid.",
  act_lookup_failed: "Could not read the act row, so nothing was undone.",
  act_not_found: "That act row does not exist, so nothing was undone.",
  not_price_act: "Only ebay_price_act rows can be undone by price_undo.",
  not_undoable: "That row is itself an undo, so it cannot be undone.",
  already_undone: "This price act was already undone.",
  not_applied: "Only applied price acts can be undone.",
  undo_window_expired: "Price acts can only be undone within 7 days.",
  undo_lookup_failed: "Could not check for an earlier undo of this act, so nothing was undone.",
  act_row_invalid: "The act row is missing its product, SKU or logged before/after values, so nothing was undone.",
  later_act_lookup_failed: "Could not check for a later price act on this SKU, so nothing was undone.",
  superseded: "A later price act changed this lever on this SKU; undo that one first.",
  live_value_changed: "The live value no longer equals what this act set (sold, synced or changed since), so the undo is refused; fix it by hand.",
  previous_best_offer_unknown: "The previous Best Offer terms were not logged, so Brain cannot put them back; fix it by hand.",
  invalid_restore_ad: "The logged previous ad percent is outside eBay's 2-100% range, so it cannot be put back.",
});

function undoRefusal(code: string, detail?: string | null): PriceRefusal {
  return priceRefusal(code, PRICE_UNDO_REFUSAL_REASONS[code] ?? null, detail ?? null);
}

export type PriceUndoActRow = {
  id?: unknown;
  notification_id?: unknown;
  act_type?: unknown;
  status?: unknown;
  lever?: unknown;
  sku?: unknown;
  product_id?: unknown;
  before_price_cents?: unknown;
  after_price_cents?: unknown;
  before_ad_pct?: unknown;
  after_ad_pct?: unknown;
  before_text?: unknown;
  after_text?: unknown;
  undo_of?: unknown;
  created_at?: unknown;
  decision_id?: unknown;
} | null | undefined;

type Lookup = { rows?: Array<{ id?: string | null }> | null; error?: unknown } | null | undefined;

export type PriceUndoInput = {
  requestBody?: unknown;
  actRow: PriceUndoActRow;
  actRowError?: unknown;
  /** Applied rows with undo_of = this act. null = not read (refuse). */
  priorUndos: Lookup;
  /** Applied, non-undo price acts on the same product + lever created after this act. null = not read (refuse). */
  laterActs: Lookup;
  product: PriceProductRow;
  productError?: unknown;
  gate: GateLike | null | undefined;
  nowMs?: number;
};

export type PriceSide = { priceCents: number | null; adPct: number; bestOffer: BestOfferTerms | null };

export type PriceUndoPlan = {
  ok: true;
  actLogId: string;
  decisionId: string | null;
  notificationId: string | null;
  productId: string;
  sku: string;
  lever: DraftLever;
  /** What the act set (must still be live). */
  applied: PriceSide;
  /** What the undo puts back. */
  restore: PriceSide;
  liveSource: string;
  call: { fn: "ebay-manage-listing" | "ebay-manage-ads"; action: "update_offer" | "set_listing_ad" | "remove_listing_ad"; body: Record<string, unknown> };
  priceDeltaCents: number;
};

/** Read one before_text / after_text side written by buildPriceActRow. Unparseable = null. */
export function readPriceSideText(text: unknown): { priceCents: number | null; adPct: number; bestOffer: BestOfferTerms | null; hasBestOffer: boolean } | null {
  if (typeof text !== "string" || !text.trim()) return null;
  let o: unknown;
  try {
    o = JSON.parse(text);
  } catch {
    return null;
  }
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const r = o as Record<string, unknown>;
  const p = toNum(r.price_cents);
  const a = toNum(r.ad_pct);
  const bo = readBestOffer(r.best_offer);
  return { priceCents: p, adPct: a !== null && a > 0 ? a : 0, bestOffer: bo, hasBestOffer: bo !== null };
}

const usdStr = (cents: number): string => (cents / 100).toFixed(2);

function sameTerms(a: BestOfferTerms | null, b: BestOfferTerms | null): boolean {
  if (!a || !b) return a === b;
  if (a.enabled !== b.enabled) return false;
  if (!a.enabled) return true;
  return (a.autoAcceptCents ?? null) === (b.autoAcceptCents ?? null) && (a.autoDeclineCents ?? null) === (b.autoDeclineCents ?? null);
}

function lookupRefusal(l: Lookup, failCode: string, hitCode: string): PriceRefusal | null {
  if (!l || l.error || !Array.isArray(l.rows)) return undoRefusal(failCode, l && l.error ? errDetail(l.error) : null);
  if (l.rows.length > 0) return undoRefusal(hitCode, String(l.rows[0]?.id ?? ""));
  return null;
}

/**
 * Every pre-eBay undo check, in order. First refusal wins. Unreadable anything = refuse.
 * request -> act row (price act, not an undo, applied, under 7 days) -> no earlier undo -> do-not-list
 * (fail closed) -> settings gate (kill switch / flag / cap) -> no later act on the lever -> live value
 * equals the logged after value -> restore call for the one lever (allow-listed actions only).
 */
export function evaluatePriceUndo(input: PriceUndoInput): PriceUndoPlan | PriceRefusal {
  if (!input) return priceRefusal("invalid_body");
  const req = checkPriceRequest(input.requestBody ?? {});
  if (req) return req;
  if (input.actRowError) return undoRefusal("act_lookup_failed", errDetail(input.actRowError));
  const act = input.actRow;
  if (!act) return undoRefusal("act_not_found");
  const actLogId = nz(act.id);
  if (!actLogId) return undoRefusal("act_row_invalid", "id missing");
  if (act.act_type !== PRICE_ACT_TYPE) return undoRefusal("not_price_act", String(act.act_type ?? ""));
  if (act.undo_of) return undoRefusal("not_undoable");
  if (act.status === "undone") return undoRefusal("already_undone");
  if (act.status !== "applied") return undoRefusal("not_applied", String(act.status ?? ""));
  const createdMs = typeof act.created_at === "string" ? Date.parse(act.created_at) : NaN;
  const now = isNum(input.nowMs) ? input.nowMs : Date.now();
  if (!Number.isFinite(createdMs)) return undoRefusal("act_row_invalid", "created_at missing");
  if (now - createdMs >= PRICE_UNDO_WINDOW_MS) return undoRefusal("undo_window_expired");

  const prior = lookupRefusal(input.priorUndos, "undo_lookup_failed", "already_undone");
  if (prior) return prior;

  const lever = isDraftLever(act.lever) ? act.lever : null;
  if (!lever) return priceRefusal("unknown_lever");
  const productId = nz(act.product_id);
  const sku = nz(act.sku);
  if (!productId || !sku) return undoRefusal("act_row_invalid", "product_id / sku missing");

  if (input.productError) return priceRefusal("do_not_list_lookup_failed", null, errDetail(input.productError));
  const dnl = checkProductDoNotList(input.product, null);
  if (dnl) return dnl;
  const product = input.product as NonNullable<PriceProductRow>;
  if (String(product.id ?? "") !== productId) return undoRefusal("act_row_invalid", "product id mismatch");

  const gate = refusalFromGate(input.gate);
  if (gate) return gate;

  const later = lookupRefusal(input.laterActs, "later_act_lookup_failed", "superseded");
  if (later) return later;

  const bTxt = readPriceSideText(act.before_text);
  const aTxt = readPriceSideText(act.after_text);
  const bPrice = toNum(act.before_price_cents) ?? bTxt?.priceCents ?? null;
  const aPrice = toNum(act.after_price_cents) ?? aTxt?.priceCents ?? null;
  const bAdRaw = toNum(act.before_ad_pct);
  const aAdRaw = toNum(act.after_ad_pct);
  const bAd = bAdRaw !== null && bAdRaw > 0 ? bAdRaw : 0;
  const aAd = aAdRaw !== null && aAdRaw > 0 ? aAdRaw : 0;
  const applied: PriceSide = { priceCents: aPrice, adPct: aAd, bestOffer: aTxt?.bestOffer ?? null };
  const restore: PriceSide = { priceCents: bPrice, adPct: bAd, bestOffer: bTxt?.bestOffer ?? null };

  const offerId = nz(product.ebay_offer_id);
  const listingId = nz(product.ebay_listing_id);
  const callSku = nz(product.ebay_sku) ?? nz(product.code);
  const productCode = nz(product.code);
  let call: PriceUndoPlan["call"];
  let liveSource: string;
  let priceDeltaCents = 0;

  if (lever === "ebay_price") {
    if (!isNum(bPrice) || !Number.isInteger(bPrice) || bPrice <= 0 || !isNum(aPrice)) {
      return undoRefusal("act_row_invalid", "before/after_price_cents missing");
    }
    liveSource = "products.ebay_price_cents";
    const live = storedPriceCents(product);
    if (live !== aPrice) return undoRefusal("live_value_changed", "live " + String(live) + "c vs act after " + aPrice + "c");
    if (bPrice === aPrice) return priceRefusal("no_change");
    if (!offerId) return priceRefusal("missing_offer_id");
    const body: Record<string, unknown> = { offerId, priceCents: bPrice };
    if (callSku) body.sku = callSku;
    if (listingId) body.listingId = listingId;
    call = { fn: "ebay-manage-listing", action: "update_offer", body };
    priceDeltaCents = Math.abs(aPrice - bPrice);
  } else if (lever === "ebay_ads") {
    liveSource = "products.ebay_ad_rate_pct";
    const live = storedAdPct(product);
    if (live !== aAd) return undoRefusal("live_value_changed", "live " + live + "% vs act after " + aAd + "%");
    if (bAd === aAd) return priceRefusal("no_change");
    if (!listingId) return priceRefusal("missing_listing_id");
    const body: Record<string, unknown> = { listingId };
    if (productCode) body.productCode = productCode;
    if (bAd === 0) {
      call = { fn: "ebay-manage-ads", action: "remove_listing_ad", body };
    } else {
      const pct = Math.round(bAd * 10) / 10;
      if (pct < 2 || pct > 100) return undoRefusal("invalid_restore_ad", String(bAd));
      call = { fn: "ebay-manage-ads", action: "set_listing_ad", body: { ...body, bidPercentage: pct } };
    }
  } else {
    // best_offer: no stored column; live = newest applied best_offer act (laterActs empty, checked above).
    liveSource = "brain_act_log newest best_offer act (no stored Best Offer column)";
    if (!aTxt || !aTxt.hasBestOffer) return undoRefusal("act_row_invalid", "after best_offer missing");
    if (!bTxt || !bTxt.hasBestOffer || !restore.bestOffer) return undoRefusal("previous_best_offer_unknown");
    if (sameTerms(restore.bestOffer, applied.bestOffer)) return priceRefusal("no_change");
    if (!offerId) return priceRefusal("missing_offer_id");
    const b = restore.bestOffer;
    let bestOfferTerms: Record<string, unknown> = { bestOfferEnabled: false };
    if (b.enabled) {
      const acc = b.autoAcceptCents ?? null;
      const dec = b.autoDeclineCents ?? null;
      if ((acc !== null && !(Number.isInteger(acc) && acc > 0)) || (dec !== null && !(Number.isInteger(dec) && dec > 0))) {
        return priceRefusal("invalid_best_offer");
      }
      bestOfferTerms = { bestOfferEnabled: true };
      if (acc !== null) bestOfferTerms.autoAcceptPrice = usdStr(acc);
      if (dec !== null) bestOfferTerms.autoDeclinePrice = usdStr(dec);
    }
    const body: Record<string, unknown> = { offerId, bestOfferTerms };
    if (callSku) body.sku = callSku;
    if (listingId) body.listingId = listingId;
    call = { fn: "ebay-manage-listing", action: "update_offer", body };
  }

  const allowed = checkPriceEbayCall(call.fn, call.action);
  if (!allowed.ok) return priceRefusal("ebay_action_not_allowed", null, allowed.reason);
  return {
    ok: true,
    actLogId,
    decisionId: nz(act.decision_id),
    notificationId: nz(act.notification_id),
    productId,
    sku,
    lever,
    applied,
    restore,
    liveSource,
    call,
    priceDeltaCents,
  };
}

/** brain_act_log row for one price undo: before = what the act set, after = what was put back; undo_of = the act. */
export function buildPriceUndoActRow(i: {
  variants?: PriceVariantOffer[] | null;
  status: "applied" | "failed";
  plan: Pick<PriceUndoPlan, "actLogId" | "decisionId" | "notificationId" | "productId" | "sku" | "lever" | "applied" | "restore">;
  createdBy: string;
  error?: string | null;
}): Record<string, unknown> {
  const ok = i.status === "applied";
  const from = i.plan.applied;
  const to = ok ? i.plan.restore : i.plan.applied;
  const offers = variantsJson(i.variants);
  const side = (s: PriceSide) => JSON.stringify({ lever: i.plan.lever, price_cents: s.priceCents ?? null, ad_pct: s.adPct ?? 0, best_offer: bestOfferJson(s.bestOffer), ...(offers ? { offers } : {}) });
  return {
    notification_id: i.plan.notificationId,
    act_type: PRICE_ACT_TYPE,
    product_id: i.plan.productId,
    sku: i.plan.sku,
    lever: i.plan.lever,
    before_price_cents: from.priceCents ?? null,
    after_price_cents: to.priceCents ?? null,
    before_ad_pct: adCol(from.adPct),
    after_ad_pct: adCol(to.adPct),
    before_text: side(from),
    after_text: side(to),
    status: i.status,
    error: ok ? null : (i.error || "price_undo_failed"),
    created_by: i.createdBy,
    decision_id: i.plan.decisionId,
    undo_of: i.plan.actLogId,
  };
}

// ---------------------------------------------------------------------------
// Multi-variant listings: one Confirm / Undo updates EVERY variant offer of the listing
// ---------------------------------------------------------------------------
// A multi-variation eBay listing (inventory item group) has one offer per variant SKU; products.ebay_offer_id holds
// only one of them. The old path sent products.code as the expected SKU (so update_offer refused with
// STALE_OFFER_RELINK_REQUIRED when ebay_sku is null) and would have changed one variant only. Now every active
// variant offer of the listing (ebay_listing_inventory_cache: ebay_sku + raw_payload_json.offerId) gets its own
// update_offer call with expectedSku = that variant's SKU. If a variant fails, the ones already changed are put back
// (rollback) and the whole act is reported failed. Unresolvable variants refuse the act (fail closed). Still only
// update_offer; the allow-list is unchanged.

export type PriceVariantOffer = { offerId: string; sku: string };
export type PriceWriteCall = { fn: string; action: string; body: Record<string, unknown> };
export type PriceWriteResult = { httpStatus: number; data: unknown; threw: string | null };
export const MAX_PRICE_VARIANTS = 25;

function variantsJson(v: PriceVariantOffer[] | null | undefined): Array<{ offer_id: string; sku: string }> | null {
  return Array.isArray(v) && v.length > 0 ? v.map((x) => ({ offer_id: x.offerId, sku: x.sku })) : null;
}

function cachePayload(v: unknown): Record<string, unknown> | null {
  if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  if (typeof v === "string") {
    try {
      const o = JSON.parse(v);
      return o && typeof o === "object" && !Array.isArray(o) ? o as Record<string, unknown> : null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Every variant offer of the product's live listing, from ebay_listing_inventory_cache rows for that listing.
 * No cache rows: falls back to the product's own offer id + ebay_sku (single-offer listing); with no ebay_sku that is
 * unresolved (refuse). Any active row without an offer id or SKU, or a stored offer id that is not in the list, refuses.
 */
export function resolvePriceVariants(i: {
  productOfferId: unknown;
  listingId: unknown;
  ebaySku: unknown;
  cacheRows: unknown[] | null | undefined;
  cacheError?: unknown;
}): { ok: true; variants: PriceVariantOffer[]; source: "cache" | "product" } | PriceRefusal {
  if (i.cacheError || !Array.isArray(i.cacheRows)) return priceRefusal("variant_offers_lookup_failed", null, i.cacheError ? errDetail(i.cacheError) : "no rows result");
  const productOfferId = nz(i.productOfferId);
  if (!productOfferId) return priceRefusal("missing_offer_id");
  const listingId = nz(i.listingId);
  const rows = i.cacheRows.filter((r) => {
    const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    return !!listingId && nz(o.ebay_item_id) === listingId && String(o.listing_status ?? "").toLowerCase() === "active";
  }) as Array<Record<string, unknown>>;
  if (rows.length === 0) {
    const sku = nz(i.ebaySku);
    if (!sku) return priceRefusal("variant_offers_unresolved", null, "no cached variants and products.ebay_sku is empty");
    return { ok: true, variants: [{ offerId: productOfferId, sku }], source: "product" };
  }
  const variants: PriceVariantOffer[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const offerId = nz(cachePayload(r.raw_payload_json)?.offerId);
    const sku = nz(r.ebay_sku);
    if (!offerId || !sku) return priceRefusal("variant_offers_unresolved", null, "variant " + String(sku ?? "?") + " has no offer id / sku in the cache");
    if (seen.has(offerId)) continue;
    seen.add(offerId);
    variants.push({ offerId, sku });
  }
  if (variants.length > MAX_PRICE_VARIANTS) return priceRefusal("variant_offers_unresolved", null, "more than " + MAX_PRICE_VARIANTS + " variants");
  if (!variants.some((v) => v.offerId === productOfferId)) return priceRefusal("variant_offers_mismatch", null, "stored offer " + productOfferId);
  return { ok: true, variants, source: "cache" };
}

/** update_offer on ebay-manage-listing: one call per variant offer (expectedSku = the variant's SKU; sku = product code for the local DB update). Other calls pass through. */
export function fanOutOfferCall(call: PriceWriteCall, variants: PriceVariantOffer[], productCode: string | null): PriceWriteCall[] {
  if (call.fn !== "ebay-manage-listing" || call.action !== "update_offer") return [call];
  return variants.map((v) => {
    const body: Record<string, unknown> = { ...call.body, offerId: v.offerId, expectedSku: v.sku };
    if (productCode) body.sku = productCode;
    else delete body.sku;
    return { fn: call.fn, action: call.action, body };
  });
}

/** The Best Offer terms body for update_offer (same shape price_undo builds), or null when the side has none / is invalid. */
export function bestOfferTermsBody(b: BestOfferTerms | null | undefined): Record<string, unknown> | null {
  if (!b) return null;
  if (!b.enabled) return { bestOfferEnabled: false };
  const acc = b.autoAcceptCents ?? null;
  const dec = b.autoDeclineCents ?? null;
  if ((acc !== null && !(Number.isInteger(acc) && acc > 0)) || (dec !== null && !(Number.isInteger(dec) && dec > 0))) return null;
  const terms: Record<string, unknown> = { bestOfferEnabled: true };
  if (acc !== null) terms.autoAcceptPrice = usdStr(acc);
  if (dec !== null) terms.autoDeclinePrice = usdStr(dec);
  return terms;
}

/** Calls that put the given side back on each already-fanned-out offer call (rollback / same shape as undo). */
export function rollbackOfferCalls(calls: PriceWriteCall[], lever: DraftLever, side: { priceCents?: number | null; bestOffer?: BestOfferTerms | null }): PriceWriteCall[] {
  return calls.map((c) => {
    if (c.fn !== "ebay-manage-listing" || c.action !== "update_offer") return c;
    const body: Record<string, unknown> = { ...c.body };
    delete body.priceCents;
    delete body.bestOfferTerms;
    if (lever === "ebay_price" && isNum(side.priceCents)) body.priceCents = side.priceCents;
    if (lever === "best_offer") {
      const t = bestOfferTermsBody(side.bestOffer);
      if (t) body.bestOfferTerms = t;
    }
    return { fn: c.fn, action: c.action, body };
  });
}

export type PriceWritesOutcome = {
  wrote: boolean;
  error: string | null;
  note: string | null;
  done: string[];
  rolledBack: string[];
  rollbackFailed: string[];
};

/**
 * Run the calls one at a time. All must land (priceWriteOutcome per call). On the first failure, every call that
 * already landed is rolled back with its rollbackCalls[i] (best effort, reported) and the whole act is a failure.
 */
export async function runPriceWrites(i: {
  calls: PriceWriteCall[];
  rollbackCalls: PriceWriteCall[];
  lever: DraftLever;
  write: (c: PriceWriteCall) => Promise<PriceWriteResult>;
}): Promise<PriceWritesOutcome> {
  const label = (c: PriceWriteCall) => String(c.body.expectedSku ?? c.body.offerId ?? c.action) + "/" + String(c.body.offerId ?? "");
  const done: number[] = [];
  const notes: string[] = [];
  for (let k = 0; k < i.calls.length; k++) {
    const c = i.calls[k];
    const res = await i.write(c);
    const out = priceWriteOutcome(c, i.lever, res);
    if (out.wrote) {
      done.push(k);
      if (out.note) notes.push(out.note);
      continue;
    }
    const rolledBack: string[] = [];
    const rollbackFailed: string[] = [];
    for (const j of [...done].reverse()) {
      const rb = i.rollbackCalls[j];
      if (!rb) {
        rollbackFailed.push(label(i.calls[j]));
        continue;
      }
      const rr = priceWriteOutcome(rb, i.lever, await i.write(rb));
      (rr.wrote ? rolledBack : rollbackFailed).push(label(i.calls[j]));
    }
    let error = (i.calls.length > 1 ? "variant " + label(c) + ": " : "") + (out.error ?? "unknown");
    if (done.length > 0) {
      error += "; rolled back " + rolledBack.length + "/" + done.length + (rolledBack.length ? " (" + rolledBack.join(", ") + ")" : "");
      if (rollbackFailed.length) error += "; ROLLBACK FAILED for " + rollbackFailed.join(", ") + " (live variant values may be mixed; check eBay)";
    }
    return { wrote: false, error, note: null, done: done.map((x) => label(i.calls[x])), rolledBack, rollbackFailed };
  }
  const names = done.map((x) => label(i.calls[x]));
  if (i.calls.length > 1) notes.unshift("updated " + i.calls.length + " variant offers: " + names.join(", "));
  return { wrote: true, error: null, note: notes.length ? notes.join("; ") : null, done: names, rolledBack: [], rollbackFailed: [] };
}
