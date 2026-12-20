# Experiment data stops (plan 67) — ops runbook

Rules: [plan 67 README](../plans/brain/67-data-based-experiment-stops/README.md) (locks) · [RULES.md](../plans/brain/67-data-based-experiment-stops/RULES.md) (exact formulas) · learning loop: [brain-learning-loop.md](brain-learning-loop.md) · text: [listing-text-optimizer.md](listing-text-optimizer.md) · photos: [listing-photo-optimizer.md](listing-photo-optimizer.md) · price / ads / offers: [price-ads-offer-optimizer.md](price-ads-offer-optimizer.md)

## Summary

- Listing experiments end when they have enough data to judge, not after a fixed number of days.
- Each experiment is judged against similar listings that did not change.
- A keep needs a comparison-adjusted lift of 30% or more.
- Rows under these rules carry rules_version = 2. Relaunch, season, supplier, and KK site rows stay on version 1 with the old fixed windows.
- The nightly review stays cron 111 brain-experiment-eval-daily (3:00 AM ET). No new cron or Edge function.
- Nothing here adds write authority or spend. Auto flags, the $2 floor, nightly caps, the kill switch, do-not-list, and frozen-coin rules all stay.

## Funnel steps and targets

| Step | Levers | Stop metric (counted since the change) | Target | Judged on |
|---|---|---|---|---|
| Visibility | category, item specifics | days with an impressions row | 14 days of impressions | impressions per day |
| Click | main image (hero swap, crop), title | clicks = sum of daily impressions x eBay click_through_rate | 40 clicks | CTR |
| Conversion | description, shipping / handling / returns text | page views | 200 views | sales per view |
| Money | price, ads, Best Offer, shipping offer, multi-buy, bundle | clicks | 40 clicks, plus settlement grace | settled profit per impression |

## When an experiment closes

- [ ] 7-day minimum: no close on data before day 7, except the existing early-harm stop and contamination.
- [ ] Target met and minimum passed: judge (keep bar, neutral table, harm). Money rows also wait for the 48 h settlement grace when orders are unsettled.
- [ ] Target not met before day 30: hold. The page shows progress toward the target.
- [ ] Target not met at the 30-day cap: close as inconclusive with closed_reason = not_enough_traffic.
- [ ] Version 2 rows never use the old thin-window extension or sample_below_floor.

## Start gate

- [ ] Before a click, conversion, or money experiment starts, the trailing-14-day pace is projected to the target.
- [ ] If the projection is over 30 days, or the pace is 0, nothing starts. The Brain logs hold reason visibility_first and the listing is routed to visibility first (plan 61).
- [ ] Visibility-step experiments have a fixed 14-day target, so the gate does not apply to them.
- [ ] Experiments converted at switch time are not gated; they run to their own started_at + 30 days cap.

## Baseline and comparison group

- Baseline: the before period runs back from the start until it holds the same target, up to 60 days. If it cannot, all 60 days are used and the result line says "thin baseline".
- Comparison group: unchanged listings in the same eBay category when at least 3 qualify; otherwise unchanged listings in the same traffic band (0.5x to 2x the listing's trailing-30-day impressions) across the account.
- "Unchanged" means no write on that listing during the before or after period and no open experiment. A plan 68 photo coverage fix counts as a write.
- Excluded from the group: do-not-list, frozen coins, backorder, and 0-stock listings.
- Adjusted lift = (listing after / before) / (group after / before) - 1. With no comparison group, the raw ratio is used and the line says "no comparison group".

## Keep bar and neutral results

- Keep: adjusted lift of 30% or more on the step's judged metric, no harm, and profit per unit at least 0. closed_reason = target_keep.
- Harm: revert with the unchanged harm reasons (early_harm_stop, window_harm, negative profit per unit).

| Cost class | Levers | Result | outcome | closed_reason |
|---|---|---|---|---|
| Cosmetic | title, description, image (hero swap, crop), category, item specifics, ads rate cut | change stays live, not a champion | keep | neutral_keep |
| Cost | price cut, ads rate up, Best Offer, shipping offer, multi-buy, bundle | previous value restored, not recorded as lost | revert | neutral_revert |

Optimizer settle steps (plans 49 and 54) read these reasons: target_keep crowns a champion; neutral_keep and not_enough_traffic leave the current text or value live without crowning or recording a loss; neutral_revert restores without recording a loss.

## Photo experiments

- Brighten-only, secondary-photo reorder, and unused-real append are no longer proposed as experiments.
- Main-image swap (photo 2 to main) and safe border crop stay.
- The append validation and write path stay in place for [plan 68](../plans/brain/68-listing-photo-coverage/), which adds missing shot types as a fix, not an experiment. Until plan 68 ships, append does not run.

## Reading a result line

Active row, for example: 23 of 40 clicks · day 9 (min 7, cap 30)
- 23 of 40 clicks: progress toward the target.
- day 9: days since the change. It cannot close on data before day 7 and closes at day 30 if the target is not met.

Closed row, for example: CTR 1.1% → 1.6% on 4,200 impressions, similar listings flat, +45%, kept
- CTR 1.1% → 1.6%: the judged metric before and after.
- on 4,200 impressions / on 42 clicks / on 180 views: how much data the test had.
- similar listings flat / similar listings +5% / no comparison group: what the comparison group did.
- +45%: the comparison-adjusted lift.
- Last part is the verdict: kept; no clear change, kept (not a winner); no clear change, restored the previous value; not enough traffic by the 30-day cap, left as is; or a harm verdict.
- "thin baseline" means the before period could not reach the target within 60 days.

Hold, for example: on hold: visibility first (too little traffic to judge a test within 30 days). Nothing was started.

Note: the progress and comparison fields come from migration 20270253, which is applied in gated phase 5. Until then, rows show the old window text.

## Rollback

- [ ] [DATABASE] Only on Justin's request: node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-experiment-data-stops-rollback.sql
- [ ] The rollback restores v_brain_experiments_active to the plan 45 definition and drops the plan 67 columns and checks. Experiment rows are kept; values in the dropped columns are lost.
- [ ] Pause plans 49 / 51 / 54 / 64 / 66 readers of the new columns first.
- [ ] Redeploy the previous versions of the touched functions if code must also go back. Never use supabase db push.
