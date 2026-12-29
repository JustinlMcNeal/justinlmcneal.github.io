// KK Brain seller-initiated offers -- I/O orchestration (brain/42-seller-initiated-offers phase 3).
// Used by brain-safe-act modes seller_offer_preview / seller_offer_confirm (admin) and seller_offer_auto
// (cron secret or exact service key; auth is checked in brain-safe-act handle()). brain-ebay-pulse mode
// seller_offer_tick calls seller_offer_auto over HTTP. Rules live in the pure brainSellerOfferPolicy.ts;
// eBay calls in ebayNegotiation.ts. No Deno globals, no node: imports. Never logs or stores buyer data.
//
// Flow (README Locked decisions): settings (kill switch acts_enabled, act_type_enabled.ebay_seller_offer,
// seller_offer_auto, daily_caps.ebay_seller_offer; unreadable = off) -> find_eligible_items -> products
// (do-not-list fail closed, site-only backorder, frozen coins) + sellable qty + open experiments + send log
// (4-day frequency, open offer, same-day key, sent today) -> planOffers (largest of 15/10/5% clearing the
// plan 54 hard floor) -> auto: send one listing per call, log sent/failed | confirm: draft bell + decision.
// dry_run plans only (no send, no log row, no bell). No undo: eBay cannot recall an offer.

import { getAccessToken } from "./ebayUtils.ts";
import { loadGovernorState } from "./brainGovernor.ts";
import { loadSellableByProductId } from "./brainExperiment.ts";
import { insertDecision, transitionDecision } from "./brainLog.ts";
import { conservativeLabelUsd, conservativeLandedUsd } from "./brainPriceFloor.ts";
import { loadEnvelopePolicyCache, isEnvelopeListing } from "./brainEnvelopeLabel.ts";
import { loadPaidLabelBySku, paidLabelForSku } from "./brainPaidLabel.ts";
import { findEligibleItems, sendOfferToInterestedBuyers, type NegOptions } from "./ebayNegotiation.ts";
import {
  ACT_FLAG,
  collectTickFailures,
  easternDate,
  FREQUENCY_DAYS,
  healthDedupeKey,
  JUDGE_AFTER_DAYS,
  JUDGE_BATCH,
  judgeOffer,
  type JudgeOrderLine,
  OFFER_DURATION_DAYS,
  buildOfferMessage,
  type OfferCandidate,
  planOffers,
  type PlannedOffer,
  resolveDailyCap,
  resolveMode,
  type SkippedOffer,
} from "./brainSellerOfferPolicy.ts";
import { applyOfferContext, compsQuerySkus, diagnosisInputs, marketBySku, offerContextConfigFrom, type OfferContextInputs } from "./growthConsumerCore.ts";

export const SELLER_OFFER_AUTO_MODE = "seller_offer_auto";
export const SELLER_OFFER_PREVIEW_MODE = "seller_offer_preview";
export const SELLER_OFFER_CONFIRM_MODE = "seller_offer_confirm";
export const SELLER_OFFER_TICK_MODE = "seller_offer_tick";
export const LOG_TABLE = "brain_seller_offer_log";
export const ACTOR = "seller-offer";
/** Existing bell theme reused (README: no new theme). payload.kind tells the draft apart. */
export const DRAFT_THEME = "soft_profit";
export const DRAFT_KIND = "seller_offer_draft";

const DAY_MS = 86_400_000;
const clip = (s: unknown, n: number) => String(s ?? "").slice(0, n);
function errMsg(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) return clip((e as { message: unknown }).message, 300);
  return clip(e, 300);
}

// deno-lint-ignore no-explicit-any
type Db = any;

export interface SellerOfferDeps {
  /** OAuth token for the Negotiation API (default: ebayUtils.getAccessToken(service)). */
  accessToken?: () => Promise<string>;
  neg?: NegOptions;
  nowMs?: number;
}

export interface SellerOfferState {
  mode: "off" | "confirm" | "auto";
  cap: number;
  settingsReadable: boolean;
}

/** Settings gate (one read). Unreadable or kill switch off => mode off. */
export async function loadSellerOfferState(service: Db, nowMs: number): Promise<SellerOfferState> {
  const st = await loadGovernorState(service, new Date(nowMs));
  // deno-lint-ignore no-explicit-any
  const s = st as any;
  if (!s?.settingsReadable || !s.settings) return { mode: "off", cap: 0, settingsReadable: false };
  return { mode: resolveMode(s.settings), cap: resolveDailyCap(s.settings), settingsReadable: true };
}

type ProductRow = {
  id: string;
  code: string | null;
  ebay_sku: string | null;
  ebay_listing_id: string | null;
  ebay_status: string | null;
  ebay_price_cents: number | null;
  ebay_ad_rate_pct: number | null;
  ebay_do_not_list: boolean | null;
  name: string | null;
  site_only_backorder: boolean | null;
  ebay_markdown_pct: number | null;
  ebay_markdown_ends_at: string | null;
  unit_cost: unknown;
  weight_g: unknown;
  price: unknown;
};

