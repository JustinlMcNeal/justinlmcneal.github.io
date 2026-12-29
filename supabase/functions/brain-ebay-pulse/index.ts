// brain-ebay-pulse — KK Brain eBay Pulse v1 (sense → propose email; actionable gate).
// mode:"store" (brain/03-notifications phase 3) writes today's items to brain_notifications
// for the admin bell; dry_run:true returns the rows without writing. Email path is parked/unchanged.
// brain/05-decision-log phase 7: store also logs one proposed brain_decisions row per bell row
// (dedupe_key = bell key, so re-runs add zero decisions) and stamps decision_id on the bell.
// Proposals fail open: a decision error never blocks the bell write (decision_errors in JSON).
// Phase 8: store (not preview/dry_run) then calls brain_expire_open_decisions (14-day age rule only,
// p_apply_cleared always false) and reports expired_count; an RPC error is logged, never fatal.
// brain/06-sku-score phase 7: mode:"score" (light class) runs the nightly SKU score job BEFORE sensors
// (no sensors, no email, no eBay). dry_run:true writes nothing; a source/compute abort returns 500.
// brain/06-sku-score phase 8: store/preview/send rank sensor items with rankPulseItemsByScore (severity
// tier first) using loadSkuScoresForPulse (fail-open: missing/stale/error => sensor order), stamp score
// meta on SKU bell payloads, and report score_ranking in store/preview JSON.
// brain/11-push-and-chat phase 6: (a) mode:"chat" — admin JWT only (cron/service key refused), heavy
// class (governor isHeavyAllowed; paused => usage_heavy_paused, zero writes), branches BEFORE runAllSensors,
// reads an allowlisted Brain column set (no order/customer/reviewer PII), may write one proposed decision
// (actor chat) + one linked warn bell, replies in code (no ai-generate, no marketplace / brain-safe-act
// imports). (b) store: after a successful non-dry_run upsert, ONE admin digest push for newly written
// severity=action rows whose theme is enabled in brain_push_prefs (x-cron-secret; failure => push_error,
// never fails the store). (c) send: skips sendPulseEmail when brain_settings.email_fallback === false.
// brain/12-support-drafts phase 6: mode:"support" — admin JWT only, LIGHT (ignores kill switch / acts_enabled),
// brain/27-policy-guard phase 7: mode:"store" runs checkBrainPolicy per SKU before inserts (blocked SKUs dropped,
// stock_sync/restock only warn, warns => one policy_warning bell). Never writes acts_enabled.
// branches BEFORE runAllSensors; actions paste|approve|reject|copy via _shared/brainSupport.ts (draft row +
// proposed decision + support/action bell + best-effort push). No eBay calls, no send.
// Phase 9: action "ingest" (read-only Message API poll) is runtime-gated by SUPPORT_CAN_READ (false today).
// brain/13-restock-parcel phase 6: mode:"restock" — LIGHT, compute-only calibrate (same auth as store/score),
// branches BEFORE runAllSensors, returns the parcel proposal JSON and writes zero bell rows / decisions.
// The daily store path gets the same proposal from sensorRestockParcel (decision via buildProposalRow).
// brain/17-site-pod phase 7: modes site_fire_sale_preview | site_fire_sale_confirm | site_fire_sale_undo |
// site_backorder_flag — admin JWT only, LIGHT, branch BEFORE runAllSensors via _shared/brainSiteActCore.ts (pure).
// One product-scoped promotions row per confirm; undo sets is_active false; flag-on refuses while eBay/Amazon is live.
// Settings fail closed. No Stripe, no eBay/Amazon calls, no email/push, never creates direct15.
// profit_drift — light, cron secret or admin (same auth as store). brain/25-profit-sot-audit phase 8: branches BEFORE
// runAllSensors and also runs at the end of mode:"store". Compares v_brain_order_profit_parts.profit_cents to
// v_order_summary_plus.profit_cents (30 days). A break writes one decision + one health bell (dedupe
// YYYY-MM-DD:profit-drift, ET date). Clean => writes nothing. Counts and cents only; no buyer data.
// brain/33-market-intel phase 3: modes comps_ingest | comps_void (admin JWT or service key; cron 403). Paste/rows from
// POLICY.md sources only via _shared/marketIntelCore.ts; no outbound HTTP; propose-only gap decisions per SKU per ET day.
import { PHOTO_COVERAGE_CHECK_MODE, runPhotoCoverageCheck, runPhotoCoverageQueuedAdds } from "../_shared/photoCoverageLoad.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { bearerToken, constantTimeEqual, corsHeadersJson, json, requireAdminJson } from "../_shared/amazonAuthUtils.ts";
import { analyticsSensorPairs, runAllSensors } from "../_shared/brainPulseSensors.ts";
import { compareSensorPairs, decideFlagChange, readAnalyticsViewsFlag, writeAnalyticsViewsFlag } from "../_shared/brainAnalyticsCompare.ts";
import {
  buildNotificationRows,
  buildPulsePackage,
  easternDateKey,
  formatPulseHtml,
  formatPulseText,
  pulseEmailConfigured,
  pulseEmailTo,
  sendPulseEmail,
  shouldSendPulse,
} from "../_shared/brainPulseUtils.ts";
import type { BrainNotificationRow } from "../_shared/brainPulseUtils.ts";
import { insertDecision, transitionDecision } from "../_shared/brainLog.ts";
import { loadSkuScoresForPulse, runSkuScore, type PulseSkuScores } from "../_shared/brainScore.ts";
import { rankPulseItemsByScore } from "../_shared/brainScoreCore.ts";
import { buildProposalRow, type DecisionInsert } from "../_shared/brainLogCore.ts";
// brain/63-activity-choices phase 3: quiet auto-lever notes, 14-day Deny snoozes, one live row per issue_key.
import { applyQuiet, filterSnoozed, isSnoozed, issueKeyForRow, planLiveIssueWrites, snoozeKeyForBell } from "../_shared/brainChoiceCore.ts";
import { applyLiveUpdates, loadActiveSnoozes, loadLiveIssues, refreshOpenBell, splitAdvisorDigest } from "../_shared/brainChoice.ts";
import {
  autoRevertAllowed,
  baselineFromOrders,
  cancelStaleProposals,
  evaluateActiveExperiments,
  writeExperimentEvalHealth,
  writeExperimentReviewNote,
  loadSellableByProductId,
  loadSkuScores,
  loadWindowOrders,
} from "../_shared/brainExperiment.ts";
import { supabaseFamilyStore, writeFamilyCloses } from "../_shared/familyListingLearningClose.ts";
import { runRevivePass, writeReviveFailHealth, type ReviveAutoFlags, type ReviveHandoff } from "../_shared/brainRevive.ts";
import { loadGovernorState } from "../_shared/brainGovernor.ts";
import { createSupportDraft, ingestSupportMessages, isSupportAction, moveSupportDraft, parsePasteBody, SupportError } from "../_shared/brainSupport.ts";
import { EBAY_API, getAccessToken, getAppToken } from "../_shared/ebayUtils.ts";
import {
  buildTrafficUrl,
  classifyTrafficError,
  importDays,
  parseTrafficReport,
  toMetricDate,
  safeDetail as safeTrafficDetail,
  TRAFFIC_MARKETPLACE,
  type TrafficImportStatus,
  type TrafficRow,
} from "../_shared/ebayTrafficReport.ts";
import {
  compareProfitDrift,
  PROFIT_DRIFT_ISSUE_KEY,
  PROFIT_DRIFT_WINDOW_DAYS,
  profitDriftDedupeKey,
  type ProfitDriftResult,
  type ProfitRow,
} from "../_shared/brainProfitDriftCore.ts";
import { buildRestockParcelProposal } from "../_shared/parcelProposal.ts";
import { PARCEL_DRAFT_MODE, runParcelDraft } from "../_shared/parcelDraftWrite.ts";
import { runSeasonScan, runSeasonUpsert } from "../_shared/brainSeasonMode.ts";
import { runReviewQuality } from "../_shared/brainReviewQuality.ts";
import { isMileageMode, runMileageMode, type MileageMode } from "../_shared/brainMileage.ts";
import {
  type BrainPolicyResult,
  buildPolicyIngestRows,
  complianceDecommissionedRead,
  checkBrainPolicy,
  ingestErrorLabel,
  POLICY_INGEST_GETS,
  POLICY_INGEST_MODE,
  POLICY_INGEST_NOT_CONFIGURED,
  POLICY_INGEST_TOKEN_LINE,
  type PolicyIngestRead,
  planPulsePolicyFilter,
  POLICY_WARNING_THEME,
  pulseChannelForTheme,
  pulsePolicyKey,
  type PulsePolicyPlan,
  summarizeSellerStandards,
  summarizeViolationSummary,
} from "../_shared/brainPolicy.ts";
import { isSiteActMode, runSiteAct, type SiteActMode } from "../_shared/brainSiteActCore.ts";
import { conservativeLabelUsd, conservativeLandedUsd } from "../_shared/brainPriceFloor.ts";
import { loadEnvelopePolicyCache, isEnvelopeListing } from "../_shared/brainEnvelopeLabel.ts";
import { loadPaidLabelBySku, paidLabelForSku } from "../_shared/brainPaidLabel.ts";
import { isCtaMode, runCtaMode, type CtaMode } from "../_shared/brainCtaProposal.ts";
import { isCashflowMode, runCashflowMode, type CashflowMode } from "../_shared/brainCashflowMode.ts";
import { runAutoFireSales } from "../_shared/brainFireSaleAutoCore.ts";
import { runQtyMultiBuyAuto } from "../_shared/brainQtyMultiBuyAuto.ts";
import { trialLandedMath, type TrialMathInput } from "../_shared/brainTrialMath.ts";
import { evaluateTrialCandidate, type ProductsRead, type ProductsRow, type TrialCandidateInput } from "../_shared/brainTrialPolicy.ts";
import type { ImageGapViewRow } from "../_shared/brainImageGap.ts";
import {
  buildImageDraftRows,
  doNotListCleared,
  filterNewCandidates,
  IMAGE_DRAFT_DAILY_CAP,
  IMAGE_DRAFT_THEME,
  IMAGE_GAP_SCAN_MODE,
  IMAGE_GAP_VIEW_COLS,
  rankImageGapCandidates,
  remainingImageDraftSlots,
  type ScanHeatRow,
  type ScanProductRow,
  type ScanWorkspaceRow,
} from "../_shared/brainImageGapScan.ts";
import {
  buildGapProposals,
  buildIngestPlan,
  buildVoidPlan,
  COMPS_VOID_MODE,
  MARKET_INTEL_ACTOR,
  type PricePositionRow,
  type TitleGapRow,
} from "../_shared/marketIntelCore.ts";
import {
  buildParcelGapScanRows,
  buildQtyRaiseScanRows,
  filterNewQtyRaise,
  isRelationMissingError,
  qtyRaiseDoNotListCleared,
  qtyRaiseScanDedupeKey,
  QTY_RAISE_SCAN_MODE,
  QTY_RAISE_THEME,
  QTY_RAISE_VIEW,
  QTY_RAISE_VIEW_COLS,
  rankQtyRaiseCandidates,
  remainingQtyRaiseSlots,
  type QtyRaiseViewRow,
} from "../_shared/brainQtyRaiseScan.ts";
import { QTY_RAISE_SCAN_DAILY_BELL_CAP } from "../_shared/brainQtyRaise.ts";
import {
  PARCEL_APPROVED_STATUS,
  PARCEL_IMPORT_GAP_COLS,
  PARCEL_NOT_RECEIVED_THEME,
  PARCEL_RECEIVE_GAP_VIEW,
  selectParcelReceiveGaps,
  type ParcelImportGapRow,
  type ParcelReceiveGapViewRow,
} from "../_shared/brainParcelReceiveGap.ts";
import {
  easternDate,
  healthDedupeKey,
  HEALTH_FAIL_PREFIX,
  LISTING_CREATE_AUTO_ACT,
  MAX_ATTEMPTS,
  nextRetry,
  WORKER_CLAIM_LIMIT,
} from "../_shared/listingCreateAfterReceiveCore.ts";
import {
  BRIEF_PROFIT_DAYS as TEXT_BRIEF_PROFIT_DAYS,
  CHAMPIONS_TABLE as TEXT_CHAMPIONS_TABLE,
  LISTING_AUTO_MODE,
  loadForwardGate as loadTextForwardGate,
  TRIALS_TABLE as TEXT_TRIALS_TABLE,
  writeTextOptimizeHealthNote,
} from "../_shared/listingTextOptimize.ts";
import {
  draftsAllowed as textDraftsAllowed,
  easternDate as textEasternDate,
  MAX_WRITES_PER_NIGHT as TEXT_MAX_WRITES_PER_NIGHT,
  PULSE_MODE as TEXT_OPTIMIZE_PULSE_MODE,
} from "../_shared/listingTextOptimizeCore.ts";
import {
  buildNightlyCandidates,
  classifyAutoResult,
  NIGHTLY_CALL_TIMEOUT_MS,
  NIGHTLY_CANDIDATE_POOL,
  NIGHTLY_MAX_CALLS,
  NIGHTLY_MIN_CALL_MS,
  NIGHTLY_RUN_BUDGET_MS,
  NIGHTLY_RUN_HOUR_ET,
  nightlyHealthReason,
  nightlyWriteBudget,
  shouldRunAtHour,
  type NightlyChampion,
  type NightlyInput,
  type NightlyProduct,
  type NightlyTrial,
} from "../_shared/listingTextOptimizeNightly.ts";
// brain/66-listing-diagnosis-agent phase 8: text optimizer writes only the reviewed title/description lever.
import {
  applyTextDiagnosis,
  textDiagnosisHold,
  type DiagnosisConsumerRow,
} from "../_shared/listingDiagnosisTextConsumer.ts";
// brain/66-listing-diagnosis-agent phase 9: photo optimizer writes only the reviewed photos lever.
import {
  applyPhotoDiagnosis,
  photoDiagnosisHold,
} from "../_shared/listingDiagnosisPhotoConsumer.ts";
// brain/66-listing-diagnosis-agent phase 10: money optimizer writes only the reviewed price/ads/best_offer lever.
import {
  applyMoneyDiagnosis,
  moneyDiagnosisHold,
} from "../_shared/listingDiagnosisMoneyConsumer.ts";
import type { MoneyDiagnosisRow, MoneyProduct } from "../_shared/listingDiagnosisMoneyConsumer.ts";
import {
  easternDate as photoEasternDate,
  IMAGE_AUTO_MODE,
  NIGHTLY_RUN_HOUR_ET as PHOTO_RUN_HOUR_ET,
  shouldRunAtHour as photoShouldRunAtHour,
  writePhotoOptimizeHealthNote,
} from "../_shared/listingPhotoOptimize.ts";
import {
  MAX_WRITES_PER_NIGHT as PHOTO_MAX_WRITES_PER_NIGHT,
  PULSE_MODE as PHOTO_OPTIMIZE_PULSE_MODE,
} from "../_shared/listingPhotoOptimizeCore.ts";
import {
  CHAMPIONS_TABLE as PRICE_CHAMPIONS_TABLE,
  PRICE_AUTO_APPLY_MODE,
  TRIALS_TABLE as PRICE_TRIALS_TABLE,
  writePriceOptimizeHealthNote,
} from "../_shared/priceOfferOptimize.ts";
import { NIGHTLY_WRITE_CAP as PRICE_NIGHTLY_WRITE_CAP, type Lever as PriceLever } from "../_shared/priceOfferOptimizeCore.ts";
import {
  buildPriceNightlyCandidates,
  NIGHTLY_CANDIDATE_POOL as PRICE_NIGHTLY_CANDIDATE_POOL,
  channelLevers as priceChannelLevers,
  classifyApplyResult as classifyPriceApplyResult,
  easternDate as priceEasternDate,
  NIGHTLY_CALL_TIMEOUT_MS as PRICE_NIGHTLY_CALL_TIMEOUT_MS,
  NIGHTLY_MAX_CALLS as PRICE_NIGHTLY_MAX_CALLS,
  NIGHTLY_MIN_CALL_MS as PRICE_NIGHTLY_MIN_CALL_MS,
  NIGHTLY_RUN_BUDGET_MS as PRICE_NIGHTLY_RUN_BUDGET_MS,
  NIGHTLY_RUN_HOUR_ET as PRICE_NIGHTLY_RUN_HOUR_ET,
  nightlyGate as priceNightlyGate,
  nightlyHealthKey as priceNightlyHealthKey,
  nightlyHealthReason as priceNightlyHealthReason,
  PULSE_MODE as PRICE_OPTIMIZE_PULSE_MODE,
  settleOk as priceSettleOk,
  shouldRunAtHour as priceShouldRunAtHour,
  writesLeft as priceWritesLeft,
  type GateSettings as PriceGateSettings,
  type NightlyChampion as PriceNightlyChampion,
  type NightlyGate as PriceNightlyGateResult,
  type NightlyInput as PriceNightlyInput,
  type NightlyProduct as PriceNightlyProduct,
  type NightlyTrial as PriceNightlyTrial,
} from "../_shared/priceOfferOptimizeNightly.ts";
import { countActiveEbayListings } from "../_shared/optimizerDailyCap.ts";
import { PULSE_MODE as BUNDLE_LISTING_PULSE_MODE, runBundleListingCreatePulse } from "../_shared/bundleListingCreate.ts";
import { isParcelMode, type ParcelMode } from "../_shared/brainParcelInboundCore.ts";
import { runParcelMode } from "../_shared/brainParcelInbound.ts";
import { runLabelCost } from "../_shared/brainLabelCost.ts";
import { runVisibility } from "../_shared/brainVisibilityMode.ts";
import { runMarketComps } from "../_shared/marketCompsMode.ts";
import { GROWTH_SCAN_MODE, runGrowthScan, supabaseGrowthIo } from "../_shared/growthScanMode.ts";
import { LISTING_DIAGNOSE_MODE, runListingDiagnose, supabaseDiagnosisIo } from "../_shared/listingDiagnosisMode.ts";
import { LISTING_REVIEW_MODE, runListingReview, supabaseReviewIo } from "../_shared/listingReviewMode.ts";
import { collectTickFailures, SELLER_OFFER_AUTO_MODE, SELLER_OFFER_TICK_MODE, writeSellerOfferHealthNote } from "../_shared/brainSellerOffer.ts";
import {
  buildEvalResult,
  EVAL_FAIL_PREFIX,
  EVAL_PREFLIGHT_MODE,
  EVAL_WEEKLY_MODE,
  evalFailDedupeKey,
  type GoldenCase,
  isValidActType,
  replayGolden,
} from "../_shared/brainEvalCore.ts";

const LOG_PREFIX = "[brain-ebay-pulse]";

/** "score" = light class (brain/06-sku-score): same CRON_SECRET / admin-JWT auth as the other modes. */
/** "evaluate" = light class (brain/07-learning-loop): nightly experiment judge, same auth, runs before sensors. */
/** "heartbeat" = light class (brain/09-trust-and-seatbelts phase 7): 8 AM ET check that the 7 AM store build fired; runs before sensors. */
/** "chat" = heavy class (brain/11-push-and-chat phase 6): admin JWT only, runs before sensors, no cron. */
/** "support" = light class (brain/12-support-drafts phase 6): admin JWT only, runs before sensors, no cron. */
/** "restock" = light class (brain/13-restock-parcel phase 6): compute-only parcel proposal, runs before sensors, writes nothing. */
/** "profit_drift" = light class (brain/25-profit-sot-audit phase 8): same auth as store, runs before sensors, no new cron. */
/** "policy_ingest" = light class (brain/27-policy-guard phase 10): same auth as store, runs before sensors, never on a cron. */
/** "image_gap_scan" = light class (brain/29-image-pipeline phase 7): same auth as store, runs before sensors, propose-only image_draft bells (max 3/day). */
/** "qty_raise_scan" = light class (brain/30-restock-raise-acts phase 9): same auth as store, runs before sensors, propose-only qty_raise (max QTY_RAISE_SCAN_DAILY_BELL_CAP/day) + parcel_not_received bells. */
/** "listing_create_after_receive" = light class (brain/52-listing-create-after-receive phase 5): same auth as store, runs before sensors, queue worker every 10 min that calls brain-safe-act listing_create_auto. */
/** "listing_text_optimize" = light class (brain/49-listing-text-optimizer phase 5): cron secret or exact service key (admin JWT: dry_run only), runs before sensors, nightly 4 AM ET, calls brain-safe-act listing_auto (settle, then at most 3 writes). */
/** "price_offer_optimize" = light class (brain/54-price-ads-offer-optimizer phase 5): cron secret or exact service key (admin JWT: dry_run only), runs before sensors, daily 6:15 AM ET, calls brain-safe-act price_auto_apply (settle + judge_site, then at most 3 writes). */
/** "listing_photo_optimize" = light class (brain/51-listing-photo-optimizer phase 4): cron secret or exact service key (admin JWT: dry_run only), runs before sensors, nightly 4:30 AM ET, calls brain-safe-act image_auto (settle, pick, then at most 3 real-photo writes). */
type Mode = "preview" | "send" | "store" | "score" | "evaluate" | "heartbeat" | "chat" | "support" | "restock" | "parcel_draft" | "profit_drift" | "policy_ingest" | "image_gap_scan" | "qty_raise_scan" | "listing_create_after_receive" | "listing_text_optimize" | "listing_photo_optimize" | "photo_coverage_check" | "price_offer_optimize" | "bundle_listing_create" | "seller_offer_tick" | "eval_weekly" | "eval_preflight" | ParcelMode | "comps_ingest" | "comps_void" | "analytics_compare" | "analytics_flag" | "season_scan" | "season_upsert" | "traffic_import" | "review_quality" | "label_cost" | "visibility" | "market_comps" | "growth_scan" | "listing_diagnose" | "listing_review" | MileageMode | SiteActMode | TrialMode | CtaMode | CashflowMode;
/** "seller_offer_tick" = light class (brain/42-seller-initiated-offers phase 3): cron secret or exact service key (admin JWT: dry_run only), runs before sensors, every 15 minutes, calls brain-safe-act seller_offer_auto. */

/** "parcel_inbound" = light class (brain/31-parcel-automation phase 4): cron secret or admin, runs before sensors, daily 7:30 AM ET (cron runs only in the 7 AM ET hour), late scan + receive-gap count, parcel_late bells once per parcel per ET day. "parcel_tracking_save" / "parcel_receipt_save" = admin (or exact service key, never cron). See _shared/brainParcelInbound.ts. */

/** Cron auth: x-cron-secret header or Bearer CRON_SECRET (same contract as other digests). */

/** Invoke brain-safe-act mode:"category_auto" from the nightly visibility pass (service key + cron secret). */
async function callSafeActCategoryAuto(
  supabaseUrl: string,
  serviceKey: string,
  cronSecret: string | undefined,
  body: Record<string, unknown>,
): Promise<{ http: number | null; body: Record<string, unknown> | null; error: string | null }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const headers: Record<string, string> = { "content-type": "application/json", authorization: "Bearer " + serviceKey };
    if (cronSecret) headers["x-cron-secret"] = cronSecret;
    const res = await fetch(supabaseUrl + "/functions/v1/brain-safe-act", {
      method: "POST",
      headers,
      body: JSON.stringify({ ...body, mode: "category_auto" }),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let parsed: unknown = null;
    try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }
    return {
      http: res.status,
      body: parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : null,
      error: res.ok ? null : ("HTTP " + res.status + " " + text.slice(0, 200)).trim(),
    };
  } catch (e) {
    return { http: null, body: null, error: e instanceof Error ? e.message : String(e) };
  } finally {
    clearTimeout(timer);
  }
}

function requireCronSecret(req: Request): boolean {
  const secret = Deno.env.get("CRON_SECRET");
  if (!secret) return false;
  if (req.headers.get("x-cron-secret") === secret) return true;
  return (req.headers.get("authorization") || "") === `Bearer ${secret}`;
}

// ---------------------------------------------------------------
// brain/11-push-and-chat phase 6 — digest push, email gate, chat
// ---------------------------------------------------------------

/** Must match supabase/migrations/20261223_brain_push_prefs.sql seeds (unknown theme => no push). */
const BRAIN_PUSH_THEMES = [
  "stock_sync", "multi_buy", "listing_health", "ads", "soft_profit",
  "revive", "velocity", "support", "health", "experiment",
] as const;

function isBrainPushTheme(v: unknown): v is string {
  return typeof v === "string" && (BRAIN_PUSH_THEMES as readonly string[]).includes(v);
}

type DigestResult = {
  attempted: boolean;
  fresh_action: number;
  pushed_items: number;
  themes: string[];
  skipped?: string;
  sent?: number | null;
  push_error?: string;
};

/**
 * One admin digest push for newly written action rows (light class). Never throws:
 * every failure is reported as push_error / skipped so the store response stays ok.
 * Auth = x-cron-secret (send-push forces target "admin" for cron + themed calls). Secret never logged.
 */
async function sendActionDigest(
  service: SupabaseClient,
  supabaseUrl: string,
  cronSecret: string | undefined,
  freshAction: BrainNotificationRow[],
  createdForDate: string,
): Promise<DigestResult> {
  const out: DigestResult = { attempted: false, fresh_action: freshAction.length, pushed_items: 0, themes: [] };
  if (freshAction.length === 0) return { ...out, skipped: "no_fresh_action" };
  try {
    const candidateThemes = [...new Set(freshAction.map((r) => String(r.theme)).filter(isBrainPushTheme))];
    if (candidateThemes.length === 0) return { ...out, skipped: "unknown_theme" };
    const { data: prefs, error: prefsErr } = await service
      .from("brain_push_prefs")
      .select("theme, enabled")
      .in("theme", candidateThemes);
    if (prefsErr) {
      console.warn(LOG_PREFIX, "digest_prefs_unavailable", prefsErr.message);
      return { ...out, skipped: "prefs_unavailable" };
    }
    const enabled = new Set(
      ((prefs || []) as { theme: string; enabled: boolean }[]).filter((p) => p.enabled === true).map((p) => p.theme),
    );
    const items = freshAction.filter((r) => enabled.has(String(r.theme)));
    const themes = candidateThemes.filter((th) => enabled.has(th));
    if (items.length === 0) return { ...out, skipped: "theme_disabled" };
    if (!cronSecret) return { ...out, pushed_items: items.length, themes, push_error: "cron_secret_missing" };

    const n = items.length;
    const lead = items.slice(0, 3).map((r) => r.title).join(" · ");
    const body = n > 3 ? lead + " +" + (n - 3) + " more" : lead;
    out.attempted = true;
    out.pushed_items = n;
    out.themes = themes;
    const res = await fetch(supabaseUrl + "/functions/v1/send-push-notification", {
      method: "POST",
      headers: { "content-type": "application/json", "x-cron-secret": cronSecret },
      body: JSON.stringify({
        title: "KK Brain — " + n + " action item" + (n === 1 ? "" : "s"),
        body: body.slice(0, 180),
        url: "/pages/admin/brain.html#today",
        tag: "brain-action-" + createdForDate,
        target: "admin",
        themes,
      }),
    });
    let payload: Record<string, unknown> = {};
    try {
      payload = (await res.json()) as Record<string, unknown>;
    } catch {
      // non-JSON response; status code below is enough
    }
    if (!res.ok) {
      const msg = "http_" + res.status + (typeof payload.error === "string" ? ":" + payload.error : "");
      console.error(LOG_PREFIX, "digest_push_failed", msg);
      return { ...out, push_error: msg };
    }
    const sent = typeof payload.sent === "number" ? payload.sent : null;
    if (typeof payload.skipped === "string") return { ...out, sent, skipped: payload.skipped };
    return { ...out, sent };
  } catch (e) {
    const msg = errMsg(e);
    console.error(LOG_PREFIX, "digest_push_failed", msg);
    return { ...out, push_error: msg };
  }
}

/** brain_settings.email_fallback; unreadable / missing column => true (email stays on, fail toward delivery). */
async function readEmailFallback(service: SupabaseClient): Promise<{ email_fallback: boolean; check: string }> {
  try {
    const { data, error } = await service.from("brain_settings").select("email_fallback").eq("id", 1).maybeSingle();
    if (error) return { email_fallback: true, check: "unavailable:" + error.message };
    const v = (data as { email_fallback?: unknown } | null)?.email_fallback;
    return { email_fallback: v === false ? false : true, check: "ok" };
  } catch (e) {
    return { email_fallback: true, check: "unavailable:" + errMsg(e) };
  }
}

