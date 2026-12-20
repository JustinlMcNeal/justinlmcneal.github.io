# KK Brain — data-based experiment stops

**Goal:** End every listing experiment when it has enough data to judge, not after a fixed number of days, and judge it against similar listings that did not change, so the crew only keeps changes that clearly worked.

**Done when:** New experiments carry a stop metric and a data target for their lever's funnel step. The nightly review holds them until the 7-day minimum and the target are both met, or closes them at the 30-day cap as `not_enough_traffic`. A keep needs a comparison-adjusted lift of 30% or more. Neutral results keep cosmetic changes and revert cost changes. Price, ads, Best Offer, shipping offer, and multi-buy are judged on profit per impression. A click or conversion experiment whose projected time to target is over 30 days does not start and is routed to visibility first. Brighten-only, secondary-photo reorder, and unused-real append are no longer proposed as experiments. Experiments running at switch time are converted to the new rules. The Brain page shows progress toward the target and a plain-language result line. Plans 49, 51, and 54 still read closes correctly. Live proofs are in `EVIDENCE.md`. Every PHASES row is Done.

**Status:** Done (2026-12-20)

**Interview status:** Locked (2026-12-20).

**Auto-chain:** on

**Gated phases:** 5 (old 12, 13: apply + deploy, switch running experiments), 6 (old 14, 15: first live night check, scoped push + close)

**Auto-run-gated:** on

**Depends:** Plans 07, 44, 45, 49, 51, 54, 61, 62, 65 Done. Plan 64 is Paused until this plan is Done, then resumes under its 2026-12-20 amendment. Plan 66 waits for 64 and this plan.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · learning loop [`../07-learning-loop/`](../07-learning-loop/) · traffic [`../44-traffic-impressions/`](../44-traffic-impressions/) · experiment review [`../45-experiment-review/`](../45-experiment-review/) · text [`../49-listing-text-optimizer/`](../49-listing-text-optimizer/) · photos [`../51-listing-photo-optimizer/`](../51-listing-photo-optimizer/) · hero-first [`../62-photo-impact-hero-first/`](../62-photo-impact-hero-first/) · price/ads [`../54-price-ads-offer-optimizer/`](../54-price-ads-offer-optimizer/) · visibility [`../61-ebay-visibility-triage/`](../61-ebay-visibility-triage/) · family [`../64-family-listing-learning/`](../64-family-listing-learning/) · diagnosis [`../66-listing-diagnosis-agent/`](../66-listing-diagnosis-agent/) · floor [`../65-true-profit-floor/`](../65-true-profit-floor/) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why

Today `brainExperimentCore.ts` gives each lever a fixed window: image 7–10 days, title 10–14, price / ads / bundle / shipping offer 14–21, relaunch 14. A thin window extends once by 7 days. CTR only counts once 200 impressions exist, and a keep needs a 15% lift in CTR or units per day; 2 sales are enough from a zero baseline.

Days are the wrong clock. A listing with 10,000 impressions a week has far more evidence after 3 days than one with 500 impressions has after 21. And the keep bar is far too small for the evidence: at a 1% CTR, 200 impressions is about 2 clicks, and a real 15% lift needs tens of thousands of impressions to see. Detecting a doubling (1% → 2%) needs about 2,300 impressions before and after. So most current keeps and reverts are noise, and the family learning in plan 64 would spread that noise.

Owner idea (2026-12-20): judge by data, matched to the funnel step the change acts on. Impressions → clicks is what search shows (main image, price plus shipping, title, badges). Clicks → sales is the listing page (description, secondary photos, specifics, total cost, returns). Count the data for that step, and stop when there is enough.

## Funnel steps, stop metrics, and targets

| Step | Levers | Stop metric (progress) | Target | Judged on |
|---|---|---|---|---|
| Visibility | category, item specifics | impressions per day | 14 days of data (search re-index) | impressions per day, comparison-adjusted |
| Click | main image (hero swap, crop), title | clicks = Σ impressions × CTR per day | 40 clicks | CTR, comparison-adjusted |
| Conversion | description, shipping/handling/returns text | page views | 200 views | sales per view, comparison-adjusted |
| Money | price, ads, Best Offer, shipping offer, multi-buy, bundle | clicks | 40 clicks, plus settlement grace | settled profit per impression, comparison-adjusted |