const PRODUCT_COLS =
  "id, code, name, ebay_sku, ebay_listing_id, ebay_status, ebay_price_cents, ebay_ad_rate_pct, ebay_do_not_list, site_only_backorder, ebay_markdown_pct, ebay_markdown_ends_at, unit_cost, weight_g, price";

function listPriceCents(p: ProductRow): number {
  const c = Number(p.ebay_price_cents);
  if (Number.isFinite(c) && c > 0) return Math.round(c);
  return 0; // unknown eBay price => invalid_price skip (never guess from the site price)
}

/**
 * Plan 72 phase 7: read the growth config flag; only when it is true also read latest diagnoses and plan 71
 * market context. Any read error or missing row = null = today's behavior (fail closed to unchanged).
 */
async function loadOfferContextInputs(service: Db, candidates: OfferCandidate[]): Promise<OfferContextInputs | null> {
  try {
    const cfg = await service.from("brain_growth_config").select("*").eq("id", 1).maybeSingle();
    if (cfg.error || !cfg.data || cfg.data.offer_context_enabled !== true) return null;
    const mc = await service.from("brain_market_comps_config").select("max_comps_age_days").eq("id", 1).maybeSingle();
    const maxAge = mc.error ? null : mc.data?.max_comps_age_days ?? null;
    const ids = [...new Set(candidates.map((c) => String(c.listingId)).filter(Boolean))];
    const skus = compsQuerySkus(candidates.map((c) => String(c.sku)).filter(Boolean));
    if (!ids.length) return null;
    const dg = await service.from("brain_listing_diagnoses").select("diag_date, ebay_listing_id, sku, cause, priority_score, evidence").in("ebay_listing_id", ids).order("diag_date", { ascending: false }).limit(2000);
    if (dg.error) return null;
    const mk = skus.length ? await service.from("v_brain_market_comps_context").select("sku, top10_median_landed, active_p25_landed, our_landed_cents, thin_market, comps_age_days").in("sku", skus).limit(2000) : { data: [], error: null };
    if (mk.error) return null;
    return { cfg: offerContextConfigFrom(cfg.data, maxAge), diagnoses: diagnosisInputs(dg.data ?? []), markets: marketBySku(mk.data ?? [], maxAge) };
  } catch {
    return null;
  }
}

export interface BuiltPlan {
  ok: boolean;
  error: string | null;
  eligibleCount: number;
  candidates: OfferCandidate[];
  planned: PlannedOffer[];
  skipped: SkippedOffer[];
  sentToday: number;
  productIdByListing: Map<string, string>;
  nameByListing: Map<string, string>;
}

/**
 * Read-only plan: find_eligible_items + DB reads + planOffers. onlyListingId narrows to one listing (preview /
 * confirm). Throws nothing: a failed eBay or DB read returns ok:false with the error.
 */