// Chat read allowlist — never select order / customer / reviewer / buyer columns.
const CHAT_COLS = {
  notifications: "id, theme, severity, sku, title, detail, propose, created_for_date, dismissed_at, acted_at",
  decisions: "id, ts, actor, lever, status, sku, platform, proposal, issue_key, repeat_days",
  actLog: "id, act_type, sku, status, before_qty, after_qty, error, created_at",
  settings: "acts_enabled, usage_week_pct, usage_entered_at, updated_at",
  pushPrefs: "theme, enabled",
  scores: "sku, product_name, overall_score, overall_state, overall_delta_7d",
  experiments: "id, sku, platform, lever, status, days_in, days_left, is_due",
  revive: "sku, platform",
} as const;

type ChatRead = { ok: boolean; rows: Record<string, unknown>[]; error?: string };

async function chatRead(
  q: PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<ChatRead> {
  try {
    const { data, error } = await q;
    if (error) return { ok: false, rows: [], error: error.message };
    return { ok: true, rows: Array.isArray(data) ? (data as Record<string, unknown>[]) : data ? [data as Record<string, unknown>] : [] };
  } catch (e) {
    return { ok: false, rows: [], error: errMsg(e) };
  }
}

/** Small stable hash (FNV-1a) for chat proposal dedupe keys — no node:* imports. */
function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

type ChatIntent = "today" | "decisions" | "acts" | "usage" | "push" | "scores" | "experiments" | "revive" | "help";

function chatIntent(message: string): ChatIntent {
  const m = message.toLowerCase();
  if (/\b(help|what can you)\b/.test(m)) return "help";
  if (/\bdecision|proposal|pending|open\b/.test(m)) return "decisions";
  if (/\bact log|acts?\b|undo|qty change/.test(m)) return "acts";
  if (/usage|budget|kill.?switch|settings|governor/.test(m)) return "usage";
  if (/push|notif.*pref|theme/.test(m)) return "push";
  if (/score|heat|best|worst/.test(m)) return "scores";
  if (/experiment|test(s|ing)?\b/.test(m)) return "experiments";
  if (/revive|relaunch|dead/.test(m)) return "revive";
  return "today";
}

function line(r: Record<string, unknown>, keys: string[]): string {
  return keys.map((k) => r[k]).filter((v) => v !== null && v !== undefined && v !== "").join(" · ");
}

// ---------------------------------------------------------------
// Decision log (brain/05-decision-log phase 7) — mode:"store" only
// ---------------------------------------------------------------

const PULSE_ACTOR = "pulse";

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object" && "message" in e) return String((e as { message?: unknown }).message);
  return String(e);
}

// ---------------------------------------------------------------
// brain/25-profit-sot-audit phase 8 — profit_drift (light)
// ---------------------------------------------------------------

const PROFIT_DRIFT_PAGE = 1000;
const PROFIT_DRIFT_MAX_PAGES = 100;

/** Paged read (no silent row cap): every session in the window, or throw. */
async function readProfitWindow(service: SupabaseClient, view: string, sinceIso: string): Promise<ProfitRow[]> {
  const out: ProfitRow[] = [];
  for (let page = 0; page < PROFIT_DRIFT_MAX_PAGES; page++) {
    const from = page * PROFIT_DRIFT_PAGE;
    const { data, error } = await service
      .from(view)
      .select("stripe_checkout_session_id, profit_cents")
      .gte("order_date", sinceIso)
      .order("stripe_checkout_session_id", { ascending: true })
      .range(from, from + PROFIT_DRIFT_PAGE - 1);
    if (error) throw new Error(view + ": " + error.message);
    const rows = (data || []) as ProfitRow[];
    out.push(...rows);
    if (rows.length < PROFIT_DRIFT_PAGE) return out;
  }
  throw new Error(view + ": more than " + PROFIT_DRIFT_PAGE * PROFIT_DRIFT_MAX_PAGES + " rows in window");
}

type ProfitDriftRun = {
  ok: boolean;
  dry_run: boolean;
  et_date: string;
  dedupe_key: string;
  drift: ProfitDriftResult | null;
  written: number;
  decision_id?: string | null;
  decision_created?: boolean;
  error?: string;
  detail?: string;
};

/**
 * Same helper for mode:"profit_drift" and the end of mode:"store". Clean => writes nothing.
 * Broken (not dry-run) => decision FIRST (lever health, proposed, light), then one health bell
 * (severity action, ON CONFLICT DO NOTHING on dedupe_key). Never writes acts_enabled.
 */
async function runProfitDrift(service: SupabaseClient, opts: { dryRun: boolean }): Promise<ProfitDriftRun> {
  const etDate = easternDateKey();
  const dedupeKey = profitDriftDedupeKey(etDate);
  const base = { dry_run: opts.dryRun, et_date: etDate, dedupe_key: dedupeKey };
  let drift: ProfitDriftResult;
  try {
    const sinceIso = new Date(Date.now() - PROFIT_DRIFT_WINDOW_DAYS * 86_400_000).toISOString();
    const [parts, summary] = await Promise.all([
      readProfitWindow(service, "v_brain_order_profit_parts", sinceIso),
      readProfitWindow(service, "v_order_summary_plus", sinceIso),
    ]);
    drift = compareProfitDrift(parts, summary);
  } catch (e) {
    const msg = errMsg(e);
    console.error(LOG_PREFIX, "profit_drift_read_failed", msg);
    return { ok: false, ...base, drift: null, written: 0, error: "profit_drift_read_failed", detail: msg };
  }
  if (opts.dryRun || !drift.broken) return { ok: true, ...base, drift, written: 0 };

  const title = "Profit tie-out broke (30 days)";
  const detail = "v_brain_order_profit_parts and v_order_summary_plus disagree: " + drift.sessions_off +
    " session(s) off by more than 1 cent, 30-day totals differ by " + drift.total_diff_cents + " cents.";
  const propose = "Run docs/plans/brain/25-profit-sot-audit/TIEOUT.sql read-only and check the profit views before trusting the gate tracker.";

  let decisionId: string;
  let decisionCreated = false;
  try {
    const res = await insertDecision(service, {
      actor: "profit_drift",
      lever: "health",
      usage_class: "light",
      status: "proposed",
      platform: "all",
      dedupe_key: dedupeKey,
      issue_key: PROFIT_DRIFT_ISSUE_KEY,
      proposal: propose,
      rationale: detail,
      metrics_before: { profit_drift: drift },
    });
    decisionId = res.id;
    decisionCreated = res.created;
  } catch (e) {
    const msg = errMsg(e);
    console.error(LOG_PREFIX, "profit_drift_decision_failed", msg);
    return { ok: false, ...base, drift, written: 0, error: "profit_drift_decision_failed", detail: msg };
  }

  const { data: bellData, error: bellErr } = await service
    .from("brain_notifications")
    .upsert({
      dedupe_key: dedupeKey,
      theme: "health",
      severity: "action",
      sku: null,
      title,
      detail,
      propose,
      created_for_date: etDate,
      decision_id: decisionId,
      payload: { item_id: PROFIT_DRIFT_ISSUE_KEY, propose_only: true, profit_drift: drift },
    }, { onConflict: "dedupe_key", ignoreDuplicates: true })
    .select("dedupe_key");
  if (bellErr) {
    console.error(LOG_PREFIX, "profit_drift_bell_failed", bellErr.message);
    return { ok: false, ...base, drift, written: 0, decision_id: decisionId, decision_created: decisionCreated, error: "profit_drift_bell_failed", detail: bellErr.message };
  }
  const { error: linkErr } = await service
    .from("brain_notifications")
    .update({ decision_id: decisionId })
    .eq("dedupe_key", dedupeKey)
    .is("decision_id", null);
  if (linkErr) console.error(LOG_PREFIX, "profit_drift_bell_link_failed", linkErr.message);
  return { ok: true, ...base, drift, written: (bellData || []).length, decision_id: decisionId, decision_created: decisionCreated };
}

/** Store wrapper: fails open so a drift error never fails the 7 AM store build. */
async function runProfitDriftForStore(service: SupabaseClient, dryRun: boolean): Promise<ProfitDriftRun | { ok: false; error: string }> {
  try {
    return await runProfitDrift(service, { dryRun });
  } catch (e) {
    const msg = errMsg(e);
    console.error(LOG_PREFIX, "profit_drift_failed_open", msg);
    return { ok: false, error: msg };
  }
}

/**
 * brain/63 phase 3: store rows -> quiet split (drop / status-only), snooze filter and one-live-row plan.
 * Reads only (snoozes + open proposed decisions); fails open to the old insert-everything behaviour.
 */
async function planStoreChoices(service: SupabaseClient, rows: BrainNotificationRow[]) {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const quiet = applyQuiet(rows);
  const snz = await loadActiveSnoozes(service, nowMs);
  const fs = filterSnoozed(quiet.proposals, snz.rows, nowMs);
  const keys = fs.kept.map((r) => issueKeyForRow(r)).filter((k): k is string => !!k);
  const lv = await loadLiveIssues(service, keys);
  const plan = planLiveIssueWrites(fs.kept, lv.live, nowIso);
  const errors = [snz.error ? "snoozes: " + snz.error : "", lv.error ? "live_issues: " + lv.error : ""].filter(Boolean);
  return {
    quiet,
    plan,
    snoozed: fs.snoozed,
    errors,
    summary: { dropped: quiet.dropped.length, status_only: quiet.status.length, snoozed: fs.snoozed.length, live_updates: plan.updates.length, new_proposals: plan.inserts.length, errors },
  };
}

type DecisionStep = {
  /** bell dedupe_key -> brain_decisions.id */
  ids: Map<string, string>;
  created: number;
  errors: string[];
};

/** Bell rows -> proposed decisions (actor pulse, light, dedupe_key = bell key). Pure. */
function buildStoreProposals(rows: BrainNotificationRow[], errors: string[]): DecisionInsert[] {
  const out: DecisionInsert[] = [];
  for (const r of rows) {
    try {
      out.push(buildProposalRow(r, PULSE_ACTOR));
    } catch (e) {
      errors.push(`proposal_build ${r.dedupe_key}: ${errMsg(e)}`);
    }
  }
  return out;
}

/**
 * Upsert proposed decisions with ignoreDuplicates (existing dedupe_key => nothing written),
 * then read ids back by dedupe_key. brain_decisions_dedupe_key_uidx is a partial unique index,
 * so PostgREST's ON CONFLICT may be rejected (42P10); in that case fall back to insertDecision
 * per row, which is insert + 23505 lookup (see _shared/brainLog.ts). Never throws.
 */
