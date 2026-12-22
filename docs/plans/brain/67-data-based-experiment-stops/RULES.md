# KK Brain data-based experiment stops — RULES.md

Written 2026-12-20 by plan 67 phase 1 (old phase 2). This sheet turns the README locks into exact rules for phases 2–4. It changes no lock. Where a lock leaves a detail open, the choice is marked **(detail)** and can be changed without reopening the interview. Old phase numbers follow the trim map in PHASES.md.

Sources read: README locks and Phase 1 findings; `supabase/functions/_shared/brainExperimentCore.ts` (`CANONICAL_LEVERS`, `LEVER_ALIASES`, `WINDOW_RANGES`, `judgeExperiment`, `keepReason`); the phase 1 reader grep.

## 1. Lever → funnel step

`CANONICAL_LEVERS` has 9 levers. `LEVER_ALIASES` also folds `description` / `ebay_description` and `aspects` / `ebay_aspects` into canonical `title`, so the step is read from the change kind (`change_text` prefix or the optimizer field), not from `lever` alone. Two stored levers are outside `CANONICAL_LEVERS`: `multi_buy` (plan 58, `MULTI_BUY_EXPERIMENT_LEVER`) and category / specifics writes (plan 61).

| Canonical lever | Change kind | Step | Cost class | Notes |
|---|---|---|---|---|
| `image` | main-image (hero) swap, crop | Click | cosmetic | Brighten-only, secondary-photo reorder, unused-real append are retired as experiments (locks "Small photo tweaks", "Photo coverage"). |
| `title` | title (`title:`) | Click | cosmetic | |
| `title` | description (`description:`, `ebay_description`) | Conversion | cosmetic | Stored as lever `title` today. |
| `title` | item specifics (`aspects`, `ebay_aspects`) | Visibility | cosmetic | |
| `price` | price change | Money | cost (a price cut); a price rise is cost too **(detail)** | Judged on profit per impression, never CTR. Plan 65 $2 floor and plan 54 10% move cap stay. Site-platform price rows are outside this plan (README "Not this plan": KK site experiments). |
| `ads` | ad rate change | Money | cost when the rate goes up; a rate cut is cosmetic-like → keep on neutral **(detail)** | |
| `bundle` | bundle discount | Money | cost | |
| `ship_offer` | shipping offer, Best Offer (`best_offer` alias) | Money | cost | |
| `multi_buy` (stored lever, not canonical) | volume discount tiers | Money | cost | |
| category (plan 61) | category change | Visibility | cosmetic | |
| `relaunch` | — | v1 | — | Stays on rules_version 1. |
| `season` | — | v1 (no window) | — | Stays on rules_version 1. |
| `supplier` | — | v1 (no window) | — | Stays on rules_version 1. |

## 2. Stop metric and target per step

| Step | Stop metric (progress since `started_at`) | Target | Judged metric |
|---|---|---|---|
| Visibility | days with an impressions row since the change | 14 days of impressions | impressions per day |
| Click | clicks = Σ daily `search_views` (`LISTING_VIEWS_SOURCE_SEARCH_RESULTS_PAGE`) | 40 clicks | search CTR = clicks ÷ `search_impressions` |
| Conversion | Σ daily `views` | 200 views | sales per view (transactions ÷ views) |
| Money | clicks (same formula) | 40 clicks, plus settlement grace | settled profit per impression |

Daily rows come from `brain_ebay_listing_traffic` (`listing_id`, `product_code`, `metric_date`, `impressions`, `views`, `search_impressions`, `search_views`, `click_through_rate`, `transactions`). `click_through_rate` is stored as a 0..1 search-only fraction. The day of `started_at` (ET date) counts as the first after day **(detail)**.

**Click formula:** `clicks = Σ search_views_d` (`LISTING_VIEWS_SOURCE_SEARCH_RESULTS_PAGE`) over metric dates from the start date through the last imported date, and Click-step CTR = `Σ search_views_d ÷ Σ search_impressions_d` (`LISTING_IMPRESSION_SEARCH_RESULTS_PAGE`). Never multiply `TOTAL_IMPRESSION_TOTAL × click_through_rate` (mismatched denominators).

## 3. Minimum, cap, and nightly decision

- **7-day minimum:** `min_ends_at = started_at + 7 days`. No close on data before it, except the existing early-harm stop and contamination.
- **30-day cap:** `cap_ends_at = started_at + 30 days`. For v2 rows `window_ends_at = cap_ends_at`, so old readers that show "ends" show the cap.
- Each nightly review (cron 111, 3:00 AM ET) writes `sample_progress` and `comparison`, then:
  1. Early harm (`early_harm_stop`) or contamination → unchanged v1 behavior.
  2. Before `min_ends_at` → hold.
  3. Target met and minimum passed → judge (section 6–8). Money rows also wait for the existing 48 h settlement grace when orders are unsettled.
  4. Target not met and `now < cap_ends_at` → hold.
  5. Target not met and `now ≥ cap_ends_at` → close `inconclusive`, `closed_reason = not_enough_traffic`.