export async function buildSellerOfferPlan(service: Db, state: SellerOfferState, deps: SellerOfferDeps, onlyListingId: string | null = null): Promise<BuiltPlan> {
  const nowMs = deps.nowMs ?? Date.now();
  const empty: BuiltPlan = { ok: false, error: null, eligibleCount: 0, candidates: [], planned: [], skipped: [], sentToday: 0, productIdByListing: new Map(), nameByListing: new Map() };
  try {
    const token = deps.accessToken ? await deps.accessToken() : await getAccessToken(service);
    const el = await findEligibleItems(token, deps.neg ?? {});
    if (!el.ok) return { ...empty, error: "find_eligible_failed: http " + el.status + " " + clip(el.error, 160) };
    let ids = el.listingIds;
    if (onlyListingId) ids = ids.filter((i) => i === onlyListingId);
    // Listing ids we know but eBay did not return still show as not_ebay_eligible for the one-listing paths.
    const lookupIds = onlyListingId ? [onlyListingId] : ids;
    if (!lookupIds.length) return { ...empty, ok: true, eligibleCount: el.listingIds.length };

    const pr = await service.from("products").select(PRODUCT_COLS).in("ebay_listing_id", lookupIds).limit(1000);
    if (pr.error) return { ...empty, error: "products_unreadable: " + errMsg(pr.error) };
    const products = (pr.data ?? []) as ProductRow[];
    const byListing = new Map<string, ProductRow>();
    for (const p of products) if (p.ebay_listing_id) byListing.set(String(p.ebay_listing_id), p);

    const productIds = products.map((p) => p.id).filter(Boolean);
    const sellable = productIds.length ? await loadSellableByProductId(service, productIds) : new Map<string, number>();
    const skus = [...new Set(products.flatMap((p) => [String(p.code ?? ""), String(p.ebay_sku ?? "")]).filter(Boolean))];
    const ex = skus.length
      ? await service.from("brain_experiments").select("sku").in("sku", skus).in("status", ["proposed", "active"]).eq("is_test", false)
      : { data: [], error: null };
    if (ex.error) return { ...empty, error: "experiments_unreadable: " + errMsg(ex.error) };
    const openSkus = new Set(((ex.data ?? []) as Array<{ sku: string | null }>).map((r) => String(r.sku ?? "")).filter(Boolean));

    const since = new Date(nowMs - FREQUENCY_DAYS * DAY_MS).toISOString();
    const lg = await service
      .from(LOG_TABLE)
      .select("listing_id, status, sent_at, expires_at, idempotency_key, eastern_date, is_test")
      .in("listing_id", lookupIds)
      .in("status", ["drafted", "sent"])
      .eq("is_test", false)
      .gte("created_at", since)
      .limit(2000);
    if (lg.error) return { ...empty, error: "log_unreadable: " + errMsg(lg.error) };
    const eDate = easternDate(nowMs);
    const day = await service.from(LOG_TABLE).select("id", { count: "exact", head: true }).eq("status", "sent").eq("is_test", false).eq("eastern_date", eDate);
    if (day.error) return { ...empty, error: "log_unreadable: " + errMsg(day.error) };
    const sentToday = Number(day.count ?? 0);
    const lastSent = new Map<string, string>();
    const openUntil = new Map<string, string>();
    const keysToday = new Set<string>();
    for (const r of (lg.data ?? []) as Array<{ listing_id: string; status: string; sent_at: string | null; expires_at: string | null; idempotency_key: string; eastern_date: string }>) {
      if (r.eastern_date === eDate) keysToday.add(r.idempotency_key);
      if (r.status === "sent" && r.sent_at) {
        const prev = lastSent.get(r.listing_id);
        if (!prev || r.sent_at > prev) lastSent.set(r.listing_id, r.sent_at);
        if (r.expires_at) {
          const pu = openUntil.get(r.listing_id);
          if (!pu || r.expires_at > pu) openUntil.set(r.listing_id, r.expires_at);
        }
      }
    }

    const variantByProduct = new Map<string, Array<{ is_active?: boolean | null; unit_cost_override_cents?: unknown; weight_g_override?: unknown }>>();
    if (productIds.length) {
      const vr = await service.from("product_variants").select("product_id, is_active, unit_cost_override_cents, weight_g_override").in("product_id", productIds);
      if (vr.error) return { ...empty, error: "variant_cost_unreadable: " + errMsg(vr.error) };
      if (Array.isArray(vr.data)) {
        for (const v of vr.data) {
          const pid = String(v.product_id ?? "");
          if (!pid) continue;
          const list = variantByProduct.get(pid) ?? [];
          list.push(v);
          variantByProduct.set(pid, list);
        }
      }
    }
    const paidLabels = skus.length ? await loadPaidLabelBySku(service, skus) : { bySku: new Map(), error: null };
    const seCache = await loadEnvelopePolicyCache(service);
    if (paidLabels.error) return { ...empty, error: paidLabels.error };

    const eligibleSet = new Set(ids);
    const productIdByListing = new Map<string, string>();
    const nameByListing = new Map<string, string>();
    const candidates: OfferCandidate[] = [];
    for (const lid of lookupIds) {
      const p = byListing.get(lid);
      if (!p) {
        // Unknown listing: fail closed (do-not-list unknown, no cost).
        candidates.push({ listingId: lid, sku: "", ebayEligible: eligibleSet.has(lid), listPriceCents: 0, qty: null, doNotList: null, backorder: null, openExperiment: true, floor: { landedUsd: null } });
        continue;
      }
      productIdByListing.set(lid, p.id);
      if (p.name) nameByListing.set(lid, String(p.name));
      const sku = String(p.ebay_sku || p.code || "");
      const mdActive = p.ebay_markdown_ends_at ? Date.parse(p.ebay_markdown_ends_at) > nowMs : false;
      const md = mdActive ? Number(p.ebay_markdown_pct) : 0;
      candidates.push({
        listingId: lid,
        sku,
        ebayEligible: eligibleSet.has(lid) && p.ebay_status === "active",
        listPriceCents: listPriceCents(p),
        markdownPct: Number.isFinite(md) && md > 0 ? md : 0,
        qty: sellable.has(p.id) ? (sellable.get(p.id) ?? 0) : null,
        doNotList: p.ebay_do_not_list === false ? false : (p.ebay_do_not_list === true ? true : null),
        backorder: p.site_only_backorder === true ? true : false,
        siteOnly: p.site_only_backorder === true,
        openExperiment: openSkus.has(String(p.code ?? "")) || openSkus.has(String(p.ebay_sku ?? "")),
        lastOfferSentAt: lastSent.get(lid) ?? null,
        openOfferUntil: openUntil.get(lid) ?? null,
        floor: {
          landedUsd: conservativeLandedUsd(p, variantByProduct.get(String(p.id)) ?? []),
          labelUsd: conservativeLabelUsd(p.weight_g, paidLabelForSku(paidLabels.bySku, p.code, p.ebay_sku).avgUsd, paidLabelForSku(paidLabels.bySku, p.code, p.ebay_sku).lastUsd, { standardEnvelope: isEnvelopeListing(seCache, p), envelopePaidUsd: seCache.envelopePaidUsd }),
          standardEnvelope: isEnvelopeListing(seCache, p),
          envelopePaidUsd: seCache.envelopePaidUsd,
          weightG: Number.isFinite(Number(p.weight_g)) ? Number(p.weight_g) : null,
          adPct: Number.isFinite(Number(p.ebay_ad_rate_pct)) ? Number(p.ebay_ad_rate_pct) : 0,
        },
      });
    }
    // Plan 72 phase 7: offer context only when brain_growth_config.offer_context_enabled is true (ships false)
    // and plan 71 comps are fresh and not thin; otherwise planOffers runs exactly as before. Read-only.
    const ctxIn = await loadOfferContextInputs(service, candidates);
    const oc = applyOfferContext(candidates, ctxIn);
    const { planned, skipped } = oc.applied && oc.chooser
      ? planOffers(oc.candidates, { nowMs, cap: state.cap, sentToday, keysToday, contextOrder: true, contextChoose: oc.chooser })
      : planOffers(candidates, { nowMs, cap: state.cap, sentToday, keysToday });
    return { ok: true, error: null, eligibleCount: el.listingIds.length, candidates, planned, skipped, sentToday, productIdByListing, nameByListing };
  } catch (e) {
    return { ...empty, error: "plan_failed: " + errMsg(e) };
  }
}