async function logStoreProposals(sb: SupabaseClient, rows: BrainNotificationRow[]): Promise<DecisionStep> {
  const step: DecisionStep = { ids: new Map(), created: 0, errors: [] };
  try {
    const proposals = buildStoreProposals(rows, step.errors);
    if (proposals.length === 0) return step;
    const keys = proposals.map((p) => String(p.dedupe_key));

    const up = await sb
      .from("brain_decisions")
      .upsert(proposals, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("id");
    if (up.error) {
      const code = (up.error as { code?: string }).code;
      const noArbiter = code === "42P10" || /ON CONFLICT specification/i.test(up.error.message ?? "");
      if (!noArbiter) {
        step.errors.push(`decision_upsert: ${up.error.message}`);
        return step;
      }
      for (const p of proposals) {
        try {
          const res = await insertDecision(sb, p);
          step.ids.set(String(p.dedupe_key), res.id);
          if (res.created) step.created += 1;
        } catch (e) {
          step.errors.push(`decision_insert ${p.dedupe_key}: ${errMsg(e)}`);
        }
      }
    } else {
      step.created = (up.data || []).length;
    }

    // Read ids back by dedupe_key (covers rows that already existed from an earlier run).
    const { data, error } = await sb
      .from("brain_decisions")
      .select("id, dedupe_key")
      .in("dedupe_key", keys);
    if (error) {
      step.errors.push(`decision_readback: ${error.message}`);
    } else {
      for (const d of (data || []) as { id: string; dedupe_key: string }[]) step.ids.set(d.dedupe_key, d.id);
    }
  } catch (e) {
    step.errors.push(`decision_step: ${errMsg(e)}`);
  }
  return step;
}

/** Stamp decision_id on existing bell rows that have none (only the keys handled this run). Never throws. */
async function linkExistingBellRows(
  sb: SupabaseClient,
  ids: Map<string, string>,
  errors: string[],
): Promise<number> {
  let linked = 0;
  for (const [dedupeKey, decisionId] of ids) {
    try {
      const { data, error } = await sb
        .from("brain_notifications")
        .update({ decision_id: decisionId })
        .eq("dedupe_key", dedupeKey)
        .is("decision_id", null)
        .select("id");
      if (error) errors.push(`bell_link ${dedupeKey}: ${error.message}`);
      else linked += (data || []).length;
    } catch (e) {
      errors.push(`bell_link ${dedupeKey}: ${errMsg(e)}`);
    }
  }
  return linked;
}

// ---------------------------------------------------------------
// ---------------------------------------------------------------------------
// brain/27-policy-guard phase 7: policy filter before mode:"store" inserts.
// checkBrainPolicy per unique SKU (channel from theme: site_* => site, else ebay). Blocked SKUs are dropped
// from the bell; protective stock themes only warn. Warns become ONE policy_warning bell (decision first,
// decision_id + dedupe_key). Fails closed per SKU; never writes acts_enabled; no eBay call.

type PulsePolicyStep = PulsePolicyPlan<BrainNotificationRow> & { checked: number; lookup_error: string | null };

async function runPulsePolicyFilter(
  service: SupabaseClient,
  rows: BrainNotificationRow[],
  etDate: string,
): Promise<PulsePolicyStep> {
  const targets = new Map<string, { sku: string; channel: string }>();
  for (const r of rows) {
    const sku = typeof r.sku === "string" ? r.sku.trim() : "";
    if (!sku || r.theme === POLICY_WARNING_THEME) continue;
    const channel = pulseChannelForTheme(r.theme);
    targets.set(pulsePolicyKey(channel, sku), { sku, channel });
  }
  const results = new Map<string, BrainPolicyResult>();
  let lookupError: string | null = null;
  if (targets.size) {
    const byCode = new Map<string, { id: string; name: string }>();
    const codes = [...new Set([...targets.values()].map((t) => t.sku))];
    try {
      const { data, error } = await service.from("products").select("id, code, name").in("code", codes);
      if (error) lookupError = error.message;
      else {
        for (const p of (data || []) as { id: string; code: string | null; name: string | null }[]) {
          if (p && p.code) byCode.set(String(p.code), { id: String(p.id), name: String(p.name ?? "") });
        }
      }
    } catch (e) {
      lookupError = errMsg(e);
    }
    for (const [key, t] of targets) {
      const prod = byCode.get(t.sku);
      let r: BrainPolicyResult;
      try {
        r = await checkBrainPolicy({ sb: service, channel: t.channel, productId: prod?.id ?? null, text: prod?.name || null });
      } catch (e) {
        console.error(LOG_PREFIX, "policy_guard_error", errMsg(e));
        const propose = "Policy guard errored; refused (fail closed).";
        r = {
          allowed: false,
          blocks: [{ rule_id: "builtin:guard_error", kind: "guard_error", severity: "block", channel: t.channel, match: null, propose }],
          warns: [],
          refusal: propose,
        };
      }
      results.set(key, r);
    }
  }
  const plan = planPulsePolicyFilter(rows, results, etDate);
  return { ...plan, checked: targets.size, lookup_error: lookupError };
}

function pulsePolicySummary(step: PulsePolicyStep) {
  return {
    checked: step.checked,
    dropped: step.dropped,
    warned_skus: step.warned_skus,
    warn_bell_key: step.warnRows ? step.warnRows.bell.dedupe_key : null,
    lookup_error: step.lookup_error,
  };
}

/** Decision first (lever policy, proposed), then ONE policy_warning bell with decision_id. Idempotent. Never throws. */
async function writePulsePolicyWarning(
  service: SupabaseClient,
  step: PulsePolicyStep,
): Promise<{ written: boolean; decision_id: string | null; error: string | null }> {
  const rows = step.warnRows;
  if (!rows) return { written: false, decision_id: null, error: null };
  try {
    const { data: existing, error: exErr } = await service
      .from("brain_notifications")
      .select("id, decision_id")
      .eq("dedupe_key", rows.bell.dedupe_key)
      .maybeSingle();
    if (exErr) return { written: false, decision_id: null, error: "policy_bell_lookup: " + exErr.message };
    if (existing && existing.decision_id) return { written: false, decision_id: String(existing.decision_id), error: null };
    const decisionId = (await insertDecision(service, rows.decision as unknown as DecisionInsert)).id;
    if (existing) {
      const { error: linkErr } = await service
        .from("brain_notifications")
        .update({ decision_id: decisionId })
        .eq("id", existing.id)
        .is("decision_id", null);
      return { written: false, decision_id: decisionId, error: linkErr ? "policy_bell_link: " + linkErr.message : null };
    }
    const { error: upErr } = await service
      .from("brain_notifications")
      .upsert({ ...rows.bell, decision_id: decisionId }, { onConflict: "dedupe_key", ignoreDuplicates: true });
    if (upErr) return { written: false, decision_id: decisionId, error: "policy_bell_write: " + upErr.message };
    return { written: true, decision_id: decisionId, error: null };
  } catch (e) {
    return { written: false, decision_id: null, error: "policy_warning: " + errMsg(e) };
  }
}

// Expiry (brain/05-decision-log phase 8) — mode:"store" (non-dry-run) only
// ---------------------------------------------------------------

/**
 * Cleared rule stays OFF: Phase 1 found no per-sensor health flag in the pulse package, so we
 * cannot tell "issue gone" from "sensor quiet". Only the 14-day age rule applies.
 */
const EXPIRE_APPLY_CLEARED = false as const;

/** Today's emitted issue keys (same derivation as the proposals). Pure; never throws. */
function liveIssueKeys(rows: BrainNotificationRow[]): string[] {
  const keys = new Set<string>();
  for (const r of rows) {
    try {
      const k = buildProposalRow(r, PULSE_ACTOR).issue_key;
      if (typeof k === "string" && k) keys.add(k);
    } catch {
      // skip: a row that cannot build a proposal has no issue key
    }
  }
  return [...keys];
}

/**
 * Expire stale proposed decisions via brain_expire_open_decisions (service role).
 * The RPC only touches status 'proposed' (never approved) and skips is_test rows.
 * Runs after a successful store step, including a non-actionable day, so the age rule always applies.
 * Never throws: on error it logs and returns expired_count null so store still succeeds.
 */
async function runExpiry(
  sb: SupabaseClient,
  today: string,
  rows: BrainNotificationRow[],
): Promise<{ expired_count: number | null; expire_error: string | null }> {
  try {
    const { data, error } = await sb.rpc("brain_expire_open_decisions", {
      p_today: today,
      p_live_issue_keys: liveIssueKeys(rows),
      p_apply_cleared: EXPIRE_APPLY_CLEARED,
    });
    if (error) {
      console.error(LOG_PREFIX, "decision_expire_failed", error.message);
      return { expired_count: null, expire_error: error.message };
    }
    const n = typeof data === "number" ? data : Number(data);
    return { expired_count: Number.isFinite(n) ? n : 0, expire_error: null };
  } catch (e) {
    const msg = errMsg(e);
    console.error(LOG_PREFIX, "decision_expire_failed", msg);
    return { expired_count: null, expire_error: msg };
  }
}

/** Fail-open score read for Pulse ranking (brain/06-sku-score phase 8). Never throws. */
async function loadPulseScores(sb: SupabaseClient): Promise<PulseSkuScores> {
  try {
    return await loadSkuScoresForPulse(sb);
  } catch (e) {
    const msg = errMsg(e);
    console.error(LOG_PREFIX, "score_read_failed_open", msg);
    return {
      status: "error",
      scores: new Map(),
      meta: new Map(),
      scored_items: 0,
      age_hours: null,
      staleWarn: true,
      staleFallback: true,
      coefficients_version: null,
      error: msg,
    };
  }
}

/** score_ranking summary for store/preview JSON. */
function scoreRankingSummary(s: PulseSkuScores) {
  return {
    status: s.status,
    ranked: !s.staleFallback,
    scored_items: s.scored_items,
    stale: s.staleWarn,
    age_hours: s.age_hours,
    coefficients_version: s.coefficients_version,
    ...(s.error ? { error: s.error } : {}),
  };
}

/** Read-only: how many of these bell keys have no decision yet (dry_run would_log). */
async function countWouldLog(
  sb: SupabaseClient,
  rows: BrainNotificationRow[],
): Promise<{ would_log: number; decision_check: string }> {
  if (rows.length === 0) return { would_log: 0, decision_check: "skipped_no_rows" };
  const { data, error } = await sb
    .from("brain_decisions")
    .select("dedupe_key")
    .in("dedupe_key", rows.map((r) => r.dedupe_key));
  if (error) return { would_log: rows.length, decision_check: `unavailable:${error.message}` };
  const have = new Set(((data || []) as { dedupe_key: string }[]).map((d) => d.dedupe_key));
  return { would_log: rows.filter((r) => !have.has(r.dedupe_key)).length, decision_check: "ok" };
}

// ---------------------------------------------------------------
// ---------------------------------------------------------------
// brain/29-image-pipeline phase 7 — mode "image_gap_scan" (LIGHT). Same auth as store.
// Reads v_brain_image_gaps, ranks by sell-through (v_brain_sku_scores_heat ebay/overall score,
// then v_ebay_listing_workspace.sold_qty_30d). Per candidate: checkBrainPolicy FIRST (block = skip),
// then its own products.ebay_do_not_list lookup (refuse unless === false). Decision (proposed,
// lever image) via brainLog insertDecision, then one image_draft bell (propose only). Decision
// failure => no bell. Max IMAGE_DRAFT_DAILY_CAP (3) image_draft bells per ET day. Nothing found =>
// zero rows. Never calls eBay, never sends push, never uploads an image.
// ---------------------------------------------------------------

// brain/33-market-intel phase 3 — comps_ingest / comps_void (LIGHT). Admin JWT or the exact service key only
// (cron secret => 403). Dispatch BEFORE runAllSensors. Sources limited to POLICY.md via _shared/marketIntelCore.ts.
// No outbound HTTP at all (no eBay page fetch, no Apify). Gap outputs are PROPOSED decisions only (one per SKU per
// ET day, never frozen coins / DO-NOT-LIST / backorder); nothing here changes a price, title or listing.
async function runCompsMode(
  service: SupabaseClient,
  mode: "comps_ingest" | "comps_void",
  opts: { adminUserId: string | null; body: Record<string, unknown>; dryRun: boolean },
): Promise<{ http: number; body: Record<string, unknown> }> {
  const etDate = easternDateKey();
  const base = { ok: true, mode, dry_run: opts.dryRun, et_date: etDate };
  const fail = (http: number, error: string, detail?: string) => ({ http, body: { ...base, ok: false, error, detail, written: 0 } });

  if (mode === COMPS_VOID_MODE) {
    const v = buildVoidPlan({ import_id: opts.body.import_id, reason: opts.body.reason });
    if (!v.ok) return fail(400, v.error || "bad_request");
    if (opts.dryRun) return { http: 200, body: { ...base, import_id: v.import_id, would_void: true, written: 0 } };
    const now = new Date().toISOString();
    const imp = await service.from("brain_market_imports")
      .update({ voided_at: now, voided_by: opts.adminUserId, void_reason: v.reason })
      .eq("id", v.import_id!).is("voided_at", null).select("id");
    if (imp.error) return fail(500, "void_import_failed", imp.error.message);
    const comps = await service.from("brain_market_comps").update({ voided_at: now })
      .eq("import_id", v.import_id!).is("voided_at", null).select("id");
    if (comps.error) return fail(500, "void_comps_failed", comps.error.message);
    return { http: 200, body: { ...base, import_id: v.import_id, imports_voided: (imp.data || []).length, comps_voided: (comps.data || []).length, written: (imp.data || []).length } };
  }

  const plan = buildIngestPlan({
    source: opts.body.source,
    label: opts.body.label,
    is_test: opts.body.is_test,
    paste: opts.body.paste,
    rows: opts.body.rows,
  });
  if (!plan.ok) return fail(400, plan.error || "bad_request", (plan.parse_errors || []).slice(0, 10).join(","));
  const preview = (plan.comp_rows || []).slice(0, 20).map((r) => ({ sku: r.sku, title: r.title, price_cents: r.price_cents, sold_qty: r.sold_qty, observed_on: r.observed_on }));
  if (opts.dryRun) {
    return { http: 200, body: { ...base, source: plan.source, row_count: plan.import_row!.row_count, preview, parse_errors: plan.parse_errors, written: 0 } };
  }

  const imp = await service.from("brain_market_imports")
    .insert({ ...plan.import_row!, imported_by: opts.adminUserId }).select("id").single();
  if (imp.error || !imp.data) return fail(500, "import_insert_failed", imp.error?.message);
  const importId = (imp.data as { id: string }).id;

  // Map SKU -> product_id when the SKU matches products.code or ebay_sku (case-insensitive).
  const skus = [...new Set((plan.comp_rows || []).map((r) => (r.sku || "").toUpperCase()).filter(Boolean))];
  const prodBySku = new Map<string, string>();
  if (skus.length) {
    const pr = await service.from("products").select("id, code, ebay_sku");
    if (!pr.error) {
      for (const p of (pr.data || []) as Array<{ id: string; code: string | null; ebay_sku: string | null }>) {
        if (p.code) prodBySku.set(p.code.toUpperCase(), p.id);
        if (p.ebay_sku) prodBySku.set(p.ebay_sku.toUpperCase(), p.id);
      }
    } else console.warn(LOG_PREFIX, "comps_products_read_failed", pr.error.message);
  }
  const compRows = (plan.comp_rows || []).map((r) => {
    const productId = r.sku ? prodBySku.get(r.sku.toUpperCase()) ?? null : null;
    const row: Record<string, unknown> = { ...r, import_id: importId, product_id: productId };
    if (!r.observed_on) delete row.observed_on;
    return row;
  });
  const ins = await service.from("brain_market_comps").insert(compRows).select("id");
  if (ins.error) {
    // Roll the batch back by voiding it (never delete); report the failure.
    await service.from("brain_market_imports").update({ voided_at: new Date().toISOString(), void_reason: "comps_insert_failed" }).eq("id", importId);
    return fail(500, "comps_insert_failed", ins.error.message);
  }

  // Propose-only gaps for the products this batch touched (test batches are excluded by the views).
  const productIds = [...new Set(compRows.map((r) => r.product_id).filter((x): x is string => typeof x === "string"))];
  let proposed: Array<{ sku: string; decision_id: string | null }> = [];
  let skipped: Array<{ sku: string; reason: string }> = [];
  if (productIds.length && !plan.import_row!.is_test) {
    const [pp, tg, today] = await Promise.all([
      service.from("v_brain_market_price_position").select("product_id, sku, own_price_cents, comp_median_cents, comp_count, gap_pct, position, ebay_do_not_list, site_only_backorder").in("product_id", productIds),
      service.from("v_brain_market_title_gaps").select("product_id, sku, keyword, comp_hits, ebay_do_not_list, site_only_backorder").in("product_id", productIds),
      service.from("brain_decisions").select("dedupe_key").eq("actor", MARKET_INTEL_ACTOR).like("dedupe_key", "%:" + etDate),
    ]);
    if (pp.error || tg.error || today.error) {
      skipped = [{ sku: "*", reason: "gap_read_failed" }];
    } else {
      const built = buildGapProposals({
        prices: (pp.data || []) as PricePositionRow[],
        gaps: (tg.data || []) as TitleGapRow[],
        etDate,
        existingKeys: ((today.data || []) as { dedupe_key: string }[]).map((r) => r.dedupe_key),
      });
      skipped = built.skipped;
      for (const p of built.proposals) {
        try {
          const res = await insertDecision(service, p);
          proposed.push({ sku: p.sku, decision_id: res.id });
        } catch (e) {
          skipped.push({ sku: p.sku, reason: "decision_failed" });
          console.warn(LOG_PREFIX, "market_intel_decision_failed", errMsg(e));
        }
      }
    }
  }
  return {
    http: 200,
    body: { ...base, import_id: importId, source: plan.source, row_count: compRows.length, matched_products: productIds.length, parse_errors: plan.parse_errors, proposed, skipped, written: compRows.length + 1 },
  };
}

type ImageGapScanSkip = { sku: string; reason: string; detail?: string };

async function runImageGapScan(service: SupabaseClient, opts: { dryRun: boolean }): Promise<{ http: number; body: Record<string, unknown> }> {
  const etDate = easternDateKey();
  const base = { mode: IMAGE_GAP_SCAN_MODE, dry_run: opts.dryRun, et_date: etDate, cap: IMAGE_DRAFT_DAILY_CAP };
  const fail = (error: string, detail: string) => ({ http: 500, body: { ok: false, ...base, error, detail, written: 0 } });

  const gapsRead = await service.from("v_brain_image_gaps").select(IMAGE_GAP_VIEW_COLS);
  if (gapsRead.error) return fail("image_gaps_read_failed", gapsRead.error.message);
  const gapRows = (gapsRead.data || []) as ImageGapViewRow[];
  const productIds = [...new Set(gapRows.map((r) => r?.product_id).filter((x): x is string => typeof x === "string" && x.length > 0))];
  if (!productIds.length) return { http: 200, body: { ok: true, ...base, candidates: 0, written: 0, skipped: [] } };

  const [prodRead, heatRead, wsRead] = await Promise.all([
    service.from("products").select("id, code, ebay_sku").in("id", productIds),
    service.from("v_brain_sku_scores_heat").select("sku, product_id, ebay_score, overall_score").in("product_id", productIds),
    service.from("v_ebay_listing_workspace").select("product_id, sold_qty_30d").in("product_id", productIds),
  ]);
  if (prodRead.error) return fail("image_gap_products_read_failed", prodRead.error.message);
  // Ranking inputs fail open (rank falls back to sku order); they never gate a write.
  if (heatRead.error) console.warn(LOG_PREFIX, "image_gap_heat_read_failed", heatRead.error.message);
  if (wsRead.error) console.warn(LOG_PREFIX, "image_gap_workspace_read_failed", wsRead.error.message);

  const ranked = rankImageGapCandidates({
    gapRows,
    products: (prodRead.data || []) as ScanProductRow[],
    heat: heatRead.error ? [] : (heatRead.data || []) as ScanHeatRow[],
    workspace: wsRead.error ? [] : (wsRead.data || []) as ScanWorkspaceRow[],
  });
  if (!ranked.length) return { http: 200, body: { ok: true, ...base, candidates: 0, written: 0, skipped: [] } };

  // Today's image_draft bells: count toward the cap and make re-runs idempotent. Read error => zero writes.
  const todayRead = await service.from("brain_notifications").select("dedupe_key")
    .eq("theme", IMAGE_DRAFT_THEME).eq("created_for_date", etDate);
  if (todayRead.error) return fail("image_draft_today_read_failed", todayRead.error.message);
  const todayKeys = ((todayRead.data || []) as { dedupe_key: string }[]).map((r) => r.dedupe_key);
  let slots = remainingImageDraftSlots(todayKeys.length);
  const fresh = filterNewCandidates(ranked, todayKeys, etDate);

  const skipped: ImageGapScanSkip[] = [];
  const proposed: Array<{ sku: string; dedupe_key: string; decision_id: string | null; bell_written: boolean }> = [];
  let written = 0;
  for (const c of fresh) {
    if (slots <= 0) break;
    // 1) Policy guard FIRST (channel ebay). Block => skip.
    let policy: BrainPolicyResult;
    try {
      policy = await checkBrainPolicy({ sb: service, channel: "ebay", productId: c.product_id, text: null });
    } catch (e) {
      skipped.push({ sku: c.sku, reason: "policy_check_failed", detail: errMsg(e) });
      continue;
    }
    if (!policy.allowed) {
      skipped.push({ sku: c.sku, reason: "policy_blocked", detail: policy.refusal ?? "" });
      continue;
    }
    // 2) Do-not-list: own lookup; refuse unless products.ebay_do_not_list === false (null / error refuses).
    const dnl = await service.from("products").select("id, ebay_do_not_list").eq("id", c.product_id).maybeSingle();
    if (!doNotListCleared(dnl)) {
      skipped.push({ sku: c.sku, reason: dnl.error ? "do_not_list_lookup_failed" : "do_not_list_not_cleared" });
      continue;
    }
    const rows = buildImageDraftRows(c, etDate);
    if (opts.dryRun) {
      proposed.push({ sku: c.sku, dedupe_key: rows.bell.dedupe_key, decision_id: null, bell_written: false });
      slots--;
      continue;
    }
    // 3) Decision (status proposed, lever image) through brainLog. Failure => no bell.
    let decisionId: string;
    try {
      const res = await insertDecision(service, rows.decision);
      decisionId = res.id;
    } catch (e) {
      skipped.push({ sku: c.sku, reason: "decision_failed", detail: errMsg(e) });
      continue;
    }
    // 4) One image_draft bell, idempotent on dedupe_key (image_draft:<sku>:<YYYY-MM-DD>).
    const { data: bellData, error: bellErr } = await service
      .from("brain_notifications")
      .upsert({ ...rows.bell, decision_id: decisionId }, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("dedupe_key");
    if (bellErr) {
      skipped.push({ sku: c.sku, reason: "bell_failed", detail: bellErr.message });
      continue;
    }
    const n = (bellData || []).length;
    written += n;
    slots--;
    proposed.push({ sku: c.sku, dedupe_key: rows.bell.dedupe_key, decision_id: decisionId, bell_written: n > 0 });
  }

  return {
    http: 200,
    body: {
      ok: true,
      ...base,
      candidates: ranked.length,
      already_today: todayKeys.length,
      proposed,
      would_write: opts.dryRun ? proposed.length : undefined,
      written,
      skipped,
    },
  };
}

// ---------------------------------------------------------------
// brain/30-restock-raise-acts phase 9 — mode "qty_raise_scan" (LIGHT). Same auth as store.
// Clone of the image_gap_scan shape. Two propose-only parts, no Confirm write here:
//   qty_raise: reads v_brain_qty_raise_candidates, ranks by sold_30d (pure brainQtyRaiseScan.ts).
//     Per candidate: checkBrainPolicy FIRST (block = skip), then its own products.ebay_do_not_list
//     lookup (refuse unless === false; error refuses), then a proposed decision (lever qty) via
//     brainLog insertDecision, then one qty_raise bell carrying decision_id. Decision failure => no
//     bell. At most QTY_RAISE_SCAN_DAILY_BELL_CAP qty_raise bells per ET day (counts today's bells).
//   parcel_not_received: plan 31 view when it exists, else approved parcel_imports with
//     inventory_received_at null past PARCEL_RECEIVE_GAP_DAYS (pure brainParcelReceiveGap.ts).
//     Decision (lever restock_parcel) then bell; no Confirm, never receives stock, no carrier call.
// Bells dedupe per day on dedupe_key. Nothing found => zero rows. Never calls eBay, never pushes.
// ---------------------------------------------------------------

type QtyRaiseScanSkip = { key: string; reason: string; detail?: string };
type QtyRaiseScanPart = {
  ok: boolean;
  error?: string;
  detail?: string;
  candidates: number;
  already_today: number;
  proposed: Array<{ key: string; dedupe_key: string; decision_id: string | null; bell_written: boolean; live_updated?: boolean }>;
  written: number;
  skipped: QtyRaiseScanSkip[];
};

function emptyScanPart(): QtyRaiseScanPart {
  return { ok: true, candidates: 0, already_today: 0, proposed: [], written: 0, skipped: [] };
}

async function runQtyRaiseScan(service: SupabaseClient, opts: { dryRun: boolean }): Promise<{ http: number; body: Record<string, unknown> }> {
  const etDate = easternDateKey();
  const base = { mode: QTY_RAISE_SCAN_MODE, dry_run: opts.dryRun, et_date: etDate, cap: QTY_RAISE_SCAN_DAILY_BELL_CAP };

  // ---------- part 1: qty_raise ----------
  const raise = emptyScanPart();
  qtyRaise: {
    const viewRead = await service.from(QTY_RAISE_VIEW).select(QTY_RAISE_VIEW_COLS);
    if (viewRead.error) {
      raise.ok = false;
      raise.error = "qty_raise_view_read_failed";
      raise.detail = viewRead.error.message;
      break qtyRaise;
    }
    const ranked = rankQtyRaiseCandidates((viewRead.data || []) as QtyRaiseViewRow[]);
    raise.candidates = ranked.length;
    if (!ranked.length) break qtyRaise;

    // Today's qty_raise bells: count toward the cap and make re-runs idempotent. Read error => zero writes.
    const todayRead = await service.from("brain_notifications").select("dedupe_key")
      .eq("theme", QTY_RAISE_THEME).eq("created_for_date", etDate);
    if (todayRead.error) {
      raise.ok = false;
      raise.error = "qty_raise_today_read_failed";
      raise.detail = todayRead.error.message;
      break qtyRaise;
    }
    const todayKeys = ((todayRead.data || []) as { dedupe_key: string }[]).map((r) => r.dedupe_key);
    raise.already_today = todayKeys.length;
    let slots = remainingQtyRaiseSlots(todayKeys.length);
    const fresh = filterNewQtyRaise(ranked, todayKeys, etDate);

    for (const c of fresh) {
      if (slots <= 0) break;
      // 1) Policy guard FIRST (channel ebay). Block => skip.
      let policy: BrainPolicyResult;
      try {
        policy = await checkBrainPolicy({ sb: service, channel: "ebay", productId: c.product_id, text: null });
      } catch (e) {
        raise.skipped.push({ key: c.sku, reason: "policy_check_failed", detail: errMsg(e) });
        continue;
      }
      if (!policy.allowed) {
        raise.skipped.push({ key: c.sku, reason: "policy_blocked", detail: policy.refusal ?? "" });
        continue;
      }
      // 2) Do-not-list: own lookup; refuse unless products.ebay_do_not_list === false (null / error refuses).
      const dnl = await service.from("products").select("id, ebay_do_not_list").eq("id", c.product_id).maybeSingle();
      if (!qtyRaiseDoNotListCleared(dnl)) {
        raise.skipped.push({ key: c.sku, reason: dnl.error ? "do_not_list_lookup_failed" : "do_not_list_not_cleared" });
        continue;
      }
      const rows = buildQtyRaiseScanRows(c, etDate);
      if (opts.dryRun) {
        raise.proposed.push({ key: c.sku, dedupe_key: qtyRaiseScanDedupeKey(c.variant_id, etDate), decision_id: null, bell_written: false });
        slots--;
        continue;
      }
      // 3) Decision (status proposed, lever qty) through brainLog. Failure => no bell.
      let decisionId: string;
      try {
        const res = await insertDecision(service, rows.decision);
        decisionId = res.id;
      } catch (e) {
        raise.skipped.push({ key: c.sku, reason: "decision_failed", detail: errMsg(e) });
        continue;
      }
      // 4) One qty_raise bell, idempotent on dedupe_key (qty_raise:<variant_id>:<YYYY-MM-DD>).
      const { data: bellData, error: bellErr } = await service
        .from("brain_notifications")
        .upsert({ ...rows.bell, decision_id: decisionId }, { onConflict: "dedupe_key", ignoreDuplicates: true })
        .select("dedupe_key");
      if (bellErr) {
        raise.skipped.push({ key: c.sku, reason: "bell_failed", detail: bellErr.message });
        continue;
      }
      const n = (bellData || []).length;
      raise.written += n;
      slots--;
      raise.proposed.push({ key: c.sku, dedupe_key: rows.bell.dedupe_key, decision_id: decisionId, bell_written: n > 0 });
    }
  }

  // ---------- part 2: parcel_not_received ----------
  const parcel = emptyScanPart();
  parcelGap: {
    // Plan 31 view wins when it exists. Missing relation => approved-rule fallback; any other error => unknown => no rows.
    const viewRead = await service.from(PARCEL_RECEIVE_GAP_VIEW).select("*");
    let viewExists: boolean | null = null;
    if (!viewRead.error) viewExists = true;
    else if (isRelationMissingError(viewRead.error)) viewExists = false;
    let importsRead: { data: unknown; error: { message: string } | null } | null = null;
    if (viewExists === false) {
      importsRead = await service.from("parcel_imports").select(PARCEL_IMPORT_GAP_COLS)
        .eq("status", PARCEL_APPROVED_STATUS).is("inventory_received_at", null);
    }
    const sel = selectParcelReceiveGaps({
      viewExists,
      view: viewExists === true ? { rows: (viewRead.data || []) as ParcelReceiveGapViewRow[], error: null } : null,
      imports: importsRead ? { rows: (importsRead.data || []) as ParcelImportGapRow[], error: importsRead.error } : null,
      now: new Date(),
    });
    if (sel.error) {
      parcel.ok = false;
      parcel.error = "parcel_gap_" + sel.error;
      parcel.detail = viewExists === null ? viewRead.error?.message : importsRead?.error?.message;
      break parcelGap;
    }
    parcel.candidates = sel.gaps.length;
    if (!sel.gaps.length) break parcelGap;

    const todayRead = await service.from("brain_notifications").select("dedupe_key")
      .eq("theme", PARCEL_NOT_RECEIVED_THEME).eq("created_for_date", etDate);
    if (todayRead.error) {
      parcel.ok = false;
      parcel.error = "parcel_gap_today_read_failed";
      parcel.detail = todayRead.error.message;
      break parcelGap;
    }
    const have = new Set(((todayRead.data || []) as { dedupe_key: string }[]).map((r) => r.dedupe_key));
    parcel.already_today = have.size;

    // brain/63 phase 3: Deny snoozes parcel|<import_id> 14 days; an open row for the same parcel is updated, not re-minted.
    const parcelSnoozes = await loadActiveSnoozes(service);
    for (const g of sel.gaps) {
      const rows = buildParcelGapScanRows(g, etDate);
      if (have.has(rows.bell.dedupe_key)) continue;
      if (isSnoozed(snoozeKeyForBell(rows.bell), parcelSnoozes.rows, Date.now())) {
        parcel.skipped.push({ key: g.parcel_id, reason: "snoozed" });
        continue;
      }
      if (!opts.dryRun) {
        const refreshed = await refreshOpenBell(service, {
          theme: PARCEL_NOT_RECEIVED_THEME, matchKey: "item_id", matchValue: String(rows.bell.payload.item_id ?? ""),
          title: rows.bell.title, detail: rows.bell.detail, propose: rows.bell.propose, payload: rows.bell.payload,
          nowIso: new Date().toISOString(), createdForDate: etDate,
        });
        if (refreshed) {
          parcel.proposed.push({ key: g.parcel_id, dedupe_key: rows.bell.dedupe_key, decision_id: refreshed.decision_id, bell_written: false, live_updated: true });
          continue;
        }
      }
      if (opts.dryRun) {
        parcel.proposed.push({ key: g.parcel_id, dedupe_key: rows.bell.dedupe_key, decision_id: null, bell_written: false });
        continue;
      }
      let decisionId: string;
      try {
        const res = await insertDecision(service, rows.decision);
        decisionId = res.id;
      } catch (e) {
        parcel.skipped.push({ key: g.parcel_id, reason: "decision_failed", detail: errMsg(e) });
        continue;
      }
      const { data: bellData, error: bellErr } = await service
        .from("brain_notifications")
        .upsert({ ...rows.bell, decision_id: decisionId }, { onConflict: "dedupe_key", ignoreDuplicates: true })
        .select("dedupe_key");
      if (bellErr) {
        parcel.skipped.push({ key: g.parcel_id, reason: "bell_failed", detail: bellErr.message });
        continue;
      }
      const n = (bellData || []).length;
      parcel.written += n;
      parcel.proposed.push({ key: g.parcel_id, dedupe_key: rows.bell.dedupe_key, decision_id: decisionId, bell_written: n > 0 });
    }
  }

  const ok = raise.ok && parcel.ok;
  return {
    http: ok ? 200 : 500,
    body: {
      ok,
      ...base,
      qty_raise: { ...raise, would_write: opts.dryRun ? raise.proposed.length : undefined },
      parcel_not_received: { ...parcel, would_write: opts.dryRun ? parcel.proposed.length : undefined },
      written: raise.written + parcel.written,
    },
  };
}

// BEGIN brain/44-traffic-impressions phase 5 — mode "traffic_import" (LIGHT)
// Same cron-secret / admin-JWT auth as score. Dispatches BEFORE runAllSensors. Reads our own eBay listing traffic
// (GET sell/analytics/v1/traffic_report, dimension LISTING, EBAY_US) for yesterday and the day before (ET),
// maps listing_id through products.ebay_listing_id, upserts brain_ebay_listing_traffic, writes one
// brain_traffic_import_status row per day, and deletes brain_site_page_views rows older than 90 days.
// 401/403/scope error => status scope_missing (recorded; this mode never adds scopes; reconnect is an owner step).
// dry_run writes nothing (no upsert, no status row, no prune) and makes no eBay call unless dry_run_read:true.
// Never changes a listing, price, quantity, or ad.
const TRAFFIC_IMPORT_MODE = "traffic_import";
const TRAFFIC_LISTING_CHUNK = 200;
const SITE_EVENT_RETENTION_DAYS = 90;

const TRAFFIC_MAX_OVERRIDE_DAYS = 14;

async function runTrafficImport(
  service: SupabaseClient,
  opts: { dryRun: boolean; dryRunRead: boolean; dates?: unknown },
): Promise<{ http: number; body: Record<string, unknown> }> {
  let days: string[];
  if (opts.dates !== undefined) {
    if (!Array.isArray(opts.dates) || opts.dates.length === 0 || opts.dates.length > TRAFFIC_MAX_OVERRIDE_DAYS) {
      return {
        http: 400,
        body: { ok: false, mode: TRAFFIC_IMPORT_MODE, dry_run: opts.dryRun, error: "invalid_dates", detail: `dates must be an array of 1..${TRAFFIC_MAX_OVERRIDE_DAYS} YYYY-MM-DD strings` },
      };
    }
    const seen = new Set<string>();
    days = [];
    try {
      for (const raw of opts.dates) {
        const d = toMetricDate(String(raw ?? ""));
        if (!seen.has(d)) { seen.add(d); days.push(d); }
      }
    } catch (e) {
      return {
        http: 400,
        body: { ok: false, mode: TRAFFIC_IMPORT_MODE, dry_run: opts.dryRun, error: "invalid_dates", detail: safeTrafficDetail(e instanceof Error ? e.message : String(e), 200) },
      };
    }
  } else {
    days = importDays();
  }
  const base = { mode: TRAFFIC_IMPORT_MODE, dry_run: opts.dryRun, days };
  const { data: prodRows, error: prodErr } = await service
    .from("products")
    .select("code, ebay_listing_id")
    .not("ebay_listing_id", "is", null);
  if (prodErr) {
    return { http: 500, body: { ok: false, ...base, error: "products_read_failed", detail: safeTrafficDetail(prodErr.message) } };
  }
  const productByListing = new Map<string, string>();
  for (const p of (prodRows ?? []) as { code: string | null; ebay_listing_id: string | null }[]) {
    const id = String(p.ebay_listing_id ?? "").trim();
    if (/^\d+$/.test(id) && p.code) productByListing.set(id, String(p.code));
  }
  const listingIds = [...productByListing.keys()];
  const chunks: string[][] = [];
  for (let i = 0; i < listingIds.length; i += TRAFFIC_LISTING_CHUNK) chunks.push(listingIds.slice(i, i + TRAFFIC_LISTING_CHUNK));

  const callEbay = chunks.length > 0 && (!opts.dryRun || opts.dryRunRead);
  let token: string | null = null;
  let tokenErr: string | null = null;
  if (callEbay) {
    try {
      token = await getAccessToken(service);
    } catch (e) {
      tokenErr = safeTrafficDetail(e instanceof Error ? e.message : String(e), 240);
    }
  }

  const perDay: Record<string, unknown>[] = [];
  let anyError = false;
  let scopeMissing = false;
  for (const day of days) {
    let status: TrafficImportStatus = "ok";
    let detail: string | null = null;
    const rows: TrafficRow[] = [];
    if (!chunks.length) {
      detail = "no_mapped_listings";
    } else if (!callEbay) {
      detail = "dry_run_no_read";
    } else if (!token) {
      status = classifyTrafficError(0, tokenErr ?? "");
      detail = "token: " + (tokenErr ?? "missing");
    } else {
      for (const ids of chunks) {
        const res = await fetch(buildTrafficUrl(day, ids), {
          headers: { Authorization: "Bearer " + token, Accept: "application/json", "X-EBAY-C-MARKETPLACE-ID": TRAFFIC_MARKETPLACE },
        });
        const text = await res.text();
        let parsed: unknown = text;
        try { parsed = JSON.parse(text); } catch { /* keep raw text */ }
        if (!res.ok) {
          status = classifyTrafficError(res.status, parsed);
          detail = "http " + res.status + ": " + safeTrafficDetail(parsed, 240);
          rows.length = 0;
          break;
        }
        rows.push(...parseTrafficReport(parsed, day, productByListing));
      }
    }

    let stored = 0;
    if (!opts.dryRun) {
      if (status === "ok" && rows.length) {
        const fetchedAt = new Date().toISOString();
        const { error } = await service
          .from("brain_ebay_listing_traffic")
          .upsert(rows.map((r) => ({ ...r, fetched_at: fetchedAt })), { onConflict: "listing_id,metric_date" });
        if (error) {
          status = "error";
          detail = "upsert: " + safeTrafficDetail(error.message, 240);
        } else {
          stored = rows.length;
        }
      }
      const { error: stErr } = await service.from("brain_traffic_import_status").upsert({
        metric_date: day,
        status,
        rows_stored: stored,
        detail: detail ? safeTrafficDetail(detail, 480) : null,
        updated_at: new Date().toISOString(),
      }, { onConflict: "metric_date" });
      if (stErr) {
        anyError = true;
        console.error(LOG_PREFIX, "traffic_status_write_failed", safeTrafficDetail(stErr.message));
      }
    }
    if (status === "error") anyError = true;
    if (status === "scope_missing") scopeMissing = true;
    perDay.push({ metric_date: day, status, rows: rows.length, stored, would_store: opts.dryRun ? rows.length : undefined, detail });
  }

  // 90-day retention for raw site events (daily totals are kept).
  const cutoff = new Date(Date.now() - SITE_EVENT_RETENTION_DAYS * 86400000).toISOString();
  const prune: Record<string, unknown> = { cutoff };
  if (opts.dryRun) {
    const { count, error } = await service.from("brain_site_page_views").select("id", { count: "exact", head: true }).lt("seen_at", cutoff);
    if (error) prune.error = safeTrafficDetail(error.message, 200);
    else prune.would_delete = count ?? 0;
  } else {
    const { count, error } = await service.from("brain_site_page_views").delete({ count: "exact" }).lt("seen_at", cutoff);
    if (error) {
      anyError = true;
      prune.error = safeTrafficDetail(error.message, 200);
    } else {
      prune.deleted = count ?? 0;
    }
  }

  const ok = !anyError;
  if (!ok) console.error(LOG_PREFIX, "traffic_import_error");
  return {
    http: ok ? 200 : 500,
    body: { ok, ...base, mapped_listings: listingIds.length, scope_missing: scopeMissing, scopes_added: false, days_detail: perDay, prune },
  };
}
// END brain/44-traffic-impressions phase 5

// BEGIN brain/52-listing-create-after-receive phase 5 — mode "listing_create_after_receive" (LIGHT)
// Same auth as store (cron secret, admin or exact service key). Dispatches BEFORE runAllSensors.
//   1. enqueue_listing_create_ready(LISTING_CREATE_SCAN_MAX): self-healing scan. The SQL keeps the go-live rule
//      (only parcels received on or after brain_listing_create_config.go_live_at; no backfill).
//   2. claim_listing_create_queue(WORKER_CLAIM_LIMIT, "pulse"): one row per product, oldest first, skip locked,
//      30-minute stale reclaim.
//   3. Per row: brain-safe-act listing_create_auto { product_id, queue_id } (service key + cron secret). That mode
//      owns every guard (kill switch, flag, cap, governor gate, ladder, go-live, core gate) and writes published / held / skipped
//      on the row. An error keeps the row processing: this worker applies nextRetry backoff (30, 60, 120, 300,
//      600 s) and marks dead at MAX_ATTEMPTS. A seatbelt refusal (HTTP 200, no outcome: flag off, cap, kill switch,
//      governor gate) releases the row for a later run without spending an attempt. Rows still claimed past the run budget
//      are released the same way. 401/403 releases too and counts as a failed run (auth is broken).
//   4. A dead row or a failed step writes ONE health decision + bell per ET day (healthDedupeKey). A failed note
//      never changes a listing result. A publish writes only its decision (plan 28 handlers).
// dry_run: no scan, no claim, no queue write; up to WORKER_CLAIM_LIMIT due rows are previewed through
// listing_create_auto dry_run. Never calls eBay itself, never withdraws, never edits title, photos, price or ads.

const LISTING_CREATE_AFTER_RECEIVE_MODE = "listing_create_after_receive";
const LISTING_CREATE_QUEUE_TABLE = "brain_listing_create_queue";
const LISTING_CREATE_SCAN_MAX = 25;
const LISTING_CREATE_WORKER_ID = "pulse";
const LISTING_CREATE_AUTO_CALL_MS = 25_000;
const LISTING_CREATE_RUN_BUDGET_MS = 90_000;
const LISTING_CREATE_RELEASE_SECONDS = 600;

type ListingCreateQueueRow = { id: string; product_id: string; status?: string | null; attempt_count?: number | null };
type ListingCreateRunItem = {
  queue_id: string;
  product_id: string;
  http: number | null;
  outcome: string;
  reason: string | null;
  next: "done" | "retry" | "dead" | "released" | "preview";
  available_at?: string | null;
  attempt_count?: number;
  queue_fix?: string | null;
};

function lcStr(v: unknown): string | null {
  return typeof v === "string" && v ? v : null;
}

async function callListingCreateAuto(
  supabaseUrl: string,
  serviceKey: string,
  cronSecret: string | undefined,
  body: Record<string, unknown>,
): Promise<{ http: number | null; body: Record<string, unknown> | null; error: string | null }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), LISTING_CREATE_AUTO_CALL_MS);
  try {
    const headers: Record<string, string> = { "content-type": "application/json", authorization: "Bearer " + serviceKey };
    if (cronSecret) headers["x-cron-secret"] = cronSecret;
    const res = await fetch(supabaseUrl + "/functions/v1/brain-safe-act", {
      method: "POST",
      headers,
      body: JSON.stringify({ ...body, mode: LISTING_CREATE_AUTO_ACT }),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    const obj = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
    return { http: res.status, body: obj, error: obj ? null : "non_json_response" };
  } catch (e) {
    return { http: null, body: null, error: ctrl.signal.aborted ? "timeout" : errMsg(e) };
  } finally {
    clearTimeout(timer);
  }
}

/** Changes only a row this worker still holds (status processing); safe-act may already have finished it. */
async function patchClaimedListingCreateRow(service: SupabaseClient, id: string, patch: Record<string, unknown>): Promise<string | null> {
  const { error } = await service.from(LISTING_CREATE_QUEUE_TABLE).update(patch).eq("id", id).eq("status", "processing");
  return error ? error.message : null;
}

/** Back to pending in LISTING_CREATE_RELEASE_SECONDS without spending the attempt the claim added. */
async function releaseListingCreateRow(
  service: SupabaseClient,
  row: ListingCreateQueueRow,
  reason: string,
  nowMs: number,
): Promise<{ available_at: string; error: string | null }> {
  const availableAt = new Date(nowMs + LISTING_CREATE_RELEASE_SECONDS * 1000).toISOString();
  const error = await patchClaimedListingCreateRow(service, row.id, {
    status: "pending",
    locked_at: null,
    locked_by: null,
    available_at: availableAt,
    attempt_count: Math.max(0, Number(row.attempt_count ?? 0) - 1),
    last_error: ("released: " + reason).slice(0, 2000),
  });
  return { available_at: availableAt, error };
}

// ---------------------------------------------------------------------------
// brain/39-brain-evals phase 4 — golden replay runs (eval_weekly) and act-type preflights (eval_preflight).
// ---------------------------------------------------------------------------

async function loadGoldenCases(service: SupabaseClient): Promise<{ cases: GoldenCase[] | null; error: string | null }> {
  try {
    const { data, error } = await service
      .from("brain_golden_cases")
      .select("slug, sensor, sku, expected_actionable, frozen_input")
      .order("slug", { ascending: true })
      .limit(1000);
    if (error) return { cases: null, error: error.message };
    return { cases: Array.isArray(data) ? (data as GoldenCase[]) : [], error: null };
  } catch (e) {
    return { cases: null, error: errMsg(e) };
  }
}

/** Failed weekly eval: one health decision per ET day (dedupe eval-fail:<date>) + one internal health bell. Never throws. */
async function writeEvalFailHealth(
  service: SupabaseClient,
  info: { etDate: string; isTest: boolean; failures: string[]; mismatches: string[]; runId: string | null },
): Promise<{ written: boolean; dedupe_key: string; decision_id: string | null; bell: boolean; error: string | null }> {
  const dedupeKey = evalFailDedupeKey(info.etDate, info.isTest);
  const title = "Weekly Brain eval failed";
  const detail = "The weekly golden-case replay did not pass (" + info.failures.join("; ") + ")." +
    (info.mismatches.length ? " Mismatched: " + info.mismatches.slice(0, 12).join(", ") + "." : "") + " No flag or listing was changed.";
  const propose = "Check brain_eval_runs (newest kind golden) and v_brain_sensor_false_positives, fix the sensor or the golden case, then rerun eval_weekly.";
  try {
    const res = await insertDecision(service, {
      actor: PULSE_ACTOR,
      lever: "health",
      usage_class: "light",
      status: "proposed",
      platform: "all",
      dedupe_key: dedupeKey,
      issue_key: EVAL_FAIL_PREFIX,
      proposal: propose,
      rationale: detail,
      metrics_before: { plan: "brain/39", run_id: info.runId, failures: info.failures, mismatches: info.mismatches },
      is_test: info.isTest,
    });
    // is_test never rings the bell (the test decision is enough proof).
    if (info.isTest) return { written: true, dedupe_key: dedupeKey, decision_id: res.id, bell: false, error: null };
    const { data, error } = await service
      .from("brain_notifications")
      .upsert({
        dedupe_key: dedupeKey,
        theme: "health",
        severity: "action",
        sku: null,
        title,
        detail,
        propose,
        created_for_date: info.etDate,
        decision_id: res.id,
        payload: { item_id: EVAL_FAIL_PREFIX, propose_only: true, plan: "brain/39", run_id: info.runId, failures: info.failures },
      }, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("dedupe_key");
    if (error) return { written: false, dedupe_key: dedupeKey, decision_id: res.id, bell: false, error: error.message };
    const bell = (data || []).length > 0;
    return { written: bell, dedupe_key: dedupeKey, decision_id: res.id, bell, error: null };
  } catch (e) {
    return { written: false, dedupe_key: dedupeKey, decision_id: null, bell: false, error: errMsg(e) };
  }
}

/**
 * eval_weekly: replay brain_golden_cases, insert one kind 'golden' brain_eval_runs row (quality_score in
 * result), and on failure one health decision + bell per ET day. eval_preflight: same replay, inserts one
 * kind 'preflight' row for act_type (the row settings_update reads); no bell. dry_run writes nothing.
 */
async function runEvalMode(
  service: SupabaseClient,
  mode: "eval_weekly" | "eval_preflight",
  opts: { dryRun: boolean; isTest: boolean; actType: string | null },
): Promise<{ http: number; body: Record<string, unknown> }> {
  const nowMs = Date.now();
  const etDate = easternDate(nowMs);
  const base = { mode, dry_run: opts.dryRun, is_test: opts.isTest, et_date: etDate };
  const isPreflight = mode === EVAL_PREFLIGHT_MODE;
  if (isPreflight && !isValidActType(opts.actType)) {
    return { http: 400, body: { ...base, ok: false, error: "invalid_act_type", reason: "eval_preflight needs act_type (a-z, 0-9, _; 1-64 chars).", written: 0 } };
  }
  const golden = await loadGoldenCases(service);
  const cases = golden.cases ?? [];
  const replay = replayGolden(cases);
  const result = buildEvalResult(cases, replay);
  const failures: string[] = [];
  if (golden.error) failures.push("golden_cases_unreadable: " + golden.error);
  else if (!replay.total) failures.push("no golden cases");
  else if (!replay.passed) failures.push((replay.total - replay.matched) + " golden case(s) mismatched");
  const passed = failures.length === 0;
  const kind = isPreflight ? "preflight" : "golden";
  const actType = isPreflight ? opts.actType : null;
  const summary = { kind, act_type: actType, passed, cases_total: result.cases_total, cases_matched: result.cases_matched, quality_score: result.quality_score, mismatches: result.mismatches, failures };

  if (opts.dryRun) {
    return { http: 200, body: { ok: true, ...base, ...summary, would_insert: { kind, act_type: actType, passed }, written: 0 } };
  }

  let runId: string | null = null;
  let runCreatedAt: string | null = null;
  let insertError: string | null = null;
  try {
    const { data, error } = await service
      .from("brain_eval_runs")
      .insert({ kind, act_type: actType, passed, is_test: opts.isTest, result: { ...result, plan: "brain/39", mode, failures } })
      .select("id, created_at")
      .maybeSingle();
    if (error) insertError = error.message;
    else if (data) {
      runId = String((data as Record<string, unknown>).id ?? "") || null;
      runCreatedAt = ((data as Record<string, unknown>).created_at as string | null) ?? null;
    }
  } catch (e) {
    insertError = errMsg(e);
  }
  if (insertError) failures.push("run_insert_failed: " + insertError);

  let health: Awaited<ReturnType<typeof writeEvalFailHealth>> | null = null;
  if (mode === EVAL_WEEKLY_MODE && failures.length) {
    health = await writeEvalFailHealth(service, { etDate, isTest: opts.isTest, failures, mismatches: result.mismatches, runId });
  }
  console.log(LOG_PREFIX, mode, kind, actType ?? "", passed ? "passed" : "failed", opts.isTest ? "(is_test)" : "");
  return {
    http: insertError ? 500 : 200,
    body: {
      ok: !insertError,
      ...base,
      ...summary,
      failures,
      run_id: runId,
      run_created_at: runCreatedAt,
      written: runId ? 1 : 0,
      ...(health ? { health } : {}),
      ...(insertError ? { error: "run_insert_failed", detail: insertError } : {}),
    },
  };
}

/** One health decision + bell per ET day (dedupe listing-create-after-receive-fail:<date>). Never throws. */
async function writeListingCreateHealthNote(
  service: SupabaseClient,
  info: { dead: Array<{ queue_id: string; product_id: string; reason: string | null }>; failures: string[] },
  nowMs: number,
): Promise<{ written: boolean; dedupe_key: string; decision_id: string | null; error: string | null }> {
  const dedupeKey = healthDedupeKey(nowMs);
  const etDate = easternDate(nowMs);
  const parts: string[] = [];
  if (info.dead.length) parts.push(info.dead.length + " queue row(s) dead after " + MAX_ATTEMPTS + " attempts");
  if (info.failures.length) parts.push("run step failed: " + info.failures.join(", "));
  const title = "Listing create after receive needs a look";
  const detail = "The automatic eBay listing create worker hit a problem (" + parts.join("; ") + "). No listing was changed.";
  const propose = "Check v_listing_create_after_receive_health and brain_listing_create_queue (status dead, last_error), fix the product or setting, then set the row back to pending.";
  try {
    const res = await insertDecision(service, {
      actor: PULSE_ACTOR,
      lever: "health",
      usage_class: "light",
      status: "proposed",
      platform: "ebay",
      dedupe_key: dedupeKey,
      issue_key: HEALTH_FAIL_PREFIX,
      proposal: propose,
      rationale: detail,
      metrics_before: { plan: "brain/52", dead: info.dead, failures: info.failures },
    });
    const { data, error } = await service
      .from("brain_notifications")
      .upsert({
        dedupe_key: dedupeKey,
        theme: "health",
        severity: "action",
        sku: null,
        title,
        detail,
        propose,
        created_for_date: etDate,
        decision_id: res.id,
        payload: { item_id: HEALTH_FAIL_PREFIX, propose_only: true, plan: "brain/52", dead: info.dead.length, failures: info.failures },
      }, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("dedupe_key");
    if (error) return { written: false, dedupe_key: dedupeKey, decision_id: res.id, error: error.message };
    return { written: (data || []).length > 0, dedupe_key: dedupeKey, decision_id: res.id, error: null };
  } catch (e) {
    return { written: false, dedupe_key: dedupeKey, decision_id: null, error: errMsg(e) };
  }
}

async function runListingCreateAfterReceive(
  service: SupabaseClient,
  opts: { dryRun: boolean; supabaseUrl: string; serviceKey: string; cronSecret: string | undefined },
): Promise<{ http: number; body: Record<string, unknown> }> {
  const started = Date.now();
  const base = { mode: LISTING_CREATE_AFTER_RECEIVE_MODE, dry_run: opts.dryRun, et_date: easternDate(started), claim_limit: WORKER_CLAIM_LIMIT };
  const items: ListingCreateRunItem[] = [];

  if (opts.dryRun) {
    const due = await service.from(LISTING_CREATE_QUEUE_TABLE).select("id, product_id, status, attempt_count")
      .eq("status", "pending").lte("available_at", new Date(started).toISOString())
      .order("created_at", { ascending: true }).limit(WORKER_CLAIM_LIMIT);
    if (due.error) return { http: 500, body: { ok: false, ...base, error: "queue_read_failed", detail: due.error.message, written: 0 } };
    for (const row of (due.data || []) as ListingCreateQueueRow[]) {
      const r = await callListingCreateAuto(opts.supabaseUrl, opts.serviceKey, opts.cronSecret, { product_id: row.product_id, queue_id: row.id, dry_run: true });
      items.push({
        queue_id: row.id,
        product_id: row.product_id,
        http: r.http,
        outcome: lcStr(r.body?.outcome) ?? (lcStr(r.body?.error) ? "refused" : "error"),
        reason: lcStr(r.body?.reason) ?? lcStr(r.body?.error) ?? r.error,
        next: "preview",
      });
    }
    return { http: 200, body: { ok: true, ...base, due: items.length, items, written: 0 } };
  }

  const failures: string[] = [];
  let scan: Record<string, unknown> | null = null;
  const scanRes = await service.rpc("enqueue_listing_create_ready", { p_max: LISTING_CREATE_SCAN_MAX });
  if (scanRes.error) failures.push("scan: " + scanRes.error.message);
  else scan = scanRes.data && typeof scanRes.data === "object" ? scanRes.data as Record<string, unknown> : null;

  const claimRes = await service.rpc("claim_listing_create_queue", { p_limit: WORKER_CLAIM_LIMIT, p_worker: LISTING_CREATE_WORKER_ID });
  if (claimRes.error) failures.push("claim: " + claimRes.error.message);
  const claimed = claimRes.error ? [] : ((claimRes.data || []) as ListingCreateQueueRow[]);

  const dead: Array<{ queue_id: string; product_id: string; reason: string | null }> = [];
  for (const row of claimed) {
    const nowMs = Date.now();
    if (nowMs - started > LISTING_CREATE_RUN_BUDGET_MS) {
      const rel = await releaseListingCreateRow(service, row, "run_budget", nowMs);
      items.push({ queue_id: row.id, product_id: row.product_id, http: null, outcome: "released", reason: "run_budget", next: "released", available_at: rel.available_at, queue_fix: rel.error });
      continue;
    }
    const r = await callListingCreateAuto(opts.supabaseUrl, opts.serviceKey, opts.cronSecret, { product_id: row.product_id, queue_id: row.id });
    const outcome = lcStr(r.body?.outcome);
    const reason = lcStr(r.body?.reason) ?? lcStr(r.body?.error) ?? r.error;

    // Terminal: safe-act wrote the row. Repair only if its queue write failed and the row is still ours.
    if (outcome === "published" || outcome === "held" || outcome === "skipped") {
      const q = r.body?.queue as { written?: boolean } | undefined;
      let fix: string | null = null;
      if (!q || q.written !== true) {
        fix = await patchClaimedListingCreateRow(service, row.id, {
          status: outcome,
          hold_reason: outcome === "held" ? (reason || "held") : null,
          locked_at: null,
          locked_by: null,
          last_error: null,
        });
      }
      items.push({ queue_id: row.id, product_id: row.product_id, http: r.http, outcome, reason, next: "done", queue_fix: fix });
      continue;
    }

    // Auth broken: release (no attempt spent) and report a failed run.
    if (!outcome && (r.http === 401 || r.http === 403)) {
      failures.push("listing_create_auto_http_" + r.http);
      const rel = await releaseListingCreateRow(service, row, "http_" + r.http, nowMs);
      items.push({ queue_id: row.id, product_id: row.product_id, http: r.http, outcome: "refused", reason, next: "released", available_at: rel.available_at, queue_fix: rel.error });
      continue;
    }

    // Seatbelt refusal before any work (kill switch, flag off, cap, governor gate): release without spending an attempt.
    if (!outcome && r.http === 200 && r.body && r.body.ok === false && lcStr(r.body.error)) {
      const rel = await releaseListingCreateRow(service, row, String(r.body.error), nowMs);
      items.push({ queue_id: row.id, product_id: row.product_id, http: r.http, outcome: "refused", reason, next: "released", available_at: rel.available_at, queue_fix: rel.error });
      continue;
    }

    // Error (outcome error, 4xx/5xx, timeout, bad JSON): backoff, dead at MAX_ATTEMPTS.
    const attempts = Math.max(1, Number(row.attempt_count ?? 1));
    const next = nextRetry(attempts, Date.now());
    const lastError = String(reason || "listing_create_auto_failed").slice(0, 2000);
    if (next.status === "dead") {
      const fix = await patchClaimedListingCreateRow(service, row.id, { status: "dead", locked_at: null, locked_by: null, last_error: lastError });
      dead.push({ queue_id: row.id, product_id: row.product_id, reason: lastError.slice(0, 200) });
      items.push({ queue_id: row.id, product_id: row.product_id, http: r.http, outcome: outcome || "error", reason, next: "dead", attempt_count: attempts, queue_fix: fix });
    } else {
      const availableAt = new Date(next.availableAtMs).toISOString();
      const fix = await patchClaimedListingCreateRow(service, row.id, { status: "pending", locked_at: null, locked_by: null, available_at: availableAt, last_error: lastError });
      items.push({ queue_id: row.id, product_id: row.product_id, http: r.http, outcome: outcome || "error", reason, next: "retry", available_at: availableAt, attempt_count: attempts, queue_fix: fix });
    }
  }

  let healthNote: Awaited<ReturnType<typeof writeListingCreateHealthNote>> | null = null;
  if (dead.length || failures.length) healthNote = await writeListingCreateHealthNote(service, { dead, failures }, Date.now());

  const count = (pred: (i: ListingCreateRunItem) => boolean) => items.filter(pred).length;
  const ok = failures.length === 0;
  return {
    http: ok ? 200 : 500,
    body: {
      ok,
      ...base,
      scan,
      claimed: claimed.length,
      published: count((i) => i.outcome === "published"),
      held: count((i) => i.outcome === "held"),
      skipped: count((i) => i.outcome === "skipped"),
      retried: count((i) => i.next === "retry"),
      dead: dead.length,
      released: count((i) => i.next === "released"),
      items,
      failures,
      health_note: healthNote,
      written: count((i) => i.next !== "released"),
    },
  };
}
// END brain/52-listing-create-after-receive phase 5

// BEGIN brain/49-listing-text-optimizer phase 5 — mode "listing_text_optimize" (LIGHT)
// Nightly title / description optimizer (cron 'brain-listing-text-optimize-daily', 0 8,9 * * * UTC; only the run
// that is 4 AM ET proceeds, dry_run and force skip the hour check). Dispatches BEFORE runAllSensors.
// Auth: cron secret (x-cron-secret) or the exact service key for a real run; an admin JWT may only dry_run (403).
//   1. brain-safe-act listing_auto { action: "settle" }: closed pipeline experiments -> restore / champion / rest.
//      Restores are gated only by the kill switch inside listing_auto (not by the flag, cap or usage gate).
//   2. Forward gate (loadForwardGate: kill switch, act_type_enabled.ebay_listing_text_auto, daily cap) and the
//      usage gate (usage_week_pct known and < 70). Closed => no drafts tonight (not a failure, no health note).
//   3. Pre-filter + rank in the pure _shared/listingTextOptimizeNightly.ts (core eligibility, churn, champions,
//      do-not-list fail closed, no site-only backorder, no groups), then one listing_auto { action: "write" }
//      per SKU until 3 writes (MAX_WRITES_PER_NIGHT, also the cap remaining) or NIGHTLY_MAX_CALLS calls. A refused
//      title draft retries the same SKU once with title_refused (description lever). listing_auto owns get_item,
//      edited_elsewhere, the draft, validation, the ONE field write, read back and the experiment.
//   4. Health: run failure, a read-back failure, or 3+ model / validation failures => ONE health decision + bell
//      (dedupe listing-text-optimize-fail:<eastern_date>). A failed note insert never changes a listing result.
//      No buyer names anywhere (SKUs and codes only).
// dry_run: settle and writes are previewed through listing_auto dry_run (get_item read only), nothing is written.
const LISTING_TEXT_OPTIMIZE_MODE = TEXT_OPTIMIZE_PULSE_MODE; // "listing_text_optimize"

type TextOptimizeItem = {
  sku: string;
  product_id: string;
  lever: string;
  role: string;
  http: number | null;
  kind: string;
  code: string | null;
  written: boolean;
  trial_id?: string | null;
  experiment_id?: string | null;
};

/** Plan 50: per-call timeout for a revive handoff to listing_auto / price_auto_apply. */
const REVIVE_HANDOFF_TIMEOUT_MS = 20_000;

/**
 * Plan 58: revive bundle step -> queue one plan 53 team mark (same_2pack). bundle_create_auto
 * then decides and publishes under its own flag, daily cap, floor and do-not-list rules.
 * Dry run writes nothing. An existing open mark for the single is reused (no duplicate).
 */
// deno-lint-ignore no-explicit-any
async function queueReviveBundleMark(service: any, productId: string, dryRun: boolean): Promise<{ http: number | null; body: Record<string, unknown> | null; error: string | null }> {
  try {
    const open = await service.from("brain_bundle_pack_marks").select("id, status").eq("single_product_id", productId).eq("is_test", false).in("status", ["marked", "checking", "held", "created"]).limit(1);
    if (open.error) return { http: 500, body: null, error: "marks_read: " + errMsg(open.error) };
    if ((open.data || []).length) return { http: 200, body: { ok: true, code: "mark_exists", mark_id: open.data[0].id }, error: null };
    if (dryRun) return { http: 200, body: { ok: true, code: "would_queue_mark" }, error: null };
    const ins = await service.from("brain_bundle_pack_marks").insert({
      single_product_id: productId, member_product_ids: [productId, productId], kind: "same_2pack", source: "team_mark", status: "marked", is_test: false,
      last_result: { step: "queued", by: "revive", plan: "brain/58" },
    }).select("id").maybeSingle();
    if (ins.error) return { http: 500, body: null, error: "mark_insert: " + errMsg(ins.error) };
    return { http: 200, body: { ok: true, code: "mark_queued", mark_id: ins.data?.id ?? null }, error: null };
  } catch (e) {
    return { http: null, body: null, error: errMsg(e) };
  }
}

async function callListingAuto(
  supabaseUrl: string,
  serviceKey: string,
  cronSecret: string | undefined,
  body: Record<string, unknown>,
  timeoutMs: number,
): Promise<{ http: number | null; body: Record<string, unknown> | null; error: string | null }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(1000, timeoutMs));
  try {
    const headers: Record<string, string> = { "content-type": "application/json", authorization: "Bearer " + serviceKey };
    if (cronSecret) headers["x-cron-secret"] = cronSecret;
    const res = await fetch(supabaseUrl + "/functions/v1/brain-safe-act", {
      method: "POST",
      headers,
      body: JSON.stringify({ ...body, mode: LISTING_AUTO_MODE }),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    const obj = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
    return { http: res.status, body: obj, error: obj ? null : "non_json_response" };
  } catch (e) {
    return { http: null, body: null, error: ctrl.signal.aborted ? "timeout" : errMsg(e) };
  } finally {
    clearTimeout(timer);
  }
}

/** DB reads for the nightly pick. Throws on a read the pick cannot do without (=> run failure). */
async function loadTextOptimizeInput(service: SupabaseClient, nowMs: number): Promise<NightlyInput> {
  const pr = await service
    .from("products")
    .select("id, code, ebay_sku, ebay_status, ebay_do_not_list, ebay_item_group_key, site_only_backorder")
    .eq("ebay_status", "active")
    .not("ebay_sku", "is", null)
    .order("code", { ascending: true })
    .limit(500);
  if (pr.error) throw new Error("products_unreadable: " + pr.error.message);
  const products = (pr.data ?? []) as NightlyProduct[];
  const ids = products.map((p) => p.id).filter(Boolean);
  const skus = products.map((p) => String(p.ebay_sku ?? "")).filter(Boolean);
  const empty: NightlyInput = { products, sellable: new Map(), openExperimentSkus: new Set(), trials: [], champions: [], scores: new Map(), profitPerUnit: new Map() };
  if (!ids.length || !skus.length) return empty;

  const sellable = await loadSellableByProductId(service, ids);
  const ex = await service.from("brain_experiments").select("sku").in("sku", skus).in("status", ["proposed", "active"]).eq("is_test", false);
  if (ex.error) throw new Error("experiments_unreadable: " + ex.error.message);
  const tr = await service
    .from(TEXT_TRIALS_TABLE)
    .select("product_id, field, kind, status, is_test, written_at")
    .in("product_id", ids)
    .eq("kind", "forward")
    .not("written_at", "is", null);
  if (tr.error) throw new Error("trials_unreadable: " + tr.error.message);
  const ch = await service.from(TEXT_CHAMPIONS_TABLE).select("product_id, field, next_challenge_at").in("product_id", ids);
  if (ch.error) throw new Error("champions_unreadable: " + ch.error.message);

  // Context only (fail open to "unknown"): eBay score and trailing 90-day settled profit per unit.
  const scores = new Map<string, number | null>();
  try {
    for (const [sku, m] of await loadSkuScores(service, skus)) {
      const v = m.score_ebay ?? m.score_overall ?? null;
      scores.set(sku, typeof v === "number" && Number.isFinite(v) ? v : null);
    }
  } catch {
    // unknown scores rank last
  }
  const profitPerUnit = new Map<string, number | null>();
  try {
    const from = new Date(nowMs - TEXT_BRIEF_PROFIT_DAYS * 86_400_000);
    const to = new Date(nowMs);
    const orders = await loadWindowOrders(service, skus, from, to);
    for (const sku of skus) profitPerUnit.set(sku, baselineFromOrders(sku, orders.get(sku) ?? [], from, to).baseline_profit_per_unit_cents);
  } catch {
    // unknown profit ranks last
  }
  return {
    products,
    sellable,
    openExperimentSkus: new Set(((ex.data ?? []) as Array<{ sku: string | null }>).map((r) => String(r.sku ?? "")).filter(Boolean)),
    trials: (tr.data ?? []) as NightlyTrial[],
    champions: (ch.data ?? []) as NightlyChampion[],
    scores,
    profitPerUnit,
  };
}

/** Plan 66 phase 8: today's diagnosis + review rows. Null = unreadable (fail closed: the text run holds). */
async function loadTextDiagnoses(service: SupabaseClient, diagDate: string): Promise<DiagnosisConsumerRow[] | null> {
  try {
    const r = await service
      .from("brain_listing_diagnoses")
      .select("sku, cause, lever, rank, review_status, reviewed_lever, reviewed_rank, ebay_item_group_key, evidence")
      .eq("diag_date", diagDate)
      .limit(5000);
    if (r.error) return null;
    return (r.data ?? []) as DiagnosisConsumerRow[];
  } catch {
    return null;
  }
}

async function runListingTextOptimize(
  service: SupabaseClient,
  opts: { dryRun: boolean; force: boolean; supabaseUrl: string; serviceKey: string; cronSecret: string | undefined },
): Promise<{ http: number; body: Record<string, unknown> }> {
  const started = Date.now();
  const base = { mode: LISTING_TEXT_OPTIMIZE_MODE, dry_run: opts.dryRun, et_date: textEasternDate(started), max_writes: TEXT_MAX_WRITES_PER_NIGHT };
  if (!shouldRunAtHour(started, { dryRun: opts.dryRun, force: opts.force })) {
    return { http: 200, body: { ok: true, ...base, skipped: "not_eastern_run_hour", run_hour_et: NIGHTLY_RUN_HOUR_ET, written: 0 } };
  }
  const left = () => NIGHTLY_RUN_BUDGET_MS - (Date.now() - started);
  const runFailures: string[] = [];
  const readbackFailedSkus: string[] = [];
  let draftFailures = 0;
  const items: TextOptimizeItem[] = [];

  // 0) Plan 66 phase 8: diagnosis gate. Missing today's diagnosis holds the whole text run (no settle, no writes).
  const diagRows = await loadTextDiagnoses(service, textEasternDate(started));
  let textInput: NightlyInput | null = null;
  let diagHold: { reason: string; missing: string[] } | null = null;
  try {
    textInput = await loadTextOptimizeInput(service, started);
    diagHold = textDiagnosisHold(diagRows, textInput.products);
  } catch (e) {
    runFailures.push("pick_failed: " + errMsg(e).slice(0, 160));
  }
  if (diagHold) {
    console.log(LOG_PREFIX, "listing_text_optimize held:", diagHold.reason, diagHold.missing.slice(0, 10).join(","));
    return {
      http: runFailures.length ? 500 : 200,
      body: {
        ok: runFailures.length === 0, ...base, held: true, hold_reason: diagHold.reason, hold_missing: diagHold.missing.slice(0, 20),
        diag_date: textEasternDate(started), diagnosis_rows: diagRows?.length ?? null, settle: null, calls: 0, written: 0, items: [], failures: runFailures,
      },
    };
  }

  // 1) Settle closed experiments first (restores protect profit).
  let settle: Record<string, unknown> | null = null;
  const st = await callListingAuto(opts.supabaseUrl, opts.serviceKey, opts.cronSecret, { action: "settle", dry_run: opts.dryRun }, NIGHTLY_CALL_TIMEOUT_MS);
  if (st.http === 200 && st.body) {
    settle = { http: st.http, closed: st.body.closed ?? null, items: Array.isArray(st.body.items) ? (st.body.items as unknown[]).length : 0, ok: st.body.ok ?? null };
  } else {
    settle = { http: st.http, error: st.body?.error ?? st.error ?? "settle_failed" };
    runFailures.push("settle " + (st.http ?? "no_response") + " " + String(st.body?.error ?? st.error ?? ""));
  }

  // 2) Forward gate + usage gate (read only).
  let gate: Record<string, unknown> = {};
  let budget = 0;
  try {
    const g = await loadTextForwardGate(service, false, started);
    if (!g.ok) {
      gate = { ok: false, code: g.code, reason: g.reason };
    } else if (!textDraftsAllowed(g.usageWeekPct)) {
      gate = { ok: false, code: "usage_gate", usage_week_pct: g.usageWeekPct ?? null, cap: g.cap };
    } else {
      budget = nightlyWriteBudget((g.cap as { remaining?: unknown }).remaining);
      gate = { ok: true, usage_week_pct: g.usageWeekPct ?? null, cap: g.cap, budget };
    }
  } catch (e) {
    gate = { ok: false, code: "gate_check_failed", detail: errMsg(e) };
    runFailures.push("gate_check_failed");
  }

  // 3) Pick.
  // Plan 66 phase 8: build the full eligible list, then keep only reviewed title/description levers in diagnosis rank,
  // inside the existing candidate pool.
  let pick: { picks: Array<ReturnType<typeof buildNightlyCandidates>["picks"][number] & { reviewed_lever?: string }>; skipped: Record<string, number>; considered: number } | null = null;
  let diagnosisSkipped: Record<string, number> | null = null;
  if (textInput && diagRows) {
    try {
      const all = buildNightlyCandidates(textInput, started, Math.max(NIGHTLY_CANDIDATE_POOL, textInput.products.length));
      const dx = applyTextDiagnosis(all.picks, diagRows, textInput.products, NIGHTLY_CANDIDATE_POOL);
      diagnosisSkipped = dx.skipped;
      pick = { picks: dx.picks, skipped: all.skipped, considered: all.considered };
    } catch (e) {
      runFailures.push("pick_failed: " + errMsg(e).slice(0, 160));
    }
  }

  // 4) Writes (dry_run previews the top picks even when the gate is closed, so an unarmed run can be checked).
  let written = 0;
  let calls = 0;
  let stopped: string | null = null;
  const forwardOpen = opts.dryRun || gate.ok === true;
  const writeCap = opts.dryRun ? TEXT_MAX_WRITES_PER_NIGHT : budget;
  if (pick && forwardOpen) {
    for (const p of pick.picks) {
      if (written >= writeCap || calls >= NIGHTLY_MAX_CALLS || stopped) break;
      let titleRefused = false;
      for (let pass = 0; pass < 2; pass++) {
        if (calls >= NIGHTLY_MAX_CALLS || left() < NIGHTLY_MIN_CALL_MS) {
          stopped = stopped ?? "run_budget";
          break;
        }
        calls++;
        // Plan 66 phase 8: listing_auto writes exactly the reviewed lever (no title->description fallback).
        const body: Record<string, unknown> = { action: "write", product_id: p.product_id, dry_run: opts.dryRun, lever: p.lever };
        if (titleRefused) body.title_refused = true;
        const r = await callListingAuto(opts.supabaseUrl, opts.serviceKey, opts.cronSecret, body, Math.min(NIGHTLY_CALL_TIMEOUT_MS, left()));
        const c = classifyAutoResult(r.http, r.body);
        items.push({
          sku: p.sku,
          product_id: p.product_id,
          lever: String(r.body?.lever ?? (titleRefused ? "ebay_description" : p.lever)),
          role: p.role,
          http: r.http,
          kind: c.kind,
          code: c.code ?? r.error,
          written: c.kind === "written" || c.kind === "readback_failed",
          trial_id: (r.body?.trial_id as string | undefined) ?? null,
          experiment_id: (r.body?.experiment_id as string | undefined) ?? null,
        });
        if (c.kind === "written" || c.kind === "preview") written++;
        else if (c.kind === "readback_failed") {
          written++;
          readbackFailedSkus.push(p.sku);
        } else if (c.kind === "draft_failed") draftFailures++;
        else if (c.kind === "auth_failed") {
          runFailures.push("listing_auto " + c.code);
          stopped = "auth_failed";
        } else if (c.kind === "failed") runFailures.push("listing_auto " + p.sku + " " + c.code);
        else if (c.kind === "stop") stopped = c.code;
        // A refused title draft: try the description lever for the same SKU once.
        if (!p.reviewed_lever && c.kind === "draft_failed" && c.title_refused && !titleRefused && p.lever === "ebay_title") {
          titleRefused = true;
          continue;
        }
        break;
      }
    }
  }

  // 5) Health (never on dry_run; never changes the result).
  let healthNote: unknown = null;
  const reason = nightlyHealthReason({ runFailures, readbackFailedSkus, draftFailures });
  if (reason && !opts.dryRun) {
    try {
      healthNote = await writeTextOptimizeHealthNote(service, {
        reason,
        skus: [...readbackFailedSkus, ...items.filter((i) => i.kind === "draft_failed" || i.kind === "failed").map((i) => i.sku)],
        failures: runFailures,
      }, Date.now());
    } catch (e) {
      healthNote = { written: false, error: errMsg(e) };
    }
  }

  const ok = runFailures.length === 0;
  return {
    http: ok ? 200 : 500,
    body: {
      ok,
      ...base,
      settle,
      gate,
      considered: pick?.considered ?? null,
      eligible: pick?.picks.length ?? null,
      skipped_reasons: pick?.skipped ?? null,
      diagnosis_skipped: diagnosisSkipped,
      would_write: opts.dryRun ? items.filter((i) => i.kind === "preview").length : undefined,
      draft_failures: draftFailures,
      readback_failed: readbackFailedSkus.length,
      stopped,
      items,
      failures: runFailures,
      health_note: healthNote,
      elapsed_ms: Date.now() - started,
    },
  };
}
// END brain/49-listing-text-optimizer phase 5

// BEGIN brain/51-listing-photo-optimizer phase 4 — mode "listing_photo_optimize" (LIGHT)
// Nightly real-photo optimizer (cron 'brain-listing-photo-optimize-daily', 30 8,9 * * * UTC; only the run that is
// 4 AM ET proceeds (4:30), dry_run and force skip the hour check). Dispatches BEFORE runAllSensors.
// Auth: cron secret (x-cron-secret) or the exact service key for a real run; an admin JWT may only dry_run (403).
//   1. brain-safe-act image_auto { action: "settle" }: closed image experiments -> champion / rest / restore
//      (restore only if live URLs still equal after_urls; site fields restored too). Kill switch only.
//   2. image_auto { action: "pick" }: flag image_optimize_ebay, active, ebay_sku, do-not-list false, not
//      backorder / hack-order, no group, stock > 0, no open experiment, not a frozen coin, champion not resting;
//      lowest eBay score first; at most 3 (MAX_WRITES_PER_NIGHT).
//   3. One image_auto { action: "write", product_id } per pick: ONE reorder, crop or brighten of the listing's
//      own real photo (WebP in the public products bucket), get_item quantity, read back, experiment, site copy.
//   4. Run failure => ONE health decision + bell (dedupe listing-photo-optimize-fail:<eastern_date>).
// Never generates images, never spends. No new Edge function.
const LISTING_PHOTO_OPTIMIZE_MODE = PHOTO_OPTIMIZE_PULSE_MODE; // "listing_photo_optimize"
const PHOTO_CALL_TIMEOUT_MS = 45_000;
const PHOTO_RUN_BUDGET_MS = 110_000;

async function callImageAuto(
  supabaseUrl: string,
  serviceKey: string,
  cronSecret: string | undefined,
  body: Record<string, unknown>,
  timeoutMs: number,
): Promise<{ http: number | null; body: Record<string, unknown> | null; error: string | null }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(1000, timeoutMs));
  try {
    const headers: Record<string, string> = { "content-type": "application/json", authorization: "Bearer " + serviceKey };
    if (cronSecret) headers["x-cron-secret"] = cronSecret;
    const res = await fetch(supabaseUrl + "/functions/v1/brain-safe-act", {
      method: "POST",
      headers,
      body: JSON.stringify({ ...body, mode: IMAGE_AUTO_MODE }),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    const obj = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
    return { http: res.status, body: obj, error: obj ? null : "non_json_response" };
  } catch (e) {
    return { http: null, body: null, error: ctrl.signal.aborted ? "timeout" : errMsg(e) };
  } finally {
    clearTimeout(timer);
  }
}


async function callManageListingReadOnly(
  supabaseUrl: string,
  serviceKey: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown> | null> {
  if (body.action !== "get_item" && body.action !== "get_item_group" && body.action !== "list_items") {
    return { ok: false, error: "read_only_action_required" };
  }
  const r = await fetch(supabaseUrl + "/functions/v1/ebay-manage-listing", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer " + serviceKey,
      "apikey": serviceKey,
    },
    body: JSON.stringify(body),
  });
  return await r.json().catch(() => null);
}

async function runListingPhotoOptimize(
  service: SupabaseClient,
  opts: { dryRun: boolean; force: boolean; supabaseUrl: string; serviceKey: string; cronSecret: string | undefined },
): Promise<{ http: number; body: Record<string, unknown> }> {
  const started = Date.now();
  const base = { mode: LISTING_PHOTO_OPTIMIZE_MODE, dry_run: opts.dryRun, et_date: photoEasternDate(started), max_writes: PHOTO_MAX_WRITES_PER_NIGHT };
  if (!photoShouldRunAtHour(started, { dryRun: opts.dryRun, force: opts.force })) {
    return { http: 200, body: { ok: true, ...base, skipped: "not_eastern_run_hour", run_hour_et: PHOTO_RUN_HOUR_ET, written: 0 } };
  }
  const left = () => PHOTO_RUN_BUDGET_MS - (Date.now() - started);
  const failures: string[] = [];
  const items: Array<Record<string, unknown>> = [];

  // -1) Plan 68 phases 7 & 9: coverage check (read-only on eBay) + queued coverage adds (exempt from plan 66 diagnosis hold).
  let photoCoverageSummary: Record<string, unknown> | null = null;
  let photoCoverageQueued: Record<string, unknown> | null = null;
  try {
    const covRes = await runPhotoCoverageCheck(service, { dryRun: opts.dryRun }, {
      callManageListing: (b) => callManageListingReadOnly(opts.supabaseUrl, opts.serviceKey, b),
    });
    photoCoverageSummary = {
      ok: covRes.body.ok,
      checked: covRes.body.checked_listings ?? 0,
      needs_image: covRes.body.needs_image_count ?? 0,
      coverage_written: covRes.body.coverage_written ?? 0,
    };
    photoCoverageQueued = await runPhotoCoverageQueuedAdds(service, { dryRun: opts.dryRun }, {
      callCoverageAdd: (b) => callImageAuto(opts.supabaseUrl, opts.serviceKey, opts.cronSecret, b, PHOTO_CALL_TIMEOUT_MS),
    }) as unknown as Record<string, unknown>;
  } catch (e) {
    failures.push("photo_coverage: " + errMsg(e).slice(0, 160));
  }

  // 0) Plan 66 phase 9: diagnosis gate. Missing today's diagnosis holds the whole photo run (no settle, no pick, no writes).
  const diagDate = photoEasternDate(started);
  const diagRows = await loadTextDiagnoses(service, diagDate);
  let photoProducts: Array<Record<string, unknown>> | null = null;
  let diagHold: { reason: string; missing: string[] } | null = null;
  try {
    const pr = await service.from("products")
      .select("id, code, ebay_sku, ebay_status, ebay_do_not_list, site_only_backorder, ebay_item_group_key")
      .eq("ebay_status", "active");
    if (pr.error) throw new Error(errMsg(pr.error));
    photoProducts = (pr.data ?? []) as Array<Record<string, unknown>>;
    diagHold = photoDiagnosisHold(diagRows, photoProducts as unknown as Parameters<typeof photoDiagnosisHold>[1]);
  } catch (e) {
    failures.push("diagnosis_products_unreadable: " + errMsg(e).slice(0, 160));
    diagHold = { reason: "products_unreadable", missing: [] };
  }
  if (diagHold) {
    console.log(LOG_PREFIX, "listing_photo_optimize held:", diagHold.reason, diagHold.missing.slice(0, 10).join(","));
    return {
      http: failures.length ? 500 : 200,
      body: {
        ok: failures.length === 0, ...base, held: true, hold_reason: diagHold.reason, hold_missing: diagHold.missing.slice(0, 20),
        diag_date: diagDate, diagnosis_rows: diagRows?.length ?? null, settle: null, written: 0, items: [], failures,
      },
    };
  }

  // 1) Settle first (restores protect profit).
  const st = await callImageAuto(opts.supabaseUrl, opts.serviceKey, opts.cronSecret, { action: "settle", dry_run: opts.dryRun }, PHOTO_CALL_TIMEOUT_MS);
  const settle = st.http === 200 && st.body
    ? { http: st.http, ok: st.body.ok ?? null, closed: st.body.closed ?? null }
    : { http: st.http, error: st.body?.error ?? st.error ?? "settle_failed" };
  if (!(st.http === 200 && st.body)) failures.push("settle: " + String(settle.error));

  // 2) Pick (read only). Plan 66 phase 9: ask for the full eligible list (picker ceiling 100), then keep only
  //    reviewed photos levers in diagnosis rank, inside the existing nightly photo cap.
  const pk = await callImageAuto(opts.supabaseUrl, opts.serviceKey, opts.cronSecret, { action: "pick", dry_run: opts.dryRun, limit: 100 }, PHOTO_CALL_TIMEOUT_MS);
  const allPicks = pk.http === 200 && pk.body?.ok === true && Array.isArray(pk.body.picks) ? pk.body.picks as Array<Record<string, unknown>> : null;
  if (!allPicks) failures.push("pick: " + String(pk.body?.error ?? pk.error ?? pk.http));
  let picks: Array<Record<string, unknown>> | null = null;
  let diagnosisSkipped: Record<string, number> | null = null;
  if (allPicks && diagRows && photoProducts) {
    const dx = applyPhotoDiagnosis(
      allPicks as Array<Record<string, unknown> & { product_id: unknown; sku?: unknown }>,
      diagRows,
      photoProducts as unknown as Parameters<typeof applyPhotoDiagnosis>[2],
      PHOTO_MAX_WRITES_PER_NIGHT,
    );
    picks = dx.picks;
    diagnosisSkipped = dx.skipped;
  }

  // 3) One write per pick, at most 3.
  let written = 0;
  for (const p of (picks ?? []).slice(0, PHOTO_MAX_WRITES_PER_NIGHT)) {
    if (left() < 20_000) {
      items.push({ product_id: p.product_id, sku: p.sku, result: "budget_exhausted" });
      break;
    }
    const r = await callImageAuto(opts.supabaseUrl, opts.serviceKey, opts.cronSecret, { action: "write", product_id: p.product_id, dry_run: opts.dryRun }, Math.min(PHOTO_CALL_TIMEOUT_MS, left()));
    const ok = r.http === 200 && r.body?.ok === true;
    if (ok && r.body?.written === true) written++;
    if (r.http !== 200) failures.push(String(p.sku) + ": " + String(r.body?.error ?? r.error ?? r.http));
    items.push({ product_id: p.product_id, sku: p.sku, http: r.http, ok, written: r.body?.written === true, code: r.body?.error ?? null, edit: (r.body?.edit as Record<string, unknown> | undefined)?.op ?? null, trial_id: r.body?.trial_id ?? null });
    if (["kill_switch_off", "act_type_disabled", "daily_cap_reached", "settings_unavailable"].includes(String(r.body?.error ?? ""))) break;
  }

  let healthNote: unknown = null;
  if (failures.length && !opts.dryRun) {
    healthNote = await writePhotoOptimizeHealthNote(service, { reason: "nightly run failed", failures }, started);
  }
  return {
    http: 200,
    body: {
      ok: failures.length === 0,
      ...base,
      settle,
      flag_ebay: pk.body?.flag_ebay ?? null,
      considered: pk.body?.considered ?? null,
      eligible: pk.body?.eligible ?? null,
      skipped_reasons: pk.body?.skipped ?? null,
      diagnosis_skipped: diagnosisSkipped,
      diag_date: diagDate,
      written: opts.dryRun ? 0 : written,
      items,
      failures,
      health_note: healthNote,
      elapsed_ms: Date.now() - started,
    },
  };
}
// END brain/51-listing-photo-optimizer phase 4

// BEGIN brain/54-price-ads-offer-optimizer phase 5 — mode "price_offer_optimize" (LIGHT)
// Nightly price / ad rate / Best Offer / site price optimizer (cron 'brain-price-offer-optimize-daily',
// 15 10,11 * * * UTC; only the run that is 6:15 AM ET proceeds, dry_run and force skip the hour check).
// Dispatches BEFORE runAllSensors. Auth: cron secret (x-cron-secret) or the exact service key for a real run;
// an admin JWT may only dry_run (403). Leaves brain-safe-act price_auto refusing; adds no Edge function.
//   1. brain-safe-act price_auto_apply { action: "settle" } (eBay trials whose experiment closed) and
//      { action: "judge_site" } (site trials on site orders): restore / champion / rest. Restores are gated
//      inside price_auto_apply (kill switch + away mode; Best Offer restores ignore away).
//   2. Gate (read only, pure nightlyGate): kill switch, away mode (price, ads and site price wait; Best Offer
//      still runs), per-lever flags (missing = off), per-lever daily caps and the nightly cap (3).
//   3. Pre-filter + rank in the pure _shared/priceOfferOptimizeNightly.ts (do-not-list fail closed, no
//      site-only backorder, open experiment incl. plan 49 title, 7-day text change, 14-day lever churn,
//      resting champions), then one price_auto_apply { action: "write" } per pick until 3 writes or
//      NIGHTLY_MAX_CALLS calls. price_auto_apply owns the live read, protected coin promos, floor, target,
//      the ONE lever write, read back, logs and the experiment.
//   4. Health: run failure or a failed read-back => ONE health decision + bell (dedupe
//      price-optimize-fail:<eastern_date>). A failed note insert never changes a listing result. SKUs only.
// dry_run: settle, judge_site and writes are previewed through price_auto_apply dry_run; nothing is written.
type PriceOptimizeItem = {
  sku: string;
  product_id: string;
  channel: string;
  lever: string | null;
  role: string;
  http: number | null;
  kind: string;
  code: string | null;
  written: boolean;
  trial_id?: string | null;
  experiment_id?: string | null;
};

async function callPriceAutoApply(
  supabaseUrl: string,
  serviceKey: string,
  cronSecret: string | undefined,
  body: Record<string, unknown>,
  timeoutMs: number,
): Promise<{ http: number | null; body: Record<string, unknown> | null; error: string | null }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(1000, timeoutMs));
  try {
    const headers: Record<string, string> = { "content-type": "application/json", authorization: "Bearer " + serviceKey };
    if (cronSecret) headers["x-cron-secret"] = cronSecret;
    const res = await fetch(supabaseUrl + "/functions/v1/brain-safe-act", {
      method: "POST",
      headers,
      body: JSON.stringify({ ...body, mode: PRICE_AUTO_APPLY_MODE }),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    const obj = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
    return { http: res.status, body: obj, error: obj ? null : "non_json_response" };
  } catch (e) {
    return { http: null, body: null, error: ctrl.signal.aborted ? "timeout" : errMsg(e) };
  } finally {
    clearTimeout(timer);
  }
}

/** Gate inputs from brain_settings (read only). Unreadable => settingsReadable false (everything closed). */
async function loadPriceOptimizeGateSettings(service: SupabaseClient, nowMs: number): Promise<PriceGateSettings> {
  const st = await loadGovernorState(service, new Date(nowMs));
  // deno-lint-ignore no-explicit-any
  const s = st as any;
  if (!s?.settingsReadable || !s.settings) return { settingsReadable: false };
  return {
    settingsReadable: true,
    acts_enabled: s.settings.acts_enabled === true,
    awayKnownOff: s.awayModeKnown === true && s.away_mode === false,
    act_type_enabled: s.settings.act_type_enabled ?? {},
    daily_caps: s.settings.daily_caps ?? {},
  };
}

/** DB reads for the nightly pick. Throws on a read the pick cannot do without (=> run failure). */
async function loadPriceOptimizeInput(service: SupabaseClient, nowMs: number): Promise<{ input: PriceNightlyInput; trials: PriceNightlyTrial[] }> {
  const pr = await service
    .from("products")
    .select("id, code, ebay_sku, ebay_status, ebay_listing_id, ebay_offer_id, ebay_price_cents, ebay_ad_rate_pct, ebay_do_not_list, site_only_backorder, price, is_active, unit_cost, weight_g")
    .or("ebay_status.eq.active,is_active.eq.true")
    .order("code", { ascending: true })
    .limit(1000);
  if (pr.error) throw new Error("products_unreadable: " + pr.error.message);
  const products = (pr.data ?? []) as PriceNightlyProduct[];
  const ids = products.map((p) => p.id).filter(Boolean);
  const skus = [...new Set(products.flatMap((p) => [String(p.code ?? ""), String(p.ebay_sku ?? "")]).filter(Boolean))];
  const tr = await service
    .from(PRICE_TRIALS_TABLE)
    .select("product_id, sku, channel, lever, kind, status, is_test, written_at")
    .eq("kind", "forward")
    .eq("is_test", false)
    .not("written_at", "is", null)
    .gte("written_at", new Date(nowMs - 15 * 86_400_000).toISOString())
    .limit(2000);
  if (tr.error) throw new Error("price_trials_unreadable: " + tr.error.message);
  const trials = (tr.data ?? []) as PriceNightlyTrial[];
  const empty: PriceNightlyInput = { products, sellable: new Map(), siteStock: new Map(), openExperimentSkus: new Set(), lastTextChangeAt: new Map(), trials, champions: [], scores: new Map(), profitPerUnit: new Map() };
  if (!ids.length) return { input: empty, trials };

  const ebayIds = products.filter((p) => p.ebay_status === "active" && p.ebay_sku).map((p) => p.id);
  const variantsByProduct = new Map<string, Array<{ is_active?: boolean | null; unit_cost_override_cents?: unknown; weight_g_override?: unknown }>>();
  if (ids.length) {
    const vrCost = await service.from("product_variants").select("product_id, is_active, unit_cost_override_cents, weight_g_override").in("product_id", ids);
    if (vrCost.error) throw new Error("variant_cost_unreadable: " + vrCost.error.message);
    for (const v of (vrCost.data ?? []) as Array<{ product_id: string; is_active?: boolean | null; unit_cost_override_cents?: unknown; weight_g_override?: unknown }>) {
      const list = variantsByProduct.get(v.product_id) ?? [];
      list.push(v);
      variantsByProduct.set(v.product_id, list);
    }
  }
  const paidLabels = skus.length ? await loadPaidLabelBySku(service, skus) : { bySku: new Map(), error: null };
  if (paidLabels.error) throw new Error(paidLabels.error);
  const seCache = await loadEnvelopePolicyCache(service);
  for (const p of products) {
    const landed = conservativeLandedUsd({ unit_cost: p.unit_cost, weight_g: p.weight_g }, variantsByProduct.get(p.id) ?? []);
    const paid = paidLabelForSku(paidLabels.bySku, p.code, p.ebay_sku);
    p.landedUsd = landed;
    p.standardEnvelope = isEnvelopeListing(seCache, p);
    p.envelopePaidUsd = seCache.envelopePaidUsd;
    p.labelUsd = conservativeLabelUsd(p.weight_g, paid.avgUsd, paid.lastUsd, { standardEnvelope: p.standardEnvelope, envelopePaidUsd: p.envelopePaidUsd });
  }
  const sellable = ebayIds.length ? await loadSellableByProductId(service, ebayIds) : new Map<string, number>();
  const siteStock = new Map<string, number>();
  const siteIds = products.filter((p) => p.is_active === true).map((p) => p.id);
  if (siteIds.length) {
    const vr = await service.from("product_variants").select("product_id, stock, is_active").in("product_id", siteIds);
    if (vr.error) throw new Error("site_stock_unreadable: " + vr.error.message);
    for (const v of (vr.data ?? []) as Array<{ product_id: string; stock: unknown; is_active: boolean | null }>) {
      if (v.is_active === false) continue;
      const n = Number(v.stock);
      siteStock.set(v.product_id, (siteStock.get(v.product_id) ?? 0) + (Number.isFinite(n) && n > 0 ? n : 0));
    }
  }
  const ex = skus.length
    ? await service.from("brain_experiments").select("sku").in("sku", skus).in("status", ["proposed", "active"]).eq("is_test", false)
    : { data: [], error: null };
  if (ex.error) throw new Error("experiments_unreadable: " + ex.error.message);
  const tt = await service
    .from(TEXT_TRIALS_TABLE)
    .select("product_id, written_at, kind, is_test")
    .in("product_id", ids)
    .eq("kind", "forward")
    .eq("is_test", false)
    .gte("written_at", new Date(nowMs - 7 * 86_400_000).toISOString());
  if (tt.error) throw new Error("text_trials_unreadable: " + tt.error.message);
  const lastTextChangeAt = new Map<string, string | null>();
  for (const t of (tt.data ?? []) as Array<{ product_id: string; written_at: string | null }>) {
    const prev = lastTextChangeAt.get(t.product_id);
    if (t.written_at && (!prev || t.written_at > prev)) lastTextChangeAt.set(t.product_id, t.written_at);
  }
  const ch = await service.from(PRICE_CHAMPIONS_TABLE).select("product_id, lever, next_challenge_at").in("product_id", ids);
  if (ch.error) throw new Error("price_champions_unreadable: " + ch.error.message);

  // Context only (fail open to "unknown"): eBay score and trailing 90-day settled eBay profit per unit (USD).
  const scores = new Map<string, number | null>();
  const ebaySkus = products.filter((p) => p.ebay_status === "active").flatMap((p) => [String(p.code ?? ""), String(p.ebay_sku ?? "")]).filter(Boolean);
  try {
    for (const [sku, m] of await loadSkuScores(service, ebaySkus)) {
      const v = m.score_ebay ?? m.score_overall ?? null;
      scores.set(sku, typeof v === "number" && Number.isFinite(v) ? v : null);
    }
  } catch {
    // unknown scores rank last
  }
  const profitPerUnit = new Map<string, number | null>();
  try {
    const from = new Date(nowMs - 90 * 86_400_000);
    const to = new Date(nowMs);
    const orders = await loadWindowOrders(service, ebaySkus, from, to);
    for (const sku of ebaySkus) {
      const c = baselineFromOrders(sku, orders.get(sku) ?? [], from, to).baseline_profit_per_unit_cents;
      profitPerUnit.set("ebay:" + sku, typeof c === "number" && Number.isFinite(c) ? c / 100 : null);
    }
  } catch {
    // unknown profit ranks last
  }
  return {
    input: {
      products,
      sellable,
      siteStock,
      openExperimentSkus: new Set(((ex.data ?? []) as Array<{ sku: string | null }>).map((r) => String(r.sku ?? "")).filter(Boolean)),
      lastTextChangeAt,
      trials,
      champions: (ch.data ?? []) as PriceNightlyChampion[],
      scores,
      profitPerUnit,
    },
    trials,
  };
}

function settleSummary(r: { http: number | null; body: Record<string, unknown> | null; error: string | null }, key: "closed" | "judged"): Record<string, unknown> {
  if (priceSettleOk(r.http, r.body)) {
    return { http: r.http, [key]: r.body?.[key] ?? null, items: Array.isArray(r.body?.items) ? (r.body?.items as unknown[]).length : 0, ok: r.body?.ok ?? null };
  }
  return { http: r.http, error: r.body?.error ?? r.error ?? "failed" };
}

/** Plan 66 phase 10: today's diagnosis + review rows with on_site / label_status. Null = unreadable (fail closed: the money run holds). */
async function loadMoneyDiagnoses(service: SupabaseClient, diagDate: string): Promise<MoneyDiagnosisRow[] | null> {
  try {
    const r = await service
      .from("brain_listing_diagnoses")
      .select("sku, cause, lever, rank, review_status, reviewed_lever, reviewed_rank, ebay_item_group_key, evidence, on_site, label_status, hold_reason")
      .eq("diag_date", diagDate)
      .limit(5000);
    if (r.error) return null;
    return (r.data ?? []) as MoneyDiagnosisRow[];
  } catch {
    return null;
  }
}

async function runPriceOfferOptimize(
  service: SupabaseClient,
  opts: { dryRun: boolean; force: boolean; supabaseUrl: string; serviceKey: string; cronSecret: string | undefined },
): Promise<{ http: number; body: Record<string, unknown> }> {
  const started = Date.now();
  const base = { mode: PRICE_OPTIMIZE_PULSE_MODE, dry_run: opts.dryRun, et_date: priceEasternDate(started), max_writes: PRICE_NIGHTLY_WRITE_CAP };
  if (!priceShouldRunAtHour(started, { dryRun: opts.dryRun, force: opts.force })) {
    return { http: 200, body: { ok: true, ...base, skipped: "not_eastern_run_hour", run_hour_et: PRICE_NIGHTLY_RUN_HOUR_ET, written: 0 } };
  }
  const left = () => PRICE_NIGHTLY_RUN_BUDGET_MS - (Date.now() - started);
  const runFailures: string[] = [];
  const readbackFailedSkus: string[] = [];
  const items: PriceOptimizeItem[] = [];

  // 0) Plan 66 phase 10: diagnosis gate. Missing today's diagnosis holds the whole money run (no settle, no pick, no writes).
  const diagDate = priceEasternDate(started);
  const diagRows = await loadMoneyDiagnoses(service, diagDate);
  let moneyProducts: MoneyProduct[] | null = null;
  let diagHold: { reason: string; missing: string[] } | null = null;
  try {
    const pr = await service.from("products")
      .select("id, code, ebay_sku, ebay_status, ebay_do_not_list, site_only_backorder, ebay_item_group_key, is_active")
      .or("ebay_status.eq.active,is_active.eq.true");
    if (pr.error) throw new Error(errMsg(pr.error));
    moneyProducts = (pr.data ?? []) as MoneyProduct[];
    diagHold = moneyDiagnosisHold(diagRows, moneyProducts);
  } catch (e) {
    runFailures.push("diagnosis_products_unreadable: " + errMsg(e).slice(0, 160));
    diagHold = { reason: "products_unreadable", missing: [] };
  }
  if (diagHold) {
    console.log(LOG_PREFIX, "price_offer_optimize held:", diagHold.reason, diagHold.missing.slice(0, 10).join(","));
    return {
      http: runFailures.length ? 500 : 200,
      body: {
        ok: runFailures.length === 0, ...base, held: true, hold_reason: diagHold.reason, hold_missing: diagHold.missing.slice(0, 20),
        diag_date: diagDate, diagnosis_rows: diagRows?.length ?? null, settle: null, judge_site: null, calls: 0, written: 0, items: [], failures: runFailures,
      },
    };
  }

  // 1) Settle closed eBay experiments and judge site trials first (restores protect profit).
  const st = await callPriceAutoApply(opts.supabaseUrl, opts.serviceKey, opts.cronSecret, { action: "settle", dry_run: opts.dryRun }, PRICE_NIGHTLY_CALL_TIMEOUT_MS);
  const settle = settleSummary(st, "closed");
  if (!priceSettleOk(st.http, st.body)) runFailures.push("settle " + (st.http ?? "no_response") + " " + String(st.body?.error ?? st.error ?? ""));
  const js = await callPriceAutoApply(opts.supabaseUrl, opts.serviceKey, opts.cronSecret, { action: "judge_site", dry_run: opts.dryRun }, Math.min(PRICE_NIGHTLY_CALL_TIMEOUT_MS, left()));
  const judgeSite = settleSummary(js, "judged");
  if (!priceSettleOk(js.http, js.body)) runFailures.push("judge_site " + (js.http ?? "no_response") + " " + String(js.body?.error ?? js.error ?? ""));

  // 2) Pick inputs + gate (read only).
  let loaded: Awaited<ReturnType<typeof loadPriceOptimizeInput>> | null = null;
  try {
    loaded = await loadPriceOptimizeInput(service, started);
  } catch (e) {
    runFailures.push("pick_failed: " + errMsg(e).slice(0, 160));
  }
  let gate: PriceNightlyGateResult | null = null;
  try {
    // Scaled caps (optimizerDailyCap): pass the active eBay listing count; unreadable count = 0 (floor caps).
    const activeListings = (await countActiveEbayListings(service).catch(() => null)) ?? 0;
    gate = priceNightlyGate(await loadPriceOptimizeGateSettings(service, started), loaded?.trials ?? [], started, activeListings);
  } catch (e) {
    runFailures.push("gate_check_failed: " + errMsg(e).slice(0, 160));
  }
  // dry_run previews even while the flags are off (away mode still closes price, ads and site price).
  const open: PriceLever[] = opts.dryRun
    ? (gate && !gate.away ? ["ebay_ads", "ebay_price", "ebay_best_offer", "site_price"] : ["ebay_best_offer"])
    : (gate?.ok ? [...gate.open] : []);

  // 3) Pick.
  // Plan 66 phase 10: build the full eligible list, then keep only the reviewed money lever per listing (site price
  // only as the matching site price of a reviewed price lever on a product also on the site), in diagnosis rank,
  // inside the existing candidate pool. Plan 65 floor / thin-profit / label rules in price_auto_apply are unchanged.
  let pick: ReturnType<typeof buildPriceNightlyCandidates> | null = null;
  let diagnosisSkipped: Record<string, number> | null = null;
  if (loaded && open.length) {
    try {
      const all = buildPriceNightlyCandidates(loaded.input, open, started, Math.max(PRICE_NIGHTLY_CANDIDATE_POOL, loaded.input.products.length * 2));
      if (diagRows && moneyProducts) {
        const dx = applyMoneyDiagnosis(all.picks, diagRows, moneyProducts, PRICE_NIGHTLY_CANDIDATE_POOL);
        diagnosisSkipped = dx.skipped;
        pick = { picks: dx.picks, skipped: all.skipped, considered: all.considered };
      }
    } catch (e) {
      runFailures.push("pick_failed: " + errMsg(e).slice(0, 160));
    }
  }

  // 4) Writes: at most 3 per night, per-lever caps tracked locally and re-checked by price_auto_apply.
  let written = 0;
  let calls = 0;
  let stopped: string | null = null;
  const writeCap = opts.dryRun ? PRICE_NIGHTLY_WRITE_CAP : priceWritesLeft(gate ?? { budget: 0 }, 0);
  const perLever: Partial<Record<PriceLever, number>> = { ...(gate?.perLeverToday ?? {}) };
  const leverCaps = gate?.leverCaps ?? {};
  const isOpen = (l: PriceLever) => open.includes(l);
  const closeLever = (l: PriceLever | null) => {
    if (!l) return;
    const i = open.indexOf(l);
    if (i >= 0) open.splice(i, 1);
  };
  if (pick) {
    for (const p of pick.picks) {
      if (written >= writeCap || calls >= PRICE_NIGHTLY_MAX_CALLS || stopped || !open.length) break;
      if (left() < PRICE_NIGHTLY_MIN_CALL_MS) {
        stopped = "run_budget";
        break;
      }
      // Re-resolve the lever against levers closed earlier tonight (caps reached, flag or away refusals).
      let lever = p.lever;
      if (lever && !isOpen(lever)) continue;
      if (!lever && !priceChannelLevers(p.channel).every(isOpen)) {
        const next = priceChannelLevers(p.channel).find(isOpen) ?? null;
        if (!next) continue;
        lever = next;
      }
      calls++;
      const body: Record<string, unknown> = { action: "write", product_id: p.product_id, channel: p.channel, dry_run: opts.dryRun };
      if (lever) body.lever = lever;
      const r = await callPriceAutoApply(opts.supabaseUrl, opts.serviceKey, opts.cronSecret, body, Math.min(PRICE_NIGHTLY_CALL_TIMEOUT_MS, left()));
      const c = classifyPriceApplyResult(r.http, r.body);
      const usedLever = c.lever ?? lever;
      items.push({
        sku: p.sku,
        product_id: p.product_id,
        channel: p.channel,
        lever: usedLever,
        role: p.role,
        http: r.http,
        kind: c.kind,
        code: c.code ?? r.error,
        written: c.kind === "written" || c.kind === "readback_failed",
        trial_id: (r.body?.trial_id as string | undefined) ?? null,
        experiment_id: (r.body?.experiment_id as string | undefined) ?? null,
      });
      if (c.kind === "written" || c.kind === "readback_failed" || c.kind === "preview") {
        written++;
        if (c.kind === "readback_failed") readbackFailedSkus.push(p.sku);
        if (usedLever && !opts.dryRun) {
          perLever[usedLever] = (perLever[usedLever] ?? 0) + 1;
          if ((perLever[usedLever] ?? 0) >= (leverCaps[usedLever] ?? 0)) closeLever(usedLever);
        }
      } else if (c.kind === "lever_closed") closeLever(usedLever);
      else if (c.kind === "auth_failed") {
        runFailures.push("price_auto_apply " + c.code);
        stopped = "auth_failed";
      } else if (c.kind === "failed") runFailures.push("price_auto_apply " + p.sku + " " + c.code);
      else if (c.kind === "stop") stopped = c.code;
    }
  }

  // 5) Health (never on dry_run; a failed note never changes the result).
  let healthNote: unknown = null;
  const reason = priceNightlyHealthReason({ runFailures, readbackFailedSkus });
  if (reason && !opts.dryRun) {
    try {
      healthNote = await writePriceOptimizeHealthNote(service, {
        reason,
        skus: [...readbackFailedSkus, ...items.filter((i) => i.kind === "failed").map((i) => i.sku)],
        failures: runFailures,
      }, Date.now());
    } catch (e) {
      healthNote = { written: false, error: errMsg(e) };
    }
  }

  const ok = runFailures.length === 0;
  return {
    http: ok ? 200 : 500,
    body: {
      ok,
      ...base,
      settle,
      judge_site: judgeSite,
      gate: gate
        ? { ok: gate.ok, code: gate.code, away: gate.away, open: gate.open, closed: gate.closed, writes_tonight: gate.writesTonight, nightly_cap: gate.nightlyCap, budget: gate.budget, per_lever_today: gate.perLeverToday }
        : null,
      considered: pick?.considered ?? null,
      eligible: pick?.picks.length ?? null,
      skipped_reasons: pick?.skipped ?? null,
      diagnosis_skipped: diagnosisSkipped,
      diag_date: diagDate,
      calls,
      written: opts.dryRun ? 0 : written,
      would_write: opts.dryRun ? items.filter((i) => i.kind === "preview").length : undefined,
      readback_failed: readbackFailedSkus.length,
      stopped,
      items,
      failures: runFailures,
      health_note: healthNote,
      health_dedupe_key: priceNightlyHealthKey(started),
      elapsed_ms: Date.now() - started,
    },
  };
}
// END brain/54-price-ads-offer-optimizer phase 5

// BEGIN brain/42-seller-initiated-offers phase 3 — mode "seller_offer_tick" (LIGHT)
// Cron 'brain-seller-offer-tick' (35 */2 * * *). Dispatches BEFORE runAllSensors. Auth: cron secret
// (x-cron-secret) or the exact service key for a real run; an admin JWT may only dry_run (403). Adds no Edge
// function. Calls brain-safe-act seller_offer_auto (which owns the gate, find_eligible_items, floor, cap, sends
// or draft bells and the send log). Health: a failed call or a failed send => ONE health decision + bell per
// Eastern day (dedupe seller-offer-fail:<eastern_date>); never on dry_run. dry_run => plan only, nothing written.
const SELLER_OFFER_CALL_TIMEOUT_MS = 50_000;

async function callSellerOfferAuto(
  supabaseUrl: string,
  serviceKey: string,
  cronSecret: string | undefined,
  body: Record<string, unknown>,
  timeoutMs: number,
): Promise<{ http: number | null; body: Record<string, unknown> | null; error: string | null }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(1000, timeoutMs));
  try {
    const headers: Record<string, string> = { "content-type": "application/json", authorization: "Bearer " + serviceKey };
    if (cronSecret) headers["x-cron-secret"] = cronSecret;
    const res = await fetch(supabaseUrl + "/functions/v1/brain-safe-act", {
      method: "POST",
      headers,
      body: JSON.stringify({ ...body, mode: SELLER_OFFER_AUTO_MODE }),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    const obj = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
    return { http: res.status, body: obj, error: obj ? null : "non_json_response" };
  } catch (e) {
    return { http: null, body: null, error: ctrl.signal.aborted ? "timeout" : errMsg(e) };
  } finally {
    clearTimeout(timer);
  }
}

async function runSellerOfferTick(
  service: SupabaseClient,
  opts: { dryRun: boolean; supabaseUrl: string; serviceKey: string; cronSecret: string | undefined },
): Promise<{ http: number; body: Record<string, unknown> }> {
  const started = Date.now();
  const base = { mode: SELLER_OFFER_TICK_MODE, dry_run: opts.dryRun };
  const r = await callSellerOfferAuto(opts.supabaseUrl, opts.serviceKey, opts.cronSecret, { dry_run: opts.dryRun }, SELLER_OFFER_CALL_TIMEOUT_MS);
  const results = Array.isArray(r.body?.results) ? (r.body?.results as Array<Record<string, unknown>>) : [];
  // brain/42 phase 4: failures (auto call, sends, judge step) via the pure policy helper.
  const tf = collectTickFailures(r.http, r.body, r.error);
  const failures = tf.failures;
  const failedListings = tf.failedListings;
  let healthNote: unknown = null;
  if (failures.length && !opts.dryRun) {
    try {
      healthNote = await writeSellerOfferHealthNote(service, { reason: tf.reason ?? "tick_failed", listings: failedListings, failures }, Date.now());
    } catch (e) {
      healthNote = { written: false, error: errMsg(e) };
    }
  }
  const ok = failures.length === 0;
  return {
    http: ok ? 200 : 500,
    body: {
      ok,
      ...base,
      auto_http: r.http,
      run_mode: r.body?.run_mode ?? null,
      skipped: r.body?.skipped ?? null,
      cap: r.body?.cap ?? null,
      sent_today: r.body?.sent_today ?? null,
      eligible_on_ebay: r.body?.eligible_on_ebay ?? null,
      planned: r.body?.planned ?? null,
      skipped_listings: r.body?.skipped ?? null,
      sent: r.body?.sent ?? 0,
      drafted: r.body?.drafted ?? 0,
      judge: r.body?.judge ?? null,
      would_send: r.body?.would_send,
      would_draft: r.body?.would_draft,
      results,
      failures,
      health_note: healthNote,
      elapsed_ms: Date.now() - started,
    },
  };
}
// END brain/42-seller-initiated-offers phase 3

// BEGIN brain/19-new-item-sourcing phase 6 — trial modes (LIGHT)
// trial_preview / trial_save / trial_reject. Branch BEFORE runAllSensors. No outbound HTTP:
// only this project's DB (service client). Cron is refused; admin JWT or the exact service key only.
// preview writes zero rows. save: brain_settings must be read and acts_enabled === true, then one
// brain_trial_candidates row + one brain_decisions row (status proposed, lever supplier, usage_class light).
// reject: candidate status -> rejected (row kept), decision may move only proposed -> dismissed. No DELETE.
// No brain_experiments row (windowFor("supplier") is null). eBay fit fails closed via brainTrialPolicy
// on a direct products read; the fail-open ebayDoNotList helpers are never called here.
// ---------------------------------------------------------------
type TrialMode = "trial_preview" | "trial_save" | "trial_reject";
const TRIAL_MODES: readonly TrialMode[] = ["trial_preview", "trial_save", "trial_reject"];
function isTrialMode(v: unknown): v is TrialMode {
  return typeof v === "string" && (TRIAL_MODES as readonly string[]).includes(v);
}
const TRIAL_SOURCES = ["baestao", "1688", "alibaba", "aliexpress", "other"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function trialNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}
function trialStr(v: unknown, max = 2000): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s ? s.slice(0, max) : null;
}
function trialObj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
}