- v2 rows never use the thin-window extension or `sample_below_floor`.

## 4. Start gate (click, conversion, money)

- Pace = trailing-14-day total of the step's stop metric ÷ 14 (÷ the number of imported days when fewer than 14 exist; only 7 exist on 2026-12-20) **(detail)**.
- Projected days = target ÷ daily pace. Clicks pace = Σ impressions × CTR over the trailing days ÷ days; views pace = Σ views ÷ days.
- Projected days > 30, or pace = 0 → do not start; log hold reason `visibility_first` and route the listing to visibility (plan 61).
- Visibility steps have a fixed 14-day target, so the gate does not apply.
- Running rows converted at switch time are not gated; they run to their own `started_at + 30 days` cap.

## 5. Baseline (before period)

The before period ends the day before `started_at` and runs back until it holds the same target amount (40 clicks, 200 views, or 14 days of impressions), up to 60 days. If 60 days cannot reach it, all 60 days are used and the result line says "thin baseline". Traffic rows exist only from 2026-12-13, so every baseline is thin until 2027-02-11.

## 6. Comparison group and adjusted lift

- Candidates: same eBay category (`products.ebay_category_id`) when at least 3 qualify; otherwise unchanged listings across the account whose trailing-30-day impressions are 0.5×–2× the listing's.
- "Unchanged" = no write on that listing during the before or after period (from `brain_experiments` and `brain_act_log`; a plan 68 coverage fix counts as a write) and no open experiment.
- Excluded: do-not-list (`products.ebay_do_not_list`), frozen coins (KK-0067, KK-0069, KK-0067-0069B, KK-0025, KK-0034, KK-0034B, KK-0054), backorder (`products.site_only_backorder`), 0-stock.
- Group metric = pooled over members (Σ numerator ÷ Σ denominator), same dates as the listing's before and after periods **(detail)**.
- Listing ratio = after ÷ before. Group ratio = group after ÷ group before.
- **Adjusted lift = (listing ratio ÷ group ratio) − 1.** No comparison group → adjusted lift = listing ratio − 1, and the result line says "no comparison group".
- A zero "before" value makes the ratio undefined → treat as no measurable lift; the row cannot keep (neutral rules apply) **(detail)**.

## 7. Keep bar and harm

- **Keep** when adjusted lift ≥ 30% on the step's judged metric, no harm, and profit per unit ≥ 0 → outcome `keep`, `closed_reason = target_keep`.
- Replaces the v1 15% bar and the 2-unit zero-baseline keep (`window_keep_from_zero_baseline`).
- Harm → outcome `revert` with the unchanged harm reasons (`early_harm_stop`, `window_harm`, negative profit per unit).
- Below the bar with harm → revert. Below the bar, no harm, and adjusted lift clearly negative is still "neutral" unless a harm rule fires **(detail)**.

## 8. Neutral (target met, not a keep, not harm)

| Cost class | Levers | Result | outcome | closed_reason |
|---|---|---|---|---|
| Cosmetic | title, description, image (hero swap, crop), category, item specifics; ads rate cut **(detail)** | keep the change; not a champion | `keep` | `neutral_keep` |
| Cost | price cut, ads rate up, Best Offer, shipping offer, multi-buy, bundle | revert to the previous value | `revert` | `neutral_revert` |

The outcome for `neutral_keep` is a detail: the lock only fixes the reason. Plan 49 / 51 settle steps must read `closed_reason` so a `neutral_keep` does not become a champion (phase 4, old 9).

## 9. Money step: profit per impression

- Settled profit = Σ allocated net profit of settled orders (`SETTLED_FINANCE_STATUSES`: `complete`, `estimated_no_ad_fee`; mixed-cart share rule as plan 45), after label cost.
- Profit per impression = settled profit ÷ impressions over the same dates.
- Listing ratio = PPI after ÷ PPI before; adjusted the same way (section 6). Keep at ≥ 30%.
- Never judged on CTR. Price, ads, Best Offer, shipping offer, multi-buy, bundle.

## 10. closed_reason vocabulary