function plannedView(p: PlannedOffer) {
  return { listing_id: p.listingId, sku: p.sku, discount_pct: p.discountPct, list_price_cents: p.listPriceCents, offer_price_cents: p.offerPriceCents, floor_cents: p.floorCents };
}
function skippedView(s: SkippedOffer) {
  return { listing_id: s.listingId, sku: s.sku, reasons: s.reasons, floor_cents: s.floorCents };
}

/** Send one planned offer and log it (sent or failed). Retries live in ebayNegotiation (429/5xx, 2 extra). */
async function sendAndLog(service: Db, p: PlannedOffer, productId: string | null, mode: "auto" | "confirm" | "smoke", deps: SellerOfferDeps, logId: string | null, itemName: string | null = null) {
  const nowMs = deps.nowMs ?? Date.now();
  const token = deps.accessToken ? await deps.accessToken() : await getAccessToken(service);
  const message = buildOfferMessage(itemName, p.discountPct, p.listingId);
  const r = await sendOfferToInterestedBuyers(token, p.listingId, p.discountPct, { ...(deps.neg ?? {}), message });
  const sentAt = new Date(nowMs).toISOString();
  const row: Record<string, unknown> = r.ok
    ? { status: "sent", offer_id: r.offerIds.join(",").slice(0, 500) || null, attempts: Math.min(3, r.attempts), sent_at: sentAt, expires_at: new Date(nowMs + (r.offerDurationDays ?? OFFER_DURATION_DAYS) * DAY_MS).toISOString(), error: null }
    : { status: "failed", attempts: Math.min(3, r.attempts), error: clip("http " + r.status + " " + (r.error ?? ""), 300) };
  let logError: string | null = null;
  if (logId) {
    const u = await service.from(LOG_TABLE).update(row).eq("id", logId);
    if (u.error) logError = errMsg(u.error);
  } else {
    const ins = await service.from(LOG_TABLE).insert({
      listing_id: p.listingId,
      sku: p.sku || null,
      product_id: productId,
      mode,
      discount_pct: p.discountPct,
      list_price_cents: p.listPriceCents,
      offer_price_cents: p.offerPriceCents,
      floor_cents: p.floorCents,
      idempotency_key: p.key,
      eastern_date: easternDate(nowMs),
      ...row,
    });
    if (ins.error) logError = errMsg(ins.error);
  }
  return { listing_id: p.listingId, sku: p.sku, discount_pct: p.discountPct, offer_price_cents: p.offerPriceCents, sent: r.ok, http: r.status, offers: r.offerIds.length, error: r.ok ? null : clip(r.error, 200), log_error: logError, message, allow_counter_offer: r.allowCounterOffer, counter_fallback: r.counterFallback, offer_duration_days: r.offerDurationDays };
}