function trialInputs(body: Record<string, unknown>): { candidate: TrialCandidateInput; math: TrialMathInput; isTest: boolean } {
  const c = { ...body, ...trialObj(body.candidate) };
  const m = { ...body, ...trialObj(body.math) };
  const src = (trialStr(c.source, 40) || "baestao").toLowerCase();
  const candidate: TrialCandidateInput = {
    working_name: trialStr(c.working_name, 200) || "",
    source: TRIAL_SOURCES.includes(src) ? src : "other",
    demand_note: trialStr(c.demand_note),
    paste: trialStr(c.paste, 8000),
    channel_wanted: trialStr(c.channel_wanted ?? c.channel, 40),
    product_code: trialStr(c.product_code, 40),
    owner_shortlisted: c.owner_shortlisted === true,
  };
  const model = trialObj(m.model);
  const math: TrialMathInput = {
    unitCny: trialNum(m.unitCny ?? m.unit_cny) ?? NaN,
    qty: trialNum(m.qty),
    sellerFreightCny: trialNum(m.sellerFreightCny ?? m.seller_freight_cny),
    unitWeightG: trialNum(m.unitWeightG ?? m.unit_weight_g ?? m.grams) ?? NaN,
    otherParcelGrams: trialNum(m.otherParcelGrams ?? m.other_parcel_grams),
    model: {
      fixedCny: trialNum(model.fixedCny),
      perKgCny: trialNum(model.perKgCny),
      volumeFactor: trialNum(model.volumeFactor),
      fxRate: trialNum(model.fxRate),
    },
    sellUsd: trialNum(m.sellUsd ?? m.sell_usd),
    labelUsd: trialNum(m.labelUsd ?? m.label_usd),
    fvfRate: trialNum(m.fvfRate ?? m.fvf_rate),
    fixedFeeUsd: trialNum(m.fixedFeeUsd ?? m.fixed_fee_usd),
    adRate: trialNum(m.adRate ?? m.ad_rate),
    bundleProfitUsd: trialNum(m.bundleProfitUsd ?? m.bundle_profit_usd),
  };
  return { candidate, math, isTest: body.is_test === true };
}