| closed_reason | outcome | Meaning |
|---|---|---|
| `target_keep` (new) | keep | Target met, adjusted lift ≥ 30%, no harm, ppu ≥ 0. |
| `neutral_keep` (new) | keep | Target met, neutral, cosmetic lever: change stays, not a champion. |
| `neutral_revert` (new) | revert | Target met, neutral, cost lever: previous value restored. |
| `not_enough_traffic` (new) | inconclusive | 30-day cap reached with the target unmet. Replaces `sample_below_floor` for v2. |
| `visibility_first` (hold reason, new) | — | Start refused by the start gate; nothing opened. |
| `early_harm_stop`, `window_harm` | revert | Harm, unchanged. |
| `contaminated`, `label_pending`, undo reasons, `stale_proposal`, decision reasons | unchanged | Unchanged. |
| `sample_below_floor`, `window_keep`, `window_keep_from_zero_baseline`, `no_clear_signal` | v1 only | Still written by v1 rows (relaunch, season, supplier, site rows). |

## 11. v1 levers left alone

`relaunch`, `season`, `supplier` stay on `rules_version = 1` with `WINDOW_RANGES` (relaunch 14 days; season / supplier none) and the current `judgeExperiment`. Site-platform rows stay v1 (KK site experiments are not this plan).

## 12. How each phase 1 reader treats the new reasons

Grep on 2026-12-20 over `supabase/functions`, `js/admin`, `scripts`: 72 files match `WINDOW_RANGES`, `windowFor`, `window_ends_at`, `closed_reason`, or `sample_below_floor` (2 are false hits on `scheduleWindowForRunType`; 4 are `_tmp` SQL).

| Reader | Reads | Treatment of new reasons |
|---|---|---|
| `_shared/brainExperimentCore.ts` | WINDOW_RANGES, windowFor, closed_reason, sample_below_floor | v1 judge unchanged. Phase 3 (old 6) routes `rules_version = 2` rows to the stop core. |
| `_shared/brainExperiment.ts` | windowFor, window_ends_at, closed_reason | Starts set `window_ends_at = cap_ends_at` for v2. Nightly review writes the new reasons; morning note prints `closed_reason` as-is, so new codes show verbatim (plain words come in phase 4, old 10). Thin extension only for v1. |
| `_shared/brainImageExperiment.ts`, `brainImageAct.ts`, `brainListingAct.ts`, `brainPriceAct.ts`, `brainBundleAct.ts`, `brainAdsOfferDraft.ts`, `brainCtaProposal.ts`, `brainMileage.ts`, `brainQtyRaise.ts`, `ebaySyncCore.ts`, `brain-ebay-pulse/index.ts`, `brain-safe-act/index.ts` | windowFor (days) | windowFor still gives v1 days. v2 start paths (phase 3, old 7) write `min_ends_at`, `cap_ends_at`, `window_ends_at = cap_ends_at`. CTA proposals are site tests, not this plan. |
| `brain-safe-act/index.ts` undo paths | closed_reason (`listing_undo`, `price_undo`, `image_undo`, `bundle_undo_discount`) | Writes its own undo reasons; unaffected. |
| `_shared/brainQtyMultiBuyAuto.ts` | window_ends_at | Writes multi-buy windows; v2 multi-buy rows get the cap as `window_ends_at`. |
| `_shared/listingTextOptimize.ts` (plan 49) | windowFor, closed_reason (`verdictOf`) | `verdictOf` maps by outcome: `target_keep` → keep → champion; `neutral_keep` has outcome keep, so phase 4 (old 9) must check the reason and rest it, not champion it; `not_enough_traffic` → inconclusive → rest, next start obeys the start gate. |
| `_shared/listingPhotoOptimize.ts` (plans 51 / 62) | windowFor, window_ends_at, closed_reason (`verdictOf`) | Same as text. Retired tweaks stop being proposed (phase 4, old 8). |
| `_shared/priceOfferOptimize.ts` (plan 54) | windowFor, closed_reason (`verdictOf`, `closePlan`) | `target_keep` → champion; `neutral_revert` → revert → restore, not lost; `not_enough_traffic` → inconclusive → rest. Site judge writes `site_judge` and stays v1. |
| `_shared/brainReviveCore.ts`, `brainRevive.ts` (plans 50 / 58) | windowFor, closed_reason | Relaunch stays v1. closed_reason is used for skip / dismiss checks (`isDismissReason`); new reasons are not dismiss reasons, so they read as ordinary closes. |
| `_shared/brainAdvisorInputs.ts` | closed_reason | Passes the code through to the Advisor; new codes appear as-is. |
| `js/admin/brain/experiments.js` | closed_reason, sample_below_floor, window_ends_at | `REASON_TEXT` shows unknown codes as-is; phase 4 adds plain words for the 4 new reasons. "ends" shows the cap for v2. |
| `js/admin/brain/performanceExpand.js`, `performanceProgress.js`, `scores.js`, `revive.js`, `activityCopy.js` | window_ends_at | Show the cap for v2 rows; phase 4 (old 10) adds progress toward the target. |
| DB views `v_brain_experiments_active`, `v_brain_experiments_history` | window_ends_at, closed_reason | Phase 2 (old 3) extends the active view with progress fields. |
| Selftests under `scripts/brain` and SQL checks under `scripts/supabase` | all five | v1 expectations stay; plan 67 selftest covers v2. `scripts/supabase/_tmp-*` are scratch and ignored. |
| `returnsRestockDigestUtils.ts`, `inventory-returns-restock-digest/index.ts` | `scheduleWindowForRunType` | False hit; unrelated. |