/** Confirm path: one drafted log row + one bell + one proposed decision per planned offer. */
async function draftOne(service: Db, p: PlannedOffer, productId: string | null, nowMs: number) {
  const eDate = easternDate(nowMs);
  const dedupeKey = "seller-offer-draft:" + p.listingId + ":" + eDate;
  const ins = await service.from(LOG_TABLE).insert({
    listing_id: p.listingId,
    sku: p.sku || null,
    product_id: productId,
    mode: "confirm",
    status: "drafted",
    discount_pct: p.discountPct,
    list_price_cents: p.listPriceCents,
    offer_price_cents: p.offerPriceCents,
    floor_cents: p.floorCents,
    idempotency_key: p.key,
    eastern_date: eDate,
  }).select("id").maybeSingle();
  if (ins.error) return { listing_id: p.listingId, drafted: false, error: errMsg(ins.error) };
  const logId = ins.data?.id ?? null;
  const usd = (c: number) => "$" + (c / 100).toFixed(2);
  const title = "Send " + p.discountPct + "% offer to watchers: " + (p.sku || p.listingId);
  const detail = clip("eBay says this listing has interested buyers. Offer " + usd(p.offerPriceCents) + " (" + p.discountPct + "% off " + usd(p.listPriceCents) + "), floor " + usd(p.floorCents) + ", lasts " + OFFER_DURATION_DAYS + " days. eBay cannot recall a sent offer.", 900);
  const propose = "Confirm to send this one seller offer (seller_offer_confirm).";
  try {
    const dec = await insertDecision(service, {
      actor: ACTOR,
      lever: "price",
      usage_class: "light",
      status: "proposed",
      sku: p.sku || null,
      platform: "ebay",
      dedupe_key: dedupeKey,
      issue_key: "seller-offer-draft",
      proposal: propose,
      rationale: detail,
      metrics_before: { plan: "brain/42", listing_id: p.listingId, discount_pct: p.discountPct, offer_price_cents: p.offerPriceCents, floor_cents: p.floorCents, list_price_cents: p.listPriceCents },
    });
    const n = await service.from("brain_notifications").upsert({
      dedupe_key: dedupeKey,
      theme: DRAFT_THEME,
      severity: "action",
      sku: p.sku || null,
      title,
      detail,
      propose,
      created_for_date: eDate,
      decision_id: dec.id,
      payload: { kind: DRAFT_KIND, plan: "brain/42", log_id: logId, listing_id: p.listingId, sku: p.sku, discount_pct: p.discountPct, offer_price_cents: p.offerPriceCents, floor_cents: p.floorCents, list_price_cents: p.listPriceCents, confirm_mode: SELLER_OFFER_CONFIRM_MODE },
    }, { onConflict: "dedupe_key", ignoreDuplicates: true }).select("id");
    if (logId) await service.from(LOG_TABLE).update({ decision_id: dec.id }).eq("id", logId);
    const nid = Array.isArray(n.data) && n.data.length ? n.data[0].id : null;
    return { listing_id: p.listingId, drafted: true, log_id: logId, decision_id: dec.id, notification_id: nid, error: n.error ? errMsg(n.error) : null };
  } catch (e) {
    return { listing_id: p.listingId, drafted: true, log_id: logId, error: "bell_failed: " + errMsg(e) };
  }
}

export interface ModeResult { status: number; body: Record<string, unknown> }

/**
 * seller_offer_auto (cron / service key only; auth checked by the caller). Mode auto => send up to the cap;
 * mode confirm => draft bells; mode off => nothing (dry_run still plans so an unarmed run can be checked).
 */
export async function runSellerOfferAuto(service: Db, body: Record<string, unknown> | null, deps: SellerOfferDeps = {}): Promise<ModeResult> {
  const nowMs = deps.nowMs ?? Date.now();
  const dryRun = body?.dry_run === true;
  const base = { ok: true, mode: SELLER_OFFER_AUTO_MODE, dry_run: dryRun, et_date: easternDate(nowMs), health_dedupe_key: healthDedupeKey(easternDate(nowMs)) };
  const state = await loadSellerOfferState(service, nowMs);
  if (!state.settingsReadable && !dryRun) return { status: 200, body: { ...base, run_mode: "off", skipped: "settings_unreadable", sent: 0, drafted: 0, judge: await judgeSellerOffers(service, nowMs) } };
  if (state.mode === "off" && !dryRun) return { status: 200, body: { ...base, run_mode: "off", skipped: "flag_off", sent: 0, drafted: 0, judge: await judgeSellerOffers(service, nowMs) } };
  const plan = await buildSellerOfferPlan(service, state.settingsReadable ? state : { ...state, cap: 0 }, { ...deps, nowMs });
  if (!plan.ok) return { status: 502, body: { ...base, ok: false, run_mode: state.mode, error: plan.error, sent: 0, drafted: 0, judge: dryRun ? null : await judgeSellerOffers(service, nowMs) } };
  const view = { run_mode: state.mode, cap: state.cap, sent_today: plan.sentToday, eligible_on_ebay: plan.eligibleCount, planned: plan.planned.map(plannedView), skipped: plan.skipped.map(skippedView) };
  if (dryRun) return { status: 200, body: { ...base, ...view, sent: 0, drafted: 0, would_send: state.mode === "auto" ? plan.planned.length : 0, would_draft: state.mode === "confirm" ? plan.planned.length : 0 } };

  const results: unknown[] = [];
  let sent = 0, drafted = 0, failed = 0;
  for (const p of plan.planned) {
    const pid = plan.productIdByListing.get(p.listingId) ?? null;
    if (state.mode === "auto") {
      const r = await sendAndLog(service, p, pid, "auto", { ...deps, nowMs }, null, plan.nameByListing.get(p.listingId) ?? null);
      results.push(r);
      if (r.sent) sent++; else failed++;
    } else {
      const r = await draftOne(service, p, pid, nowMs);
      results.push(r);
      if (r.drafted) drafted++; else failed++;
    }
  }
  const judge = await judgeSellerOffers(service, nowMs);
  return { status: 200, body: { ...base, ok: failed === 0, ...view, sent, drafted, failed, results, judge } };
}