/** Direct products read for channel fit. No code => no read => site-only (fail closed). */
async function trialProductsRead(service: SupabaseClient, code: string | null | undefined): Promise<ProductsRead | null> {
  if (!code) return null;
  try {
    const { data, error } = await service.from("products").select("code, name, ebay_do_not_list").eq("code", code).maybeSingle();
    if (error) return { error: error.message || "products_read_failed" };
    return { row: (data as ProductsRow | null) ?? null };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

async function runTrialMode(
  service: SupabaseClient,
  mode: TrialMode,
  ctx: { isCron: boolean; adminUserId: string | null; body: Record<string, unknown> },
): Promise<{ http: number; body: Record<string, unknown> }> {
  const refuse = (http: number, error: string, detail?: string) => ({
    http,
    body: { ok: false, mode, error, detail: detail ?? null, written: 0 },
  });
  if (ctx.isCron) return refuse(403, "trial_requires_admin", "Trial modes need a signed-in admin or the service key, not cron.");

  if (mode === "trial_reject") {
    const id = trialStr(ctx.body.candidate_id, 64);
    if (!id || !UUID_RE.test(id)) return refuse(400, "candidate_id_required");
    const { data: cand, error: readErr } = await service
      .from("brain_trial_candidates").select("id, status, decision_id, is_test").eq("id", id).maybeSingle();
    if (readErr) return refuse(500, "candidate_read_failed", readErr.message);
    if (!cand) return refuse(404, "candidate_not_found");
    const row = cand as { id: string; status: string; decision_id: string | null; is_test: boolean };
    let candidateMoved = false;
    if (row.status !== "rejected") {
      const { data: moved, error: upErr } = await service
        .from("brain_trial_candidates").update({ status: "rejected" }).eq("id", id).eq("status", row.status).select("id");
      if (upErr) return refuse(500, "candidate_update_failed", upErr.message);
      candidateMoved = Array.isArray(moved) && moved.length > 0;
    }
    let decision: Record<string, unknown> = { id: row.decision_id, moved: false };
    if (row.decision_id) {
      const { data: d, error: dErr } = await service.from("brain_decisions").select("id, status").eq("id", row.decision_id).maybeSingle();
      if (dErr) {
        decision = { id: row.decision_id, moved: false, error: dErr.message };
      } else if (d && (d as { status: string }).status === "proposed") {
        try {
          await transitionDecision(service, row.decision_id, "dismissed", "trial candidate rejected");
          decision = { id: row.decision_id, moved: true, from: "proposed", to: "dismissed" };
        } catch (e) {
          decision = { id: row.decision_id, moved: false, error: e instanceof Error ? e.message : String(e) };
        }
      } else {
        decision = { id: row.decision_id, moved: false, status: d ? (d as { status: string }).status : null };
      }
    }
    return {
      http: 200,
      body: { ok: true, mode, candidate_id: id, status: "rejected", candidate_moved: candidateMoved, decision, written: candidateMoved ? 1 : 0 },
    };
  }

  const { candidate, math: mathIn, isTest } = trialInputs(ctx.body);
  const read = await trialProductsRead(service, candidate.product_code);
  const math = trialLandedMath(mathIn);
  if (math.ok) candidate.estimated_cost_usd = math.trialCostUsd;
  const policy = evaluateTrialCandidate(candidate, read);
  const fit = policy.channel_fit;
  const preview = {
    candidate: { ...candidate, paste: candidate.paste ? candidate.paste.slice(0, 200) : null },
    math,
    policy,
    channel_fit: fit.channel,
    is_test: isTest,
  };

  if (mode === "trial_preview") {
    return { http: 200, body: { ok: true, mode, preview, written: 0 } };
  }

  // trial_save — kill switch fails closed.
  const { data: settings, error: setErr } = await service.from("brain_settings").select("acts_enabled").eq("id", 1).maybeSingle();
  if (setErr || !settings) return refuse(503, "settings_unreadable", setErr?.message ?? "no brain_settings row");
  if ((settings as { acts_enabled?: unknown }).acts_enabled !== true) return refuse(409, "acts_disabled", "brain_settings.acts_enabled is not true.");
  if (!math.ok) return refuse(400, "invalid_math", math.reason);
  if (policy.refused) return refuse(422, "hard_no", policy.refuse_reasons.join("; "));
  // eBay fit only on a successful direct read with ebay_do_not_list === false (double check; never trust a helper).
  if (fit.channel === "ebay" && !(read && read.error == null && read.row && read.row.ebay_do_not_list === false)) {
    return refuse(422, "ebay_not_cleared");
  }

  const landed = { ...math } as Record<string, unknown>;
  let decisionId: string;
  try {
    const res = await insertDecision(service, {
      actor: "trial_sourcing",
      lever: "supplier",
      usage_class: "light",
      status: "proposed",
      platform: fit.channel,
      proposal: "Trial SKU candidate: " + candidate.working_name,
      rationale: math.bundleNote + " Channel: " + fit.channel + " (" + fit.reason + ").",
      metrics_before: { landed, hard_no_flags: policy.hard_no_flags, channel_fit: fit, source: candidate.source },
      issue_key: "trial:" + candidate.working_name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60),
      is_test: isTest,
    });
    decisionId = res.id;
  } catch (e) {
    return refuse(500, "decision_insert_failed", e instanceof Error ? e.message : String(e));
  }
  const { data: ins, error: insErr } = await service.from("brain_trial_candidates").insert({
    working_name: candidate.working_name,
    source: candidate.source,
    demand_note: candidate.demand_note,
    landed,
    hard_no_flags: policy.hard_no_flags,
    channel_fit: fit.channel,
    status: "proposed",
    estimated_cost_usd: math.trialCostUsd,
    decision_id: decisionId,
    is_test: isTest,
    created_by: ctx.adminUserId,
  }).select("id").single();
  if (insErr || !ins) {
    try {
      await transitionDecision(service, decisionId, "dismissed", "trial candidate insert failed");
    } catch { /* leave proposed; reported below */ }
    return { http: 500, body: { ok: false, mode, error: "candidate_insert_failed", detail: insErr?.message ?? null, decision_id: decisionId, written: 1 } };
  }
  return {
    http: 200,
    body: { ok: true, mode, candidate_id: (ins as { id: string }).id, decision_id: decisionId, status: "proposed", preview, written: 2 },
  };
}
// END brain/19-new-item-sourcing phase 6 — trial modes

// ---------------------------------------------------------------
// brain/27-policy-guard phase 10 — mode "policy_ingest" (LIGHT). Same auth as store (cron secret or admin),
// but never scheduled. Branches BEFORE runAllSensors. INGEST.md says TOKEN_HELPER, so it calls ONLY the two
// documented read-only GETs (POLICY_INGEST_GETS), then ONE proposed decision + ONE policy_warning bell.
// NO_TOKEN_HELPER => ingest_not_configured, zero writes. dry_run => zero writes. Never touches acts_enabled.
// A scope error (e.g. sell.analytics.readonly) is a recorded result, not a reason to add scopes.
// ---------------------------------------------------------------

async function runPolicyIngest(service: SupabaseClient, opts: { dryRun: boolean }) {
  const etDate = easternDateKey();
  if (POLICY_INGEST_TOKEN_LINE !== "TOKEN_HELPER") {
    return { ok: true, http: 200, body: { ok: true, mode: POLICY_INGEST_MODE, status: POLICY_INGEST_NOT_CONFIGURED, et_date: etDate, written: 0 } };
  }
  const reads: PolicyIngestRead[] = [];
  let token: string | null = null;
  let tokenError: string | null = null;
  try {
    token = await getAccessToken(service);
  } catch (e) {
    tokenError = "token_error: " + errMsg(e).slice(0, 160);
  }
  for (const g of POLICY_INGEST_GETS) {
    if (!token) {
      reads.push({ key: g.key, path: g.path, http: null, ok: false, error: tokenError ?? "token_error", summary: {} });
      continue;
    }
    try {
      const resp = await fetch(EBAY_API + g.path, {
        method: "GET",
        headers: {
          Authorization: "Bearer " + token,
          Accept: "application/json",
          "X-EBAY-C-MARKETPLACE-ID": "EBAY_US",
        },
      });
      const http = resp.status;
      let body: unknown = null;
      try { body = http === 204 ? {} : await resp.json(); } catch { body = null; }
      if (resp.ok) {
        const summary = g.key === "listing_violation_summary" ? summarizeViolationSummary(body) : summarizeSellerStandards(body);
        reads.push({ key: g.key, path: g.path, http, ok: true, error: null, summary });
      } else {
        reads.push({ key: g.key, path: g.path, http, ok: false, error: ingestErrorLabel(http, body), summary: {} });
      }
    } catch (e) {
      reads.push({ key: g.key, path: g.path, http: null, ok: false, error: "fetch_error: " + errMsg(e).slice(0, 160), summary: {} });
    }
  }
  // Sell Compliance API decommissioned 2026-03-30: recorded as skipped, never called, never a failure.
  reads.push(complianceDecommissionedRead());
  const rows = buildPolicyIngestRows(reads, etDate);
  const base = { mode: POLICY_INGEST_MODE, et_date: etDate, dry_run: opts.dryRun, dedupe_key: rows.bell.dedupe_key, reads: reads.map((r) => ({ key: r.key, http: r.http, ok: r.ok, error: r.error, summary: r.summary })) };
  if (opts.dryRun) return { ok: true, http: 200, body: { ok: true, ...base, would_write: 2, written: 0 } };
  const w = await writePulsePolicyWarning(service, { warnRows: rows } as unknown as PulsePolicyStep);
  if (w.error) console.warn(LOG_PREFIX, "policy_ingest_write_failed", w.error);
  return {
    ok: !w.error,
    http: w.error ? 500 : 200,
    body: { ok: !w.error, ...base, decision_id: w.decision_id, bell_written: w.written, error: w.error, written: w.written ? 2 : 0 },
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeadersJson });
  }
  if (req.method !== "POST") {
    return json({ ok: false, error: "method_not_allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const cronSecret = Deno.env.get("CRON_SECRET");

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
    return json({ ok: false, error: "server_misconfigured" }, 500);
  }

  const isCron = Boolean(cronSecret && requireCronSecret(req));
  /** Verified admin user id (null for cron or exact service-key callers). Chat requires non-null. */
  let adminUserId: string | null = null;
  if (!isCron) {
    const authHeader = req.headers.get("authorization") || "";
    const admin = await requireAdminJson(
      createClient,
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
      LOG_PREFIX,
    );
    if (!admin.ok) return admin.response;
    // brain/09 phase 7: non-cron callers must be a verified admin user or the exact service key.
    const bearer = bearerToken(authHeader);
    if (!(admin.ok && (Boolean(admin.userId) || constantTimeEqual(bearer, supabaseServiceKey)))) {
      console.log(LOG_PREFIX + " unauthorized");
      return json({ ok: false, error: "unauthorized" }, 401);
    }
    adminUserId = admin.userId ? String(admin.userId) : null;
  }

  let mode: Mode = "preview";
  let confirm = false;
  let dryRun = false;
  let autoRevertRequested = false;
  let includeTest = false;
  let skipRevive = false;
  let reqBody: Record<string, unknown> = {};
  try {
    const body = await req.json();
    if (body && typeof body === "object" && !Array.isArray(body)) reqBody = body as Record<string, unknown>;
    mode = body?.mode === "send"
      ? "send"
      : body?.mode === "store"
      ? "store"
      : body?.mode === "score"
      ? "score"
      : body?.mode === "evaluate"
      ? "evaluate"
      : body?.mode === "heartbeat"
      ? "heartbeat"
      : body?.mode === "chat"
      ? "chat"
      : body?.mode === "support"
      ? "support"
      : body?.mode === "restock"
      ? "restock"
      : body?.mode === "parcel_draft"
      ? "parcel_draft"
      : body?.mode === "profit_drift"
      ? "profit_drift"
      : body?.mode === "policy_ingest"
      ? "policy_ingest"
      : body?.mode === "image_gap_scan"
      ? "image_gap_scan"
      : body?.mode === "qty_raise_scan"
      ? "qty_raise_scan"
      : body?.mode === "listing_create_after_receive"
      ? "listing_create_after_receive"
      : body?.mode === "listing_text_optimize"
      ? "listing_text_optimize"
      : body?.mode === "listing_photo_optimize"
      ? "listing_photo_optimize"
      : body?.mode === "photo_coverage_check"
      ? "photo_coverage_check"
      : body?.mode === "price_offer_optimize"
      ? "price_offer_optimize"
      : body?.mode === "bundle_listing_create"
      ? "bundle_listing_create"
      : body?.mode === "seller_offer_tick"
      ? "seller_offer_tick"
      : body?.mode === "eval_weekly"
      ? "eval_weekly"
      : body?.mode === "eval_preflight"
      ? "eval_preflight"
      : body?.mode === "comps_ingest"
      ? "comps_ingest"
      : body?.mode === "comps_void"
      ? "comps_void"
      : body?.mode === "analytics_compare"
      ? "analytics_compare"
      : body?.mode === "analytics_flag"
      ? "analytics_flag"
      : body?.mode === "season_scan"
      ? "season_scan"
      : body?.mode === "season_upsert"
      ? "season_upsert"
      : body?.mode === "traffic_import"
      ? "traffic_import"
      : body?.mode === "review_quality"
      ? "review_quality"
      : body?.mode === "label_cost"
      ? "label_cost"
      : body?.mode === "visibility"
      ? "visibility"
      : body?.mode === "market_comps"
      ? "market_comps"
      : body?.mode === GROWTH_SCAN_MODE
      ? "growth_scan"
      : body?.mode === "listing_diagnose"
      ? "listing_diagnose"
      : body?.mode === "listing_review"
      ? "listing_review"
      : isMileageMode(body?.mode)
      ? body.mode
      : isParcelMode(body?.mode)
      ? body.mode
      : isTrialMode(body?.mode)
      ? body.mode
      : isSiteActMode(body?.mode)
      ? body.mode
      : isCtaMode(body?.mode)
      ? body.mode
      : isCashflowMode(body?.mode)
      ? body.mode
      : "preview";
    confirm = Boolean(body?.confirm);
    dryRun = body?.dry_run === true;
    autoRevertRequested = body?.auto_revert === true;
    includeTest = body?.include_test === true;
    skipRevive = body?.skip_revive === true;
  } catch {
    // empty body = preview
  }

  const service = createClient(supabaseUrl, supabaseServiceKey);

  // brain/17-site-pod phase 7 — site fire sale + site-only backorder flag (LIGHT). Dispatches BEFORE runAllSensors
  // and every other mode. Admin JWT only (cron secret / service key => 403). Settings fail closed (kill switch,
  // act_type_enabled, daily_caps). Writes only promotions / products.site_only_backorder / brain_decisions.
  if (isSiteActMode(mode)) {
    const res = await runSiteAct(service, mode, {
      isCron,
      adminUserId,
      body: reqBody,
      deps: { loadGovernorState, insertDecision, transitionDecision },
    });
    return json(res.body, res.http);
  }

  // brain/19-new-item-sourcing phase 6 — trial sourcing modes (LIGHT). Dispatches BEFORE runAllSensors.
  // No outbound HTTP; preview writes zero rows; save needs acts_enabled === true.
  if (isTrialMode(mode)) {
    const res = await runTrialMode(service, mode, { isCron, adminUserId, body: reqBody });
    return json(res.body, res.http);
  }

  // brain/12-support-drafts phase 6 — buyer-message drafts (LIGHT). Dispatches BEFORE runAllSensors and
  // every other mode. Admin JWT only (cron secret / service key => 403). Works with acts_enabled false and
  // the kill switch on (drafts never touch a marketplace). Decisions/bells carry draft id + template only.
  if (mode === "support") {
    if (isCron || !adminUserId) {
      return json({ ok: false, mode: "support", error: "support_requires_admin_jwt", written: 0 }, 403);
    }
    const action = reqBody.action;
    // brain/12-support-drafts phase 9 — action "ingest" (on-demand, read-only). Runtime-gated by
    // SUPPORT_CAN_READ in _shared/brainSupport.ts (README can_read). While false => 409 can_read_false
    // with a plain reason, no token read, no eBay call. Never sends; no webhook topic; no cron.
    if (action === "ingest") {
      try {
        const res = await ingestSupportMessages(service, {
          supabaseUrl,
          cronSecret,
          getToken: () => getAccessToken(service),
          limit: typeof reqBody.limit === "number" ? reqBody.limit : undefined,
        });
        return json({ ok: true, mode: "support", action, ...res, written: res.created.length }, 200);
      } catch (e) {
        if (e instanceof SupportError) {
          console.error(LOG_PREFIX, "support_ingest", e.code);
          return json({ ok: false, mode: "support", action, error: e.code, detail: e.message, ...e.extra }, e.http);
        }
        const msg = errMsg(e);
        console.error(LOG_PREFIX, "support_ingest_failed", msg);
        return json({ ok: false, mode: "support", action, error: "support_ingest_failed", detail: msg }, 500);
      }
    }
    if (!isSupportAction(action)) {
      return json({ ok: false, mode: "support", error: "unknown_action", allowed: ["paste", "approve", "reject", "copy", "ingest"] }, 400);
    }
    try {
      switch (action) {
        case "paste": {
          const input = parsePasteBody(reqBody);
          const res = await createSupportDraft(service, input, { supabaseUrl, cronSecret, actor: "support" });
          return json({ ok: true, mode: "support", action, ...res, written: 1 }, 200);
        }
        case "approve":
        case "reject":
        case "copy": {
          const res = await moveSupportDraft(service, action, reqBody, adminUserId);
          return json({ ok: true, mode: "support", action, ...res }, 200);
        }
      }
    } catch (e) {
      if (e instanceof SupportError) {
        console.error(LOG_PREFIX, "support_" + action, e.code);
        return json({ ok: false, mode: "support", action, error: e.code, detail: e.message, ...e.extra }, e.http);
      }
      const msg = errMsg(e);
      console.error(LOG_PREFIX, "support_failed", msg);
      return json({ ok: false, mode: "support", action, error: "support_failed", detail: msg }, 500);
    }
  }

  // brain/11-push-and-chat phase 6 — admin chat (HEAVY). Dispatches BEFORE runAllSensors and every
  // other mode so a question never scrapes Pulse sensors. Admin JWT only (cron secret / service key => 403).
  // Governor heavy-paused (usage_week_pct null/stale-unreadable/>= 70) => usage_heavy_paused, zero writes.
  // Reads the allowlisted Brain columns above only; optional score/experiment/revive views fail open.
  // Writes at most one proposed decision (actor "chat") + one linked warn bell (never enters the action digest).
  if (mode === "chat") {
    if (isCron || !adminUserId) {
      return json({ ok: false, mode: "chat", error: "chat_requires_admin_jwt", written: 0 }, 403);
    }
    const gov = await loadGovernorState(service);
    if (!gov.heavyAllowed) {
      return json({
        ok: false,
        mode: "chat",
        error: "usage_heavy_paused",
        usage_week_pct: gov.usageWeekPct,
        reply: "Chat is paused to save usage (weekly usage unknown or at/over 70%). Update usage in the Usage tab to resume.",
        written: 0,
      }, 200);
    }
    const message = typeof reqBody.message === "string" ? reqBody.message.trim().slice(0, 2000) : "";
    const isTest = reqBody.is_test === true;
    const etDate = easternDateKey();
    const intent: ChatIntent = message ? chatIntent(message) : "today";

    const [notes, decisionsRead, acts, settings, prefs, scores, experiments, revive] = await Promise.all([
      chatRead(service.from("brain_notifications").select(CHAT_COLS.notifications)
        .is("dismissed_at", null).is("acted_at", null)
        .order("created_for_date", { ascending: false }).limit(25)),
      chatRead(service.from("v_brain_decisions_recent").select(CHAT_COLS.decisions)
        .order("ts", { ascending: false }).limit(10)),
      chatRead(service.from("brain_act_log").select(CHAT_COLS.actLog)
        .order("created_at", { ascending: false }).limit(10)),
      chatRead(service.from("brain_settings").select(CHAT_COLS.settings).eq("id", 1).limit(1)),
      chatRead(service.from("brain_push_prefs").select(CHAT_COLS.pushPrefs).order("theme", { ascending: true })),
      intent === "scores"
        ? chatRead(service.from("v_brain_sku_scores_heat").select(CHAT_COLS.scores)
          .order("overall_score", { ascending: false, nullsFirst: false }).limit(5))
        : Promise.resolve<ChatRead>({ ok: true, rows: [] }),
      intent === "experiments"
        ? chatRead(service.from("v_brain_experiments_active").select(CHAT_COLS.experiments).limit(10))
        : Promise.resolve<ChatRead>({ ok: true, rows: [] }),
      intent === "revive"
        ? chatRead(service.from("v_brain_revive_board").select(CHAT_COLS.revive).limit(10))
        : Promise.resolve<ChatRead>({ ok: true, rows: [] }),
    ]);

    const replyLines: string[] = [];
    const action = notes.rows.filter((r) => r.severity === "action");
    if (intent === "help") {
      replyLines.push("Ask me about: today's bell, open decisions, the act log, usage/settings, push themes, SKU scores, experiments, or revive.");
      replyLines.push("Send propose:{title, detail?, sku?, theme?} to file a proposal for review (nothing is changed on any marketplace).");
    } else if (intent === "decisions") {
      const open = decisionsRead.rows.filter((r) => r.status === "proposed" || r.status === "approved");
      replyLines.push(open.length + " open of the last " + decisionsRead.rows.length + " decisions.");
      for (const r of open.slice(0, 5)) replyLines.push("- " + line(r, ["status", "lever", "sku", "proposal"]));
    } else if (intent === "acts") {
      replyLines.push(acts.rows.length + " recent act(s).");
      for (const r of acts.rows.slice(0, 5)) replyLines.push("- " + line(r, ["act_type", "sku", "status", "created_at"]));
    } else if (intent === "usage") {
      const s = settings.rows[0] || {};
      replyLines.push("Acts " + (s.acts_enabled === true ? "on" : "off") + "; weekly usage " + (gov.usageWeekPct ?? "unknown") + "%" + (gov.usageStale ? " (stale)" : "") + ".");
    } else if (intent === "push") {
      const off = prefs.rows.filter((r) => r.enabled !== true).map((r) => String(r.theme));
      replyLines.push(prefs.ok ? (off.length ? "Push off for: " + off.join(", ") + "." : "All push themes are on.") : "Push prefs aren't readable yet.");
    } else if (intent === "scores") {
      replyLines.push(scores.ok ? "Top SKU scores:" : "SKU scores aren't available.");
      for (const r of scores.rows) replyLines.push("- " + line(r, ["sku", "product_name", "overall_score", "overall_state"]));
    } else if (intent === "experiments") {
      replyLines.push(experiments.ok ? experiments.rows.length + " open experiment(s)." : "Experiments aren't available.");
      for (const r of experiments.rows.slice(0, 5)) replyLines.push("- " + line(r, ["sku", "lever", "status", "days_left"]));
    } else if (intent === "revive") {
      replyLines.push(revive.ok ? revive.rows.length + " SKU(s) on the revive board." : "Revive board isn't available.");
      for (const r of revive.rows.slice(0, 5)) replyLines.push("- " + line(r, ["sku", "platform"]));
    } else {
      replyLines.push(notes.rows.length + " open bell item(s), " + action.length + " needing action.");
      for (const r of (action.length ? action : notes.rows).slice(0, 5)) replyLines.push("- " + line(r, ["theme", "sku", "title"]));
    }

    // Optional write tool: one proposed decision + one linked warn bell. Idempotent per day/title/sku.
    const propose = reqBody.propose && typeof reqBody.propose === "object" && !Array.isArray(reqBody.propose)
      ? reqBody.propose as Record<string, unknown>
      : null;
    let wrote: Record<string, unknown> | null = null;
    if (propose) {
      const title = typeof propose.title === "string" ? propose.title.trim().slice(0, 200) : "";
      if (!title) {
        return json({ ok: false, mode: "chat", error: "propose_title_required", intent, reply: replyLines.join("\n"), written: 0 }, 400);
      }
      const detail = typeof propose.detail === "string" ? propose.detail.trim().slice(0, 1000) : (message || null);
      const sku = typeof propose.sku === "string" && propose.sku.trim() ? propose.sku.trim().slice(0, 100) : null;
      const theme = isBrainPushTheme(propose.theme) ? propose.theme : "health";
      const issueKey = "chat-" + fnv1a(title.toLowerCase() + "|" + (sku ?? ""));
      const dedupeKey = etDate + ":" + issueKey + (isTest ? ":test" : "");
      let decisionId: string;
      let decisionCreated = false;
      try {
        const res = await insertDecision(service, {
          actor: "chat",
          lever: "chat",
          usage_class: "heavy",
          status: "proposed",
          platform: "all",
          sku,
          dedupe_key: dedupeKey,
          issue_key: issueKey,
          proposal: title,
          rationale: detail,
          policy_flags: { source: "chat", propose_only: true },
          is_test: isTest,
        });
        decisionId = res.id;
        decisionCreated = res.created;
      } catch (e) {
        const msg = errMsg(e);
        console.error(LOG_PREFIX, "chat_decision_failed", msg);
        return json({ ok: false, mode: "chat", error: "chat_decision_failed", detail: msg, intent, written: 0 }, 500);
      }
      const { error: bellErr } = await service
        .from("brain_notifications")
        .upsert({
          dedupe_key: dedupeKey,
          theme,
          severity: "warn",
          sku,
          title: "Chat proposal: " + title,
          detail,
          propose: title,
          created_for_date: etDate,
          decision_id: decisionId,
          payload: { item_id: issueKey, propose_only: true, source: "chat", is_test: isTest },
        }, { onConflict: "dedupe_key", ignoreDuplicates: true });
      if (bellErr) {
        console.error(LOG_PREFIX, "chat_bell_failed", bellErr.message);
        return json({ ok: false, mode: "chat", error: "chat_bell_failed", detail: bellErr.message, decision_id: decisionId, intent }, 500);
      }
      wrote = { decision_id: decisionId, decision_created: decisionCreated, bell_dedupe_key: dedupeKey, severity: "warn", is_test: isTest };
      replyLines.push(decisionCreated ? "Filed your proposal for review (no marketplace change)." : "That proposal is already filed today.");
    }

    const readErrors: Record<string, string> = {};
    for (const [k, r] of Object.entries({ notes, decisions: decisionsRead, acts, settings, prefs, scores, experiments, revive })) {
      if (!r.ok && r.error) readErrors[k] = r.error;
    }
    return json({
      ok: true,
      mode: "chat",
      intent,
      reply: replyLines.join("\n"),
      usage_week_pct: gov.usageWeekPct,
      read_errors: readErrors,
      wrote,
      written: wrote && wrote.decision_created ? 1 : 0,
    }, 200);
  }

  // brain/09-trust-and-seatbelts phase 7 — 8 AM ET heartbeat (light). Dispatches BEFORE runAllSensors
  // (and every other mode) so a sensor crash can never block the health check and sensors never run twice.
  // Read-only unless the 7 AM ET store build missed/failed after 07:30 ET; then decision FIRST, bell second.
  // Either write failing => HTTP 500 with the health payload (never a bell row with null decision_id).
  if (mode === "heartbeat") {
    const { data: healthRaw, error: healthErr } = await service.rpc("brain_check_morning_pulse_health");
    if (healthErr) {
      console.error(LOG_PREFIX, "heartbeat_check_failed", healthErr.message);
      return json({ ok: false, mode: "heartbeat", dry_run: dryRun, error: "heartbeat_check_failed", detail: healthErr.message, written: 0 }, 500);
    }
    const health = (healthRaw && typeof healthRaw === "object" ? healthRaw : { raw: healthRaw ?? null }) as Record<string, unknown>;
    if (dryRun || health.before_window === true || health.healthy === true) {
      return json({ ok: true, mode: "heartbeat", dry_run: dryRun, health, written: 0 }, 200);
    }

    // Unhealthy (or malformed => treated as unhealthy; fail closed toward alerting Justin).
    const etDate = typeof health.et_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(health.et_date)
      ? health.et_date
      : easternDateKey();
    const issueKey = "health-missed-pulse-7am";
    const dedupeKey = etDate + ":" + issueKey;
    const reason = typeof health.reason === "string" && health.reason ? health.reason : "unknown";
    const title = "7 AM Pulse build missed or failed";
    const detail = "The 7 AM ET brain-notifications store build did not complete cleanly (" + reason + "). The bell may be stale today.";
    const propose = "Check pg_cron brain-notifications-build-7am-et and the brain-ebay-pulse logs, then re-run mode:\"store\" if needed.";

    let decisionId: string;
    let decisionCreated = false;
    try {
      const res = await insertDecision(service, {
        actor: "heartbeat",
        lever: "health",
        usage_class: "light",
        status: "proposed",
        platform: "all",
        dedupe_key: dedupeKey,
        issue_key: issueKey,
        proposal: propose,
        rationale: detail,
        metrics_before: { health },
      });
      decisionId = res.id;
      decisionCreated = res.created;
    } catch (e) {
      const msg = errMsg(e);
      console.error(LOG_PREFIX, "heartbeat_decision_failed", msg);
      return json({ ok: false, mode: "heartbeat", dry_run: false, error: "heartbeat_decision_failed", detail: msg, health, written: 0 }, 500);
    }

    const { error: bellErr } = await service
      .from("brain_notifications")
      .upsert({
        dedupe_key: dedupeKey,
        theme: "health",
        severity: "action",
        sku: null,
        title,
        detail,
        propose,
        created_for_date: etDate,
        decision_id: decisionId,
        payload: { item_id: issueKey, propose_only: true, health },
      }, { onConflict: "dedupe_key", ignoreDuplicates: true });
    if (bellErr) {
      console.error(LOG_PREFIX, "heartbeat_bell_failed", bellErr.message);
      return json({ ok: false, mode: "heartbeat", dry_run: false, error: "heartbeat_bell_failed", detail: bellErr.message, decision_id: decisionId, health, written: 0 }, 500);
    }
    // Re-run safety: an existing bell for this key that somehow lacks decision_id gets linked.
    const { error: linkErr } = await service
      .from("brain_notifications")
      .update({ decision_id: decisionId })
      .eq("dedupe_key", dedupeKey)
      .is("decision_id", null);
    if (linkErr) {
      console.error(LOG_PREFIX, "heartbeat_bell_link_failed", linkErr.message);
      return json({ ok: false, mode: "heartbeat", dry_run: false, error: "heartbeat_bell_link_failed", detail: linkErr.message, decision_id: decisionId, health }, 500);
    }
    return json({ ok: true, mode: "heartbeat", dry_run: false, health, decision_id: decisionId, decision_created: decisionCreated, dedupe_key: dedupeKey, written: 1 }, 200);
  }


  // brain/26-analytics-views phase 3 — analytics_compare / analytics_flag (LIGHT, read-mostly). Admin JWT or exact
  // service key only; cron => 403. Dispatches BEFORE runAllSensors. analytics_compare is read-only (old queries vs
  // the five v_brain_* views). analytics_flag: no body.enable => read state; enable:false => always allowed
  // (rollback to old queries); enable:true => refused unless a fresh compare is zero-diff with no errors.
  // dry_run => zero writes. No marketplace calls.
  if (mode === "analytics_compare" || mode === "analytics_flag") {
    if (isCron) return json({ ok: false, mode, error: "admin_or_service_only", written: 0 }, 403);
    const flag = await readAnalyticsViewsFlag(service);
    if (mode === "analytics_compare") {
      const compare = await compareSensorPairs(analyticsSensorPairs(service));
      return json({ ok: compare.ok, mode, flag, compare, written: 0 }, compare.ok ? 200 : 500);
    }
    const enable = reqBody.enable === true ? true : reqBody.enable === false ? false : null;
    if (enable === null) return json({ ok: true, mode, flag, written: 0 });
    const compare = enable ? await compareSensorPairs(analyticsSensorPairs(service)) : null;
    const decision = decideFlagChange(enable, compare);
    if (!decision.allowed) return json({ ok: false, mode, flag, compare, decision, written: 0 }, 409);
    if (dryRun) return json({ ok: true, mode, dry_run: true, flag, compare, decision, written: 0 });
    try {
      await writeAnalyticsViewsFlag(service, enable);
    } catch (e) {
      return json({ ok: false, mode, error: e instanceof Error ? e.message : String(e), written: 0 }, 500);
    }
    const after = await readAnalyticsViewsFlag(service);
    return json({ ok: after.readable && after.on === enable, mode, flag: after, compare, decision, written: 1 });
  }

  // brain/33-market-intel phase 3 — comps_ingest / comps_void (LIGHT). Admin JWT or service key only; cron => 403.
  // Dispatches BEFORE runAllSensors. No outbound HTTP; propose-only gap decisions; dry_run => zero writes.
  if (mode === "comps_ingest" || mode === "comps_void") {
    if (isCron) return json({ ok: false, mode, error: "admin_or_service_only", written: 0 }, 403);
    const res = await runCompsMode(service, mode, { adminUserId, body: reqBody, dryRun });
    return json(res.body, res.http);
  }

  // brain/25-profit-sot-audit phase 8 — profit_drift (light). Same auth as store (cron secret or admin).
  // Dispatches BEFORE runAllSensors. Clean => zero writes; dry_run => zero writes.
  if (mode === "profit_drift") {
    const res = await runProfitDrift(service, { dryRun });
    return json({ mode: "profit_drift", ...res }, res.ok ? 200 : 500);
  }

  // brain/27-policy-guard phase 10 — policy_ingest (light, read-only eBay GETs). Same auth as store; not on a cron.
  // Dispatches BEFORE runAllSensors. NO_TOKEN_HELPER => ingest_not_configured; dry_run => zero writes.
  if (mode === "policy_ingest") {
    const res = await runPolicyIngest(service, { dryRun });
    return json(res.body, res.http);
  }

  // brain/29-image-pipeline phase 7 — image_gap_scan (light). Same auth as store (cron secret or admin).
  // Dispatches BEFORE runAllSensors. dry_run => zero writes; nothing found => zero rows.
  if (mode === "image_gap_scan") {
    const res = await runImageGapScan(service, { dryRun });
    return json(res.body, res.http);
  }

  // brain/52-listing-create-after-receive phase 5 — listing_create_after_receive (light). Same auth as store
  // (cron secret or admin). Dispatches BEFORE runAllSensors. dry_run => no scan, no claim, no queue write.
  if (mode === "listing_create_after_receive") {
    const res = await runListingCreateAfterReceive(service, { dryRun, supabaseUrl, serviceKey: supabaseServiceKey, cronSecret });
    return json(res.body, res.http);
  }

  // brain/49-listing-text-optimizer phase 5 — listing_text_optimize (light). Real runs: cron secret or the exact
  // service key; an admin JWT may only dry_run. Dispatches BEFORE runAllSensors. dry_run => nothing written.
  if (mode === "listing_text_optimize") {
    if (adminUserId && !dryRun) {
      return json({ ok: false, mode: "listing_text_optimize", error: "cron_secret_required", reason: "A real run needs the cron secret or the service key; an admin session may only dry_run.", written: 0 }, 403);
    }
    const res = await runListingTextOptimize(service, { dryRun, force: reqBody.force === true, supabaseUrl, serviceKey: supabaseServiceKey, cronSecret });
    return json(res.body, res.http);
  }

  // brain/51-listing-photo-optimizer phase 4 — listing_photo_optimize (light). Real runs: cron secret or the exact
  // service key; an admin JWT may only dry_run. Dispatches BEFORE runAllSensors. dry_run => nothing written.
  // brain/68-listing-photo-coverage phase 7 — photo_coverage_check (read-only on eBay).
  if (mode === PHOTO_COVERAGE_CHECK_MODE) {
    if (adminUserId && !dryRun) {
      return json({ ok: false, mode: PHOTO_COVERAGE_CHECK_MODE, error: "cron_secret_required", reason: "A real run needs the cron secret or the service key; an admin session may only dry_run." }, 403);
    }
    const res = await runPhotoCoverageCheck(service, { dryRun }, {
      callManageListing: (b) => callManageListingReadOnly(supabaseUrl, supabaseServiceKey, b),
    });
    return json(res.body, res.http);
  }

  if (mode === "listing_photo_optimize") {
    if (adminUserId && !dryRun) {
      return json({ ok: false, mode: "listing_photo_optimize", error: "cron_secret_required", reason: "A real run needs the cron secret or the service key; an admin session may only dry_run.", written: 0 }, 403);
    }
    const res = await runListingPhotoOptimize(service, { dryRun, force: reqBody.force === true, supabaseUrl, serviceKey: supabaseServiceKey, cronSecret });
    return json(res.body, res.http);
  }

  // brain/54-price-ads-offer-optimizer phase 5 — price_offer_optimize (light). Real runs: cron secret or the exact
  // service key; an admin JWT may only dry_run. Dispatches BEFORE runAllSensors. dry_run => nothing written.
  if (mode === "price_offer_optimize") {
    if (adminUserId && !dryRun) {
      return json({ ok: false, mode: "price_offer_optimize", error: "cron_secret_required", reason: "A real run needs the cron secret or the service key; an admin session may only dry_run.", written: 0 }, 403);
    }
    const res = await runPriceOfferOptimize(service, { dryRun, force: reqBody.force === true, supabaseUrl, serviceKey: supabaseServiceKey, cronSecret });
    return json(res.body, res.http);
  }

  // brain/53-bundle-listing-create phase 4 — bundle_listing_create (light). Real runs: cron secret or the exact
  // service key; an admin JWT may only dry_run. 5 AM ET hour guard (dry_run / force skip it). Dispatches BEFORE
  // runAllSensors. Calls brain-safe-act bundle_create_auto once; a failed call writes one health note per ET day.
  if (mode === "bundle_listing_create") {
    if (adminUserId && !dryRun) {
      return json({ ok: false, mode: BUNDLE_LISTING_PULSE_MODE, error: "cron_secret_required", reason: "A real run needs the cron secret or the service key; an admin session may only dry_run.", published: 0 }, 403);
    }
    const res = await runBundleListingCreatePulse(service, {
      dryRun,
      force: reqBody.force === true,
      isTest: reqBody.is_test === true,
      markId: typeof reqBody.mark_id === "string" ? reqBody.mark_id : null,
      supabaseUrl,
      serviceKey: supabaseServiceKey,
      cronSecret,
      // deno-lint-ignore no-explicit-any
      insertDecision: (svc: any, row: any) => insertDecision(svc, row),
    });
    return json(res.body, res.http);
  }

  // brain/42-seller-initiated-offers phase 3 — seller_offer_tick (light). Real runs: cron secret or the exact
  // service key; an admin JWT may only dry_run. Dispatches BEFORE runAllSensors. dry_run => nothing written.
  if (mode === "seller_offer_tick") {
    if (adminUserId && !dryRun) {
      return json({ ok: false, mode: "seller_offer_tick", error: "cron_secret_required", reason: "A real run needs the cron secret or the service key; an admin session may only dry_run.", sent: 0 }, 403);
    }
    const res = await runSellerOfferTick(service, { dryRun, supabaseUrl, serviceKey: supabaseServiceKey, cronSecret });
    return json(res.body, res.http);
  }

  // brain/39-brain-evals phase 4 — eval_weekly / eval_preflight (light). Real runs: cron secret or the exact
  // service key; an admin JWT may only dry_run. Dispatches BEFORE runAllSensors. Reads brain_golden_cases only
  // (no eBay). dry_run => nothing written; is_test marks the run row (and any health decision) as test.
  if (mode === "eval_weekly" || mode === "eval_preflight") {
    if (adminUserId && !dryRun) {
      return json({ ok: false, mode, error: "cron_secret_required", reason: "A real run needs the cron secret or the service key; an admin session may only dry_run.", written: 0 }, 403);
    }
    const res = await runEvalMode(service, mode, {
      dryRun,
      isTest: reqBody.is_test === true,
      actType: typeof reqBody.act_type === "string" ? reqBody.act_type.trim() : null,
    });
    return json(res.body, res.http);
  }

  // brain/31-parcel-automation phase 4 — parcel_inbound (cron secret or admin; dry_run writes nothing),
  // parcel_tracking_save and parcel_receipt_save (admin or exact service key; cron refused). Dispatches BEFORE
  // runAllSensors. Never receives stock, never changes stock / channel qty, never writes parcel_not_received.
  if (isParcelMode(mode)) {
    const res = await runParcelMode(service, mode, { isCron, adminUserId, dryRun, body: reqBody });
    return json(res.body, res.http);
  }

  // brain/32-seasonal-engine phase 8 — season_scan (LIGHT; cron secret or admin, same as store) and season_upsert
  // (admin JWT only; cron / service key => 403). Both dispatch BEFORE runAllSensors. Scan: one bell per open season
  // per ET day (decision_id + dedupe_key). Upsert: lever-season decision first, then one brain_seasons row. No eBay.
  if (mode === "season_scan") {
    const res = await runSeasonScan(service, { dryRun }, { insertDecision });
    return json(res.body, res.http);
  }
  if (mode === "season_upsert") {
    const res = await runSeasonUpsert(service, { isCron, adminUserId, body: reqBody, dryRun }, { insertDecision });
    return json(res.body, res.http);
  }

  // brain/37-cashflow-forecast phase 3 — cashflow (LIGHT, read-only). Same cron-secret / admin-JWT auth as score.
  // Dispatches BEFORE runAllSensors. Reads v_brain_cashflow_30d and returns the forecast plus a read-only
  // "can we afford X" answer (body.amount_cents, body.kind parcel|tool|other) via _shared/cashflowAfford.ts.
  // Writes zero rows even if cash_alerts_enabled is true: no bell, no decision, no spend, no order.
  if (isCashflowMode(mode)) {
    try {
      const res = await runCashflowMode(service, { body: reqBody });
      return json(res.body, res.http);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(LOG_PREFIX, "cashflow_mode_failed", msg);
      return json({ ok: false, mode, error: "cashflow_mode_failed", detail: msg, written: 0 }, 500);
    }
  }

  // brain/34-cta-ab-rotation phase 3 — cta_propose | cta_close (LIGHT, propose-only). Admin JWT only (cron secret /
  // bare service key => 403). Dispatches BEFORE runAllSensors. propose: refuses a second open test and any payload
  // naming labelPrint.js, promotions, print files or a new live coupon; decision (lever cta_offer, proposed) then one
  // brain_cta_tests row. close: proposed -> cancelled, active -> closed + keep/revert/inconclusive. Never writes
  // promotions, print files, inserts, banners or coupons; no act path. dry_run writes zero rows.
  if (isCtaMode(mode)) {
    try {
      const res = await runCtaMode(service, mode, { isCron, adminUserId, body: reqBody }, { insertDecision, transitionDecision });
      return json(res.body, res.http);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(LOG_PREFIX, "cta_mode_failed", msg);
      return json({ ok: false, mode, error: "cta_mode_failed", detail: msg, written: 0 }, 500);
    }
  }

  // brain/35-reviews-and-ugc phase 3 — review_quality (light). Same cron-secret / admin-JWT auth as score.
  // Dispatches BEFORE runAllSensors. One propose-only bell (theme quality, lever supplier) per low-rated SKU per
  // ET day (decision_id + dedupe_key). No rating <= 2 => zero rows. No listing end, stock write, SMS or eBay call.
  if (mode === "review_quality") {
    try {
      const res = await runReviewQuality(service, { dryRun }, { insertDecision });
      return json(res.body, res.http);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(LOG_PREFIX, "review_quality_failed", msg);
      return json({ ok: false, mode: "review_quality", dry_run: dryRun, error: "review_quality_failed", detail: msg, written: 0 }, 500);
    }
  }

  // brain/36-books-and-tax phase 3 — mileage_prompt | mileage_confirm | mileage_void (light). Same cron-secret /
  // admin-JWT auth as score. Dispatches BEFORE runAllSensors. prompt: one propose-only bell (theme mileage, lever
  // mileage) per ET day with outbound labels and no Mileage expense; nothing found => zero rows. confirm/void:
  // dry_run defaults TRUE; a live expenses insert/delete needs dry_run:false AND an admin JWT. No Plaid, no eBay.
  if (isMileageMode(mode)) {
    try {
      const res = await runMileageMode(service, mode, { isCron, adminUserId, body: reqBody, dryRun }, { insertDecision });
      return json(res.body, res.http);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(LOG_PREFIX, "mileage_failed", msg);
      return json({ ok: false, mode, error: "mileage_failed", detail: msg, written: 0 }, 500);
    }
  }

  // brain/30-restock-raise-acts phase 9 — qty_raise_scan (light). Same auth as store (cron secret or admin).
  // Dispatches BEFORE runAllSensors. dry_run => zero writes; nothing found => zero rows. Never calls eBay.
  if (mode === "qty_raise_scan") {
    const res = await runQtyRaiseScan(service, { dryRun });
    return json(res.body, res.http);
  }

  // brain/13-restock-parcel phase 6 — restock parcel calibrate (light, compute-only). Dispatches BEFORE
  // runAllSensors. Never writes brain_notifications or brain_decisions (dry_run is moot: nothing is written);
  // the daily mode:"store" path owns the bell + decision via sensorRestockParcel + buildProposalRow.
  if (mode === "restock") {
    try {
      const coverRaw = Number(reqBody.cover_days);
      const { item, meta } = await buildRestockParcelProposal(service, {
        coverDays: Number.isFinite(coverRaw) && coverRaw > 0 ? coverRaw : undefined,
        skipFit: reqBody.skip_fit === true,
      });
      const ok = meta.status !== "error";
      if (!ok) console.error(LOG_PREFIX, "restock_compute_failed", meta.error ?? "");
      return json({ ok, mode: "restock", dry_run: dryRun, compute_only: true, item, meta, written: 0 }, ok ? 200 : 500);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(LOG_PREFIX, "restock_failed", msg);
      return json({ ok: false, mode: "restock", dry_run: dryRun, compute_only: true, error: "restock_failed", detail: msg, written: 0 }, 500);
    }
  }

  // brain/73: parcel_draft. dry_run defaults true (only dry_run === false can write).
  // Writes parcel_plan_items only when auto_draft_enabled AND acts_enabled. Admin or cron secret.
  if (mode === PARCEL_DRAFT_MODE) {
    const draftDry = reqBody.dry_run !== false;
    try {
      const res = await runParcelDraft(service, { dryRun: draftDry });
      return json({
        ok: res.ok,
        mode: "parcel_draft",
        dry_run: res.dry_run,
        auto_draft_enabled: res.auto_draft_enabled,
        acts_enabled: res.acts_enabled,
        written: res.written,
        would_write: res.would_write,
        diff: { inserts: res.diff.inserts.length, updates: res.diff.updates.length, removes: res.diff.removes.length, needs_data: res.diff.needsData, notes: res.diff.notes },
        notes: res.notes,
        error: res.error ?? null,
      }, res.ok ? 200 : 500);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(LOG_PREFIX, "parcel_draft_failed", msg);
      return json({ ok: false, mode: "parcel_draft", dry_run: draftDry, error: "parcel_draft_failed", detail: msg, written: 0 }, 500);
    }
  }

  // brain/44-traffic-impressions phase 5 — traffic_import (light). Same cron-secret / admin-JWT auth as score.
  // Dispatches BEFORE runAllSensors. dry_run writes nothing; scope error => scope_missing, no scopes added.
  if (mode === "traffic_import") {
    try {
      const res = await runTrafficImport(service, { dryRun, dryRunRead: reqBody.dry_run_read === true, dates: reqBody.dates });
      return json(res.body, res.http);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(LOG_PREFIX, "traffic_import_failed", safeTrafficDetail(msg));
      return json({ ok: false, mode: "traffic_import", dry_run: dryRun, error: "traffic_import_failed", detail: safeTrafficDetail(msg) }, 500);
    }
  }

  // brain/60-ebay-label-cost-cut phase 3 — label_cost (light, propose-only). Same cron-secret / admin-JWT auth
  // as score. Dispatches BEFORE runAllSensors. Reads v_brain_label_cost; dry_run writes nothing; otherwise at most
  // 10 proposed label_service_pick decisions (one per SKU). No bell, no theme, no label purchase, no listing write.
  if (mode === "label_cost") {
    try {
      const res = await runLabelCost(service, { dryRun, insertDecision });
      return json(res.body, res.http);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(LOG_PREFIX, "label_cost_failed", msg);
      return json({ ok: false, mode: "label_cost", dry_run: dryRun, error: "label_cost_failed", detail: msg, written: 0 }, 500);
    }
  }

  // brain/61-ebay-visibility-triage phase 3 — visibility (light, propose-only). Same cron-secret / admin-JWT auth
  // as score. Dispatches BEFORE runAllSensors. Reads v_brain_visibility_triage + brain_visibility_findings; returns the
  // ranked queue and at most 10 proposed visibility_fix decisions (49/51/54 = hint rows). probe:true runs the read-only
  // Browse API rank probe (1 call per listing per ET day, capped). dry_run writes nothing. No bell, no listing write.
  // brain/66-listing-diagnosis-agent phase 6 -- listing_diagnose (light). Same cron-secret / admin-JWT auth as score.
  // Dispatches BEFORE runAllSensors. Reads existing listing, score, traffic, floor, label, experiment, visibility, and
  // family facts; writes one brain_listing_diagnoses row per active eBay listing (variation group = one row).
  // dry_run writes nothing. Never writes a marketplace, decision, or bell. No cron is armed here.
  if (mode === LISTING_DIAGNOSE_MODE) {
    try {
      const res = await runListingDiagnose(supabaseDiagnosisIo(service), { dryRun });
      return json(res.body, res.http);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(LOG_PREFIX, "listing_diagnose_failed", msg);
      return json({ ok: false, mode: "listing_diagnose", dry_run: dryRun, error: "listing_diagnose_failed", detail: msg, written: 0, marketplace_writes: 0 }, 500);
    }
  }

  // brain/66-listing-diagnosis-agent phase 7 -- listing_review (light). Same auth as listing_diagnose.
  // Dispatches BEFORE runAllSensors. Records a Smojo review of today's diagnosis until KK Listings exists
  // (brain_settings.kk_listings_enabled), then stores the KK Listings confirm or lever/rank change with a data
  // reason. usage_pct >= 70 or away mode skips and keeps the diagnosis lever. Never calls a listing write. No cron here.
  if (mode === LISTING_REVIEW_MODE) {
    try {
      const res = await runListingReview(supabaseReviewIo(service), { dryRun, usagePct: reqBody.usage_pct, review: (reqBody.review ?? null) as Parameters<typeof runListingReview>[1]["review"] });
      return json(res.body, res.http);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(LOG_PREFIX, "listing_review_failed", msg);
      return json({ ok: false, mode: "listing_review", dry_run: dryRun, error: "listing_review_failed", detail: msg, written: 0, marketplace_writes: 0, listing_writes: 0 }, 500);
    }
  }

  // brain/71-ebay-market-comps phase 5 -- market_comps (light, read-only Browse + capped sold comps).
  // Same cron-secret / admin-JWT auth as visibility. Dispatches BEFORE runAllSensors.
  // brain/72-winner-cloning-and-impression-growth phase 6 -- growth_scan (light, proposals only).
  // Same cron-secret / admin-JWT auth as market_comps. Dispatches BEFORE runAllSensors. dry_run is the DEFAULT
  // (only body dry_run === false runs real): dry run evaluates every proposal kind regardless of the *_enabled
  // flags and writes dry_run rows only; a real run writes real rows only for kinds whose flag is on. Writes only
  // brain_growth_proposals and brain_growth_antipatterns. No eBay call, no listing write, no experiment. No cron here.
  if (mode === GROWTH_SCAN_MODE) {
    const growthDryRun = reqBody.dry_run !== false;
    try {
      const res = await runGrowthScan(supabaseGrowthIo(service), { dryRun: growthDryRun });
      return json(res.body, res.http);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(LOG_PREFIX, "growth_scan_failed", msg);
      return json({ ok: false, mode: "growth_scan", dry_run: growthDryRun, error: "growth_scan_failed", detail: msg, written: 0, marketplace_writes: 0, listing_writes: 0, ebay_calls: 0 }, 500);
    }
  }
  if (mode === "market_comps") {
    try {
      const providerKeys: Record<string, string> = {};
      const csKey = Deno.env.get("COMPSNIPER_API_KEY") ?? "";
      const sgKey = Deno.env.get("SOLDGRAPH_API_KEY") ?? "";
      if (csKey) providerKeys.compsniper = csKey;
      if (sgKey) providerKeys.soldgraph = sgKey;
      const sellerUsername = Deno.env.get("EBAY_SELLER_USERNAME") ?? null;
      const res = await runMarketComps(service, {
        dryRun,
        dryRunRead: reqBody.dry_run_read === true,
        getAppToken,
        fetchFn: fetch,
        apiBase: EBAY_API,
        providerKeys,
        sellerUsername,
      });
      return json(res.body, res.http);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(LOG_PREFIX, "market_comps_failed", msg);
      return json({ ok: false, mode: "market_comps", dry_run: dryRun, error: "market_comps_failed", detail: msg, snapshots_written: 0, sold_written: 0 }, 500);
    }
  }
  if (mode === "visibility") {
    try {
      const res = await runVisibility(service, { dryRun, probe: reqBody.probe === true, dryRunRead: reqBody.dry_run_read === true, insertDecision, getAppToken, fetchFn: fetch, apiBase: EBAY_API });
      if (res.http === 200) {
        const catAuto = await callSafeActCategoryAuto(supabaseUrl, supabaseServiceKey, Deno.env.get("CRON_SECRET") ?? undefined, { dry_run: dryRun });
        (res.body as Record<string, unknown>).category_auto = catAuto.body ?? { ok: false, error: catAuto.error };
      }
      return json(res.body, res.http);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(LOG_PREFIX, "visibility_failed", msg);
      return json({ ok: false, mode: "visibility", dry_run: dryRun, error: "visibility_failed", detail: msg, written: 0 }, 500);
    }
  }

  // brain/06-sku-score phase 7 — nightly SKU score (light). Runs before sensors so a sensor
  // error can never fail scoring; store/preview/send paths below are untouched.
  if (mode === "score") {
    try {
      const result = await runSkuScore(service, { dryRun });
      if (!result.ok) {
        console.error(LOG_PREFIX, "score_aborted", result.error);
        return json(result, 500);
      }
      return json(result, 200);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(LOG_PREFIX, "score_failed", msg);
      return json({ ok: false, mode: "score", dry_run: dryRun, error: "score_failed", detail: msg }, 500);
    }
  }

  // brain/07-learning-loop phase 8 — nightly experiment evaluator (light). Dispatches BEFORE
  // runAllSensors so no sensor queries run at 3 AM ET and a sensor error can never block evaluation.
  // Auth is the same cron-secret / admin-JWT gate as store/score above. Zero eBay / brain-safe-act calls.
  if (mode === "evaluate") {
    try {
      // Clamp: auto-revert only counts as requested when the body asks AND brain_settings allows it.
      // Even then this plan executes no channel revert (auto_revert_executed is always false).
      const autoRevert = autoRevertRequested && await autoRevertAllowed(service);
      let stale: Awaited<ReturnType<typeof cancelStaleProposals>> | null = null;
      if (!dryRun && !includeTest) {
        try {
          stale = await cancelStaleProposals(service, { dryRun });
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          console.error(LOG_PREFIX, "stale_sweep_failed", msg);
          stale = { stale: 0, cancelled: 0, decisions_expired: 0, ids: [], errors: [msg] };
        }
      }
      const evalNow = new Date();
      const result = await evaluateActiveExperiments(service, { now: evalNow, dryRun, includeTest, autoRevert });
      // Plan 45: morning note (one per ET date, real closes only, none on dry/quiet runs) and one
      // health decision per ET date when a non-dry review fails. Both fail-open and never throw.
      const reviewNote = await writeExperimentReviewNote(service, result, evalNow);
      // Plan 64 (brain/64-family-listing-learning): target_keep teaches a family pattern, a real revert refuses,
      // a family-watch harm demotes. Real written closes only; dry runs write nothing. Never throws; no-op until tables exist.
      const familyLearning = await writeFamilyCloses(supabaseFamilyStore(service), result, evalNow);
      const evalHealth = !result.ok && !dryRun
        ? await writeExperimentEvalHealth(service, { dry_run: dryRun, errors: result.errors }, evalNow)
        : null;
      // Plan 08 (brain/08-revive-workflow): revive pass runs AFTER evaluation so steps see freshly
      // closed experiments. Fail-open: a revive error never rolls back or fails tonight's closures.
      let revive: Awaited<ReturnType<typeof runRevivePass>> | null = null;
      let reviveError: string | null = null;
      // Plan 50 (brain/50-revive-relist): title steps hand off to plan 49 listing_auto and price / ads /
      // Best Offer steps to plan 54 price_auto_apply when that family's auto flag is on (kill switch on).
      // Revive writes no listing itself and never ends one. One health decision per ET day on failure.
      let reviveHealth: Awaited<ReturnType<typeof writeReviveFailHealth>> | null = null;
      if (!skipRevive) {
        try {
          let reviveFlags: ReviveAutoFlags = {};
          try {
            // deno-lint-ignore no-explicit-any
            const gov = await loadGovernorState(service) as any;
            const on = gov?.settingsReadable === true && gov.settings?.acts_enabled === true;
            const ate = on ? (gov.settings.act_type_enabled ?? {}) : {};
            reviveFlags = {
              listing_text_auto: ate.ebay_listing_text_auto === true,
              price_auto: ate.ebay_price_optimize_auto === true,
              ads_auto: ate.ebay_ads_optimize_auto === true,
              best_offer_auto: ate.ebay_best_offer_optimize_auto === true,
              // Plan 58: plan 51 photo + plan 53 bundle optimizers, each under its own flag.
              image_auto: ate.image_optimize_ebay === true,
              bundle_auto: ate.bundle_listing_auto === true,
            };
          } catch {
            reviveFlags = {}; // unreadable settings => proposal only
          }
          const reviveHandoff: ReviveHandoff = async (h) => {
            const body: Record<string, unknown> = { action: "write", product_id: h.product_id, dry_run: h.dry_run, source: "revive" };
            const r = h.route.route === "plan51_image_auto"
              ? await callImageAuto(supabaseUrl, supabaseServiceKey, cronSecret, body, REVIVE_HANDOFF_TIMEOUT_MS)
              : h.route.route === "plan53_bundle_mark"
              ? await queueReviveBundleMark(service, h.product_id, h.dry_run)
              : h.route.route === "plan49_listing_auto"
              ? await callListingAuto(supabaseUrl, supabaseServiceKey, cronSecret, { ...body, lever: "ebay_title" }, REVIVE_HANDOFF_TIMEOUT_MS)
              : await callPriceAutoApply(supabaseUrl, supabaseServiceKey, cronSecret, { ...body, channel: "ebay", lever: h.route.price_lever }, REVIVE_HANDOFF_TIMEOUT_MS);
            const ok = r.http !== null && r.http < 500 && r.body !== null;
            const applied = ok && !h.dry_run && (r.body?.written === true || r.body?.applied === true);
            const code = String(r.body?.code ?? r.body?.reason ?? r.body?.error ?? r.error ?? (ok ? "ok" : "http_" + r.http)).slice(0, 120);
            // A refusal / hold answers HTTP 200 with ok:false; revive releases its unapplied slot then.
            const refused = ok && r.body?.ok === false && !applied;
            return { ok, applied, code, refused };
          };
          revive = await runRevivePass(service, { dryRun, includeTest, cap: 5, flags: reviveFlags, handoff: reviveHandoff });
        } catch (e) {
          reviveError = e instanceof Error ? e.message : String(e);
          console.error(LOG_PREFIX, "revive_failed", reviveError);
        }
        const reviveFailures = reviveError ? [reviveError] : (revive?.handoff_failures ?? []);
        if (reviveFailures.length && !dryRun && !includeTest) {
          reviveHealth = await writeReviveFailHealth(service, { dry_run: dryRun, errors: reviveFailures }, evalNow);
        }
      }
      // Plan 58 phase 5: automatic site fire sales (max 2 live, 20% / 14 days, 0 site sales 30d, plenty of
      // stock, never stacked). Fail-open; writes only when acts_enabled + site_fire_sale + site_fire_sale_auto.
      let fireSaleAuto: Awaited<ReturnType<typeof runAutoFireSales>> | null = null;
      if (!includeTest && reqBody?.skip_fire_sale !== true) {
        try {
          fireSaleAuto = await runAutoFireSales(service, { loadGovernorState, insertDecision, transitionDecision }, { dryRun, now: evalNow });
        } catch (e) {
          console.error(LOG_PREFIX, "fire_sale_auto_failed", e instanceof Error ? e.message : String(e));
        }
      }
      // Plan 58 follow-up: nightly autonomous eBay qty lower (lower only) + multi-buy, same place as fire sales.
      // Fail-open; each writes only when its brain_settings flag is on (ebay_qty_lower_auto / ebay_multibuy_auto) and not dry.
      let qtyMultiBuyAuto: Awaited<ReturnType<typeof runQtyMultiBuyAuto>> | null = null;
      if (!includeTest && reqBody?.skip_qty_multibuy !== true) {
        try {
          qtyMultiBuyAuto = await runQtyMultiBuyAuto(service, { dryRun, now: evalNow, supabaseUrl: supabaseUrl ?? "", serviceKey: supabaseServiceKey ?? "", cronSecret });
        } catch (e) {
          console.error(LOG_PREFIX, "qty_multibuy_auto_failed", e instanceof Error ? e.message : String(e));
        }
      }
      return json({
        ...result,
        mode: "evaluate",
        fire_sale_auto: fireSaleAuto,
        qty_multibuy_auto: qtyMultiBuyAuto,
        auto_revert_requested: autoRevertRequested,
        auto_revert_allowed: autoRevert,
        auto_revert_executed: false,
        stale_sweep: stale,
        review_note: reviewNote,
        family_learning: familyLearning,
        eval_health: evalHealth,
        revive,
        revive_skipped: skipRevive,
        revive_error: reviveError,
        revive_health: reviveHealth,
      }, result.ok ? 200 : 500);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(LOG_PREFIX, "evaluate_failed", msg);
      const evalHealth = dryRun ? null : await writeExperimentEvalHealth(service, { dry_run: dryRun, errors: [msg] });
      return json({ ok: false, mode: "evaluate", dry_run: dryRun, include_test: includeTest, auto_revert_executed: false, error: "evaluate_failed", detail: msg, eval_health: evalHealth }, 500);
    }
  }

  let items;
  try {
    items = await runAllSensors(service);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(LOG_PREFIX, "sensors_failed", msg);
    return json({ ok: false, error: "sensors_failed", detail: msg }, 500);
  }

  // Plan 73: after the restock sensor, apply the crew draft (writes only when flags allow and not dry).
  if (mode === "store") {
    try {
      const draft = await runParcelDraft(service, { dryRun });
      if (draft.proposal.item) {
        const idx = items.findIndex((it) => it && it.theme === "restock" && it.id === "restock-parcel");
        if (idx >= 0) items[idx] = draft.proposal.item as typeof items[number];
        else items.push(draft.proposal.item as typeof items[number]);
      }
    } catch (e) {
      console.error(LOG_PREFIX, "parcel_draft_store_failed", e instanceof Error ? e.message : String(e));
    }
  }

  // brain/06-sku-score phase 8 — score-aware ranking (severity first; never drops items).
  const skuScores = await loadPulseScores(service);
  if (skuScores.status !== "ok") console.warn(LOG_PREFIX, "score_ranking", skuScores.status, skuScores.error ?? "");
  const ranked = rankPulseItemsByScore(items, skuScores.scores, { staleFallback: skuScores.staleFallback });
  const pkg = buildPulsePackage(ranked);
  const scoreRanking = scoreRankingSummary(skuScores);

  // brain/03-notifications phase 3 — store today's items for the admin bell (no email, no eBay).
  if (mode === "store") {
    const createdForDate = easternDateKey(new Date(pkg.generatedAtIso));
    // brain/27-policy-guard phase 7: guard every SKU row before any insert (dry run reports, writes nothing).
    const policyStep = await runPulsePolicyFilter(service, buildNotificationRows(pkg, createdForDate, skuScores), createdForDate);
    const policy = pulsePolicySummary(policyStep);
    // brain/63 phase 3: drop / status-only for already-auto levers, skip snoozed keys, update the live row per issue.
    const choice = await planStoreChoices(service, policyStep.kept);
    const rows = [...choice.plan.inserts, ...choice.quiet.status];
    const proposalRows = choice.plan.inserts;
    const liveRows = [...choice.plan.inserts, ...choice.plan.updates.map((u) => u.row)];

    if (dryRun) {
      // Read-only check of which keys already exist (re-run safety). Table may not exist yet.
      let alreadyStored: string[] = [];
      let existingCheck = rows.length ? "ok" : "skipped_no_rows";
      if (rows.length) {
        const { data, error } = await service
          .from("brain_notifications")
          .select("dedupe_key")
          .in("dedupe_key", rows.map((r) => r.dedupe_key));
        if (error) {
          existingCheck = `unavailable:${error.message}`;
        } else {
          alreadyStored = (data || []).map((r: { dedupe_key: string }) => r.dedupe_key);
        }
      }
      const stored = new Set(alreadyStored);
      // Decision log: report only, insert nothing.
      const { would_log, decision_check } = await countWouldLog(service, proposalRows);
      const profitDrift = await runProfitDriftForStore(service, true);
      return json({
        ok: true,
        mode: "store",
        dry_run: true,
        created_for_date: createdForDate,
        actionable: pkg.actionable,
        row_count: rows.length,
        would_write: rows.filter((r) => !stored.has(r.dedupe_key)).length,
        already_stored: alreadyStored,
        existing_check: existingCheck,
        would_log,
        decision_check,
        score_ranking: scoreRanking,
        profit_drift: profitDrift,
        policy,
        policy_warning_rows: policyStep.warnRows,
        choice: choice.summary,
        rows,
      });
    }

    // brain/27 phase 7: one policy_warning bell for the day's warns (fails open; never fails the store).
    const policyWarning = await writePulsePolicyWarning(service, policyStep);
    if (policyWarning.error) console.warn(LOG_PREFIX, "policy_warning_write_failed", policyWarning.error);

    // Empty or non-actionable day writes nothing to the bell, but the 14-day age rule still runs (phase 8).
    if (rows.length === 0 && choice.plan.updates.length === 0) {
      const expiry = await runExpiry(service, createdForDate, liveRows);
      const profitDrift = await runProfitDriftForStore(service, false);
      return json({
        ok: true,
        mode: "store",
        dry_run: false,
        created_for_date: createdForDate,
        written: 0,
        skipped: "not_actionable",
        choice: choice.summary,
        policy,
        policy_warning: policyWarning,
        expired_count: expiry.expired_count,
        expire_error: expiry.expire_error,
        score_ranking: scoreRanking,
        profit_drift: profitDrift,
      });
    }

    // Decision log (phase 7): proposals first so new bell rows carry decision_id on insert.
    // Fails open: on any error the bell is still stored with decision_id null; the next run links it.
    // Status-only rows (quiet auto levers) get no proposed decision; live issues update in place below.
    const decisions = await logStoreProposals(service, proposalRows);
    const bellRows = rows.map((r) => {
      const decisionId = decisions.ids.get(r.dedupe_key);
      return decisionId ? { ...r, decision_id: decisionId } : r;
    });

    // ignoreDuplicates => ON CONFLICT (dedupe_key) DO NOTHING: re-runs add no duplicates
    // and never reset dismissed_at / acted_at on rows Justin already handled.
    const { data, error } = bellRows.length
      ? await service
        .from("brain_notifications")
        .upsert(bellRows, { onConflict: "dedupe_key", ignoreDuplicates: true })
        .select("dedupe_key")
      : { data: [], error: null };
    // brain/63 phase 3: a later day updates the open row (same decision + bell) instead of a second live proposal.
    const liveApplied = await applyLiveUpdates(service, choice.plan.updates);
    if (liveApplied.errors.length) console.error(LOG_PREFIX, "live_issue_update_failed_open", liveApplied.errors.join(" | "));
    // brain/63 phase 3: advisor digest -> one Needs-me row per suggestion (fails open).
    const advisorSplit = await splitAdvisorDigest(service, { dryRun: false, actor: PULSE_ACTOR });
    if (error) {
      console.error(LOG_PREFIX, "store_failed", error.message);
      return json({ ok: false, error: "store_failed", detail: error.message }, 500);
    }
    const written = (data || []).length;
    // brain/11 phase 6: only rows THIS upsert actually wrote (re-runs return 0 keys => 0 pushes).
    const writtenKeys = new Set(((data || []) as { dedupe_key: string }[]).map((d) => d.dedupe_key));
    const freshAction = rows.filter((r) => writtenKeys.has(r.dedupe_key) && r.severity === "action");

    // Existing bell rows (ignored by the upsert) that still have no decision get linked now.
    const decisionsLinked = decisions.ids.size
      ? await linkExistingBellRows(service, decisions.ids, decisions.errors)
      : 0;
    if (decisions.errors.length) {
      console.error(LOG_PREFIX, "decision_log_failed_open", decisions.errors.join(" | "));
    }

    // Expiry (phase 8): after the store step; fails open (store still succeeds). Live = proposals + updated issues.
    const expiry = await runExpiry(service, createdForDate, liveRows);

    // brain/11 phase 6: one admin digest push (light). Awaited so JSON carries push_error; never fails the store.
    const push = await sendActionDigest(service, supabaseUrl, cronSecret, freshAction, createdForDate);

    // brain/25 phase 8: profit tie-out check at the end of store (light, fails open).
    const profitDrift = await runProfitDriftForStore(service, false);

    return json({
      ok: true,
      mode: "store",
      dry_run: false,
      created_for_date: createdForDate,
      push,
      push_error: push.push_error ?? null,
      row_count: rows.length,
      written,
      skipped_existing: rows.length - written,
      decisions_created: decisions.created,
      decisions_linked_existing: decisionsLinked,
      decision_errors: decisions.errors,
      choice: { ...choice.summary, live_updated: liveApplied.updated, live_errors: liveApplied.errors },
      advisor_split: advisorSplit,
      policy,
      policy_warning: policyWarning,
      expired_count: expiry.expired_count,
      expire_error: expiry.expire_error,
      score_ranking: scoreRanking,
      profit_drift: profitDrift,
    });
  }
  const text = formatPulseText(pkg);
  const html = formatPulseHtml(pkg);
  const gated = shouldSendPulse(pkg);

  if (mode === "preview" || !confirm) {
    return json({
      ok: true,
      mode: "preview",
      actionable: gated,
      would_send: gated,
      to: pulseEmailTo(),
      email_configured: pulseEmailConfigured(),
      item_count: pkg.items.length,
      // Decision log: preview inserts nothing; this is how many proposals store would build.
      would_log: buildNotificationRows(pkg, easternDateKey(new Date(pkg.generatedAtIso)), skuScores).length,
      score_ranking: scoreRanking,
      package: pkg,
      text_preview: text.slice(0, 4000),
    });
  }

  // Actionable gate — empty run produces no email
  if (!gated) {
    return json({
      ok: true,
      mode: "send",
      sent: false,
      skipped: "not_actionable",
      item_count: 0,
    });
  }

  // brain/11 phase 6: email is the fallback channel; brain_settings.email_fallback === false skips it.
  const fallback = await readEmailFallback(service);
  if (!fallback.email_fallback) {
    return json({
      ok: true,
      mode: "send",
      sent: false,
      skipped: "email_fallback_off",
      email_fallback_check: fallback.check,
      item_count: pkg.items.length,
    });
  }

  if (!pulseEmailConfigured()) {
    return json({ ok: false, error: "email_not_configured" }, 500);
  }

  try {
    const subject = `KK Brain eBay Pulse — ${pkg.items.length} item(s)`;
    await sendPulseEmail(subject, text, html);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(LOG_PREFIX, "send_failed", msg);
    return json({ ok: false, error: "send_failed", detail: msg }, 500);
  }

  return json({
    ok: true,
    mode: "send",
    sent: true,
    to: pulseEmailTo(),
    item_count: pkg.items.length,
  });
});
