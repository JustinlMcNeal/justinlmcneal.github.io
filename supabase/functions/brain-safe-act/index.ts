// brain-safe-act — KK Brain safe acts from the admin bell (brain/04-safe-acts phase 3).
// Admin-only (requireAdminJson, signed-in admin user; no cron, no service-role callers), except mode
// listing_create_auto (brain/52 phase 4: cron secret or exact service key only, 401 otherwise). POST JSON:
//   { mode: "preview", notification_id }  DB-only: recompute sellable qty for a stock_sync bell item
//                                          and return before/after per SKU. No eBay calls.
//   { mode: "confirm", notification_id }  re-run every check, then lower eBay qty through the existing
//                                          sync-ebay-inventory-quantity function (one variant per call)
//                                          and write one brain_act_log row per SKU.
//   { mode: "undo", act_log_id }          (phase 4) restore before_qty for one applied act: only if the row
//                                          is applied, under 7 days old, live eBay qty still equals its
//                                          after_qty, the daily cap has room and the SKU is not do-not-list.
//                                          Marks the original row undone and logs a new row with undo_of.
// Decision log (brain/05-decision-log phase 6): confirm reads the bell row's decision_id or creates one
// with ensureDecisionForNotification, and FAILS CLOSED (refusal decision_unavailable, no eBay read or
// write) if neither works or the decision cannot move to approved. Every act row carries decision_id.
// After each qty write it makes ONE read-only post-write offer GET (readLiveOfferQty) and moves the
// decision to acted / failed / inconclusive per the plan README "acted means verified" lock, with two
// brain_metric_snapshots rows per written line. Undo moves acted -> reverted only when every applied row
// of that decision is undone. Preview and refusals write no decision.
// v1 is lower-only: never raises eBay qty except an undo back to a logged before_qty; never touches
// price, ads or titles.
// Seatbelts (brain/09-trust-and-seatbelts phase 6): no hard-coded daily cap. Before preview, confirm and
// undo, loadGovernorState + countActWritesToday + checkActGate (brain_settings id = 1) refuse with
// settings_unavailable / kill_switch_off / act_type_disabled / daily_cap_unconfigured / daily_cap_reached
// plus a plain-English reason. A confirm/undo whose lines together exceed the remaining cap is refused
// daily_cap_reached. After a real write-failure brain_act_log row is logged in confirm or undo,
// tripKillSwitchOnStreak runs and the response carries kill_switch_tripped. Admin-only
// { mode: "settings_update", ...patch } validates + shallow-merges via validateAndMergeSettingsPatch,
// logs an approved admin/settings decision BEFORE writing brain_settings (decision_log_failed refuses
// without mutating), then moves it approved -> acted (or approved -> failed on a DB write error).
// Plan 11 phase 5: settings_update also accepts boolean email_fallback (brain_settings column from
// 20261223); it is only selected when the patch carries it, so other updates work before that migration.
// Plan 12 phase 10: admin-only { mode: "support_send", draft_id } sends one approved support draft via the
// eBay Message API send_message, gated by SUPPORT_CAN_SEND (README can_send mirror, false today),
// conversation_id, an approved decision and checkActGate("support_send"). Refusals: draft_not_approved /
// can_send_false / missing_conversation_id / decision_unavailable / gate codes / send_failed.
// Plan 14 phase 7 (listing acts): admin-only { mode: "listing_preview", product_id, lever, after_text?, is_test? }
// is DB-only (never calls eBay): it writes a proposed decision, a listing_draft bell (decision_id + idempotent
// dedupe_key) and one previewed brain_act_log row (lever + after_text; before_text stays null until confirm).
// lever "image_gap" writes a propose-only bell (no act row, no Apply). { mode: "listing_confirm", notification_id }
// re-reads do-not-list (fail closed), the settings gate (acts_enabled + act-type flag + daily cap, fail closed),
// refuses a second open experiment on the SKU, then calls ebay-manage-listing get_item (abort unless it works) and
// update_item with ONE text field plus the live quantity. Logs before_text / after_text / lever, moves the decision
// to acted and opens a plan 07 experiment (canonicalLever title, windowFor('title')). Never sends images, never
// ends or deletes a listing. Rules live in _shared/brainListingAct.ts.
// Plan 14 phase 8: admin-only { mode: "listing_undo", act_log_id } puts the saved before_text back on one applied
// ebay_listing_text act under 7 days: re-checks do-not-list + settings/cap (fail closed), refuses an earlier undo,
// reads the live item with get_item (abort unless it works) and refuses unless the live text still equals after_text,
// then ONE update_item (that field + live qty). Logs a new act row with undo_of, marks the original undone, reverts the
// open experiment and moves the decision acted -> reverted. Never ends a listing.
// Plan 15 phase 6 (bundles engine): admin-only { mode: "bundle_preview", ad_rate?, prefer?, is_test? } is DB-only
// (never calls eBay): it runs the phase 5 bundle draft and writes one proposed decision + one bundle_draft bell
// (decision_id + idempotent dedupe_key); nothing clears = refusal with a reason and zero rows.
// { mode: "bundle_confirm_discount", notification_id } re-reads do-not-list for every member (fail closed), the
// settings gate (acts_enabled + ebay_bundle_discount flag + daily cap, fail closed) and one open experiment per
// member SKU, reads the live percent with get_volume_discount, then ONE update_volume_discount
// (create_volume_discount only when no promotion exists). The previous percent is stored on the act row
// (brain_act_log.before_qty). Lever token bundle_discount (canonicalLever -> bundle); experiment days only from
// windowFor('bundle'). { mode: "bundle_undo_discount", act_log_id } writes that before_qty back with
// update_volume_discount and moves the decision acted -> reverted. Never ends or publishes a listing.
// Rules live in _shared/brainBundleAct.ts.
// Plan 15 phase 7: admin-only { mode: "bundle_confirm_create", notification_id } confirms a new_pack bundle_draft
// bell. It re-runs every check (fail closed): pack shell <code>B exists with one variant and active virtual_bundle
// rules = 2 x the single, not a locked pack, not already listed; do-not-list for the shell and every component
// (clear only when ebay_do_not_list === false; lookup error refuses); settings gate (acts_enabled +
// ebay_bundle_create flag + daily cap); one open experiment per SKU; an approvable decision. Qty comes ONLY from
// get_channel_sync_available_qty for the pack variant (null or error refuses). Then create_item -> create_offer ->
// publish through the guarded callManageListing (checkBundleCreateEbayAction allows only those three). Decision
// lever new_bundle (no experiment). NO UNDO: no_undo: create is not reversed by ending the listing. The act row's
// error field carries that note, there is no end / take-down path, and mode undo on an ebay_bundle_create row
// refuses no_undo. Rules live in _shared/brainBundleCreate.ts.
// Plan 16 phase 8: admin-only { mode: "price_auto" } is read-only and SHIPS OFF. It refuses unless 20 applied ebay_price
// acts have no undo AND the plan 09 brain_settings auto flag is on; phase 1 found no such flag, so it returns
// auto_not_configured. Price only (never ads or Best Offer), no eBay call, no cron. Rules in _shared/brainPriceAuto.ts.
// Plan 16 phase 7: admin-only { mode: "price_undo", act_log_id } (or mode "undo" on an ebay_price_act row) puts the
// logged before price / ad percent (set_listing_ad, or remove_listing_ad when it was off) / Best Offer terms back with
// ONE allow-listed call. Refuses when the live value no longer equals the logged after value, the SKU is do-not-list,
// settings fail closed, or a later act changed the lever. Never ends a listing. Rules in _shared/brainPriceAct.ts.
// Plan 16 phase 6 (pricing and ads acts): admin-only { mode: "price_preview", product_id, lever, price_cents? |
// ad_pct? | best_offer?, current_best_offer?, bundle_profit?, is_test? } is DB-only: it reads the STORED
// products.ebay_price_cents / ebay_ad_rate_pct (never a live ad read, never update_offer), runs the phase 4 floor +
// phase 5 draft and writes one proposed decision (real lever token) + one price_draft bell (decision_id + idempotent
// dedupe_key); nothing to change = refusal with a reason and zero rows. { mode: "price_confirm", notification_id }
// re-reads do-not-list (clear only when ebay_do_not_list === false; lookup error refuses), the settings gate
// (acts_enabled + ebay_price_act flag + daily cap, fail closed), that the stored value still matches the draft,
// recomputes the floor (negative profit refused), today's $25 absolute price movement and 5-listing caps and one open
// experiment per SKU, then makes ONE call for the one lever: ebay-manage-listing update_offer (ebay_price /
// best_offer) or ebay-manage-ads set_listing_ad / remove_listing_ad (ebay_ads; 0% = remove, never a 0 bid). Logs
// before/after_price_cents + before/after_ad_pct, moves the decision approved -> acted and opens one experiment
// whose days come only from windowFor(canonicalLever(lever)). Never ends or deletes a listing.
// Rules live in _shared/brainPriceAct.ts.
// Plan 38 phase 11 (away enforcement): price_preview / price_confirm / price_auto / price_undo (and an undo routed
// to price_undo) first run checkAwayGate from _shared/brainGovernor.ts. Away on -> away_mode_price_refused or
// away_mode_ads_refused (lever ebay_ads); away_mode unreadable -> away_mode_unreadable; settings unreadable ->
// settings_unavailable. ebay_qty_lower is not touched by the away gate and still needs its own flag. The toggle is
// settings_update { away_mode: true|false } (decision before write, refuse if the log write fails).
// Plan 27 phase 6 (policy guard): checkBrainPolicy from _shared/brainPolicy.ts runs before every preview and confirm
// (qty, listing, bundle discount/create, price/ads). A block refuses that SKU or draft only (policy_blocked, zero rows).
// A warn writes one proposed decision (lever policy, policy_flags) and one policy_warning bell (decision_id +
// idempotent dedupe_key). ebay_qty_lower / ebay_qty_undo are exempt: a lookup error or block only adds a warn.
// Admin-only { mode: "policy_paste", text, channel?, sku?, source_url?, is_test? } writes one proposed decision
// (lever policy) + one policy_warning bell. Admin JWT only (no cron secret). Ignores away mode; never flips the kill switch.
// Every refusal returns { ok:false, error, reason }. Lookup errors fail closed.
// brain/29-image-pipeline phase 11: modes image_decide / image_preview / image_confirm / image_undo (act type
// ebay_image_set, lever image; rules in _shared/brainImageAct.ts). See the section above handle().
// brain/30-restock-raise-acts phase 6: modes raise_preview / raise_confirm / raise_undo / relist_preview (act type
// ebay_qty_raise, undo ebay_qty_raise_undo; rules in _shared/brainQtyRaise.ts). See the section after handleUndo.
// The old lower confirm stays lower-only and still returns raise_not_allowed.
// brain/28-listing-creation-pipeline phase 7: admin-only { mode: "listing_create_preview", product_id, variant_id?,
// price_cents?, ad_pct?, is_test? } is DB only (no eBay call): kill switch, checkBrainPolicy, ebay_do_not_list === false,
// checkSiteBackorderGuard (relist) -> backorderBlocked -> buildListingDraft (_shared/brainListingCreateDraft.ts). One proposed
// decision (lever relaunch) + one listing_create bell; a refused draft writes the refusal decision only. Act type
// listing_create is not checked or turned on here. See the section after handleRelistPreview.
// brain/28-listing-creation-pipeline phase 8: listing_create_confirm { notification_id, price_cents?, category_id?, relist? }
// (awayGate first; then act gate listing_create, policy, do-not-list, backorder, landed cost, evaluatePriceFloor;
// ebay-manage-listing create_item + create_offer only, never publish) and listing_create_undo { act_log_id }
// (kill switch only; discard_draft only). See the section after handleListingCreatePreview.
// brain/28-listing-creation-pipeline phase 9: listing_create_publish { act_log_id } (awayGate first; act gate listing_create
// exactly true; policy, do-not-list, backorder, landed cost, evaluatePriceFloor re-checked; ebay-manage-listing publish only
// on the confirm row's offer; never withdraw). Undo after publish is a human withdraw. See the section after handleListingCreateUndo.
// brain/52-listing-create-after-receive phase 4: listing_create_auto { product_id, queue_id?, dry_run?, proof_resume? }
// (cron secret or exact service key only; away gate for listing_create_confirm + listing_create_publish first; kill
// switch, act_type_enabled.listing_create_auto, daily_caps.listing_create_auto). Ladder (active/ended skipped, draft
// resumes only with an applied plan 28 confirm act), go-live (before_go_live), pure core gate, category + required
// aspects via ebay-taxonomy, then plan 28's preview, confirm and publish handlers in order (reused, not forked).
// Writes brain_listing_create_queue; one hold bell per product per Eastern day. Never withdraws. See the section
// after handleListingCreatePublish.
// brain/49-listing-text-optimizer phase 4: listing_auto { action: "write" | "settle" | "restore", ... } (cron secret or
// exact service key only, 401 otherwise; admin JWT gets 401). Logic lives in _shared/listingTextOptimize.ts: guards
// (kill switch, act_type_enabled.ebay_listing_text_auto unless is_test smoke, daily_caps.ebay_listing_text_auto,
// do-not-list fail closed, no site-only backorder, no item group, edited_elsewhere, 14-day churn), get_item, one-field
// model draft (usage gate), core validation + policy guard, ONE update_item (one text field + live qty) with 429/5xx
// retries, read back, trial/act/decision log, one title-lever experiment (windowFor('title')); settle restores on
// revert / early harm / challenger loss and updates champions. The manual listing_preview/confirm/undo path is unchanged.
// brain/51-listing-photo-optimizer phase 4: image_auto { action: "pick" | "write" | "settle" | "restore", ... } (cron
// secret or exact service key only, 401 otherwise; admin JWT gets 401). Logic in _shared/listingPhotoOptimize.ts: kill
// switch, act_type_enabled.image_optimize_ebay (is_test smoke bypasses the flag only), daily_caps.image_auto, do-not-list
// fail closed, no backorder / hack-order, no group, frozen coins refused, get_item quantity, ONE reorder / crop / brighten
// of the listing's own real photo (JPEG in public products bucket; never generated), update_item, read back, before/after
// log, image-lever experiment, site copy; settle crowns / rests / restores (eBay + site) and records lost fingerprints.
// brain/54-price-ads-offer-optimizer phase 4: price_auto_apply { action: "write" | "settle" | "judge_site" | "restore", ... }
// (cron secret or exact service key only, 401 otherwise; admin JWT gets 401). Logic lives in _shared/priceOfferOptimize.ts
// (pure rules in _shared/priceOfferOptimizeCore.ts). write: guards (kill switch, act_type_enabled.<lever>_optimize_auto
// unless is_test smoke, daily_caps per lever + price_offer_optimize_nightly, away mode skips price / ads / site price
// writes incl. restores but not Best Offer, do-not-list fail closed, no site-only backorder, protected coin campaigns
// 4743005716017 / 4742943564017 / 4813202156017 and promotions 1616568917307 / 1616568972607 never touched (unreadable
// refuses), open experiment incl. a plan 49 title test, 7-day text change, 14-day lever churn, champion rest, lost values,
// hard floor via brainPriceFloor.ts), read the live value first (read-only offer GET; stored ad rate per plan 16),
// write ONE lever through callPriceWrite (ebay-manage-listing update_offer / ebay-manage-ads set_listing_ad |
// remove_listing_ad; site price = guarded products.price update), 429/5xx retried up to 2 more after a live re-read,
// variant offers (same price -> each, differing -> picked offer, unresolved -> skip), read back, trial / act / decision
// log, one experiment (price | ads | ship_offer; site price uses platform site). Idempotent: the same SKU + lever + value
// is never written twice. Channel separation: an eBay change never writes products.price; a site change never writes
// ebay_price_cents. settle / judge_site restore on revert, profit fall, early harm or challenger loss (only when the live
// value still equals the written value) and update brain_price_offer_champions; judge_site uses settled site profit per
// unit (label-known orders only). The manual price_preview / price_confirm / price_undo path and the read-only
// price_auto (still refusing) are unchanged.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { bearerToken, constantTimeEqual, corsHeadersJson, json, requireAdminJson } from "../_shared/amazonAuthUtils.ts";
import { createServiceClient, EBAY_API, getAccessToken } from "../_shared/ebayUtils.ts";
import { ebayInventoryFetch, isActiveOffer } from "../_shared/inventoryEbayCacheUtils.ts";
import {
  createInventorySyncRun,
  type EbayQuantityPatchItem,
  finalizeInventorySyncRun,
  loadEbaySyncCandidates,
  logInventorySyncResult,
  processEbayQuantityPatches,
} from "../_shared/inventoryEbaySyncUtils.ts";
import { ensureDecisionForNotification, insertDecision, recordSnapshot, transitionDecision } from "../_shared/brainLog.ts";
import {
  checkActGate,
  checkAwayGate,
  countActWritesToday,
  easternDayStartIso,
  hasGlobalCap,
  isRealWriteFailureRow,
  loadGovernorState,
  tripKillSwitchOnStreak,
  validateAndMergeSettingsPatch,
} from "../_shared/brainGovernor.ts";
import { canMove, type DecisionInsert, type DecisionStatus, isStatus, leverForTheme } from "../_shared/brainLogCore.ts";
import { easternDateKey } from "../_shared/brainGovernorCore.ts";
import { applyFamilyCreateTitle, loadFamilyCreateContext } from "../_shared/familyListingLearningCreate.ts";
import { decidePreflight, enablingActTypes, type EvalRun } from "../_shared/brainEvalCore.ts";
import { checkEbayAction, loadListingGuardRow } from "../_shared/brainListingGuard.ts";
import { activateExperiment, matchOpenExperiments, proposeExperiment, proposeOrMatchExperiment } from "../_shared/brainExperiment.ts";
import {
  buildProductFacts,
  dailyCap as itemSpecificsDailyCap,
  ITEM_SPECIFICS_AUTO_ACT_TYPE,
  ITEM_SPECIFICS_AUTO_MODE,
  planItemSpecificsFill,
  selectCandidates as selectItemSpecificsCandidates,
  variationAspectNames,
  verifyMerge as verifyItemSpecificsMerge,
} from "../_shared/itemSpecificsAutoCore.ts";
import { recommendedGaps } from "../_shared/aspectGapCore.ts";
import {
  CATEGORY_AUTO_ACT_TYPE,
  CATEGORY_AUTO_DAILY_CAP,
  CATEGORY_AUTO_MODE,
  CATEGORY_EXPERIMENT_WINDOW_DAYS,
  checkRequiredAspects as checkCategoryRequiredAspects,
  evaluateCategoryCandidate,
  isCategoryFamilyFrozen,
  pickBetterCategory,
} from "../_shared/categoryAutoCore.ts";
import {
  type BellRow,
  buildConfirmActRow,
  buildUndoActRow,
  checkLiveMatchesApplied,
  buildExperimentPlan,
  buildUpdateItemBody,
  checkListingRequest,
  evaluateListingConfirm,
  evaluateListingUndo,
  IMAGE_GAP_LEVER,
  isNoChange,
  LISTING_ACT_TYPE,
  listingRefusal,
  type ListingRefusal,
  OPEN_EXPERIMENT_STATUSES,
  planImageGapPreview,
  planTextPreview,
  readLiveListing,
} from "../_shared/brainListingAct.ts";
import {
  BUNDLE_ACT_TYPE,
  type BundleBellRow,
  BUNDLE_LEVER_TOKEN,
  BUNDLE_OPEN_EXPERIMENT_STATUSES,
  bundleRefusal,
  type BundleRefusalResult,
  buildBundleActRow,
  buildBundleExperimentPlan,
  buildBundleUndoActRow,
  buildDiscountWriteBody,
  checkBundleEbayAction,
  checkBundleRequest,
  checkLivePercentMatches,
  discountWriteMode,
  discountWriteOutcome,
  evaluateBundleConfirm,
  evaluateBundleUndo,
  groupPromotionsFromActs,
  memberIdsFromActRow,
  resolveGroupPromotion,
  planBundlePreview,
  readDiscountPayload,
  readLivePercent,
} from "../_shared/brainBundleAct.ts";
import {
  BUNDLE_CREATE_ACT_TYPE,
  BUNDLE_CREATE_LEVER,
  BUNDLE_CREATE_MODE,
  BUNDLE_CREATE_OPEN_EXPERIMENT_STATUSES,
  BUNDLE_CREATE_QTY_RPC,
  buildBundleCreateActRow,
  buildCreateDecisionMetrics,
  buildCreateItemBody,
  buildCreateOfferBody,
  buildPublishBody,
  checkBundleCreateEbayAction,
  checkBundleCreateRequest,
  createRefusal,
  evaluateBundleCreate,
  NO_UNDO_NOTE,
  readCreatePayload,
  readStepResult,
  refuseCreateUndo,
  shellIdsFrom,
} from "../_shared/brainBundleCreate.ts";
import {
  buildPriceActRow,
  buildPriceExperimentPlan,
  buildPriceUndoActRow,
  checkPriceEbayCall,
  checkPriceListingAction,
  checkPriceRequest,
  evaluatePriceConfirm,
  evaluatePriceUndo,
  fanOutOfferCall,
  planPricePreview,
  PRICE_ACT_TYPE,
  type PriceBellRow,
  PRICE_OPEN_EXPERIMENT_STATUSES,
  PRICE_UNDO_ACT_COLUMNS,
  priceRefusal,
  type PriceRefusal,
  priceWriteOutcome,
  readPricePayload,
  resolvePriceVariants,
  rollbackOfferCalls,
  runPriceWrites,
  type PriceVariantOffer,
  type PriceWriteCall,
} from "../_shared/brainPriceAct.ts";
import {
  evaluatePriceAuto,
  PRICE_AUTO_ACT_COLUMNS,
  PRICE_AUTO_MODE,
  PRICE_AUTO_SETTINGS_FLAG,
} from "../_shared/brainPriceAuto.ts";
import {
  applyPolicyExemption,
  type BrainPolicyResult,
  buildPolicyWarnRows,
  checkBrainPolicy,
  type GuardedPolicyResult,
  mergePolicyResults,
  planPolicyPaste,
  type PolicyBellRow,
  type PolicyDecisionRow,
} from "../_shared/brainPolicy.ts";
import {
  buildImageActRow,
  buildImageExperimentInput,
  buildImageUpdateBody,
  buildOriginalsRows,
  checkDecideRequest,
  checkImageEbayAction,
  decideDecisionInsert,
  evaluateImageConfirm,
  evaluateImageUndo,
  IMAGE_ACT_TYPE,
  IMAGE_LEVER,
  IMAGE_PROFIT_SOURCE,
  IMAGE_REFUSAL_REASONS,
  imageRefusal,
  type ImageJobRow,
  type ImageRefusal,
  planDecide,
  planImagePreview,
  type PreviewProductRow,
  readLiveImages,
  resolveBeforeUrls,
  sameUrlSet,
  undoDecisionInsert,
} from "../_shared/brainImageAct.ts";
import { planImageExperiment, planImageExperimentForSku } from "../_shared/brainImageExperiment.ts";
import {
  checkDoNotList,
  decideQtyRaise,
  expectedBackorderAction,
  isEndedStatus,
  normalizeStatus,
  QTY_RAISE_REFUSAL_CODES,
  type QtyRaiseCode,
  type QtyRaiseOutcome,
  RAISE_ACT_TYPE,
  RAISE_UNDO_ACT_TYPE,
} from "../_shared/brainQtyRaise.ts";
import { checkSiteBackorderGuard } from "../_shared/siteBackorderGuard.ts";
import {
  buildListingAspects,
  buildListingDraft,
  GROUP_MIN_VARIANTS,
  type GroupPlan,
  type GroupVariantInput,
  LISTING_CREATE_LEVER,
  LISTING_CREATE_THEME,
  pickFloorVariant,
  planGroupVariants,
  resolveLandedCost,
} from "../_shared/brainListingCreateDraft.ts";
import {
  BEFORE_GO_LIVE,
  checkRequiredAspects,
  chooseCategory,
  evaluateGate,
  existingListingAction,
  holdBellDedupeKey,
  isGoLiveEligible,
  latestReceivedAt,
  LISTING_CREATE_AUTO_ACT,
  filterRealPhotos,
  matchIpRisk,
  packageWeightFromGrams,
  planListingShape,
} from "../_shared/listingCreateAfterReceiveCore.ts";
// brain/63-activity-choices phase 3: refusals first, conservative hold autofill (guesses logged), choice modes.
import { fillLandedCost, fillSpecifics, fillWeight, type Guess, guessSummary, refusalFor } from "../_shared/holdAutofillCore.ts";
import { CHOICE_MODES, refreshOpenBell, runChoiceMode } from "../_shared/brainChoice.ts";
import { checkListingAutoEbayAction, LISTING_AUTO_MODE, runListingAuto } from "../_shared/listingTextOptimize.ts";
import { checkImageAutoEbayAction, IMAGE_AUTO_MODE, runImageAuto } from "../_shared/listingPhotoOptimize.ts";
import { isCoverageAction, runCoverageAction } from "../_shared/photoCoverageAct.ts";
import { loadConservativeFloor, PRICE_AUTO_APPLY_MODE, runPriceAutoApply } from "../_shared/priceOfferOptimize.ts";
import { BUNDLE_CREATE_AUTO_MODE, runBundleCreateAuto } from "../_shared/bundleListingCreate.ts";
import { runSellerOfferAuto, runSellerOfferConfirm, runSellerOfferPreview, SELLER_OFFER_AUTO_MODE } from "../_shared/brainSellerOffer.ts";
import { ACT_TYPE as LISTING_TEXT_AUTO_ACT } from "../_shared/listingTextOptimizeCore.ts";
import {
  loadEbayVariationChildCandidate,
  validateVariationChildCandidateForQty,
} from "../_shared/ebayVariationChildCandidateLoaders.ts";

const LOG_PREFIX = "[brain-safe-act]";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACT_TYPE = "ebay_qty_lower";
const UNDO_ACT_TYPE = "ebay_qty_undo";
const UNDO_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const ITEM_ID_PREFIXES = ["stock-oos-live-", "stock-over-live-"];
const PRODUCT_CODE_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const SYNC_FN = "sync-ebay-inventory-quantity";
const INV_API = `${EBAY_API}/sell/inventory/v1`;

type Mode = "preview" | "confirm" | "undo" | "settings_update" | "support_send" | "listing_preview" | "listing_confirm" | "listing_undo" | "bundle_preview" | "bundle_confirm_discount" | "bundle_undo_discount" | "bundle_confirm_create" | "price_preview" | "price_confirm" | "price_undo" | "price_auto" | "policy_paste" | "image_decide" | "image_preview" | "image_confirm" | "image_undo" | "raise_preview" | "raise_confirm" | "raise_undo" | "relist_preview" | "listing_create_preview" | "listing_create_confirm" | "listing_create_undo" | "listing_create_publish" | "listing_create_auto" | "listing_auto" | "price_auto_apply" | "seller_offer_preview" | "seller_offer_confirm" | "seller_offer_auto" | "image_auto" | "category_auto";
type Route = "update_qty" | "variation_child_update_qty";
/** act = lower needed and allowed; blocked = lower needed but a rule refuses it; skip = nothing to lower. */
type LineKind = "act" | "blocked" | "skip";

type ChannelRow = {
  variant_id: string;
  product_id: string;
  internal_sku: string | null;
  ebay_sku: string | null;
  ebay_cache_sku: string | null;
  ebay_current_qty: number | null;
  ebay_listing_status: string | null;
  ebay_sync_action: string | null;
  available_qty_nonneg: number | null;
  ebay_item_group_key: string | null;
  product_active_variant_count: number | null;
};

type Line = {
  variantId: string;
  sku: string | null;
  kind: LineKind;
  reason: string;
  route: Route | null;
  /** eBay qty from the cache (preview). Confirm re-reads the live offer before writing. */
  beforeQty: number | null;
  /** Sellable qty from admin stock (available_qty_nonneg). */
  afterQty: number | null;
  offerId: string | null;
  virtualBundle: boolean;
};

type ActOutcome = {
  variantId: string;
  sku: string | null;
  status: "applied" | "no_op" | "failed" | "not_attempted";
  beforeQty: number | null;
  afterQty: number | null;
  syncRunId: string | null;
  reason: string;
  logged: boolean;
  /** Post-write read-back (phase 6). Null when no qty write was attempted for this line. */
  verify: LineVerify | null;
};

/** Per-line result of the one read-only post-write offer GET. */
type LineVerify = {
  result: "recheck" | "patch_ok" | "inconclusive" | "mismatch";
  targetQty: number;
  observedQty: number | null;
  readAt: string;
  readError: string | null;
};

const CHANNEL_COLUMNS = [
  "variant_id",
  "product_id",
  "internal_sku",
  "ebay_sku",
  "ebay_cache_sku",
  "ebay_current_qty",
  "ebay_listing_status",
  "ebay_sync_action",
  "available_qty_nonneg",
  "ebay_item_group_key",
  "product_active_variant_count",
].join(",");

function refuse(error: string, reason: string, extra: Record<string, unknown> = {}, status = 200): Response {
  return json({ ok: false, error, reason, ...extra }, status);
}

function asInt(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Decision statuses confirm may act from: approved already, or a legal move to approved. */
function decisionCanApprove(status: DecisionStatus): boolean {
  return status === "approved" || canMove(status, "approved");
}

/**
 * Undo bookkeeping for the decision (phase 6). Best-effort: the eBay restore already happened, so an
 * error here is reported, never thrown. acted -> reverted only when no applied lower row of this
 * decision is left; otherwise the decision stays acted and status_note says partial.
 */
async function settleDecisionAfterUndo(
  // deno-lint-ignore no-explicit-any
  service: any,
  decisionId: string,
  actLogId: string,
): Promise<{ status: string | null; note: string | null; error: string | null }> {
  try {
    const { data: dRow, error: dErr } = await service
      .from("brain_decisions")
      .select("id, status")
      .eq("id", decisionId)
      .maybeSingle();
    if (dErr) throw new Error(`decision_read_failed: ${dErr.message}`);
    if (!dRow) throw new Error(`decision ${decisionId} not found`);
    const current = String(dRow.status || "");
    const { count: liveCount, error: liveErr } = await service
      .from("brain_act_log")
      .select("id", { count: "exact", head: true })
      .eq("decision_id", decisionId)
      .eq("act_type", ACT_TYPE)
      .eq("status", "applied")
      .is("undo_of", null);
    if (liveErr) throw new Error(`applied_rows_lookup_failed: ${liveErr.message}`);
    const stillApplied = Number(liveCount ?? 0);
    if (current !== "acted") {
      return { status: current, note: `decision is ${current}, not acted; left as is`, error: null };
    }
    if (stillApplied === 0) {
      const note = `undo: every applied row undone (last ${actLogId})`;
      await transitionDecision(service, decisionId, "reverted", note);
      return { status: "reverted", note, error: null };
    }
    const note = `partial undo: ${actLogId} undone, ${stillApplied} applied row(s) still live`;
    const { error: noteErr } = await service
      .from("brain_decisions")
      .update({ status_note: note })
      .eq("id", decisionId)
      .eq("status", "acted");
    if (noteErr) throw new Error(`status_note_update_failed: ${noteErr.message}`);
    return { status: "acted", note, error: null };
  } catch (e) {
    console.error(LOG_PREFIX, "undo_decision_update_failed", decisionId, errMsg(e));
    return { status: null, note: null, error: errMsg(e) };
  }
}

const SETTINGS_COLUMNS =
  "id, acts_enabled, act_type_enabled, daily_caps, fail_streak_limit, streak_reset_at, usage_week_pct, usage_entered_at, updated_at, updated_by";

/** Cap fields returned to the bell UI (adminNav reads cap.remaining / cap.limit). limit = brain_settings daily_caps[family]. */
type CapView = {
  used: number;
  limit: number;
  remaining: number;
  family: string;
  global_cap: number | null;
  global_used: number | null;
};

type ActGate =
  | { ok: true; cap: CapView }
  | { ok: false; code: string; reason: string; cap: CapView | null };

/**
 * Seatbelt gate for one preview / confirm / undo (phase 6). Reads brain_settings (fail closed) and today's
 * applied + undone writes for the act family (+ optional _global), then runs checkActGate. Never assumes a cap.
 */
async function loadActGate(
  // deno-lint-ignore no-explicit-any
  service: any,
  actType: string,
): Promise<ActGate> {
  const now = new Date();
  const state = await loadGovernorState(service, now);
  let counts: { used: number; globalUsed: number | null } | null = null;
  if (state.settingsReadable && state.settings) {
    const counted = await countActWritesToday(service, actType, easternDayStartIso(now), hasGlobalCap(state));
    if (counted.ok) counts = { used: counted.used, globalUsed: counted.globalUsed };
    else console.error(LOG_PREFIX, "act_count_failed", counted.error);
  } else {
    console.error(LOG_PREFIX, "settings_unavailable", state.error);
  }
  const gate = checkActGate(state, actType, counts);
  if (!gate.ok) return { ok: false, code: gate.code, reason: gate.message, cap: null };
  return {
    ok: true,
    cap: {
      used: gate.used,
      limit: gate.cap,
      remaining: gate.remaining,
      family: gate.family,
      global_cap: gate.globalCap,
      global_used: gate.globalUsed,
    },
  };
}

/** True when this request logged a failed brain_act_log row that is a real write failure (not no_op:/dry_run:/live_patch_disabled:). */
function isLoggedRealWriteFailure(logged: boolean, error: string | null): boolean {
  if (!logged) return false;
  return isRealWriteFailureRow({ status: "failed", error, created_at: new Date().toISOString() }, null);
}

/**
 * Anomaly stop (phase 6): after real write-failure rows were logged, let the governor trip the kill switch
 * if the consecutive-failure streak reached fail_streak_limit. Returns whether this call tripped it.
 */
async function tripAfterWriteFailures(
  // deno-lint-ignore no-explicit-any
  service: any,
  trigger: string,
  sawRealWriteFailure: boolean,
): Promise<boolean> {
  if (!sawRealWriteFailure) return false;
  try {
    const trip = await tripKillSwitchOnStreak(service, { trigger });
    if (trip.tripped) console.warn(LOG_PREFIX, "kill_switch_tripped", trigger, `streak ${trip.streak}/${trip.limit}`);
    if (trip.logErrors.length) console.error(LOG_PREFIX, "kill_switch_log_errors", trip.logErrors.join("; "));
    return trip.tripped === true;
  } catch (e) {
    console.error(LOG_PREFIX, "kill_switch_trip_failed", errMsg(e));
    return false;
  }
}

/**
 * Plan 38 phase 11: away gate for price and ads acts. Reads brain_settings (fail closed) and returns a
 * refusal Response, or null when the act may continue to its own checks. Never calls a marketplace.
 */
async function awayGate(
  // deno-lint-ignore no-explicit-any
  service: any,
  mode: string,
  lever: unknown,
): Promise<Response | null> {
  const state = await loadGovernorState(service);
  const leverStr = typeof lever === "string" ? lever.trim() : null;
  const gate = checkAwayGate(state, mode, leverStr);
  if (gate.ok) return null;
  console.log(LOG_PREFIX, "away_gate_refused", gate.code, mode, leverStr ?? "");
  return refuse(gate.code, gate.message, { mode, away_mode: state.away_mode, ...(leverStr ? { lever: leverStr } : {}) });
}

function settingsSnapshot(row: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const r = row ?? {};
  return {
    acts_enabled: r.acts_enabled ?? null,
    act_type_enabled: r.act_type_enabled ?? null,
    daily_caps: r.daily_caps ?? null,
    fail_streak_limit: r.fail_streak_limit ?? null,
    streak_reset_at: r.streak_reset_at ?? null,
    usage_week_pct: r.usage_week_pct ?? null,
    usage_entered_at: r.usage_entered_at ?? null,
    ...("email_fallback" in r ? { email_fallback: r.email_fallback ?? null } : {}),
    ...("away_mode" in r ? { away_mode: r.away_mode ?? null } : {}),
  };
}

/**
 * brain/39-brain-evals phase 4 — preflight gate for settings_update. Only act types going from off or
 * missing to on are checked: each needs its newest kind 'preflight' brain_eval_runs row passed = true and
 * newer than 7 days (decidePreflight). Already-on flags and disabling are never gated. Unreadable runs
 * refuse (fail closed). Real requests count only non-test preflights; is_test requests count both.
 * Returns null when the patch may proceed, else the refusal (nothing logged, nothing written).
 */
async function checkPreflightGate(
  // deno-lint-ignore no-explicit-any
  service: any,
  current: Record<string, unknown> | null | undefined,
  next: Record<string, unknown> | null | undefined,
  isTest: boolean,
): Promise<Response | null> {
  const enabling = enablingActTypes(current, next);
  if (!enabling.length) return null;
  let runs: EvalRun[] | null = null;
  let runsError: string | null = null;
  try {
    let q = service
      .from("brain_eval_runs")
      .select("kind, act_type, passed, created_at, is_test")
      .eq("kind", "preflight")
      .in("act_type", enabling);
    if (!isTest) q = q.eq("is_test", false);
    const { data, error } = await q.order("created_at", { ascending: false }).limit(500);
    if (error) runsError = error.message;
    else if (!Array.isArray(data)) runsError = "brain_eval_runs returned no rows array";
    else runs = data as EvalRun[];
  } catch (e) {
    runsError = errMsg(e);
  }
  const refused: Array<{ act_type: string; reason: string; run_created_at: string | null }> = [];
  for (const actType of enabling) {
    const d = decidePreflight({ actType, currentEnabled: current?.[actType] === true, nextEnabled: true, runs, runsError });
    if (!d.allowed) refused.push({ act_type: actType, reason: d.reason, run_created_at: d.run_created_at ?? null });
  }
  if (!refused.length) return null;
  console.log(LOG_PREFIX, "preflight_required", refused.map((r) => r.act_type + ":" + r.reason).join(", "), isTest ? "(is_test)" : "");
  return refuse(
    "preflight_required",
    "Turning on " + refused.map((r) => r.act_type).join(", ") +
      " needs a passing preflight from the last 7 days (brain_eval_runs kind preflight). Nothing was changed.",
    { act_types: refused, is_test: isTest, ...(runsError ? { detail: runsError } : {}) },
  );
}

/**
 * Admin-only settings_update (phase 6). Runs even when acts_enabled is false so the kill switch can be
 * turned back on. Audit decision (approved) is inserted BEFORE brain_settings changes; if that insert
 * fails, nothing is written. Then brain_settings id = 1 is updated and the decision moves
 * approved -> acted, or approved -> failed if the DB write errored.
 */
async function handleSettingsUpdate(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  userId: string,
): Promise<Response> {
  const state = await loadGovernorState(service);
  if (!state.settingsReadable || !state.settings) {
    return refuse(
      "settings_unavailable",
      "Brain settings are unreadable, so settings were not changed" + (state.error ? ` (${state.error})` : "") + ".",
    );
  }
  const patch = validateAndMergeSettingsPatch(state.settings, body);
  if (!patch.ok) {
    const detail = patch.errors.join("; ");
    if (patch.code === "settings_unavailable") {
      return refuse("settings_unavailable", "Brain settings are unreadable, so settings were not changed.", { errors: patch.errors });
    }
    return refuse("invalid_settings_payload", `The settings update was rejected: ${detail}.`, { errors: patch.errors }, 400);
  }

  const isTest = body?.is_test === true;
  // brain/39 phase 4: off/missing -> on act types need a passing recent preflight (before any log or write).
  if ("act_type_enabled" in patch.update) {
    const gateRefusal = await checkPreflightGate(
      service,
      (state.settings as unknown as Record<string, unknown>).act_type_enabled as Record<string, unknown> | null | undefined,
      patch.update.act_type_enabled as Record<string, unknown> | null | undefined,
      isTest,
    );
    if (gateRefusal) return gateRefusal;
  }
  const changed = patch.changedKeys.join(", ");
  const proposal = `Update Brain settings (${changed})`;
  const rationaleBits: string[] = [];
  if (patch.note) rationaleBits.push(patch.note);
  rationaleBits.push(`Admin settings_update by ${userId}`);
  if (patch.bumpStreakReset) rationaleBits.push("acts_enabled false -> true; streak_reset_at reset to now");
  const metricsBefore = settingsSnapshot(state.settings as unknown as Record<string, unknown>);
  // Plan 11: email_fallback lives outside the governor read; capture its before-value only when patched.
  const touchesEmailFallback = "email_fallback" in patch.update;
  if (touchesEmailFallback) {
    try {
      const { data: efRow, error: efErr } = await service.from("brain_settings").select("email_fallback").eq("id", 1).maybeSingle();
      metricsBefore.email_fallback = efErr || !efRow ? null : (efRow as Record<string, unknown>).email_fallback ?? null;
    } catch {
      metricsBefore.email_fallback = null;
    }
  }
  // Plan 38 phase 11: away_mode toggle. Before-value comes from the governor read (null when unknown).
  const touchesAwayMode = "away_mode" in patch.update;
  if (touchesAwayMode) {
    metricsBefore.away_mode = state.awayModeKnown ? state.away_mode : null;
    rationaleBits.push("away_mode -> " + String(patch.update.away_mode));
  }
  const selectColumns = (touchesEmailFallback ? SETTINGS_COLUMNS + ", email_fallback" : SETTINGS_COLUMNS) +
    (touchesAwayMode ? ", away_mode" : "");

  let decisionId: string;
  try {
    const inserted = await insertDecision(service, {
      actor: "admin",
      lever: "settings",
      usage_class: "light",
      status: "approved",
      platform: "all",
      proposal,
      rationale: rationaleBits.join(". "),
      metrics_before: metricsBefore,
      is_test: isTest,
    });
    decisionId = inserted.id;
  } catch (e) {
    console.error(LOG_PREFIX, "decision_log_failed", errMsg(e));
    return refuse(
      "decision_log_failed",
      "Could not record the settings change in the decision log, so brain_settings was not changed.",
      { detail: errMsg(e) },
      500,
    );
  }

  const nowIso = new Date().toISOString();
  const rowUpdate: Record<string, unknown> = {
    ...patch.update,
    updated_at: nowIso,
    updated_by: userId,
  };
  if (patch.bumpUsageEnteredAt) rowUpdate.usage_entered_at = nowIso;
  if (patch.bumpStreakReset) rowUpdate.streak_reset_at = nowIso;

  let updated: Record<string, unknown> | null = null;
  let writeError: string | null = null;
  try {
    const { data, error } = await service
      .from("brain_settings")
      .update(rowUpdate)
      .eq("id", 1)
      .select(selectColumns)
      .maybeSingle();
    if (error) writeError = error.message;
    else if (!data) writeError = "brain_settings id = 1 was not updated (row missing)";
    else updated = data as Record<string, unknown>;
  } catch (e) {
    writeError = errMsg(e);
  }

  if (writeError || !updated) {
    const detail = writeError ?? "unknown write error";
    let failTransitionError: string | null = null;
    try {
      await transitionDecision(service, decisionId, "failed", `settings_write_failed: ${detail}`);
    } catch (e) {
      failTransitionError = errMsg(e);
      console.error(LOG_PREFIX, "decision_fail_transition_failed", decisionId, failTransitionError);
    }
    return refuse(
      "settings_write_failed",
      "The settings change was logged, but brain_settings could not be updated.",
      { detail, decision_id: decisionId, ...(failTransitionError ? { decision_transition_error: failTransitionError } : {}) },
      500,
    );
  }

  let decisionTransitionError: string | null = null;
  try {
    await transitionDecision(service, decisionId, "acted", `admin settings_update: ${changed}`, {
      metrics_after: settingsSnapshot(updated),
    });
  } catch (e) {
    decisionTransitionError = errMsg(e);
    console.error(LOG_PREFIX, "settings_decision_acted_failed", decisionId, decisionTransitionError);
  }

  console.log(LOG_PREFIX, "settings_update", changed, isTest ? "(is_test)" : "");
  return json({
    ok: true,
    mode: "settings_update",
    settings: updated,
    decision_id: decisionId,
    changed_keys: patch.changedKeys,
    streak_reset: patch.bumpStreakReset,
    is_test: isTest,
    ...(decisionTransitionError ? { decision_transition_error: decisionTransitionError } : {}),
  });
}

/** Bell item id from dedupe_key `<created_for_date>:<item id>`. */
function itemIdFromDedupeKey(dedupeKey: string): string {
  const idx = dedupeKey.indexOf(":");
  return idx >= 0 ? dedupeKey.slice(idx + 1) : dedupeKey;
}

/**
 * Recompute every SKU of the product from admin stock (never the notification payload) and
 * classify it. Throws on any lookup error so the caller can fail closed.
 */
async function buildLines(
  // deno-lint-ignore no-explicit-any
  service: any,
  productId: string,
): Promise<Line[]> {
  const { data: rowsData, error: rowsErr } = await service
    .from("v_inventory_channel_sync_candidates")
    .select(CHANNEL_COLUMNS)
    .eq("product_id", productId);
  if (rowsErr) throw new Error(`channel_rows_lookup_failed: ${rowsErr.message}`);
  const rows = (rowsData || []) as ChannelRow[];
  if (!rows.length) return [];

  // Virtual bundles (phase 1 rule 6): a bundle variant with an active virtual_bundle rule is
  // allowed only when live deduction is on (then the view's qty is the derived 2-pack qty).
  const variantIds = rows.map((r) => String(r.variant_id));
  const { data: ruleData, error: ruleErr } = await service
    .from("inventory_bundle_rules")
    .select("bundle_variant_id")
    .in("bundle_variant_id", variantIds)
    .eq("rule_type", "virtual_bundle")
    .eq("is_active", true);
  if (ruleErr) throw new Error(`bundle_rule_lookup_failed: ${ruleErr.message}`);
  const bundleVariantIds = new Set<string>(
    (ruleData || []).map((r: { bundle_variant_id: string }) => String(r.bundle_variant_id)),
  );
  const liveDeduction = new Map<string, boolean>();
  for (const id of bundleVariantIds) {
    const { data, error } = await service.rpc("is_bundle_live_deduction_enabled", {
      p_bundle_variant_id: id,
    });
    if (error) throw new Error(`bundle_live_deduction_lookup_failed: ${error.message}`);
    liveDeduction.set(id, data === true);
  }

  const lines: Line[] = [];
  for (const row of rows) {
    const variantId = String(row.variant_id);
    const sku = row.ebay_cache_sku || row.ebay_sku || row.internal_sku || null;
    const virtualBundle = bundleVariantIds.has(variantId);
    const status = String(row.ebay_listing_status || "").toLowerCase();
    const cacheQty = asInt(row.ebay_current_qty);
    const afterRaw = asInt(row.available_qty_nonneg);
    const afterQty = afterRaw === null ? null : Math.max(0, afterRaw);
    const base: Line = {
      variantId,
      sku,
      kind: "skip",
      reason: "",
      route: null,
      beforeQty: cacheQty,
      afterQty,
      offerId: null,
      virtualBundle,
    };

    if (status !== "active") {
      lines.push({ ...base, reason: `listing_not_active (${status || "unknown"})` });
      continue;
    }
    if (afterQty === null) {
      lines.push({ ...base, kind: "blocked", reason: "sellable_qty_unknown" });
      continue;
    }

    const isVariationGroup = Boolean(row.ebay_item_group_key) &&
      Number(row.product_active_variant_count || 0) > 1;

    if (isVariationGroup) {
      // Multi-variant listing → variation child path only when candidate state is variation_update_qty.
      const candidate = await loadEbayVariationChildCandidate({
        supabase: service,
        productId,
        variantId,
      }); // throws database_error on lookup failure
      const childQty = candidate ? asInt(candidate.ebay_child_qty) : null;
      const line: Line = {
        ...base,
        route: "variation_child_update_qty",
        beforeQty: childQty,
        sku: candidate?.cache_ebay_sku || candidate?.expected_ebay_sku || sku,
        offerId: candidate?.child_offer_id || null,
      };
      if (childQty === null) {
        lines.push({ ...line, reason: "ebay_qty_unknown (refresh eBay cache first)" });
        continue;
      }
      if (afterQty === childQty) {
        lines.push({ ...line, reason: "already_matched" });
        continue;
      }
      if (afterQty > childQty) {
        lines.push({ ...line, reason: "raise_not_allowed (restock sync is propose-only)" });
        continue;
      }
      if (virtualBundle && !liveDeduction.get(variantId)) {
        lines.push({ ...line, kind: "blocked", reason: "virtual_bundle_live_deduction_off" });
        continue;
      }
      const validation = validateVariationChildCandidateForQty(candidate);
      if (!validation.ok || validation.state !== "variation_update_qty") {
        lines.push({
          ...line,
          kind: "blocked",
          reason: `variation_state_${validation.state} (${validation.reason})`,
        });
        continue;
      }
      if (!line.offerId) {
        lines.push({ ...line, kind: "blocked", reason: "missing_child_offer_id" });
        continue;
      }
      lines.push({ ...line, kind: "act", reason: "lower_eligible" });
      continue;
    }

    if (cacheQty === null) {
      lines.push({ ...base, reason: "ebay_qty_unknown (refresh eBay cache first)" });
      continue;
    }
    if (afterQty === cacheQty) {
      lines.push({ ...base, reason: "already_matched" });
      continue;
    }
    if (afterQty > cacheQty) {
      lines.push({ ...base, reason: "raise_not_allowed (restock sync is propose-only)" });
      continue;
    }
    if (virtualBundle && !liveDeduction.get(variantId)) {
      lines.push({ ...base, kind: "blocked", reason: "virtual_bundle_live_deduction_off" });
      continue;
    }
    if (Number(row.product_active_variant_count || 0) > 1) {
      // Several active variants but no item group: they share one product-level listing/offer,
      // so a per-variant push is ambiguous. Propose-only.
      lines.push({ ...base, kind: "blocked", reason: "multi_variant_without_item_group" });
      continue;
    }
    if (row.ebay_sync_action !== "update_qty") {
      lines.push({ ...base, kind: "blocked", reason: `sync_action_${row.ebay_sync_action || "unknown"}` });
      continue;
    }
    // Reuse the qty sync's own eligibility (offer + listing id, not ended, not a group).
    const eligible = await loadEbaySyncCandidates(service, { variantIds: [variantId], limit: 1 });
    const match = eligible.find((c) => String(c.variant_id) === variantId);
    if (!match) {
      lines.push({ ...base, route: "update_qty", kind: "blocked", reason: "not_eligible_for_qty_sync (missing offer/listing id)" });
      continue;
    }
    lines.push({
      ...base,
      route: "update_qty",
      kind: "act",
      reason: "lower_eligible",
      sku: String(match.ebay_sku || match.internal_sku || sku || ""),
      offerId: match.ebay_offer_id ? String(match.ebay_offer_id) : null,
    });
  }
  return lines;
}

/** Read-only live offer GET: returns verified live qty, or a failure reason. */
async function readLiveOfferQty(
  accessToken: string,
  offerId: string,
): Promise<{ ok: true; qty: number } | { ok: false; reason: string }> {
  let res: { ok: boolean; status: number; data: unknown };
  try {
    res = await ebayInventoryFetch(accessToken, "GET", `${INV_API}/offer/${encodeURIComponent(offerId)}`);
  } catch (e) {
    return { ok: false, reason: `live_offer_lookup_error: ${errMsg(e)}` };
  }
  if (!res.ok) return { ok: false, reason: `live_offer_lookup_failed_${res.status}` };
  const offer = res.data;
  if (typeof offer !== "object" || offer === null || Array.isArray(offer)) {
    return { ok: false, reason: "live_offer_invalid_payload" };
  }
  const record = offer as Record<string, unknown>;
  if (!isActiveOffer(record)) return { ok: false, reason: "live_offer_not_active" };
  const qty = asInt(record.availableQuantity);
  if (qty === null) return { ok: false, reason: "live_qty_unknown" };
  return { ok: true, qty: Math.max(0, qty) };
}

// ---------------------------------------------------------------- decision settle (decision-log phase 6)

/**
 * Move the approved decision after confirm, from the per-line post-write read-backs:
 *   any read-back mismatch (qty != target)          -> failed       (verify_source recheck)
 *   else any read failed while the patch errored    -> inconclusive (no verify_source)
 *   else at least one verified line                 -> acted        (recheck if every line read back, else patch_ok)
 *   no write attempted at all (no_op / pre-read / patch off) -> failed (retry via failed -> approved is legal)
 * Best-effort: the eBay write already happened, so errors are returned, never thrown.
 */
async function settleDecisionAfterConfirm(
  // deno-lint-ignore no-explicit-any
  service: any,
  decisionId: string,
  outcomes: ActOutcome[],
  metricsBeforeExisting: Record<string, unknown>,
): Promise<{ status: DecisionStatus | null; note: string | null; error: string | null }> {
  const written = outcomes.filter((o) => o.verify !== null);
  const label = (o: ActOutcome) => o.sku || o.variantId;
  const others = outcomes.filter((o) => o.verify === null).map((o) => `${label(o)}: ${o.status} (${o.reason})`);

  let to: DecisionStatus;
  let note: string;
  let verifySource: "recheck" | "patch_ok" | null = null;
  const mismatches = written.filter((o) => o.verify!.result === "mismatch");
  const inconclusive = written.filter((o) => o.verify!.result === "inconclusive");
  if (!written.length) {
    to = "failed";
    note = `no write: ${others.join("; ") || "no lines"}`;
  } else if (mismatches.length) {
    to = "failed";
    verifySource = "recheck";
    note = "read-back mismatch: " +
      mismatches.map((o) => `${label(o)} observed ${o.verify!.observedQty} vs target ${o.verify!.targetQty}`).join("; ");
  } else if (inconclusive.length) {
    to = "inconclusive";
    note = "post-write read failed and patch errored: " +
      inconclusive.map((o) => `${label(o)} (${o.verify!.readError}; ${o.reason})`).join("; ");
  } else {
    to = "acted";
    verifySource = written.every((o) => o.verify!.result === "recheck") ? "recheck" : "patch_ok";
    note = `verified (${verifySource}): ` +
      written.map((o) => `${label(o)} -> ${o.verify!.targetQty} [${o.verify!.result}]`).join("; ");
  }
  if (written.length && others.length) note += ` | partial: ${others.join("; ")}`;

  // Metrics lock: before {ebay_qty, sellable_qty}; after {ebay_qty, verify_source, read_at}
  // (verify_source omitted when inconclusive). Multi-line acts keep per-line values in lines.
  const single = written.length === 1 ? written[0] : null;
  const readAt = written.map((o) => o.verify!.readAt).sort().pop() ?? null;
  const metrics_before: Record<string, unknown> = {
    ...metricsBeforeExisting,
    ebay_qty: single ? single.beforeQty : null,
    sellable_qty: single ? single.verify!.targetQty : null,
  };
  const metrics_after: Record<string, unknown> = {
    ebay_qty: single ? single.verify!.observedQty : null,
    read_at: readAt,
  };
  if (verifySource && to !== "inconclusive") metrics_after.verify_source = verifySource;
  if (written.length > 1) {
    const lines = written.map((o) => ({
      sku: o.sku,
      ebay_qty_before: o.beforeQty,
      target_qty: o.verify!.targetQty,
      ebay_qty_after: o.verify!.observedQty,
      result: o.verify!.result,
    }));
    metrics_before.lines = lines.map(({ sku, ebay_qty_before, target_qty }) => ({ sku, ebay_qty: ebay_qty_before, sellable_qty: target_qty }));
    metrics_after.lines = lines.map(({ sku, ebay_qty_after, result }) => ({ sku, ebay_qty: ebay_qty_after, result }));
  }

  try {
    await transitionDecision(service, decisionId, to, note.slice(0, 2000), { metrics_before, metrics_after });
    return { status: to, note, error: null };
  } catch (e) {
    console.error(LOG_PREFIX, "decision_settle_failed", decisionId, to, errMsg(e));
    return { status: null, note, error: `decision_settle_failed (${to}): ${errMsg(e)}` };
  }
}

// ---------------------------------------------------------------- undo (phase 4)

type ActLogRow = {
  id: string;
  notification_id: string | null;
  act_type: string;
  product_id: string | null;
  variant_id: string | null;
  sku: string | null;
  before_qty: number | null;
  after_qty: number | null;
  status: string;
  undo_of: string | null;
  created_at: string;
  decision_id: string | null;
};

type UndoTarget =
  | { ok: true; route: Route; sku: string; offerId: string; listingId: string | null }
  | { ok: false; error: string; reason: string };

/** Find the live offer for the logged SKU, through the same view/loader the act used. Throws on lookup errors. */
async function resolveUndoTarget(
  // deno-lint-ignore no-explicit-any
  service: any,
  productId: string,
  variantId: string,
  loggedSku: string,
): Promise<UndoTarget> {
  const { data: row, error } = await service
    .from("v_inventory_channel_sync_candidates")
    .select(
      "variant_id,product_id,internal_sku,ebay_sku,ebay_cache_sku,ebay_offer_id,ebay_listing_id,ebay_listing_status,ebay_item_group_key,product_active_variant_count",
    )
    .eq("product_id", productId)
    .eq("variant_id", variantId)
    .maybeSingle();
  if (error) throw new Error(`channel_row_lookup_failed: ${error.message}`);
  if (!row) return { ok: false, error: "variant_not_found", reason: "That variant no longer has eBay channel data." };
  const status = String(row.ebay_listing_status || "").toLowerCase();
  if (status !== "active") {
    return { ok: false, error: "listing_not_active", reason: `eBay listing is ${status || "unknown"}, not active.` };
  }

  const isVariationGroup = Boolean(row.ebay_item_group_key) && Number(row.product_active_variant_count || 0) > 1;
  if (isVariationGroup) {
    const candidate = await loadEbayVariationChildCandidate({ supabase: service, productId, variantId });
    if (!candidate) {
      return { ok: false, error: "variation_candidate_missing", reason: "No variation child row for this variant." };
    }
    const sku = candidate.cache_ebay_sku || candidate.expected_ebay_sku || "";
    if (sku !== loggedSku) {
      return { ok: false, error: "sku_changed", reason: `eBay SKU is now ${sku || "(none)"}, act logged ${loggedSku}.` };
    }
    if (!candidate.child_offer_id) {
      return { ok: false, error: "missing_offer_id", reason: "Variation child has no offer id." };
    }
    return {
      ok: true,
      route: "variation_child_update_qty",
      sku,
      offerId: candidate.child_offer_id,
      listingId: candidate.parent_ebay_listing_id,
    };
  }
  if (Number(row.product_active_variant_count || 0) > 1) {
    return { ok: false, error: "multi_variant_without_item_group", reason: "Several variants share one listing; undo by hand." };
  }

  const skus = [row.ebay_sku, row.ebay_cache_sku, row.internal_sku].map((v) => String(v || "").trim()).filter(Boolean);
  if (!skus.includes(loggedSku)) {
    return { ok: false, error: "sku_changed", reason: `eBay SKU is now ${skus[0] || "(none)"}, act logged ${loggedSku}.` };
  }
  let offerId = String(row.ebay_offer_id || "").trim();
  let listingId = String(row.ebay_listing_id || "").trim() || null;
  if (!offerId) {
    // Same fallback the qty sync uses: offerId from the eBay cache payload.
    const { data: cacheRows, error: cacheErr } = await service
      .from("ebay_listing_inventory_cache")
      .select("ebay_sku, ebay_item_id, raw_payload_json")
      .eq("product_id", productId)
      .eq("ebay_sku", loggedSku)
      .limit(1);
    if (cacheErr) throw new Error(`cache_offer_lookup_failed: ${cacheErr.message}`);
    const cache = (cacheRows || [])[0];
    const payload = cache && typeof cache.raw_payload_json === "object" && cache.raw_payload_json
      ? cache.raw_payload_json as Record<string, unknown>
      : {};
    offerId = typeof payload.offerId === "string" ? payload.offerId.trim() : "";
    if (!listingId && cache?.ebay_item_id) listingId = String(cache.ebay_item_id);
  }
  if (!offerId) return { ok: false, error: "missing_offer_id", reason: "No eBay offer id for this SKU." };
  return { ok: true, route: "update_qty", sku: loggedSku, offerId, listingId };
}

async function handleUndo(
  // deno-lint-ignore no-explicit-any
  service: any,
  actLogId: string,
  userId: string,
): Promise<Response> {
  // 1) The act row: applied lower act, not itself an undo.
  const { data: rowData, error: rowErr } = await service
    .from("brain_act_log")
    .select("id, notification_id, act_type, product_id, variant_id, sku, before_qty, after_qty, status, undo_of, created_at, decision_id")
    .eq("id", actLogId)
    .maybeSingle();
  if (rowErr) return refuse("act_lookup_failed", rowErr.message, {}, 500);
  if (!rowData) return refuse("act_not_found", "That act log row does not exist.", {}, 404);
  const act = rowData as ActLogRow;
  if (act.act_type !== ACT_TYPE || act.undo_of) {
    return refuse("not_undoable", `Only ${ACT_TYPE} acts can be undone (this row is ${act.act_type}${act.undo_of ? ", an undo" : ""}).`);
  }
  if (act.status === "undone") return refuse("already_undone", "This act was already undone.");
  if (act.status !== "applied") return refuse("not_applied", `Only applied acts can be undone (status is ${act.status}).`);

  // 2) Age: under 7 days.
  const createdMs = Date.parse(String(act.created_at || ""));
  if (!Number.isFinite(createdMs)) return refuse("act_date_unknown", "Could not read when this act ran; refusing.");
  if (Date.now() - createdMs >= UNDO_WINDOW_MS) {
    return refuse("undo_window_expired", "Acts can only be undone within 7 days.");
  }

  const beforeQty = asInt(act.before_qty);
  const afterQty = asInt(act.after_qty);
  const productId = String(act.product_id || "");
  const variantId = String(act.variant_id || "");
  const loggedSku = String(act.sku || "").trim();
  if (beforeQty === null || afterQty === null || beforeQty < 0 || afterQty < 0) {
    return refuse("act_qty_unknown", "The act row has no usable before/after qty.");
  }
  if (beforeQty <= afterQty) {
    return refuse("nothing_to_restore", `Logged before qty ${beforeQty} is not above after qty ${afterQty}.`);
  }
  if (!UUID_RE.test(productId) || !UUID_RE.test(variantId) || !loggedSku) {
    return refuse("act_row_incomplete", "The act row is missing product, variant or SKU.");
  }

  // 3) Not already undone by a racing request.
  const { data: priorUndos, error: priorErr } = await service
    .from("brain_act_log")
    .select("id")
    .eq("undo_of", actLogId)
    .eq("status", "applied")
    .limit(1);
  if (priorErr) return refuse("undo_lookup_failed", priorErr.message, {}, 500);
  if (priorUndos && priorUndos.length) return refuse("already_undone", "An undo for this act is already logged.");

  // 4) Do-not-list, fail closed.
  const { data: product, error: prodErr } = await service
    .from("products")
    .select("id, code, ebay_do_not_list")
    .eq("id", productId)
    .maybeSingle();
  if (prodErr) {
    return refuse("do_not_list_lookup_failed", "Could not verify ebay_do_not_list; refusing.", { detail: prodErr.message }, 500);
  }
  if (!product) return refuse("product_not_found", "The product for this act no longer exists.");
  if (product.ebay_do_not_list === true) {
    return refuse("do_not_list", `${product.code} is now flagged ebay_do_not_list; no eBay acts.`);
  }
  if (product.ebay_do_not_list !== false) {
    return refuse("do_not_list_unknown", `ebay_do_not_list for ${product.code} is not readable; refusing.`);
  }

  // 5) Seatbelts (phase 6): kill switch, act-type flag and daily cap from brain_settings (an undo is one write).
  const gate = await loadActGate(service, UNDO_ACT_TYPE);
  if (!gate.ok) return refuse(gate.code, gate.reason);
  const cap = gate.cap;

  // 6) Live offer for the same SKU.
  let target: UndoTarget;
  try {
    target = await resolveUndoTarget(service, productId, variantId, loggedSku);
  } catch (e) {
    return refuse("target_lookup_failed", "Could not resolve the eBay offer; refusing.", { detail: errMsg(e) }, 500);
  }
  if (!target.ok) return refuse(target.error, target.reason, { cap });

  if (Deno.env.get("EBAY_ENABLE_LIVE_QUANTITY_PATCH") !== "true") {
    return refuse("live_patch_disabled", "EBAY_ENABLE_LIVE_QUANTITY_PATCH is off; nothing written.", { cap });
  }

  let accessToken: string;
  try {
    accessToken = await getAccessToken(createServiceClient());
  } catch (e) {
    return refuse("ebay_not_connected", "Could not get an eBay token; nothing written.", { detail: errMsg(e), cap }, 503);
  }

  // 7) Live eBay qty must still equal the act's after_qty (read it, never assume).
  const live = await readLiveOfferQty(accessToken, target.offerId);
  if (!live.ok) return refuse("live_qty_unreadable", live.reason, { cap });
  if (live.qty !== afterQty) {
    return refuse(
      "live_qty_changed",
      `Live eBay qty is ${live.qty}, not the act's after qty ${afterQty} (sold or changed since); undo by hand.`,
      { cap },
    );
  }

  // 8) Restore through the shared qty sync path (same patch + cache update + sync run logging).
  const now = new Date().toISOString();
  const run = await createInventorySyncRun(service, {
    channel: "ebay",
    mode: "push",
    requestedBy: userId,
    candidateCount: 1,
    notes: `brain-safe-act undo of ${actLogId}`,
    triggerSource: "brain_safe_act_undo",
    triggerReferenceType: "brain_act_log",
    triggerReferenceId: actLogId,
  });
  const runId = run?.id ? String(run.id) : null;
  const item: EbayQuantityPatchItem = {
    variantId,
    productId,
    ebaySku: target.sku,
    offerId: target.offerId,
    listingId: target.listingId,
    targetQty: beforeQty,
    previousQty: live.qty,
  };
  let patchStatus: "success" | "failed" | "skipped" = "failed";
  let patchError = "";
  let responseRef: string | null = null;
  try {
    const { results, summary } = await processEbayQuantityPatches({
      client: service,
      accessToken,
      items: [item],
      preview: false,
      now,
    });
    const r = results[0];
    patchStatus = r?.status ?? "failed";
    patchError = r?.error || (r ? "" : "no_patch_result");
    responseRef = r?.responseRef ?? null;
    if (runId) {
      if (r) {
        await logInventorySyncResult(service, {
          runId,
          variantId,
          productId,
          sellerSku: target.sku,
          marketplaceId: "EBAY_US",
          ebayOfferId: target.offerId,
          ebayListingId: target.listingId,
          previousQty: live.qty,
          targetQty: beforeQty,
          status: r.status,
          action: "set_quantity",
          errorCode: r.errorCode ?? null,
          errorMessage: r.error ?? null,
          responseRef: r.responseRef ?? null,
        });
      }
      await finalizeInventorySyncRun(service, runId, summary, now);
    }
  } catch (e) {
    patchStatus = "failed";
    patchError = `patch_error: ${errMsg(e)}`;
    if (runId) await finalizeInventorySyncRun(service, runId, { succeeded: 0, failed: 1, skipped: 0 }, now);
  }

  const restored = patchStatus === "success";
  const { data: undoRow, error: undoLogErr } = await service
    .from("brain_act_log")
    .insert({
      notification_id: act.notification_id,
      act_type: UNDO_ACT_TYPE,
      product_id: productId,
      variant_id: variantId,
      sku: target.sku,
      before_qty: live.qty,
      after_qty: restored ? beforeQty : live.qty,
      sync_run_id: runId && UUID_RE.test(runId) ? runId : null,
      status: restored ? "applied" : "failed",
      undo_of: actLogId,
      error: restored ? null : (patchError || `patch_${patchStatus}`),
      created_by: userId,
      decision_id: act.decision_id ?? null,
    })
    .select("id")
    .maybeSingle();
  if (undoLogErr) console.error(LOG_PREFIX, "undo_log_insert_failed", actLogId, undoLogErr.message);

  // Anomaly stop (phase 6): a logged failed undo row may complete the failure streak.
  const undoLoggedFailure = !restored && isLoggedRealWriteFailure(!undoLogErr, patchError || `patch_${patchStatus}`);
  const killSwitchTripped = await tripAfterWriteFailures(service, "safe_act_undo", undoLoggedFailure);

  if (!restored) {
    console.warn(`${LOG_PREFIX} undo ${actLogId} failed: ${patchError || patchStatus}`);
    return refuse("undo_failed", `eBay qty was not restored: ${patchError || patchStatus}.`, {
      act_log_id: actLogId,
      undo_log_id: undoRow?.id ?? null,
      logged: !undoLogErr,
      sync_run_id: runId,
      kill_switch_tripped: killSwitchTripped,
      cap,
    });
  }

  const { data: marked, error: markErr } = await service
    .from("brain_act_log")
    .update({ status: "undone" })
    .eq("id", actLogId)
    .eq("status", "applied")
    .select("id");
  if (markErr) console.error(LOG_PREFIX, "undo_mark_failed", actLogId, markErr.message);
  const originalMarked = !markErr && Array.isArray(marked) && marked.length > 0;

  // Decision log: acted -> reverted only when every applied row of the decision is undone.
  const decision = act.decision_id && originalMarked
    ? await settleDecisionAfterUndo(service, act.decision_id, actLogId)
    : { status: null, note: act.decision_id ? "original row not marked undone; decision left as is" : null, error: null };

  console.log(`${LOG_PREFIX} undo ${actLogId} ${target.sku} ${live.qty}->${beforeQty}`);
  return json({
    ok: true,
    mode: "undo",
    act_log_id: actLogId,
    undo_log_id: undoRow?.id ?? null,
    sku: target.sku,
    route: target.route,
    from_qty: live.qty,
    restored_qty: beforeQty,
    sync_run_id: runId,
    response_ref: responseRef,
    logged: !undoLogErr,
    original_marked_undone: originalMarked,
    decision_id: act.decision_id ?? null,
    decision_status: decision.status,
    decision_note: decision.note,
    decision_error: decision.error,
    kill_switch_tripped: killSwitchTripped,
    cap: { ...cap, used: cap.used + 1, remaining: Math.max(0, cap.remaining - 1) },
  });
}

// ---------------------------------------------------------------
// brain/30-restock-raise-acts phase 6: raise_preview / raise_confirm / raise_undo / relist_preview.
// New modes only. The old lower confirm above still returns raise_not_allowed when the target is above cache.
// Act type ebay_qty_raise; undo act type ebay_qty_raise_undo (family ebay_qty_raise via ACT_FAMILY_OF,
// never ebay_qty_undo). Rules live in _shared/brainQtyRaise.ts (decideQtyRaise).
//   raise_preview { product_id, variant_id, is_test? }  DB-only: policy, seatbelt gate, recompute sellable and
//     route, do-not-list (only === false clears), backorder guard (qty_set, currentQty + targetQty), then one
//     proposed decision + one qty_raise bell (before / after, decision_id, idempotent dedupe_key). No eBay call.
//   raise_confirm { notification_id }  qty_raise bell. Never trusts the bell qty: re-runs policy, gate
//     (acts_enabled + ebay_qty_raise + daily cap), recompute, do-not-list, backorder guard, live patch env, one
//     live read (sellable <= live -> already_matched, no write), approves the decision (a failed decision write
//     does not patch), then ONE sync-ebay-inventory-quantity call for one variant (update_qty, variantIds,
//     limit 1; variation_child_update_qty with explicit quantity for a variation child).
//   raise_undo { act_log_id }  one applied ebay_qty_raise act under 7 days: live qty must still equal after_qty,
//     an undo decision is written before the patch, then processEbayQuantityPatches back to before_qty and one
//     ebay_qty_raise_undo row.
//   relist_preview { product_id, variant_id, is_test? }  ended listing (copy of ENDED_STATUSES) -> proposed decision
//     + propose-only qty_raise bell (kind relist_proposal, can_confirm false). Never calls a relist function.
// No away gate on these modes. No experiment row and no experiment window (qty has no window token).

/** Request / plumbing refusals of the raise modes (README "Raise request refusals" table). */
const RAISE_REQUEST_REFUSAL_CODES = {
  invalid_product_id: "product_id must be a products uuid.",
  invalid_variant_id: "variant_id must be a product_variants uuid.",
  invalid_notification_id: "notification_id must be a qty_raise bell uuid.",
  invalid_act_log_id: "act_log_id must be a brain_act_log uuid.",
  product_not_found: "The product does not exist.",
  variant_not_found: "That variant has no eBay channel row.",
  notification_not_found: "That bell item does not exist (or could not be read).",
  not_qty_raise: "Only qty_raise bell items can be confirmed here.",
  notification_dismissed: "This bell item was dismissed.",
  listing_not_active: "The eBay listing is not active and not ended.",
  not_ended: "relist_preview needs an ended listing.",
  not_eligible: "The variant is not eligible for a one-variant qty push.",
  bell_write_failed: "The qty_raise bell could not be written.",
  ebay_not_connected: "Could not get an eBay token; nothing written.",
  sync_failed: "The qty sync did not apply the raise.",
  act_not_found: "That act log row does not exist (or could not be read).",
  not_undoable: "Only applied ebay_qty_raise acts can be undone here.",
  already_undone: "This raise was already undone.",
  undo_window_expired: "Raises can only be undone within 7 days.",
  undo_failed: "eBay qty was not restored.",
} as const;

type RaiseRefusalCode = QtyRaiseCode | keyof typeof RAISE_REQUEST_REFUSAL_CODES;

function refuseRaise(
  code: RaiseRefusalCode,
  reason: string,
  base: Record<string, unknown>,
  extra: Record<string, unknown> = {},
  status = 200,
): Response {
  return refuse(code, reason, { ...base, rows_written: 0, ...extra }, status);
}

/** Gate codes come from checkActGate (GATE_CODES); every one is a README refusal code. */
function raiseGateCode(code: string): RaiseRefusalCode {
  return (code in QTY_RAISE_REFUSAL_CODES ? code : "settings_unavailable") as RaiseRefusalCode;
}

type RaiseLine = {
  productId: string;
  variantId: string;
  productCode: string;
  sku: string | null;
  status: string;
  route: Route | null;
  offerId: string | null;
  liveQty: number | null;
  sellableQty: number | null;
  virtualBundle: boolean;
  decision: QtyRaiseOutcome;
  backorder: { allowed: boolean; flag: string; reason: string };
};

type RaiseLineResult =
  | { ok: true; line: RaiseLine }
  | { ok: false; code: RaiseRefusalCode; reason: string; detail?: string };

/**
 * Recompute one variant from admin stock and the eBay qty cache (never a bell payload), then run the pure raise
 * rules. DB-only: no eBay call. Every lookup error fails closed with a README code.
 */
async function loadRaiseLine(
  // deno-lint-ignore no-explicit-any
  service: any,
  productId: string,
  variantId: string,
): Promise<RaiseLineResult> {
  // Do-not-list straight from products (never the empty-on-error helper).
  const { data: product, error: prodErr } = await service
    .from("products")
    .select("id, code, ebay_do_not_list")
    .eq("id", productId)
    .maybeSingle();
  if (prodErr) return { ok: false, code: "do_not_list_lookup_failed", reason: QTY_RAISE_REFUSAL_CODES.do_not_list_lookup_failed, detail: prodErr.message };
  if (!product) return { ok: false, code: "product_not_found", reason: RAISE_REQUEST_REFUSAL_CODES.product_not_found };
  const dnl = checkDoNotList(product.ebay_do_not_list, false);
  if (dnl && dnl.outcome === "refuse") return { ok: false, code: dnl.code, reason: QTY_RAISE_REFUSAL_CODES[dnl.code], detail: dnl.detail };
  const productCode = String(product.code || "");

  const { data: row, error: rowErr } = await service
    .from("v_inventory_channel_sync_candidates")
    .select(CHANNEL_COLUMNS)
    .eq("product_id", productId)
    .eq("variant_id", variantId)
    .maybeSingle();
  if (rowErr) return { ok: false, code: "sellable_unknown", reason: QTY_RAISE_REFUSAL_CODES.sellable_unknown, detail: rowErr.message };
  if (!row) return { ok: false, code: "variant_not_found", reason: RAISE_REQUEST_REFUSAL_CODES.variant_not_found };
  const r = row as ChannelRow;
  const status = normalizeStatus(r.ebay_listing_status);
  const sellableRaw = asInt(r.available_qty_nonneg);
  const sellableQty = sellableRaw === null ? null : Math.max(0, sellableRaw);
  let sku: string | null = r.ebay_cache_sku || r.ebay_sku || r.internal_sku || null;

  // Virtual bundle: refuse when a virtual_bundle rule exists and live deduction is off. Lookup error fails closed.
  let virtualBundle = false;
  let liveDeductionEnabled: boolean | null = null;
  const { data: ruleData, error: ruleErr } = await service
    .from("inventory_bundle_rules")
    .select("bundle_variant_id")
    .eq("bundle_variant_id", variantId)
    .eq("rule_type", "virtual_bundle")
    .eq("is_active", true);
  if (ruleErr) return { ok: false, code: "live_deduction_off", reason: QTY_RAISE_REFUSAL_CODES.live_deduction_off, detail: `bundle_rule_lookup_failed: ${ruleErr.message}` };
  if (Array.isArray(ruleData) && ruleData.length > 0) {
    virtualBundle = true;
    const { data: ded, error: dedErr } = await service.rpc("is_bundle_live_deduction_enabled", { p_bundle_variant_id: variantId });
    if (dedErr) return { ok: false, code: "live_deduction_off", reason: QTY_RAISE_REFUSAL_CODES.live_deduction_off, detail: `bundle_live_deduction_lookup_failed: ${dedErr.message}` };
    liveDeductionEnabled = ded === true;
  }

  let route: Route | null = null;
  let offerId: string | null = null;
  let liveQty: number | null = asInt(r.ebay_current_qty);
  const ended = isEndedStatus(status);
  if (!ended) {
    if (status !== "active") {
      return { ok: false, code: "listing_not_active", reason: `eBay listing is ${status || "unknown"}, not active or ended.` };
    }
    const isVariationGroup = Boolean(r.ebay_item_group_key) && Number(r.product_active_variant_count || 0) > 1;
    if (isVariationGroup) {
      let candidate: Awaited<ReturnType<typeof loadEbayVariationChildCandidate>>;
      try {
        candidate = await loadEbayVariationChildCandidate({ supabase: service, productId, variantId });
      } catch (e) {
        return { ok: false, code: "live_qty_unreadable", reason: QTY_RAISE_REFUSAL_CODES.live_qty_unreadable, detail: errMsg(e) };
      }
      const validation = validateVariationChildCandidateForQty(candidate);
      if (!candidate || !validation.ok || validation.state !== "variation_update_qty") {
        return { ok: false, code: "not_eligible", reason: `variation_state_${validation.state} (${validation.reason})` };
      }
      if (!candidate.child_offer_id) return { ok: false, code: "not_eligible", reason: "missing_child_offer_id" };
      route = "variation_child_update_qty";
      offerId = String(candidate.child_offer_id);
      liveQty = asInt(candidate.ebay_child_qty);
      sku = candidate.cache_ebay_sku || candidate.expected_ebay_sku || sku;
    } else {
      if (Number(r.product_active_variant_count || 0) > 1) {
        return { ok: false, code: "not_eligible", reason: "multi_variant_without_item_group (per-variant push is ambiguous)" };
      }
      let eligible: Awaited<ReturnType<typeof loadEbaySyncCandidates>>;
      try {
        eligible = await loadEbaySyncCandidates(service, { variantIds: [variantId], limit: 1 });
      } catch (e) {
        return { ok: false, code: "live_qty_unreadable", reason: QTY_RAISE_REFUSAL_CODES.live_qty_unreadable, detail: errMsg(e) };
      }
      const match = (eligible || []).find((c) => String(c.variant_id) === variantId);
      if (!match) return { ok: false, code: "not_eligible", reason: "not_eligible_for_qty_sync (missing offer/listing id)" };
      route = "update_qty";
      offerId = match.ebay_offer_id ? String(match.ebay_offer_id) : null;
      sku = String(match.ebay_sku || match.internal_sku || sku || "") || null;
      if (!offerId) return { ok: false, code: "not_eligible", reason: "missing_offer_id" };
    }
  }

  // Site-only backorder guard: qty_set with current + target on a raise, relist on an ended listing.
  const backorderAction = expectedBackorderAction(status);
  const guard = await checkSiteBackorderGuard(service, {
    productId,
    action: backorderAction,
    currentQty: liveQty,
    targetQty: sellableQty,
  });
  const decision = decideQtyRaise({
    listingStatus: status,
    liveQty,
    sellableQty,
    ebayDoNotList: product.ebay_do_not_list,
    doNotListLookupFailed: false,
    backorderAction,
    backorderDecision: { allowed: guard.allowed, flag: guard.flag, reason: guard.reason },
    hasVirtualBundleRule: virtualBundle,
    liveDeductionEnabled,
  });
  return {
    ok: true,
    line: {
      productId,
      variantId,
      productCode,
      sku,
      status,
      route,
      offerId,
      liveQty,
      sellableQty,
      virtualBundle,
      decision,
      backorder: { allowed: guard.allowed, flag: guard.flag, reason: guard.reason },
    },
  };
}

function raiseLineView(l: RaiseLine): Record<string, unknown> {
  return {
    product_id: l.productId,
    variant_id: l.variantId,
    product_code: l.productCode,
    sku: l.sku,
    listing_status: l.status,
    route: l.route,
    before_qty: l.liveQty,
    sellable_qty: l.sellableQty,
    virtual_bundle: l.virtualBundle,
    backorder: l.backorder,
  };
}

/** Refuse a recomputed line whose pure decision is not the one this mode needs. */
function refuseRaiseDecision(d: QtyRaiseOutcome, base: Record<string, unknown>, extra: Record<string, unknown>): Response {
  if (d.outcome === "refuse") return refuseRaise(d.code, QTY_RAISE_REFUSAL_CODES[d.code], base, { ...extra, detail: d.detail });
  if (d.outcome === "relist_proposal") {
    return refuseRaise("ended_relist_proposal", QTY_RAISE_REFUSAL_CODES.ended_relist_proposal + " Use relist_preview.", base, extra);
  }
  return refuseRaise("already_matched", QTY_RAISE_REFUSAL_CODES.already_matched, base, extra);
}

type RaiseBellRow = {
  dedupe_key: string;
  theme: string;
  severity: string;
  sku: string | null;
  title: string;
  detail: string;
  propose: string;
  payload: Record<string, unknown>;
  created_for_date: string;
};

type RaiseBellWrite =
  | { ok: true; notificationId: string; decisionId: string; bellCreated: boolean }
  | { ok: false; code: RaiseRefusalCode; reason: string; detail: string };

/** Decision first (proposed, idempotent dedupe_key), then the bell carrying decision_id. A failed decision write writes no bell. */
async function writeRaiseBell(
  // deno-lint-ignore no-explicit-any
  service: any,
  bell: RaiseBellRow,
  decision: DecisionInsert,
): Promise<RaiseBellWrite> {
  let decisionId: string;
  try {
    decisionId = (await insertDecision(service, decision)).id;
  } catch (e) {
    return { ok: false, code: "decision_log_failed", reason: QTY_RAISE_REFUSAL_CODES.decision_log_failed, detail: errMsg(e) };
  }
  const up = await service
    .from("brain_notifications")
    .upsert({ ...bell, decision_id: decisionId }, { onConflict: "dedupe_key", ignoreDuplicates: true })
    .select("id");
  if (up.error) return { ok: false, code: "bell_write_failed", reason: RAISE_REQUEST_REFUSAL_CODES.bell_write_failed, detail: up.error.message };
  const got = Array.isArray(up.data) ? up.data : [];
  if (got.length > 0) return { ok: true, notificationId: got[0].id, decisionId, bellCreated: true };
  const { data: existing, error: exErr } = await service
    .from("brain_notifications")
    .select("id, decision_id")
    .eq("dedupe_key", bell.dedupe_key)
    .maybeSingle();
  if (exErr || !existing) {
    return { ok: false, code: "bell_write_failed", reason: RAISE_REQUEST_REFUSAL_CODES.bell_write_failed, detail: exErr?.message ?? "bell missing after upsert" };
  }
  if (!existing.decision_id) {
    const { error: linkErr } = await service
      .from("brain_notifications")
      .update({ decision_id: decisionId })
      .eq("id", existing.id)
      .is("decision_id", null);
    if (linkErr) return { ok: false, code: "bell_write_failed", reason: RAISE_REQUEST_REFUSAL_CODES.bell_write_failed, detail: linkErr.message };
    return { ok: true, notificationId: existing.id, decisionId, bellCreated: false };
  }
  return { ok: true, notificationId: existing.id, decisionId: existing.decision_id, bellCreated: false };
}

function readRaiseIds(body: unknown): { productId: string; variantId: string } {
  const b = body && typeof body === "object" ? body as Record<string, unknown> : {};
  return {
    productId: typeof b.product_id === "string" ? b.product_id.trim() : "",
    variantId: typeof b.variant_id === "string" ? b.variant_id.trim() : "",
  };
}

/** raise_preview: DB-only. Policy, gate, recompute, then one proposed decision + one qty_raise bell. */
async function handleRaisePreview(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "raise_preview", ebay_call: false };
  const { productId, variantId } = readRaiseIds(body);
  if (!UUID_RE.test(productId)) return refuseRaise("invalid_product_id", RAISE_REQUEST_REFUSAL_CODES.invalid_product_id, base, {}, 400);
  if (!UUID_RE.test(variantId)) return refuseRaise("invalid_variant_id", RAISE_REQUEST_REFUSAL_CODES.invalid_variant_id, base, {}, 400);
  base.product_id = productId;
  base.variant_id = variantId;
  const isTest = body?.is_test === true;

  // Policy guard first (raise is not policy-exempt). A block refuses this SKU and writes zero rows.
  const policy = await policyGuard(service, { mode: "raise_preview", actType: RAISE_ACT_TYPE, productIds: [productId], isTest }, base);
  if (policy.refusal) return policy.refusal;

  // Seatbelt gate on family ebay_qty_raise (fail closed on unreadable settings).
  const gate = await loadActGate(service, RAISE_ACT_TYPE);
  if (!gate.ok) return refuseRaise(raiseGateCode(gate.code), gate.reason, base);

  const loaded = await loadRaiseLine(service, productId, variantId);
  if (!loaded.ok) return refuseRaise(loaded.code, loaded.reason, base, loaded.detail ? { detail: loaded.detail } : {});
  const l = loaded.line;
  const view = raiseLineView(l);
  if (l.decision.outcome !== "raise") return refuseRaiseDecision(l.decision, base, { line: view, cap: gate.cap });
  const beforeQty = l.decision.beforeQty;
  const afterQty = l.decision.targetQty;

  const etDate = easternDateKey(new Date());
  const dedupeKey = `${etDate}${isTest ? "-smoke" : ""}:qty-raise-${variantId}-to-${afterQty}`;
  const label = l.sku || l.productCode || variantId;
  const title = `Raise eBay qty ${label}: ${beforeQty} -> ${afterQty}`;
  const detail = `Admin sellable is ${afterQty}; eBay shows ${beforeQty}. One listing, one variant.`;
  const propose = `Confirm to raise ${label} on eBay from ${beforeQty} to ${afterQty} (never above sellable). Undo restores ${beforeQty}.`;
  const payload: Record<string, unknown> = {
    kind: "qty_raise",
    act_type: RAISE_ACT_TYPE,
    product_id: productId,
    variant_id: variantId,
    product_code: l.productCode,
    sku: l.sku,
    route: l.route,
    before_qty: beforeQty,
    after_qty: afterQty,
    can_confirm: true,
    is_test: isTest,
  };
  const write = await writeRaiseBell(service, {
    dedupe_key: dedupeKey,
    theme: "qty_raise",
    severity: "action",
    sku: l.sku,
    title,
    detail,
    propose,
    payload,
    created_for_date: etDate,
  }, {
    actor: "safe-act",
    lever: leverForTheme("qty_raise"),
    usage_class: "light",
    status: "proposed",
    sku: l.sku,
    platform: "ebay",
    proposal: propose,
    rationale: detail,
    metrics_before: { ebay_qty: beforeQty, sellable_qty: afterQty },
    dedupe_key: dedupeKey,
    issue_key: `qty-raise-${variantId}`,
    is_test: isTest,
  });
  if (!write.ok) return refuseRaise(write.code, write.reason, base, { detail: write.detail, line: view });
  return json({
    ok: true,
    ...base,
    notification_id: write.notificationId,
    decision_id: write.decisionId,
    bell_created: write.bellCreated,
    dedupe_key: dedupeKey,
    sku: l.sku,
    route: l.route,
    before_qty: beforeQty,
    after_qty: afterQty,
    line: view,
    cap: gate.cap,
    policy: policySummary(policy.result),
    is_test: isTest,
  });
}

/** raise_confirm: every check re-runs (fail closed), then ONE one-variant sync call. */
async function handleRaiseConfirm(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  userId: string,
  ctx: ListingCtx,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "raise_confirm" };
  const notificationId = typeof body?.notification_id === "string" ? body.notification_id.trim() : "";
  if (!UUID_RE.test(notificationId)) {
    return refuseRaise("invalid_notification_id", RAISE_REQUEST_REFUSAL_CODES.invalid_notification_id, base, {}, 400);
  }
  base.notification_id = notificationId;

  // 1) The bell: identifiers only. Its before/after are never trusted.
  const { data: note, error: noteErr } = await service
    .from("brain_notifications")
    .select("id, dedupe_key, theme, dismissed_at, acted_at, decision_id, payload")
    .eq("id", notificationId)
    .maybeSingle();
  if (noteErr || !note) {
    return refuseRaise("notification_not_found", RAISE_REQUEST_REFUSAL_CODES.notification_not_found, base, noteErr ? { detail: noteErr.message } : {});
  }
  if (note.theme !== "qty_raise") return refuseRaise("not_qty_raise", RAISE_REQUEST_REFUSAL_CODES.not_qty_raise, base);
  if (note.dismissed_at) return refuseRaise("notification_dismissed", RAISE_REQUEST_REFUSAL_CODES.notification_dismissed, base);
  const { productId, variantId } = readRaiseIds(note.payload);
  if (!UUID_RE.test(productId)) return refuseRaise("invalid_product_id", RAISE_REQUEST_REFUSAL_CODES.invalid_product_id, base);
  if (!UUID_RE.test(variantId)) return refuseRaise("invalid_variant_id", RAISE_REQUEST_REFUSAL_CODES.invalid_variant_id, base);
  base.product_id = productId;
  base.variant_id = variantId;

  // 2) Policy guard re-runs on confirm (raise is not policy-exempt).
  const policy = await policyGuard(service, { mode: "raise_confirm", actType: RAISE_ACT_TYPE, productIds: [productId] }, base);
  if (policy.refusal) return policy.refusal;

  // 3) Seatbelts: acts_enabled, ebay_qty_raise flag, daily cap (fail closed). One listing per confirm.
  const gate = await loadActGate(service, RAISE_ACT_TYPE);
  if (!gate.ok) return refuseRaise(raiseGateCode(gate.code), gate.reason, base);
  const cap = gate.cap;
  if (cap.remaining < 1) return refuseRaise("daily_cap_reached", QTY_RAISE_REFUSAL_CODES.daily_cap_reached, base, { cap });

  // 4) Recompute sellable and route (plan 04 rule), do-not-list, virtual bundle and backorder guard.
  const loaded = await loadRaiseLine(service, productId, variantId);
  if (!loaded.ok) return refuseRaise(loaded.code, loaded.reason, base, { cap, ...(loaded.detail ? { detail: loaded.detail } : {}) });
  const l = loaded.line;
  const view = raiseLineView(l);
  if (l.decision.outcome !== "raise") return refuseRaiseDecision(l.decision, base, { line: view, cap });
  const target = l.decision.targetQty;
  if (!l.route || !l.offerId) return refuseRaise("not_eligible", RAISE_REQUEST_REFUSAL_CODES.not_eligible, base, { line: view, cap });

  // 5) Live patch switch (never printed).
  if (Deno.env.get("EBAY_ENABLE_LIVE_QUANTITY_PATCH") !== "true") {
    return refuseRaise("live_patch_disabled", QTY_RAISE_REFUSAL_CODES.live_patch_disabled, base, { line: view, cap });
  }

  let accessToken: string;
  try {
    accessToken = await getAccessToken(createServiceClient());
  } catch (e) {
    return refuseRaise("ebay_not_connected", RAISE_REQUEST_REFUSAL_CODES.ebay_not_connected, base, { detail: errMsg(e), cap }, 503);
  }

  // 6) One read-only live read. Sellable at or below live -> already_matched, no write.
  const beforeReadAt = new Date().toISOString();
  const live = await readLiveOfferQty(accessToken, l.offerId);
  if (!live.ok) return refuseRaise("live_qty_unreadable", QTY_RAISE_REFUSAL_CODES.live_qty_unreadable, base, { detail: live.reason, line: view, cap });
  if (target <= live.qty) {
    return refuseRaise("already_matched", QTY_RAISE_REFUSAL_CODES.already_matched, base, { live_qty: live.qty, sellable_qty: target, line: view, cap });
  }

  // 7) Decision: the bell's decision must move to approved BEFORE the write. Any failure -> no patch.
  const decisionId = typeof note.decision_id === "string" && UUID_RE.test(note.decision_id) ? note.decision_id : "";
  let decisionMetricsBefore: Record<string, unknown> = {};
  try {
    if (!decisionId) throw new Error("bell has no decision_id");
    const { data: dRow, error: dErr } = await service
      .from("brain_decisions")
      .select("id, status, metrics_before")
      .eq("id", decisionId)
      .maybeSingle();
    if (dErr) throw new Error(`decision_read_failed: ${dErr.message}`);
    if (!dRow) throw new Error(`decision ${decisionId} not found`);
    if (!isStatus(dRow.status) || !decisionCanApprove(dRow.status)) {
      throw new Error(`decision ${decisionId} is ${String(dRow.status)}; cannot move to approved`);
    }
    if (dRow.metrics_before && typeof dRow.metrics_before === "object" && !Array.isArray(dRow.metrics_before)) {
      decisionMetricsBefore = dRow.metrics_before as Record<string, unknown>;
    }
    if (dRow.status !== "approved") {
      await transitionDecision(service, decisionId, "approved", `raise_confirm by ${userId}`);
    }
  } catch (e) {
    console.error(LOG_PREFIX, "raise_decision_log_failed", notificationId, errMsg(e));
    return refuseRaise("decision_log_failed", QTY_RAISE_REFUSAL_CODES.decision_log_failed, base, { detail: errMsg(e), line: view, cap });
  }

  // 8) ONE sync call for one variant (never productIds, which can push siblings).
  const syncContext = {
    triggerSource: "brain_safe_act_raise",
    triggerReferenceType: "brain_notification",
    triggerReferenceId: notificationId,
    orchestrationId: `brain_decision:${decisionId}`,
  };
  const syncBody = l.route === "variation_child_update_qty"
    ? { mode: "variation_child_update_qty", productId, variantId, quantity: target, preview: false, syncContext }
    : { mode: "update_qty", variantIds: [variantId], limit: 1, preview: false, syncContext };
  // deno-lint-ignore no-explicit-any
  let data: any = null;
  let httpStatus = 0;
  let syncThrew: string | null = null;
  try {
    const resp = await fetch(`${ctx.supabaseUrl}/functions/v1/${SYNC_FN}`, {
      method: "POST",
      headers: { Authorization: ctx.authHeader, apikey: ctx.supabaseAnonKey, "Content-Type": "application/json" },
      body: JSON.stringify(syncBody),
    });
    httpStatus = resp.status;
    data = await resp.json().catch(() => null);
  } catch (e) {
    syncThrew = `sync_call_failed: ${errMsg(e)}`;
  }
  const runId = typeof data?.runId === "string" ? data.runId : null;
  let status: "applied" | "no_op" | "failed" = "failed";
  let reason = "";
  let afterQty: number = target;
  let writeAttempted = true;
  if (syncThrew) {
    reason = syncThrew;
  } else if (l.route === "variation_child_update_qty") {
    const s = String(data?.status || "");
    const ref = String(data?.responseRef || "");
    if (s === "success" && !ref.startsWith("live_already_matched")) {
      status = "applied";
      reason = "raised";
    } else if (s === "success" || s === "skipped") {
      status = "no_op";
      reason = `no_op: ${data?.message || "eBay child qty already matched"}`;
      afterQty = live.qty;
    } else if (s === "dry_run") {
      reason = "dry_run: live eBay qty patch is disabled";
      writeAttempted = false;
    } else {
      reason = `${s || `http_${httpStatus}`}: ${data?.error || data?.errorCode || data?.message || "variation sync did not apply"}`;
    }
  } else if (data?.error === "live_patch_disabled") {
    reason = "live_patch_disabled: live eBay qty patch is off";
    writeAttempted = false;
  } else if (!data || data.ok !== true) {
    reason = `sync_failed_http_${httpStatus}: ${data?.error || data?.message || "no response"}`;
  } else if (data.preview === true) {
    reason = "dry_run: sync ran as preview";
    writeAttempted = false;
  } else {
    // deno-lint-ignore no-explicit-any
    const r = (Array.isArray(data.results) ? data.results : []).find((x: any) => String(x?.variantId) === variantId);
    if (!r) {
      reason = `no_sync_result: ${data.message || "variant was not an eligible update_qty candidate"}`;
    } else if (r.status === "success" && !String(r.responseRef || "").startsWith("live_already_matched") && r.responseRef !== "preview") {
      status = "applied";
      reason = "raised";
      const pushed = asInt(r.targetQty);
      if (pushed !== null && pushed !== target) {
        afterQty = pushed;
        reason = `raised (sellable changed during act: pushed ${pushed}, checked ${target})`;
      }
    } else if (r.status === "success" || r.status === "skipped") {
      status = "no_op";
      reason = `no_op: ${r.responseRef || r.error || "already matched"}`;
      afterQty = live.qty;
    } else {
      reason = `failed: ${r.error || r.errorCode || "eBay update failed"}`;
    }
  }

  // 9) ONE read-only post-write read-back.
  let verify: LineVerify | null = null;
  if (writeAttempted) {
    const want = status === "applied" ? afterQty : target;
    const readAt = new Date().toISOString();
    const back = await readLiveOfferQty(accessToken, l.offerId);
    if (back.ok && back.qty === want) {
      verify = { result: "recheck", targetQty: want, observedQty: back.qty, readAt, readError: null };
      if (status !== "applied" && live.qty < want) {
        status = "applied";
        reason = `raised (${reason || "sync reported no success"}; post-write read confirmed ${want})`;
        afterQty = want;
      }
    } else if (back.ok) {
      verify = { result: "mismatch", targetQty: want, observedQty: back.qty, readAt, readError: null };
    } else if (status === "applied") {
      verify = { result: "patch_ok", targetQty: want, observedQty: null, readAt, readError: back.reason };
    } else {
      verify = { result: "inconclusive", targetQty: want, observedQty: null, readAt, readError: back.reason };
    }
    try {
      await recordSnapshot(service, decisionId, "act_before", { ebay_qty: live.qty, sellable_qty: target, read_at: beforeReadAt }, "live_read", { sku: l.sku, platform: "ebay" });
      await recordSnapshot(service, decisionId, "act_after", {
        ebay_qty: verify.observedQty,
        target_qty: verify.targetQty,
        read_at: verify.readAt,
        ...(verify.readError ? { read_error: verify.readError } : {}),
      }, verify.result === "patch_ok" ? "patch_ok" : verify.result === "inconclusive" ? "read_failed" : "live_read", { sku: l.sku, platform: "ebay" });
    } catch (e) {
      console.error(LOG_PREFIX, "raise_snapshot_failed", variantId, errMsg(e));
    }
  }

  // 10) One act row (ebay_qty_raise). The write already happened, so a log error is reported, not thrown.
  const rowStatus = status === "applied" ? "applied" : "failed";
  const rowError = status === "applied" ? null : reason;
  const { data: actRow, error: logErr } = await service
    .from("brain_act_log")
    .insert({
      notification_id: notificationId,
      act_type: RAISE_ACT_TYPE,
      product_id: productId,
      variant_id: variantId,
      sku: l.sku,
      before_qty: live.qty,
      after_qty: status === "applied" ? afterQty : live.qty,
      sync_run_id: runId && UUID_RE.test(runId) ? runId : null,
      status: rowStatus,
      error: rowError,
      created_by: userId,
      decision_id: decisionId,
    })
    .select("id")
    .maybeSingle();
  if (logErr) console.error(LOG_PREFIX, "raise_act_log_insert_failed", variantId, logErr.message);
  const sawRealWriteFailure = rowStatus === "failed" && isLoggedRealWriteFailure(!logErr, rowError);
  const killSwitchTripped = await tripAfterWriteFailures(service, "safe_act_raise_confirm", sawRealWriteFailure);

  const outcome: ActOutcome = {
    variantId,
    sku: l.sku,
    status,
    beforeQty: live.qty,
    afterQty: status === "applied" ? afterQty : live.qty,
    syncRunId: runId,
    reason,
    logged: !logErr,
    verify,
  };
  const decision = await settleDecisionAfterConfirm(service, decisionId, [outcome], decisionMetricsBefore);

  if (status === "applied" && !note.acted_at) {
    const { error: actedErr } = await service
      .from("brain_notifications")
      .update({ acted_at: new Date().toISOString() })
      .eq("id", notificationId)
      .is("acted_at", null);
    if (actedErr) console.warn(LOG_PREFIX, "raise_acted_at_update_failed", actedErr.message);
  }
  console.log(`${LOG_PREFIX} raise_confirm ${l.sku || variantId} ${live.qty}->${afterQty} ${status}`);
  const out = {
    ...base,
    act_log_id: actRow?.id ?? null,
    sku: l.sku,
    route: l.route,
    before_qty: live.qty,
    after_qty: status === "applied" ? afterQty : live.qty,
    status,
    reason,
    sync_run_id: runId,
    logged: !logErr,
    verify: verify
      ? { result: verify.result, target_qty: verify.targetQty, observed_qty: verify.observedQty, read_error: verify.readError }
      : null,
    decision_id: decisionId,
    decision_status: decision.status,
    decision_note: decision.note,
    decision_error: decision.error,
    kill_switch_tripped: killSwitchTripped,
    cap: { ...cap, used: cap.used + (status === "applied" ? 1 : 0), remaining: Math.max(0, cap.remaining - (status === "applied" ? 1 : 0)) },
  };
  if (status !== "applied") return json({ ok: false, error: "sync_failed", ...out });
  return json({ ok: true, ...out });
}

/** Original raise decision: acted -> reverted after its one applied raise row is undone. Best-effort. */
async function settleRaiseDecisionAfterUndo(
  // deno-lint-ignore no-explicit-any
  service: any,
  decisionId: string,
  actLogId: string,
): Promise<{ status: string | null; error: string | null }> {
  try {
    const { data: dRow, error: dErr } = await service.from("brain_decisions").select("id, status").eq("id", decisionId).maybeSingle();
    if (dErr) throw new Error(`decision_read_failed: ${dErr.message}`);
    if (!dRow) throw new Error(`decision ${decisionId} not found`);
    if (dRow.status !== "acted") return { status: String(dRow.status || ""), error: null };
    await transitionDecision(service, decisionId, "reverted", `raise_undo: ${actLogId} undone`);
    return { status: "reverted", error: null };
  } catch (e) {
    console.error(LOG_PREFIX, "raise_undo_decision_update_failed", decisionId, errMsg(e));
    return { status: null, error: errMsg(e) };
  }
}

/** raise_undo: restore before_qty for one applied ebay_qty_raise act via processEbayQuantityPatches. */
async function handleRaiseUndo(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  userId: string,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "raise_undo" };
  const actLogId = typeof body?.act_log_id === "string" ? body.act_log_id.trim() : "";
  if (!UUID_RE.test(actLogId)) return refuseRaise("invalid_act_log_id", RAISE_REQUEST_REFUSAL_CODES.invalid_act_log_id, base, {}, 400);
  base.act_log_id = actLogId;

  const { data: rowData, error: rowErr } = await service
    .from("brain_act_log")
    .select("id, notification_id, act_type, product_id, variant_id, sku, before_qty, after_qty, status, undo_of, created_at, decision_id")
    .eq("id", actLogId)
    .maybeSingle();
  if (rowErr || !rowData) {
    return refuseRaise("act_not_found", RAISE_REQUEST_REFUSAL_CODES.act_not_found, base, rowErr ? { detail: rowErr.message } : {});
  }
  const act = rowData as ActLogRow;
  if (act.act_type !== RAISE_ACT_TYPE || act.undo_of) return refuseRaise("not_undoable", RAISE_REQUEST_REFUSAL_CODES.not_undoable, base, { act_type: act.act_type });
  if (act.status === "undone") return refuseRaise("already_undone", RAISE_REQUEST_REFUSAL_CODES.already_undone, base);
  if (act.status !== "applied") return refuseRaise("not_undoable", RAISE_REQUEST_REFUSAL_CODES.not_undoable, base, { status: act.status });
  const createdMs = Date.parse(String(act.created_at || ""));
  if (!Number.isFinite(createdMs) || Date.now() - createdMs >= UNDO_WINDOW_MS) {
    return refuseRaise("undo_window_expired", RAISE_REQUEST_REFUSAL_CODES.undo_window_expired, base);
  }
  const beforeQty = asInt(act.before_qty);
  const afterQty = asInt(act.after_qty);
  const productId = String(act.product_id || "");
  const variantId = String(act.variant_id || "");
  const loggedSku = String(act.sku || "").trim();
  if (beforeQty === null || afterQty === null || beforeQty < 0 || beforeQty >= afterQty || !UUID_RE.test(productId) || !UUID_RE.test(variantId) || !loggedSku) {
    return refuseRaise("not_undoable", "The act row has no usable before/after qty, product, variant or SKU.", base);
  }

  const { data: priorUndos, error: priorErr } = await service
    .from("brain_act_log")
    .select("id")
    .eq("undo_of", actLogId)
    .eq("status", "applied")
    .limit(1);
  if (priorErr) return refuseRaise("act_not_found", "Could not check for an earlier undo; refusing.", base, { detail: priorErr.message });
  if (priorUndos && priorUndos.length) return refuseRaise("already_undone", RAISE_REQUEST_REFUSAL_CODES.already_undone, base);

  // Seatbelts on family ebay_qty_raise (undo counts against the same family). No away gate.
  const gate = await loadActGate(service, RAISE_UNDO_ACT_TYPE);
  if (!gate.ok) return refuseRaise(raiseGateCode(gate.code), gate.reason, base);
  const cap = gate.cap;

  let target: UndoTarget;
  try {
    target = await resolveUndoTarget(service, productId, variantId, loggedSku);
  } catch (e) {
    return refuseRaise("live_qty_unreadable", QTY_RAISE_REFUSAL_CODES.live_qty_unreadable, base, { detail: errMsg(e), cap });
  }
  if (!target.ok) return refuseRaise("not_eligible", target.reason, base, { detail: target.error, cap });

  if (Deno.env.get("EBAY_ENABLE_LIVE_QUANTITY_PATCH") !== "true") {
    return refuseRaise("live_patch_disabled", QTY_RAISE_REFUSAL_CODES.live_patch_disabled, base, { cap });
  }
  let accessToken: string;
  try {
    accessToken = await getAccessToken(createServiceClient());
  } catch (e) {
    return refuseRaise("ebay_not_connected", RAISE_REQUEST_REFUSAL_CODES.ebay_not_connected, base, { detail: errMsg(e), cap }, 503);
  }

  // Live qty must still equal the raise's after_qty (a sale or a plan 48 sync changed it -> undo by hand).
  const live = await readLiveOfferQty(accessToken, target.offerId);
  if (!live.ok) return refuseRaise("live_qty_unreadable", QTY_RAISE_REFUSAL_CODES.live_qty_unreadable, base, { detail: live.reason, cap });
  if (live.qty !== afterQty) {
    return refuseRaise("live_qty_changed", `Live eBay qty is ${live.qty}, not the raise's after qty ${afterQty}; undo by hand.`, base, { live_qty: live.qty, cap });
  }

  // Undo decision BEFORE the patch (approved: Justin's tap). A failed decision write does not patch.
  let undoDecisionId: string;
  try {
    undoDecisionId = (await insertDecision(service, {
      actor: "safe-act",
      lever: leverForTheme("qty_raise"),
      usage_class: "light",
      status: "approved",
      sku: target.sku,
      platform: "ebay",
      proposal: `Undo raise ${actLogId}: ${afterQty} -> ${beforeQty}`,
      rationale: `raise_undo by ${userId}; original decision ${act.decision_id ?? "none"}`,
      metrics_before: { ebay_qty: live.qty, target_qty: beforeQty, undo_of: actLogId },
      notification_id: act.notification_id ?? null,
    })).id;
  } catch (e) {
    return refuseRaise("decision_log_failed", QTY_RAISE_REFUSAL_CODES.decision_log_failed, base, { detail: errMsg(e), cap });
  }

  const now = new Date().toISOString();
  const run = await createInventorySyncRun(service, {
    channel: "ebay",
    mode: "push",
    requestedBy: userId,
    candidateCount: 1,
    notes: `brain-safe-act raise_undo of ${actLogId}`,
    triggerSource: "brain_safe_act_raise_undo",
    triggerReferenceType: "brain_act_log",
    triggerReferenceId: actLogId,
  });
  const runId = run?.id ? String(run.id) : null;
  const item: EbayQuantityPatchItem = {
    variantId,
    productId,
    ebaySku: target.sku,
    offerId: target.offerId,
    listingId: target.listingId,
    targetQty: beforeQty,
    previousQty: live.qty,
  };
  let patchStatus: "success" | "failed" | "skipped" = "failed";
  let patchError = "";
  try {
    const { results, summary } = await processEbayQuantityPatches({ client: service, accessToken, items: [item], preview: false, now });
    const r = results[0];
    patchStatus = r?.status ?? "failed";
    patchError = r?.error || (r ? "" : "no_patch_result");
    if (runId) {
      if (r) {
        await logInventorySyncResult(service, {
          runId,
          variantId,
          productId,
          sellerSku: target.sku,
          marketplaceId: "EBAY_US",
          ebayOfferId: target.offerId,
          ebayListingId: target.listingId,
          previousQty: live.qty,
          targetQty: beforeQty,
          status: r.status,
          action: "set_quantity",
          errorCode: r.errorCode ?? null,
          errorMessage: r.error ?? null,
          responseRef: r.responseRef ?? null,
        });
      }
      await finalizeInventorySyncRun(service, runId, summary, now);
    }
  } catch (e) {
    patchStatus = "failed";
    patchError = `patch_error: ${errMsg(e)}`;
    if (runId) await finalizeInventorySyncRun(service, runId, { succeeded: 0, failed: 1, skipped: 0 }, now);
  }
  const restored = patchStatus === "success";
  const { data: undoRow, error: undoLogErr } = await service
    .from("brain_act_log")
    .insert({
      notification_id: act.notification_id,
      act_type: RAISE_UNDO_ACT_TYPE,
      product_id: productId,
      variant_id: variantId,
      sku: target.sku,
      before_qty: live.qty,
      after_qty: restored ? beforeQty : live.qty,
      sync_run_id: runId && UUID_RE.test(runId) ? runId : null,
      status: restored ? "applied" : "failed",
      undo_of: actLogId,
      error: restored ? null : (patchError || `patch_${patchStatus}`),
      created_by: userId,
      decision_id: undoDecisionId,
    })
    .select("id")
    .maybeSingle();
  if (undoLogErr) console.error(LOG_PREFIX, "raise_undo_log_insert_failed", actLogId, undoLogErr.message);
  const undoLoggedFailure = !restored && isLoggedRealWriteFailure(!undoLogErr, patchError || `patch_${patchStatus}`);
  const killSwitchTripped = await tripAfterWriteFailures(service, "safe_act_raise_undo", undoLoggedFailure);

  let undoDecisionStatus: string | null = null;
  try {
    await transitionDecision(service, undoDecisionId, restored ? "acted" : "failed", restored ? `restored ${beforeQty}` : (patchError || patchStatus));
    undoDecisionStatus = restored ? "acted" : "failed";
  } catch (e) {
    console.error(LOG_PREFIX, "raise_undo_decision_settle_failed", undoDecisionId, errMsg(e));
  }

  if (!restored) {
    return refuseRaise("undo_failed", `${RAISE_REQUEST_REFUSAL_CODES.undo_failed} ${patchError || patchStatus}`, base, {
      undo_log_id: undoRow?.id ?? null,
      logged: !undoLogErr,
      sync_run_id: runId,
      decision_id: undoDecisionId,
      decision_status: undoDecisionStatus,
      kill_switch_tripped: killSwitchTripped,
      cap,
    });
  }
  const { data: marked, error: markErr } = await service
    .from("brain_act_log")
    .update({ status: "undone" })
    .eq("id", actLogId)
    .eq("status", "applied")
    .select("id");
  if (markErr) console.error(LOG_PREFIX, "raise_undo_mark_failed", actLogId, markErr.message);
  const originalMarked = !markErr && Array.isArray(marked) && marked.length > 0;
  const original = act.decision_id && originalMarked
    ? await settleRaiseDecisionAfterUndo(service, act.decision_id, actLogId)
    : { status: null, error: null };
  console.log(`${LOG_PREFIX} raise_undo ${actLogId} ${target.sku} ${live.qty}->${beforeQty}`);
  return json({
    ok: true,
    ...base,
    undo_log_id: undoRow?.id ?? null,
    sku: target.sku,
    route: target.route,
    from_qty: live.qty,
    restored_qty: beforeQty,
    sync_run_id: runId,
    logged: !undoLogErr,
    original_marked_undone: originalMarked,
    decision_id: undoDecisionId,
    decision_status: undoDecisionStatus,
    original_decision_id: act.decision_id ?? null,
    original_decision_status: original.status,
    original_decision_error: original.error,
    kill_switch_tripped: killSwitchTripped,
    cap: { ...cap, used: cap.used + 1, remaining: Math.max(0, cap.remaining - 1) },
  });
}

/** relist_preview: ended listing -> proposed decision + propose-only bell. Never calls a relist function. */
async function handleRelistPreview(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "relist_preview", ebay_call: false, relist_call: false };
  const { productId, variantId } = readRaiseIds(body);
  if (!UUID_RE.test(productId)) return refuseRaise("invalid_product_id", RAISE_REQUEST_REFUSAL_CODES.invalid_product_id, base, {}, 400);
  if (!UUID_RE.test(variantId)) return refuseRaise("invalid_variant_id", RAISE_REQUEST_REFUSAL_CODES.invalid_variant_id, base, {}, 400);
  base.product_id = productId;
  base.variant_id = variantId;
  const isTest = body?.is_test === true;

  const policy = await policyGuard(service, { mode: "relist_preview", actType: RAISE_ACT_TYPE, productIds: [productId], isTest }, base);
  if (policy.refusal) return policy.refusal;

  // Settings must be readable and acts_enabled true (fail closed). The ebay_relist flag is not needed: this is a proposal.
  const state = await loadGovernorState(service, new Date());
  if (!state.settingsReadable || !state.settings) {
    return refuseRaise("settings_unavailable", QTY_RAISE_REFUSAL_CODES.settings_unavailable, base, state.error ? { detail: state.error } : {});
  }
  if (state.settings.acts_enabled !== true) return refuseRaise("kill_switch_off", QTY_RAISE_REFUSAL_CODES.kill_switch_off, base);

  const loaded = await loadRaiseLine(service, productId, variantId);
  if (!loaded.ok) return refuseRaise(loaded.code, loaded.reason, base, loaded.detail ? { detail: loaded.detail } : {});
  const l = loaded.line;
  const view = raiseLineView(l);
  if (l.decision.outcome === "refuse") {
    return refuseRaise(l.decision.code, QTY_RAISE_REFUSAL_CODES[l.decision.code], base, { detail: l.decision.detail, line: view });
  }
  if (l.decision.outcome !== "relist_proposal") return refuseRaise("not_ended", RAISE_REQUEST_REFUSAL_CODES.not_ended, base, { line: view });
  const targetQty = l.decision.targetQty;

  const etDate = easternDateKey(new Date());
  const dedupeKey = `${etDate}${isTest ? "-smoke" : ""}:relist-proposal-${variantId}`;
  const label = l.sku || l.productCode || variantId;
  const title = `Relist proposal ${label}: listing is ${l.status}, sellable ${targetQty}`;
  const detail = `eBay listing is ${l.status}; admin sellable is ${targetQty}. Proposal only: nothing is relisted from here.`;
  const propose = `Relist ${label} by hand at qty ${targetQty} or leave it ended. ebay_relist stays off.`;
  const write = await writeRaiseBell(service, {
    dedupe_key: dedupeKey,
    theme: "qty_raise",
    severity: "info",
    sku: l.sku,
    title,
    detail,
    propose,
    payload: {
      kind: "relist_proposal",
      code: "ended_relist_proposal",
      product_id: productId,
      variant_id: variantId,
      product_code: l.productCode,
      sku: l.sku,
      listing_status: l.status,
      target_qty: targetQty,
      can_confirm: false,
      relist_allowed: false,
      is_test: isTest,
    },
    created_for_date: etDate,
  }, {
    actor: "safe-act",
    lever: "relist",
    usage_class: "light",
    status: "proposed",
    sku: l.sku,
    platform: "ebay",
    proposal: propose,
    rationale: detail,
    metrics_before: { listing_status: l.status, sellable_qty: targetQty },
    dedupe_key: dedupeKey,
    issue_key: `relist-proposal-${variantId}`,
    is_test: isTest,
  });
  if (!write.ok) return refuseRaise(write.code, write.reason, base, { detail: write.detail, line: view });
  return json({
    ok: true,
    ...base,
    code: "ended_relist_proposal",
    notification_id: write.notificationId,
    decision_id: write.decisionId,
    bell_created: write.bellCreated,
    dedupe_key: dedupeKey,
    sku: l.sku,
    listing_status: l.status,
    target_qty: targetQty,
    line: view,
    policy: policySummary(policy.result),
    is_test: isTest,
  });
}

// ---------------------------------------------------------------
// brain/28-listing-creation-pipeline phase 7: listing_create_preview (DB only, admin JWT).
// Checks the kill switch (acts_enabled), checkBrainPolicy, do-not-list (clear only when
// ebay_do_not_list === false) and checkSiteBackorderGuard (action relist), then runs the pure
// draft builder (_shared/brainListingCreateDraft.ts) with backorderBlocked. Not the act-type flag and
// not the daily cap (preview does not count). Writes one proposed decision (lever relaunch,
// usage_class light) and one listing_create bell (severity action, decision_id + idempotent
// dedupe_key, before/after in the payload). A refused draft writes the refusal decision only.
// No eBay call, no create_item, no experiment row, no windowFor.
// ---------------------------------------------------------------

const LISTING_CREATE_PREVIEW_MODE = "listing_create_preview";
const LISTING_CREATE_ACT_TYPE = "listing_create";
const LISTING_CREATE_PRODUCT_COLUMNS =
  "id, code, name, unit_cost, weight_g, ebay_do_not_list, ebay_status, ebay_price_cents, ebay_ad_rate_pct, primary_image_url, catalog_image_url";

const LISTING_CREATE_REFUSAL_CODES = {
  invalid_product_id: "product_id must be a product uuid.",
  invalid_variant_id: "variant_id must be a product_variants uuid when given.",
  settings_unavailable: "Brain settings could not be read, so nothing was previewed (fail closed).",
  kill_switch_off: "The Brain kill switch (acts_enabled) is off, so nothing was previewed.",
  product_lookup_failed: "Could not read the product, so nothing was previewed.",
  product_not_found: "No product with that id.",
  variant_lookup_failed: "Could not read the variant, so nothing was previewed.",
  variant_not_found: "That variant does not belong to this product.",
  gallery_lookup_failed: "Could not read product_gallery_images, so nothing was previewed.",
  bundle_rules_lookup_failed: "Could not read inventory_bundle_rules, so nothing was previewed.",
  do_not_list: "ebay_do_not_list is not exactly false: this SKU is never drafted for eBay (the KK site may keep it).",
  backorder_blocked: "site_only_backorder is set or could not be read: KK site only, no eBay draft.",
  policy_blocked: "The policy guard refused this SKU for eBay.",
  draft_refused: "The eBay draft was refused (see refusals).",
  decision_log_failed: "The decision could not be logged, so no bell was written.",
  bell_write_failed: "The decision was logged but the bell could not be written.",
} as const;

type ListingCreateRefusalCode = keyof typeof LISTING_CREATE_REFUSAL_CODES;

function refuseListingCreate(
  code: ListingCreateRefusalCode,
  base: Record<string, unknown>,
  extra: Record<string, unknown> = {},
  status = 200,
): Response {
  return refuse(code, LISTING_CREATE_REFUSAL_CODES[code], { ...base, rows_written: 0, ...extra }, status);
}

/** listing_create_preview: DB only. Never calls eBay, never create_item, never an experiment. */
async function handleListingCreatePreview(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  /** brain/63 phase 3: only the auto run passes conservative guesses (never from the request body). */
  autofill?: ListingCreateAutofill | null,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: LISTING_CREATE_PREVIEW_MODE, ebay_call: false, ebay_create_call: false };
  const b = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const productId = typeof b.product_id === "string" ? b.product_id.trim() : "";
  const variantId = typeof b.variant_id === "string" ? b.variant_id.trim() : "";
  if (!UUID_RE.test(productId)) return refuseListingCreate("invalid_product_id", base, {}, 400);
  if (variantId && !UUID_RE.test(variantId)) return refuseListingCreate("invalid_variant_id", base, {}, 400);
  base.product_id = productId;
  base.variant_id = variantId || null;
  const isTest = b.is_test === true;
  // Phase 14 (2026-12-13): group: true previews one eBay variation listing (all active variants, varies by Color).
  const wantGroup = b.group === true;
  if (wantGroup && variantId) return refuseListingCreate("invalid_variant_id", base, { detail: "a group preview takes no variant_id" }, 400);
  base.group = wantGroup;

  // 1) Kill switch only (acts_enabled, fail closed). The listing_create act-type flag is not checked here
  //    and preview does not count against the daily cap.
  const state = await loadGovernorState(service, new Date());
  if (!state.settingsReadable || !state.settings) {
    return refuseListingCreate("settings_unavailable", base, state.error ? { detail: state.error } : {});
  }
  if (state.settings.acts_enabled !== true) return refuseListingCreate("kill_switch_off", base);

  // 2) Product, optional variant, gallery, virtual_bundle rules (any read error refuses).
  const { data: product, error: pErr } = await service
    .from("products")
    .select(LISTING_CREATE_PRODUCT_COLUMNS)
    .eq("id", productId)
    .maybeSingle();
  if (pErr) return refuseListingCreate("product_lookup_failed", base, { detail: pErr.message });
  if (!product) return refuseListingCreate("product_not_found", base);
  const code = typeof product.code === "string" ? product.code.trim() : "";
  base.code = code || null;

  // deno-lint-ignore no-explicit-any
  let variant: any = null;
  if (variantId) {
    const { data: v, error: vErr } = await service
      .from("product_variants")
      .select("id, product_id, unit_cost_override_cents")
      .eq("id", variantId)
      .maybeSingle();
    if (vErr) return refuseListingCreate("variant_lookup_failed", base, { detail: vErr.message });
    if (!v || v.product_id !== productId) return refuseListingCreate("variant_not_found", base);
    variant = v;
  }
  // deno-lint-ignore no-explicit-any
  let groupVariants: any[] = [];
  if (wantGroup) {
    const { data: vs, error: vsErr } = await service
      .from("product_variants")
      .select("id, product_id, option_name, option_value, unit_cost_override_cents, preview_image_url, is_active")
      .eq("product_id", productId);
    if (vsErr) return refuseListingCreate("variant_lookup_failed", base, { detail: vsErr.message });
    // deno-lint-ignore no-explicit-any
    groupVariants = (Array.isArray(vs) ? vs : []).filter((v: any) => v && v.is_active !== false);
    if (groupVariants.length < GROUP_MIN_VARIANTS) {
      return refuseListingCreate("draft_refused", base, { refusals: ["group_too_few_variants"], active_variants: groupVariants.length });
    }
    variant = pickFloorVariant(product, groupVariants);
  }
  const groupValues: string[] | null = wantGroup ? groupVariants.map((v) => String(v.option_value ?? "")) : null;
  const g = await service.from("product_gallery_images").select("url, position, is_active").eq("product_id", productId);
  if (g.error) return refuseListingCreate("gallery_lookup_failed", base, { detail: g.error.message });
  const gallery = Array.isArray(g.data) ? g.data : [];
  const listingSections = await loadListingSections(service, productId);
  // deno-lint-ignore no-explicit-any
  let bundleRules: any[] = [];
  if (variantId) {
    const r = await service
      .from("inventory_bundle_rules")
      .select("bundle_variant_id, component_variant_id, component_qty, rule_type, is_active")
      .eq("bundle_variant_id", variantId)
      .eq("rule_type", "virtual_bundle");
    if (r.error) return refuseListingCreate("bundle_rules_lookup_failed", base, { detail: r.error.message });
    bundleRules = Array.isArray(r.data) ? r.data : [];
  }

  // 3) Policy guard (channel ebay). A block is passed to the builder and logged as the refusal decision.
  const policy = await policyGuard(service, {
    mode: LISTING_CREATE_PREVIEW_MODE,
    actType: LISTING_CREATE_ACT_TYPE,
    productIds: [productId],
    sku: code || null,
    isTest,
  }, base);

  // 4) Do-not-list: clear only when ebay_do_not_list === false (true, null, or missing refuses).
  const doNotListClear = product.ebay_do_not_list === false;

  // 5) Site backorder guard (action relist). Flagged or unreadable (read error) refuses the eBay draft.
  let backorderBlocked = true;
  let backorder: Record<string, unknown>;
  try {
    const bo = await checkSiteBackorderGuard(service, { productId, action: "relist" });
    backorderBlocked = !(bo.allowed === true && bo.flag === "clear");
    backorder = { allowed: bo.allowed, flag: bo.flag, reason: bo.reason };
  } catch (e) {
    backorderBlocked = true;
    backorder = { allowed: false, flag: "unreadable", reason: "refuse_relist_flag_unreadable", detail: errMsg(e) };
  }

  // 6) Draft (price only through evaluatePriceFloor inside the builder).
  const priceCents = asInt(b.price_cents) ?? asInt(product.ebay_price_cents);
  const adPctRaw = b.ad_pct ?? product.ebay_ad_rate_pct;
  const adPct = adPctRaw === null || adPctRaw === undefined || adPctRaw === "" ? null : Number(adPctRaw);
  const floorLoad = await loadConservativeFloor(service, product);
  const built = buildListingDraft({
    product: { ...withAutofill(product, autofill), ebay_do_not_list: product.ebay_do_not_list },
    variant,
    gallery,
    bundleRules,
    sections: listingSections,
    variationValues: groupValues,
    priceCents,
    adRate: adPct !== null && Number.isFinite(adPct) ? adPct / 100 : null,
    landed: floorLoad.landedUsd,
    label: floorLoad.labelUsd,
    standardEnvelope: floorLoad.standardEnvelope ?? null,
    envelopePaidUsd: floorLoad.envelopePaidUsd ?? null,
    policy: policy.result,
    backorderBlocked,
  });
  // brain/64 phase 8: new listing title starts from the family pattern + this product's facts (no context = product name).
  applyFamilyCreateTitle(built, {
    product,
    ctx: await loadFamilyCreateContext(service, { sku: String(product.code ?? ""), name: product.name ?? null, today: easternDateKey(new Date()) }),
    variation_values: groupValues,
  });
  const refusals: string[] = [...built.refusals];
  if (!doNotListClear && !refusals.includes("do_not_list")) refusals.unshift("do_not_list");
  if (backorderBlocked && !refusals.includes("backorder_blocked")) refusals.push("backorder_blocked");
  const refused = built.refused || !doNotListClear || backorderBlocked || !built.draft;

  const etDate = easternDateKey(new Date());
  const smoke = isTest ? "-smoke" : "";
  const target = wantGroup ? `${productId}-group` : variantId ? `${productId}-${variantId}` : productId;
  const label = code || productId;
  const before: Record<string, unknown> = {
    channel: "ebay",
    ebay_status: product.ebay_status ?? null,
    ebay_price_cents: product.ebay_price_cents ?? null,
    ebay_do_not_list: product.ebay_do_not_list ?? null,
    site_only_backorder_flag: backorder.flag ?? null,
  };
  const floorView = built.floor
    ? { reason: built.floor.reason, price: built.floor.price, profit: built.floor.profit, refused: built.floor.refused, flags: built.floor.flags }
    : null;
  const policyView = policySummary(policy.result);

  if (refused) {
    // Guard-refused preview: the refusal decision only (proposed, lever relaunch). No bell, no eBay call.
    const refusalCode: ListingCreateRefusalCode = !doNotListClear
      ? "do_not_list"
      : backorderBlocked
      ? "backorder_blocked"
      : refusals.includes("policy_blocked") || refusals.includes("policy_unreadable")
      ? "policy_blocked"
      : "draft_refused";
    const dedupeKey = `${etDate}${smoke}:listing-create-refused-${target}`;
    let decisionId: string;
    try {
      decisionId = (await insertDecision(service, {
        actor: "safe-act",
        lever: LISTING_CREATE_LEVER,
        usage_class: "light",
        status: "proposed",
        sku: code || null,
        platform: "ebay",
        proposal: `Do not draft ${label} on eBay (${refusals.join(", ")}).`,
        rationale: `listing_create_preview refused: ${LISTING_CREATE_REFUSAL_CODES[refusalCode]} No eBay call was made.`,
        metrics_before: before,
        metrics_after: { refused: true, refusals, floor: floorView },
        dedupe_key: dedupeKey,
        issue_key: `listing-create-${target}`,
        is_test: isTest,
      })).id;
    } catch (e) {
      return refuseListingCreate("decision_log_failed", base, { detail: errMsg(e), refusals });
    }
    return refuseListingCreate(refusalCode, base, {
      rows_written: 1,
      decision_id: decisionId,
      dedupe_key: dedupeKey,
      bell_created: false,
      refusals,
      backorder,
      policy: policyView,
      floor: floorView,
      is_test: isTest,
    });
  }

  const d = built.draft!;
  const after: Record<string, unknown> = {
    channel: "ebay",
    ebay_status: "draft after confirm",
    title: d.title,
    price: d.price,
    landed: d.landed,
    profit: built.floor?.profit ?? null,
    images: d.images,
    bundle_variants: d.bundle_variants,
    single_sku: d.single_sku,
    description_chars: d.description.length,
    // deno-lint-ignore no-explicit-any
    variations: wantGroup ? groupVariants.map((v: any) => ({ variant_id: v.id, value: v.option_value })) : null,
    // brain/63 phase 3: every conservative guess is logged on the decision (Activity shows it).
    autofill_guesses: autofill && autofill.guesses.length ? autofill.guesses : null,
  };
  const dedupeKey = `${etDate}${smoke}:listing-create-${target}`;
  const title = `List ${label} on eBay at ${d.price.toFixed(2)}`;
  const detail = `Draft from the admin product: ${d.images.length} image(s), landed ${d.landed.toFixed(2)}, ` +
    `profit ${built.floor?.profit != null ? "$" + built.floor.profit.toFixed(2) : "n/a"}. Preview only: nothing was sent to eBay.`;
  const propose = `Confirm creates an eBay draft that stays offline. Going live is its own confirm.`;

  let decisionId: string;
  try {
    decisionId = (await insertDecision(service, {
      actor: "safe-act",
      lever: LISTING_CREATE_LEVER,
      usage_class: "light",
      status: "proposed",
      sku: code || null,
      platform: "ebay",
      proposal: propose,
      rationale: detail,
      metrics_before: before,
      metrics_after: after,
      dedupe_key: dedupeKey,
      issue_key: `listing-create-${target}`,
      is_test: isTest,
    })).id;
  } catch (e) {
    return refuseListingCreate("decision_log_failed", base, { detail: errMsg(e) });
  }

  const bell = {
    dedupe_key: dedupeKey,
    theme: LISTING_CREATE_THEME,
    severity: "action",
    sku: code || null,
    title,
    detail,
    propose,
    payload: {
      kind: "listing_create_preview",
      decision_id: decisionId,
      dedupe_key: dedupeKey,
      product_id: productId,
      variant_id: variantId || null,
      product_code: code || null,
      group: wantGroup,
      // deno-lint-ignore no-explicit-any
      variant_ids: wantGroup ? groupVariants.map((v: any) => String(v.id)) : null,
      before,
      after,
      policy_warns: built.policyWarns,
      floor: floorView,
      can_confirm: true,
      is_test: isTest,
    },
    created_for_date: etDate,
    decision_id: decisionId,
  };
  const up = await service
    .from("brain_notifications")
    .upsert(bell, { onConflict: "dedupe_key", ignoreDuplicates: true })
    .select("id");
  if (up.error) return refuseListingCreate("bell_write_failed", base, { rows_written: 1, decision_id: decisionId, detail: up.error.message });
  let notificationId: string | null = null;
  let bellCreated = false;
  const got = Array.isArray(up.data) ? up.data : [];
  if (got.length > 0) {
    notificationId = got[0].id;
    bellCreated = true;
  } else {
    const { data: existing, error: exErr } = await service
      .from("brain_notifications")
      .select("id, decision_id")
      .eq("dedupe_key", dedupeKey)
      .maybeSingle();
    if (exErr || !existing) {
      return refuseListingCreate("bell_write_failed", base, {
        rows_written: 1,
        decision_id: decisionId,
        detail: exErr?.message ?? "bell missing after upsert",
      });
    }
    notificationId = existing.id;
    if (!existing.decision_id) {
      const { error: linkErr } = await service
        .from("brain_notifications")
        .update({ decision_id: decisionId })
        .eq("id", existing.id)
        .is("decision_id", null);
      if (linkErr) return refuseListingCreate("bell_write_failed", base, { rows_written: 1, decision_id: decisionId, detail: linkErr.message });
    } else {
      decisionId = existing.decision_id;
    }
  }
  return json({
    ok: true,
    ...base,
    notification_id: notificationId,
    decision_id: decisionId,
    bell_created: bellCreated,
    dedupe_key: dedupeKey,
    theme: LISTING_CREATE_THEME,
    lever: LISTING_CREATE_LEVER,
    before,
    after,
    backorder,
    policy: policyView,
    floor: floorView,
    is_test: isTest,
  });
}

// ---------------------------------------------------------------
// support_send (brain/12-support-drafts phase 10) — always scaffolded, runtime-gated.
// ---------------------------------------------------------------

/**
 * Capability flag mirrored from docs/plans/brain/12-support-drafts/README.md `can_send`
 * (CAPABILITY.md; phase 8 recorded false: commerce.message scope absent). An Edge function
 * cannot read the README at runtime, so this constant is the code-side copy.
 * Flip to true ONLY after the README `can_send` becomes true via a phase 8 re-check
 * (Justin adds commerce.message to the eBay app + re-consents). Never flip it from this plan.
 */
const SUPPORT_CAN_SEND = false;
const SUPPORT_SEND_ACT_TYPE = "support_send";
const SUPPORT_SEND_URL = `${EBAY_API}/commerce/message/v1/send_message`;
/** Commerce Message API messageText limit. */
const SUPPORT_MESSAGE_MAX = 2000;

/** eBay error ids only (never the response body, which may echo message text). */
async function ebayErrorIds(res: Response): Promise<string> {
  try {
    const j = await res.json();
    // deno-lint-ignore no-explicit-any
    const errs = Array.isArray((j as any)?.errors) ? (j as any).errors : [];
    // deno-lint-ignore no-explicit-any
    const ids = errs.map((e: any) => e?.errorId).filter((v: unknown) => v !== undefined && v !== null);
    return ids.length ? ` errorId ${ids.join(",")}` : "";
  } catch {
    return "";
  }
}

/**
 * Admin-only { mode: "support_send", draft_id }. Order (fail closed, nothing sent on any refusal):
 * draft approved -> SUPPORT_CAN_SEND -> conversation_id -> draft_text -> decision approved ->
 * checkActGate("support_send") (act_type_enabled.support_send + int daily_caps.support_send) ->
 * eBay user token -> exactly one POST send_message. Send failure: error written onto the draft,
 * no status change. Success: draft approved -> sent, decision approved -> acted, one brain_act_log
 * row act_type support_send status applied (ids only; never buyer or draft text).
 * Flags are NOT enabled here and no settings are seeded (owner shallow-merges later).
 */
async function handleSupportSend(
  // deno-lint-ignore no-explicit-any
  service: any,
  draftId: string,
  userId: string,
): Promise<Response> {
  const base = { mode: "support_send", draft_id: draftId };

  // 1) Draft must exist and be approved.
  const { data: draft, error: draftErr } = await service
    .from("brain_support_drafts")
    .select("id, status, conversation_id, draft_text, decision_id, notification_id")
    .eq("id", draftId)
    .maybeSingle();
  if (draftErr) return refuse("draft_lookup_failed", draftErr.message, base, 500);
  if (!draft) return refuse("draft_not_found", "That support draft no longer exists.", base, 404);
  if (draft.status !== "approved") {
    return refuse("draft_not_approved", `Only approved drafts can be sent (this one is ${draft.status}).`, base);
  }

  // 2) Capability (README can_send mirror).
  if (!SUPPORT_CAN_SEND) {
    return refuse(
      "can_send_false",
      "Sending through the eBay Message API is off (can_send = false: commerce.message scope missing). Use Copy instead.",
      base,
    );
  }

  // 3) Conversation id + text to send.
  const conversationId = typeof draft.conversation_id === "string" ? draft.conversation_id.trim() : "";
  if (!conversationId) {
    return refuse("missing_conversation_id", "This draft has no eBay conversation_id, so it can only be copied.", base);
  }
  const messageText = typeof draft.draft_text === "string" ? draft.draft_text.trim() : "";
  if (!messageText) return refuse("empty_draft_text", "The draft has no reply text to send.", base);
  if (messageText.length > SUPPORT_MESSAGE_MAX) {
    return refuse("draft_too_long", `The reply is over ${SUPPORT_MESSAGE_MAX} characters; shorten it or copy it.`, base);
  }

  // 4) Decision log — fail closed: no send that skips the decision log.
  const decisionId = typeof draft.decision_id === "string" ? draft.decision_id : "";
  if (!UUID_RE.test(decisionId)) {
    return refuse("decision_unavailable", "This draft has no decision row, so nothing was sent.", base);
  }
  const { data: dRow, error: dErr } = await service
    .from("brain_decisions")
    .select("id, status")
    .eq("id", decisionId)
    .maybeSingle();
  if (dErr) return refuse("decision_unavailable", "Could not read the draft's decision; nothing was sent.", { ...base, detail: dErr.message }, 500);
  if (!dRow || dRow.status !== "approved") {
    return refuse(
      "decision_unavailable",
      `The draft's decision is ${dRow ? dRow.status : "missing"}, not approved; nothing was sent.`,
      { ...base, decision_id: decisionId },
    );
  }

  // 5) Seatbelt gate (settings_unavailable / kill_switch_off / act_type_disabled / daily_cap_unconfigured / daily_cap_reached).
  const gate = await loadActGate(service, SUPPORT_SEND_ACT_TYPE);
  if (!gate.ok) return refuse(gate.code, gate.reason, base);
  const cap = gate.cap;

  // 6) eBay user OAuth token (same helper as confirm / undo).
  let accessToken: string;
  try {
    accessToken = await getAccessToken(createServiceClient());
  } catch (e) {
    return refuse("ebay_not_connected", "Could not get an eBay token; nothing sent.", { ...base, detail: errMsg(e), cap }, 503);
  }

  // 7) Exactly one send_message POST.
  let sendError: string | null = null;
  try {
    const res = await fetch(SUPPORT_SEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-EBAY-C-MARKETPLACE-ID": "EBAY_US",
      },
      body: JSON.stringify({ conversationId, messageText }),
    });
    if (!res.ok) sendError = `ebay_send_failed: HTTP ${res.status}${await ebayErrorIds(res)}`;
    else await res.body?.cancel();
  } catch (e) {
    sendError = `ebay_send_failed: ${errMsg(e)}`;
  }

  if (sendError) {
    // Error onto the draft only; status stays approved, decision stays approved.
    const { error: noteErr } = await service
      .from("brain_support_drafts")
      .update({ error: sendError })
      .eq("id", draftId)
      .eq("status", "approved");
    if (noteErr) console.error(LOG_PREFIX, "support_send_error_note_failed", draftId, noteErr.message);
    console.warn(LOG_PREFIX, "support_send failed", draftId, sendError);
    return refuse("send_failed", "eBay did not accept the reply; the draft is still approved.", {
      ...base,
      detail: sendError,
      decision_id: decisionId,
      cap,
    });
  }

  // 8) Sent: bookkeeping is best-effort and reported (the message already went out).
  const bookkeepingErrors: string[] = [];
  const { data: moved, error: moveErr } = await service
    .from("brain_support_drafts")
    .update({ status: "sent", status_note: "support_send", error: null })
    .eq("id", draftId)
    .eq("status", "approved")
    .select("id");
  if (moveErr) bookkeepingErrors.push(`draft_update_failed: ${moveErr.message}`);
  else if (!Array.isArray(moved) || moved.length === 0) bookkeepingErrors.push("draft_update_failed: draft left approved during send");

  let decisionStatus = "approved";
  try {
    await transitionDecision(service, decisionId, "acted", `support_send: draft ${draftId} sent`);
    decisionStatus = "acted";
  } catch (e) {
    bookkeepingErrors.push(`decision_transition_failed: ${errMsg(e)}`);
  }

  const { data: actRow, error: actErr } = await service
    .from("brain_act_log")
    .insert({
      notification_id: draft.notification_id && UUID_RE.test(String(draft.notification_id)) ? draft.notification_id : null,
      act_type: SUPPORT_SEND_ACT_TYPE,
      status: "applied",
      error: null,
      created_by: userId,
      decision_id: decisionId,
    })
    .select("id")
    .maybeSingle();
  if (actErr) bookkeepingErrors.push(`act_log_insert_failed: ${actErr.message}`);

  if (bookkeepingErrors.length) console.error(LOG_PREFIX, "support_send_bookkeeping", draftId, bookkeepingErrors.join("; "));
  console.log(LOG_PREFIX, "support_send", draftId);
  return json({
    ok: true,
    ...base,
    draft_status: moveErr || !Array.isArray(moved) || moved.length === 0 ? "approved" : "sent",
    decision_id: decisionId,
    decision_status: decisionStatus,
    act_log_id: actRow?.id ?? null,
    cap: { ...cap, used: cap.used + 1, remaining: Math.max(0, cap.remaining - 1) },
    ...(bookkeepingErrors.length ? { bookkeeping_errors: bookkeepingErrors } : {}),
  });
}

// ---------------------------------------------------------------
// brain/28-listing-creation-pipeline phase 8: listing_create_confirm / listing_create_undo (admin JWT).
// confirm { notification_id, price_cents?, category_id?, relist? }. The route runs awayGate FIRST
// (listing_create_confirm is in AWAY_PRICE_ACTS: away on -> away_mode_price_refused, unreadable ->
// away_mode_unreadable). Then, fail closed: loadActGate("listing_create") (settings readable, kill switch
// acts_enabled, act_type_enabled.listing_create exactly true, daily_caps.listing_create set and not used up),
// checkBrainPolicy (policyGuard), ebay_do_not_list === false, checkSiteBackorderGuard (relist; flagged or
// unreadable refuses), landed cost + evaluatePriceFloor (buildListingDraft; refused blocks). Then
// ebay-manage-listing create_item and create_offer ONLY. The draft stays offline: going live is its own
// confirm (listing_create_publish, phase 9). With relist: true and a v_inventory_ebay_relist_candidates row
// whose relist_action is ready_to_relist (ended listing), confirm calls relist-ebay-from-product instead,
// after the same checks (do-not-list and backorder still refuse).
// undo { act_log_id }: kill switch only (no act-type flag, no cap). ebay-manage-listing discard_draft ONLY
// (it refuses an active listing). Undo after going live is a human withdraw, never Brain.
// Both write a decision with lever relaunch (usage_class light). insertDecision proposed/approved only;
// approved -> acted after the eBay call returns; acted -> reverted only when discard_draft succeeds.
// No experiment row, no windowFor.
// ---------------------------------------------------------------

const LISTING_CREATE_CONFIRM_MODE = "listing_create_confirm";
const LISTING_CREATE_UNDO_MODE = "listing_create_undo";
const LISTING_CREATE_UNDO_ACT_TYPE = "listing_create_undo";
/** The only ebay-manage-listing actions confirm may send (create path). */
const LISTING_CREATE_CONFIRM_ACTIONS: readonly string[] = Object.freeze(["create_item", "create_offer", "create_item_group", "create_group_offer"]);
/** The only ebay-manage-listing action undo may send. */
const LISTING_CREATE_UNDO_ACTIONS: readonly string[] = Object.freeze(["discard_draft"]);
const LISTING_CREATE_RELIST_FN = "relist-ebay-from-product";
const LISTING_CREATE_RELIST_READY = "ready_to_relist";

const LISTING_CREATE_ACT_REFUSAL_CODES = {
  invalid_notification_id: "notification_id must be the listing_create preview bell uuid.",
  invalid_act_log_id: "act_log_id must be the listing_create confirm act uuid.",
  invalid_category_id: "category_id must be a numeric eBay category id when given.",
  settings_unavailable: "Brain settings could not be read, so nothing was sent to eBay (fail closed).",
  kill_switch_off: "The Brain kill switch (acts_enabled) is off, so nothing was sent to eBay.",
  bell_not_found: "No listing_create preview bell with that id.",
  bell_not_listing_create: "That bell is not an open listing_create preview that can be confirmed.",
  decision_unavailable: "The preview decision could not be read or is not approvable, so nothing was created.",
  product_lookup_failed: "Could not read the product, so nothing was created.",
  product_not_found: "No product with that id.",
  already_on_ebay: "The product already has an eBay listing or draft (ebay_status active or draft), so nothing was created.",
  variant_lookup_failed: "Could not read the product variants, so nothing was created.",
  variant_required: "The product has zero or several active variants; preview one variant first.",
  variant_not_found: "That variant does not belong to this product.",
  gallery_lookup_failed: "Could not read product_gallery_images, so nothing was created.",
  bundle_rules_lookup_failed: "Could not read inventory_bundle_rules, so nothing was created.",
  do_not_list: "ebay_do_not_list is not exactly false: this SKU is never created on eBay.",
  backorder_blocked: "site_only_backorder is set or could not be read: KK site only, nothing was created on eBay.",
  missing_landed_cost: "No landed cost (variant unit_cost_override_cents or products.unit_cost), so nothing was created.",
  floor_refused: "evaluatePriceFloor refused this price, so nothing was created.",
  draft_refused: "The eBay draft was refused (see refusals), so nothing was created.",
  category_missing: "No eBay category id (products.ebay_category_id or category_id), so nothing was created.",
  channel_qty_unavailable: "get_channel_sync_available_qty gave no positive qty, so nothing was created.",
  relist_lookup_failed: "Could not read the relist candidate, so nothing was relisted.",
  relist_not_ready: "Relist needs an ended listing whose relist_action is ready_to_relist.",
  decision_approve_failed: "The decision could not move to approved, so nothing was sent to eBay.",
  create_failed: "eBay did not finish the draft. Nothing was published. Check the SKU by hand (discard_draft removes a draft).",
  relist_failed: "relist-ebay-from-product did not relist the SKU.",
  act_not_found: "No act row with that id.",
  not_undoable: "Only an applied listing_create draft (create path) can be undone here.",
  already_undone: "That draft was already undone.",
  undo_active_listing: "The listing is active on eBay. Ending a live listing is a human step on eBay, not Brain.",
  decision_log_failed: "The undo decision could not be logged, so discard_draft was not called.",
  discard_failed: "discard_draft did not remove the draft.",
  group_refused: "The variation listing plan was refused (fewer than two variants with stock, a SKU collision, or mixed option names), so nothing was created.",
} as const;

type ListingCreateActRefusalCode = keyof typeof LISTING_CREATE_ACT_REFUSAL_CODES;

function refuseListingCreateAct(
  code: ListingCreateActRefusalCode,
  base: Record<string, unknown>,
  extra: Record<string, unknown> = {},
  status = 200,
): Response {
  return refuse(code, LISTING_CREATE_ACT_REFUSAL_CODES[code], { ...base, rows_written: 0, ...extra }, status);
}

/** ebay-manage-listing through the guarded caller, limited to one allowlist (confirm or undo). */
async function callListingCreateEbay(
  ctx: ListingCtx,
  body: Record<string, unknown>,
  allowed: readonly string[],
  // deno-lint-ignore no-explicit-any
): Promise<{ httpStatus: number; data: any; threw: string | null }> {
  return await callManageListing(ctx, body, (action: unknown) => {
    const a = String(action ?? "").trim();
    return allowed.includes(a) ? { ok: true } : { ok: false, reason: "ebay_action_not_allowed:" + a };
  });
}

/** Generic ebay-manage-listing step reader (success === true in a 2xx body). */
function readEbayStep(
  step: string,
  // deno-lint-ignore no-explicit-any
  call: { httpStatus: number; data: any; threw: string | null },
  // deno-lint-ignore no-explicit-any
): { ok: true; data: any } | { ok: false; error: string } {
  const data = call.data && typeof call.data === "object" ? call.data : null;
  const good = !call.threw && call.httpStatus >= 200 && call.httpStatus < 300 && data?.success === true;
  if (good) return { ok: true, data };
  const why = call.threw ?? ("HTTP " + call.httpStatus + " " + String(data?.error ?? data?.message ?? data?.code ?? "")).trim();
  return { ok: false, error: (step + "_failed: " + why).slice(0, 400) };
}

/** product_section_items (description / sizing / care) for the listing description. A read error gives [] (description still built). */
// deno-lint-ignore no-explicit-any
async function loadListingSections(service: any, productId: string): Promise<any[]> {
  const { data, error } = await service.from("product_section_items").select("section, content, position").eq("product_id", productId);
  if (error) {
    console.error(LOG_PREFIX, "listing_sections_read_failed", productId, error.message);
    return [];
  }
  return Array.isArray(data) ? data : [];
}

/** relist-ebay-from-product (admin JWT forwarded). Only reached for relist_action ready_to_relist. */
async function callListingCreateRelist(
  ctx: ListingCtx,
  body: { productId: string; variantId: string; quantity: number },
  // deno-lint-ignore no-explicit-any
): Promise<{ httpStatus: number; data: any; threw: string | null }> {
  try {
    const resp = await fetch(`${ctx.supabaseUrl}/functions/v1/${LISTING_CREATE_RELIST_FN}`, {
      method: "POST",
      headers: { Authorization: ctx.authHeader, apikey: ctx.supabaseAnonKey, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await resp.json().catch(() => null);
    return { httpStatus: resp.status, data, threw: null };
  } catch (e) {
    return { httpStatus: 0, data: null, threw: errMsg(e) };
  }
}

/** listing_create_confirm: re-checks every guard, then create_item + create_offer (or relist). Never publishes. */
async function handleListingCreateConfirm(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  userId: string,
  ctx: ListingCtx,
  auto?: ListingCreateAutoOpts,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: LISTING_CREATE_CONFIRM_MODE, published: false, ebay_call: false };
  const b = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const notificationId = typeof b.notification_id === "string" ? b.notification_id.trim() : "";
  if (!UUID_RE.test(notificationId)) return refuseListingCreateAct("invalid_notification_id", base, {}, 400);
  base.notification_id = notificationId;
  const wantRelist = b.relist === true;
  base.route = wantRelist ? "relist" : "create";
  const categoryRaw = b.category_id === undefined || b.category_id === null || b.category_id === "" ? "" : String(b.category_id).trim();
  if (categoryRaw && !/^[0-9]{1,12}$/.test(categoryRaw)) return refuseListingCreateAct("invalid_category_id", base, {}, 400);

  // 1) Seatbelts (plan 09): settings readable, kill switch, act_type_enabled.listing_create === true,
  //    daily_caps.listing_create configured (daily_cap_unconfigured refuses) and not reached. Unreadable refuses.
  //    brain/52: only the auto run (auto set) gates on listing_create_auto instead; the manual path is unchanged.
  const gate = auto ? await loadListingCreateAutoGate(service, 1) : await loadActGate(service, LISTING_CREATE_ACT_TYPE);
  if (!gate.ok) return refuse(gate.code, gate.reason, { ...base, rows_written: 0 });
  const cap = gate.cap;

  // 2) The preview bell and its decision (lever relaunch, approvable).
  const { data: bell, error: bellErr } = await service
    .from("brain_notifications")
    .select("id, theme, sku, acted_at, dismissed_at, decision_id, payload")
    .eq("id", notificationId)
    .maybeSingle();
  if (bellErr || !bell) return refuseListingCreateAct("bell_not_found", base, bellErr ? { detail: bellErr.message } : {});
  // deno-lint-ignore no-explicit-any
  const payload: any = bell.payload && typeof bell.payload === "object" ? bell.payload : {};
  if (bell.theme !== LISTING_CREATE_THEME || payload.kind !== "listing_create_preview" || payload.can_confirm !== true || bell.acted_at) {
    return refuseListingCreateAct("bell_not_listing_create", base);
  }
  const productId = typeof payload.product_id === "string" ? payload.product_id.trim() : "";
  if (!UUID_RE.test(productId)) return refuseListingCreateAct("bell_not_listing_create", base);
  base.product_id = productId;
  const isTest = payload.is_test === true;
  const isGroup = payload.group === true;
  base.group = isGroup;
  const decisionId = typeof bell.decision_id === "string" ? bell.decision_id : "";
  if (!UUID_RE.test(decisionId)) return refuseListingCreateAct("decision_unavailable", base);
  base.decision_id = decisionId;
  const { data: dec, error: decErr } = await service
    .from("brain_decisions")
    .select("id, status, lever")
    .eq("id", decisionId)
    .maybeSingle();
  if (decErr || !dec) return refuseListingCreateAct("decision_unavailable", base, decErr ? { detail: decErr.message } : {});
  const decStatus = String(dec.status || "");
  if (dec.lever !== LISTING_CREATE_LEVER || !isStatus(decStatus) || !decisionCanApprove(decStatus as DecisionStatus)) {
    return refuseListingCreateAct("decision_unavailable", base, { decision_status: decStatus, lever: dec.lever ?? null });
  }

  // 3) Product, one variant, gallery, virtual_bundle rules (any read error refuses).
  const { data: product, error: pErr } = await service.from("products").select("*").eq("id", productId).maybeSingle();
  if (pErr) return refuseListingCreateAct("product_lookup_failed", base, { detail: pErr.message });
  if (!product) return refuseListingCreateAct("product_not_found", base);
  const code = typeof product.code === "string" ? product.code.trim() : "";
  base.code = code || null;
  if (!wantRelist && (product.ebay_status === "active" || product.ebay_status === "draft")) {
    return refuseListingCreateAct("already_on_ebay", base, { ebay_status: product.ebay_status });
  }
  const payloadVariantId = typeof payload.variant_id === "string" ? payload.variant_id.trim() : "";
  // deno-lint-ignore no-explicit-any
  let variant: any = null;
  // Variation listing: every active variant, channel qty per variant (qty <= 0 is left out later).
  const groupWithQty: GroupVariantInput[] = [];
  if (isGroup) {
    if (wantRelist) return refuseListingCreateAct("variant_required", base, { detail: "relist is single-SKU only" });
    const { data: gvs, error: gvErr } = await service
      .from("product_variants")
      .select("id, product_id, option_name, option_value, is_active, unit_cost_override_cents, preview_image_url")
      .eq("product_id", productId);
    if (gvErr) return refuseListingCreateAct("variant_lookup_failed", base, { detail: gvErr.message });
    // deno-lint-ignore no-explicit-any
    for (const gv of (Array.isArray(gvs) ? gvs : []).filter((v: any) => v && v.is_active !== false)) {
      const gq = await service.rpc(BUNDLE_CREATE_QTY_RPC, { p_variant_id: gv.id });
      if (gq.error) return refuseListingCreateAct("channel_qty_unavailable", base, { detail: errMsg(gq.error.message ?? gq.error), variant_id: gv.id });
      const n = gq.data === null || gq.data === undefined || gq.data === "" ? NaN : Number(gq.data);
      groupWithQty.push({ ...gv, qty: Number.isFinite(n) ? Math.trunc(n) : 0 });
    }
  }
  const groupValues: string[] | null = isGroup
    ? groupWithQty.filter((v) => (v.qty ?? 0) > 0).map((v) => String(v.option_value ?? ""))
    : null;
  if (isGroup) {
    variant = pickFloorVariant(product, groupWithQty);
    if (!variant) return refuseListingCreateAct("variant_required", base, { active_variants: 0 });
  } else if (payloadVariantId) {
    const { data: v, error: vErr } = await service
      .from("product_variants")
      .select("id, product_id, is_active, unit_cost_override_cents")
      .eq("id", payloadVariantId)
      .maybeSingle();
    if (vErr) return refuseListingCreateAct("variant_lookup_failed", base, { detail: vErr.message });
    if (!v || v.product_id !== productId) return refuseListingCreateAct("variant_not_found", base);
    variant = v;
  } else {
    const { data: vs, error: vsErr } = await service
      .from("product_variants")
      .select("id, product_id, is_active, unit_cost_override_cents")
      .eq("product_id", productId);
    if (vsErr) return refuseListingCreateAct("variant_lookup_failed", base, { detail: vsErr.message });
    // deno-lint-ignore no-explicit-any
    const live = (Array.isArray(vs) ? vs : []).filter((v: any) => v && v.is_active !== false);
    if (live.length !== 1) return refuseListingCreateAct("variant_required", base, { active_variants: live.length });
    variant = live[0];
  }
  const variantId = String(variant.id);
  base.variant_id = variantId;
  let variantColor: string | null = null;
  {
    const vc = await service.from("product_variants").select("option_name, option_value").eq("id", variantId).maybeSingle();
    if (!vc.error && vc.data && /colou?r/i.test(String(vc.data.option_name ?? "Color"))) variantColor = String(vc.data.option_value ?? "") || null;
  }
  const g = await service.from("product_gallery_images").select("url, position, is_active, variant_id").eq("product_id", productId);
  if (g.error) return refuseListingCreateAct("gallery_lookup_failed", base, { detail: g.error.message });
  const gallery = Array.isArray(g.data) ? g.data : [];
  const listingSections = await loadListingSections(service, productId);
  const r = await service
    .from("inventory_bundle_rules")
    .select("bundle_variant_id, component_variant_id, component_qty, rule_type, is_active")
    .eq("bundle_variant_id", variantId)
    .eq("rule_type", "virtual_bundle");
  if (r.error) return refuseListingCreateAct("bundle_rules_lookup_failed", base, { detail: r.error.message });
  const bundleRules = Array.isArray(r.data) ? r.data : [];

  // 4) Policy guard (checkBrainPolicy, channel ebay). A block refuses with zero eBay calls.
  const policy = await policyGuard(service, {
    mode: LISTING_CREATE_CONFIRM_MODE,
    actType: LISTING_CREATE_ACT_TYPE,
    productIds: [productId],
    sku: code || null,
    isTest,
  }, base);
  if (policy.refusal) return policy.refusal;

  // 5) Do-not-list: clear only when ebay_do_not_list === false (true, null, or missing refuses).
  if (product.ebay_do_not_list !== false) return refuseListingCreateAct("do_not_list", base);

  // 6) Site backorder guard (action relist). Flagged or unreadable refuses.
  let backorderBlocked = true;
  let backorder: Record<string, unknown>;
  try {
    const bo = await checkSiteBackorderGuard(service, { productId, action: "relist" });
    backorderBlocked = !(bo.allowed === true && bo.flag === "clear");
    backorder = { allowed: bo.allowed, flag: bo.flag, reason: bo.reason };
  } catch (e) {
    backorderBlocked = true;
    backorder = { allowed: false, flag: "unreadable", reason: "refuse_relist_flag_unreadable", detail: errMsg(e) };
  }
  if (backorderBlocked) return refuseListingCreateAct("backorder_blocked", base, { backorder });

  // 7) Landed cost + evaluatePriceFloor (inside the pure builder). A refused floor blocks.
  const previewAfter = payload.after && typeof payload.after === "object" ? payload.after : {};
  const previewPriceCents = typeof previewAfter.price === "number" && Number.isFinite(previewAfter.price)
    ? Math.round(previewAfter.price * 100)
    : null;
  const priceCents = asInt(b.price_cents) ?? previewPriceCents ?? asInt(product.ebay_price_cents);
  const adPctRaw = b.ad_pct ?? product.ebay_ad_rate_pct;
  const adPct = adPctRaw === null || adPctRaw === undefined || adPctRaw === "" ? null : Number(adPctRaw);
  const floorLoad = await loadConservativeFloor(service, product);
  const built = buildListingDraft({
    product: withAutofill(product, auto?.autofill),
    variant,
    gallery,
    bundleRules,
    sections: listingSections,
    variationValues: groupValues,
    priceCents,
    adRate: adPct !== null && Number.isFinite(adPct) ? adPct / 100 : null,
    landed: floorLoad.landedUsd,
    label: floorLoad.labelUsd,
    standardEnvelope: floorLoad.standardEnvelope ?? null,
    envelopePaidUsd: floorLoad.envelopePaidUsd ?? null,
    policy: policy.result,
    backorderBlocked,
  });
  // brain/64 phase 8: new listing title starts from the family pattern + this product's facts (no context = product name).
  applyFamilyCreateTitle(built, {
    product,
    ctx: await loadFamilyCreateContext(service, { sku: String(product.code ?? ""), name: product.name ?? null, today: easternDateKey(new Date()) }),
    variation_values: groupValues,
  });
  const floorView = built.floor
    ? { reason: built.floor.reason, price: built.floor.price, profit: built.floor.profit, refused: built.floor.refused, flags: built.floor.flags }
    : null;
  if (built.refused || !built.draft) {
    const draftCode: ListingCreateActRefusalCode = built.refusals.includes("missing_landed_cost")
      ? "missing_landed_cost"
      : built.refusals.includes("do_not_list")
      ? "do_not_list"
      : built.refusals.includes("backorder_blocked")
      ? "backorder_blocked"
      : built.refusals.includes("floor_refused")
      ? "floor_refused"
      : "draft_refused";
    return refuseListingCreateAct(draftCode, base, { refusals: built.refusals, floor: floorView });
  }
  const d = built.draft;
  const offerPriceCents = Math.round(d.price * 100);

  // 8) Channel qty for the one variant (null, error, or <= 0 refuses). Variation listing: plan the group
  //    (variants with qty > 0 only, at least two, SKU <code>-<COLOR6>, group key <code>-GROUP).
  let groupPlan: GroupPlan | null = null;
  let qty = 0;
  if (isGroup) {
    groupPlan = planGroupVariants(d.code, groupWithQty, gallery);
    if (!groupPlan.ok) {
      return refuseListingCreateAct("group_refused", base, {
        refusal: groupPlan.refusal,
        excluded: groupPlan.excluded,
        included: groupPlan.included.map((r) => r.sku),
      });
    }
    qty = groupPlan.included.reduce((a, r) => a + r.qty, 0);
  } else {
  const q = await service.rpc(BUNDLE_CREATE_QTY_RPC, { p_variant_id: variantId });
  const qtyNum = q.error || q.data === null || q.data === undefined || q.data === "" ? NaN : Number(q.data);
  qty = Number.isFinite(qtyNum) ? Math.trunc(qtyNum) : 0;
  if (qty <= 0) {
    return refuseListingCreateAct("channel_qty_unavailable", base, { detail: q.error ? errMsg(q.error.message ?? q.error) : String(q.data) });
  }
  }

  // 9) Route checks: relist needs ready_to_relist; create needs a category id.
  let categoryId = "";
  if (wantRelist) {
    const rc = await service
      .from("v_inventory_ebay_relist_candidates")
      .select("variant_id, product_id, relist_action, available_qty")
      .eq("product_id", productId)
      .eq("variant_id", variantId)
      .maybeSingle();
    if (rc.error) return refuseListingCreateAct("relist_lookup_failed", base, { detail: rc.error.message });
    if (!rc.data || rc.data.relist_action !== LISTING_CREATE_RELIST_READY) {
      return refuseListingCreateAct("relist_not_ready", base, { relist_action: rc.data?.relist_action ?? null });
    }
  } else {
    categoryId = categoryRaw || (product.ebay_category_id != null ? String(product.ebay_category_id).trim() : "");
    if (!categoryId) return refuseListingCreateAct("category_missing", base);
  }

  // 10) Approve the decision (Justin's tap), then the eBay calls.
  if (decStatus !== "approved") {
    try {
      await transitionDecision(service, decisionId, "approved", `listing_create_confirm by ${userId}`);
    } catch (e) {
      return refuseListingCreateAct("decision_approve_failed", base, { detail: errMsg(e) });
    }
  }

  const stepsDone: string[] = [];
  let offerId: string | null = null;
  let listingId: string | null = null;
  let failure: string | null = null;
  let groupOfferIds: string[] = [];
  if (wantRelist) {
    const rl = await callListingCreateRelist(ctx, { productId, variantId, quantity: qty });
    const st = rl.data && typeof rl.data === "object" ? String(rl.data.status ?? "") : "";
    if (!rl.threw && rl.httpStatus >= 200 && rl.httpStatus < 300 && st === "success") {
      stepsDone.push("relist");
      listingId = typeof rl.data.listingId === "string" ? rl.data.listingId : null;
    } else if (st === "dry_run") {
      failure = "dry_run: relist-ebay-from-product returned dry_run (live relist disabled)";
    } else {
      failure = ("relist_failed: " + (rl.threw ?? `HTTP ${rl.httpStatus} ${st} ${String(rl.data?.message ?? "")}`)).slice(0, 400);
    }
  } else if (isGroup && groupPlan) {
    // Variation listing: one inventory item per variant (aspect Color = value, its own photos), the group
    // (variesBy Color, description, product photos), then one offer per variant SKU. Still offline.
    const gp = groupPlan;
    const skus = gp.included.map((r) => r.sku);
    for (const row of gp.included) {
      if (failure) break;
      const vImages = row.images.length ? [...row.images] : [...d.images];
      const itemCall = await callListingCreateEbay(ctx, {
        action: "create_item",
        sku: row.sku,
        product: {
          title: d.title,
          description: d.description,
          imageUrls: vImages,
          condition: "NEW",
          quantity: row.qty,
          aspects: { ...buildListingAspects(product, listingSections, null), ...autofillAspects(auto?.autofill), [gp.aspect]: [row.value] },
        },
        ...autoPackageWeight(auto),
      }, LISTING_CREATE_CONFIRM_ACTIONS);
      const r1 = readEbayStep("create_item", itemCall);
      if (!r1.ok) failure = r1.error;
      else stepsDone.push("create_item:" + row.sku);
    }
    if (!failure) {
      // Color on the group body conflicts with variesBy Color; children carry Color per variant.
      const groupAspects = { ...buildListingAspects(product, listingSections, null) };
      if (String(gp.aspect || "").toLowerCase() === "color") delete groupAspects.Color;
      const groupCall = await callListingCreateEbay(ctx, {
        action: "create_item_group",
        inventoryItemGroupKey: gp.group_key,
        title: d.title,
        description: d.description,
        imageUrls: [...d.images],
        aspects: groupAspects,
        variantSKUs: skus,
        variesBy: { aspectsImageVariesBy: [gp.aspect], specifications: [{ name: gp.aspect, values: gp.included.map((r) => r.value) }] },
        baseProductCode: d.code,
      }, LISTING_CREATE_CONFIRM_ACTIONS);
      const r2 = readEbayStep("create_item_group", groupCall);
      if (!r2.ok) failure = r2.error;
      else stepsDone.push("create_item_group");
    }
    if (!failure) {
      const offerCall = await callListingCreateEbay(ctx, {
        action: "create_group_offer",
        inventoryItemGroupKey: gp.group_key,
        categoryId,
        priceCents: offerPriceCents,
        variantSKUs: skus,
        variantQuantities: Object.fromEntries(gp.included.map((r) => [r.sku, r.qty])),
        baseProductCode: d.code,
      }, LISTING_CREATE_CONFIRM_ACTIONS);
      const r3 = readEbayStep("create_group_offer", offerCall);
      if (!r3.ok) failure = r3.error;
      else {
        groupOfferIds = Array.isArray(r3.data?.offerIds) ? r3.data.offerIds.map((x: unknown) => String(x)) : [];
        offerId = groupOfferIds[0] ?? null;
        if (groupOfferIds.length !== gp.included.length) {
          failure = "create_group_offer_failed: " + groupOfferIds.length + " offers for " + gp.included.length + " variants";
        } else stepsDone.push("create_group_offer");
      }
    }
  } else {
    const product_: Record<string, unknown> = {
      title: d.title,
      imageUrls: [...d.images],
      condition: "NEW",
      quantity: qty,
      aspects: { ...buildListingAspects(product, listingSections, variantColor), ...autofillAspects(auto?.autofill) },
    };
    if (d.description) product_.description = d.description;
    const itemCall = await callListingCreateEbay(ctx, { action: "create_item", sku: d.code, product: product_, ...autoPackageWeight(auto) }, LISTING_CREATE_CONFIRM_ACTIONS);
    const itemRes = readStepResult("create_item", itemCall);
    if (!itemRes.ok) failure = itemRes.error;
    else stepsDone.push("create_item");
    if (!failure) {
      const offerCall = await callListingCreateEbay(ctx, {
        action: "create_offer",
        sku: d.code,
        categoryId,
        priceCents: offerPriceCents,
        quantity: qty,
      }, LISTING_CREATE_CONFIRM_ACTIONS);
      const offerRes = readStepResult("create_offer", offerCall);
      if (!offerRes.ok) failure = offerRes.error;
      else {
        stepsDone.push("create_offer");
        offerId = offerRes.offerId;
      }
    }
  }
  base.ebay_call = true;

  const afterText = {
    route: wantRelist ? "relist" : isGroup ? "create_group" : "create",
    sku: d.code,
    price_cents: offerPriceCents,
    ...(groupPlan
      ? {
        group_key: groupPlan.group_key,
        group_aspect: groupPlan.aspect,
        variants: groupPlan.included.map((r) => ({ variant_id: r.variant_id, value: r.value, sku: r.sku, qty: r.qty, images: r.images.length })),
        excluded: groupPlan.excluded,
        offer_ids: groupOfferIds,
      }
      : {}),
    qty,
    category_id: categoryId || null,
    offer_id: offerId,
    listing_id: listingId,
    steps_done: stepsDone,
    published: false,
    undo: wantRelist ? "human (relisted listing is live)" : "listing_create_undo (discard_draft)",
  };
  const ids = { decision_id: decisionId, sku: d.code, product_id: productId, variant_id: variantId, lever: LISTING_CREATE_LEVER };

  if (failure) {
    const { error: logErr } = await service.from("brain_act_log").insert({
      notification_id: notificationId,
      act_type: LISTING_CREATE_ACT_TYPE,
      product_id: productId,
      variant_id: variantId,
      sku: d.code,
      lever: LISTING_CREATE_LEVER,
      before_qty: 0,
      after_qty: 0,
      before_text: JSON.stringify({ ebay_status: product.ebay_status ?? null }),
      after_text: JSON.stringify(afterText),
      status: "failed",
      error: failure.slice(0, 500),
      created_by: userId,
      decision_id: decisionId,
    });
    if (logErr) console.error(LOG_PREFIX, "listing_create_failed_row_insert_failed", logErr.message);
    const killSwitchTripped = await tripAfterWriteFailures(service, LISTING_CREATE_CONFIRM_MODE, isLoggedRealWriteFailure(!logErr, failure));
    let decisionTransitionError: string | null = null;
    try {
      await transitionDecision(service, decisionId, "failed", failure.slice(0, 2000));
    } catch (e) {
      decisionTransitionError = errMsg(e);
    }
    return refuseListingCreateAct(wantRelist ? "relist_failed" : "create_failed", base, {
      ...ids,
      detail: failure,
      steps_done: stepsDone,
      offer_id: offerId,
      act_logged: !logErr,
      kill_switch_tripped: killSwitchTripped,
      cap,
      ...(decisionTransitionError ? { decision_transition_error: decisionTransitionError } : {}),
    });
  }

  // Draft created (or relisted). Bookkeeping is best-effort and reported.
  const bookkeepingErrors: string[] = [];
  const { data: applied, error: appliedErr } = await service
    .from("brain_act_log")
    .insert({
      notification_id: notificationId,
      act_type: LISTING_CREATE_ACT_TYPE,
      product_id: productId,
      variant_id: variantId,
      sku: d.code,
      lever: LISTING_CREATE_LEVER,
      before_qty: 0,
      after_qty: qty,
      before_text: JSON.stringify({ ebay_status: product.ebay_status ?? null }),
      after_text: JSON.stringify(afterText),
      status: "applied",
      created_by: userId,
      decision_id: decisionId,
    })
    .select("id")
    .maybeSingle();
  if (appliedErr) bookkeepingErrors.push(`act_log_insert_failed: ${appliedErr.message}`);
  const actLogId: string | null = applied?.id ?? null;
  const { error: bellActErr } = await service
    .from("brain_notifications")
    .update({ acted_at: new Date().toISOString() })
    .eq("id", notificationId)
    .is("acted_at", null);
  if (bellActErr) bookkeepingErrors.push(`bell_acted_failed: ${bellActErr.message}`);
  let decisionStatus = "approved";
  try {
    await transitionDecision(service, decisionId, "acted", `listing_create_confirm: ${afterText.route} ${d.code} (${stepsDone.join(" + ")}); not published`, {
      metrics_after: { ...afterText, act_log_id: actLogId, floor: floorView },
    });
    decisionStatus = "acted";
  } catch (e) {
    bookkeepingErrors.push(`decision_transition_failed: ${errMsg(e)}`);
  }
  if (bookkeepingErrors.length) console.error(LOG_PREFIX, "listing_create_bookkeeping", notificationId, bookkeepingErrors.join("; "));
  console.log(LOG_PREFIX, LISTING_CREATE_CONFIRM_MODE, afterText.route, d.code, offerPriceCents, qty);
  return json({
    ok: true,
    ...base,
    ...ids,
    steps_done: stepsDone,
    offer_id: offerId,
    listing_id: listingId,
    act_log_id: actLogId,
    decision_status: decisionStatus,
    price_cents: offerPriceCents,
    qty,
    floor: floorView,
    backorder,
    is_test: isTest,
    cap: { ...cap, used: cap.used + 1, remaining: Math.max(0, cap.remaining - 1) },
    ...(bookkeepingErrors.length ? { bookkeeping_errors: bookkeepingErrors } : {}),
  });
}

/** listing_create_undo: kill switch only, then discard_draft only. Refuses an active listing. */
async function handleListingCreateUndo(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  userId: string,
  ctx: ListingCtx,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: LISTING_CREATE_UNDO_MODE, ebay_call: false };
  const actLogId = typeof body?.act_log_id === "string" ? body.act_log_id.trim() : "";
  if (!UUID_RE.test(actLogId)) return refuseListingCreateAct("invalid_act_log_id", base, {}, 400);
  base.act_log_id = actLogId;

  // 1) Kill switch only (acts_enabled). Unreadable settings refuse. No act-type flag, no cap.
  const state = await loadGovernorState(service, new Date());
  if (!state.settingsReadable || !state.settings) {
    return refuseListingCreateAct("settings_unavailable", base, state.error ? { detail: state.error } : {});
  }
  if (state.settings.acts_enabled !== true) return refuseListingCreateAct("kill_switch_off", base);

  // 2) The applied confirm row (create path only; a relist is live and is a human withdraw).
  const { data: act, error: actErr } = await service
    .from("brain_act_log")
    .select("id, notification_id, act_type, product_id, variant_id, sku, status, undo_of, decision_id, after_text")
    .eq("id", actLogId)
    .maybeSingle();
  if (actErr || !act) return refuseListingCreateAct("act_not_found", base, actErr ? { detail: actErr.message } : {});
  if (act.act_type !== LISTING_CREATE_ACT_TYPE || act.undo_of) return refuseListingCreateAct("not_undoable", base, { act_type: act.act_type });
  if (act.status === "undone") return refuseListingCreateAct("already_undone", base);
  if (act.status !== "applied") return refuseListingCreateAct("not_undoable", base, { status: act.status });
  // deno-lint-ignore no-explicit-any
  let after: any = {};
  try {
    after = typeof act.after_text === "string" ? JSON.parse(act.after_text) : {};
  } catch {
    after = {};
  }
  if (after?.route !== "create" && after?.route !== "create_group") return refuseListingCreateAct("not_undoable", base, { route: after?.route ?? null });
  const sku = String(act.sku || "").trim();
  const productId = String(act.product_id || "");
  if (!sku || !UUID_RE.test(productId)) return refuseListingCreateAct("not_undoable", base);
  base.sku = sku;
  const { data: priorUndos, error: priorErr } = await service
    .from("brain_act_log")
    .select("id")
    .eq("undo_of", actLogId)
    .eq("status", "applied")
    .limit(1);
  if (priorErr) return refuseListingCreateAct("act_not_found", base, { detail: priorErr.message });
  if (priorUndos && priorUndos.length) return refuseListingCreateAct("already_undone", base);

  // 3) The product must not be active (discard_draft refuses it too; a live listing is a human withdraw).
  const { data: product, error: pErr } = await service
    .from("products")
    .select("id, code, ebay_status, ebay_offer_id")
    .eq("id", productId)
    .maybeSingle();
  if (pErr) return refuseListingCreateAct("product_lookup_failed", base, { detail: pErr.message });
  if (!product) return refuseListingCreateAct("product_not_found", base);
  if (product.ebay_status === "active") return refuseListingCreateAct("undo_active_listing", base);
  const productCode = typeof product.code === "string" && product.code.trim() ? product.code.trim() : sku;
  const offerId = typeof after.offer_id === "string" && after.offer_id ? after.offer_id : (typeof product.ebay_offer_id === "string" ? product.ebay_offer_id : "");

  // 4) Undo decision BEFORE the call (approved, lever relaunch). A failed decision write calls nothing.
  let undoDecisionId: string;
  try {
    undoDecisionId = (await insertDecision(service, {
      actor: "safe-act",
      lever: LISTING_CREATE_LEVER,
      usage_class: "light",
      status: "approved",
      sku,
      platform: "ebay",
      proposal: `Undo eBay draft ${sku} (discard_draft)`,
      rationale: `listing_create_undo by ${userId}; original decision ${act.decision_id ?? "none"}, act ${actLogId}`,
      metrics_before: { ebay_status: product.ebay_status ?? null, offer_id: offerId || null, undo_of: actLogId },
      notification_id: act.notification_id ?? null,
    })).id;
  } catch (e) {
    return refuseListingCreateAct("decision_log_failed", base, { detail: errMsg(e) });
  }

  // 5) discard_draft only.
  const call = await callListingCreateEbay(ctx, {
    action: "discard_draft",
    productCode,
    sku,
    ...(offerId ? { offerId } : {}),
    ...(after?.route === "create_group" && typeof after.group_key === "string" && after.group_key ? { inventoryItemGroupKey: after.group_key } : {}),
  }, LISTING_CREATE_UNDO_ACTIONS);
  base.ebay_call = true;
  const data = call.data && typeof call.data === "object" ? call.data : null;
  const discarded = !call.threw && call.httpStatus >= 200 && call.httpStatus < 300 && data?.success === true;
  const discardError = discarded ? null : ("discard_draft_failed: " + (call.threw ?? `HTTP ${call.httpStatus} ${String(data?.error ?? "")}`)).slice(0, 400);

  const { data: undoRow, error: undoLogErr } = await service
    .from("brain_act_log")
    .insert({
      notification_id: act.notification_id ?? null,
      act_type: LISTING_CREATE_UNDO_ACT_TYPE,
      product_id: productId,
      variant_id: act.variant_id ?? null,
      sku,
      lever: LISTING_CREATE_LEVER,
      status: discarded ? "applied" : "failed",
      undo_of: actLogId,
      error: discardError,
      created_by: userId,
      decision_id: undoDecisionId,
    })
    .select("id")
    .maybeSingle();
  if (undoLogErr) console.error(LOG_PREFIX, "listing_create_undo_log_insert_failed", actLogId, undoLogErr.message);
  const killSwitchTripped = discarded ? false : await tripAfterWriteFailures(service, LISTING_CREATE_UNDO_MODE, isLoggedRealWriteFailure(!undoLogErr, discardError));

  let undoDecisionStatus: string | null = null;
  try {
    await transitionDecision(service, undoDecisionId, discarded ? "acted" : "failed", discarded ? `discard_draft removed ${sku}` : String(discardError));
    undoDecisionStatus = discarded ? "acted" : "failed";
  } catch (e) {
    console.error(LOG_PREFIX, "listing_create_undo_decision_settle_failed", undoDecisionId, errMsg(e));
  }
  if (!discarded) {
    return refuseListingCreateAct("discard_failed", base, {
      detail: discardError,
      undo_log_id: undoRow?.id ?? null,
      logged: !undoLogErr,
      decision_id: undoDecisionId,
      decision_status: undoDecisionStatus,
      kill_switch_tripped: killSwitchTripped,
    });
  }

  // 6) Draft gone: original row -> undone; original decision acted -> reverted (only when it is acted).
  const { data: marked, error: markErr } = await service
    .from("brain_act_log")
    .update({ status: "undone" })
    .eq("id", actLogId)
    .eq("status", "applied")
    .select("id");
  if (markErr) console.error(LOG_PREFIX, "listing_create_undo_mark_failed", actLogId, markErr.message);
  const originalMarked = !markErr && Array.isArray(marked) && marked.length > 0;
  let originalStatus: string | null = null;
  let originalError: string | null = null;
  if (act.decision_id && UUID_RE.test(String(act.decision_id))) {
    try {
      const { data: od, error: odErr } = await service.from("brain_decisions").select("id, status").eq("id", act.decision_id).maybeSingle();
      if (odErr) throw new Error(odErr.message);
      originalStatus = od ? String(od.status || "") : null;
      if (originalStatus === "acted") {
        await transitionDecision(service, act.decision_id, "reverted", `listing_create_undo: discard_draft removed ${sku} (act ${actLogId})`);
        originalStatus = "reverted";
      }
    } catch (e) {
      originalError = errMsg(e);
    }
  }
  console.log(`${LOG_PREFIX} ${LISTING_CREATE_UNDO_MODE} ${actLogId} ${sku}`);
  return json({
    ok: true,
    ...base,
    undo_log_id: undoRow?.id ?? null,
    logged: !undoLogErr,
    original_marked_undone: originalMarked,
    decision_id: undoDecisionId,
    decision_status: undoDecisionStatus,
    original_decision_id: act.decision_id ?? null,
    original_decision_status: originalStatus,
    original_decision_error: originalError,
    lever: LISTING_CREATE_LEVER,
  });
}

// ---------------------------------------------------------------------------
// brain/28-listing-creation-pipeline phase 9: listing_create_publish { act_log_id } (admin JWT).
// The route runs awayGate FIRST (listing_create_publish is in AWAY_PRICE_ACTS since phase 8: away on ->
// away_mode_price_refused, unreadable -> away_mode_unreadable). Then, fail closed: loadActGate("listing_create")
// (settings readable, kill switch, act_type_enabled.listing_create exactly true, daily_caps.listing_create set
// and not used up; publish counts against the same cap as confirm). The applied confirm row (create path,
// offer id stored, not undone, not already published). The guard again: checkBrainPolicy, ebay_do_not_list
// === false, checkSiteBackorderGuard (relist; flagged or unreadable refuses), landed cost + evaluatePriceFloor
// (buildListingDraft at the confirm price), channel qty > 0. One approved decision (lever relaunch, usage_class
// light) BEFORE the call, then ebay-manage-listing publish ONLY on the stored offer. Never withdraw, never
// delete_item, never end. Undo after publish is a human withdraw on eBay (the decision note says so).
// No experiment row, no windowFor.
// ---------------------------------------------------------------------------

const LISTING_CREATE_PUBLISH_MODE = "listing_create_publish";
/** The only ebay-manage-listing action publish may send. */
const LISTING_CREATE_PUBLISH_ACTIONS: readonly string[] = Object.freeze(["update_item", "publish", "publish_group"]);
const LISTING_CREATE_PUBLISH_UNDO_NOTE =
  "Undo after publish is a human withdraw on eBay (End listing). Brain never calls withdraw, delete_item or end.";

const LISTING_CREATE_PUBLISH_REFUSAL_CODES = {
  invalid_act_log_id: "act_log_id must be the applied listing_create confirm act uuid.",
  act_not_found: "No act row with that id.",
  not_publishable: "Only an applied listing_create draft (create path, offer id stored) can be published here.",
  offer_missing: "The confirm row has no offer id, so nothing was published.",
  already_published: "That draft was already published (or the product is active on eBay).",
  product_lookup_failed: "Could not read the product, so nothing was published.",
  product_not_found: "No product with that id.",
  variant_lookup_failed: "Could not read the variant, so nothing was published.",
  gallery_lookup_failed: "Could not read product_gallery_images, so nothing was published.",
  bundle_rules_lookup_failed: "Could not read inventory_bundle_rules, so nothing was published.",
  do_not_list: "ebay_do_not_list is not exactly false: this SKU is never published on eBay.",
  backorder_blocked: "site_only_backorder is set or could not be read: KK site only, nothing was published.",
  missing_landed_cost: "No landed cost (variant unit_cost_override_cents or products.unit_cost), so nothing was published.",
  floor_refused: "evaluatePriceFloor refused this price, so nothing was published.",
  draft_refused: "The draft no longer passes its checks (see refusals), so nothing was published.",
  channel_qty_unavailable: "get_channel_sync_available_qty gave no positive qty, so nothing was published.",
  decision_log_failed: "The publish decision could not be logged, so publish was not called.",
  publish_failed: "eBay did not publish the offer. The draft stays offline; check it by hand.",
} as const;

type ListingCreatePublishRefusalCode = keyof typeof LISTING_CREATE_PUBLISH_REFUSAL_CODES;

function refuseListingCreatePublish(
  code: ListingCreatePublishRefusalCode,
  base: Record<string, unknown>,
  extra: Record<string, unknown> = {},
  status = 200,
): Response {
  return refuse(code, LISTING_CREATE_PUBLISH_REFUSAL_CODES[code], { ...base, rows_written: 0, ...extra }, status);
}

/** listing_create_publish: act flag exactly true, guard re-checked, then publish on the confirm row's offer. Never withdraws. */
async function handleListingCreatePublish(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  userId: string,
  ctx: ListingCtx,
  auto?: ListingCreateAutoOpts,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: LISTING_CREATE_PUBLISH_MODE, published: false, ebay_call: false, undo: LISTING_CREATE_PUBLISH_UNDO_NOTE };
  const actLogId = typeof body?.act_log_id === "string" ? body.act_log_id.trim() : "";
  if (!UUID_RE.test(actLogId)) return refuseListingCreatePublish("invalid_act_log_id", base, {}, 400);
  base.act_log_id = actLogId;

  // 1) Seatbelts (plan 09): settings readable, kill switch, act_type_enabled.listing_create === true
  //    (anything else refuses), daily_caps.listing_create configured and not reached. Unreadable refuses.
  //    brain/52: only the auto run (auto set) gates on listing_create_auto instead; the manual path is unchanged.
  const gate = auto ? await loadListingCreateAutoGate(service, 1) : await loadActGate(service, LISTING_CREATE_ACT_TYPE);
  if (!gate.ok) return refuse(gate.code, gate.reason, { ...base, rows_written: 0 });
  const cap = gate.cap;

  // 2) The applied confirm row: create path, offer id stored, not undone.
  const { data: act, error: actErr } = await service
    .from("brain_act_log")
    .select("id, notification_id, act_type, product_id, variant_id, sku, status, undo_of, decision_id, after_text")
    .eq("id", actLogId)
    .maybeSingle();
  if (actErr || !act) return refuseListingCreatePublish("act_not_found", base, actErr ? { detail: actErr.message } : {});
  if (act.act_type !== LISTING_CREATE_ACT_TYPE || act.undo_of || act.status !== "applied") {
    return refuseListingCreatePublish("not_publishable", base, { act_type: act.act_type, status: act.status });
  }
  // deno-lint-ignore no-explicit-any
  let after: any = {};
  try {
    after = typeof act.after_text === "string" ? JSON.parse(act.after_text) : {};
  } catch {
    after = {};
  }
  const isGroup = after?.route === "create_group";
  if (after?.route !== "create" && !isGroup) return refuseListingCreatePublish("not_publishable", base, { route: after?.route ?? null });
  const groupKey = isGroup && typeof after.group_key === "string" ? after.group_key.trim() : "";
  // deno-lint-ignore no-explicit-any
  const groupRows: any[] = isGroup && Array.isArray(after.variants) ? after.variants : [];
  if (isGroup && (!groupKey || groupRows.length < GROUP_MIN_VARIANTS)) {
    return refuseListingCreatePublish("offer_missing", base, { detail: "variation group key or variants missing" });
  }
  base.group = isGroup;
  const offerId = typeof after.offer_id === "string" ? after.offer_id.trim() : "";
  if (!offerId) return refuseListingCreatePublish("offer_missing", base);
  const sku = String(act.sku || "").trim();
  const productId = String(act.product_id || "");
  const variantId = String(act.variant_id || "");
  if (!sku || !UUID_RE.test(productId) || !UUID_RE.test(variantId)) return refuseListingCreatePublish("not_publishable", base);
  base.sku = sku;
  base.offer_id = offerId;
  const { data: priorPubs, error: priorErr } = await service
    .from("brain_act_log")
    .select("id")
    .eq("act_type", LISTING_CREATE_ACT_TYPE)
    .eq("product_id", productId)
    .eq("status", "applied")
    .ilike("after_text", '%"route":"publish"%')
    .limit(1);
  if (priorErr) return refuseListingCreatePublish("act_not_found", base, { detail: priorErr.message });
  if (priorPubs && priorPubs.length) return refuseListingCreatePublish("already_published", base);

  // 3) Product, variant, gallery, virtual_bundle rules (any read error refuses).
  const { data: product, error: pErr } = await service.from("products").select("*").eq("id", productId).maybeSingle();
  if (pErr) return refuseListingCreatePublish("product_lookup_failed", base, { detail: pErr.message });
  if (!product) return refuseListingCreatePublish("product_not_found", base);
  if (product.ebay_status === "active") return refuseListingCreatePublish("already_published", base, { ebay_status: product.ebay_status });
  const { data: variant, error: vErr } = await service
    .from("product_variants")
    .select("id, product_id, is_active, unit_cost_override_cents")
    .eq("id", variantId)
    .maybeSingle();
  if (vErr || !variant || variant.product_id !== productId) {
    return refuseListingCreatePublish("variant_lookup_failed", base, vErr ? { detail: vErr.message } : {});
  }
  const g = await service.from("product_gallery_images").select("url, position, is_active").eq("product_id", productId);
  if (g.error) return refuseListingCreatePublish("gallery_lookup_failed", base, { detail: g.error.message });
  const gallery = Array.isArray(g.data) ? g.data : [];
  const listingSections = await loadListingSections(service, productId);
  const groupValues: string[] | null = isGroup ? groupRows.map((r) => String(r.value ?? "")) : null;
  const r = await service
    .from("inventory_bundle_rules")
    .select("bundle_variant_id, component_variant_id, component_qty, rule_type, is_active")
    .eq("bundle_variant_id", variantId)
    .eq("rule_type", "virtual_bundle");
  if (r.error) return refuseListingCreatePublish("bundle_rules_lookup_failed", base, { detail: r.error.message });
  const bundleRules = Array.isArray(r.data) ? r.data : [];

  // 4) The guard again. Policy (checkBrainPolicy, channel ebay): a block refuses with zero eBay calls.
  const policy = await policyGuard(service, {
    mode: LISTING_CREATE_PUBLISH_MODE,
    actType: LISTING_CREATE_ACT_TYPE,
    productIds: [productId],
    sku,
    isTest: false,
  }, base);
  if (policy.refusal) return policy.refusal;

  // 5) Do-not-list: clear only when ebay_do_not_list === false.
  if (product.ebay_do_not_list !== false) return refuseListingCreatePublish("do_not_list", base);

  // 6) Site backorder guard (action relist). Flagged or unreadable refuses.
  let backorderBlocked = true;
  let backorder: Record<string, unknown>;
  try {
    const bo = await checkSiteBackorderGuard(service, { productId, action: "relist" });
    backorderBlocked = !(bo.allowed === true && bo.flag === "clear");
    backorder = { allowed: bo.allowed, flag: bo.flag, reason: bo.reason };
  } catch (e) {
    backorderBlocked = true;
    backorder = { allowed: false, flag: "unreadable", reason: "refuse_relist_flag_unreadable", detail: errMsg(e) };
  }
  if (backorderBlocked) return refuseListingCreatePublish("backorder_blocked", base, { backorder });

  // 7) Landed cost + evaluatePriceFloor at the confirm price (inside the pure builder). A refused floor blocks.
  const priceCents = asInt(after.price_cents) ?? asInt(product.ebay_price_cents);
  const adPctRaw = product.ebay_ad_rate_pct;
  const adPct = adPctRaw === null || adPctRaw === undefined || adPctRaw === "" ? null : Number(adPctRaw);
  const floorLoad = await loadConservativeFloor(service, product);
  const built = buildListingDraft({
    product: withAutofill(product, auto?.autofill),
    variant,
    gallery,
    bundleRules,
    sections: listingSections,
    variationValues: groupValues,
    priceCents,
    adRate: adPct !== null && Number.isFinite(adPct) ? adPct / 100 : null,
    landed: floorLoad.landedUsd,
    label: floorLoad.labelUsd,
    standardEnvelope: floorLoad.standardEnvelope ?? null,
    envelopePaidUsd: floorLoad.envelopePaidUsd ?? null,
    policy: policy.result,
    backorderBlocked,
  });
  // brain/64 phase 8: new listing title starts from the family pattern + this product's facts (no context = product name).
  applyFamilyCreateTitle(built, {
    product,
    ctx: await loadFamilyCreateContext(service, { sku: String(product.code ?? ""), name: product.name ?? null, today: easternDateKey(new Date()) }),
    variation_values: groupValues,
  });
  const floorView = built.floor
    ? { reason: built.floor.reason, price: built.floor.price, profit: built.floor.profit, refused: built.floor.refused, flags: built.floor.flags }
    : null;
  if (built.refused || !built.draft) {
    const draftCode: ListingCreatePublishRefusalCode = built.refusals.includes("missing_landed_cost")
      ? "missing_landed_cost"
      : built.refusals.includes("do_not_list")
      ? "do_not_list"
      : built.refusals.includes("backorder_blocked")
      ? "backorder_blocked"
      : built.refusals.includes("floor_refused")
      ? "floor_refused"
      : "draft_refused";
    return refuseListingCreatePublish(draftCode, base, { refusals: built.refusals, floor: floorView });
  }
  const offerPriceCents = Math.round(built.draft.price * 100);

  // 8) Channel qty for the one variant (null, error, or <= 0 refuses). Variation listing: every variant
  //    in the confirmed group must still have qty > 0 (a group offer cannot publish at 0).
  const variantQuantities: Record<string, number> = {};
  let qty = 0;
  if (isGroup) {
    for (const r of groupRows) {
      const gq = await service.rpc(BUNDLE_CREATE_QTY_RPC, { p_variant_id: String(r.variant_id) });
      const n = gq.error || gq.data === null || gq.data === undefined || gq.data === "" ? NaN : Number(gq.data);
      const vq = Number.isFinite(n) ? Math.trunc(n) : 0;
      if (vq <= 0) {
        return refuseListingCreatePublish("channel_qty_unavailable", base, { variant_sku: r.sku ?? null, detail: gq.error ? errMsg(gq.error.message ?? gq.error) : String(gq.data) });
      }
      variantQuantities[String(r.sku)] = vq;
      qty += vq;
    }
  } else {
  const q = await service.rpc(BUNDLE_CREATE_QTY_RPC, { p_variant_id: variantId });
  const qtyNum = q.error || q.data === null || q.data === undefined || q.data === "" ? NaN : Number(q.data);
  qty = Number.isFinite(qtyNum) ? Math.trunc(qtyNum) : 0;
  if (qty <= 0) {
    return refuseListingCreatePublish("channel_qty_unavailable", base, { detail: q.error ? errMsg(q.error.message ?? q.error) : String(q.data) });
  }
  }

  // 9) Publish decision BEFORE the call (approved, lever relaunch). A failed decision write calls nothing.
  let pubDecisionId: string;
  try {
    pubDecisionId = (await insertDecision(service, {
      actor: "safe-act",
      lever: LISTING_CREATE_LEVER,
      usage_class: "light",
      status: "approved",
      sku,
      platform: "ebay",
      proposal: `Publish eBay draft ${sku} (offer ${offerId}) at ${offerPriceCents} cents`,
      rationale: `listing_create_publish by ${userId}; confirm act ${actLogId}, confirm decision ${act.decision_id ?? "none"}. ${LISTING_CREATE_PUBLISH_UNDO_NOTE}`,
      metrics_before: { ebay_status: product.ebay_status ?? null, offer_id: offerId, confirm_act_log_id: actLogId, price_cents: offerPriceCents, qty },
      notification_id: act.notification_id ?? null,
    })).id;
  } catch (e) {
    return refuseListingCreatePublish("decision_log_failed", base, { detail: errMsg(e) });
  }
  base.decision_id = pubDecisionId;

  // 10) publish ONLY, on the stored offer.
  // 10a) eBay needs a listing description (errorId 25016). Single SKU: update_item puts the built description
  //      on the stored inventory item first. A variation group already carries it from create_item_group.
  let pubError: string | null = null;
  if (!isGroup && built.draft.description) {
    let pubColor: string | null = null;
    const vc = await service.from("product_variants").select("option_name, option_value").eq("id", variantId).maybeSingle();
    if (!vc.error && vc.data && /colou?r/i.test(String(vc.data.option_name ?? "Color"))) pubColor = String(vc.data.option_value ?? "") || null;
    const descCall = await callListingCreateEbay(ctx, {
      action: "update_item",
      sku,
      product: { description: built.draft.description, aspects: { ...buildListingAspects(product, listingSections, pubColor), ...autofillAspects(auto?.autofill) } },
    }, LISTING_CREATE_PUBLISH_ACTIONS);
    const dr = readEbayStep("update_item", descCall);
    if (!dr.ok) pubError = dr.error;
  }
  // 10b) publish (single offer) or publish_group (publishByInventoryItemGroup) ONLY.
  let listingId: string | null = null;
  if (!pubError) {
    const pubCall = isGroup
      ? await callListingCreateEbay(ctx, {
        action: "publish_group",
        inventoryItemGroupKey: groupKey,
        sku: typeof product.code === "string" && product.code ? product.code : sku,
        ...(typeof after.category_id === "string" && after.category_id ? { categoryId: after.category_id } : {}),
        priceCents: offerPriceCents,
        variantQuantities,
      }, LISTING_CREATE_PUBLISH_ACTIONS)
      : await callListingCreateEbay(ctx, {
        action: "publish",
        offerId,
        sku,
        priceCents: offerPriceCents,
        quantity: qty,
      }, LISTING_CREATE_PUBLISH_ACTIONS);
    const pr = readEbayStep(isGroup ? "publish_group" : "publish", pubCall);
    if (pr.ok) listingId = typeof pr.data?.listingId === "string" && pr.data.listingId ? pr.data.listingId : null;
    else pubError = pr.error;
  }
  base.ebay_call = true;
  const failure = pubError;

  const afterText = {
    route: "publish",
    sku,
    offer_id: offerId,
    group_key: groupKey || null,
    variant_quantities: isGroup ? variantQuantities : null,
    listing_id: listingId,
    price_cents: offerPriceCents,
    qty,
    confirm_act_log_id: actLogId,
    published: !failure,
    undo: "human withdraw on eBay (Brain never calls withdraw)",
  };
  const { data: pubRow, error: pubLogErr } = await service
    .from("brain_act_log")
    .insert({
      notification_id: act.notification_id ?? null,
      act_type: LISTING_CREATE_ACT_TYPE,
      product_id: productId,
      variant_id: variantId,
      sku,
      lever: LISTING_CREATE_LEVER,
      before_qty: 0,
      after_qty: failure ? 0 : qty,
      before_text: JSON.stringify({ ebay_status: product.ebay_status ?? null, offer_id: offerId }),
      after_text: JSON.stringify(afterText),
      status: failure ? "failed" : "applied",
      error: failure ? failure.slice(0, 500) : null,
      created_by: userId,
      decision_id: pubDecisionId,
    })
    .select("id")
    .maybeSingle();
  if (pubLogErr) console.error(LOG_PREFIX, "listing_create_publish_log_insert_failed", actLogId, pubLogErr.message);
  const killSwitchTripped = failure ? await tripAfterWriteFailures(service, LISTING_CREATE_PUBLISH_MODE, isLoggedRealWriteFailure(!pubLogErr, failure)) : false;

  let decisionStatus: string | null = null;
  try {
    await transitionDecision(
      service,
      pubDecisionId,
      failure ? "failed" : "acted",
      failure ? String(failure).slice(0, 2000) : `listing_create_publish: ${sku} live (listing ${listingId ?? "unknown"}). ${LISTING_CREATE_PUBLISH_UNDO_NOTE}`,
      failure ? undefined : { metrics_after: { ...afterText, act_log_id: pubRow?.id ?? null, floor: floorView } },
    );
    decisionStatus = failure ? "failed" : "acted";
  } catch (e) {
    console.error(LOG_PREFIX, "listing_create_publish_decision_settle_failed", pubDecisionId, errMsg(e));
  }
  if (failure) {
    return refuseListingCreatePublish("publish_failed", base, {
      detail: failure,
      publish_log_id: pubRow?.id ?? null,
      logged: !pubLogErr,
      decision_status: decisionStatus,
      kill_switch_tripped: killSwitchTripped,
      cap,
    });
  }
  console.log(LOG_PREFIX, LISTING_CREATE_PUBLISH_MODE, sku, offerId, listingId ?? "");
  return json({
    ok: true,
    ...base,
    published: true,
    listing_id: listingId,
    publish_log_id: pubRow?.id ?? null,
    logged: !pubLogErr,
    decision_status: decisionStatus,
    lever: LISTING_CREATE_LEVER,
    price_cents: offerPriceCents,
    qty,
    floor: floorView,
    backorder,
    cap: { ...cap, used: cap.used + 1, remaining: Math.max(0, cap.remaining - 1) },
  });
}

// ---------------------------------------------------------------------------
// brain/52-listing-create-after-receive phase 4: listing_create_auto { product_id, queue_id?, dry_run?, proof_resume? }.
// Cron secret or the exact service key only (handle() routes it before admin auth; an admin JWT gets 401).
// The route runs awayGate for listing_create_confirm and listing_create_publish first (both in AWAY_PRICE_ACTS:
// away on -> away_mode_price_refused, unreadable -> away_mode_unreadable), so the auto run refuses in away mode.
// Then, fail closed: kill switch acts_enabled, act_type_enabled.listing_create_auto exactly true and
// daily_caps.listing_create_auto (confirm and publish each count; plan 28's listing_create flag and cap stay
// for the manual path). Ladder (pure core): active -> skipped (qty sync owns it), ended -> skipped (relist path),
// draft -> resume publish only with an applied plan 28 confirm act, else held. Go-live: the receiving parcel's
// inventory_received_at must be on or after brain_listing_create_config.go_live_at (else skipped before_go_live;
// proof_resume lets only a resumable plan 28 draft through, phase 7). Pure core gate (README order), category
// (product, peer listings, ebay-taxonomy suggest_category) and required aspects (ebay-taxonomy get_aspects), then
// plan 28's handleListingCreatePreview, handleListingCreateConfirm and handleListingCreatePublish in order
// (reused, not forked; Color group when the core says so; package weight from weight_g). Writes the result to
// brain_listing_create_queue. A hold writes one bell per product per Eastern day (theme listing_create).
// Never withdraws, never ends, never edits an existing listing.
// ---------------------------------------------------------------------------

const LISTING_CREATE_AUTO_MODE = "listing_create_auto";
/** brain_act_log.created_by is a uuid: the auto run stamps this fixed system id (not a user). */
const LISTING_CREATE_AUTO_ACTOR_ID = "00000000-0000-4000-8000-000000000052";
const LISTING_CREATE_QUEUE_TABLE = "brain_listing_create_queue";
const LISTING_CREATE_CONFIG_TABLE = "brain_listing_create_config";
const LISTING_CREATE_TAXONOMY_FN = "ebay-taxonomy";
const LISTING_CREATE_AUTO_OPEN_STATUSES: readonly string[] = Object.freeze(["pending", "processing", "held"]);

type ListingCreateAutoOpts = {
  packageWeightAndSize: { weight: { value: string; unit: "OUNCE" } } | null;
  /** brain/63 phase 3: conservative guesses (heavier weight, higher cost, peer/product specifics); null = none. */
  autofill?: ListingCreateAutofill | null;
};
type ListingCreateAutofill = { weight_g: number | null; landed_usd: number | null; aspects: Record<string, unknown> | null; guesses: Guess[] };

/** Product row with the autofill guesses applied only where the real value is missing (never overrides a real fact). */
// deno-lint-ignore no-explicit-any
function withAutofill(product: any, fill?: ListingCreateAutofill | null): any {
  if (!product || !fill) return product;
  const out = { ...product };
  const w = Number(product.weight_g);
  if (fill.weight_g != null && !(Number.isFinite(w) && w > 0)) out.weight_g = fill.weight_g;
  const c = product.unit_cost === null || product.unit_cost === undefined || product.unit_cost === "" ? NaN : Number(product.unit_cost);
  if (fill.landed_usd != null && !(Number.isFinite(c) && c >= 0)) out.unit_cost = fill.landed_usd;
  return out;
}
function autofillAspects(fill?: ListingCreateAutofill | null): Record<string, unknown> {
  return fill && fill.aspects ? fill.aspects : {};
}

/**
 * Similar live SKUs for guesses: same internal category_id, ebay_status active, ebay_do_not_list false (README default:
 * at least 2 peers or no guess). Peer aspects come from our own applied ebay_aspects listing acts. Fails open (empty).
 */
// deno-lint-ignore no-explicit-any
async function loadAutofillPeers(service: any, product: any): Promise<{ weights: number[]; costs: number[]; aspects: Record<string, unknown>[]; variantWeights: number[]; count: number }> {
  const out = { weights: [] as number[], costs: [] as number[], aspects: [] as Record<string, unknown>[], variantWeights: [] as number[], count: 0 };
  try {
    const vw = await service.from("product_variants").select("weight_g").eq("product_id", product.id);
    // deno-lint-ignore no-explicit-any
    if (!vw.error) out.variantWeights = (vw.data || []).map((r: any) => Number(r.weight_g)).filter((n: number) => Number.isFinite(n) && n > 0);
  } catch { /* column may not exist */ }
  if (product.category_id === null || product.category_id === undefined || String(product.category_id).trim() === "") return out;
  try {
    const pe = await service.from("products").select("id, code, weight_g, unit_cost")
      .eq("category_id", product.category_id).eq("ebay_status", "active").eq("ebay_do_not_list", false).neq("id", product.id).limit(200);
    if (pe.error) return out;
    // deno-lint-ignore no-explicit-any
    const peers: any[] = pe.data || [];
    out.count = peers.length;
    out.weights = peers.map((p) => Number(p.weight_g)).filter((n) => Number.isFinite(n) && n > 0);
    out.costs = peers.map((p) => resolveLandedCost(p, null)).filter((n): n is number => n !== null && n > 0);
    const codes = peers.map((p) => String(p.code || "")).filter(Boolean);
    if (codes.length) {
      const al = await service.from("brain_act_log").select("sku, after_text").eq("lever", "ebay_aspects").eq("status", "applied").in("sku", codes).limit(400);
      if (!al.error) {
        for (const r of al.data || []) {
          try { const a = JSON.parse(String(r.after_text || "")); if (a && typeof a === "object" && !Array.isArray(a)) out.aspects.push(a); } catch { /* skip */ }
        }
      }
    }
  } catch { /* fail open */ }
  return out;
}

type ListingCreateAutoOutcome = {
  status: "published" | "held" | "skipped" | "error";
  reason: string | null;
  detail: string | null;
  retryable: boolean;
};

/** Extra create_item fields for the auto run only (package weight from weight_g). The manual path sends none. */
function autoPackageWeight(auto?: ListingCreateAutoOpts): Record<string, unknown> {
  return auto && auto.packageWeightAndSize ? { packageWeightAndSize: auto.packageWeightAndSize } : {};
}

/** True for the cron secret (x-cron-secret or Bearer) or the exact service key (constant time). */
function isListingCreateAutoCaller(req: Request, serviceKey: string): boolean {
  const bearer = bearerToken(req.headers.get("authorization"));
  const secret = Deno.env.get("CRON_SECRET") || "";
  if (secret) {
    if (constantTimeEqual(req.headers.get("x-cron-secret") || "", secret)) return true;
    if (bearer && constantTimeEqual(bearer, secret)) return true;
  }
  return !!serviceKey && !!bearer && constantTimeEqual(bearer, serviceKey);
}

/**
 * Away gate for the auto run (one settings read): the run creates and publishes, so it is gated as both
 * listing_create_confirm and listing_create_publish (AWAY_PRICE_ACTS). Away on -> away_mode_price_refused,
 * unreadable -> away_mode_unreadable. Returns the refusal, or null when the run may continue.
 */
async function listingCreateAutoAwayRefusal(
  // deno-lint-ignore no-explicit-any
  service: any,
): Promise<Response | null> {
  const state = await loadGovernorState(service);
  for (const gatedAs of [LISTING_CREATE_CONFIRM_MODE, LISTING_CREATE_PUBLISH_MODE]) {
    const gate = checkAwayGate(state, gatedAs, null);
    if (!gate.ok) {
      console.log(LOG_PREFIX, "away_gate_refused", gate.code, LISTING_CREATE_AUTO_MODE, gatedAs);
      return refuse(gate.code, gate.message, { mode: LISTING_CREATE_AUTO_MODE, gated_as: gatedAs, away_mode: state.away_mode });
    }
  }
  return null;
}

/**
 * Seatbelt gate for the auto run: settings readable, kill switch, act_type_enabled.listing_create_auto, and
 * daily_caps.listing_create_auto against today's listing_create writes (confirm and publish each count).
 * need = writes this step still has to make (2 for confirm + publish, 1 for a single step).
 */
async function loadListingCreateAutoGate(
  // deno-lint-ignore no-explicit-any
  service: any,
  need: number,
): Promise<ActGate> {
  const now = new Date();
  const state = await loadGovernorState(service, now);
  let counts: { used: number; globalUsed: number | null } | null = null;
  if (state.settingsReadable && state.settings) {
    const counted = await countActWritesToday(service, LISTING_CREATE_ACT_TYPE, easternDayStartIso(now), hasGlobalCap(state));
    if (counted.ok) counts = { used: counted.used, globalUsed: counted.globalUsed };
    else console.error(LOG_PREFIX, "act_count_failed", counted.error);
  } else {
    console.error(LOG_PREFIX, "settings_unavailable", state.error);
  }
  const gate = checkActGate(state, LISTING_CREATE_AUTO_ACT, counts);
  if (!gate.ok) return { ok: false, code: gate.code, reason: gate.message, cap: null };
  if (gate.remaining < need) {
    return {
      ok: false,
      code: "daily_cap_reached",
      reason: `Daily cap for ${LISTING_CREATE_AUTO_ACT} has ${gate.remaining} write(s) left; this step needs ${need}.`,
      cap: null,
    };
  }
  return {
    ok: true,
    cap: { used: gate.used, limit: gate.cap, remaining: gate.remaining, family: gate.family, global_cap: gate.globalCap, global_used: gate.globalUsed },
  };
}

/** ebay-taxonomy (suggest_category / get_aspects) with the service key. Read only. */
async function callListingCreateTaxonomy(
  ctx: ListingCtx,
  body: Record<string, unknown>,
  // deno-lint-ignore no-explicit-any
): Promise<{ ok: boolean; data: any; error: string | null }> {
  try {
    const resp = await fetch(`${ctx.supabaseUrl}/functions/v1/${LISTING_CREATE_TAXONOMY_FN}`, {
      method: "POST",
      headers: { Authorization: ctx.authHeader, apikey: ctx.supabaseAnonKey, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data || data.success !== true) {
      return { ok: false, data, error: ("taxonomy_" + String(body.action) + "_failed: HTTP " + resp.status + " " + String(data?.error ?? "")).trim().slice(0, 300) };
    }
    return { ok: true, data, error: null };
  } catch (e) {
    return { ok: false, data: null, error: ("taxonomy_" + String(body.action) + "_failed: " + errMsg(e)).slice(0, 300) };
  }
}

// deno-lint-ignore no-explicit-any
async function readAutoStep(res: Response): Promise<any> {
  try {
    const j = await res.json();
    return j && typeof j === "object" ? j : { ok: false, error: "unreadable_response" };
  } catch {
    return { ok: false, error: "unreadable_response" };
  }
}

/** brain_listing_create_config.go_live_at (single row). Unreadable or null = nothing eligible. */
// deno-lint-ignore no-explicit-any
async function loadListingCreateGoLive(service: any): Promise<{ at: string | null; error: string | null }> {
  try {
    const { data, error } = await service.from(LISTING_CREATE_CONFIG_TABLE).select("go_live_at").limit(1).maybeSingle();
    if (error) return { at: null, error: "go_live_unreadable: " + String(error.message ?? error) };
    const v = data?.go_live_at;
    return { at: v === null || v === undefined || v === "" ? null : String(v), error: null };
  } catch (e) {
    return { at: null, error: "go_live_unreadable: " + errMsg(e) };
  }
}

/** Latest inventory_received_at of the product's receiving parcel(s): the queue row's import, else stock_ledger parcel_receive rows. */
async function loadListingCreateReceivedAt(
  // deno-lint-ignore no-explicit-any
  service: any,
  productId: string,
  importId: string | null,
): Promise<{ at: string | null; importIds: string[]; error: string | null }> {
  let ids: string[] = importId && UUID_RE.test(importId) ? [importId] : [];
  if (!ids.length) {
    const sl = await service
      .from("stock_ledger")
      .select("reference_id")
      .eq("product_id", productId)
      .eq("reason", "parcel_receive")
      .gt("change", 0)
      .order("created_at", { ascending: false })
      .limit(50);
    if (sl.error) return { at: null, importIds: [], error: "stock_ledger_read_failed: " + String(sl.error.message ?? sl.error) };
    // deno-lint-ignore no-explicit-any
    ids = [...new Set((Array.isArray(sl.data) ? sl.data : []).map((r: any) => String(r?.reference_id ?? "").trim()).filter((x: string) => UUID_RE.test(x)))] as string[];
  }
  if (!ids.length) return { at: null, importIds: [], error: null };
  const pi = await service.from("parcel_imports").select("id, inventory_received_at").in("id", ids);
  if (pi.error) return { at: null, importIds: ids, error: "parcel_imports_read_failed: " + String(pi.error.message ?? pi.error) };
  // deno-lint-ignore no-explicit-any
  const at = latestReceivedAt((Array.isArray(pi.data) ? pi.data : []).map((r: any) => r?.inventory_received_at ?? null));
  return { at, importIds: ids, error: null };
}

/** The newest applied plan 28 confirm act (create path, offer id stored, not undone) for a draft resume. */
async function findResumableListingCreateAct(
  // deno-lint-ignore no-explicit-any
  service: any,
  productId: string,
): Promise<{ id: string | null; error: string | null }> {
  const { data, error } = await service
    .from("brain_act_log")
    .select("id, after_text, created_at")
    .eq("act_type", LISTING_CREATE_ACT_TYPE)
    .eq("product_id", productId)
    .eq("status", "applied")
    .is("undo_of", null)
    .order("created_at", { ascending: false })
    .limit(10);
  if (error) return { id: null, error: "act_lookup_failed: " + String(error.message ?? error) };
  for (const row of Array.isArray(data) ? data : []) {
    // deno-lint-ignore no-explicit-any
    let after: any = {};
    try {
      after = typeof row.after_text === "string" ? JSON.parse(row.after_text) : {};
    } catch {
      after = {};
    }
    if ((after?.route === "create" || after?.route === "create_group") && typeof after.offer_id === "string" && after.offer_id.trim()) {
      return { id: String(row.id), error: null };
    }
  }
  return { id: null, error: null };
}

/** One hold bell per product per Eastern day (decision first, then the bell). Failure never changes the result. */
async function writeListingCreateHoldBell(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  product: any,
  productId: string,
  reason: string,
  detail: string | null,
  now: Date,
): Promise<{ created: boolean; dedupe_key: string; notification_id: string | null; error: string | null }> {
  const dedupeKey = holdBellDedupeKey(productId, now.getTime());
  try {
    const ex = await service.from("brain_notifications").select("id").eq("dedupe_key", dedupeKey).maybeSingle();
    if (!ex.error && ex.data) return { created: false, dedupe_key: dedupeKey, notification_id: String(ex.data.id), error: null };
    const code = typeof product?.code === "string" ? product.code.trim() : "";
    const label = code || productId;
    const why = detail ? `${reason} (${detail})` : reason;
    const title = `${label} was not listed on eBay: ${reason}`;
    const text = `Listing create after receive held ${label}: ${why}. Nothing was created on eBay. It retries after the product changes.`;
    const propose = "Fix the product (cost, weight, photo, specifics or name), or leave it off eBay.";
    // brain/63 phase 3: Leave off / Deny snoozes <sku>|listing_create 14 days: no new hold bell while it is live.
    if (code) {
      const sz = await service.from("brain_choice_snoozes").select("snooze_key").eq("snooze_key", code.toUpperCase() + "|" + LISTING_CREATE_THEME).gt("until", now.toISOString()).limit(1);
      if (!sz.error && Array.isArray(sz.data) && sz.data.length) return { created: false, dedupe_key: dedupeKey, notification_id: null, error: null };
    }
    // brain/63 phase 3: one live hold row per product. A later day updates the open hold (history kept), no new copy.
    const refreshed = await refreshOpenBell(service, {
      theme: LISTING_CREATE_THEME, matchKey: "product_id", matchValue: productId, title, detail: text, propose,
      payload: { kind: "listing_create_hold", product_id: productId, product_code: code || null, reason, detail, can_confirm: false },
      nowIso: now.toISOString(), createdForDate: easternDateKey(now),
    });
    if (refreshed) return { created: false, dedupe_key: dedupeKey, notification_id: refreshed.notification_id, error: null };
    const decisionId = (await insertDecision(service, {
      actor: "safe-act",
      lever: LISTING_CREATE_LEVER,
      usage_class: "light",
      status: "proposed",
      sku: code || null,
      platform: "ebay",
      proposal: propose,
      rationale: text,
      metrics_before: { ebay_status: product?.ebay_status ?? null },
      metrics_after: { held: true, reason, detail },
      dedupe_key: dedupeKey,
      issue_key: `listing-create-${productId}`,
      is_test: false,
    })).id;
    const up = await service
      .from("brain_notifications")
      .upsert({
        dedupe_key: dedupeKey,
        theme: LISTING_CREATE_THEME,
        severity: "info",
        sku: code || null,
        title,
        detail: text,
        propose,
        payload: { kind: "listing_create_hold", decision_id: decisionId, product_id: productId, product_code: code || null, reason, detail, can_confirm: false },
        created_for_date: easternDateKey(now),
        decision_id: decisionId,
      }, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("id");
    if (up.error) return { created: false, dedupe_key: dedupeKey, notification_id: null, error: String(up.error.message ?? up.error) };
    const got = Array.isArray(up.data) ? up.data : [];
    return { created: got.length > 0, dedupe_key: dedupeKey, notification_id: got.length ? String(got[0].id) : null, error: null };
  } catch (e) {
    console.error(LOG_PREFIX, "listing_create_hold_bell_failed", productId, errMsg(e));
    return { created: false, dedupe_key: dedupeKey, notification_id: null, error: errMsg(e) };
  }
}

/**
 * Writes the outcome to brain_listing_create_queue (the given row, else the product's open row, else a manual
 * row for a terminal outcome). published / held / skipped are terminal; an error keeps the row's status and
 * records last_error (the brain-ebay-pulse worker applies the backoff). A failed write never changes the result.
 */
async function writeListingCreateQueueResult(
  // deno-lint-ignore no-explicit-any
  service: any,
  productId: string,
  queueId: string | null,
  outcome: ListingCreateAutoOutcome,
  result: Record<string, unknown>,
  now: Date,
): Promise<{ written: boolean; queue_id: string | null; error: string | null }> {
  try {
    let q = service.from(LISTING_CREATE_QUEUE_TABLE).select("id, status, last_result").eq("product_id", productId);
    q = queueId ? q.eq("id", queueId) : q.in("status", [...LISTING_CREATE_AUTO_OPEN_STATUSES]).order("created_at", { ascending: true });
    const found = await q.limit(1).maybeSingle();
    if (found.error) return { written: false, queue_id: null, error: String(found.error.message ?? found.error) };
    const terminal = outcome.status !== "error";
    const lastResult = { ...(found.data?.last_result && typeof found.data.last_result === "object" ? found.data.last_result : {}), ...result };
    if (found.data) {
      const patch: Record<string, unknown> = { last_result: lastResult };
      if (terminal) {
        patch.status = outcome.status;
        patch.hold_reason = outcome.status === "held" ? (outcome.reason || "held") : null;
        patch.last_error = null;
        patch.locked_at = null;
        patch.locked_by = null;
      } else {
        patch.last_error = String(outcome.detail || outcome.reason || "error").slice(0, 2000);
      }
      const { error } = await service.from(LISTING_CREATE_QUEUE_TABLE).update(patch).eq("id", found.data.id);
      return { written: !error, queue_id: String(found.data.id), error: error ? String(error.message ?? error) : null };
    }
    if (!terminal) return { written: false, queue_id: null, error: null };
    const ins = await service
      .from(LISTING_CREATE_QUEUE_TABLE)
      .upsert({
        product_id: productId,
        source: "manual",
        status: outcome.status,
        hold_reason: outcome.status === "held" ? (outcome.reason || "held") : null,
        dedupe_key: `manual:${productId}:${easternDateKey(now)}`,
        last_result: lastResult,
      }, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("id");
    if (ins.error) return { written: false, queue_id: null, error: String(ins.error.message ?? ins.error) };
    const got = Array.isArray(ins.data) ? ins.data : [];
    return { written: got.length > 0, queue_id: got.length ? String(got[0].id) : null, error: null };
  } catch (e) {
    return { written: false, queue_id: null, error: errMsg(e) };
  }
}

/** Plan 28 refusal codes that mean "fix the product" (held) rather than "try again" (error). */
const LISTING_CREATE_AUTO_HOLD_MAP: Record<string, string> = {
  do_not_list: "do_not_list",
  backorder_blocked: "backorder",
  missing_landed_cost: "missing_landed_cost",
  floor_refused: "floor_refused",
  category_missing: "no_category",
  group_refused: "variation_manual",
  variant_required: "variation_manual",
  variant_not_found: "variation_manual",
  channel_qty_unavailable: "no_stock",
  policy_blocked: "policy_blocked",
};

// deno-lint-ignore no-explicit-any
function holdReasonFromStep(res: any): string | null {
  const code = String(res?.error ?? "");
  if (code === "draft_refused") {
    const refusals: string[] = Array.isArray(res?.refusals) ? res.refusals.map((x: unknown) => String(x)) : [];
    if (refusals.includes("do_not_list")) return "do_not_list";
    if (refusals.includes("backorder_blocked")) return "backorder";
    if (refusals.includes("missing_landed_cost")) return "missing_landed_cost";
    if (refusals.includes("policy_blocked") || refusals.includes("policy_unreadable")) return "policy_blocked";
    if (refusals.includes("floor_refused")) return "floor_refused";
    if (refusals.includes("no_images") || refusals.includes("missing_code")) return "product_not_ready";
    if (refusals.includes("group_too_few_variants")) return "variation_manual";
    return null;
  }
  return LISTING_CREATE_AUTO_HOLD_MAP[code] ?? null;
}

/** listing_create_auto: guards, ladder, go-live, core gate, then plan 28 preview -> confirm -> publish. */
async function handleListingCreateAuto(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  ctx: ListingCtx,
  // brain/53 phase 4: internal only (bundle_create_auto); never read from a request body.
  bundleOpts?: { bundlePack?: boolean },
): Promise<Response> {
  const now = new Date();
  const base: Record<string, unknown> = { mode: LISTING_CREATE_AUTO_MODE, published: false, ebay_create_call: false };
  const b = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const productId = typeof b.product_id === "string" ? b.product_id.trim() : "";
  const queueIdRaw = typeof b.queue_id === "string" ? b.queue_id.trim() : "";
  if (!UUID_RE.test(productId)) return refuse("invalid_product_id", "product_id must be a product uuid.", { ...base, rows_written: 0 }, 400);
  if (queueIdRaw && !UUID_RE.test(queueIdRaw)) return refuse("invalid_queue_id", "queue_id must be a brain_listing_create_queue uuid when given.", { ...base, rows_written: 0 }, 400);
  const queueId = queueIdRaw || null;
  const dryRun = b.dry_run === true;
  const proofResume = b.proof_resume === true;
  base.product_id = productId;
  base.queue_id = queueId;
  base.dry_run = dryRun;
  const steps: Record<string, unknown> = {};
  const facts: Record<string, unknown> = {};

  // 1) Seatbelts first: kill switch, act_type_enabled.listing_create_auto, daily_caps.listing_create_auto.
  //    A refusal writes nothing (the worker leaves the row for a later run).
  const gate0 = await loadListingCreateAutoGate(service, 1);
  if (!gate0.ok) return refuse(gate0.code, gate0.reason, { ...base, rows_written: 0 });

  // deno-lint-ignore no-explicit-any
  let product: any = null;
  const finish = async (outcome: ListingCreateAutoOutcome): Promise<Response> => {
    const result: Record<string, unknown> = {
      plan: "brain/52",
      mode: LISTING_CREATE_AUTO_MODE,
      outcome: outcome.status,
      reason: outcome.reason,
      detail: outcome.detail,
      retryable: outcome.retryable,
      at: now.toISOString(),
      product_code: product?.code ?? null,
      facts,
      steps,
    };
    if (dryRun) {
      return json({ ok: outcome.status !== "error", ...base, outcome: outcome.status, reason: outcome.reason, detail: outcome.detail, retryable: outcome.retryable, facts, steps, queue: { written: false }, hold_bell: null });
    }
    let bell: Awaited<ReturnType<typeof writeListingCreateHoldBell>> | null = null;
    if (outcome.status === "held") bell = await writeListingCreateHoldBell(service, product, productId, outcome.reason || "held", outcome.detail, now);
    const queue = await writeListingCreateQueueResult(service, productId, queueId, outcome, result, now);
    if (queue.error) console.error(LOG_PREFIX, "listing_create_queue_write_failed", productId, queue.error);
    console.log(LOG_PREFIX, LISTING_CREATE_AUTO_MODE, productId, outcome.status, outcome.reason ?? "");
    const payload = {
      ...base,
      outcome: outcome.status,
      reason: outcome.reason,
      detail: outcome.detail,
      retryable: outcome.retryable,
      facts,
      steps,
      queue,
      hold_bell: bell,
    };
    return outcome.status === "error"
      ? json({ ok: false, error: outcome.reason || "listing_create_auto_failed", ...payload })
      : json({ ok: true, ...payload });
  };
  const fail = (reason: string, detail: string | null) => finish({ status: "error", reason, detail, retryable: true });
  const hold = (reason: string, detail: string | null) => finish({ status: "held", reason, detail, retryable: false });
  const skip = (reason: string, detail: string | null) => finish({ status: "skipped", reason, detail, retryable: false });

  // 2) The queue row when given (must belong to this product), then the product (any read error retries).
  let importId: string | null = null;
  if (queueId) {
    const qr = await service.from(LISTING_CREATE_QUEUE_TABLE).select("id, product_id, import_id").eq("id", queueId).maybeSingle();
    if (qr.error) return refuse("queue_lookup_failed", String(qr.error.message ?? qr.error), { ...base, rows_written: 0 });
    if (!qr.data || qr.data.product_id !== productId) {
      return refuse("queue_row_mismatch", "queue_id is not a queue row for this product.", { ...base, rows_written: 0 }, 400);
    }
    importId = typeof qr.data.import_id === "string" ? qr.data.import_id : null;
  }
  const pr = await service.from("products").select("*").eq("id", productId).maybeSingle();
  if (pr.error) return await fail("product_lookup_failed", String(pr.error.message ?? pr.error));
  if (!pr.data) return await skip("product_not_found", null);
  product = pr.data;
  const code = typeof product.code === "string" ? product.code.trim() : "";
  base.code = code || null;
  facts.ebay_status = product.ebay_status ?? null;

  // 3) Existing-listing ladder. Never a second listing: active -> skipped, ended -> skipped, draft resumes
  //    only with an applied plan 28 confirm act.
  let resumeActId: string | null = null;
  if (String(product.ebay_status ?? "").trim().toLowerCase() === "draft") {
    const ra = await findResumableListingCreateAct(service, productId);
    if (ra.error) return await fail("act_lookup_failed", ra.error);
    resumeActId = ra.id;
  }
  const ladder = existingListingAction(product.ebay_status, { hasResumableConfirmAct: !!resumeActId });
  facts.ladder = ladder.action;
  if (ladder.action === "skip") return await skip(ladder.reason, String(product.ebay_status ?? ""));
  if (ladder.action === "hold") return await hold(ladder.reason, String(product.ebay_status ?? ""));

  // 4) Go-live: the receiving parcel must be received on or after go_live_at (no backfill). Only phase 7's
  //    proof may resume an existing plan 28 draft (proof_resume) without it; it can never create.
  const goLive = await loadListingCreateGoLive(service);
  const received = await loadListingCreateReceivedAt(service, productId, importId);
  if (received.error) return await fail("received_lookup_failed", received.error);
  facts.go_live_at = goLive.at;
  facts.received_at = received.at;
  const proofBypass = proofResume && ladder.action === "resume_publish";
  facts.proof_resume = proofBypass;
  // brain/53 phase 4: a bundle pack shell has no receive row; only bundle_create_auto sets bundlePack.
  const packBypass = bundleOpts?.bundlePack === true;
  facts.bundle_pack = packBypass;
  if (!proofBypass && !packBypass && !isGoLiveEligible(received.at, goLive.at)) {
    return await skip(BEFORE_GO_LIVE, goLive.error ?? (goLive.at ? `received ${received.at ?? "never"} < go_live ${goLive.at}` : "go_live_at not set"));
  }

  // 5) Facts for the pure core gate (DB only, before any eBay read).
  const vr = await service
    .from("product_variants")
    .select("id, product_id, option_name, option_value, is_active, unit_cost_override_cents, preview_image_url")
    .eq("product_id", productId);
  if (vr.error) return await fail("variant_lookup_failed", String(vr.error.message ?? vr.error));
  // deno-lint-ignore no-explicit-any
  const activeVariants: any[] = (Array.isArray(vr.data) ? vr.data : []).filter((v: any) => v && v.is_active !== false);
  // deno-lint-ignore no-explicit-any
  const withQty: any[] = [];
  for (const v of activeVariants) {
    const gq = await service.rpc(BUNDLE_CREATE_QTY_RPC, { p_variant_id: v.id });
    if (gq.error) return await fail("channel_qty_unavailable", String(gq.error.message ?? gq.error));
    const n = gq.data === null || gq.data === undefined || gq.data === "" ? NaN : Number(gq.data);
    withQty.push({ ...v, qty: Number.isFinite(n) ? Math.trunc(n) : 0 });
  }
  const shape = planListingShape(withQty, null);
  facts.shape = shape;
  // deno-lint-ignore no-explicit-any
  const stocked = withQty.filter((v: any) => (v.qty ?? 0) > 0);
  // deno-lint-ignore no-explicit-any
  let floorVariant: any = null;
  if (shape.shape === "group") floorVariant = pickFloorVariant(product, stocked);
  else if (shape.shape === "single") floorVariant = shape.variantId ? withQty.find((v) => String(v.id) === shape.variantId) ?? null : (withQty.length === 1 ? withQty[0] : null);
  const landed = resolveLandedCost(product, floorVariant);
  const gal = await service.from("product_gallery_images").select("url, position, is_active").eq("product_id", productId);
  if (gal.error) return await fail("gallery_lookup_failed", String(gal.error.message ?? gal.error));
  const galleryRows = Array.isArray(gal.data) ? gal.data : [];
  const photoUrls = [
    product.primary_image_url,
    product.catalog_image_url,
    // deno-lint-ignore no-explicit-any
    ...galleryRows.filter((g: any) => g && g.is_active !== false).sort((a: any, c: any) => Number(a.position ?? 0) - Number(c.position ?? 0)).map((g: any) => g.url),
  ];
  let backorderBlocked = true;
  try {
    const bo = await checkSiteBackorderGuard(service, { productId, action: "relist" });
    backorderBlocked = !(bo.allowed === true && bo.flag === "clear");
  } catch (e) {
    backorderBlocked = true;
    facts.backorder_error = errMsg(e);
  }
  const doNotList = product.ebay_do_not_list !== false; // fail closed: only exactly false is clear
  const isBackorder = backorderBlocked || product.site_only_backorder === true;
  // brain/63 phase 3: refusals first (do-not-list, frozen coin, backorder, IP, no real photo, 0 stock). A refusal is a
  // skip with no Fix / Leave-off bell (KK-0005 refuses do_not_list even if its cost could be guessed).
  // deno-lint-ignore no-explicit-any
  const stockSum = stocked.reduce((n: number, v: any) => n + (Number(v.qty) || 0), 0);
  const refusal = refusalFor({
    code, name: product.name, doNotList: doNotList ? true : false, ipRisk: matchIpRisk(product.name).risk, backorder: isBackorder,
    realPhotos: filterRealPhotos(photoUrls).length, stock: ladder.action === "resume_publish" ? 1 : stockSum,
  });
  facts.refusal = refusal;
  if (refusal) return await skip("refused_" + refusal, null);
  // Conservative autofill: product/variant weight, else the heavier peer weight; real cost, else the higher peer cost.
  const fillPeers = await loadAutofillPeers(service, product);
  const wFill = fillWeight({ productWeightG: product.weight_g, variantWeightsG: fillPeers.variantWeights, peerWeightsG: fillPeers.weights });
  const cFill = fillLandedCost({ knownUsd: landed, peerCostsUsd: fillPeers.costs });
  const guesses: Guess[] = [wFill?.guess, cFill?.guess].filter((g): g is Guess => !!g);
  const weightG = wFill ? wFill.value : product.weight_g;
  const landedUse = cFill ? cFill.value : landed;
  const autofill: ListingCreateAutofill = { weight_g: wFill?.guess ? wFill.value : null, landed_usd: cFill?.guess ? cFill.value : null, aspects: null, guesses };
  facts.autofill = { peers: fillPeers.count, guesses };
  const pre = evaluateGate({
    name: product.name,
    weight_g: weightG,
    landedCost: landedUse,
    photoUrls,
    ebay_do_not_list: doNotList,
    is_backorder: isBackorder,
    // Placeholders: category, specifics and floor are resolved below (after the cheap DB checks pass).
    category: { categoryId: "pending", source: "product" },
    aspectsCheck: { ok: true, missing: [] },
    floorOk: true,
    shape: ladder.action === "resume_publish" ? { shape: "single", variantId: null, qty: 1 } : shape,
  });
  if (!pre.ok) return await hold(pre.reason, pre.detail + (guesses.length ? " | guessed: " + guessSummary(guesses) : ""));
  facts.real_photos = pre.photos.length;
  const autoOpts: ListingCreateAutoOpts = { packageWeightAndSize: packageWeightFromGrams(weightG), autofill };

  // 6) Draft resume: publish the applied plan 28 confirm act (publish re-checks every guard). Never withdraw.
  if (ladder.action === "resume_publish" && resumeActId) {
    facts.resume_act_log_id = resumeActId;
    if (dryRun) return await skip("dry_run_would_resume_publish", resumeActId);
    const pubRes = await readAutoStep(await handleListingCreatePublish(service, { act_log_id: resumeActId }, LISTING_CREATE_AUTO_ACTOR_ID, ctx, autoOpts));
    steps.publish = { ok: pubRes.ok === true, error: pubRes.error ?? null, listing_id: pubRes.listing_id ?? null, publish_log_id: pubRes.publish_log_id ?? null };
    if (pubRes.ok === true) {
      base.published = true;
      return await finish({ status: "published", reason: "resumed_draft", detail: pubRes.listing_id ? String(pubRes.listing_id) : null, retryable: false });
    }
    if (pubRes.error === "already_published") return await skip("already_published", null);
    const h = holdReasonFromStep(pubRes);
    if (h) return await hold(h, String(pubRes.reason ?? pubRes.error ?? ""));
    return await fail(String(pubRes.error ?? "publish_failed"), String(pubRes.detail ?? pubRes.reason ?? "").slice(0, 400) || null);
  }

  // 7) Category: product ebay_category_id, then the most used among our active listings with the same internal
  //    category_id, then the ebay-taxonomy suggest_category top hit. Never invented.
  let peers: Array<{ ebay_category_id: string; count: number }> = [];
  let suggestions: Array<{ categoryId?: string | null }> = [];
  const ownCategory = product.ebay_category_id != null ? String(product.ebay_category_id).trim() : "";
  if (!ownCategory && product.category_id != null && String(product.category_id).trim()) {
    const pe = await service
      .from("products")
      .select("ebay_category_id")
      .eq("category_id", product.category_id)
      .eq("ebay_status", "active")
      .not("ebay_category_id", "is", null)
      .limit(500);
    if (pe.error) return await fail("peer_category_lookup_failed", String(pe.error.message ?? pe.error));
    // deno-lint-ignore no-explicit-any
    peers = (Array.isArray(pe.data) ? pe.data : []).map((r: any) => ({ ebay_category_id: String(r.ebay_category_id ?? "").trim(), count: 1 })).filter((r) => r.ebay_category_id);
  }
  if (!ownCategory && !peers.length) {
    const sc = await callListingCreateTaxonomy(ctx, { action: "suggest_category", query: String(product.name ?? "").slice(0, 120) });
    if (!sc.ok) return await fail("taxonomy_unavailable", sc.error);
    suggestions = Array.isArray(sc.data?.suggestions) ? sc.data.suggestions : [];
  }
  const category = chooseCategory({ productCategoryId: ownCategory || null, peers, suggestions });
  facts.category = category;
  if (!category) return await hold("no_category", "no product, peer or taxonomy category");

  // 8) Required item specifics: plan 28 buildListingAspects plus eBay's required aspects for the category.
  const sectionRows = await loadListingSections(service, product.id);
  let colorValue: string | null = null;
  if (shape.shape === "single" && floorVariant && /colou?r/i.test(String(floorVariant.option_name ?? "Color"))) colorValue = String(floorVariant.option_value ?? "") || null;
  const aspects: Record<string, unknown> = { ...buildListingAspects(product, sectionRows, colorValue) };
  // deno-lint-ignore no-explicit-any
  if (shape.shape === "group") aspects.Color = stocked.map((v: any) => String(v.option_value ?? "")).filter((x: string) => !!x);
  const ga = await callListingCreateTaxonomy(ctx, { action: "get_aspects", categoryId: category.categoryId });
  if (!ga.ok) return await fail("taxonomy_unavailable", ga.error);
  const requiredAspects = Array.isArray(ga.data?.aspects) ? ga.data.aspects : [];
  let aspectsCheck = checkRequiredAspects(aspects, requiredAspects);
  if (!aspectsCheck.ok) {
    // brain/63 phase 3: fill missing specifics from product fields / variant option, then the peer most-common value.
    const variantOptions: Record<string, unknown> = {};
    if (floorVariant && floorVariant.option_name) variantOptions[String(floorVariant.option_name)] = floorVariant.option_value;
    const sf = fillSpecifics({ aspects, missing: aspectsCheck.missing, productFacts: product, variantOptions, peerAspects: fillPeers.aspects });
    const added: Record<string, unknown> = {};
    for (const g of sf.guesses) { const k = g.field.replace(/^aspect:/, ""); added[k] = sf.aspects[k]; }
    if (Object.keys(added).length) {
      Object.assign(aspects, added);
      autofill.aspects = added;
      guesses.push(...sf.guesses);
      aspectsCheck = checkRequiredAspects(aspects, requiredAspects);
    }
  }
  facts.missing_specifics = aspectsCheck.missing;
  facts.autofill = { peers: fillPeers.count, guesses };

  // 9) Price floor (plan 28 builder; price = site price unless the floor lifts it). Policy is checked for real
  //    by plan 28's preview and confirm; this pass only reads the floor.
  const sitePriceCents = product.price === null || product.price === undefined || product.price === "" || !Number.isFinite(Number(product.price))
    ? null
    : Math.round(Number(product.price) * 100);
  const floorPassLoad = await loadConservativeFloor(service, product);
  const floorPass = buildListingDraft({
    product: withAutofill(product, autofill),
    variant: floorVariant,
    gallery: galleryRows,
    sections: sectionRows,
    // deno-lint-ignore no-explicit-any
    variationValues: shape.shape === "group" ? stocked.map((v: any) => String(v.option_value ?? "")) : null,
    priceCents: sitePriceCents,
    landed: floorPassLoad.landedUsd,
    label: floorPassLoad.labelUsd,
    standardEnvelope: floorPassLoad.standardEnvelope ?? null,
    envelopePaidUsd: floorPassLoad.envelopePaidUsd ?? null,
    policy: { allowed: true, blocks: [], warns: [], refusal: null },
    backorderBlocked: false,
  });
  const floorOk = !!floorPass.floor && floorPass.floor.refused !== true && floorPass.floor.price != null;
  facts.price = floorPass.floor?.price ?? null;
  facts.site_price_cents = sitePriceCents;

  // 10) Full gate in README order.
  const gate = evaluateGate({
    name: product.name,
    weight_g: weightG,
    landedCost: landedUse,
    photoUrls,
    ebay_do_not_list: doNotList,
    is_backorder: isBackorder,
    category,
    aspectsCheck,
    floorOk,
    shape,
  });
  if (!gate.ok) return await hold(gate.reason, gate.detail + (guesses.length ? " | guessed: " + guessSummary(guesses) : ""));
  if (dryRun) return await skip("dry_run_would_create", `${shape.shape} in category ${category.categoryId}` + (guesses.length ? " | guessed: " + guessSummary(guesses) : ""));

  // 11) Confirm and publish each count against daily_caps.listing_create_auto: need room for both.
  const gate2 = await loadListingCreateAutoGate(service, 2);
  if (!gate2.ok) return refuse(gate2.code, gate2.reason, { ...base, rows_written: 0, facts });

  // 12) Plan 28 preview (DB only; decision + listing_create bell). Group when the core says so.
  const previewBody: Record<string, unknown> = { product_id: productId, group: shape.shape === "group" };
  if (shape.shape === "single" && floorVariant?.id) previewBody.variant_id = String(floorVariant.id);
  if (sitePriceCents != null) previewBody.price_cents = sitePriceCents;
  const prev = await readAutoStep(await handleListingCreatePreview(service, previewBody, autofill));
  steps.preview = { ok: prev.ok === true, error: prev.error ?? null, notification_id: prev.notification_id ?? null, decision_id: prev.decision_id ?? null };
  if (prev.ok !== true) {
    const h = holdReasonFromStep(prev);
    if (h) return await hold(h, String(prev.reason ?? prev.error ?? ""));
    return await fail(String(prev.error ?? "preview_failed"), String(prev.detail ?? prev.reason ?? "").slice(0, 400) || null);
  }
  const notificationId = typeof prev.notification_id === "string" ? prev.notification_id : "";
  if (!UUID_RE.test(notificationId)) return await fail("preview_bell_missing", null);

  // 13) Plan 28 confirm (create_item + create_offer, or the Color group; offline draft). Package weight from weight_g.
  base.ebay_create_call = true;
  const conf = await readAutoStep(await handleListingCreateConfirm(service, { notification_id: notificationId, category_id: category.categoryId }, LISTING_CREATE_AUTO_ACTOR_ID, ctx, autoOpts));
  steps.confirm = { ok: conf.ok === true, error: conf.error ?? null, act_log_id: conf.act_log_id ?? null, offer_id: conf.offer_id ?? null, steps_done: conf.steps_done ?? null };
  if (conf.ok !== true) {
    if (conf.error === "already_on_ebay") return await skip("already_on_ebay", String(conf.ebay_status ?? ""));
    const h = holdReasonFromStep(conf);
    if (h) return await hold(h, String(conf.reason ?? conf.error ?? ""));
    return await fail(String(conf.error ?? "confirm_failed"), String(conf.detail ?? conf.reason ?? "").slice(0, 400) || null);
  }
  const actLogId = typeof conf.act_log_id === "string" ? conf.act_log_id : "";
  if (!UUID_RE.test(actLogId)) return await fail("confirm_act_not_logged", "draft created but its act row is missing; the next run holds it as draft_not_resumable");

  // 14) Plan 28 publish on the confirm row's offer. A failure leaves the draft for the next run to resume.
  const pub = await readAutoStep(await handleListingCreatePublish(service, { act_log_id: actLogId }, LISTING_CREATE_AUTO_ACTOR_ID, ctx, autoOpts));
  steps.publish = { ok: pub.ok === true, error: pub.error ?? null, listing_id: pub.listing_id ?? null, publish_log_id: pub.publish_log_id ?? null };
  if (pub.ok === true) {
    base.published = true;
    return await finish({ status: "published", reason: shape.shape === "group" ? "created_group" : "created", detail: pub.listing_id ? String(pub.listing_id) : null, retryable: false });
  }
  if (pub.error === "already_published") return await skip("already_published", null);
  const h = holdReasonFromStep(pub);
  if (h) return await hold(h, String(pub.reason ?? pub.error ?? ""));
  return await fail(String(pub.error ?? "publish_failed"), String(pub.detail ?? pub.reason ?? "").slice(0, 400) || null);
}

// ---------------------------------------------------------------------------
// Plan 14 phase 7: listing_preview / listing_confirm (rules in _shared/brainListingAct.ts).
// ---------------------------------------------------------------------------

const LISTING_FN = "ebay-manage-listing";

type ListingCtx = { supabaseUrl: string; supabaseAnonKey: string; authHeader: string };

function refuseListing(
  r: ListingRefusal,
  base: Record<string, unknown>,
  extra: Record<string, unknown> = {},
  status = 200,
): Response {
  return refuse(r.code, r.reason, { ...base, ...(r.detail ? { detail: r.detail } : {}), ...extra }, status);
}

/**
 * The ONLY route from brain-safe-act to ebay-manage-listing, guard-checked first. Listing acts:
 * get_item / update_item (checkEbayAction). Bundle discount modes pass checkBundleEbayAction
 * (get / update / create_volume_discount only) through callBundleDiscount. bundle_confirm_create passes
 * checkBundleCreateEbayAction (create_item / create_offer / publish only) through callBundleCreate.
 */
async function callManageListing(
  ctx: ListingCtx,
  body: Record<string, unknown>,
  actionCheck?: (action: unknown) => { ok: true } | { ok: false; reason: string },
  // deno-lint-ignore no-explicit-any
): Promise<{ httpStatus: number; data: any; threw: string | null }> {
  const allowed = actionCheck ? actionCheck(body.action) : checkEbayAction(body.action);
  if (!allowed.ok) return { httpStatus: 0, data: null, threw: allowed.reason };
  try {
    const resp = await fetch(`${ctx.supabaseUrl}/functions/v1/${LISTING_FN}`, {
      method: "POST",
      headers: {
        Authorization: ctx.authHeader,
        apikey: ctx.supabaseAnonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const data = await resp.json().catch(() => null);
    return { httpStatus: resp.status, data, threw: null };
  } catch (e) {
    return { httpStatus: 0, data: null, threw: errMsg(e) };
  }
}

type BellWrite =
  | { ok: true; notificationId: string; decisionId: string; bellCreated: boolean }
  | { ok: false; code: string; reason: string; detail: string };

/**
 * Decision first (keyed by the bell dedupe_key), then the listing_draft bell carrying decision_id.
 * A repeat preview with the same key reuses both rows (no bell ever has a null decision_id).
 */
async function writeListingBell(
  // deno-lint-ignore no-explicit-any
  service: any,
  bell: BellRow,
  decision: DecisionInsert,
): Promise<BellWrite> {
  let decisionId: string;
  try {
    decisionId = (await insertDecision(service, decision)).id;
  } catch (e) {
    return {
      ok: false,
      code: "decision_log_failed",
      reason: "Could not record the listing draft in the decision log, so no bell was written.",
      detail: errMsg(e),
    };
  }
  const up = await service
    .from("brain_notifications")
    .upsert({ ...bell, decision_id: decisionId }, { onConflict: "dedupe_key", ignoreDuplicates: true })
    .select("id");
  if (up.error) {
    return { ok: false, code: "bell_write_failed", reason: "Could not write the listing_draft bell.", detail: up.error.message };
  }
  const rows = Array.isArray(up.data) ? up.data : [];
  if (rows.length > 0) return { ok: true, notificationId: rows[0].id, decisionId, bellCreated: true };
  const { data: existing, error: exErr } = await service
    .from("brain_notifications")
    .select("id, decision_id")
    .eq("dedupe_key", bell.dedupe_key)
    .maybeSingle();
  if (exErr || !existing) {
    return {
      ok: false,
      code: "bell_write_failed",
      reason: "Could not read back the listing_draft bell.",
      detail: exErr?.message ?? "bell missing after upsert",
    };
  }
  if (!existing.decision_id) {
    const { error: linkErr } = await service
      .from("brain_notifications")
      .update({ decision_id: decisionId })
      .eq("id", existing.id)
      .is("decision_id", null);
    if (linkErr) {
      return { ok: false, code: "bell_link_failed", reason: "Could not link the bell to its decision.", detail: linkErr.message };
    }
    return { ok: true, notificationId: existing.id, decisionId, bellCreated: false };
  }
  return { ok: true, notificationId: existing.id, decisionId: existing.decision_id, bellCreated: false };
}

/**
 * listing_preview: writes are DB-only. Text levers also READ the live eBay text with one read-only
 * get_item (never update_item) so the bell can show Current next to New. Text levers write a proposed
 * decision + listing_draft bell + one previewed brain_act_log row; lever image_gap writes a
 * propose-only bell (no act row, no Apply). Every refusal returns a reason and writes nothing.
 */
async function handleListingPreview(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  userId: string,
  ctx?: ListingCtx,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "listing_preview" };
  const bad = checkListingRequest(body);
  if (bad) return refuseListing(bad, base, {}, 400);
  const productId = typeof body.product_id === "string" ? body.product_id.trim() : "";
  if (!UUID_RE.test(productId)) return refuseListing(listingRefusal("invalid_product_id"), base, {}, 400);
  base.product_id = productId;
  const lever = typeof body.lever === "string" ? body.lever.trim() : body.lever;
  base.lever = lever ?? null;
  const isTest = body.is_test === true;
  const etDate = easternDateKey(new Date());
  // Fail closed: loadListingGuardRow reads products.ebay_do_not_list itself (never the empty-on-error helper).
  const guardLookup = await loadListingGuardRow(service, productId);
  // brain/27 phase 6: policy guard before the preview writes anything. A block refuses this SKU only.
  const policy = await policyGuard(service, {
    mode: "listing_preview",
    actType: LISTING_ACT_TYPE,
    productIds: [productId],
    text: typeof body.after_text === "string" ? body.after_text : null,
    isTest,
  }, base);
  if (policy.refusal) return policy.refusal;

  if (lever === IMAGE_GAP_LEVER) {
    const { data: product, error: pErr } = await service
      .from("products")
      .select("id, code, ebay_sku, catalog_image_url, catalog_hover_url, primary_image_url")
      .eq("id", productId)
      .maybeSingle();
    if (pErr) return refuse("product_lookup_failed", "Could not read the product, so nothing was written.", { ...base, detail: pErr.message }, 500);
    const { data: variants, error: vErr } = await service
      .from("product_variants")
      .select("sku, preview_image_url")
      .eq("product_id", productId);
    if (vErr) return refuse("variants_lookup_failed", "Could not read the variants, so nothing was written.", { ...base, detail: vErr.message }, 500);
    const { data: gallery, error: gErr } = await service
      .from("product_gallery_images")
      .select("variant_id, url, position, is_active")
      .eq("product_id", productId);
    const plan = planImageGapPreview({
      requestBody: body,
      guardLookup,
      product,
      variants: variants ?? [],
      // An unread gallery becomes a "gallery unknown" note on the proposal, never a guess.
      gallery: gErr ? null : (gallery ?? []),
      etDate,
      isTest,
    });
    if (!plan.ok) return refuseListing(plan, base);
    const w = await writeListingBell(service, plan.bell, plan.decision);
    if (!w.ok) return refuse(w.code, w.reason, { ...base, detail: w.detail }, 500);
    return json({
      ok: true,
      ...base,
      kind: "image_gap",
      propose_only: true,
      apply: false,
      sku: plan.sku,
      gaps: plan.gaps,
      notification_id: w.notificationId,
      decision_id: w.decisionId,
      dedupe_key: plan.dedupeKey,
      bell_created: w.bellCreated,
      act_log_id: null,
      is_test: isTest,
    });
  }

  // Text levers: seatbelt gate first (acts_enabled + act-type flag + cap; unreadable = refuse).
  const gate = await loadActGate(service, LISTING_ACT_TYPE);
  const { data: product, error: pErr } = await service
    .from("products")
    .select("id, code, name, ebay_sku, ebay_category_id")
    .eq("id", productId)
    .maybeSingle();
  if (pErr) return refuse("product_lookup_failed", "Could not read the product, so nothing was written.", { ...base, detail: pErr.message }, 500);
  const { data: variants, error: vErr } = await service
    .from("product_variants")
    .select("title, sku, option_name, option_value, option_values")
    .eq("product_id", productId);
  if (vErr) return refuse("variants_lookup_failed", "Could not read the variants, so nothing was written.", { ...base, detail: vErr.message }, 500);

  const plan = planTextPreview({
    requestBody: body,
    lever,
    guardLookup,
    gate: gate.ok ? { ok: true } : { ok: false, code: gate.code, reason: gate.reason },
    product,
    variants: variants ?? [],
    afterText: body.after_text,
    etDate,
    isTest,
  });
  if (!plan.ok) return refuseListing(plan, base);

  const w = await writeListingBell(service, plan.bell, plan.decision);
  if (!w.ok) return refuse(w.code, w.reason, { ...base, detail: w.detail }, 500);

  // One previewed act row per bell: a repeat preview reuses it.
  const { data: prior, error: priorErr } = await service
    .from("brain_act_log")
    .select("id")
    .eq("notification_id", w.notificationId)
    .eq("act_type", LISTING_ACT_TYPE)
    .eq("status", "previewed")
    .limit(1);
  if (priorErr) {
    return refuse("act_log_lookup_failed", "Could not check for an existing previewed act row.", {
      ...base,
      detail: priorErr.message,
      notification_id: w.notificationId,
      decision_id: w.decisionId,
    }, 500);
  }
  let actLogId: string | null = Array.isArray(prior) && prior.length ? prior[0].id : null;
  if (!actLogId) {
    const { data: actRow, error: actErr } = await service
      .from("brain_act_log")
      .insert({ ...plan.actRow, notification_id: w.notificationId, decision_id: w.decisionId, created_by: userId })
      .select("id")
      .maybeSingle();
    if (actErr) {
      return refuse(
        "act_log_insert_failed",
        "The bell was written but the previewed act row was not (the 20270201 text columns may not be applied yet).",
        { ...base, detail: actErr.message, notification_id: w.notificationId, decision_id: w.decisionId },
        500,
      );
    }
    actLogId = actRow?.id ?? null;
  }

  // Read-only: one get_item so the bell shows the current eBay text. Never blocks or changes the preview.
  let beforeText: string | null = null;
  let beforeNote: string | null = null;
  if (ctx) {
    const got = await callManageListing(ctx, { action: "get_item", sku: plan.sku });
    const live = readLiveListing(got.threw ? { success: false, error: got.threw } : got.data, plan.lever);
    if (live.ok && typeof live.beforeText === "string" && live.beforeText.trim()) {
      beforeText = live.beforeText;
    } else {
      beforeNote = "Could not read the current eBay " + plan.field + " now; it is read again at confirm.";
    }
  } else {
    beforeNote = "The live eBay text is read by get_item inside listing_confirm.";
  }
  if (beforeText !== null && w.notificationId) {
    const { data: nb } = await service.from("brain_notifications").select("payload").eq("id", w.notificationId).maybeSingle();
    const payload = nb?.payload && typeof nb.payload === "object" && !Array.isArray(nb.payload) ? nb.payload : {};
    if (payload.before_text !== beforeText) {
      const { error: pErr } = await service
        .from("brain_notifications")
        .update({
          payload: { ...payload, before_text: beforeText },
          detail: ("Current eBay " + plan.field + ": " + beforeText + ". New: " + plan.afterText).slice(0, 1000),
        })
        .eq("id", w.notificationId);
      if (pErr) console.error(LOG_PREFIX, "listing_preview_before_text_save_failed", w.notificationId, pErr.message);
    }
  }

  return json({
    ok: true,
    ...base,
    kind: "text",
    sku: plan.sku,
    lever: plan.lever,
    field: plan.field,
    before_text: beforeText,
    before_note: beforeText !== null ? null : beforeNote,
    after_text: plan.afterText,
    draft_source: plan.draftSource,
    draft_reason: plan.draftReason,
    notification_id: w.notificationId,
    decision_id: w.decisionId,
    act_log_id: actLogId,
    dedupe_key: plan.dedupeKey,
    bell_created: w.bellCreated,
    cap: gate.ok ? gate.cap : null,
    is_test: isTest,
  });
}

/**
 * listing_confirm: every check re-runs and fails closed (evaluateListingConfirm), then get_item (abort unless
 * it works), then ONE update_item with one text field + the live quantity. Never images, never end/delete.
 */
async function handleListingConfirm(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  userId: string,
  ctx: ListingCtx,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "listing_confirm" };
  const bad = checkListingRequest(body);
  if (bad) return refuseListing(bad, base, {}, 400);
  const notificationId = typeof body.notification_id === "string" ? body.notification_id.trim() : "";
  if (!UUID_RE.test(notificationId)) return refuseListing(listingRefusal("invalid_notification_id"), base, {}, 400);
  base.notification_id = notificationId;

  const { data: bell, error: bellError } = await service
    .from("brain_notifications")
    .select("id, dedupe_key, theme, sku, dismissed_at, acted_at, decision_id, payload")
    .eq("id", notificationId)
    .maybeSingle();

  // deno-lint-ignore no-explicit-any
  let actRow: any = null;
  let actRowError: unknown = null;
  if (bell && !bellError) {
    const r = await service
      .from("brain_act_log")
      .select("id, act_type, status, lever, sku, product_id, after_text")
      .eq("notification_id", notificationId)
      .eq("act_type", LISTING_ACT_TYPE)
      .eq("status", "previewed")
      .order("created_at", { ascending: false })
      .limit(1);
    actRowError = r.error ?? null;
    actRow = Array.isArray(r.data) && r.data.length ? r.data[0] : null;
  }

  // Re-read do-not-list straight from products (fail closed on error / null).
  const productId = typeof actRow?.product_id === "string" ? actRow.product_id : "";
  const guardLookup = productId ? await loadListingGuardRow(service, productId) : { row: null, error: "product_id_missing" };
  // brain/27 phase 6: policy guard re-runs on confirm (fail closed). A block refuses this SKU only.
  if (productId) {
    const policy = await policyGuard(service, {
      mode: "listing_confirm",
      actType: LISTING_ACT_TYPE,
      productIds: [productId],
      sku: typeof actRow?.sku === "string" ? actRow.sku : null,
      text: typeof actRow?.after_text === "string" ? actRow.after_text : null,
    }, base);
    if (policy.refusal) return policy.refusal;
  }

  // Seatbelts from brain_settings (acts_enabled, act_type_enabled, daily_caps). Unreadable = refuse.
  const gate = await loadActGate(service, LISTING_ACT_TYPE);

  // One open experiment per SKU (plan 07). Not read = refuse.
  let openExperiments: { rows: Array<{ id?: string | null }> | null; error: unknown } | null = null;
  // brain/45 phase 4: a waiting proposed row with the same SKU + canonical lever is activated after the write.
  let matchedExperimentId: string | null = null;
  const sku = typeof actRow?.sku === "string" ? actRow.sku.trim() : "";
  if (sku) {
    const r = await service
      .from("brain_experiments")
      .select("id, status, sku, lever")
      .eq("sku", sku)
      .in("status", [...OPEN_EXPERIMENT_STATUSES])
      .eq("is_test", false)
      .limit(20);
    const rows = Array.isArray(r.data) ? r.data : null;
    const match = rows ? matchOpenExperiments(rows, actRow?.lever) : null;
    matchedExperimentId = match && match.ok ? match.matches[sku] ?? null : null;
    openExperiments = { rows: match && match.ok ? [] : rows, error: r.error ?? null };
  }

  let decision: { status?: unknown; error?: unknown } | null = null;
  const bellDecisionId = typeof bell?.decision_id === "string" ? bell.decision_id : "";
  if (UUID_RE.test(bellDecisionId)) {
    const r = await service.from("brain_decisions").select("id, status").eq("id", bellDecisionId).maybeSingle();
    decision = r.error ? { error: r.error } : r.data ? { status: r.data.status } : null;
  }

  const plan = evaluateListingConfirm({
    requestBody: body,
    bell,
    bellError,
    actRow,
    actRowError,
    guardLookup,
    gate: gate.ok ? { ok: true } : { ok: false, code: gate.code, reason: gate.reason },
    openExperiments,
    decision,
  });
  if (!plan.ok) return refuseListing(plan, base);
  const cap = gate.ok ? gate.cap : null;
  const ids = { decision_id: plan.decisionId, sku: plan.sku, lever: plan.lever };

  if (plan.needsApprove) {
    try {
      await transitionDecision(service, plan.decisionId, "approved", "listing_confirm: Justin confirmed in the bell");
    } catch (e) {
      return refuse("decision_unavailable", "The decision could not move to approved, so nothing was changed.", {
        ...base,
        ...ids,
        detail: errMsg(e),
      });
    }
  }

  // Before-text source: our own read-only get_item. Abort unless it works (update_item would PUT blind).
  const got = await callManageListing(ctx, { action: "get_item", sku: plan.sku });
  const live = readLiveListing(got.threw ? { success: false, error: got.threw } : got.data, plan.lever);
  if (!live.ok) return refuseListing(live, base, { ...ids, cap });
  if (isNoChange(plan.lever, live.beforeText, plan.afterText)) {
    return refuseListing(listingRefusal("no_change"), base, { ...ids, before_text: live.beforeText, cap });
  }

  const built = buildUpdateItemBody({ sku: plan.sku, lever: plan.lever, afterText: plan.afterText, quantity: live.quantity });
  if (!built.ok) return refuseListing(built, base, { ...ids, cap });

  // The one live write: one text field + the live quantity.
  const put = await callManageListing(ctx, built.body);
  const wrote = !put.threw && put.httpStatus >= 200 && put.httpStatus < 300 && put.data?.success === true;

  if (!wrote) {
    const error = ("update_failed: " + (put.threw ?? `HTTP ${put.httpStatus} ${String(put.data?.error ?? "")}`.trim())).slice(0, 500);
    const { error: logErr } = await service
      .from("brain_act_log")
      .insert(buildConfirmActRow({ status: "failed", plan, beforeText: live.beforeText, notificationId, createdBy: userId, error }));
    if (logErr) console.error(LOG_PREFIX, "listing_failed_row_insert_failed", logErr.message);
    const killSwitchTripped = await tripAfterWriteFailures(service, "listing_confirm", isLoggedRealWriteFailure(!logErr, error));
    let decisionTransitionError: string | null = null;
    try {
      await transitionDecision(service, plan.decisionId, "failed", error);
    } catch (e) {
      decisionTransitionError = errMsg(e);
    }
    return refuse("update_failed", "eBay did not accept the listing change; the old text should still be live.", {
      ...base,
      ...ids,
      detail: error,
      act_logged: !logErr,
      kill_switch_tripped: killSwitchTripped,
      cap,
      ...(decisionTransitionError ? { decision_transition_error: decisionTransitionError } : {}),
    });
  }

  // Written. Bookkeeping is best-effort and reported (the change is already live).
  const bookkeepingErrors: string[] = [];
  const { data: applied, error: appliedErr } = await service
    .from("brain_act_log")
    .insert(buildConfirmActRow({ status: "applied", plan, beforeText: live.beforeText, notificationId, createdBy: userId }))
    .select("id")
    .maybeSingle();
  if (appliedErr) bookkeepingErrors.push(`act_log_insert_failed: ${appliedErr.message}`);
  const actLogId: string | null = applied?.id ?? null;

  const { error: bellActErr } = await service
    .from("brain_notifications")
    .update({ acted_at: new Date().toISOString() })
    .eq("id", notificationId)
    .is("acted_at", null);
  if (bellActErr) bookkeepingErrors.push(`bell_acted_failed: ${bellActErr.message}`);

  let decisionStatus = "approved";
  try {
    await transitionDecision(service, plan.decisionId, "acted", `listing_confirm: ${plan.lever} on ${plan.sku}`, {
      metrics_after: { lever: plan.lever, field: plan.field, act_log_id: actLogId, write: "update_item" },
    });
    decisionStatus = "acted";
  } catch (e) {
    bookkeepingErrors.push(`decision_transition_failed: ${errMsg(e)}`);
  }

  let experimentId: string | null = null;
  let windowDays: number | null = null;
  const ep = buildExperimentPlan({
    sku: plan.sku,
    lever: plan.lever,
    beforeText: live.beforeText,
    afterText: plan.afterText,
    decisionId: plan.decisionId,
    isTest: plan.isTest,
  });
  if (!ep.ok) {
    bookkeepingErrors.push(`experiment_plan_refused: ${ep.code}`);
  } else {
    windowDays = ep.windowDays;
    try {
      const pr = await proposeOrMatchExperiment(service, matchedExperimentId, ep.input as unknown as Parameters<typeof proposeExperiment>[1]);
      if (pr.ok) {
        experimentId = pr.experiment_id;
        await activateExperiment(service, {
          experiment_id: pr.experiment_id,
          act_log_id: actLogId,
          before_patch: { [plan.lever]: live.beforeText },
          after_patch: { [plan.lever]: plan.afterText },
          window_days: ep.windowDays,
        });
      } else {
        bookkeepingErrors.push(`experiment_refused: ${pr.refused}${pr.detail ? ` (${pr.detail})` : ""}`);
      }
    } catch (e) {
      bookkeepingErrors.push(`experiment_failed: ${errMsg(e)}`);
    }
  }

  if (bookkeepingErrors.length) console.error(LOG_PREFIX, "listing_confirm_bookkeeping", notificationId, bookkeepingErrors.join("; "));
  console.log(LOG_PREFIX, "listing_confirm", plan.sku, plan.lever);
  return json({
    ok: true,
    ...base,
    ...ids,
    field: plan.field,
    before_text: live.beforeText,
    after_text: plan.afterText,
    act_log_id: actLogId,
    decision_status: decisionStatus,
    experiment_id: experimentId,
    window_days: windowDays,
    cap: cap ? { ...cap, used: cap.used + 1, remaining: Math.max(0, cap.remaining - 1) } : null,
    ...(bookkeepingErrors.length ? { bookkeeping_errors: bookkeepingErrors } : {}),
  });
}
/**
 * listing_undo (phase 8): put the saved before_text back on one applied listing text act. Every check
 * re-runs and fails closed (evaluateListingUndo): applied, not an undo, under 7 days, no earlier undo,
 * still not do-not-list, settings + cap allow it. Then our own get_item (abort unless it works) and the
 * live text must still equal after_text. ONE update_item with the before_text field + the live quantity.
 * Logs a new act row with undo_of and marks the original undone. Never ends a listing, never images.
 */
async function handleListingUndo(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  userId: string,
  ctx: ListingCtx,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "listing_undo" };
  const bad = checkListingRequest(body);
  if (bad) return refuseListing(bad, base, {}, 400);
  const actLogId = typeof body.act_log_id === "string" ? body.act_log_id.trim() : "";
  if (!UUID_RE.test(actLogId)) return refuseListing(listingRefusal("invalid_act_log_id"), base, {}, 400);
  base.act_log_id = actLogId;

  const { data: actRow, error: actRowError } = await service
    .from("brain_act_log")
    .select("id, notification_id, act_type, status, lever, sku, product_id, before_text, after_text, undo_of, created_at, decision_id")
    .eq("id", actLogId)
    .maybeSingle();

  // An applied undo already pointing at this act = refuse (racing double-click). Not read = refuse.
  let priorUndos: { rows: Array<{ id?: string | null }> | null; error: unknown } | null = null;
  if (actRow && !actRowError) {
    const r = await service
      .from("brain_act_log")
      .select("id")
      .eq("undo_of", actLogId)
      .eq("status", "applied")
      .limit(1);
    priorUndos = { rows: Array.isArray(r.data) ? r.data : null, error: r.error ?? null };
  }

  // Re-read do-not-list straight from products (fail closed on error / null).
  const productId = typeof actRow?.product_id === "string" ? actRow.product_id : "";
  const guardLookup = productId ? await loadListingGuardRow(service, productId) : { row: null, error: "product_id_missing" };

  // Seatbelts: an undo is one write in the listing text family. Unreadable = refuse.
  const gate = await loadActGate(service, LISTING_ACT_TYPE);

  const plan = evaluateListingUndo({
    requestBody: body,
    actRow,
    actRowError,
    priorUndos,
    guardLookup,
    gate: gate.ok ? { ok: true } : { ok: false, code: gate.code, reason: gate.reason },
  });
  if (!plan.ok) return refuseListing(plan, base);
  const cap = gate.ok ? gate.cap : null;
  const ids = { decision_id: plan.decisionId, sku: plan.sku, lever: plan.lever };

  // Live read first (only inside this mode): abort unless it works, and the live text must still be ours.
  const got = await callManageListing(ctx, { action: "get_item", sku: plan.sku });
  const live = readLiveListing(got.threw ? { success: false, error: got.threw } : got.data, plan.lever);
  if (!live.ok) return refuseListing(live, base, { ...ids, cap });
  const drift = checkLiveMatchesApplied(plan.lever, live.beforeText, plan.appliedText);
  if (drift) return refuseListing(drift, base, { ...ids, live_text: live.beforeText, cap });

  const built = buildUpdateItemBody({ sku: plan.sku, lever: plan.lever, afterText: plan.restoreText, quantity: live.quantity });
  if (!built.ok) return refuseListing(built, base, { ...ids, cap });

  // The one live write: the saved before_text field + the live quantity.
  const put = await callManageListing(ctx, built.body);
  const wrote = !put.threw && put.httpStatus >= 200 && put.httpStatus < 300 && put.data?.success === true;

  if (!wrote) {
    const error = ("undo_failed: " + (put.threw ?? ("HTTP " + put.httpStatus + " " + String(put.data?.error ?? "")).trim())).slice(0, 500);
    const { data: failedRow, error: logErr } = await service
      .from("brain_act_log")
      .insert(buildUndoActRow({ status: "failed", plan, liveText: live.beforeText, createdBy: userId, error }))
      .select("id")
      .maybeSingle();
    if (logErr) console.error(LOG_PREFIX, "listing_undo_failed_row_insert_failed", logErr.message);
    const killSwitchTripped = await tripAfterWriteFailures(service, "listing_undo", isLoggedRealWriteFailure(!logErr, error));
    return refuse("undo_failed", "eBay did not accept the undo; the Brain text should still be live.", {
      ...base,
      ...ids,
      detail: error,
      undo_log_id: failedRow?.id ?? null,
      act_logged: !logErr,
      kill_switch_tripped: killSwitchTripped,
      cap,
    });
  }

  // Restored. Bookkeeping is best-effort and reported (the old text is already live).
  const bookkeepingErrors: string[] = [];
  const { data: undoRow, error: undoLogErr } = await service
    .from("brain_act_log")
    .insert(buildUndoActRow({ status: "applied", plan, liveText: live.beforeText, createdBy: userId }))
    .select("id")
    .maybeSingle();
  if (undoLogErr) bookkeepingErrors.push("undo_log_insert_failed: " + undoLogErr.message);

  const { data: marked, error: markErr } = await service
    .from("brain_act_log")
    .update({ status: "undone" })
    .eq("id", plan.actLogId)
    .eq("status", "applied")
    .select("id");
  if (markErr) bookkeepingErrors.push("undo_mark_failed: " + markErr.message);
  const originalMarked = !markErr && Array.isArray(marked) && marked.length > 0;

  // Experiment opened by listing_confirm: active -> reverted (plan 07: revert only when undo runs).
  let experimentClosed = 0;
  const { data: closedExp, error: expErr } = await service
    .from("brain_experiments")
    .update({ status: "reverted", outcome: "revert", closed_reason: "listing_undo", status_note: "listing_undo of act " + plan.actLogId })
    .eq("act_log_id", plan.actLogId)
    .eq("status", "active")
    .select("id");
  if (expErr) bookkeepingErrors.push("experiment_close_failed: " + expErr.message);
  else experimentClosed = Array.isArray(closedExp) ? closedExp.length : 0;

  // Decision: acted -> reverted (legal move only; anything else is left as is and reported).
  let decisionStatus: string | null = null;
  if (plan.decisionId && originalMarked) {
    try {
      const { data: dRow, error: dErr } = await service.from("brain_decisions").select("id, status").eq("id", plan.decisionId).maybeSingle();
      if (dErr) throw new Error("decision_read_failed: " + dErr.message);
      const current = String(dRow?.status || "");
      if (current === "acted" && canMove(current, "reverted")) {
        await transitionDecision(service, plan.decisionId, "reverted", "listing_undo: " + plan.lever + " on " + plan.sku + " (act " + plan.actLogId + ")");
        decisionStatus = "reverted";
      } else {
        decisionStatus = current || null;
      }
    } catch (e) {
      bookkeepingErrors.push("decision_transition_failed: " + errMsg(e));
    }
  }

  if (bookkeepingErrors.length) console.error(LOG_PREFIX, "listing_undo_bookkeeping", plan.actLogId, bookkeepingErrors.join("; "));
  console.log(LOG_PREFIX, "listing_undo", plan.sku, plan.lever, plan.actLogId);
  return json({
    ok: true,
    ...base,
    ...ids,
    field: plan.field,
    live_text_before_undo: live.beforeText,
    restored_text: plan.restoreText,
    undo_log_id: undoRow?.id ?? null,
    original_marked_undone: originalMarked,
    decision_status: decisionStatus,
    experiments_reverted: experimentClosed,
    cap: cap ? { ...cap, used: cap.used + 1, remaining: Math.max(0, cap.remaining - 1) } : null,
    ...(bookkeepingErrors.length ? { bookkeeping_errors: bookkeepingErrors } : {}),
  });
}

// ---------------------------------------------------------------------------
// brain/49-listing-text-optimizer phase 4: listing_auto (cron secret or exact service key only; checked in handle()).
// All rules and I/O live in _shared/listingTextOptimize.ts; this wrapper only injects the guarded eBay route
// (callManageListing: get_item / update_item only), the plan 27 policy guard and the OpenAI key.
// ---------------------------------------------------------------------------

async function handleListingAuto(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  ctx: ListingCtx,
): Promise<Response> {
  const r = await runListingAuto({
    service,
    callManageListing: (b) => callManageListing(ctx, b, checkListingAutoEbayAction),
    policyCheck: async (i) => {
      const p = await policyGuard(service, {
        mode: LISTING_AUTO_MODE,
        actType: LISTING_TEXT_AUTO_ACT,
        productIds: [i.productId],
        sku: i.sku,
        text: i.text,
        isTest: i.isTest,
      }, { mode: LISTING_AUTO_MODE });
      return p.refusal
        ? { ok: false, code: "policy_blocked", reason: p.result.refusal ?? "Policy guard refused this SKU.", detail: policySummary(p.result) }
        : { ok: true };
    },
    openaiKey: Deno.env.get("OPENAI_API_KEY") ?? null,
  }, body);
  console.log(LOG_PREFIX, LISTING_AUTO_MODE, String(r.body?.action ?? body?.action ?? "write"), r.body?.ok === true ? "ok" : String(r.body?.error ?? "refused"));
  return json(r.body, r.status);
}

// ---------------------------------------------------------------------------
// brain/51-listing-photo-optimizer phase 4: image_auto (cron secret or exact service key only; checked in handle()).
// All rules and I/O live in _shared/listingPhotoOptimize.ts (pure rules in listingPhotoOptimizeCore.ts); this
// wrapper only injects the image eBay route (callImageListing: get_item / update_item only).
// ---------------------------------------------------------------------------

async function handleImageAuto(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  ctx: ListingCtx,
): Promise<Response> {
  if (isCoverageAction(body?.action)) {
    const cr = await runCoverageAction(service, body, {
      callManageListing: (b) => callImageListing(ctx, b, checkImageAutoEbayAction),
      supabaseUrl: ctx.supabaseUrl,
    });
    console.log(LOG_PREFIX, IMAGE_AUTO_MODE, String(body?.action), cr.body?.ok === true ? "ok" : String(cr.body?.error ?? "refused"));
    return json(cr.body, cr.status);
  }
  const r = await runImageAuto({ service, callManageListing: (b) => callImageListing(ctx, b, checkImageAutoEbayAction) }, body);
  console.log(LOG_PREFIX, IMAGE_AUTO_MODE, String(r.body?.action ?? body?.action ?? "write"), r.body?.ok === true ? "ok" : String(r.body?.error ?? "refused"));
  return json(r.body, r.status);
}

// ---------------------------------------------------------------------------
// brain/54-price-ads-offer-optimizer phase 4: price_auto_apply (cron secret or exact service key only; checked in
// handle()). All rules and I/O live in _shared/priceOfferOptimize.ts; this wrapper only injects the plan 16 write
// route (callPriceWrite: update_offer / set_listing_ad / remove_listing_ad only), the read-only live offer GET,
// the read-only protected campaign / promotion reads, the plan 27 policy guard and the plan 09 anomaly stop.
// Away mode is checked per lever inside the module (Best Offer settings still run while away).
// ---------------------------------------------------------------------------

const MKTG_API = `${EBAY_API}/sell/marketing/v1`;

async function handlePriceAutoApply(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  ctx: ListingCtx,
): Promise<Response> {
  let token: string | null = null;
  const accessToken = async (): Promise<string> => {
    if (!token) token = await getAccessToken(createServiceClient());
    return token;
  };
  // Read-only GET of one offer (Inventory API). Never a write.
  const readLiveOffer = async (offerId: string) => {
    try {
      const res = await ebayInventoryFetch(await accessToken(), "GET", `${INV_API}/offer/${encodeURIComponent(offerId)}`);
      return { httpStatus: res.status, data: res.data, threw: null };
    } catch (e) {
      return { httpStatus: 0, data: null, threw: errMsg(e) };
    }
  };
  // Read-only GETs of the protected coin campaigns' ads and promotions. Any failed read = unknown (the module refuses).
  const readProtected = async (campaignIds: string[], promotionIds: string[]) => {
    const listingIds = new Set<string>();
    const inventoryRefs = new Set<string>();
    try {
      const t = await accessToken();
      for (const id of campaignIds) {
        let url: string | null = `${MKTG_API}/ad_campaign/${encodeURIComponent(id)}/ad?limit=500`;
        for (let page = 0; url && page < 20; page++) {
          const res = await ebayInventoryFetch(t, "GET", url);
          if (res.status === 404) return { ok: false as const, error: "campaign " + id + " not found (HTTP 404)" };
          if (!res.ok) return { ok: false as const, error: "campaign " + id + " read HTTP " + res.status };
          const d = (res.data && typeof res.data === "object" ? res.data : {}) as Record<string, unknown>;
          for (const ad of Array.isArray(d.ads) ? d.ads : []) {
            const a = (ad && typeof ad === "object" ? ad : {}) as Record<string, unknown>;
            if (a.listingId != null) listingIds.add(String(a.listingId));
            if (a.inventoryReferenceId != null) inventoryRefs.add(String(a.inventoryReferenceId));
          }
          url = typeof d.next === "string" && d.next.startsWith("https://") ? d.next : null;
        }
      }
      for (const rawId of promotionIds) {
        const id = String(rawId).includes("@") ? String(rawId) : String(rawId) + "@EBAY_US";
        const res = await ebayInventoryFetch(t, "GET", `${MKTG_API}/item_promotion/${encodeURIComponent(id)}`);
        if (res.status === 404) return { ok: false as const, error: "promotion " + id + " not found (HTTP 404)" };
        if (!res.ok) return { ok: false as const, error: "promotion " + id + " read HTTP " + res.status };
        const d = (res.data && typeof res.data === "object" ? res.data : {}) as Record<string, unknown>;
        const criteria: unknown[] = [d.inventoryCriterion];
        for (const s of Array.isArray(d.selectedInventoryDiscounts) ? d.selectedInventoryDiscounts : []) {
          criteria.push(s && typeof s === "object" ? (s as Record<string, unknown>).inventoryCriterion : null);
        }
        for (const c of criteria) {
          if (!c || typeof c !== "object") continue;
          const cr = c as Record<string, unknown>;
          if (String(cr.inventoryCriterionType ?? "") === "INVENTORY_BY_RULE") {
            return { ok: false as const, error: "promotion " + id + " is rule based (listings unresolvable)" };
          }
          for (const l of Array.isArray(cr.listingIds) ? cr.listingIds : []) listingIds.add(String(l));
          for (const it of Array.isArray(cr.inventoryItems) ? cr.inventoryItems : []) {
            const ref = (it && typeof it === "object" ? (it as Record<string, unknown>).inventoryReferenceId : null);
            if (ref != null) inventoryRefs.add(String(ref));
          }
        }
      }
    } catch (e) {
      return { ok: false as const, error: errMsg(e) };
    }
    return { ok: true as const, listingIds: [...listingIds], inventoryRefs: [...inventoryRefs] };
  };
  const r = await runPriceAutoApply({
    service,
    callPriceWrite: (c) => callPriceWrite(ctx, c),
    readLiveOffer,
    readProtected,
    policyCheck: async (i) => {
      const p = await policyGuard(service, {
        mode: PRICE_AUTO_APPLY_MODE,
        actType: i.channel === "site" ? "site_price_optimize_auto" : PRICE_ACT_TYPE,
        productIds: [i.productId],
        sku: i.sku,
        channel: i.channel,
        isTest: i.isTest,
      }, { mode: PRICE_AUTO_APPLY_MODE });
      return p.refusal
        ? { ok: false, code: "policy_blocked", reason: p.result.refusal ?? "Policy guard refused this SKU.", detail: policySummary(p.result) }
        : { ok: true };
    },
    onWriteFailure: (trigger) => tripAfterWriteFailures(service, trigger, true),
  }, body);
  console.log(LOG_PREFIX, PRICE_AUTO_APPLY_MODE, String(r.body?.action ?? body?.action ?? "write"), r.body?.ok === true ? "ok" : String(r.body?.error ?? "refused"));
  return json(r.body, r.status);
}

// ---------------------------------------------------------------------------
// Plan 15 phase 6: bundle_preview / bundle_confirm_discount / bundle_undo_discount
// (rules in _shared/brainBundleAct.ts). Lever token bundle_discount -> canonicalLever "bundle";
// experiment days only from windowFor("bundle") (inside buildBundleExperimentPlan).
// ---------------------------------------------------------------------------

/** ebay_bundle_discount act rows (every status but previewed, newest first) for the group's live promotion id. */
async function loadBundleGroupActs(
  // deno-lint-ignore no-explicit-any
  service: any,
): Promise<{ ok: true; rows: Array<Record<string, unknown>> } | { ok: false; error: string }> {
  const { data, error } = await service
    .from("brain_act_log")
    .select("after_qty, after_text, status, created_at")
    .eq("act_type", BUNDLE_ACT_TYPE)
    .in("status", ["applied", "undone", "failed"])
    .order("created_at", { ascending: false })
    .limit(200);
  if (error || !Array.isArray(data)) return { ok: false, error: error?.message ?? "rows_missing" };
  return { ok: true, rows: data };
}

/** The bundle route to ebay-manage-listing: same guarded caller, volume discount actions only. */
async function callBundleDiscount(
  ctx: ListingCtx,
  body: Record<string, unknown>,
  // deno-lint-ignore no-explicit-any
): Promise<{ httpStatus: number; data: any; threw: string | null }> {
  return await callManageListing(ctx, body, checkBundleEbayAction);
}

function refuseBundle(
  r: BundleRefusalResult,
  base: Record<string, unknown>,
  extra: Record<string, unknown> = {},
  status = 200,
): Response {
  return refuse(r.code, r.reason, { ...base, ...(r.detail ? { detail: r.detail } : {}), ...extra }, status);
}

/**
 * Decision first (keyed by the bell dedupe_key), then the bundle_draft bell carrying decision_id.
 * A repeat preview with the same key reuses both rows (no bell ever has a null decision_id).
 */
async function writeBundleBell(
  // deno-lint-ignore no-explicit-any
  service: any,
  bell: BundleBellRow,
  decision: DecisionInsert,
): Promise<BellWrite> {
  let decisionId: string;
  try {
    decisionId = (await insertDecision(service, decision)).id;
  } catch (e) {
    return {
      ok: false,
      code: "decision_log_failed",
      reason: "Could not record the bundle draft in the decision log, so no bell was written.",
      detail: errMsg(e),
    };
  }
  const up = await service
    .from("brain_notifications")
    .upsert({ ...bell, decision_id: decisionId }, { onConflict: "dedupe_key", ignoreDuplicates: true })
    .select("id");
  if (up.error) {
    return { ok: false, code: "bell_write_failed", reason: "Could not write the bundle_draft bell.", detail: up.error.message };
  }
  const rows = Array.isArray(up.data) ? up.data : [];
  if (rows.length > 0) return { ok: true, notificationId: rows[0].id, decisionId, bellCreated: true };
  const { data: existing, error: exErr } = await service
    .from("brain_notifications")
    .select("id, decision_id")
    .eq("dedupe_key", bell.dedupe_key)
    .maybeSingle();
  if (exErr || !existing) {
    return {
      ok: false,
      code: "bell_write_failed",
      reason: "Could not read back the bundle_draft bell.",
      detail: exErr?.message ?? "bell missing after upsert",
    };
  }
  if (!existing.decision_id) {
    const { error: linkErr } = await service
      .from("brain_notifications")
      .update({ decision_id: decisionId })
      .eq("id", existing.id)
      .is("decision_id", null);
    if (linkErr) {
      return { ok: false, code: "bell_link_failed", reason: "Could not link the bundle bell to its decision.", detail: linkErr.message };
    }
    return { ok: true, notificationId: existing.id, decisionId, bellCreated: false };
  }
  return { ok: true, notificationId: existing.id, decisionId: existing.decision_id, bellCreated: false };
}

/**
 * bundle_preview: DB-only. Never calls eBay. Reads brain_bundle_candidates(), products
 * (ebay_do_not_list + weight_g, fail closed) and earlier applied bundle acts (current buy-2
 * percent), runs the phase 5 draft, then writes one proposed decision + one bundle_draft bell
 * (decision_id + idempotent dedupe_key). Nothing clears = refusal with a reason, zero rows.
 */
async function handleBundlePreview(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "bundle_preview" };
  const bad = checkBundleRequest(body);
  if (bad) return refuseBundle(bad, base, {}, 400);
  const isTest = body.is_test === true;
  const etDate = easternDateKey(new Date());

  // Seatbelts first (acts_enabled + act-type flag + cap from brain_settings; unreadable = refuse).
  const gate = await loadActGate(service, BUNDLE_ACT_TYPE);
  if (!gate.ok) return refuse(gate.code, gate.reason, { ...base, is_test: isTest });

  const { data: candidates, error: candErr } = await service.rpc("brain_bundle_candidates");
  const ids = Array.isArray(candidates)
    ? candidates.map((c: { product_id?: unknown }) => c?.product_id).filter((x: unknown): x is string => typeof x === "string")
    : [];
  // Do-not-list straight from products (never the empty-on-error helper). Error = draft refuses.
  let products: unknown[] | null = [];
  let productsError: unknown = null;
  if (!candErr && ids.length) {
    const r = await service.from("products").select("id, code, ebay_do_not_list, weight_g").in("id", ids);
    products = Array.isArray(r.data) ? r.data : null;
    productsError = r.error ?? null;
  }
  const { data: acts, error: actsErr } = await service
    .from("brain_act_log")
    .select("after_qty, after_text, created_at, status")
    .eq("act_type", BUNDLE_ACT_TYPE)
    .in("status", ["applied", "undone", "failed"])
    .order("created_at", { ascending: false })
    .limit(200);

  const plan = planBundlePreview({
    requestBody: body,
    gate: { ok: true },
    candidates: candErr ? null : (candidates ?? []),
    candidatesError: candErr ?? null,
    // deno-lint-ignore no-explicit-any
    products: products as any,
    productsError,
    acts: actsErr ? null : (acts ?? []),
    actsError: actsErr ?? null,
    etDate,
    isTest,
  });
  if (!plan.ok) {
    const refusals = (plan as { refusals?: unknown }).refusals;
    return refuseBundle(plan, base, { rows_written: 0, ...(Array.isArray(refusals) ? { refusals } : {}), is_test: isTest });
  }

  // brain/27 phase 6: policy guard on every product of the draft before its bell. A block refuses this draft only.
  const policy = await policyGuard(service, {
    mode: "bundle_preview",
    actType: String(plan.kind) === "new_pack" ? BUNDLE_CREATE_ACT_TYPE : BUNDLE_ACT_TYPE,
    productIds: policyProductIdsFromPayload(plan.bell.payload),
    sku: plan.sku,
    isTest,
  }, base);
  if (policy.refusal) return policy.refusal;

  const w = await writeBundleBell(service, plan.bell, plan.decision);
  if (!w.ok) return refuse(w.code, w.reason, { ...base, detail: w.detail }, 500);
  return json({
    ok: true,
    ...base,
    kind: plan.kind,
    sku: plan.sku,
    lever: plan.bell.payload.lever,
    proposal: plan.bell.payload,
    notification_id: w.notificationId,
    decision_id: w.decisionId,
    dedupe_key: plan.dedupeKey,
    bell_created: w.bellCreated,
    refusals: plan.refusals,
    cap: gate.cap,
    is_test: isTest,
  });
}

/**
 * bundle_confirm_discount: every check re-runs and fails closed (evaluateBundleConfirm: do-not-list
 * for every member, settings gate + cap, one open experiment per member SKU, decision), then
 * get_volume_discount (abort unless it works and the live percent still equals the draft's
 * previous percent), then ONE update_volume_discount (create_volume_discount only when no
 * promotion exists). The previous percent is stored on the act row (before_qty).
 */
async function handleBundleConfirmDiscount(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  userId: string,
  ctx: ListingCtx,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "bundle_confirm_discount" };
  const bad = checkBundleRequest(body);
  if (bad) return refuseBundle(bad, base, {}, 400);
  const notificationId = typeof body.notification_id === "string" ? body.notification_id.trim() : "";
  if (!UUID_RE.test(notificationId)) return refuseBundle(bundleRefusal("invalid_notification_id"), base, {}, 400);
  base.notification_id = notificationId;

  const { data: bell, error: bellError } = await service
    .from("brain_notifications")
    .select("id, dedupe_key, theme, sku, dismissed_at, acted_at, decision_id, payload")
    .eq("id", notificationId)
    .maybeSingle();
  const payload = bell?.payload && typeof bell.payload === "object" ? bell.payload : {};
  const draft = readDiscountPayload(payload);
  // brain/27 phase 6: policy guard on every member (fail closed). A block refuses this draft only.
  if (draft.ok) {
    const policy = await policyGuard(service, {
      mode: "bundle_confirm_discount",
      actType: BUNDLE_ACT_TYPE,
      productIds: draft.memberProductIds,
      sku: draft.sku,
    }, base);
    if (policy.refusal) return policy.refusal;
  }

  // Do-not-list for every member, straight from products (fail closed on error / missing / null).
  let guard: { rows: unknown[] | null; error: unknown } | null = null;
  if (draft.ok) {
    const r = await service.from("products").select("id, code, ebay_do_not_list").in("id", draft.memberProductIds);
    guard = { rows: Array.isArray(r.data) ? r.data : null, error: r.error ?? null };
  }

  // Seatbelts from brain_settings (acts_enabled, act_type_enabled, daily_caps). Unreadable = refuse.
  const gate = await loadActGate(service, BUNDLE_ACT_TYPE);

  // One open experiment per SKU (plan 07), checked on every member SKU. Not read = refuse.
  let openExperiments: { rows: Array<{ id?: string | null }> | null; error: unknown } | null = null;
  // brain/45 phase 4: a waiting proposed row with the same SKU + canonical lever is activated after the write.
  let matchedExperimentId: string | null = null;
  if (draft.ok) {
    const r = await service
      .from("brain_experiments")
      .select("id, status, sku, lever")
      .in("sku", draft.memberSkus)
      .in("status", [...BUNDLE_OPEN_EXPERIMENT_STATUSES])
      .eq("is_test", false)
      .limit(50);
    const rows = Array.isArray(r.data) ? r.data : null;
    const match = rows ? matchOpenExperiments(rows, "bundle_discount") : null;
    matchedExperimentId = match && match.ok ? match.matches[draft.sku] ?? null : null;
    openExperiments = { rows: match && match.ok ? [] : rows, error: r.error ?? null };
  }

  let decision: { status?: unknown; error?: unknown } | null = null;
  const bellDecisionId = typeof bell?.decision_id === "string" ? bell.decision_id : "";
  if (UUID_RE.test(bellDecisionId)) {
    const r = await service.from("brain_decisions").select("id, status").eq("id", bellDecisionId).maybeSingle();
    decision = r.error ? { error: r.error } : r.data ? { status: r.data.status } : null;
  }

  const plan = evaluateBundleConfirm({
    requestBody: body,
    bell,
    bellError,
    // deno-lint-ignore no-explicit-any
    guard: guard as any,
    gate: gate.ok ? { ok: true } : { ok: false, code: gate.code, reason: gate.reason },
    openExperiments,
    decision,
  });
  if (!plan.ok) return refuseBundle(plan, base);
  const cap = gate.ok ? gate.cap : null;

  // The group's live promotion id: an end-and-recreate moves the group to a new id (newest act row).
  const groupActs = await loadBundleGroupActs(service);
  if (!groupActs.ok) return refuseBundle(bundleRefusal("act_log_lookup_failed"), base, { decision_id: plan.decisionId, cap });
  const resolved = resolveGroupPromotion(groupPromotionsFromActs(groupActs.rows), plan.groupKey, plan.promotionId);
  if (!resolved.ok) return refuseBundle(resolved, base, { decision_id: plan.decisionId, cap });
  const livePromotionId = resolved.promotionId;
  const ids = { decision_id: plan.decisionId, sku: plan.sku, lever: BUNDLE_LEVER_TOKEN, promotion_id: livePromotionId };

  if (plan.needsApprove) {
    try {
      await transitionDecision(service, plan.decisionId, "approved", "bundle_confirm_discount: Justin confirmed in the bell");
    } catch (e) {
      return refuse("decision_unavailable", "The decision could not move to approved, so nothing was changed.", {
        ...base,
        ...ids,
        detail: errMsg(e),
      });
    }
  }

  // Previous percent: read live with get_volume_discount when a promotion exists (abort unless it works).
  let previousPercent = 0;
  let writeMode: "update" | "replace" = "update";
  if (livePromotionId) {
    const got = await callBundleDiscount(ctx, { action: "get_volume_discount", promotionId: livePromotionId });
    const liveResp = got.threw ? { success: false, error: got.threw } : got.data;
    const live = readLivePercent(liveResp);
    if (!live.ok) return refuseBundle(live, base, { ...ids, cap });
    // RUNNING/PAUSED cannot be edited in place (eBay 38232) -> end-and-recreate (replace_promotion_discount).
    const wm = discountWriteMode(liveResp);
    if (!wm.ok) return refuseBundle(wm, base, { ...ids, cap });
    writeMode = wm.mode;
    if (Math.round(live.percent) === plan.proposedPercent) {
      return refuseBundle(bundleRefusal("no_change"), base, { ...ids, live_percent: live.percent, cap });
    }
    if (Math.round(live.percent) !== plan.previousPercent) {
      return refuseBundle(bundleRefusal("live_percent_changed"), base, { ...ids, live_percent: live.percent, cap });
    }
    previousPercent = Math.round(live.percent);
  }

  const built = buildDiscountWriteBody({
    promotionId: livePromotionId,
    listingId: plan.listingId,
    productCode: plan.sku,
    percent: plan.proposedPercent,
    mode: writeMode,
    expectPercent: previousPercent,
  });
  if (!built.ok) return refuseBundle(built, base, { ...ids, cap });

  // The one live write: replace_promotion_discount (RUNNING/PAUSED: end-and-recreate with restore on failure),
  // update_volume_discount (SCHEDULED/DRAFT), or create_volume_discount when no promotion exists.
  const put = await callBundleDiscount(ctx, built.body as unknown as Record<string, unknown>);
  const outcome = discountWriteOutcome(built.body as unknown as { action: string; promotionId?: string | null }, put);
  const wrote = outcome.wrote;
  const promotionId = livePromotionId ?? outcome.afterPromotionId;
  const newPromotionId = outcome.afterPromotionId;
  const replaceExtra = outcome.replace ? { replace: outcome.replace } : null;
  const snapshotExtra = outcome.snapshot ? { snapshot: outcome.snapshot } : null;

  if (!wrote || !promotionId || !newPromotionId) {
    const error = ("discount_update_failed: " + (outcome.error ?? "unknown")).slice(0, 500);
    const { error: logErr } = await service
      .from("brain_act_log")
      .insert(buildBundleActRow({
        status: "failed",
        plan,
        promotionId: promotionId || "unknown",
        previousPercent,
        newPercent: plan.proposedPercent,
        notificationId,
        createdBy: userId,
        error,
        afterPromotionId: outcome.replaced ? outcome.afterPromotionId : (promotionId || "unknown"),
        beforeExtra: snapshotExtra,
        afterExtra: replaceExtra,
      }));
    if (logErr) console.error(LOG_PREFIX, "bundle_failed_row_insert_failed", logErr.message);
    const killSwitchTripped = await tripAfterWriteFailures(service, "bundle_confirm_discount", isLoggedRealWriteFailure(!logErr, error));
    let decisionTransitionError: string | null = null;
    try {
      await transitionDecision(service, plan.decisionId, "failed", error);
    } catch (e) {
      decisionTransitionError = errMsg(e);
    }
    const failReason = !outcome.replaced
      ? "eBay did not accept the buy-2 change; the old percent should still be live."
      : outcome.restored
        ? "eBay did not accept the new " + plan.proposedPercent + "% promotion; the original " + previousPercent + "% promotion was put back and verified" +
          (outcome.afterPromotionId && outcome.afterPromotionId !== livePromotionId ? " (new id " + outcome.afterPromotionId + ")." : ".")
        : outcome.afterPromotionId === livePromotionId && outcome.code !== "restore_failed"
          ? "eBay did not accept the buy-2 change before anything was paused; the old percent should still be live."
          : "The buy-2 change failed and the original promotion could NOT be verified back. Check Seller Hub > Discounts now.";
    return refuse("discount_update_failed", failReason, {
      ...base,
      ...ids,
      detail: error,
      replaced: outcome.replaced,
      restored: outcome.restored,
      live_promotion_id: outcome.afterPromotionId || null,
      replace_log: outcome.replace,
      act_logged: !logErr,
      kill_switch_tripped: killSwitchTripped,
      cap,
      ...(decisionTransitionError ? { decision_transition_error: decisionTransitionError } : {}),
    });
  }

  // Written. Bookkeeping is best-effort and reported (the change is already live).
  const bookkeepingErrors: string[] = [];
  const { data: applied, error: appliedErr } = await service
    .from("brain_act_log")
    .insert(buildBundleActRow({
      status: "applied",
      plan,
      promotionId,
      previousPercent,
      newPercent: plan.proposedPercent,
      notificationId,
      createdBy: userId,
      afterPromotionId: newPromotionId,
      beforeExtra: snapshotExtra,
      afterExtra: replaceExtra,
    }))
    .select("id")
    .maybeSingle();
  if (appliedErr) bookkeepingErrors.push(`act_log_insert_failed: ${appliedErr.message}`);
  const actLogId: string | null = applied?.id ?? null;

  const { error: bellActErr } = await service
    .from("brain_notifications")
    .update({ acted_at: new Date().toISOString() })
    .eq("id", notificationId)
    .is("acted_at", null);
  if (bellActErr) bookkeepingErrors.push(`bell_acted_failed: ${bellActErr.message}`);

  let decisionStatus = "approved";
  try {
    await transitionDecision(service, plan.decisionId, "acted", `bundle_confirm_discount: ${plan.groupKey ?? "buy-2"} ${previousPercent}% -> ${plan.proposedPercent}%`, {
      metrics_after: {
        lever: BUNDLE_LEVER_TOKEN,
        promotion_id: newPromotionId,
        previous_promotion_id: promotionId,
        replaced: outcome.replaced,
        previous_percent: previousPercent,
        new_percent: plan.proposedPercent,
        act_log_id: actLogId,
        write: built.body.action,
      },
    });
    decisionStatus = "acted";
  } catch (e) {
    bookkeepingErrors.push(`decision_transition_failed: ${errMsg(e)}`);
  }

  let experimentId: string | null = null;
  let windowDays: number | null = null;
  const ep = buildBundleExperimentPlan({
    sku: plan.sku,
    previousPercent,
    newPercent: plan.proposedPercent,
    promotionId,
    afterPromotionId: newPromotionId,
    groupKey: plan.groupKey,
    decisionId: plan.decisionId,
    isTest: plan.isTest,
  });
  if (!ep.ok) {
    bookkeepingErrors.push(`experiment_plan_refused: ${ep.code}`);
  } else {
    windowDays = ep.windowDays;
    try {
      const pr = await proposeOrMatchExperiment(service, matchedExperimentId, ep.input as unknown as Parameters<typeof proposeExperiment>[1]);
      if (pr.ok) {
        experimentId = pr.experiment_id;
        await activateExperiment(service, {
          experiment_id: pr.experiment_id,
          act_log_id: actLogId,
          before_patch: { buy2_percent: previousPercent, promotion_id: promotionId },
          after_patch: { buy2_percent: plan.proposedPercent, promotion_id: newPromotionId },
          window_days: ep.windowDays,
        });
      } else {
        bookkeepingErrors.push(`experiment_refused: ${pr.refused}${pr.detail ? ` (${pr.detail})` : ""}`);
      }
    } catch (e) {
      bookkeepingErrors.push(`experiment_failed: ${errMsg(e)}`);
    }
  }

  if (bookkeepingErrors.length) console.error(LOG_PREFIX, "bundle_confirm_bookkeeping", notificationId, bookkeepingErrors.join("; "));
  console.log(LOG_PREFIX, "bundle_confirm_discount", plan.groupKey, previousPercent, "->", plan.proposedPercent);
  return json({
    ok: true,
    ...base,
    ...ids,
    promotion_id: newPromotionId,
    previous_promotion_id: promotionId,
    replaced: outcome.replaced,
    replace_log: outcome.replace,
    write: built.body.action,
    previous_percent: previousPercent,
    new_percent: plan.proposedPercent,
    act_log_id: actLogId,
    decision_status: decisionStatus,
    experiment_id: experimentId,
    window_days: windowDays,
    is_test: plan.isTest,
    cap: cap ? { ...cap, used: cap.used + 1, remaining: Math.max(0, cap.remaining - 1) } : null,
    ...(bookkeepingErrors.length ? { bookkeeping_errors: bookkeepingErrors } : {}),
  });
}

/**
 * bundle_undo_discount: put the stored previous percent (act row before_qty) back with ONE
 * update_volume_discount. Every check re-runs and fails closed (evaluateBundleUndo): applied,
 * not an undo, no earlier undo, do-not-list for every member, settings + cap. Then
 * get_volume_discount (abort unless it works) and the live percent must still equal what Brain
 * wrote. Logs a new act row with undo_of, marks the original undone, reverts the open experiment
 * and moves the decision acted -> reverted. Never ends a listing.
 */
async function handleBundleUndoDiscount(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  userId: string,
  ctx: ListingCtx,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "bundle_undo_discount" };
  const bad = checkBundleRequest(body);
  if (bad) return refuseBundle(bad, base, {}, 400);
  const actLogId = typeof body.act_log_id === "string" ? body.act_log_id.trim() : "";
  if (!UUID_RE.test(actLogId)) return refuseBundle(bundleRefusal("invalid_act_log_id"), base, {}, 400);
  base.act_log_id = actLogId;

  const { data: actRow, error: actRowError } = await service
    .from("brain_act_log")
    .select("id, notification_id, act_type, status, lever, sku, product_id, before_qty, after_qty, before_text, after_text, undo_of, created_at, decision_id")
    .eq("id", actLogId)
    .maybeSingle();

  // An applied undo already pointing at this act = refuse (racing double-click). Not read = refuse.
  let priorUndos: { rows: Array<{ id?: string | null }> | null; error: unknown } | null = null;
  let guard: { rows: unknown[] | null; error: unknown } | null = null;
  if (actRow && !actRowError) {
    const r = await service
      .from("brain_act_log")
      .select("id")
      .eq("undo_of", actLogId)
      .eq("status", "applied")
      .limit(1);
    priorUndos = { rows: Array.isArray(r.data) ? r.data : null, error: r.error ?? null };
    // Do-not-list for every member, straight from products (fail closed).
    const memberIds = memberIdsFromActRow(actRow);
    const g = await service.from("products").select("id, code, ebay_do_not_list").in("id", memberIds);
    guard = { rows: Array.isArray(g.data) ? g.data : null, error: g.error ?? null };
  }

  // Seatbelts: an undo is one write in the bundle discount family. Unreadable = refuse.
  const gate = await loadActGate(service, BUNDLE_ACT_TYPE);

  const plan = evaluateBundleUndo({
    requestBody: body,
    actRow,
    actRowError,
    priorUndos,
    // deno-lint-ignore no-explicit-any
    guard: guard as any,
    gate: gate.ok ? { ok: true } : { ok: false, code: gate.code, reason: gate.reason },
  });
  if (!plan.ok) return refuseBundle(plan, base);
  const cap = gate.ok ? gate.cap : null;
  const ids = { decision_id: plan.decisionId, sku: plan.sku, lever: BUNDLE_LEVER_TOKEN, promotion_id: plan.promotionId };

  // The act's promotion must still be the group's live one (a later replace moved the group to a new id).
  const groupActs = await loadBundleGroupActs(service);
  if (!groupActs.ok) return refuseBundle(bundleRefusal("act_log_lookup_failed"), base, { ...ids, cap });
  const resolved = resolveGroupPromotion(groupPromotionsFromActs(groupActs.rows), plan.groupKey, plan.promotionId);
  if (!resolved.ok) return refuseBundle(resolved, base, { ...ids, cap });
  if (resolved.promotionId !== plan.promotionId) {
    return refuseBundle(bundleRefusal("promotion_replaced", null, String(resolved.promotionId)), base, { ...ids, cap });
  }

  // Live read first: abort unless it works, and the live percent must still be ours.
  const got = await callBundleDiscount(ctx, { action: "get_volume_discount", promotionId: plan.promotionId });
  const liveResp = got.threw ? { success: false, error: got.threw } : got.data;
  const live = readLivePercent(liveResp);
  if (!live.ok) return refuseBundle(live, base, { ...ids, cap });
  const drift = checkLivePercentMatches(live.percent, plan.appliedPercent);
  if (drift) return refuseBundle(drift, base, { ...ids, live_percent: live.percent, cap });
  const wm = discountWriteMode(liveResp);
  if (!wm.ok) return refuseBundle(wm, base, { ...ids, cap });

  const built = buildDiscountWriteBody({ promotionId: plan.promotionId, percent: plan.restorePercent, mode: wm.mode, expectPercent: plan.appliedPercent });
  if (!built.ok) return refuseBundle(built, base, { ...ids, cap });

  // The one live write: the stored previous percent back (replace_promotion_discount on a RUNNING/PAUSED
  // promo = end-and-recreate with restore on failure; update_volume_discount on SCHEDULED/DRAFT).
  const put = await callBundleDiscount(ctx, built.body as unknown as Record<string, unknown>);
  const outcome = discountWriteOutcome(built.body as unknown as { action: string; promotionId?: string | null }, put);
  const wrote = outcome.wrote && !!outcome.afterPromotionId;
  const replaceExtra = outcome.replace ? { replace: outcome.replace } : null;
  const snapshotExtra = outcome.snapshot ? { snapshot: outcome.snapshot } : null;

  if (!wrote) {
    const error = ("undo_failed: " + (outcome.error ?? "unknown")).slice(0, 500);
    const { data: failedRow, error: logErr } = await service
      .from("brain_act_log")
      .insert(buildBundleUndoActRow({
        status: "failed", plan, createdBy: userId, error,
        afterPromotionId: outcome.replaced ? outcome.afterPromotionId : plan.promotionId,
        beforeExtra: snapshotExtra,
        afterExtra: replaceExtra,
      }))
      .select("id")
      .maybeSingle();
    if (logErr) console.error(LOG_PREFIX, "bundle_undo_failed_row_insert_failed", logErr.message);
    const killSwitchTripped = await tripAfterWriteFailures(service, "bundle_undo_discount", isLoggedRealWriteFailure(!logErr, error));
    const undoReason = !outcome.replaced
      ? "eBay did not accept the undo; the Brain buy-2 percent should still be live."
      : outcome.restored
        ? "eBay did not accept the restored " + plan.restorePercent + "% promotion; the " + plan.appliedPercent + "% promotion was put back and verified."
        : outcome.afterPromotionId === plan.promotionId && outcome.code !== "restore_failed"
          ? "eBay did not accept the undo before anything was paused; the Brain buy-2 percent should still be live."
          : "The undo failed and the promotion could NOT be verified back. Check Seller Hub > Discounts now.";
    return refuse("undo_failed", undoReason, {
      ...base,
      ...ids,
      detail: error,
      replaced: outcome.replaced,
      restored: outcome.restored,
      live_promotion_id: outcome.afterPromotionId || null,
      replace_log: outcome.replace,
      undo_log_id: failedRow?.id ?? null,
      act_logged: !logErr,
      kill_switch_tripped: killSwitchTripped,
      cap,
    });
  }

  // Restored. Bookkeeping is best-effort and reported (the old percent is already live).
  const bookkeepingErrors: string[] = [];
  const { data: undoRow, error: undoLogErr } = await service
    .from("brain_act_log")
    .insert(buildBundleUndoActRow({ status: "applied", plan, createdBy: userId, afterPromotionId: outcome.afterPromotionId, beforeExtra: snapshotExtra, afterExtra: replaceExtra }))
    .select("id")
    .maybeSingle();
  if (undoLogErr) bookkeepingErrors.push("undo_log_insert_failed: " + undoLogErr.message);

  const { data: marked, error: markErr } = await service
    .from("brain_act_log")
    .update({ status: "undone" })
    .eq("id", plan.actLogId)
    .eq("status", "applied")
    .select("id");
  if (markErr) bookkeepingErrors.push("undo_mark_failed: " + markErr.message);
  const originalMarked = !markErr && Array.isArray(marked) && marked.length > 0;

  // Experiment opened by bundle_confirm_discount: active -> reverted (plan 07: revert only when undo runs).
  let experimentClosed = 0;
  const { data: closedExp, error: expErr } = await service
    .from("brain_experiments")
    .update({ status: "reverted", outcome: "revert", closed_reason: "bundle_undo_discount", status_note: "bundle_undo_discount of act " + plan.actLogId })
    .eq("act_log_id", plan.actLogId)
    .eq("status", "active")
    .select("id");
  if (expErr) bookkeepingErrors.push("experiment_close_failed: " + expErr.message);
  else experimentClosed = Array.isArray(closedExp) ? closedExp.length : 0;

  // Decision: acted -> reverted (legal move only; anything else is left as is and reported).
  let decisionStatus: string | null = null;
  if (plan.decisionId && originalMarked) {
    try {
      const { data: dRow, error: dErr } = await service.from("brain_decisions").select("id, status").eq("id", plan.decisionId).maybeSingle();
      if (dErr) throw new Error("decision_read_failed: " + dErr.message);
      const current = String(dRow?.status || "");
      if (current === "acted" && canMove(current, "reverted")) {
        await transitionDecision(service, plan.decisionId, "reverted", "bundle_undo_discount: " + plan.appliedPercent + "% -> " + plan.restorePercent + "% (act " + plan.actLogId + ")");
        decisionStatus = "reverted";
      } else {
        decisionStatus = current || null;
      }
    } catch (e) {
      bookkeepingErrors.push("decision_transition_failed: " + errMsg(e));
    }
  }

  if (bookkeepingErrors.length) console.error(LOG_PREFIX, "bundle_undo_bookkeeping", plan.actLogId, bookkeepingErrors.join("; "));
  console.log(LOG_PREFIX, "bundle_undo_discount", plan.promotionId, plan.appliedPercent, "->", plan.restorePercent);
  return json({
    ok: true,
    ...base,
    ...ids,
    live_percent_before_undo: live.percent,
    restored_percent: plan.restorePercent,
    promotion_id: outcome.afterPromotionId,
    previous_promotion_id: plan.promotionId,
    replaced: outcome.replaced,
    replace_log: outcome.replace,
    undo_log_id: undoRow?.id ?? null,
    original_marked_undone: originalMarked,
    decision_status: decisionStatus,
    experiments_reverted: experimentClosed,
    cap: cap ? { ...cap, used: cap.used + 1, remaining: Math.max(0, cap.remaining - 1) } : null,
    ...(bookkeepingErrors.length ? { bookkeeping_errors: bookkeepingErrors } : {}),
  });
}

// ---------------------------------------------------------------------------
// Plan 15 phase 7: bundle_confirm_create (rules in _shared/brainBundleCreate.ts).
// NO UNDO: no_undo: create is not reversed by ending the listing. This plan has no end / take-down path
// for a create; mode undo (and bundle_undo_discount) on an ebay_bundle_create row refuses no_undo, and
// every create act row carries NO_UNDO_NOTE in its error field. Lever new_bundle (no experiment).
// ---------------------------------------------------------------------------

/** The create route to ebay-manage-listing: same guarded caller, create_item / create_offer / publish only. */
async function callBundleCreate(
  ctx: ListingCtx,
  body: Record<string, unknown>,
  // deno-lint-ignore no-explicit-any
): Promise<{ httpStatus: number; data: any; threw: string | null }> {
  return await callManageListing(ctx, body, checkBundleCreateEbayAction);
}

/**
 * bundle_confirm_create: confirm a new_pack bundle_draft bell. Every check re-runs and fails closed
 * (evaluateBundleCreate: pack shell + one variant + virtual_bundle rules = 2 x the single, do-not-list for
 * the shell and every component, settings gate acts_enabled + ebay_bundle_create flag + daily cap, one open
 * experiment per SKU, decision). Qty is get_channel_sync_available_qty for the pack variant ONLY (null or
 * error refuses). Then, in order: create_item -> create_offer -> publish. A failed step stops the chain, is
 * logged (failed act row + decision failed) and nothing is rolled back.
 * no_undo: create is not reversed by ending the listing (the act row's error field says so).
 */
async function handleBundleConfirmCreate(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  userId: string,
  ctx: ListingCtx,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: BUNDLE_CREATE_MODE, undo: "none", note: NO_UNDO_NOTE };
  const bad = checkBundleCreateRequest(body);
  if (bad) return refuseBundle(bad, base, {}, 400);
  const notificationId = typeof body.notification_id === "string" ? body.notification_id.trim() : "";
  if (!UUID_RE.test(notificationId)) return refuseBundle(createRefusal("invalid_notification_id"), base, {}, 400);
  base.notification_id = notificationId;

  const { data: bell, error: bellError } = await service
    .from("brain_notifications")
    .select("id, dedupe_key, theme, sku, dismissed_at, acted_at, decision_id, payload")
    .eq("id", notificationId)
    .maybeSingle();
  const payload = bell?.payload && typeof bell.payload === "object" ? bell.payload : {};
  const draft = readCreatePayload(payload);

  // Pack shell (<single code>B), its one variant, and its virtual_bundle components. DB reads only.
  let shell: { row: Record<string, unknown> | null; error: unknown } | null = null;
  let variants: { rows: Array<{ id?: unknown; is_active?: unknown }> | null; error: unknown } | null = null;
  let gallery: { rows: unknown[] | null; error: unknown } | null = null;
  let rules: { rows: unknown[] | null; error: unknown } | null = null;
  let componentVariants: { rows: unknown[] | null; error: unknown } | null = null;
  let guard: { rows: unknown[] | null; error: unknown } | null = null;
  let qtyRead: { data: unknown; error: unknown } | null = null;
  if (draft.ok) {
    const s = await service.from("products").select("*").eq("code", draft.packCode).maybeSingle();
    shell = { row: s.data ?? null, error: s.error ?? null };
    const packProductId = typeof s.data?.id === "string" ? s.data.id : null;
    if (packProductId) {
      const v = await service.from("product_variants").select("id, product_id, is_active").eq("product_id", packProductId);
      variants = { rows: Array.isArray(v.data) ? v.data : null, error: v.error ?? null };
      const gi = await service.from("product_gallery_images").select("url, is_active").eq("product_id", packProductId);
      gallery = { rows: Array.isArray(gi.data) ? gi.data : null, error: gi.error ?? null };
    }
    const { packVariantId } = shellIdsFrom({ shell, variants });
    if (packVariantId) {
      const r = await service
        .from("inventory_bundle_rules")
        .select("component_variant_id, component_qty, rule_type, is_active")
        .eq("bundle_variant_id", packVariantId)
        .eq("rule_type", "virtual_bundle")
        .eq("is_active", true);
      rules = { rows: Array.isArray(r.data) ? r.data : null, error: r.error ?? null };
      const compIds = (rules.rows ?? [])
        .map((x) => (x as { component_variant_id?: unknown })?.component_variant_id)
        .filter((x): x is string => typeof x === "string");
      if (!rules.error && compIds.length) {
        const cv = await service.from("product_variants").select("id, product_id").in("id", compIds);
        componentVariants = { rows: Array.isArray(cv.data) ? cv.data : null, error: cv.error ?? null };
      }
      // Channel qty: get_channel_sync_available_qty ONLY (null or error refuses in evaluateBundleCreate).
      const q = await service.rpc(BUNDLE_CREATE_QTY_RPC, { p_variant_id: packVariantId });
      qtyRead = { data: q.data ?? null, error: q.error ?? null };
    }
    // Do-not-list for the shell and every component, straight from products (fail closed).
    const compProductIds = (componentVariants?.rows ?? [])
      .map((x) => (x as { product_id?: unknown })?.product_id)
      .filter((x): x is string => typeof x === "string");
    const dnlIds = [...new Set([...(packProductId ? [packProductId] : []), draft.singleProductId, ...compProductIds])];
    const g = await service.from("products").select("id, code, ebay_do_not_list").in("id", dnlIds);
    guard = { rows: Array.isArray(g.data) ? g.data : null, error: g.error ?? null };
    // brain/27 phase 6: policy guard on the shell and every component (fail closed). A block refuses this pack only.
    const policy = await policyGuard(service, {
      mode: "bundle_confirm_create",
      actType: BUNDLE_CREATE_ACT_TYPE,
      productIds: dnlIds,
      sku: draft.packCode,
    }, base);
    if (policy.refusal) return policy.refusal;
  }

  // Seatbelts from brain_settings (acts_enabled, act_type_enabled.ebay_bundle_create, daily_caps). Unreadable = refuse.
  const gate = await loadActGate(service, BUNDLE_CREATE_ACT_TYPE);

  // One open experiment per SKU (plan 07): the single and the pack SKU. Not read = refuse.
  let openExperiments: { rows: Array<{ id?: string | null }> | null; error: unknown } | null = null;
  if (draft.ok) {
    const r = await service
      .from("brain_experiments")
      .select("id, status, sku")
      .in("sku", [draft.singleSku, draft.packCode])
      .in("status", [...BUNDLE_CREATE_OPEN_EXPERIMENT_STATUSES])
      .eq("is_test", false)
      .limit(1);
    openExperiments = { rows: Array.isArray(r.data) ? r.data : null, error: r.error ?? null };
  }

  let decision: { status?: unknown; lever?: unknown; error?: unknown } | null = null;
  const bellDecisionId = typeof bell?.decision_id === "string" ? bell.decision_id : "";
  if (UUID_RE.test(bellDecisionId)) {
    const r = await service.from("brain_decisions").select("id, status, lever").eq("id", bellDecisionId).maybeSingle();
    decision = r.error ? { error: r.error } : r.data ? { status: r.data.status, lever: r.data.lever } : null;
  }

  const plan = evaluateBundleCreate({
    requestBody: body,
    bell,
    bellError,
    shell,
    // deno-lint-ignore no-explicit-any
    variants: variants as any,
    // deno-lint-ignore no-explicit-any
    gallery: gallery as any,
    // deno-lint-ignore no-explicit-any
    rules: rules as any,
    // deno-lint-ignore no-explicit-any
    componentVariants: componentVariants as any,
    // deno-lint-ignore no-explicit-any
    guard: guard as any,
    gate: gate.ok ? { ok: true } : { ok: false, code: gate.code, reason: gate.reason },
    openExperiments,
    decision,
    qty: qtyRead,
  });
  if (!plan.ok) return refuseBundle(plan, base);
  const cap = gate.ok ? gate.cap : null;
  const ids = { decision_id: plan.decisionId, sku: plan.packCode, single_sku: plan.singleSku, lever: BUNDLE_CREATE_LEVER, qty: plan.qty, price_cents: plan.priceCents };

  // Decision lever new_bundle (an older bell's decision may still say bundle), then approve.
  if (plan.needsLeverFix) {
    const { error: leverErr } = await service.from("brain_decisions").update({ lever: BUNDLE_CREATE_LEVER }).eq("id", plan.decisionId);
    if (leverErr) {
      return refuse("decision_unavailable", "The decision lever could not be set to new_bundle, so nothing was created.", { ...base, ...ids, detail: leverErr.message });
    }
  }
  if (plan.needsApprove) {
    try {
      await transitionDecision(service, plan.decisionId, "approved", "bundle_confirm_create: Justin confirmed in the bell");
    } catch (e) {
      return refuse("decision_unavailable", "The decision could not move to approved, so nothing was created.", { ...base, ...ids, detail: errMsg(e) });
    }
  }

  // Live writes, in order: create_item -> create_offer -> publish. Stop at the first failure; no rollback.
  const stepsDone: string[] = [];
  let offerId: string | null = null;
  let listingId: string | null = null;
  let failure: string | null = null;
  const itemCall = await callBundleCreate(ctx, buildCreateItemBody(plan));
  const itemRes = readStepResult("create_item", itemCall);
  if (!itemRes.ok) failure = itemRes.error;
  else stepsDone.push("create_item");
  if (!failure) {
    const offerCall = await callBundleCreate(ctx, buildCreateOfferBody(plan));
    const offerRes = readStepResult("create_offer", offerCall);
    if (!offerRes.ok) failure = offerRes.error;
    else {
      stepsDone.push("create_offer");
      offerId = offerRes.offerId;
    }
  }
  if (!failure) {
    const pub = buildPublishBody(plan, offerId);
    if (!pub.ok) failure = "publish_failed: " + pub.code;
    else {
      const pubCall = await callBundleCreate(ctx, pub.body);
      const pubRes = readStepResult("publish", pubCall);
      if (!pubRes.ok) failure = pubRes.error;
      else {
        stepsDone.push("publish");
        listingId = pubRes.listingId;
      }
    }
  }

  if (failure) {
    // no_undo: create is not reversed by ending the listing. Log it, fail the decision, stop.
    const actRow = buildBundleCreateActRow({ status: "failed", plan, notificationId, createdBy: userId, stepsDone, offerId, listingId, error: failure });
    const { error: logErr } = await service.from("brain_act_log").insert(actRow);
    if (logErr) console.error(LOG_PREFIX, "bundle_create_failed_row_insert_failed", logErr.message);
    const killSwitchTripped = await tripAfterWriteFailures(service, BUNDLE_CREATE_MODE, isLoggedRealWriteFailure(!logErr, String(actRow.error)));
    let decisionTransitionError: string | null = null;
    try {
      await transitionDecision(service, plan.decisionId, "failed", String(actRow.error));
    } catch (e) {
      decisionTransitionError = errMsg(e);
    }
    return refuse("bundle_create_failed", "eBay did not finish the new 2-pack listing. Nothing was rolled back; check the pack SKU on eBay by hand.", {
      ...base,
      ...ids,
      detail: String(actRow.error),
      steps_done: stepsDone,
      offer_id: offerId,
      act_logged: !logErr,
      kill_switch_tripped: killSwitchTripped,
      cap,
      ...(decisionTransitionError ? { decision_transition_error: decisionTransitionError } : {}),
    });
  }

  // Live. Bookkeeping is best-effort and reported (the listing is already up).
  const bookkeepingErrors: string[] = [];
  const { data: applied, error: appliedErr } = await service
    .from("brain_act_log")
    .insert(buildBundleCreateActRow({ status: "applied", plan, notificationId, createdBy: userId, stepsDone, offerId, listingId }))
    .select("id")
    .maybeSingle();
  if (appliedErr) bookkeepingErrors.push(`act_log_insert_failed: ${appliedErr.message}`);
  const actLogId: string | null = applied?.id ?? null;

  const { error: bellActErr } = await service
    .from("brain_notifications")
    .update({ acted_at: new Date().toISOString() })
    .eq("id", notificationId)
    .is("acted_at", null);
  if (bellActErr) bookkeepingErrors.push(`bell_acted_failed: ${bellActErr.message}`);

  let decisionStatus = "approved";
  try {
    await transitionDecision(service, plan.decisionId, "acted", `bundle_confirm_create: ${plan.packCode} listed at ${plan.priceCents} cents x ${plan.qty} (${NO_UNDO_NOTE})`, {
      metrics_after: buildCreateDecisionMetrics({ plan, actLogId, offerId, listingId }),
    });
    decisionStatus = "acted";
  } catch (e) {
    bookkeepingErrors.push(`decision_transition_failed: ${errMsg(e)}`);
  }

  if (bookkeepingErrors.length) console.error(LOG_PREFIX, "bundle_create_bookkeeping", notificationId, bookkeepingErrors.join("; "));
  console.log(LOG_PREFIX, BUNDLE_CREATE_MODE, plan.packCode, plan.priceCents, plan.qty, listingId);
  return json({
    ok: true,
    ...base,
    ...ids,
    steps_done: stepsDone,
    offer_id: offerId,
    listing_id: listingId,
    act_log_id: actLogId,
    decision_status: decisionStatus,
    is_test: plan.isTest,
    cap: cap ? { ...cap, used: cap.used + 1, remaining: Math.max(0, cap.remaining - 1) } : null,
    ...(bookkeepingErrors.length ? { bookkeeping_errors: bookkeepingErrors } : {}),
  });
}

// ---------------------------------------------------------------------------
// Plan 16 phase 6: price_preview / price_confirm (rules in _shared/brainPriceAct.ts)
// ---------------------------------------------------------------------------

const PRICE_PRODUCT_COLUMNS =
  "id, code, ebay_sku, ebay_offer_id, ebay_listing_id, ebay_price_cents, ebay_ad_rate_pct, ebay_do_not_list, unit_cost, weight_g";

function refusePrice(
  r: PriceRefusal,
  base: Record<string, unknown>,
  extra: Record<string, unknown> = {},
  status = 200,
): Response {
  return refuse(r.code, r.reason, { ...base, ...(r.detail ? { detail: r.detail } : {}), ...extra }, status);
}

/**
 * The ONLY route from a price act to the marketplace. checkPriceEbayCall allows exactly
 * ebay-manage-listing update_offer and ebay-manage-ads set_listing_ad / remove_listing_ad.
 * Never get_listing_ad / sync_listing_ad (they write product ad fields), never an end or delete.
 */
async function callPriceWrite(
  ctx: ListingCtx,
  call: { fn: string; action: string; body: Record<string, unknown> },
  // deno-lint-ignore no-explicit-any
): Promise<{ httpStatus: number; data: any; threw: string | null }> {
  const allowed = checkPriceEbayCall(call.fn, call.action);
  if (!allowed.ok) return { httpStatus: 0, data: null, threw: allowed.reason };
  const body = { ...call.body, action: call.action };
  if (call.fn === LISTING_FN) return await callManageListing(ctx, body, checkPriceListingAction);
  try {
    const resp = await fetch(`${ctx.supabaseUrl}/functions/v1/${call.fn}`, {
      method: "POST",
      headers: {
        Authorization: ctx.authHeader,
        apikey: ctx.supabaseAnonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const data = await resp.json().catch(() => null);
    return { httpStatus: resp.status, data, threw: null };
  } catch (e) {
    return { httpStatus: 0, data: null, threw: errMsg(e) };
  }
}

/**
 * Multi-variant listings: an update_offer price / Best Offer act must change EVERY variant offer of the listing, each
 * with its own expected SKU. Reads the listing's variant offers from ebay_listing_inventory_cache (read-only), resolves
 * them (fail closed: unresolved / mismatched = refusal, nothing written) and returns one call per variant plus the
 * rollback calls that put `restoreSide` back if a later variant fails. Ads calls pass through untouched.
 */
async function planPriceWrites(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  product: any,
  call: PriceWriteCall,
  lever: "ebay_price" | "ebay_ads" | "best_offer",
  restoreSide: { priceCents?: number | null; bestOffer?: Parameters<typeof rollbackOfferCalls>[2]["bestOffer"] },
): Promise<
  | { ok: true; variants: PriceVariantOffer[] | null; calls: PriceWriteCall[]; rollbackCalls: PriceWriteCall[] }
  | PriceRefusal
> {
  if (call.fn !== LISTING_FN || call.action !== "update_offer") return { ok: true, variants: null, calls: [call], rollbackCalls: [] };
  const listingId = typeof product?.ebay_listing_id === "string" && product.ebay_listing_id.trim() ? product.ebay_listing_id.trim() : null;
  let rows: unknown[] | null = null;
  let cacheError: unknown = null;
  if (listingId && typeof product?.id === "string") {
    const r = await service
      .from("ebay_listing_inventory_cache")
      .select("ebay_item_id, ebay_sku, listing_status, raw_payload_json")
      .eq("product_id", product.id)
      .eq("ebay_item_id", listingId)
      .limit(100);
    rows = Array.isArray(r.data) ? r.data : null;
    cacheError = r.error ?? null;
  } else {
    rows = [];
  }
  const resolved = resolvePriceVariants({
    productOfferId: product?.ebay_offer_id,
    listingId,
    ebaySku: product?.ebay_sku,
    cacheRows: rows,
    cacheError,
  });
  if (!resolved.ok) return resolved;
  const code = typeof product?.code === "string" && product.code.trim() ? product.code.trim() : null;
  const calls = fanOutOfferCall(call, resolved.variants, code);
  return { ok: true, variants: resolved.variants, calls, rollbackCalls: rollbackOfferCalls(calls, lever, restoreSide) };
}

/** Decision first (keyed by the bell dedupe_key), then the price_draft bell carrying decision_id. */
async function writePriceBell(
  // deno-lint-ignore no-explicit-any
  service: any,
  bell: PriceBellRow,
  decision: DecisionInsert,
): Promise<BellWrite> {
  let decisionId: string;
  try {
    decisionId = (await insertDecision(service, decision)).id;
  } catch (e) {
    return {
      ok: false,
      code: "decision_log_failed",
      reason: "Could not record the price draft in the decision log, so no bell was written.",
      detail: errMsg(e),
    };
  }
  const up = await service
    .from("brain_notifications")
    .upsert({ ...bell, decision_id: decisionId }, { onConflict: "dedupe_key", ignoreDuplicates: true })
    .select("id");
  if (up.error) {
    return { ok: false, code: "bell_write_failed", reason: "Could not write the price_draft bell.", detail: up.error.message };
  }
  const rows = Array.isArray(up.data) ? up.data : [];
  if (rows.length > 0) return { ok: true, notificationId: rows[0].id, decisionId, bellCreated: true };
  const { data: existing, error: exErr } = await service
    .from("brain_notifications")
    .select("id, decision_id")
    .eq("dedupe_key", bell.dedupe_key)
    .maybeSingle();
  if (exErr || !existing) {
    return {
      ok: false,
      code: "bell_write_failed",
      reason: "Could not read back the price_draft bell.",
      detail: exErr?.message ?? "bell missing after upsert",
    };
  }
  if (!existing.decision_id) {
    const { error: linkErr } = await service
      .from("brain_notifications")
      .update({ decision_id: decisionId })
      .eq("id", existing.id)
      .is("decision_id", null);
    if (linkErr) {
      return { ok: false, code: "bell_link_failed", reason: "Could not link the price bell to its decision.", detail: linkErr.message };
    }
    return { ok: true, notificationId: existing.id, decisionId, bellCreated: false };
  }
  return { ok: true, notificationId: existing.id, decisionId: existing.decision_id, bellCreated: false };
}

/**
 * price_preview: DB-only. Never calls eBay (no get_listing_ad, no sync_listing_ad, no update_offer).
 * Reads the stored products row (price, ebay_ad_rate_pct, do-not-list, unit cost, weight), runs the
 * phase 5 draft + phase 4 floor, then writes one proposed decision + one price_draft bell
 * (decision_id + idempotent dedupe_key). Nothing to change = refusal with a reason, zero rows.
 */
async function handlePricePreview(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "price_preview" };
  const bad = checkPriceRequest(body);
  if (bad) return refusePrice(bad, base, { rows_written: 0 }, 400);
  const isTest = body.is_test === true;
  const productId = typeof body.product_id === "string" ? body.product_id.trim() : "";
  if (!UUID_RE.test(productId)) return refusePrice(priceRefusal("invalid_product_id"), base, { rows_written: 0 }, 400);
  base.product_id = productId;
  base.lever = typeof body.lever === "string" ? body.lever : null;
  const etDate = easternDateKey(new Date());

  // Seatbelts first (acts_enabled + act-type flag + cap from brain_settings; unreadable = refuse).
  const gate = await loadActGate(service, PRICE_ACT_TYPE);
  if (!gate.ok) return refuse(gate.code, gate.reason, { ...base, rows_written: 0, is_test: isTest });

  // brain/27 phase 6: policy guard before the price / ads draft bell. A block refuses this SKU only.
  const policy = await policyGuard(service, { mode: "price_preview", actType: PRICE_ACT_TYPE, productIds: [productId], isTest }, base);
  if (policy.refusal) return policy.refusal;

  // Do-not-list straight from products (never the empty-on-error helper). Error = refuse.
  const { data: product, error: productError } = await service
    .from("products")
    .select(PRICE_PRODUCT_COLUMNS)
    .eq("id", productId)
    .maybeSingle();

  const floorLoad = product ? await loadConservativeFloor(service, product) : { landedUsd: null, labelUsd: null };
  const plan = planPricePreview({
    requestBody: body,
    gate: { ok: true },
    product,
    productError: productError ?? null,
    etDate,
    isTest,
    landed: floorLoad.landedUsd,
    label: floorLoad.labelUsd,
    standardEnvelope: floorLoad.standardEnvelope ?? null,
    envelopePaidUsd: floorLoad.envelopePaidUsd ?? null,
  });
  if (!plan.ok) return refusePrice(plan, base, { rows_written: 0, is_test: isTest });

  const w = await writePriceBell(service, plan.bell, plan.decision);
  if (!w.ok) return refuse(w.code, w.reason, { ...base, detail: w.detail }, 500);
  return json({
    ok: true,
    ...base,
    sku: plan.sku,
    lever: plan.lever,
    canonical_lever: plan.canonical,
    window_days: plan.windowDays,
    proposal: plan.bell.payload,
    notification_id: w.notificationId,
    decision_id: w.decisionId,
    dedupe_key: plan.dedupeKey,
    bell_created: w.bellCreated,
    marketplace_calls: 0,
    cap: gate.cap,
    is_test: isTest,
  });
}

/**
 * price_confirm: every check re-runs and fails closed (evaluatePriceConfirm: do-not-list, settings
 * gate + cap, stored value unchanged, floor recompute with negative profit refused, today's $25
 * price movement and 5-listing caps, one open experiment per SKU, decision), then ONE call for the
 * one lever: update_offer (ebay_price / best_offer) or set_listing_ad / remove_listing_ad (ebay_ads).
 * Logs the act row with numeric snapshot columns, moves the decision approved -> acted, and opens
 * one experiment whose days come only from windowFor(canonicalLever(lever)).
 */
async function handlePriceConfirm(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  userId: string,
  ctx: ListingCtx,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "price_confirm" };
  const bad = checkPriceRequest(body);
  if (bad) return refusePrice(bad, base, {}, 400);
  const notificationId = typeof body.notification_id === "string" ? body.notification_id.trim() : "";
  if (!UUID_RE.test(notificationId)) return refusePrice(priceRefusal("invalid_notification_id"), base, {}, 400);
  base.notification_id = notificationId;

  const { data: bell, error: bellError } = await service
    .from("brain_notifications")
    .select("id, dedupe_key, theme, sku, dismissed_at, acted_at, decision_id, payload")
    .eq("id", notificationId)
    .maybeSingle();
  const payload = bell?.payload && typeof bell.payload === "object" ? bell.payload : {};
  const draft = readPricePayload(payload);
  // brain/27 phase 6: policy guard re-runs on confirm (fail closed). A block refuses this SKU only.
  if (draft.ok) {
    const policy = await policyGuard(service, { mode: "price_confirm", actType: PRICE_ACT_TYPE, productIds: [draft.productId] }, base);
    if (policy.refusal) return policy.refusal;
  }

  // Product (stored price / ad rate / do-not-list), read straight from products. Error = refuse.
  let product: unknown = null;
  let productError: unknown = null;
  if (draft.ok) {
    const r = await service.from("products").select(PRICE_PRODUCT_COLUMNS).eq("id", draft.productId).maybeSingle();
    product = r.data ?? null;
    productError = r.error ?? null;
  }

  // Seatbelts from brain_settings (acts_enabled, act_type_enabled, daily_caps). Unreadable = refuse.
  const gate = await loadActGate(service, PRICE_ACT_TYPE);

  // Today's price acts (ET day) for the $25 movement and 5-listing caps. Not read = refuse.
  const todayRes = await service
    .from("brain_act_log")
    .select("product_id, sku, lever, status, before_price_cents, after_price_cents")
    .eq("act_type", PRICE_ACT_TYPE)
    .in("status", ["applied", "undone"])
    .gte("created_at", easternDayStartIso(new Date()))
    .limit(500);

  // One open experiment per SKU (plan 07). Not read = refuse.
  let openExperiments: { rows: Array<{ id?: string | null }> | null; error: unknown } | null = null;
  // brain/45 phase 4: a waiting proposed row with the same SKU + canonical lever is activated after the write.
  let matchedExperimentId: string | null = null;
  if (draft.ok) {
    const r = await service
      .from("brain_experiments")
      .select("id, status, sku, lever")
      .eq("sku", draft.sku)
      .in("status", [...PRICE_OPEN_EXPERIMENT_STATUSES])
      .eq("is_test", false)
      .limit(20);
    const rows = Array.isArray(r.data) ? r.data : null;
    const match = rows ? matchOpenExperiments(rows, draft.lever) : null;
    matchedExperimentId = match && match.ok ? match.matches[draft.sku] ?? null : null;
    openExperiments = { rows: match && match.ok ? [] : rows, error: r.error ?? null };
  }

  let decision: { status?: unknown; error?: unknown } | null = null;
  const bellDecisionId = typeof bell?.decision_id === "string" ? bell.decision_id : "";
  if (UUID_RE.test(bellDecisionId)) {
    const r = await service.from("brain_decisions").select("id, status").eq("id", bellDecisionId).maybeSingle();
    decision = r.error ? { error: r.error } : r.data ? { status: r.data.status } : null;
  }

  const floorLoad = product ? await loadConservativeFloor(service, product as { id?: unknown; code?: unknown; ebay_sku?: unknown; unit_cost?: unknown; weight_g?: unknown }) : { landedUsd: null, labelUsd: null };
  const plan = evaluatePriceConfirm({
    requestBody: body,
    bell,
    bellError,
    // deno-lint-ignore no-explicit-any
    product: product as any,
    productError,
    gate: gate.ok ? { ok: true } : { ok: false, code: gate.code, reason: gate.reason },
    todayActs: todayRes.error ? null : (todayRes.data ?? []),
    todayActsError: todayRes.error ?? null,
    openExperiments,
    decision,
    landed: floorLoad.landedUsd,
    label: floorLoad.labelUsd,
    standardEnvelope: floorLoad.standardEnvelope ?? null,
    envelopePaidUsd: floorLoad.envelopePaidUsd ?? null,
  });
  if (!plan.ok) return refusePrice(plan, base);
  const cap = gate.ok ? gate.cap : null;
  const ids = { decision_id: plan.decisionId, sku: plan.sku, lever: plan.lever, product_id: plan.productId };

  // Every variant offer of the listing is resolved BEFORE anything changes (unresolved = refusal, nothing written).
  const writes = await planPriceWrites(service, product, plan.call, plan.lever, plan.before);
  if (!writes.ok) return refusePrice(writes, base, ids);

  if (plan.needsApprove) {
    try {
      await transitionDecision(service, plan.decisionId, "approved", "price_confirm: Justin confirmed in the bell");
    } catch (e) {
      return refuse("decision_unavailable", "The decision could not move to approved, so nothing was changed.", {
        ...base,
        ...ids,
        detail: errMsg(e),
      });
    }
  }

  // The one marketplace change for the one lever (one update_offer per variant offer; rolled back if any fails).
  const outcome = await runPriceWrites({
    calls: writes.calls,
    rollbackCalls: writes.rollbackCalls,
    lever: plan.lever,
    write: (c) => callPriceWrite(ctx, c),
  });

  if (!outcome.wrote) {
    const error = ("price_write_failed: " + (outcome.error ?? "unknown")).slice(0, 500);
    const { error: logErr } = await service
      .from("brain_act_log")
      .insert(buildPriceActRow({ status: "failed", plan, notificationId, createdBy: userId, error, variants: writes.variants }));
    if (logErr) console.error(LOG_PREFIX, "price_failed_row_insert_failed", logErr.message);
    const killSwitchTripped = await tripAfterWriteFailures(service, "price_confirm", isLoggedRealWriteFailure(!logErr, error));
    let decisionTransitionError: string | null = null;
    try {
      await transitionDecision(service, plan.decisionId, "failed", error);
    } catch (e) {
      decisionTransitionError = errMsg(e);
    }
    return refuse("price_write_failed", "eBay did not accept the " + plan.lever + " change; the old value should still be live.", {
      ...base,
      ...ids,
      detail: error,
      write: plan.call.action,
      variant_offers: writes.calls.length,
      act_logged: !logErr,
      kill_switch_tripped: killSwitchTripped,
      cap,
      ...(decisionTransitionError ? { decision_transition_error: decisionTransitionError } : {}),
    });
  }

  // Written. Bookkeeping is best-effort and reported (the change is already live).
  const bookkeepingErrors: string[] = [];
  const { data: applied, error: appliedErr } = await service
    .from("brain_act_log")
    .insert(buildPriceActRow({ status: "applied", plan, notificationId, createdBy: userId, variants: writes.variants }))
    .select("id")
    .maybeSingle();
  if (appliedErr) bookkeepingErrors.push(`act_log_insert_failed: ${appliedErr.message}`);
  const actLogId: string | null = applied?.id ?? null;

  const { error: bellActErr } = await service
    .from("brain_notifications")
    .update({ acted_at: new Date().toISOString() })
    .eq("id", notificationId)
    .is("acted_at", null);
  if (bellActErr) bookkeepingErrors.push(`bell_acted_failed: ${bellActErr.message}`);

  let decisionStatus = "approved";
  try {
    await transitionDecision(service, plan.decisionId, "acted", `price_confirm: ${plan.sku} ${plan.lever} via ${plan.call.action}`, {
      metrics_after: {
        lever: plan.lever,
        write: plan.call.action,
        before_price_cents: plan.before.priceCents,
        after_price_cents: plan.after.priceCents,
        before_ad_pct: plan.before.adPct,
        after_ad_pct: plan.after.adPct,
        floor_profit: plan.floor?.profit ?? null,
        act_log_id: actLogId,
        ...(writes.variants ? { variant_offers: writes.variants.map((v) => ({ offer_id: v.offerId, sku: v.sku })) } : {}),
        ...(outcome.note ? { note: outcome.note } : {}),
      },
    });
    decisionStatus = "acted";
  } catch (e) {
    bookkeepingErrors.push(`decision_transition_failed: ${errMsg(e)}`);
  }

  let experimentId: string | null = null;
  let windowDays: number | null = null;
  const ep = buildPriceExperimentPlan({ plan });
  if (!ep.ok) {
    bookkeepingErrors.push(`experiment_plan_refused: ${ep.code}`);
  } else {
    windowDays = ep.windowDays;
    try {
      const pr = await proposeOrMatchExperiment(service, matchedExperimentId, ep.input as unknown as Parameters<typeof proposeExperiment>[1]);
      if (pr.ok) {
        experimentId = pr.experiment_id;
        await activateExperiment(service, {
          experiment_id: pr.experiment_id,
          act_log_id: actLogId,
          before_patch: ep.input.before_patch as Record<string, unknown>,
          after_patch: ep.input.after_patch as Record<string, unknown>,
          window_days: ep.windowDays,
        });
      } else {
        bookkeepingErrors.push(`experiment_refused: ${pr.refused}${pr.detail ? ` (${pr.detail})` : ""}`);
      }
    } catch (e) {
      bookkeepingErrors.push(`experiment_failed: ${errMsg(e)}`);
    }
  }

  if (bookkeepingErrors.length) console.error(LOG_PREFIX, "price_confirm_bookkeeping", notificationId, bookkeepingErrors.join("; "));
  console.log(LOG_PREFIX, "price_confirm", plan.sku, plan.lever, plan.call.action);
  return json({
    ok: true,
    ...base,
    ...ids,
    write: plan.call.action,
    variant_offers: writes.calls.length,
    before: plan.before,
    after: plan.after,
    floor: plan.floor,
    act_log_id: actLogId,
    decision_status: decisionStatus,
    experiment_id: experimentId,
    window_days: windowDays,
    is_test: plan.isTest,
    cap: cap ? { ...cap, used: cap.used + 1, remaining: Math.max(0, cap.remaining - 1) } : null,
    ...(outcome.note ? { note: outcome.note } : {}),
    ...(bookkeepingErrors.length ? { bookkeeping_errors: bookkeepingErrors } : {}),
  });
}

// ---------------------------------------------------------------------------
// Plan 16 phase 8: price_auto (bounded auto-price, SHIPS OFF; rules in _shared/brainPriceAuto.ts)
// ---------------------------------------------------------------------------

/**
 * price_auto: admin-only and read-only. Never calls eBay, never writes a row, never schedules anything.
 * Counts applied ebay_price acts with no undo (milestone 20) and checks the plan 09 settings flag via
 * evaluatePriceAuto. Plan 16 phase 1 found no auto flag in brain_settings, so this refuses
 * auto_not_configured. Ads and Best Offer are never in this mode. Even an eligible verdict is refused:
 * plan 16 ships no auto writer, every change is still confirmed in the bell.
 */
async function handlePriceAuto(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: PRICE_AUTO_MODE, rows_written: 0 };
  const bad = checkPriceRequest(body);
  if (bad) return refusePrice(bad, base, {}, 400);
  const acts = await service
    .from("brain_act_log")
    .select(PRICE_AUTO_ACT_COLUMNS)
    .eq("act_type", PRICE_ACT_TYPE)
    .limit(5000);
  let settings: Record<string, unknown> | null = null;
  let settingsError: unknown = null;
  if (PRICE_AUTO_SETTINGS_FLAG) {
    const s = await service.from("brain_settings").select("*").limit(1).maybeSingle();
    settings = s.data ?? null;
    settingsError = s.error ?? null;
  }
  const verdict = evaluatePriceAuto({
    requestBody: body,
    acts: { rows: acts.data ?? null, error: acts.error ?? null },
    settings,
    settingsError,
  });
  if (!verdict.ok) {
    return refusePrice(verdict, base, verdict.milestone ? { milestone: verdict.milestone } : {});
  }
  return refuse(
    "auto_no_writer",
    "Bounded auto-price is eligible, but plan 16 ships no auto writer. Confirm each price change in the bell.",
    { ...base, milestone: verdict.milestone },
  );
}

// ---------------------------------------------------------------------------
// Plan 16 phase 7: price_undo (rules in _shared/brainPriceAct.ts evaluatePriceUndo)
// ---------------------------------------------------------------------------

/**
 * price_undo: admin-only (a signed-in admin user; service-role / worker callers are refused before any
 * mode runs). Puts the logged before side of ONE applied ebay_price_act back with ONE allow-listed call:
 * update_offer (price or previous Best Offer terms), set_listing_ad at the old percent, or remove_listing_ad
 * when the ad was off. Every check re-runs and fails closed (evaluatePriceUndo): applied, not an undo,
 * under 7 days, no earlier undo, do-not-list (cleared only when ebay_do_not_list === false), settings
 * (kill switch + flag + cap), no later act on the lever, live value equals the logged after value.
 * Logs a new act row with undo_of, marks the original undone, reverts its experiment, decision
 * acted -> reverted. Never ends, withdraws or deletes a listing.
 */
async function handlePriceUndo(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  userId: string,
  ctx: ListingCtx,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "price_undo" };
  const bad = checkPriceRequest(body);
  if (bad) return refusePrice(bad, base, {}, 400);
  const actLogId = typeof body.act_log_id === "string" ? body.act_log_id.trim() : "";
  if (!UUID_RE.test(actLogId)) return refuse("invalid_act_log_id", "act_log_id must be a brain_act_log uuid.", base, 400);
  base.act_log_id = actLogId;

  const { data: actRow, error: actRowError } = await service
    .from("brain_act_log")
    .select(PRICE_UNDO_ACT_COLUMNS)
    .eq("id", actLogId)
    .maybeSingle();

  // Earlier undo, later act on the same lever, product row. Not read = refuse (inside evaluatePriceUndo).
  let priorUndos: { rows: Array<{ id?: string | null }> | null; error: unknown } | null = null;
  let laterActs: { rows: Array<{ id?: string | null }> | null; error: unknown } | null = null;
  let product: unknown = null;
  let productError: unknown = null;
  if (actRow && !actRowError) {
    const pu = await service
      .from("brain_act_log")
      .select("id")
      .eq("undo_of", actLogId)
      .eq("status", "applied")
      .limit(1);
    priorUndos = { rows: Array.isArray(pu.data) ? pu.data : null, error: pu.error ?? null };
    if (typeof actRow.product_id === "string" && typeof actRow.lever === "string" && typeof actRow.created_at === "string") {
      const la = await service
        .from("brain_act_log")
        .select("id")
        .eq("act_type", PRICE_ACT_TYPE)
        .eq("product_id", actRow.product_id)
        .eq("lever", actRow.lever)
        .eq("status", "applied")
        .is("undo_of", null)
        .gt("created_at", actRow.created_at)
        .neq("id", actLogId)
        .limit(1);
      laterActs = { rows: Array.isArray(la.data) ? la.data : null, error: la.error ?? null };
      // Do-not-list + stored price / ad rate straight from products (never the empty-on-error helper).
      const pr = await service.from("products").select(PRICE_PRODUCT_COLUMNS).eq("id", actRow.product_id).maybeSingle();
      product = pr.data ?? null;
      productError = pr.error ?? null;
    }
  }

  // Seatbelts: an undo is one write in the price family. Unreadable settings or kill switch off = refuse.
  const gate = await loadActGate(service, PRICE_ACT_TYPE);

  const plan = evaluatePriceUndo({
    requestBody: body,
    actRow,
    actRowError,
    priorUndos,
    laterActs,
    // deno-lint-ignore no-explicit-any
    product: product as any,
    productError,
    gate: gate.ok ? { ok: true } : { ok: false, code: gate.code, reason: gate.reason },
  });
  if (!plan.ok) return refusePrice(plan, base);
  const cap = gate.ok ? gate.cap : null;
  const ids = { decision_id: plan.decisionId, sku: plan.sku, lever: plan.lever, product_id: plan.productId };

  // Every variant offer of the listing is restored (resolved before anything changes; fail closed).
  const writes = await planPriceWrites(service, product, plan.call, plan.lever, plan.applied);
  if (!writes.ok) return refusePrice(writes, base, ids);

  // The one marketplace change: put the logged before value back on every variant offer (rolled back if any fails).
  const outcome = await runPriceWrites({
    calls: writes.calls,
    rollbackCalls: writes.rollbackCalls,
    lever: plan.lever,
    write: (c) => callPriceWrite(ctx, c),
  });

  if (!outcome.wrote) {
    const error = ("price_undo_failed: " + (outcome.error ?? "unknown")).slice(0, 500);
    const { data: failedRow, error: logErr } = await service
      .from("brain_act_log")
      .insert(buildPriceUndoActRow({ status: "failed", plan, createdBy: userId, error, variants: writes.variants }))
      .select("id")
      .maybeSingle();
    if (logErr) console.error(LOG_PREFIX, "price_undo_failed_row_insert_failed", logErr.message);
    const killSwitchTripped = await tripAfterWriteFailures(service, "price_undo", isLoggedRealWriteFailure(!logErr, error));
    return refuse("price_undo_failed", "eBay did not accept the undo; the Brain " + plan.lever + " value should still be live.", {
      ...base,
      ...ids,
      detail: error,
      write: plan.call.action,
      undo_log_id: failedRow?.id ?? null,
      act_logged: !logErr,
      kill_switch_tripped: killSwitchTripped,
      cap,
    });
  }

  // Restored. Bookkeeping is best-effort and reported (the old value is already live).
  const bookkeepingErrors: string[] = [];
  const { data: undoRow, error: undoLogErr } = await service
    .from("brain_act_log")
    .insert(buildPriceUndoActRow({ status: "applied", plan, createdBy: userId, variants: writes.variants }))
    .select("id")
    .maybeSingle();
  if (undoLogErr) bookkeepingErrors.push("undo_log_insert_failed: " + undoLogErr.message);

  const { data: markedRows, error: markErr } = await service
    .from("brain_act_log")
    .update({ status: "undone" })
    .eq("id", plan.actLogId)
    .eq("status", "applied")
    .select("id");
  if (markErr) bookkeepingErrors.push("undo_mark_failed: " + markErr.message);
  const originalMarked = !markErr && Array.isArray(markedRows) && markedRows.length > 0;

  // Experiment opened by price_confirm: active -> reverted (plan 07: revert only when undo runs).
  let experimentClosed = 0;
  const { data: closedExp, error: expErr } = await service
    .from("brain_experiments")
    .update({ status: "reverted", outcome: "revert", closed_reason: "price_undo", status_note: "price_undo of act " + plan.actLogId })
    .eq("act_log_id", plan.actLogId)
    .eq("status", "active")
    .select("id");
  if (expErr) bookkeepingErrors.push("experiment_close_failed: " + expErr.message);
  else experimentClosed = Array.isArray(closedExp) ? closedExp.length : 0;

  // Decision: acted -> reverted (legal move only; anything else is left as is and reported).
  let decisionStatus: string | null = null;
  if (plan.decisionId && originalMarked) {
    try {
      const { data: dRow, error: dErr } = await service.from("brain_decisions").select("id, status").eq("id", plan.decisionId).maybeSingle();
      if (dErr) throw new Error("decision_read_failed: " + dErr.message);
      const current = String(dRow?.status || "");
      if (current === "acted" && canMove(current, "reverted")) {
        await transitionDecision(service, plan.decisionId, "reverted", "price_undo: " + plan.lever + " on " + plan.sku + " (act " + plan.actLogId + ")");
        decisionStatus = "reverted";
      } else {
        decisionStatus = current || null;
      }
    } catch (e) {
      bookkeepingErrors.push("decision_transition_failed: " + errMsg(e));
    }
  }

  if (bookkeepingErrors.length) console.error(LOG_PREFIX, "price_undo_bookkeeping", plan.actLogId, bookkeepingErrors.join("; "));
  console.log(LOG_PREFIX, "price_undo", plan.sku, plan.lever, plan.call.action, plan.actLogId);
  return json({
    ok: true,
    ...base,
    ...ids,
    write: plan.call.action,
    variant_offers: writes.calls.length,
    live_source: plan.liveSource,
    applied: plan.applied,
    restored: plan.restore,
    undo_log_id: undoRow?.id ?? null,
    original_marked_undone: originalMarked,
    decision_status: decisionStatus,
    experiments_reverted: experimentClosed,
    cap: cap ? { ...cap, used: cap.used + 1, remaining: Math.max(0, cap.remaining - 1) } : null,
    ...(outcome.note ? { note: outcome.note } : {}),
    ...(bookkeepingErrors.length ? { bookkeeping_errors: bookkeepingErrors } : {}),
  });
}


// ---------------------------------------------------------------------------
// brain/27-policy-guard phase 6: policy guard (checkBrainPolicy) before every preview and confirm, plus
// admin mode policy_paste. A block refuses that SKU / draft only. A warn writes one proposed decision
// (lever policy, policy_flags) and one policy_warning bell (decision_id + idempotent dedupe_key).
// ebay_qty_lower / ebay_qty_undo are exempt (lower-only, protective): a lookup error or a block only
// becomes a warn. The guard ignores away mode and never touches the kill switch.

type PolicyGuardInput = {
  mode: string;
  actType: string;
  channel?: string;
  productIds: string[];
  sku?: string | null;
  text?: string | null;
  isTest?: boolean;
};

type PolicyWarnWrite =
  | { ok: true; notificationId: string; decisionId: string; bellCreated: boolean }
  | { ok: false; code: string; reason: string; detail: string };

type PolicyGuardOutcome = {
  refusal: Response | null;
  result: GuardedPolicyResult;
  warn: PolicyWarnWrite | null;
};

/** Product ids carried on a bundle_draft payload (single product_id plus member_product_ids). */
function policyProductIdsFromPayload(payload: unknown): string[] {
  const p = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const out: string[] = [];
  if (typeof p.product_id === "string" && UUID_RE.test(p.product_id)) out.push(p.product_id);
  if (Array.isArray(p.member_product_ids)) {
    for (const x of p.member_product_ids) if (typeof x === "string" && UUID_RE.test(x)) out.push(x);
  }
  return [...new Set(out)];
}

/** Product name + code for category rules. Best effort: the do-not-list check inside the guard still fails closed. */
async function loadPolicyProductText(
  // deno-lint-ignore no-explicit-any
  service: any,
  ids: string[],
): Promise<Map<string, { name: string; code: string }>> {
  const out = new Map<string, { name: string; code: string }>();
  if (!ids.length) return out;
  try {
    const { data, error } = await service.from("products").select("id, code, name").in("id", ids);
    if (error || !Array.isArray(data)) return out;
    for (const r of data) {
      if (r && typeof r.id === "string") out.set(r.id, { name: String(r.name ?? ""), code: String(r.code ?? "") });
    }
  } catch {
    // ignore: name text is optional
  }
  return out;
}

function policySummary(r: GuardedPolicyResult): Record<string, unknown> {
  return {
    allowed: r.allowed,
    exempt: r.exempt,
    blocks: r.blocks.map((b) => ({ rule_id: b.rule_id, kind: b.kind, match: b.match, propose: b.propose })),
    warns: r.warns.map((w) => ({ rule_id: w.rule_id, kind: w.kind, match: w.match, propose: w.propose })),
  };
}

/** Decision first (lever policy, proposed), then the policy_warning bell carrying decision_id. Idempotent on dedupe_key. */
async function writePolicyWarning(
  // deno-lint-ignore no-explicit-any
  service: any,
  rows: { bell: PolicyBellRow; decision: PolicyDecisionRow },
): Promise<PolicyWarnWrite> {
  const { data: existing, error: exErr } = await service
    .from("brain_notifications")
    .select("id, decision_id")
    .eq("dedupe_key", rows.bell.dedupe_key)
    .maybeSingle();
  if (exErr) return { ok: false, code: "policy_bell_lookup_failed", reason: "Could not check for an existing policy bell.", detail: exErr.message };
  if (existing && existing.decision_id) {
    return { ok: true, notificationId: existing.id, decisionId: existing.decision_id, bellCreated: false };
  }
  let decisionId: string;
  try {
    decisionId = (await insertDecision(service, rows.decision as unknown as DecisionInsert)).id;
  } catch (e) {
    return { ok: false, code: "decision_log_failed", reason: "Could not record the policy warning in the decision log, so no bell was written.", detail: errMsg(e) };
  }
  if (existing) {
    const { error: linkErr } = await service
      .from("brain_notifications")
      .update({ decision_id: decisionId })
      .eq("id", existing.id)
      .is("decision_id", null);
    if (linkErr) return { ok: false, code: "bell_link_failed", reason: "Could not link the policy bell to its decision.", detail: linkErr.message };
    return { ok: true, notificationId: existing.id, decisionId, bellCreated: false };
  }
  const up = await service
    .from("brain_notifications")
    .upsert({ ...rows.bell, decision_id: decisionId }, { onConflict: "dedupe_key", ignoreDuplicates: true })
    .select("id");
  if (up.error) return { ok: false, code: "bell_write_failed", reason: "Could not write the policy_warning bell.", detail: up.error.message };
  const got = Array.isArray(up.data) ? up.data : [];
  if (got.length > 0) return { ok: true, notificationId: got[0].id, decisionId, bellCreated: true };
  return { ok: false, code: "bell_write_failed", reason: "Could not read back the policy_warning bell.", detail: "bell missing after upsert" };
}

/**
 * Run checkBrainPolicy for every product of one act. Guard error = block (fail closed) unless the act is
 * exempt. A block returns a policy_blocked refusal for this SKU / draft and writes zero rows. Warns on an
 * allowed act write one policy_warning bell; a failed warn write is logged, never a refusal.
 */
async function policyGuard(
  // deno-lint-ignore no-explicit-any
  service: any,
  input: PolicyGuardInput,
  base: Record<string, unknown> = {},
): Promise<PolicyGuardOutcome> {
  const channel = input.channel ?? "ebay";
  const ids = [...new Set((input.productIds || []).filter((x) => typeof x === "string" && !!x))];
  const names = await loadPolicyProductText(service, ids);
  const per: GuardedPolicyResult[] = [];
  const targets: Array<string | null> = ids.length ? ids : [null];
  for (const id of targets) {
    const nameText = id ? names.get(id)?.name ?? "" : "";
    const text = [input.text ?? "", nameText].filter((x) => !!x).join("\n");
    let r: BrainPolicyResult;
    try {
      r = await checkBrainPolicy({ sb: service, channel, productId: id, text: text || null });
    } catch (e) {
      console.error(LOG_PREFIX, "policy_guard_error", errMsg(e));
      const propose = "Policy guard errored; refused (fail closed).";
      r = {
        allowed: false,
        blocks: [{ rule_id: "builtin:guard_error", kind: "guard_error", severity: "block", channel, match: null, propose }],
        warns: [],
        refusal: propose,
      };
    }
    per.push(applyPolicyExemption(r, input.actType));
  }
  const result = mergePolicyResults(per);
  if (!result.allowed) {
    return {
      refusal: refuse("policy_blocked", result.refusal ?? "Policy guard refused this SKU.", {
        ...base,
        policy: policySummary(result),
        rows_written: 0,
      }),
      result,
      warn: null,
    };
  }
  let warn: PolicyWarnWrite | null = null;
  const firstCode = ids.length ? names.get(ids[0])?.code ?? null : null;
  const rows = buildPolicyWarnRows({
    mode: input.mode,
    actType: input.actType,
    channel,
    productIds: ids,
    sku: input.sku ?? firstCode,
    warns: result.warns,
    etDate: easternDateKey(new Date()),
    isTest: input.isTest === true,
  });
  if (rows) {
    warn = await writePolicyWarning(service, rows);
    if (!warn.ok) console.warn(LOG_PREFIX, "policy_warning_write_failed", warn.code, warn.detail);
  }
  return { refusal: null, result, warn };
}

/** policy_paste: admin-only. One proposed decision (lever policy) + one policy_warning bell. No marketplace call. */
async function handlePolicyPaste(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "policy_paste" };
  const plan = planPolicyPaste({ body, etDate: easternDateKey(new Date()) });
  if (!plan.ok) return refuse(plan.code, plan.reason, { ...base, rows_written: 0 }, 400);
  const w = await writePolicyWarning(service, { bell: plan.bell, decision: plan.decision });
  if (!w.ok) return refuse(w.code, w.reason, { ...base, detail: w.detail }, 500);
  return json({
    ok: true,
    ...base,
    notification_id: w.notificationId,
    decision_id: w.decisionId,
    dedupe_key: plan.dedupeKey,
    bell_created: w.bellCreated,
    theme: plan.bell.theme,
    marketplace_calls: 0,
    is_test: plan.decision.is_test,
  });
}

// ---------------------------------------------------------------------------
// brain/29-image-pipeline phase 11: image_decide / image_preview / image_confirm / image_undo
// (rules in _shared/brainImageAct.ts + brainImageRules.ts + brainImageExperiment.ts).
// Act type ebay_image_set, lever image. Confirm refuses unless brain_settings is readable, acts_enabled and
// act_type_enabled.ebay_image_set are true, the truth rules pass, ebay_do_not_list === false (lookup error
// refuses), no ebay_item_group_key, and no other open image experiment. checkBrainPolicy runs before preview and
// confirm. Confirm: get_item first (abort unless it works) -> copy originals (insert-only) -> decision log write
// (a failed write never applies) -> ONE update_item with { imageUrls, quantity from that GET }. Never title,
// price, ads, update_item_group, or ending a listing. Undo sends before_urls the same way; no away gate and no
// flag gate (image_undo is never refused for those). Days only from windowFor('image'). Keep or revert is judged
// on v_order_summary_plus.profit_cents (judgeImageOutcome), never revenue.
// ---------------------------------------------------------------------------

const IMAGE_JOB_COLUMNS = "id, product_id, sku, role, status, before_urls, after_urls, tool, cost_cents, note, decision_id, act_log_id";

function refuseImage(
  r: ImageRefusal,
  base: Record<string, unknown>,
  extra: Record<string, unknown> = {},
  status = 200,
): Response {
  return refuse(r.code, r.reason, { ...base, ...(r.detail ? { detail: r.detail } : {}), ...extra }, status);
}

/**
 * The ONLY route from an image mode to ebay-manage-listing. Manual image modes stay on get_item / update_item
 * (checkImageEbayAction); image_auto and photo coverage pass checkImageAutoEbayAction for variation-group galleries.
 */
async function callImageListing(
  ctx: ListingCtx,
  body: Record<string, unknown>,
  actionCheck: (action: unknown) => { ok: true } | { ok: false; reason: string } = checkImageEbayAction,
  // deno-lint-ignore no-explicit-any
): Promise<{ httpStatus: number; data: any; threw: string | null }> {
  return await callManageListing(ctx, body, actionCheck);
}

// deno-lint-ignore no-explicit-any
async function loadImageJob(service: any, jobId: string): Promise<{ job: ImageJobRow | null; error: unknown }> {
  const { data, error } = await service.from("brain_image_jobs").select(IMAGE_JOB_COLUMNS).eq("id", jobId).maybeSingle();
  return { job: (data ?? null) as ImageJobRow | null, error: error ?? null };
}

/** image_decide: store approved or rejected on a proposed job. Decision log first; a failed log write changes nothing. */
async function handleImageDecide(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "image_decide" };
  const req = checkDecideRequest(body);
  if (!req.ok) return refuseImage(req, base, {}, 400);
  base.job_id = req.jobId;
  base.decision = req.decision;
  const { job, error: jobError } = await loadImageJob(service, req.jobId);
  let decisionRow: { status?: unknown } | null = null;
  let decisionError: unknown = null;
  if (job && UUID_RE.test(String(job.decision_id ?? ""))) {
    const r = await service.from("brain_decisions").select("id, status").eq("id", job.decision_id).maybeSingle();
    decisionRow = r.data ?? null;
    decisionError = r.error ?? null;
  }
  const plan = planDecide({ jobId: req.jobId, decision: req.decision, job, jobError, decisionRow, decisionError });
  if (!plan.ok) return refuseImage(plan, base);

  let decisionId = plan.existingDecisionId;
  try {
    if (!decisionId) {
      decisionId = (await insertDecision(service, decideDecisionInsert({ jobId: req.jobId, sku: plan.sku, isTest: body?.is_test === true }))).id;
    }
    const { data: dNow, error: dErr } = await service.from("brain_decisions").select("status").eq("id", decisionId).maybeSingle();
    if (dErr) throw new Error("decision_read_failed: " + dErr.message);
    if (dNow?.status !== plan.decisionStatus) {
      await transitionDecision(service, decisionId as string, plan.decisionStatus, "image_decide: " + req.decision + " on job " + req.jobId);
    }
  } catch (e) {
    return refuse("decision_log_failed", IMAGE_REFUSAL_REASONS.decision_log_failed, { ...base, detail: errMsg(e) });
  }

  const { data: upd, error: updErr } = await service
    .from("brain_image_jobs")
    .update({ status: req.decision, decision_id: decisionId, updated_at: new Date().toISOString() })
    .eq("id", req.jobId)
    .eq("status", "proposed")
    .select("id");
  if (updErr || !Array.isArray(upd) || upd.length === 0) {
    return refuse("job_update_failed", IMAGE_REFUSAL_REASONS.job_update_failed, {
      ...base,
      decision_id: decisionId,
      detail: updErr?.message ?? "job is no longer proposed",
    }, updErr ? 500 : 200);
  }
  console.log(LOG_PREFIX, "image_decide", req.jobId, req.decision);
  return json({ ok: true, ...base, decision_id: decisionId, decision_status: plan.decisionStatus, job_status: req.decision });
}

/** image_preview: DB-only. Stores before_urls (catalog, primary, hover, active gallery). Never calls eBay. */
async function handleImagePreview(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "image_preview" };
  const jobId = typeof body?.job_id === "string" ? body.job_id.trim() : "";
  if (!UUID_RE.test(jobId)) return refuseImage(imageRefusal("invalid_job_id"), base, {}, 400);
  base.job_id = jobId;
  const isTest = body?.is_test === true;
  const { job, error: jobError } = await loadImageJob(service, jobId);
  const productId = typeof job?.product_id === "string" ? job.product_id : "";
  const guardLookup = productId ? await loadListingGuardRow(service, productId) : { row: null, error: job ? "product_id_missing" : null };
  // Policy guard before the do-not-list check and before any write. A block refuses this SKU only.
  if (productId) {
    const policy = await policyGuard(service, {
      mode: "image_preview",
      actType: IMAGE_ACT_TYPE,
      productIds: [productId],
      sku: job?.sku ?? null,
      text: job?.note ?? null,
      isTest,
    }, base);
    if (policy.refusal) return policy.refusal;
  }
  let product: PreviewProductRow | null = null;
  let productError: unknown = null;
  let gallery: Array<{ url?: unknown; is_active?: unknown; position?: unknown }> | null = null;
  let galleryError: unknown = null;
  if (productId) {
    const p = await service
      .from("products")
      .select("id, code, ebay_sku, catalog_image_url, primary_image_url, catalog_hover_url")
      .eq("id", productId)
      .maybeSingle();
    product = p.data ?? null;
    productError = p.error ?? null;
    const g = await service.from("product_gallery_images").select("url, position, is_active").eq("product_id", productId);
    gallery = Array.isArray(g.data) ? g.data : null;
    galleryError = g.error ?? null;
  }
  const plan = planImagePreview({ jobId, job, jobError, guardLookup, product, productError, gallery, galleryError });
  if (!plan.ok) return refuseImage(plan, base);
  const { data: upd, error: updErr } = await service
    .from("brain_image_jobs")
    .update({ before_urls: plan.beforeUrls, sku: plan.sku, updated_at: new Date().toISOString() })
    .eq("id", jobId)
    .in("status", ["proposed", "approved"])
    .select("id");
  if (updErr || !Array.isArray(upd) || upd.length === 0) {
    return refuse("job_update_failed", IMAGE_REFUSAL_REASONS.job_update_failed, { ...base, detail: updErr?.message ?? "job status changed" }, updErr ? 500 : 200);
  }
  return json({
    ok: true,
    ...base,
    sku: plan.sku,
    product_id: plan.productId,
    before_urls: plan.beforeUrls,
    after_urls: plan.afterUrls,
    before_count: plan.beforeUrls.length,
    after_count: plan.afterUrls.length,
    rule_refusals: plan.refusals,
    ebay_call: false,
    is_test: isTest,
  });
}

/** image_confirm: every check fails closed, then get_item, copy originals, decision write, ONE update_item. */
async function handleImageConfirm(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  userId: string,
  ctx: ListingCtx,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "image_confirm" };
  const jobId = typeof body?.job_id === "string" ? body.job_id.trim() : "";
  if (!UUID_RE.test(jobId)) return refuseImage(imageRefusal("invalid_job_id"), base, {}, 400);
  base.job_id = jobId;
  const { job, error: jobError } = await loadImageJob(service, jobId);
  const productId = typeof job?.product_id === "string" ? job.product_id : "";
  // Fail closed: read ebay_do_not_list straight from products (never loadEbayDoNotListProductIds).
  const guardLookup = productId ? await loadListingGuardRow(service, productId) : { row: null, error: job ? "product_id_missing" : null };
  // Policy guard re-runs on confirm, before the do-not-list check. A block refuses this SKU only.
  if (productId) {
    const policy = await policyGuard(service, {
      mode: "image_confirm",
      actType: IMAGE_ACT_TYPE,
      productIds: [productId],
      sku: job?.sku ?? null,
      text: job?.note ?? null,
    }, base);
    if (policy.refusal) return policy.refusal;
  }

  // Flags read directly (missing / unreadable fails closed) plus the seatbelt gate (cap, kill switch).
  const { data: settingsRow, error: settingsError } = await service
    .from("brain_settings")
    .select("acts_enabled, act_type_enabled")
    .eq("id", 1)
    .maybeSingle();
  const gate = await loadActGate(service, IMAGE_ACT_TYPE);
  const cap = gate.ok ? gate.cap : null;

  let productSku: string | null = null;
  let originalUrls: string[] = [];
  if (productId) {
    const p = await service.from("products").select("id, ebay_sku").eq("id", productId).maybeSingle();
    if (p.error) return refuse("product_lookup_failed", IMAGE_REFUSAL_REASONS.product_lookup_failed, { ...base, detail: p.error.message }, 500);
    productSku = typeof p.data?.ebay_sku === "string" ? p.data.ebay_sku.trim() : null;
    const o = await service.from("brain_image_originals").select("url").eq("product_id", productId);
    if (o.error) return refuse("originals_copy_failed", IMAGE_REFUSAL_REASONS.originals_copy_failed, { ...base, detail: o.error.message }, 500);
    originalUrls = (Array.isArray(o.data) ? o.data : []).map((r: { url?: unknown }) => String(r?.url ?? "")).filter((u: string) => !!u);
  }

  // One open image experiment per SKU; days only from windowFor('image'). Missing table / lookup error refuses.
  let experiment = productSku ? await planImageExperimentForSku(service, productSku) : null;
  // brain/45 phase 4: locked match rule across every lever. An active experiment or a different
  // lever refuses; a lone proposed image row on the SKU is activated after the write.
  let matchedExperimentId: string | null = null;
  if (productSku && experiment) {
    const r = await service
      .from("brain_experiments")
      .select("id, status, sku, lever")
      .eq("sku", productSku)
      .in("status", ["proposed", "active"])
      .eq("is_test", false)
      .limit(20);
    if (r.error || !Array.isArray(r.data)) {
      experiment = { ok: false, reason: "open_lookup_failed" } as unknown as typeof experiment;
    } else {
      const match = matchOpenExperiments(r.data, IMAGE_LEVER);
      if (!match.ok) {
        experiment = { ok: false, reason: "open_image_experiment_exists", open_experiment_id: match.experiment_id } as unknown as typeof experiment;
      } else if (match.matches[productSku]) {
        matchedExperimentId = match.matches[productSku];
        experiment = planImageExperiment({ sku: productSku });
      }
    }
  }

  let decision: { status?: unknown } | null = null;
  let decisionError: unknown = null;
  if (job && UUID_RE.test(String(job.decision_id ?? ""))) {
    const r = await service.from("brain_decisions").select("id, status").eq("id", job.decision_id).maybeSingle();
    decision = r.data ?? null;
    decisionError = r.error ?? null;
  }

  const plan = evaluateImageConfirm({
    jobId,
    job,
    jobError,
    settings: settingsRow ?? null,
    settingsError,
    gate: gate.ok ? { ok: true } : { ok: false, code: gate.code, reason: gate.reason },
    guardLookup,
    productSku,
    originalUrls,
    experiment,
    decision,
    decisionError,
    isTest: body?.is_test === true,
  });
  if (!plan.ok) return refuseImage(plan, base, { cap });
  const ids = { decision_id: plan.decisionId, sku: plan.sku, lever: IMAGE_LEVER };

  // get_item first: abort unless it works (a failed internal GET could PUT imageUrls [] and quantity 0).
  const got = await callImageListing(ctx, { action: "get_item", sku: plan.sku });
  const live = readLiveImages(got.threw ? { success: false, error: got.threw } : got.data);
  if (!live.ok) return refuseImage(live, base, { ...ids, cap });
  const beforeUrls = resolveBeforeUrls(live.imageUrls, plan.storedBeforeUrls);
  if (sameUrlSet(beforeUrls, plan.afterUrls)) return refuseImage(imageRefusal("no_change"), base, { ...ids, cap });

  // Copy originals first (insert-only; duplicates ignored). A failed copy never applies.
  const originals = buildOriginalsRows(plan.productId, plan.sku, [...beforeUrls, ...plan.storedBeforeUrls]);
  if (originals.length) {
    const { error: origErr } = await service
      .from("brain_image_originals")
      .upsert(originals, { onConflict: "product_id,url", ignoreDuplicates: true });
    if (origErr) return refuse("originals_copy_failed", IMAGE_REFUSAL_REASONS.originals_copy_failed, { ...base, ...ids, detail: origErr.message, cap }, 500);
  }
  // Undo restores exactly what was live before this write.
  const { data: jobUpd, error: jobUpdErr } = await service
    .from("brain_image_jobs")
    .update({ before_urls: beforeUrls, updated_at: new Date().toISOString() })
    .eq("id", jobId)
    .eq("status", "approved")
    .select("id");
  if (jobUpdErr || !Array.isArray(jobUpd) || jobUpd.length === 0) {
    return refuse("job_update_failed", IMAGE_REFUSAL_REASONS.job_update_failed, { ...base, ...ids, detail: jobUpdErr?.message ?? "job is no longer approved", cap }, jobUpdErr ? 500 : 200);
  }
  // Decision log write before the live write: a failed write does not apply.
  try {
    await recordSnapshot(service, plan.decisionId, "act_before", {
      image_urls: beforeUrls,
      image_count: beforeUrls.length,
      ebay_qty: live.quantity,
      profit_source: IMAGE_PROFIT_SOURCE,
    }, "live_read", { sku: plan.sku, platform: "ebay" });
  } catch (e) {
    return refuse("decision_log_failed", IMAGE_REFUSAL_REASONS.decision_log_failed, { ...base, ...ids, detail: errMsg(e), cap });
  }

  const built = buildImageUpdateBody({ sku: plan.sku, imageUrls: plan.afterUrls, quantity: live.quantity });
  if (!built.ok) return refuseImage(built, base, { ...ids, cap });

  // The one live write: imageUrls + the GET's quantity. Nothing else.
  const put = await callImageListing(ctx, built.body);
  const wrote = !put.threw && put.httpStatus >= 200 && put.httpStatus < 300 && put.data?.success === true;
  if (!wrote) {
    const error = ("update_failed: " + (put.threw ?? ("HTTP " + put.httpStatus + " " + String(put.data?.error ?? "")).trim())).slice(0, 500);
    const { error: logErr } = await service
      .from("brain_act_log")
      .insert(buildImageActRow({ status: "failed", productId: plan.productId, sku: plan.sku, decisionId: plan.decisionId, createdBy: userId, error }));
    if (logErr) console.error(LOG_PREFIX, "image_failed_row_insert_failed", logErr.message);
    const killSwitchTripped = await tripAfterWriteFailures(service, "image_confirm", isLoggedRealWriteFailure(!logErr, error));
    let decisionTransitionError: string | null = null;
    try {
      await transitionDecision(service, plan.decisionId, "failed", error);
    } catch (e) {
      decisionTransitionError = errMsg(e);
    }
    return refuse("update_failed", IMAGE_REFUSAL_REASONS.update_failed, {
      ...base,
      ...ids,
      detail: error,
      act_logged: !logErr,
      kill_switch_tripped: killSwitchTripped,
      cap,
      ...(decisionTransitionError ? { decision_transition_error: decisionTransitionError } : {}),
    });
  }

  // Written. Bookkeeping is best-effort and reported (the new set is already live).
  const bookkeepingErrors: string[] = [];
  const { data: applied, error: appliedErr } = await service
    .from("brain_act_log")
    .insert(buildImageActRow({ status: "applied", productId: plan.productId, sku: plan.sku, decisionId: plan.decisionId, createdBy: userId }))
    .select("id")
    .maybeSingle();
  if (appliedErr) bookkeepingErrors.push("act_log_insert_failed: " + appliedErr.message);
  const actLogId: string | null = applied?.id ?? null;

  const { error: jobDoneErr } = await service
    .from("brain_image_jobs")
    .update({ status: "applied", act_log_id: actLogId, updated_at: new Date().toISOString() })
    .eq("id", jobId);
  if (jobDoneErr) bookkeepingErrors.push("job_applied_failed: " + jobDoneErr.message);

  let decisionStatus = "approved";
  try {
    await transitionDecision(service, plan.decisionId, "acted", "image_confirm: image set on " + plan.sku, {
      metrics_after: {
        lever: IMAGE_LEVER,
        act_log_id: actLogId,
        write: "update_item",
        before_count: beforeUrls.length,
        after_count: plan.afterUrls.length,
        outcome_metric: IMAGE_PROFIT_SOURCE,
      },
    });
    decisionStatus = "acted";
  } catch (e) {
    bookkeepingErrors.push("decision_transition_failed: " + errMsg(e));
  }

  let experimentId: string | null = null;
  const ep = buildImageExperimentInput({ sku: plan.sku, beforeUrls, afterUrls: plan.afterUrls, decisionId: plan.decisionId, jobId, isTest: plan.isTest });
  try {
    const pr = await proposeOrMatchExperiment(service, matchedExperimentId, ep.input as unknown as Parameters<typeof proposeExperiment>[1]);
    if (pr.ok) {
      experimentId = pr.experiment_id;
      await activateExperiment(service, {
        experiment_id: pr.experiment_id,
        act_log_id: actLogId,
        before_patch: { imageUrls: beforeUrls },
        after_patch: { imageUrls: plan.afterUrls },
        window_days: plan.windowDays,
      });
    } else {
      bookkeepingErrors.push("experiment_refused: " + pr.refused + (pr.detail ? " (" + pr.detail + ")" : ""));
    }
  } catch (e) {
    bookkeepingErrors.push("experiment_failed: " + errMsg(e));
  }

  if (bookkeepingErrors.length) console.error(LOG_PREFIX, "image_confirm_bookkeeping", jobId, bookkeepingErrors.join("; "));
  console.log(LOG_PREFIX, "image_confirm", plan.sku, beforeUrls.length, "->", plan.afterUrls.length);
  return json({
    ok: true,
    ...base,
    ...ids,
    before_count: beforeUrls.length,
    after_count: plan.afterUrls.length,
    act_log_id: actLogId,
    decision_status: decisionStatus,
    experiment_id: experimentId,
    window_days: plan.windowDays,
    cap: cap ? { ...cap, used: cap.used + 1, remaining: Math.max(0, cap.remaining - 1) } : null,
    ...(bookkeepingErrors.length ? { bookkeeping_errors: bookkeepingErrors } : {}),
  });
}

/**
 * image_undo: restore brain_image_jobs.before_urls on one applied ebay_image_set act. Never refused for away
 * mode, acts_enabled, or the ebay_image_set flag. Decision write first (failure = no apply), then get_item
 * (abort unless it works), then ONE update_item with before_urls + the GET's quantity.
 */
async function handleImageUndo(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  userId: string,
  ctx: ListingCtx,
): Promise<Response> {
  const base: Record<string, unknown> = { mode: "image_undo" };
  const actLogId = typeof body?.act_log_id === "string" ? body.act_log_id.trim() : "";
  if (!UUID_RE.test(actLogId)) return refuseImage(imageRefusal("invalid_act_log_id"), base, {}, 400);
  base.act_log_id = actLogId;

  const { data: actRow, error: actRowError } = await service
    .from("brain_act_log")
    .select("id, act_type, status, sku, product_id, undo_of, decision_id")
    .eq("id", actLogId)
    .maybeSingle();
  let priorUndos: { rows: unknown[] | null; error?: unknown } | null = null;
  let job: ImageJobRow | null = null;
  let jobError: unknown = null;
  if (actRow && !actRowError) {
    const r = await service.from("brain_act_log").select("id").eq("undo_of", actLogId).eq("status", "applied").limit(1);
    priorUndos = { rows: Array.isArray(r.data) ? r.data : null, error: r.error ?? null };
    const j = await service
      .from("brain_image_jobs")
      .select(IMAGE_JOB_COLUMNS)
      .eq("act_log_id", actLogId)
      .order("created_at", { ascending: false })
      .limit(1);
    jobError = j.error ?? null;
    job = Array.isArray(j.data) && j.data.length ? j.data[0] : null;
  }
  const productId = typeof actRow?.product_id === "string" ? actRow.product_id : "";
  const guardLookup = productId ? await loadListingGuardRow(service, productId) : null;

  const plan = evaluateImageUndo({ actLogId, actRow, actRowError, priorUndos, job, jobError, guardLookup });
  if (!plan.ok) return refuseImage(plan, base);
  const ids = { decision_id: plan.decisionId, sku: plan.sku, lever: IMAGE_LEVER };

  // Decision log write first: a failed write does not apply.
  let undoDecisionId: string;
  try {
    undoDecisionId = (await insertDecision(service, undoDecisionInsert({ actLogId, sku: plan.sku, isTest: body?.is_test === true }))).id;
  } catch (e) {
    return refuse("decision_log_failed", IMAGE_REFUSAL_REASONS.decision_log_failed, { ...base, ...ids, detail: errMsg(e) });
  }

  const got = await callImageListing(ctx, { action: "get_item", sku: plan.sku });
  const live = readLiveImages(got.threw ? { success: false, error: got.threw } : got.data);
  if (!live.ok) {
    try {
      await transitionDecision(service, undoDecisionId, "failed", "image_undo: get_item failed");
    } catch (_e) { /* reported by the refusal */ }
    return refuseImage(live, base, { ...ids, undo_decision_id: undoDecisionId });
  }
  const built = buildImageUpdateBody({ sku: plan.sku, imageUrls: plan.restoreUrls, quantity: live.quantity });
  if (!built.ok) return refuseImage(built, base, { ...ids, undo_decision_id: undoDecisionId });

  const put = await callImageListing(ctx, built.body);
  const wrote = !put.threw && put.httpStatus >= 200 && put.httpStatus < 300 && put.data?.success === true;
  if (!wrote) {
    const error = ("undo_failed: " + (put.threw ?? ("HTTP " + put.httpStatus + " " + String(put.data?.error ?? "")).trim())).slice(0, 500);
    const { data: failedRow, error: logErr } = await service
      .from("brain_act_log")
      .insert(buildImageActRow({ status: "failed", productId: plan.productId, sku: plan.sku, decisionId: undoDecisionId, createdBy: userId, error, undoOf: actLogId }))
      .select("id")
      .maybeSingle();
    if (logErr) console.error(LOG_PREFIX, "image_undo_failed_row_insert_failed", logErr.message);
    const killSwitchTripped = await tripAfterWriteFailures(service, "image_undo", isLoggedRealWriteFailure(!logErr, error));
    try {
      await transitionDecision(service, undoDecisionId, "failed", error);
    } catch (_e) { /* best effort */ }
    return refuse("undo_failed", IMAGE_REFUSAL_REASONS.undo_failed, {
      ...base,
      ...ids,
      detail: error,
      undo_log_id: failedRow?.id ?? null,
      act_logged: !logErr,
      kill_switch_tripped: killSwitchTripped,
    });
  }

  const bookkeepingErrors: string[] = [];
  const { data: undoRow, error: undoLogErr } = await service
    .from("brain_act_log")
    .insert(buildImageActRow({ status: "applied", productId: plan.productId, sku: plan.sku, decisionId: undoDecisionId, createdBy: userId, undoOf: actLogId }))
    .select("id")
    .maybeSingle();
  if (undoLogErr) bookkeepingErrors.push("undo_log_insert_failed: " + undoLogErr.message);
  const { data: marked, error: markErr } = await service
    .from("brain_act_log")
    .update({ status: "undone" })
    .eq("id", actLogId)
    .eq("status", "applied")
    .select("id");
  if (markErr) bookkeepingErrors.push("undo_mark_failed: " + markErr.message);
  const originalMarked = !markErr && Array.isArray(marked) && marked.length > 0;
  const { error: jobRevErr } = await service
    .from("brain_image_jobs")
    .update({ status: "reverted", updated_at: new Date().toISOString() })
    .eq("id", plan.jobId);
  if (jobRevErr) bookkeepingErrors.push("job_reverted_failed: " + jobRevErr.message);

  // Plan 07: revert transitions only when undo runs.
  let experimentsReverted = 0;
  const { data: closedExp, error: expErr } = await service
    .from("brain_experiments")
    .update({ status: "reverted", outcome: "revert", closed_reason: "image_undo", status_note: "image_undo of act " + actLogId })
    .eq("act_log_id", actLogId)
    .eq("status", "active")
    .select("id");
  if (expErr) bookkeepingErrors.push("experiment_close_failed: " + expErr.message);
  else experimentsReverted = Array.isArray(closedExp) ? closedExp.length : 0;

  let decisionStatus: string | null = null;
  if (plan.decisionId && originalMarked) {
    try {
      const { data: dRow, error: dErr } = await service.from("brain_decisions").select("id, status").eq("id", plan.decisionId).maybeSingle();
      if (dErr) throw new Error("decision_read_failed: " + dErr.message);
      const current = String(dRow?.status || "");
      if (current === "acted" && canMove(current, "reverted")) {
        await transitionDecision(service, plan.decisionId, "reverted", "image_undo: restored before_urls on " + plan.sku + " (act " + actLogId + ")");
        decisionStatus = "reverted";
      } else {
        decisionStatus = current || null;
      }
    } catch (e) {
      bookkeepingErrors.push("decision_transition_failed: " + errMsg(e));
    }
  }
  try {
    await transitionDecision(service, undoDecisionId, "acted", "image_undo: restored " + plan.restoreUrls.length + " URLs on " + plan.sku);
  } catch (e) {
    bookkeepingErrors.push("undo_decision_transition_failed: " + errMsg(e));
  }

  if (bookkeepingErrors.length) console.error(LOG_PREFIX, "image_undo_bookkeeping", actLogId, bookkeepingErrors.join("; "));
  console.log(LOG_PREFIX, "image_undo", plan.sku, actLogId);
  return json({
    ok: true,
    ...base,
    ...ids,
    restored_count: plan.restoreUrls.length,
    undo_log_id: undoRow?.id ?? null,
    undo_decision_id: undoDecisionId,
    original_marked_undone: originalMarked,
    decision_status: decisionStatus,
    experiments_reverted: experimentsReverted,
    ...(bookkeepingErrors.length ? { bookkeeping_errors: bookkeepingErrors } : {}),
  });
}


// ---------------------------------------------------------------------------
// Autonomous eBay category changes (Plan 61 Option A): mode "category_auto"
// Cron secret or exact service key only. Picks clearly better target category via
// ebay-taxonomy suggest_category, pre-checks required item specifics via get_aspects +
// get_item, skips variation groups, enforces all Plan 61/66 guards & caps (2/day, 6 total),
// writes via ebay-manage-listing update_offer, logs undo in brain_act_log, and opens a
// Plan 45/67 30-day category experiment. dry_run performs zero DB writes and zero eBay writes.
// ---------------------------------------------------------------------------
async function handleCategoryAuto(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  body: any,
  ctx: ListingCtx,
): Promise<Response> {
  const dryRun = body?.dry_run === true;
  const maxLimit = Number.isFinite(Number(body?.limit))
    ? Math.max(1, Math.min(CATEGORY_AUTO_DAILY_CAP, Math.floor(Number(body.limit))))
    : CATEGORY_AUTO_DAILY_CAP;
  const items: Array<Record<string, unknown>> = [];
  let applied = 0;
  let wouldApply = 0;
  let closedDecisions = 0;

  try {
    // 1) Governor settings (fail closed)
    const { data: settings, error: setErr } = await service
      .from("brain_settings")
      .select("acts_enabled, act_type_enabled, daily_caps")
      .limit(1)
      .maybeSingle();
    if (setErr || !settings) {
      return json({ ok: false, mode: CATEGORY_AUTO_MODE, dry_run: dryRun, error: "settings_unreadable", detail: setErr?.message ?? null, items }, 500);
    }
    const actsEnabled = settings.acts_enabled === true;
    const actTypeEnabled = (settings.act_type_enabled && typeof settings.act_type_enabled === "object")
      ? settings.act_type_enabled as Record<string, unknown>
      : {};
    const dailyCaps = (settings.daily_caps && typeof settings.daily_caps === "object")
      ? settings.daily_caps as Record<string, unknown>
      : {};
    const dailyCapSetting = dailyCaps[CATEGORY_AUTO_ACT_TYPE] ?? 0;

    // 2) Plan 61 cap counts & already-changed SKUs from brain_act_log
    const dayStart = easternDayStartIso(new Date());
    const { data: actRows, error: actErr } = await service
      .from("brain_act_log")
      .select("sku, status, created_at")
      .eq("act_type", CATEGORY_AUTO_ACT_TYPE)
      .in("status", ["applied", "undone"])
      .limit(500);
    if (actErr) {
      return json({ ok: false, mode: CATEGORY_AUTO_MODE, dry_run: dryRun, error: "act_log_unreadable", detail: actErr.message, items }, 500);
    }
    let writtenToday = 0;
    let writtenTotal = 0;
    const changedSkus = new Set<string>();
    for (const a of (Array.isArray(actRows) ? actRows : [])) {
      writtenTotal++;
      if (String(a.created_at ?? "") >= dayStart) writtenToday++;
      const s = String(a.sku ?? "").trim().toUpperCase();
      if (s) changedSkus.add(s);
    }

    // 3) Open experiments + stop-if-worse revert count
    const { data: expRows, error: expErr } = await service
      .from("brain_experiments")
      .select("sku, lever, status")
      .in("status", ["proposed", "active", "reverted"])
      .limit(2000);
    if (expErr) {
      return json({ ok: false, mode: CATEGORY_AUTO_MODE, dry_run: dryRun, error: "experiments_unreadable", detail: expErr.message, items }, 500);
    }
    const openExperimentSkus = new Set<string>();
    let revertedCount = 0;
    for (const e of (Array.isArray(expRows) ? expRows : [])) {
      const st = String(e.status ?? "").toLowerCase();
      const lv = String(e.lever ?? "").toLowerCase();
      const s = String(e.sku ?? "").trim().toUpperCase();
      if ((st === "proposed" || st === "active") && s) openExperimentSkus.add(s);
      if (st === "reverted" && (lv === "category" || lv === "ebay_category")) revertedCount++;
    }

    // 3b) Latest diagnosis date within the last 2 ET days (today or yesterday). The nightly visibility pass
    //     runs category_auto at 2:15 AM ET, before listing_diagnose (3:15 AM ET) writes today's rows, so a
    //     today-only filter always saw 0 diagnoses. Older rows are never used.
    const etDay = easternDateKey(new Date());
    const etPrevDay = easternDateKey(new Date(Date.now() - 24 * 60 * 60 * 1000));
    const { data: latestDiag, error: latestErr } = await service
      .from("brain_listing_diagnoses")
      .select("diag_date")
      .gte("diag_date", etPrevDay)
      .lte("diag_date", etDay)
      .order("diag_date", { ascending: false })
      .limit(1);
    if (latestErr) {
      return json({ ok: false, mode: CATEGORY_AUTO_MODE, dry_run: dryRun, error: "diagnoses_unreadable", detail: latestErr.message, items }, 500);
    }
    const diagDate = (Array.isArray(latestDiag) && latestDiag[0]?.diag_date)
      ? String(latestDiag[0].diag_date).slice(0, 10)
      : etDay;

    // 4) Candidate SKUs: explicit body.skus OR open visibility category decisions + latest category diagnoses
    const candSkus = new Set<string>();
    if (Array.isArray(body?.skus) && body.skus.length) {
      for (const s of body.skus) {
        const k = String(s ?? "").trim().toUpperCase();
        if (k) candSkus.add(k);
      }
    } else {
      const { data: decs } = await service
        .from("brain_decisions")
        .select("id, sku")
        .eq("lever", "category")
        .eq("status", "proposed")
        .limit(100);
      for (const d of (Array.isArray(decs) ? decs : [])) {
        const k = String(d.sku ?? "").trim().toUpperCase();
        if (k) candSkus.add(k);
      }
      const { data: diags } = await service
        .from("brain_listing_diagnoses")
        .select("sku, lever, reviewed_lever")
        .eq("diag_date", diagDate)
        .limit(200);
      for (const dg of (Array.isArray(diags) ? diags : [])) {
        const lv = String(dg.reviewed_lever ?? dg.lever ?? "").toLowerCase();
        const k = String(dg.sku ?? "").trim().toUpperCase();
        if (k && lv === "category") candSkus.add(k);
      }
    }

    const skuList = Array.from(candSkus);
    if (!skuList.length) {
      return json({
        ok: true, mode: CATEGORY_AUTO_MODE, dry_run: dryRun,
        candidates: 0, applied: 0, would_apply: 0, closed_decisions: 0,
        written_today: writtenToday, written_total: writtenTotal, items,
      });
    }

    // 5) Load products + latest diagnoses (for variation group + family freeze) + open category decision ids
    const { data: prodRows, error: prodErr } = await service
      .from("products")
      .select("id, code, name, ebay_sku, ebay_category_id, ebay_offer_id, ebay_listing_id, ebay_item_group_key, ebay_status, ebay_do_not_list, site_only_backorder")
      .in("code", skuList);
    if (prodErr) {
      return json({ ok: false, mode: CATEGORY_AUTO_MODE, dry_run: dryRun, error: "products_unreadable", detail: prodErr.message, items }, 500);
    }
    // deno-lint-ignore no-explicit-any
    const prodBySku = new Map<string, any>();
    for (const p of (Array.isArray(prodRows) ? prodRows : [])) {
      const k = String(p.code ?? "").trim().toUpperCase();
      if (k) prodBySku.set(k, p);
    }

    const { data: diagRows } = await service
      .from("brain_listing_diagnoses")
      .select("sku, is_variation_group, evidence")
      .eq("diag_date", diagDate)
      .in("sku", skuList);
    // deno-lint-ignore no-explicit-any
    const diagBySku = new Map<string, any>();
    for (const d of (Array.isArray(diagRows) ? diagRows : [])) {
      const k = String(d.sku ?? "").trim().toUpperCase();
      if (k) diagBySku.set(k, d);
    }

    const { data: openDecRows } = await service
      .from("brain_decisions")
      .select("id, sku")
      .eq("lever", "category")
      .eq("status", "proposed")
      .in("sku", skuList);
    const decIdBySku = new Map<string, string>();
    for (const d of (Array.isArray(openDecRows) ? openDecRows : [])) {
      const k = String(d.sku ?? "").trim().toUpperCase();
      if (k && d.id && !decIdBySku.has(k)) decIdBySku.set(k, String(d.id));
    }

    const closeDecision = async (sku: string, status: "acted" | "dismissed", note: string) => {
      if (dryRun) return;
      const decId = decIdBySku.get(sku);
      if (!decId) return;
      const { error } = await service
        .from("brain_decisions")
        .update({ status, status_note: note.slice(0, 300), decided_at: new Date().toISOString() })
        .eq("id", decId)
        .eq("status", "proposed");
      if (!error) closedDecisions++;
    };

    // 6) Process candidates
    for (const sku of skuList) {
      if ((dryRun ? wouldApply : applied) >= maxLimit) {
        items.push({ sku, result: "skipped", reason: "run_limit_reached" });
        continue;
      }
      const p = prodBySku.get(sku);
      if (!p) {
        items.push({ sku, result: "skipped", reason: "product_not_found" });
        continue;
      }
      const dg = diagBySku.get(sku);
      const guard = evaluateCategoryCandidate({
        sku,
        acts_enabled: actsEnabled,
        act_type_enabled: actTypeEnabled,
        daily_cap_setting: dailyCapSetting,
        written_today: writtenToday,
        written_total: writtenTotal,
        reverted_count: revertedCount,
        changed_skus: changedSkus,
        open_experiment_skus: openExperimentSkus,
        ebay_status: p.ebay_status,
        ebay_do_not_list: p.ebay_do_not_list,
        site_only_backorder: p.site_only_backorder,
        is_variation_group: dg?.is_variation_group === true,
        ebay_item_group_key: p.ebay_item_group_key,
        ebay_offer_id: p.ebay_offer_id,
        ebay_listing_id: p.ebay_listing_id,
        current_category_id: p.ebay_category_id,
        family_frozen: isCategoryFamilyFrozen(dg?.evidence),
      });
      if (!guard.ok) {
        items.push({ sku, result: "skipped", reason: guard.reason });
        continue;
      }

      const currentCat = String(p.ebay_category_id).trim();
      const query = String(p.name ?? "").trim().slice(0, 120);
      if (!query) {
        items.push({ sku, result: "skipped", reason: "missing_product_name" });
        continue;
      }

      // Taxonomy suggest_category (read-only)
      const sug = await callListingCreateTaxonomy(ctx, { action: "suggest_category", query });
      if (!sug.ok) {
        items.push({ sku, result: "skipped", reason: "suggest_category_failed", detail: sug.error });
        continue;
      }
      const picked = pickBetterCategory({
        currentCategoryId: currentCat,
        suggestions: Array.isArray(sug.data?.suggestions) ? sug.data.suggestions : [],
      });
      if (!picked.ok || !picked.categoryId) {
        items.push({ sku, result: "no_change", reason: picked.reason, current_category_id: currentCat });
        await closeDecision(sku, "dismissed", "category_auto: " + picked.reason);
        continue;
      }

      // Required specifics pre-check (read-only get_aspects + get_item)
      const asp = await callListingCreateTaxonomy(ctx, { action: "get_aspects", categoryId: picked.categoryId });
      if (!asp.ok) {
        items.push({ sku, result: "skipped", reason: "get_aspects_failed", detail: asp.error, target_category_id: picked.categoryId });
        continue;
      }
      const ebaySku = String(p.ebay_sku || p.code || sku).trim();
      const liveItem = await callListingCreateEbay(ctx, { action: "get_item", sku: ebaySku }, ["get_item"]);
      const listingAspects = liveItem.data?.item?.product?.aspects;
      if (liveItem.httpStatus < 200 || liveItem.httpStatus >= 300 || !listingAspects || typeof listingAspects !== "object") {
        items.push({ sku, result: "skipped", reason: "get_item_failed", target_category_id: picked.categoryId });
        continue;
      }
      const reqCheck = checkCategoryRequiredAspects({
        targetAspects: Array.isArray(asp.data?.aspects) ? asp.data.aspects : [],
        listingAspects: listingAspects as Record<string, unknown>,
      });
      if (!reqCheck.ok) {
        items.push({
          sku, result: "skipped", reason: "missing_required_aspects",
          current_category_id: currentCat, target_category_id: picked.categoryId,
          missing: reqCheck.missing, invalid: reqCheck.invalid,
        });
        continue;
      }

      if (dryRun) {
        wouldApply++;
        items.push({
          sku, result: "would_apply",
          before_category_id: currentCat, after_category_id: picked.categoryId,
          target_category_name: picked.categoryName, required_checked: reqCheck.checked,
        });
        continue;
      }

      // Live write via ebay-manage-listing update_offer
      const upd = await callListingCreateEbay(ctx, {
        action: "update_offer",
        offerId: String(p.ebay_offer_id).trim(),
        sku: ebaySku,
        expectedSku: ebaySku,
        listingId: String(p.ebay_listing_id).trim(),
        categoryId: picked.categoryId,
      }, ["update_offer"]);
      const updOk = upd.httpStatus >= 200 && upd.httpStatus < 300 && upd.data?.success === true;
      const errDetail = updOk ? null : String(upd.threw ?? upd.data?.error ?? ("HTTP " + upd.httpStatus)).slice(0, 300);

      // Log undo row in brain_act_log
      const { data: logRow } = await service.from("brain_act_log").insert({
        act_type: CATEGORY_AUTO_ACT_TYPE,
        product_id: p.id,
        sku,
        lever: "category",
        before_text: currentCat,
        after_text: picked.categoryId,
        status: updOk ? "applied" : "failed",
        error: errDetail,
        decision_id: decIdBySku.get(sku) ?? null,
      }).select("id").maybeSingle();
      const actLogId = logRow?.id ? String(logRow.id) : null;

      if (!updOk) {
        items.push({ sku, result: "failed", reason: "update_offer_failed", detail: errDetail, act_log_id: actLogId });
        continue;
      }

      writtenToday++;
      writtenTotal++;
      applied++;
      changedSkus.add(sku);
      openExperimentSkus.add(sku);

      // Open & activate Plan 45/67 30-day category experiment
      let experimentId: string | null = null;
      try {
        const prop = await proposeExperiment(service, {
          sku,
          lever: "category",
          platform: "ebay",
          hypothesis: "Moving " + sku + " from category " + currentCat + " to " + picked.categoryId + " lifts 30-day impressions",
          change_text: "category: " + currentCat + " -> " + picked.categoryId + (picked.categoryName ? " (" + picked.categoryName + ")" : ""),
          before_patch: { category_id: currentCat },
          after_patch: { category_id: picked.categoryId, category_name: picked.categoryName },
          actor: "brain-safe-act:category_auto",
          rationale: "plan 61 autonomous category fix (required aspects pre-checked)",
          dedupe_key: "experiment:category-auto:" + sku + ":" + currentCat + ":" + picked.categoryId,
          window_days: CATEGORY_EXPERIMENT_WINDOW_DAYS,
          policy_flags: { plan: "brain/61", source: CATEGORY_AUTO_MODE, act_log_id: actLogId, undo_before_category_id: currentCat },
        });
        if (prop.ok) {
          experimentId = prop.experiment_id;
          await activateExperiment(service, {
            experiment_id: prop.experiment_id,
            act_log_id: actLogId,
            before_patch: { category_id: currentCat },
            after_patch: { category_id: picked.categoryId, category_name: picked.categoryName },
            window_days: CATEGORY_EXPERIMENT_WINDOW_DAYS,
          });
        }
      } catch (expErr) {
        console.warn(LOG_PREFIX, "category_auto_experiment_warn", sku, errMsg(expErr));
      }

      await closeDecision(sku, "acted", "category_auto: " + currentCat + " -> " + picked.categoryId);
      items.push({
        sku, result: "applied",
        before_category_id: currentCat, after_category_id: picked.categoryId,
        target_category_name: picked.categoryName, act_log_id: actLogId, experiment_id: experimentId,
      });
    }

    return json({
      ok: true, mode: CATEGORY_AUTO_MODE, dry_run: dryRun,
      candidates: skuList.length, applied, would_apply: wouldApply, closed_decisions: closedDecisions,
      written_today: writtenToday, written_total: writtenTotal, items,
    });
  } catch (e) {
    console.error(LOG_PREFIX, "category_auto_failed", errMsg(e));
    return json({ ok: false, mode: CATEGORY_AUTO_MODE, dry_run: dryRun, error: "category_auto_failed", detail: errMsg(e), items }, 500);
  }
}


// ---------------------------------------------------------------------------
// item_specifics_auto: automated merge-only fill of missing RECOMMENDED item specifics
// for single SKUs and variation groups. Candidates: latest brain_listing_diagnoses
// (today or yesterday ET) with lever item_specifics, plus visibility_first rows when
// include_visibility_first=true. Values only from plan 72 aspectGapCore (product facts or one
// exact same-family value). Never overwrites or deletes an existing aspect; never touches a
// variation-defining aspect on a group. Skips a listing when ebay-manage-listing would add
// placeholder defaults (Brand/Type/Department/Color) for aspects still missing.
// dry_run:true = zero DB writes and zero eBay writes.
// ---------------------------------------------------------------------------
// deno-lint-ignore no-explicit-any
async function handleItemSpecificsAuto(service: any, body: any, ctx: ListingCtx): Promise<Response> {
  const MODE = ITEM_SPECIFICS_AUTO_MODE;
  const dryRun = body?.dry_run === true;
  const includeVf = body?.include_visibility_first === true;
  const items: Array<Record<string, unknown>> = [];
  let applied = 0;
  let wouldApply = 0;
  let marketplaceWrites = 0;
  try {
    const { data: settings, error: setErr } = await service.from("brain_settings").select("acts_enabled").limit(1).maybeSingle();
    if (setErr || !settings) return json({ ok: false, mode: MODE, dry_run: dryRun, error: "settings_unreadable", detail: setErr?.message ?? null }, 500);
    const actsEnabled = settings.acts_enabled === true;

    const { data: gcfg, error: gErr } = await service.from("brain_growth_config").select("aspect_fill_daily_cap").limit(1).maybeSingle();
    if (gErr) return json({ ok: false, mode: MODE, dry_run: dryRun, error: "growth_config_unreadable", detail: gErr.message }, 500);
    const cap = itemSpecificsDailyCap(gcfg?.aspect_fill_daily_cap);

    const dayStart = easternDayStartIso(new Date());
    const { data: actRows, error: actErr } = await service.from("brain_act_log").select("sku, created_at")
      .eq("act_type", ITEM_SPECIFICS_AUTO_ACT_TYPE).eq("status", "applied").gte("created_at", dayStart).limit(500);
    if (actErr) return json({ ok: false, mode: MODE, dry_run: dryRun, error: "act_log_unreadable", detail: actErr.message }, 500);
    let usedToday = (Array.isArray(actRows) ? actRows : []).length;
    const usedAtStart = usedToday; // reported used_today stays the DB count (dry_run simulates the cap in usedToday)

    const etDay = easternDateKey(new Date());
    const etPrevDay = easternDateKey(new Date(Date.now() - 24 * 60 * 60 * 1000));
    const { data: latestDiag, error: latestErr } = await service.from("brain_listing_diagnoses").select("diag_date")
      .gte("diag_date", etPrevDay).lte("diag_date", etDay).order("diag_date", { ascending: false }).limit(1);
    if (latestErr) return json({ ok: false, mode: MODE, dry_run: dryRun, error: "diagnoses_unreadable", detail: latestErr.message }, 500);
    const diagDate = (Array.isArray(latestDiag) && latestDiag[0]?.diag_date) ? String(latestDiag[0].diag_date).slice(0, 10) : etDay;

    const { data: diagRows, error: dErr } = await service.from("brain_listing_diagnoses")
      .select("sku, lever, reviewed_lever, cause, rank, priority_score, is_variation_group, evidence")
      .eq("diag_date", diagDate).limit(500);
    if (dErr) return json({ ok: false, mode: MODE, dry_run: dryRun, error: "diagnoses_unreadable", detail: dErr.message }, 500);
    let candidates = selectItemSpecificsCandidates(Array.isArray(diagRows) ? diagRows : [], includeVf);
    if (Array.isArray(body?.skus) && body.skus.length) {
      const want = new Set(body.skus.map((s: unknown) => String(s ?? "").trim().toUpperCase()));
      candidates = candidates.filter((c) => want.has(c.sku));
    }
    const summary = () => ({
      ok: true, mode: MODE, dry_run: dryRun, diag_date: diagDate, include_visibility_first: includeVf,
      acts_enabled: actsEnabled, daily_cap: cap, used_today: usedAtStart, remaining_cap: Math.max(0, cap - usedToday),
      candidates: candidates.length, applied, would_apply: wouldApply, marketplace_writes: marketplaceWrites, items,
    });
    if (!candidates.length) return json(summary());

    // Products (all, for candidates + same-family siblings)
    const { data: prodRows, error: pErr } = await service.from("products")
      .select("id, code, name, ebay_sku, ebay_category_id, ebay_item_group_key, ebay_status, ebay_do_not_list, site_only_backorder").limit(2000);
    if (pErr) return json({ ok: false, mode: MODE, dry_run: dryRun, error: "products_unreadable", detail: pErr.message }, 500);
    // deno-lint-ignore no-explicit-any
    const prodBySku = new Map<string, any>();
    for (const p of (Array.isArray(prodRows) ? prodRows : [])) prodBySku.set(String(p.code ?? "").trim().toUpperCase(), p);

    const { data: famRows } = await service.from("brain_family_members").select("sku, family_key, role").limit(2000);
    const famBySku = new Map<string, { family_key: string; role: string }>();
    for (const f of (Array.isArray(famRows) ? famRows : [])) {
      famBySku.set(String(f.sku ?? "").trim().toUpperCase(), { family_key: String(f.family_key ?? ""), role: String(f.role ?? "").toLowerCase() });
    }

    const candIds = candidates.map((c) => prodBySku.get(c.sku)?.id).filter(Boolean);
    const variantsByProduct = new Map<string, Array<{ option_name: unknown; option_value: unknown }>>();
    if (candIds.length) {
      const { data: vRows } = await service.from("product_variants").select("product_id, option_name, option_value, is_active").in("product_id", candIds).limit(2000);
      for (const v of (Array.isArray(vRows) ? vRows : [])) {
        if (v.is_active === false) continue;
        const k = String(v.product_id);
        if (!variantsByProduct.has(k)) variantsByProduct.set(k, []);
        variantsByProduct.get(k)!.push({ option_name: v.option_name, option_value: v.option_value });
      }
    }

    const catIds = Array.from(new Set((Array.isArray(prodRows) ? prodRows : []).map((p: any) => String(p.ebay_category_id ?? "").trim()).filter(Boolean)));
    const aspectsByCat = new Map<string, any[]>();
    if (catIds.length) {
      const { data: cacheRows } = await service.from("ebay_category_cache").select("category_id, aspects").in("category_id", catIds);
      for (const c of (Array.isArray(cacheRows) ? cacheRows : [])) aspectsByCat.set(String(c.category_id), Array.isArray(c.aspects) ? c.aspects : []);
    }

    // Live read (read-only) of a product's current aspects.
    // deno-lint-ignore no-explicit-any
    const readLive = async (p: any): Promise<{ ok: boolean; isGroup: boolean; aspects: Record<string, unknown>; group?: any; error?: string }> => {
      const gk = String(p?.ebay_item_group_key ?? "").trim();
      if (gk) {
        const r = await callListingCreateEbay(ctx, { action: "get_item_group", inventoryItemGroupKey: gk }, ["get_item_group"]);
        const g = r.data?.itemGroup;
        if (r.threw || r.httpStatus < 200 || r.httpStatus >= 300 || !g || typeof g !== "object") return { ok: false, isGroup: true, aspects: {}, error: String(r.threw ?? r.data?.error ?? "HTTP " + r.httpStatus).slice(0, 200) };
        return { ok: true, isGroup: true, aspects: g.aspects && typeof g.aspects === "object" ? g.aspects : {}, group: g };
      }
      const sku = String(p?.ebay_sku || p?.code || "").trim();
      const r = await callListingCreateEbay(ctx, { action: "get_item", sku }, ["get_item"]);
      const it = r.data?.item;
      if (r.threw || r.httpStatus < 200 || r.httpStatus >= 300 || !it || typeof it !== "object") return { ok: false, isGroup: false, aspects: {}, error: String(r.threw ?? r.data?.error ?? "HTTP " + r.httpStatus).slice(0, 200) };
      const a = it.product?.aspects;
      return { ok: true, isGroup: false, aspects: a && typeof a === "object" ? a : {}, group: it };
    };
    const liveCache = new Map<string, Awaited<ReturnType<typeof readLive>>>();
    const liveOf = async (sku: string) => {
      if (!liveCache.has(sku)) liveCache.set(sku, await readLive(prodBySku.get(sku)));
      return liveCache.get(sku)!;
    };

    for (const c of candidates) {
      const sku = c.sku;
      const base = { sku, source: c.source, rank: c.rank, priority_score: c.priority_score };
      const p = prodBySku.get(sku);
      if (!p) { items.push({ ...base, result: "skipped", skipped_reason: "product_not_found" }); continue; }
      const fam = famBySku.get(sku);
      const roleProtected = !!fam && (fam.role === "teach_only" || fam.role === "excluded");
      const isGroupHint = !!String(p.ebay_item_group_key ?? "").trim();
      const common = {
        ...base, is_variation_group: isGroupHint, category_id: p.ebay_category_id ?? null,
        ebay_item_group_key: p.ebay_item_group_key ?? null,
      };
      if (p.ebay_do_not_list !== false) { items.push({ ...common, result: "skipped", skipped_reason: "do_not_list" }); continue; }
      if (p.site_only_backorder === true) { items.push({ ...common, result: "skipped", skipped_reason: "backorder" }); continue; }
      if (String(p.ebay_status ?? "").toLowerCase() !== "active") { items.push({ ...common, result: "skipped", skipped_reason: "not_active" }); continue; }
      if (roleProtected) { items.push({ ...common, result: "skipped", skipped_reason: "protected_family_role_" + fam!.role }); continue; }

      const live = await liveOf(sku);
      if (!live.ok) { items.push({ ...common, result: "skipped", skipped_reason: "live_read_failed", detail: live.error }); continue; }
      const variationAspects = live.isGroup ? variationAspectNames(live.group?.variesBy) : [];
      const catAspects = aspectsByCat.get(String(p.ebay_category_id ?? "").trim()) ?? [];
      const gaps = recommendedGaps(catAspects as any, live.aspects as any);

      // Product facts (variant option name match, or one allowed taxonomy value in the product name)
      const pf = buildProductFacts(gaps.map((g) => ({ name: g.name, allowed_values: g.allowed_values })), {
        name: p.name, variantOptions: variantsByProduct.get(String(p.id)) ?? [],
      });

      // Same-family sibling values from live reads (active siblings only)
      const familyValues: Record<string, string[]> = {};
      const siblingErrors: string[] = [];
      if (fam?.family_key) {
        for (const [sSku, f] of famBySku) {
          if (sSku === sku || f.family_key !== fam.family_key) continue;
          const sp = prodBySku.get(sSku);
          if (!sp || String(sp.ebay_status ?? "").toLowerCase() !== "active") continue;
          const sl = await liveOf(sSku);
          if (!sl.ok) { siblingErrors.push(sSku); continue; }
          for (const [name, v] of Object.entries(sl.aspects)) {
            const vals = (Array.isArray(v) ? v : [v]).map((x) => String(x ?? "").trim()).filter(Boolean);
            if (vals.length !== 1) continue;
            const key = Object.keys(familyValues).find((k) => k.toLowerCase() === name.toLowerCase()) ?? name;
            (familyValues[key] ??= []).push(vals[0]);
          }
        }
      }

      const plan = planItemSpecificsFill({
        sku, isVariationGroup: live.isGroup, variationAspects,
        ebay_do_not_list: p.ebay_do_not_list !== false, backorder: p.site_only_backorder === true,
        ebay_status: p.ebay_status, categoryAspects: catAspects as any, listingAspects: live.aspects as any,
        productFacts: pf.facts, familyValues,
      });
      const detail = {
        ...common, is_variation_group: live.isGroup, variation_aspects: variationAspects,
        before_aspects: live.aspects, recommended_gaps: gaps.map((g) => g.name),
        proposed_aspects: plan.proposed, unfilled: plan.unfilled, variation_aspects_skipped: plan.variation_aspects_skipped,
        ambiguous_facts: pf.ambiguous, sibling_read_errors: siblingErrors,
      };
      if (!plan.ok) { items.push({ ...detail, result: "skipped", skipped_reason: plan.skipped_reason }); continue; }
      if (plan.would_invent_defaults.length) {
        items.push({ ...detail, result: "skipped", skipped_reason: "writer_would_add_placeholder_defaults", would_invent_defaults: plan.would_invent_defaults });
        continue;
      }
      if (live.isGroup) {
        const g = live.group ?? {};
        if (!Array.isArray(g.variantSKUs) || !g.variantSKUs.length || !g.variesBy || typeof g.title !== "string") {
          items.push({ ...detail, result: "skipped", skipped_reason: "group_payload_incomplete" });
          continue;
        }
      }
      if (usedToday >= cap) { items.push({ ...detail, result: "skipped", skipped_reason: "daily_cap_reached" }); continue; }

      if (dryRun) {
        wouldApply++;
        usedToday++;
        items.push({ ...detail, result: "would_apply", after_aspects: plan.merged_aspects });
        continue;
      }
      if (!actsEnabled) { items.push({ ...detail, result: "skipped", skipped_reason: "acts_disabled" }); continue; }

      let writeBody: Record<string, unknown>;
      let allowed: string[];
      if (live.isGroup) {
        const g = live.group;
        writeBody = {
          action: "update_item_group", inventoryItemGroupKey: String(p.ebay_item_group_key).trim(),
          title: g.title, description: g.description, imageUrls: g.imageUrls, variantSKUs: g.variantSKUs, variesBy: g.variesBy,
          aspects: plan.merged_aspects,
        };
        allowed = ["update_item_group"];
      } else {
        writeBody = { action: "update_item", sku: String(p.ebay_sku || p.code).trim(), product: { aspects: plan.merged_aspects } };
        allowed = ["update_item"];
      }
      const w = await callListingCreateEbay(ctx, writeBody, allowed);
      marketplaceWrites++;
      const wOk = !w.threw && w.httpStatus >= 200 && w.httpStatus < 300 && w.data?.success !== false;
      let verified = false;
      let afterLive: Record<string, unknown> | null = null;
      if (wOk) {
        const rb = await readLive(p);
        afterLive = rb.ok ? rb.aspects : null;
        verified = rb.ok && verifyItemSpecificsMerge(live.aspects as any, rb.aspects as any, plan.proposed);
      }
      const errDetail = wOk ? (verified ? null : "readback_mismatch") : String(w.threw ?? w.data?.error ?? "HTTP " + w.httpStatus).slice(0, 300);
      const { data: logRow } = await service.from("brain_act_log").insert({
        act_type: ITEM_SPECIFICS_AUTO_ACT_TYPE, product_id: p.id, sku, lever: "item_specifics",
        before_text: JSON.stringify(live.aspects), after_text: JSON.stringify(afterLive ?? plan.merged_aspects),
        status: wOk && verified ? "applied" : "failed", error: errDetail,
      }).select("id").maybeSingle();
      if (wOk && verified) { applied++; usedToday++; items.push({ ...detail, result: "applied", after_aspects: afterLive, act_log_id: logRow?.id ?? null }); }
      else items.push({ ...detail, result: "failed", skipped_reason: errDetail, act_log_id: logRow?.id ?? null });
    }
    return json(summary());
  } catch (e) {
    console.error(LOG_PREFIX, "item_specifics_auto_failed", errMsg(e));
    return json({ ok: false, mode: MODE, dry_run: dryRun, error: "item_specifics_auto_failed", detail: errMsg(e), marketplace_writes: marketplaceWrites, items }, 500);
  }
}

async function handle(req: Request): Promise<Response> {  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeadersJson });
  }
  if (req.method !== "POST") {
    return refuse("method_not_allowed", "Use POST with a JSON body.", {}, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
    return refuse("server_misconfigured", "Supabase env vars are missing on the function.", {}, 500);
  }

  const authHeader = req.headers.get("authorization") || "";
  // brain/52 phase 4: listing_create_auto is the only mode a cron secret or the exact service key may run.
  // Any other mode from those callers keeps the old refusal; an admin JWT asking for it gets 401 below.
  if (isListingCreateAutoCaller(req, supabaseServiceKey)) {
    // deno-lint-ignore no-explicit-any
    let autoBody: any = null;
    try {
      autoBody = await req.json();
    } catch {
      return refuse("invalid_json", "Body must be JSON: { mode: \"listing_create_auto\", product_id }.", {}, 400);
    }
    if (autoBody?.mode === LISTING_AUTO_MODE) {
      // brain/49 phase 4: automatic listing text write / settle / restore (no away gate: not a price or ads act).
      return await handleListingAuto(createClient(supabaseUrl, supabaseServiceKey), autoBody, {
        supabaseUrl,
        supabaseAnonKey: supabaseServiceKey, // brain/49 p7: apikey must match the non-JWT service bearer at the gateway
        authHeader: `Bearer ${supabaseServiceKey}`,
      });
    }
    if (autoBody?.mode === IMAGE_AUTO_MODE) {
      // brain/51 phase 4: real-photo reorder / crop / brighten write, pick, settle and restore (no generator, no spend).
      return await handleImageAuto(createClient(supabaseUrl, supabaseServiceKey), autoBody, {
        supabaseUrl,
        supabaseAnonKey: supabaseServiceKey, // apikey must match the non-JWT service bearer at the gateway (brain/49 p7)
        authHeader: `Bearer ${supabaseServiceKey}`,
      });
    }
    if (autoBody?.mode === PRICE_AUTO_APPLY_MODE) {
      // brain/54 phase 4: automatic price / ad rate / Best Offer / site price write, settle, site judge and restore.
      // Away mode is per lever inside the module (price, ads and site price wait; Best Offer settings still run).
      return await handlePriceAutoApply(createClient(supabaseUrl, supabaseServiceKey), autoBody, {
        supabaseUrl,
        supabaseAnonKey: supabaseServiceKey, // apikey must match the non-JWT service bearer at the gateway (brain/49 p7)
        authHeader: `Bearer ${supabaseServiceKey}`,
      });
    }
    if (autoBody?.mode === ITEM_SPECIFICS_AUTO_MODE) {
      return await handleItemSpecificsAuto(createClient(supabaseUrl, supabaseServiceKey), autoBody, {
        supabaseUrl,
        supabaseAnonKey: supabaseServiceKey,
        authHeader: 'Bearer ' + supabaseServiceKey,
      });
    }
    if (autoBody?.mode === CATEGORY_AUTO_MODE) {
      return await handleCategoryAuto(createClient(supabaseUrl, supabaseServiceKey), autoBody, {
        supabaseUrl,
        supabaseAnonKey: supabaseServiceKey,
        authHeader: `Bearer ${supabaseServiceKey}`,
      });
    }
    if (autoBody?.mode === SELLER_OFFER_AUTO_MODE) {
      // brain/42 phase 3: seller-initiated offers to watchers (gate, floor, cap, send or draft bells, send log).
      const r = await runSellerOfferAuto(createClient(supabaseUrl, supabaseServiceKey), autoBody);
      console.log(LOG_PREFIX, SELLER_OFFER_AUTO_MODE, r.body?.ok === true ? "ok" : String(r.body?.error ?? r.body?.skipped ?? "refused"));
      return json(r.body, r.status);
    }
    if (autoBody?.mode === BUNDLE_CREATE_AUTO_MODE) {
      // brain/53 phase 4: nightly bundle pack (shell + virtual bundle rules + plan 48 qty) published through the
      // plan 52 listing_create_auto path. Away gate first (it creates and publishes). Never ends a listing.
      const bundleService = createClient(supabaseUrl, supabaseServiceKey);
      const awayBundle = await listingCreateAutoAwayRefusal(bundleService);
      if (awayBundle) return awayBundle;
      const bundleCtx: ListingCtx = {
        supabaseUrl,
        supabaseAnonKey: supabaseServiceKey, // apikey must match the non-JWT service bearer at the gateway (brain/49 p7)
        authHeader: `Bearer ${supabaseServiceKey}`,
      };
      const r = await runBundleCreateAuto(bundleService, autoBody, {
        insertDecision: (svc, row) => insertDecision(svc, row as DecisionInsert),
        // Specifics gap fix: read-only get_item of the single to copy its live eBay specifics onto the pack.
        readItem: async (sku: string) => {
          const r = await callListingCreateEbay(bundleCtx, { action: "get_item", sku }, ["get_item"]);
          const aspects = r.data?.item?.product?.aspects;
          return { ok: r.httpStatus >= 200 && r.httpStatus < 300 && !!aspects && typeof aspects === "object", aspects: aspects && typeof aspects === "object" ? aspects : null };
        },
        publish: async (packProductId) => {
          const res = await handleListingCreateAuto(bundleService, { product_id: packProductId }, bundleCtx, { bundlePack: true });
          let parsed: Record<string, unknown> | null = null;
          try {
            parsed = await res.json();
          } catch {
            parsed = null;
          }
          return { http: res.status, body: parsed };
        },
      });
      console.log(LOG_PREFIX, BUNDLE_CREATE_AUTO_MODE, r.body?.ok === true ? "ok" : String(r.body?.error ?? "refused"));
      return json(r.body, r.status);
    }
    if (autoBody?.mode !== "listing_create_auto") {
      return refuse("auto_caller_mode_refused", "Cron and service-key callers may run only listing_create_auto, listing_auto, price_auto_apply, seller_offer_auto, image_auto or bundle_create_auto.", {}, 403);
    }
    const autoService = createClient(supabaseUrl, supabaseServiceKey);
    // Away mode refuses (listing_create_confirm and listing_create_publish are in AWAY_PRICE_ACTS; unreadable refuses).
    const awayAuto = await listingCreateAutoAwayRefusal(autoService);
    if (awayAuto) return awayAuto;
    return await handleListingCreateAuto(autoService, autoBody, {
      supabaseUrl,
      supabaseAnonKey: supabaseServiceKey, // brain/49 p7: apikey must match the non-JWT service bearer at the gateway
      authHeader: `Bearer ${supabaseServiceKey}`,
    });
  }
  if (!authHeader) return refuse("unauthorized", "Sign in as admin first.", {}, 401);
  const admin = await requireAdminJson(createClient, supabaseUrl, supabaseAnonKey, authHeader, LOG_PREFIX);
  if (!admin.ok) {
    return admin.response.status === 401
      ? refuse("unauthorized", "Sign in as admin first.", {}, 401)
      : refuse("forbidden", "Admin access required.", {}, 403);
  }
  if (!admin.userId) {
    // Safe acts need Justin's own click (no cron / service-role / bulk callers).
    return refuse("admin_user_required", "Safe acts run only from a signed-in admin user, not a service key.", {}, 403);
  }

  // deno-lint-ignore no-explicit-any
  let body: any = null;
  try {
    body = await req.json();
  } catch {
    return refuse("invalid_json", "Body must be JSON: { mode, notification_id } or { mode: \"undo\", act_log_id }.", {}, 400);
  }
  if (typeof body?.mode === "string" && CHOICE_MODES.includes(body.mode)) {
    // brain/63-activity-choices phase 3: Activity Approve/Deny for record-only choices (season tilt hand-off, propose-end,
    // fillable parcel, advisor item) and Deny + 14-day snooze for any bell. DB only: no marketplace call, no spend.
    const r = await runChoiceMode(createClient(supabaseUrl, supabaseServiceKey), body, admin.userId);
    console.log(LOG_PREFIX, body.mode, r.body?.ok === true ? "ok" : String(r.body?.error ?? "refused"));
    return json(r.body, r.status);
  }
  if (body?.mode === "bundle_create_auto") {
    // brain/53 phase 4: the automatic bundle pack run is cron secret or exact service key only (handled before admin auth).
    return refuse("unauthorized", "bundle_create_auto runs only from the cron secret or the service key.", { mode: "bundle_create_auto" }, 401);
  }
  const mode: Mode | null = body?.mode === "preview"
    ? "preview"
    : body?.mode === "confirm"
    ? "confirm"
    : body?.mode === "undo"
    ? "undo"
    : body?.mode === "settings_update"
    ? "settings_update"
    : body?.mode === "support_send"
    ? "support_send"
    : body?.mode === "listing_preview"
    ? "listing_preview"
    : body?.mode === "listing_confirm"
    ? "listing_confirm"
    : body?.mode === "listing_undo"
    ? "listing_undo"
    : body?.mode === "bundle_preview"
    ? "bundle_preview"
    : body?.mode === "bundle_confirm_discount"
    ? "bundle_confirm_discount"
    : body?.mode === "bundle_undo_discount"
    ? "bundle_undo_discount"
    : body?.mode === "bundle_confirm_create"
    ? "bundle_confirm_create"
    : body?.mode === "price_preview"
    ? "price_preview"
    : body?.mode === "price_confirm"
    ? "price_confirm"
    : body?.mode === "price_undo"
    ? "price_undo"
    : body?.mode === "price_auto"
    ? "price_auto"
    : body?.mode === "policy_paste"
    ? "policy_paste"
    : body?.mode === "image_decide"
    ? "image_decide"
    : body?.mode === "image_preview"
    ? "image_preview"
    : body?.mode === "image_confirm"
    ? "image_confirm"
    : body?.mode === "image_undo"
    ? "image_undo"
    : body?.mode === "raise_preview"
    ? "raise_preview"
    : body?.mode === "raise_confirm"
    ? "raise_confirm"
    : body?.mode === "raise_undo"
    ? "raise_undo"
    : body?.mode === "relist_preview"
    ? "relist_preview"
    : body?.mode === "listing_create_preview"
    ? "listing_create_preview"
    : body?.mode === "listing_create_confirm"
    ? "listing_create_confirm"
    : body?.mode === "listing_create_undo"
    ? "listing_create_undo"
    : body?.mode === "listing_create_publish"
    ? "listing_create_publish"
    : body?.mode === "listing_create_auto"
    ? "listing_create_auto"
    : body?.mode === "listing_auto"
    ? "listing_auto"
    : body?.mode === "price_auto_apply"
    ? "price_auto_apply"
    : body?.mode === "seller_offer_preview"
    ? "seller_offer_preview"
    : body?.mode === "seller_offer_confirm"
    ? "seller_offer_confirm"
    : body?.mode === "seller_offer_auto"
    ? "seller_offer_auto"
    : body?.mode === "image_auto"
    ? "image_auto"
    : body?.mode === "category_auto"
    ? "category_auto"
    : body?.mode === "item_specifics_auto"
    ? "item_specifics_auto"
    : null;
  if (!mode) return refuse("invalid_mode", 'mode must be "preview", "confirm", "undo", "settings_update", "support_send", "listing_preview", "listing_confirm" or "listing_undo", or a bundle mode ("bundle_preview", "bundle_confirm_discount", "bundle_undo_discount", "bundle_confirm_create"), or a price mode ("price_preview", "price_confirm", "price_undo", "price_auto"), or "policy_paste", or an image mode ("image_decide", "image_preview", "image_confirm", "image_undo"), or a raise mode ("raise_preview", "raise_confirm", "raise_undo", "relist_preview"), or a listing create mode ("listing_create_preview", "listing_create_confirm", "listing_create_undo", "listing_create_publish", "listing_create_auto"), or "listing_auto", or "price_auto_apply", or a seller offer mode ("seller_offer_preview", "seller_offer_confirm", "seller_offer_auto"), or "image_auto".', {}, 400);
  if (mode === "image_auto") {
    if (isCoverageAction(body?.action)) {
      return await handleImageAuto(createClient(supabaseUrl, supabaseServiceKey), body, {
        supabaseUrl,
        supabaseAnonKey: supabaseServiceKey,
        authHeader: "Bearer " + supabaseServiceKey,
      });
    }
    // brain/51 phase 4: the automatic photo optimizer runs only from the cron secret or the exact service key.
    return refuse("unauthorized", "image_auto runs only from the cron secret or the service key.", { mode }, 401);
  }
  if (mode === "listing_auto") {
    // brain/49 phase 4: the automatic text write runs only from the cron secret or the exact service key.
    return refuse("unauthorized", "listing_auto runs only from the cron secret or the service key.", { mode }, 401);
  }
  if (mode === "category_auto") {
    return refuse("unauthorized", "category_auto runs only from the cron secret or the service key.", { mode }, 401);
  }
  if (mode === ITEM_SPECIFICS_AUTO_MODE) {
    return refuse("unauthorized", "item_specifics_auto runs only from the cron secret or the service key.", { mode }, 401);
  }
  if (mode === "price_auto_apply") {
    // brain/54 phase 4: the automatic price / ads / Best Offer / site price write runs only from the cron secret or the exact service key.
    return refuse("unauthorized", "price_auto_apply runs only from the cron secret or the service key.", { mode }, 401);
  }

  if (mode === "seller_offer_auto") {
    // brain/42 phase 3: the automatic seller-offer send runs only from the cron secret or the exact service key.
    return refuse("unauthorized", "seller_offer_auto runs only from the cron secret or the service key.", { mode }, 401);
  }
  if (mode === "seller_offer_preview" || mode === "seller_offer_confirm") {
    // brain/42 phase 3: admin-only seller offer draft bell / one confirmed send (rules in _shared/brainSellerOffer.ts).
    const sellerService = createClient(supabaseUrl, supabaseServiceKey);
    const r = mode === "seller_offer_preview"
      ? await runSellerOfferPreview(sellerService, body)
      : await runSellerOfferConfirm(sellerService, body);
    console.log(LOG_PREFIX, mode, r.body?.ok === true ? "ok" : String(r.body?.error ?? "refused"));
    return json(r.body, r.status);
  }
  if (mode === "listing_create_auto") {
    // brain/52 phase 4: the auto run is cron secret or exact service key only (handled before admin auth).
    return refuse("unauthorized", "listing_create_auto runs only from the cron secret or the service key.", { mode }, 401);
  }
  if (mode === "settings_update") {
    // Not gated by the kill switch: this is how acts_enabled gets turned back on.
    return await handleSettingsUpdate(createClient(supabaseUrl, supabaseServiceKey), body, admin.userId);
  }
  if (mode === "policy_paste") {
    // brain/27 phase 6: admin JWT only (no cron secret). Ignores away mode; never flips the kill switch.
    return await handlePolicyPaste(createClient(supabaseUrl, supabaseServiceKey), body);
  }
  if (mode === "undo") {
    const actLogId = typeof body?.act_log_id === "string" ? body.act_log_id.trim() : "";
    if (!UUID_RE.test(actLogId)) {
      return refuse("invalid_act_log_id", "act_log_id must be a brain_act_log uuid.", {}, 400);
    }
    // Routing only: the Brain page Acts tab and older bell JS send mode "undo" for every row.
    // An ebay_listing_text act goes to listing_undo, which re-runs all of its own checks
    // (applied, not an undo, 7-day window, do-not-list, settings + cap, live text = applied text).
    // Lookup error or missing row falls through to the qty undo, which refuses as before.
    const undoService = createClient(supabaseUrl, supabaseServiceKey);
    const { data: undoTypeRow, error: undoTypeErr } = await undoService
      .from("brain_act_log")
      .select("act_type")
      .eq("id", actLogId)
      .maybeSingle();
    // Plan 15 phase 7: an ebay_bundle_create act has no undo (no_undo: create is not reversed by ending the
    // listing). Refuse before any other undo path; there is no end / take-down route.
    if (!undoTypeErr && undoTypeRow?.act_type === BUNDLE_CREATE_ACT_TYPE) {
      const r = refuseCreateUndo();
      return refuse(r.code, r.reason, { mode: "undo", act_log_id: actLogId, act_type: BUNDLE_CREATE_ACT_TYPE, undo: "none", note: NO_UNDO_NOTE });
    }
    // An ebay_bundle_discount act goes to bundle_undo_discount (restores the stored previous percent).
    if (!undoTypeErr && undoTypeRow?.act_type === BUNDLE_ACT_TYPE) {
      return await handleBundleUndoDiscount(undoService, body, admin.userId, {
        supabaseUrl,
        supabaseAnonKey,
        authHeader,
      });
    }
    // Plan 16 phase 7: an ebay_price_act goes to price_undo (restores the logged before price / ad / Best Offer).
    if (!undoTypeErr && undoTypeRow?.act_type === PRICE_ACT_TYPE) {
      const awayUndoRefusal = await awayGate(undoService, "price_undo", body?.lever);
      if (awayUndoRefusal) return awayUndoRefusal;
      return await handlePriceUndo(undoService, body, admin.userId, {
        supabaseUrl,
        supabaseAnonKey,
        authHeader,
      });
    }
    // brain/29 phase 11: an ebay_image_set act goes to image_undo (restores before_urls; never refused for away mode or flags).
    if (!undoTypeErr && undoTypeRow?.act_type === IMAGE_ACT_TYPE) {
      return await handleImageUndo(undoService, body, admin.userId, {
        supabaseUrl,
        supabaseAnonKey,
        authHeader,
      });
    }
    // brain/30 phase 6: an ebay_qty_raise act goes to raise_undo (no away gate; own family ebay_qty_raise).
    if (!undoTypeErr && undoTypeRow?.act_type === RAISE_ACT_TYPE) {
      return await handleRaiseUndo(undoService, body, admin.userId);
    }
    if (!undoTypeErr && undoTypeRow?.act_type === LISTING_ACT_TYPE) {
      return await handleListingUndo(undoService, body, admin.userId, {
        supabaseUrl,
        supabaseAnonKey,
        authHeader,
      });
    }
    return await handleUndo(undoService, actLogId, admin.userId);
  }
  if (mode === "support_send") {
    const draftId = typeof body?.draft_id === "string" ? body.draft_id.trim() : "";
    if (!UUID_RE.test(draftId)) {
      return refuse("invalid_draft_id", "draft_id must be a brain_support_drafts uuid.", {}, 400);
    }
    return await handleSupportSend(createClient(supabaseUrl, supabaseServiceKey), draftId, admin.userId);
  }
  if (mode === "listing_preview") {
    return await handleListingPreview(createClient(supabaseUrl, supabaseServiceKey), body, admin.userId, {
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
    });
  }
  if (mode === "listing_confirm") {
    return await handleListingConfirm(createClient(supabaseUrl, supabaseServiceKey), body, admin.userId, {
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
    });
  }
  if (mode === "listing_undo") {
    return await handleListingUndo(createClient(supabaseUrl, supabaseServiceKey), body, admin.userId, {
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
    });
  }
  if (mode === "bundle_preview") {
    // DB-only: no eBay context is passed, so this mode cannot reach ebay-manage-listing.
    return await handleBundlePreview(createClient(supabaseUrl, supabaseServiceKey), body);
  }
  if (mode === "bundle_confirm_discount") {
    return await handleBundleConfirmDiscount(createClient(supabaseUrl, supabaseServiceKey), body, admin.userId, {
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
    });
  }
  if (mode === "bundle_undo_discount") {
    return await handleBundleUndoDiscount(createClient(supabaseUrl, supabaseServiceKey), body, admin.userId, {
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
    });
  }
  if (mode === "bundle_confirm_create") {
    return await handleBundleConfirmCreate(createClient(supabaseUrl, supabaseServiceKey), body, admin.userId, {
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
    });
  }
  // brain/29 phase 11: image modes. No away gate (listing-class like plan 14); image_undo is never refused for it.
  if (mode === "image_decide") {
    // DB-only: no eBay context is passed.
    return await handleImageDecide(createClient(supabaseUrl, supabaseServiceKey), body);
  }
  if (mode === "image_preview") {
    // DB-only: no eBay context is passed, so this mode cannot reach ebay-manage-listing.
    return await handleImagePreview(createClient(supabaseUrl, supabaseServiceKey), body);
  }
  if (mode === "image_confirm") {
    return await handleImageConfirm(createClient(supabaseUrl, supabaseServiceKey), body, admin.userId, {
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
    });
  }
  if (mode === "image_undo") {
    return await handleImageUndo(createClient(supabaseUrl, supabaseServiceKey), body, admin.userId, {
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
    });
  }
  // brain/30 phase 6: raise modes. No away gate (light qty acts, one tap each). raise_preview and
  // relist_preview get no eBay context, so they cannot reach the qty sync or a relist function.
  if (mode === "raise_preview") {
    return await handleRaisePreview(createClient(supabaseUrl, supabaseServiceKey), body);
  }
  if (mode === "raise_confirm") {
    return await handleRaiseConfirm(createClient(supabaseUrl, supabaseServiceKey), body, admin.userId, {
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
    });
  }
  if (mode === "raise_undo") {
    return await handleRaiseUndo(createClient(supabaseUrl, supabaseServiceKey), body, admin.userId);
  }
  if (mode === "relist_preview") {
    return await handleRelistPreview(createClient(supabaseUrl, supabaseServiceKey), body);
  }
  if (mode === "listing_create_preview") {
    // brain/28 phase 7: DB only. No eBay context is passed, so this mode cannot reach ebay-manage-listing.
    // Not away-gated (preview sets no live price); the listing_create act-type flag is not checked here.
    return await handleListingCreatePreview(createClient(supabaseUrl, supabaseServiceKey), body);
  }
  if (mode === "listing_create_confirm") {
    // brain/28 phase 8: away gate FIRST (listing_create_confirm is in AWAY_PRICE_ACTS; away on or unreadable refuses).
    const awayCreateRefusal = await awayGate(createClient(supabaseUrl, supabaseServiceKey), mode, null);
    if (awayCreateRefusal) return awayCreateRefusal;
    return await handleListingCreateConfirm(createClient(supabaseUrl, supabaseServiceKey), body, admin.userId, {
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
    });
  }
  if (mode === "listing_create_undo") {
    // brain/28 phase 8: not away-gated (discard_draft removes an offline draft). Kill switch only.
    return await handleListingCreateUndo(createClient(supabaseUrl, supabaseServiceKey), body, admin.userId, {
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
    });
  }
  if (mode === "listing_create_publish") {
    // brain/28 phase 9: away gate FIRST (listing_create_publish is in AWAY_PRICE_ACTS; away on or unreadable refuses).
    // Then act_type_enabled.listing_create exactly true, the guard again, and publish only. Never withdraw.
    const awayPublishRefusal = await awayGate(createClient(supabaseUrl, supabaseServiceKey), mode, null);
    if (awayPublishRefusal) return awayPublishRefusal;
    return await handleListingCreatePublish(createClient(supabaseUrl, supabaseServiceKey), body, admin.userId, {
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
    });
  }
  if (mode === "price_preview" || mode === "price_confirm" || mode === "price_auto" || mode === "price_undo") {
    // Plan 38 phase 11: away mode refuses price and ads acts before any other price check (fail closed).
    const awayRefusal = await awayGate(createClient(supabaseUrl, supabaseServiceKey), mode, body?.lever);
    if (awayRefusal) return awayRefusal;
  }
  if (mode === "price_preview") {
    // DB-only: no eBay context is passed, so this mode cannot reach ebay-manage-listing or ebay-manage-ads.
    return await handlePricePreview(createClient(supabaseUrl, supabaseServiceKey), body);
  }
  if (mode === "price_confirm") {
    return await handlePriceConfirm(createClient(supabaseUrl, supabaseServiceKey), body, admin.userId, {
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
    });
  }
  if (mode === "price_auto") {
    // Read-only: no eBay context is passed, so this mode cannot reach ebay-manage-listing or ebay-manage-ads.
    return await handlePriceAuto(createClient(supabaseUrl, supabaseServiceKey), body);
  }
  if (mode === "price_undo") {
    return await handlePriceUndo(createClient(supabaseUrl, supabaseServiceKey), body, admin.userId, {
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
    });
  }  const notificationId = typeof body?.notification_id === "string" ? body.notification_id.trim() : "";
  if (!UUID_RE.test(notificationId)) {
    return refuse("invalid_notification_id", "notification_id must be a bell item uuid.", {}, 400);
  }

  const service = createClient(supabaseUrl, supabaseServiceKey);

  // 1) Bell item: stock_sync with a stock-oos-live-/stock-over-live- id only.
  const { data: note, error: noteErr } = await service
    .from("brain_notifications")
    .select("id, dedupe_key, theme, dismissed_at, acted_at, created_for_date, decision_id")
    .eq("id", notificationId)
    .maybeSingle();
  if (noteErr) return refuse("notification_lookup_failed", noteErr.message, {}, 500);
  if (!note) return refuse("notification_not_found", "That bell item no longer exists.", {}, 404);
  if (note.theme !== "stock_sync") {
    return refuse("not_stock_sync", "Only stock_sync bell items can be acted on.");
  }
  if (note.dismissed_at) {
    return refuse("notification_dismissed", "This bell item was dismissed.");
  }
  const itemId = itemIdFromDedupeKey(String(note.dedupe_key || ""));
  const prefix = ITEM_ID_PREFIXES.find((p) => itemId.startsWith(p));
  if (!prefix) {
    return refuse("not_actionable_item", `Item ${itemId || "(none)"} is not a stock-oos-live / stock-over-live item.`);
  }
  const productCode = itemId.slice(prefix.length);
  if (!PRODUCT_CODE_RE.test(productCode)) {
    return refuse("invalid_product_code", `Could not read a product code from ${itemId}.`);
  }

  // 2) Product + do-not-list, checked here directly and fail closed (the shared helper fails open).
  const { data: products, error: prodErr } = await service
    .from("products")
    .select("id, code, ebay_do_not_list")
    .eq("code", productCode)
    .limit(2);
  if (prodErr) {
    return refuse("do_not_list_lookup_failed", `Could not verify ebay_do_not_list for ${productCode}; refusing.`, {
      detail: prodErr.message,
    }, 500);
  }
  if (!products || products.length === 0) {
    return refuse("product_not_found", `No product with code ${productCode}.`);
  }
  if (products.length > 1) {
    return refuse("product_code_ambiguous", `More than one product has code ${productCode}.`);
  }
  const product = products[0] as { id: string; code: string; ebay_do_not_list: unknown };
  if (product.ebay_do_not_list === true) {
    return refuse("do_not_list", `${productCode} is flagged ebay_do_not_list; no eBay acts.`);
  }
  if (product.ebay_do_not_list !== false) {
    return refuse("do_not_list_unknown", `ebay_do_not_list for ${productCode} is not readable; refusing.`);
  }
  const productId = String(product.id);

  // brain/27 phase 6: policy guard. ebay_qty_lower is exempt (lower-only): it may only add a warn, never refuse.
  const policy = await policyGuard(service, { mode, actType: ACT_TYPE, productIds: [productId], sku: productCode });
  if (policy.refusal) return policy.refusal;

  // 3) Recompute from admin stock (view + get_channel_sync_available_qty), never the payload.
  let lines: Line[];
  try {
    lines = await buildLines(service, productId);
  } catch (e) {
    const msg = errMsg(e);
    console.error(LOG_PREFIX, "recompute_failed", msg);
    return refuse("recompute_failed", "Could not recompute sellable vs eBay qty; refusing.", { detail: msg }, 500);
  }
  if (!lines.length) {
    return refuse("no_channel_rows", `No active variants with channel data for ${productCode}.`);
  }
  const acts = lines.filter((l) => l.kind === "act");
  const blocked = lines.filter((l) => l.kind === "blocked");

  // 4) Seatbelts (phase 6): brain_settings kill switch, act-type flag and daily cap (applied + undone today, ET).
  const gate = await loadActGate(service, ACT_TYPE);
  const cap: CapView | null = gate.ok ? gate.cap : null;

  const summary = {
    notification_id: notificationId,
    item_id: itemId,
    product_code: productCode,
    product_id: productId,
    lines: lines.map((l) => ({
      variant_id: l.variantId,
      sku: l.sku,
      kind: l.kind,
      route: l.route,
      before_qty: l.beforeQty,
      after_qty: l.afterQty,
      virtual_bundle: l.virtualBundle,
      reason: l.reason,
    })),
    cap,
    policy: policySummary(policy.result),
  };

  let refusal: { error: string; reason: string } | null = null;
  if (!gate.ok) {
    refusal = { error: gate.code, reason: gate.reason };
  } else if (blocked.length) {
    refusal = {
      error: "not_eligible",
      reason: blocked.map((l) => `${l.sku || l.variantId}: ${l.reason}`).join("; "),
    };
  } else if (!acts.length) {
    refusal = {
      error: "nothing_to_lower",
      reason: lines.map((l) => `${l.sku || l.variantId}: ${l.reason}`).join("; "),
    };
  } else if (acts.length > gate.cap.remaining) {
    refusal = {
      error: "daily_cap_reached",
      reason: `${gate.cap.used}/${gate.cap.limit} ${gate.cap.family} act writes used today (${gate.cap.remaining} left); this act needs ${acts.length}.`,
    };
  }

  if (mode === "preview") {
    // Best-effort audit of the preview (cap counts applied/undone only).
    if (!refusal) {
      const { error: logErr } = await service.from("brain_act_log").insert(acts.map((l) => ({
        notification_id: notificationId,
        act_type: ACT_TYPE,
        product_id: productId,
        variant_id: l.variantId,
        sku: l.sku,
        before_qty: l.beforeQty,
        after_qty: l.afterQty,
        status: "previewed",
        created_by: admin.userId,
      })));
      if (logErr) console.warn(LOG_PREFIX, "preview_log_failed", logErr.message);
    }
    return json({
      ok: true,
      mode: "preview",
      can_confirm: !refusal,
      refusal,
      ...summary,
      note: "Preview reads admin stock and the eBay qty cache only. Confirm re-checks and reads the live eBay qty before writing.",
    });
  }

  // ---- confirm ----
  if (refusal) return refuse(refusal.error, refusal.reason, summary);

  let accessToken: string;
  try {
    accessToken = await getAccessToken(createServiceClient());
  } catch (e) {
    return refuse("ebay_not_connected", "Could not get an eBay token; nothing written.", { detail: errMsg(e), ...summary }, 503);
  }

  // Decision log (phase 6) — FAIL CLOSED. No decision, or a decision that cannot move to approved,
  // means refuse here: the qty path below is never called and no eBay read happens. Placed after every
  // other refusal so a refusal never creates a decision.
  let decisionId: string;
  let decisionMetricsBefore: Record<string, unknown> = {};
  try {
    const existingId = typeof note.decision_id === "string" && note.decision_id ? note.decision_id : null;
    // With no stored id, pass only the bell id so the helper re-reads the full row to build the proposal.
    decisionId = existingId ??
      await ensureDecisionForNotification(service, { id: notificationId, dedupe_key: String(note.dedupe_key || "") }, { actor: "safe-act" });
    const { data: dRow, error: dErr } = await service
      .from("brain_decisions")
      .select("id, status, metrics_before")
      .eq("id", decisionId)
      .maybeSingle();
    if (dErr) throw new Error(`decision_read_failed: ${dErr.message}`);
    if (!dRow) throw new Error(`decision ${decisionId} not found`);
    const current = dRow.status;
    if (!isStatus(current)) throw new Error(`decision ${decisionId} has unknown status "${String(current)}"`);
    if (!decisionCanApprove(current)) {
      return refuse(
        "decision_unavailable",
        `This bell item's decision is ${current}; it cannot move to approved, so nothing was written.`,
        { decision_id: decisionId, ...summary },
      );
    }
    if (dRow.metrics_before && typeof dRow.metrics_before === "object" && !Array.isArray(dRow.metrics_before)) {
      decisionMetricsBefore = dRow.metrics_before as Record<string, unknown>;
    }
    // Approved before the qty call (failed -> approved is a legal retry; approved stays approved).
    if (current !== "approved") {
      await transitionDecision(service, decisionId, "approved", `safe_act_confirm by ${admin.userId}`);
    }
  } catch (e) {
    console.error(LOG_PREFIX, "decision_unavailable", notificationId, errMsg(e));
    return refuse("decision_unavailable", "Could not find, create or approve the decision for this bell item; nothing written.", {
      detail: errMsg(e),
      ...summary,
    }, 500);
  }

  const syncContext = {
    triggerSource: "brain_safe_act",
    triggerReferenceType: "brain_notification",
    triggerReferenceId: notificationId,
    // Lets the inventory sync run trace back to the decision (sync run orchestration_id).
    orchestrationId: `brain_decision:${decisionId}`,
  };
  const decisionErrors: string[] = [];
  const outcomes: ActOutcome[] = [];
  let stop = false;
  let sawRealWriteFailure = false;

  const logAct = async (
    l: Line,
    status: "applied" | "failed",
    beforeQty: number | null,
    afterQty: number | null,
    syncRunId: string | null,
    error: string | null,
  ): Promise<boolean> => {
    const { error: logErr } = await service.from("brain_act_log").insert({
      notification_id: notificationId,
      act_type: ACT_TYPE,
      product_id: productId,
      variant_id: l.variantId,
      sku: l.sku,
      before_qty: beforeQty,
      after_qty: afterQty,
      sync_run_id: syncRunId && UUID_RE.test(syncRunId) ? syncRunId : null,
      status,
      error,
      created_by: admin.userId,
      decision_id: decisionId,
    });
    if (logErr) console.error(LOG_PREFIX, "act_log_insert_failed", l.variantId, logErr.message);
    if (!logErr && status === "failed" && isLoggedRealWriteFailure(true, error)) sawRealWriteFailure = true;
    return !logErr;
  };

  for (const l of acts) {
    if (stop) {
      outcomes.push({
        variantId: l.variantId,
        sku: l.sku,
        status: "not_attempted",
        beforeQty: l.beforeQty,
        afterQty: l.afterQty,
        syncRunId: null,
        reason: "stopped_after_earlier_failure",
        logged: false,
        verify: null,
      });
      continue;
    }
    const target = l.afterQty as number;

    // Lower-only against the LIVE eBay qty, not the cache (phase 1 rule 8).
    const beforeReadAt = new Date().toISOString();
    const live = l.offerId ? await readLiveOfferQty(accessToken, l.offerId) : { ok: false as const, reason: "missing_offer_id" };
    if (!live.ok) {
      const logged = await logAct(l, "failed", l.beforeQty, target, null, live.reason);
      outcomes.push({ variantId: l.variantId, sku: l.sku, status: "failed", beforeQty: l.beforeQty, afterQty: target, syncRunId: null, reason: live.reason, logged, verify: null });
      stop = true;
      continue;
    }
    if (live.qty <= target) {
      const reason = `no_op: live eBay qty ${live.qty} already at or below sellable ${target}`;
      const logged = await logAct(l, "failed", live.qty, live.qty, null, reason);
      outcomes.push({ variantId: l.variantId, sku: l.sku, status: "no_op", beforeQty: live.qty, afterQty: live.qty, syncRunId: null, reason, logged, verify: null });
      continue;
    }

    // Existing qty sync path: one variant per call (never productIds, which can push siblings).
    const syncBody = l.route === "variation_child_update_qty"
      ? { mode: "variation_child_update_qty", productId, variantId: l.variantId, quantity: target, preview: false, syncContext }
      : { mode: "update_qty", variantIds: [l.variantId], limit: 1, preview: false, syncContext };

    // deno-lint-ignore no-explicit-any
    let data: any = null;
    let httpStatus = 0;
    let syncThrew: string | null = null;
    try {
      const resp = await fetch(`${supabaseUrl}/functions/v1/${SYNC_FN}`, {
        method: "POST",
        headers: {
          Authorization: authHeader,
          apikey: supabaseAnonKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(syncBody),
      });
      httpStatus = resp.status;
      data = await resp.json().catch(() => null);
    } catch (e) {
      // The request may still have reached eBay: fall through to the post-write read-back.
      syncThrew = `sync_call_failed: ${errMsg(e)}`;
    }

    const runId = typeof data?.runId === "string" ? data.runId : null;
    let status: "applied" | "no_op" | "failed" = "failed";
    let reason = "";
    let afterQty: number | null = target;
    /** False only when the sync provably did not write (live patch off / dry run / preview). */
    let writeAttempted = true;

    if (syncThrew) {
      reason = syncThrew;
    } else if (l.route === "variation_child_update_qty") {
      const s = String(data?.status || "");
      const ref = String(data?.responseRef || "");
      // The pre-call live read (live.qty) was above target (the no-op guard above returned earlier otherwise).
      // "live_already_matched_after_error" means the patch call errored but the recheck found eBay at target,
      // so this act's write did land. Log it as applied, not no-op.
      const landedAfterError = ref === "live_already_matched_after_error" && live.qty > target;
      if (s === "success" && (!ref.startsWith("live_already_matched") || landedAfterError)) {
        status = "applied";
        reason = landedAfterError ? "lowered (patch errored; eBay recheck confirmed the new qty)" : "lowered";
      } else if (s === "success" || s === "skipped") {
        status = "no_op";
        reason = `no_op: ${data?.message || "eBay child qty already matched"}`;
        afterQty = live.qty;
      } else if (s === "dry_run") {
        reason = "dry_run: live eBay qty patch is disabled (EBAY_ENABLE_LIVE_QUANTITY_PATCH)";
        writeAttempted = false;
      } else {
        reason = `${s || `http_${httpStatus}`}: ${data?.error || data?.errorCode || data?.message || "variation sync did not apply"}`;
      }
    } else if (data?.error === "live_patch_disabled") {
      reason = "live_patch_disabled: EBAY_ENABLE_LIVE_QUANTITY_PATCH is off";
      writeAttempted = false;
    } else if (!data || data.ok !== true) {
      reason = `sync_failed_http_${httpStatus}: ${data?.error || data?.message || "no response"}`;
    } else if (data.preview === true) {
      reason = "dry_run: sync ran as preview";
      writeAttempted = false;
    } else {
      // deno-lint-ignore no-explicit-any
      const r = (Array.isArray(data.results) ? data.results : []).find((x: any) => String(x?.variantId) === l.variantId);
      if (!r) {
        reason = `no_sync_result: ${data.message || "variant was not an eligible update_qty candidate"}`;
      } else if (r.status === "success" && !String(r.responseRef || "").startsWith("live_already_matched") && r.responseRef !== "preview") {
        status = "applied";
        reason = "lowered";
        const pushed = asInt(r.targetQty);
        if (pushed !== null && pushed !== target) {
          afterQty = pushed;
          reason = `lowered (sellable changed during act: pushed ${pushed}, checked ${target})`;
        }
      } else if (r.status === "success" || r.status === "skipped") {
        status = "no_op";
        reason = `no_op: ${r.responseRef || r.error || "already matched"}`;
        afterQty = live.qty;
      } else {
        reason = `failed: ${r.error || r.errorCode || "eBay update failed"}`;
      }
    }

    // ONE read-only post-write offer GET (the same read used before the write). No other new eBay call.
    let verify: LineVerify | null = null;
    if (writeAttempted) {
      const want = status === "applied" && afterQty !== null ? afterQty : target;
      const patchOk = status === "applied";
      const readAt = new Date().toISOString();
      const back = l.offerId
        ? await readLiveOfferQty(accessToken, l.offerId)
        : { ok: false as const, reason: "missing_offer_id" };
      if (back.ok && back.qty === want) {
        verify = { result: "recheck", targetQty: want, observedQty: back.qty, readAt, readError: null };
        if (status !== "applied" && live.qty > want) {
          // eBay writes can error and still apply (plan 04 EVIDENCE): the read-back proves this one landed.
          status = "applied";
          reason = `lowered (${reason || "sync reported no success"}; post-write read confirmed ${want})`;
          afterQty = want;
        }
      } else if (back.ok) {
        verify = { result: "mismatch", targetQty: want, observedQty: back.qty, readAt, readError: null };
        stop = true;
      } else if (patchOk) {
        verify = { result: "patch_ok", targetQty: want, observedQty: null, readAt, readError: back.reason };
      } else {
        verify = { result: "inconclusive", targetQty: want, observedQty: null, readAt, readError: back.reason };
      }

      // Two snapshot rows per written line. Best-effort: the write already happened.
      const snapSource = verify.result === "patch_ok" ? "patch_ok" : verify.result === "inconclusive" ? "read_failed" : "live_read";
      try {
        await recordSnapshot(service, decisionId, "act_before", {
          ebay_qty: live.qty,
          sellable_qty: target,
          read_at: beforeReadAt,
        }, "live_read", { sku: l.sku, platform: "ebay" });
        await recordSnapshot(service, decisionId, "act_after", {
          ebay_qty: verify.observedQty,
          target_qty: verify.targetQty,
          ...(verify.result === "inconclusive" ? {} : { verify_source: verify.result === "patch_ok" ? "patch_ok" : "recheck" }),
          read_at: verify.readAt,
          ...(verify.readError ? { read_error: verify.readError } : {}),
        }, snapSource, { sku: l.sku, platform: "ebay" });
      } catch (e) {
        decisionErrors.push(`snapshot ${l.sku || l.variantId}: ${errMsg(e)}`);
        console.error(LOG_PREFIX, "snapshot_failed", l.variantId, errMsg(e));
      }
    }

    const logged = await logAct(
      l,
      status === "applied" ? "applied" : "failed",
      live.qty,
      afterQty,
      runId,
      status === "applied" ? null : reason,
    );
    outcomes.push({ variantId: l.variantId, sku: l.sku, status, beforeQty: live.qty, afterQty, syncRunId: runId, reason, logged, verify });
    if (status === "failed") stop = true;
  }

  const applied = outcomes.filter((o) => o.status === "applied").length;
  const failed = outcomes.filter((o) => o.status === "failed" || o.status === "not_attempted").length;

  // Anomaly stop (phase 6): logged real write failures may complete the failure streak.
  const killSwitchTripped = await tripAfterWriteFailures(service, "safe_act_confirm", sawRealWriteFailure);

  // Decision log: settle approved -> acted | failed | inconclusive (README "acted means verified").
  const decision = await settleDecisionAfterConfirm(service, decisionId, outcomes, decisionMetricsBefore);
  if (decision.error) decisionErrors.push(decision.error);

  if (applied > 0 && !note.acted_at) {
    const { error: actedErr } = await service
      .from("brain_notifications")
      .update({ acted_at: new Date().toISOString() })
      .eq("id", notificationId)
      .is("acted_at", null);
    if (actedErr) console.warn(LOG_PREFIX, "acted_at_update_failed", actedErr.message);
  }

  console.log(`${LOG_PREFIX} confirm ${productCode} applied=${applied} failed=${failed} lines=${outcomes.length}`);

  const results = outcomes.map((o) => ({
    variant_id: o.variantId,
    sku: o.sku,
    status: o.status,
    before_qty: o.beforeQty,
    after_qty: o.afterQty,
    sync_run_id: o.syncRunId,
    reason: o.reason,
    logged: o.logged,
    verify: o.verify
      ? { result: o.verify.result, target_qty: o.verify.targetQty, observed_qty: o.verify.observedQty, read_error: o.verify.readError }
      : null,
  }));
  const decisionOut = {
    decision_id: decisionId,
    decision_status: decision.status,
    decision_note: decision.note,
    decision_errors: decisionErrors,
  };

  if (failed > 0) {
    return json({
      ok: false,
      mode: "confirm",
      error: "act_failed",
      reason: outcomes.filter((o) => o.status === "failed").map((o) => `${o.sku || o.variantId}: ${o.reason}`).join("; "),
      applied,
      results,
      ...decisionOut,
      ...summary,
      kill_switch_tripped: killSwitchTripped,
      cap: cap ? { ...cap, used: cap.used + applied, remaining: Math.max(0, cap.remaining - applied) } : null,
    });
  }

  return json({
    ok: true,
    mode: "confirm",
    applied,
    results,
    ...decisionOut,
    ...summary,
    kill_switch_tripped: killSwitchTripped,
    cap: cap ? { ...cap, used: cap.used + applied, remaining: Math.max(0, cap.remaining - applied) } : null,
  });
}

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch (e) {
    console.error(LOG_PREFIX, "unhandled", errMsg(e));
    return refuse("internal_error", "Unexpected error; check brain_act_log before retrying.", { detail: errMsg(e) }, 500);
  }
});