/** seller_offer_preview (admin): draft bells for planned offers (optionally one listing). dry_run writes nothing. */
export async function runSellerOfferPreview(service: Db, body: Record<string, unknown> | null, deps: SellerOfferDeps = {}): Promise<ModeResult> {
  const nowMs = deps.nowMs ?? Date.now();
  const dryRun = body?.dry_run === true;
  const listingId = typeof body?.listing_id === "string" && body.listing_id.trim() ? body.listing_id.trim() : null;
  const base = { mode: SELLER_OFFER_PREVIEW_MODE, dry_run: dryRun, listing_id: listingId, et_date: easternDate(nowMs) };
  const state = await loadSellerOfferState(service, nowMs);
  if (!state.settingsReadable) return { status: 503, body: { ok: false, ...base, error: "settings_unreadable" } };
  if (state.mode === "off" && !dryRun) return { status: 403, body: { ok: false, ...base, error: "act_disabled", reason: "acts_enabled and act_type_enabled." + ACT_FLAG + " must be true." } };
  const plan = await buildSellerOfferPlan(service, state, { ...deps, nowMs }, listingId);
  if (!plan.ok) return { status: 502, body: { ok: false, ...base, error: plan.error } };
  const view = { cap: state.cap, sent_today: plan.sentToday, planned: plan.planned.map(plannedView), skipped: plan.skipped.map(skippedView) };
  if (dryRun) return { status: 200, body: { ok: true, ...base, ...view, drafted: 0 } };
  const results = [];
  for (const p of plan.planned) results.push(await draftOne(service, p, plan.productIdByListing.get(p.listingId) ?? null, nowMs));
  return { status: 200, body: { ok: results.every((r) => r.drafted), ...base, ...view, drafted: results.filter((r) => r.drafted).length, results } };
}

/**
 * seller_offer_confirm (admin): sends the ONE offer behind a drafted bell. Re-plans that listing first (fresh
 * find_eligible_items, floor, frequency, cap); refuses when it no longer qualifies or the discount changed.
 */
export async function runSellerOfferConfirm(service: Db, body: Record<string, unknown> | null, deps: SellerOfferDeps = {}): Promise<ModeResult> {
  const nowMs = deps.nowMs ?? Date.now();
  const base = { mode: SELLER_OFFER_CONFIRM_MODE };
  const nid = typeof body?.notification_id === "string" ? body.notification_id : null;
  let logId = typeof body?.log_id === "string" ? body.log_id : null;
  if (!nid && !logId) return { status: 400, body: { ok: false, ...base, error: "missing_id", reason: "Send notification_id (the draft bell) or log_id." } };
  if (nid) {
    const n = await service.from("brain_notifications").select("id, payload").eq("id", nid).maybeSingle();
    if (n.error || !n.data) return { status: 404, body: { ok: false, ...base, error: "notification_not_found" } };
    const pl = (n.data.payload ?? {}) as Record<string, unknown>;
    if (pl.kind !== DRAFT_KIND || typeof pl.log_id !== "string") return { status: 400, body: { ok: false, ...base, error: "not_a_seller_offer_draft" } };
    logId = pl.log_id;
  }
  const lr = await service.from(LOG_TABLE).select("id, listing_id, sku, product_id, status, discount_pct, decision_id, eastern_date").eq("id", logId).maybeSingle();
  if (lr.error || !lr.data) return { status: 404, body: { ok: false, ...base, error: "draft_not_found" } };
  const row = lr.data as { id: string; listing_id: string; sku: string | null; product_id: string | null; status: string; discount_pct: number | null; decision_id: string | null; eastern_date: string };
  if (row.status !== "drafted") return { status: 409, body: { ok: false, ...base, error: "draft_not_open", status_now: row.status } };
  const state = await loadSellerOfferState(service, nowMs);
  if (!state.settingsReadable) return { status: 503, body: { ok: false, ...base, error: "settings_unreadable" } };
  if (state.mode === "off") return { status: 403, body: { ok: false, ...base, error: "act_disabled" } };
  // The drafted row itself holds today's key; replan ignoring it, then use the row (update drafted -> sent).
  const plan = await buildSellerOfferPlan(service, state, { ...deps, nowMs }, row.listing_id);
  if (!plan.ok) return { status: 502, body: { ok: false, ...base, error: plan.error } };
  const sk = plan.skipped.find((s) => s.listingId === row.listing_id);
  const reasons = sk ? sk.reasons.filter((r) => !(r === "already_today" && row.eastern_date === easternDate(nowMs))) : [];
  let p = plan.planned.find((x) => x.listingId === row.listing_id) ?? null;
  if (!p && sk && reasons.length === 0) {
    // Only the same-day key (this draft) blocked it: re-run the pure plan without that key.
    const again = planOffers(plan.candidates.filter((c) => c.listingId === row.listing_id), { nowMs, cap: state.cap, sentToday: plan.sentToday, keysToday: new Set() });
    p = again.planned[0] ?? null;
    if (!p) return { status: 409, body: { ok: false, ...base, error: "no_longer_eligible", reasons: again.skipped[0]?.reasons ?? [] } };
  }
  if (!p) return { status: 409, body: { ok: false, ...base, error: "no_longer_eligible", reasons } };
  if (row.discount_pct !== p.discountPct) return { status: 409, body: { ok: false, ...base, error: "discount_changed", drafted_pct: row.discount_pct, now_pct: p.discountPct } };
  await service.from(LOG_TABLE).update({ offer_price_cents: p.offerPriceCents, floor_cents: p.floorCents, list_price_cents: p.listPriceCents }).eq("id", row.id);
  if (row.decision_id) {
    try { await transitionDecision(service, row.decision_id, "approved", "Confirmed seller offer"); } catch { /* decision trail only */ }
  }
  const r = await sendAndLog(service, p, row.product_id, "confirm", { ...deps, nowMs }, row.id, plan.nameByListing.get(p.listingId) ?? null);
  if (row.decision_id) {
    try { await transitionDecision(service, row.decision_id, r.sent ? "acted" : "failed", r.sent ? "Seller offer sent" : clip("Send failed: " + r.error, 200)); } catch { /* decision trail only */ }
  }
  return { status: r.sent ? 200 : 502, body: { ok: r.sent, ...base, ...r } };
}