## 13. Worked examples

Assumed CTR 1% unless stated. Lift figures are rounded to 0.1 point.

### Example A — busy listing, 10,000 impressions/week, title change (click step)

- Clicks per week at 1% CTR = 10,000 × 0.01 = 100. Days to 40 clicks = 40 ÷ (100 ÷ 7) = 2.8 days → start gate passes (2.8 ≤ 30).
- Day 7: clicks = 100 × 7 ÷ 7 = 100 ≥ 40, minimum passed → judge.
- Before: CTR 1.00%. After: 150 clicks ÷ 10,000 impressions = 1.50%. Listing ratio = 1.50 ÷ 1.00 = 1.50.
- Comparison group (same category, 5 unchanged listings): CTR 1.20% → 1.26%, ratio 1.05.
- Adjusted lift = 1.50 ÷ 1.05 − 1 = 1.4286 − 1 = **+42.9%** ≥ 30% → `keep`, `target_keep`.
- Result line: "CTR 1.00% → 1.50% on 10,000 impressions, similar listings +5%, +42.9%, kept."

### Example B — quiet listing, 500 impressions/week, main-image swap (click step)

- Clicks per week at 1% = 5. Days to 40 clicks = 40 ÷ (5 ÷ 7) = **56 days** > 30 → start refused, hold reason `visibility_first`.
- If it was already running at switch time: 30 days give 5 × 30 ÷ 7 = 21.4 clicks < 40 → close `inconclusive`, `not_enough_traffic`.

### Example C — price cut, money step

- Listing gets 10,000 impressions/week at 1% CTR → 100 clicks/week, so 40 clicks arrive by day 2.8; judged at day 7 (plus settlement grace if orders are unsettled).
- Before (7 days, thin baseline noted if under target): 10,000 impressions, settled profit $200.00 → PPI = 200 ÷ 10,000 = $0.0200.
- After (7 days): 10,000 impressions, settled profit $280.00 → PPI = 280 ÷ 10,000 = $0.0280. Listing ratio = 0.0280 ÷ 0.0200 = 1.40.
- Comparison group PPI: $0.0250 → $0.0250, ratio 1.00.
- Adjusted lift = 1.40 ÷ 1.00 − 1 = **+40.0%** ≥ 30%, profit per unit ≥ 0, no harm → `keep`, `target_keep`.
- Neutral variant: after profit $230.00 → PPI $0.0230, ratio 1.15 → +15.0% < 30% → cost lever → `revert`, `neutral_revert` (price restored, still ≥ $2 floor).

### Arithmetic check

- A: 40 × 7 ÷ 100 = 2.8; 1.5 ÷ 1.05 = 1.42857 → 42.857%.
- B: 40 × 7 ÷ 5 = 56; 5 × 30 ÷ 7 = 21.43.
- C: 0.028 ÷ 0.020 = 1.4 → 40%; 0.023 ÷ 0.020 = 1.15 → 15%.

## 14. Amendment 2026-12-21 (plan 70)

Source: [plan 70 README](../70-smart-ctr-and-nonblocking-multibuy/README.md) Pillars 2 and 3 (owner 2026-12-21).

- **Multi-buy is outside experiments.** New multi-buy adds are store hygiene: no `brain_experiments` row, no 20% holdback, no stop rule, no keep / revert decision. The `multi_buy` row in section 1 applies only to historical experiment rows. Open `multi_buy` experiments were cancelled 2026-12-21 with `closed_reason = 'plan70_hygiene'` (add this value to section 10's vocabulary); their eBay promotions stay live.
- **Start gate.** Hygiene waits only on an open `price`, `best_offer`, or `ads` experiment; it does not take or hold the one-open-experiment slot.
- **Comparison pools.** Intended: a hygiene add counts as a "change" for conversion-step pools only. As of 2026-12-21, `brainExperimentStopLoad.ts` has no lever filter, so a hygiene `brain_act_log` row removes the listing from every pool (plan 70 phase 1 (j)). Follow-up for a later plan.
- **CTR exhaustion reads this file's `changeKind`.** Plan 70 counts only search-card changes (hero photo, title) closed `reverted` / `inconclusive`; it does not use `LEVER_ALIASES`. Keep bar, targets, and comparison group are unchanged.