Every step also has the 7-day minimum (covers every weekday), the existing early-harm stop, and the 30-day cap. Relaunch, season, and supplier keep their current rules.

## Locked decisions (owner 2026-12-20)

| Topic | Decision | Date |
|---|---|---|
| Clock | Data, not days. An experiment closes when its step's target is met and 7 days have passed, or on clear harm, or at the 30-day cap. | 2026-12-20 |
| Click target | 40 clicks since the change. Clicks = Σ daily impressions × eBay `click_through_rate` from `brain_ebay_listing_traffic`. | 2026-12-20 |
| Conversion target | 200 page views (`views`) since the change. | 2026-12-20 |
| Visibility target | 14 days of impressions since the change. | 2026-12-20 |
| Cap | 30 days. A cap close with the target unmet is `inconclusive` with `closed_reason = not_enough_traffic`, not `sample_below_floor`. | 2026-12-20 |
| Start gate | A click, conversion, or money experiment does not start when trailing-14-day pace projects more than 30 days to its target. The listing is routed to visibility first (hold reason `visibility_first`). | 2026-12-20 |
| Baseline | The before period runs back from `started_at` until it holds the same target, up to 60 days. If it cannot, it uses all 60 days and the result line says "thin baseline". | 2026-12-20 |
| Comparison group | Unchanged listings in the same eBay category when at least 3 exist; otherwise unchanged listings in the same traffic band (0.5×–2× the listing's trailing-30-day impressions) across the account. "Unchanged" means no write on that listing during the before or after period and no open experiment. Do-not-list, frozen, backorder, and 0-stock listings are excluded. | 2026-12-20 |
| Adjusted lift | Listing ratio (after ÷ before) divided by comparison-group ratio over the same dates. If no comparison group exists, the raw ratio is used and the result line says "no comparison group". | 2026-12-20 |
| Keep bar | Comparison-adjusted lift of 30% or more on the step's judged metric, with no harm and profit per unit ≥ 0. Replaces the 15% bar and the 2-unit zero-baseline keep. | 2026-12-20 |
| Neutral | Not a keep, not harm. Cosmetic levers (title, description, image, category, specifics) keep the change: `closed_reason = neutral_keep`. Cost levers (price cut, ads rate up, Best Offer, shipping offer, multi-buy, bundle) revert: `neutral_revert`. | 2026-12-20 |
| Price track | Price is its own step, judged on settled profit per impression, never on CTR. A price cut is not proposed unless the listing is clearly not the best total-cost option for the same item. Plan 65's $2 floor and plan 54's 10% move cap stay. | 2026-12-20 |
| Small photo tweaks | Brighten-only and secondary-photo reorder are retired as experiments. Main-image swap and crop stay. | 2026-12-20 |
| Photo coverage (amended) | Unused-real append is retired as an experiment. Adding a photo for a missing shot type is a fix, not an experiment, and moves to [plan 68](../68-listing-photo-coverage/). Until that plan ships, append does not run. A coverage fix still counts as a write for the "unchanged" comparison rule. | 2026-12-20 |
| Outcome values | `keep` / `revert` / `inconclusive` stay. New `closed_reason` values: `target_keep`, `neutral_keep`, `neutral_revert`, `not_enough_traffic`. Harm reasons are unchanged. | 2026-12-20 |
| Running experiments | Switch them to the new rules (owner choice). Each gets its step, target, and a cap of `started_at` + 30 days. Rows already past 30 days close as `not_enough_traffic` on the next review. | 2026-12-20 |
| Rules version | `rules_version = 2` on every experiment under these rules. Relaunch, season, and supplier stay on version 1. | 2026-12-20 |
| Autonomy | Fully automatic, as today. This plan adds no new write authority and no spend. Existing auto flags, the $2 floor, nightly caps, kill switch, do-not-list, and frozen-coin rules all stay. | 2026-12-20 |
| Schedule | Keep cron 111 `brain-experiment-eval-daily` (3:00 AM ET). No new cron. | 2026-12-20 |
| Edge | No new Edge function. Judge runs in `brain-ebay-pulse` evaluate mode; starts stay on existing `brain-safe-act` and optimizer paths. | 2026-12-20 |
| Migration | Next free prefix after plan 65 (`20270251`) and plan 64 (`20270252`): expected `20270253`. Phase 1 confirms. | 2026-12-20 |
| Plan order | This plan runs before plan 64 resumes and before plan 66. | 2026-12-20 |
| Parallel | Up to 3 chats when PHASES Parallel allows. Edits to `brain-ebay-pulse`, `brain-safe-act`, `brainExperimentCore.ts`, and optimizer cores are `solo`. | 2026-12-20 |

## Not this plan

- Picking which funnel step a listing needs each day. Plan 66's diagnosis does that in step order (visibility → click → conversion).
- Filling missing photo shot types. Plan 68 does that as a direct fix.
- Spreading winning changes to same-type listings. Plan 64 does that under its 2026-12-20 amendment.
- Revive, relaunch, or end (plans 50, 58).
- KK site experiments, CTA tests, Amazon, Walmart, TikTok.
- A true A/B split. eBay has none; this plan is before/after plus a comparison group.
- New spend authority, new caps, or changes to the $2 floor.
- A new Edge function or cron.

## Parallel chats

```text
OK:   same Parallel letter, Depends met, different primary files, up to 3 chats
NOT:  solo beside anything; two chats editing pulse / safe-act / brainExperimentCore / an optimizer core
```

## Constraints

- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. No `node:*` imports under `supabase/functions`. Never print secrets or buyer names. Back up before editing uncommitted files; never delete them.
- Do not touch plan 20 files, `products.html`, or `listingDraft.js`.
- Frozen coins KK-0067, KK-0069, KK-0067-0069B and the 2026-12-16 freeze (KK-0025, KK-0034, KK-0034B, KK-0054) are never written by this plan.

## How to execute

1. Leave Status Not started until Justin promotes it. Phase 1 flips indexes to Active and records findings.
2. One phase per chat: `Do KK brain/data-based-experiment-stops phase N`.
3. Gated phases 5, 6 (old 12, 13, 15) wait for Justin's go in that chat.
4. Close marks this README, both indexes, and the roadmap Done, and flips plan 64 from Paused back to Active. It does not start plan 64 work.

## Promote log

- Promoted 2026-12-20 on Justin's request to complete plan 67. Trimmed 15 -> 6 phases (map in PHASES.md; originals in backups/plan67-pretrim-20261220/). Depends 07, 44, 45, 49, 51, 54, 61, 62, 65 verified Done; plan 64 Paused; no other Active plan is executing shared files (plan 20 is Active but waiting on its time-gated owner sign-off). Auto-run-gated stays off: gated phase 6 pushes to main, and old phase 13 says show Justin the dry list before converting running experiments.


## Phase 1 findings

Rerun 2026-12-20 ~7:45 AM ET (read-only SELECTs via `brain-exec-sql.mjs` and file greps). The earlier run below was **Blocked (traffic import)**; the import has since been backfilled, so this rerun passes (a).

- **(a) Traffic coverage — PASS.** `brain_ebay_listing_traffic` has 7 distinct `metric_date` values in the last 30 days: 2026-12-13 through 2026-12-19, consecutive, no gaps (47–49 listings per day). `brain_traffic_import_status` is `ok` for all 7 dates; 12-14 through 12-17 were rewritten 2026-12-20 7:36 AM ET. Nothing exists before 12-13, so baselines are thin (max 60-day look-back cannot be filled until 2027-02-11). CTR is stored as a fraction.
- **(b) Experiments.** 44 active non-test rows (title 18, price 13, image 7, multi_buy 3, ads 2, ship_offer 1), of which 3 price rows are `platform = site`; 1 proposed (price, KK-0002). Plus 2 active test rows (ads, ship_offer), ignored. None has `rules_version` (all v1). Started 2026-12-14 to 12-18, so 2–6 days in; none is past 30 days. Since start (clicks = Σ impressions × CTR):
  - Target already met (≥ 40 clicks) but minimum not passed → v2 holds to day 7, then judges: multi_buy KK-0070 (89.9 clicks), price KK_0064 (57.2), price KK_0066 (73.1).
  - On pace to reach 40 clicks before the cap → hold, then judge: image KK-0016 (37.0 clicks, photo reorder), title KK-0017 (20.0), price KK-0017B (19.1), site price KK-0010 (28.7; site rows stay v1).
  - Near zero clicks since start and ~0 clicks/day pace → v2 runs to the `started_at + 30d` cap and closes `not_enough_traffic`: the other 37 active rows, including ads KK-0013 / KK-0072 (0 clicks on 587 / 1,181 impressions).
  - Description changes stored as lever `title` (KK-0023, KK-0043) are conversion steps: 2 and 0 views since start against 200; account-wide views are 137 over 7 days (vs 644.6 clicks), so 200 views in 30 days is out of reach for every listing → cap `not_enough_traffic`.
  - Retired photo tweaks still running: reorder KK-0016, KK-0016B, KK-0059B, KK-1053; brighten KK-0099. KK-0032 / KK-0039 have no `change_text` (revive image sets).
  - Proposed price KK-0002: 0 clicks/day pace → the v2 start gate would refuse it with `visibility_first`.
  - Frozen coins with active experiments: title KK-0067, KK-0069; multi_buy KK-0067-0069B.
- **(c) Readers.** 72 files match `WINDOW_RANGES`, `windowFor`, `window_ends_at`, `closed_reason`, or `sample_below_floor` across `supabase/functions`, `js/admin`, `scripts`. Edge/shared (21): brainExperimentCore.ts, brainExperiment.ts, brainImageExperiment.ts, listingPhotoOptimize.ts, listingTextOptimize.ts, priceOfferOptimize.ts, brainReviveCore.ts, brainRevive.ts, brainAdvisorInputs.ts, brainQtyMultiBuyAuto.ts, brainAdsOfferDraft.ts, brainBundleAct.ts, brainCtaProposal.ts, brainImageAct.ts, brainListingAct.ts, brainMileage.ts, brainPriceAct.ts, brainQtyRaise.ts, ebaySyncCore.ts, brain-ebay-pulse/index.ts, brain-safe-act/index.ts. Admin JS (6): experiments.js (closed_reason, sample_below_floor), activityCopy.js, performanceExpand.js, performanceProgress.js, revive.js, scores.js (window_ends_at). scripts: 32 selftests / live proofs under scripts/brain, 7 checks under scripts/supabase, plus 4 `_tmp` SQL scratch files. False hits: returnsRestockDigestUtils.ts and inventory-returns-restock-digest (`scheduleWindowForRunType`). Per-reader treatment is in RULES.md section 12.
- **(d) Comparison members.** 48 eBay-active products. Eligible (not DNL, not frozen, not backorder, not 0-stock): by `ebay_category_id` — 45237: 21 of 21; 45230: 8 of 10 (KK-0001, KK-0035 at 0 stock); 175662: 1 of 4 (KK-0067, KK-0069, KK-0067-0069B frozen); 169291: 3 of 3; 155101: 2; 3003: 2; 50677: 1; 230: 1; 261987: 1; 262003: 1; 3628: 1; 234: 0 of 1 (KK-0012 at 0 stock). Total eligible 42. No active listing is DNL or backorder. Only 45237, 45230, 169291 have ≥ 3 eligible, so other categories fall back to the traffic band. Stock = the greater of KK variant `available` and active eBay cache `available_qty`. **Today only 1 eligible listing (KK-0002, proposed only) has no open experiment**, so almost every comparison group is empty until running experiments close; results would use the raw ratio with "no comparison group".
- **(e) Migration prefix.** `20270253` is free: highest file in `supabase/migrations` is `20270250_brain_activity_choices.sql`; no `20270251`–`20270253` file exists.
- **RULES.md** written (old phase 2): every canonical lever, the new reasons, reader treatment, and three worked examples.

### Earlier run (same day) — Blocked (traffic import)

- (a) Only 2 distinct `metric_date` (2026-12-13, 2026-12-14). Cron 123 ran, but `brain_traffic_import_status` rows since 2026-12-14 were `scope_missing`: eBay Analytics `traffic_report` http 403 errorId 1100 "Insufficient permissions". Fix named: re-consent the eBay user token with `sell.analytics.readonly` and backfill. (b)–(c), (e) partial as above; (d) not run.