/** One health decision + bell per Eastern day (dedupe seller-offer-fail:<eastern_date>). Never throws. */
export async function writeSellerOfferHealthNote(service: Db, info: { reason: string; listings?: string[]; failures?: string[] }, nowMs: number): Promise<{ written: boolean; dedupe_key: string; error: string | null }> {
  const day = easternDate(nowMs);
  const dedupeKey = healthDedupeKey(day);
  const listings = (info.listings ?? []).filter(Boolean).slice(0, 10);
  const failures = (info.failures ?? []).map((f) => clip(f, 160)).slice(0, 10);
  const title = "Seller offers to watchers need a look";
  const detail = clip("The automatic eBay seller-offer tick hit a problem (" + info.reason + (listings.length ? "; listings " + listings.join(", ") : "") + ").", 900);
  const propose = "Check brain_seller_offer_log (status failed, error) and the eBay token / Negotiation API; the next tick retries.";
  try {
    const res = await insertDecision(service, {
      actor: ACTOR,
      lever: "health",
      usage_class: "light",
      status: "proposed",
      platform: "ebay",
      dedupe_key: dedupeKey,
      issue_key: "seller-offer-fail",
      proposal: propose,
      rationale: detail,
      metrics_before: { plan: "brain/42", reason: info.reason, listings, failures },
    });
    const { data, error } = await service.from("brain_notifications").upsert({
      dedupe_key: dedupeKey,
      theme: "health",
      severity: "action",
      sku: null,
      title,
      detail,
      propose,
      created_for_date: day,
      decision_id: res.id,
      payload: { item_id: "seller-offer-fail", propose_only: true, plan: "brain/42", reason: info.reason, listings, failures },
    }, { onConflict: "dedupe_key", ignoreDuplicates: true }).select("dedupe_key");
    if (error) return { written: false, dedupe_key: dedupeKey, error: errMsg(error) };
    return { written: Array.isArray(data) && data.length > 0, dedupe_key: dedupeKey, error: null };
  } catch (e) {
    return { written: false, dedupe_key: dedupeKey, error: errMsg(e) };
  }
}

// END brain/42-seller-initiated-offers phase 3

// BEGIN brain/42-seller-initiated-offers phase 4 -- judge outcomes
// Runs inside seller_offer_auto on every real (non dry_run) tick, after sends. Reads sent offers older than 3 days
// with judged_at null, matches eBay orders by product code (line_items_raw has no listing id) and settled profit
// from v_order_summary_plus (plan 47 true profit), then sets judged_at / outcome / order_id / sale_price_cents /
// profit_cents (guarded by judged_at IS NULL, so a retry never re-judges). Never throws; ok:false feeds the
// tick health note (seller-offer-fail:<eastern_date>). No buyer data read or stored.

export { collectTickFailures };

export interface JudgeSummary { ok: boolean; due: number; judged: number; converted: number; not_converted: number; errors: string[]; error: string | null; }

const toNum = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export async function judgeSellerOffers(service: Db, nowMs: number, limit = JUDGE_BATCH): Promise<JudgeSummary> {
  const out: JudgeSummary = { ok: true, due: 0, judged: 0, converted: 0, not_converted: 0, errors: [], error: null };
  const fail = (e: string): JudgeSummary => ({ ...out, ok: false, error: clip(e, 300) });
  try {
    const cutoff = new Date(nowMs - JUDGE_AFTER_DAYS * DAY_MS).toISOString();
    const lr = await service
      .from(LOG_TABLE)
      .select("id, listing_id, sku, product_id, offer_price_cents, sent_at")
      .eq("status", "sent")
      .is("judged_at", null)
      .eq("is_test", false)
      .lte("sent_at", cutoff)
      .order("sent_at", { ascending: true })
      .limit(limit);
    if (lr.error) return fail("log_unreadable: " + errMsg(lr.error));
    const rows = (lr.data ?? []) as Array<{ id: string; listing_id: string; sku: string | null; product_id: string | null; offer_price_cents: number | null; sent_at: string | null }>;
    out.due = rows.length;
    if (!rows.length) return out;

    const pids = [...new Set(rows.map((r) => r.product_id).filter((x): x is string => !!x))];
    const codeByPid = new Map<string, string>();
    if (pids.length) {
      const pr = await service.from("products").select("id, code").in("id", pids);
      if (pr.error) return fail("products_unreadable: " + errMsg(pr.error));
      for (const p of (pr.data ?? []) as Array<{ id: string; code: string | null }>) if (p.code) codeByPid.set(p.id, String(p.code));
    }
    const codeOf = (r: { product_id: string | null; sku: string | null }) => String((r.product_id && codeByPid.get(r.product_id)) || r.sku || "").trim();
    const codes = [...new Set(rows.map(codeOf).filter(Boolean))];
    const sentMs = rows.map((r) => Date.parse(String(r.sent_at))).filter((t) => Number.isFinite(t));

    const lines: JudgeOrderLine[] = [];
    if (codes.length && sentMs.length) {
      const fromIso = new Date(Math.min(...sentMs)).toISOString();
      const toIso = new Date(Math.max(...sentMs) + JUDGE_AFTER_DAYS * DAY_MS).toISOString();
      const li = await service
        .from("line_items_raw")
        .select("stripe_checkout_session_id, product_id, unit_price_cents, post_discount_unit_price_cents, order_date")
        .in("product_id", codes)
        .like("stripe_checkout_session_id", "ebay_%")
        .gte("order_date", fromIso)
        .lte("order_date", toIso)
        .limit(2000);
      if (li.error) return fail("line_items_unreadable: " + errMsg(li.error));
      const hit = (li.data ?? []) as Array<{ stripe_checkout_session_id: string; product_id: string | null; unit_price_cents: unknown; post_discount_unit_price_cents: unknown; order_date: string | null }>;
      const sessions = [...new Set(hit.map((l) => String(l.stripe_checkout_session_id)))];
      const codesBySession = new Map<string, string[]>();
      const profitBySession = new Map<string, number | null>();
      for (let i = 0; i < sessions.length; i += 200) {
        const chunk = sessions.slice(i, i + 200);
        const all = await service.from("line_items_raw").select("stripe_checkout_session_id, product_id").in("stripe_checkout_session_id", chunk);
        if (all.error) return fail("line_items_unreadable: " + errMsg(all.error));
        for (const l of (all.data ?? []) as Array<{ stripe_checkout_session_id: string; product_id: string | null }>) {
          const k = String(l.stripe_checkout_session_id);
          if (!codesBySession.has(k)) codesBySession.set(k, []);
          codesBySession.get(k)!.push(String(l.product_id ?? "").trim().toUpperCase());
        }
        const so = await service.from("v_order_summary_plus").select("stripe_checkout_session_id, profit_cents").in("stripe_checkout_session_id", chunk);
        if (so.error) return fail("profit_unreadable: " + errMsg(so.error));
        for (const o of (so.data ?? []) as Array<{ stripe_checkout_session_id: string; profit_cents: unknown }>) {
          profitBySession.set(String(o.stripe_checkout_session_id), toNum(o.profit_cents));
        }
      }
      for (const l of hit) {
        const sid = String(l.stripe_checkout_session_id);
        const code = String(l.product_id ?? "").trim();
        const allCodes = codesBySession.get(sid) ?? [];
        lines.push({
          sessionId: sid,
          code,
          orderDate: l.order_date ?? null,
          unitPriceCents: toNum(l.post_discount_unit_price_cents) ?? toNum(l.unit_price_cents),
          onlyThisProduct: allCodes.length > 0 && allCodes.every((c) => c === code.toUpperCase()),
          profitCents: profitBySession.get(sid) ?? null,
        });
      }
    }

    const judgedAt = new Date(nowMs).toISOString();
    for (const r of rows) {
      const res = judgeOffer(r, codeOf(r), lines, nowMs);
      if (!res) continue;
      const u = await service
        .from(LOG_TABLE)
        .update({ judged_at: judgedAt, outcome: res.outcome, order_id: res.order_id, sale_price_cents: res.sale_price_cents, profit_cents: res.profit_cents })
        .eq("id", r.id)
        .is("judged_at", null);
      if (u.error) {
        out.errors.push(clip(r.listing_id + ": " + errMsg(u.error), 160));
        continue;
      }
      out.judged++;
      if (res.outcome === "converted") out.converted++;
      else out.not_converted++;
    }
    if (out.errors.length) {
      out.ok = false;
      out.error = "update_failed: " + out.errors.length;
    }
    return out;
  } catch (e) {
    return fail("judge_failed: " + errMsg(e));
  }
}

// END brain/42-seller-initiated-offers phase 4
