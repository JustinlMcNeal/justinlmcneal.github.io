# Listing diagnosis agent (plan 66)

## Summary

Once a day Brain diagnoses every active eBay listing (a variation group counts as one listing), names one cause and one lever, and ranks the catalog by `priority_score` (missed upside, plan 70). A reviewer (Smojo now, KK Listings after the gated create) confirms or changes the lever with a data reason and may reorder. The existing optimizers then write **only the named lever**, behind their own auto flags, floors, caps, churn, one open experiment, kill switch, and do-not-list. The reviewer never writes a listing. Plan: [`docs/plans/brain/66-listing-diagnosis-agent/README.md`](../plans/brain/66-listing-diagnosis-agent/README.md). Step-by-step ops: [`RUNBOOK.md`](../plans/brain/66-listing-diagnosis-agent/RUNBOOK.md).

## Current Status

- [x] [DONE] Code in repo (phases 3–18): table SQL, pure rules, `listing_diagnose` and `listing_review` pulse modes, optimizer consumers, Performance / what-needs-me / Activity surfaces.
- [x] [DONE] Phase 19 dry audit: 48 active listings, 48 diagnosis rows, 0 writes ([`EVIDENCE.md`](../plans/brain/66-listing-diagnosis-agent/EVIDENCE.md)).
- [ ] [TODO] Phase 21 cron SQL (NOT APPLIED), phase 22 pre-deploy check.
- [ ] [GATED] Phases 23–28: apply, deploy, cron, dry-run proof, live night, KK Listings create, bot trial, scoped push.

## Clocks (Eastern)

| Time | Job | What |
|---|---|---|
| 1:30 AM | traffic import | inputs |
| 2:00 AM | SKU score | inputs |
| 2:15 AM | visibility probe + triage | plan 61 |
| 3:00 AM | `evaluate` (multi-buy hygiene inside) | plan 70: multi-buy is store hygiene, not held by diagnosis |
| **3:15 AM** | **`listing_diagnose`** | one row per active eBay listing in `brain_listing_diagnoses` |
| **3:40 AM** | **`listing_review`** | Smojo / KK Listings confirm, change, reorder, or skip |
| 4:00 AM | title / description | plan 49 |
| 4:30 AM | photos | plan 51 |
| 5:30 AM | pack | plan 53 |
| 6:15 AM | price / ads / Best Offer / site price | plan 54 |

## Causes and levers

Full contract: [`CAUSES.md`](../plans/brain/66-listing-diagnosis-agent/CAUSES.md). Order: profit causes first on a labeled losing sale (`under_floor`, `ad_cost`, `label_cost`, `fees`), then visibility (`low_impressions`, `category_or_specifics`), click (`low_ctr`), conversion. Holds: `open_experiment`, `stock_mismatch`, `label_pending`, `thin_profit_hold`, `healthy`, and `visibility_first` when the plan 67 start gate would refuse a lever.

- Levers: price, ads, Best Offer, title, description, photos, category, item specifics, pack (or none). Multi-buy is store hygiene outside diagnosis since plan 70.
- A labeled losing sale never closes as `healthy`. An unlabeled sale is not a loss yet.
- Thin profit may cut ads or hand off to pack, never cut price. Under-floor raises toward the floor inside the 10% move and caps.
- A plan 64 family freeze wins for that lever.
- Plan 70 (rules v2): `low_ctr` is judged on smoothed eBay search CTR against a category or store benchmark with a floor, and names only hero photo #1 or title; gallery photos, description, and item specifics are `low_conversion` only. CTR-exhausted listings move to conversion levers. Details: [`listing-ctr-benchmark.md`](listing-ctr-benchmark.md).

## Rank and caps

Diagnosis ranks by `priority_score` DESC, then expected profit, then SKU (plan 70; 1 = first). The reviewer may reorder with a data reason. Existing daily caps (`_shared/optimizerDailyCap.ts`) stop the night. The $2 floor, caps, and 14-day churn rule are unchanged.

## Fail-closed hold

If the diagnosis pass fails, or any active eBay listing has no diagnosis for today, the title, photo, price, ads, Best Offer, site price, category, specifics, and pack writes **hold**. Multi-buy hygiene is not held (plan 70). Quantity sync, revive, seller offers, and listing create keep their own paths. Proof: phase 13 (`node scripts/brain/66-listing-hold-all-proof.mjs`).

## Usage skip

At 70% weekly usage or in away mode the review is `skipped`. Diagnosis still runs; writes use the diagnosis lever and rank. A skipped review cannot change a lever or reorder.

## Review paths

- **Smojo path (now):** diagnosis -> Smojo review -> optimizers write only the named lever.
- **KK Listings path (after phase 26):** diagnosis -> KK Listings review -> reports to Smojo -> optimizers write. Standing orders: [`LISTING-AGENT.md`](../plans/brain/66-listing-diagnosis-agent/LISTING-AGENT.md).
- Justin talks only to Smojo. Exceptions (failed pass, missing diagnosis, lever change, losing sale with no legal lever, label needed, conflict) land on what-needs-me plus a Smojo ping. Routing: plan 38 [`ROUTING.md`](../plans/brain/38-crew-bots-and-mobile/ROUTING.md).

## Where to look

- Performance tab: each listing's cause, lever, rank, review state.
- What-needs-me: exceptions only; healthy rows stay off.
- Activity: the named cause and the write or hold.
- CTR config, `ctr_basis`, exhaustion, `priority_score`, multi-buy hygiene: [`listing-ctr-benchmark.md`](listing-ctr-benchmark.md).


## Amendment 2026-12-22 (plan 71 market comps)

Plan 71 adds read-only market context to each diagnosis row. Ops: [`market-comps.md`](market-comps.md). Contract: [`CAUSES.md`](../plans/brain/66-listing-diagnosis-agent/CAUSES.md) Amendment 2026-12-22.

- The collector `market_comps` runs at 2:35 AM ET (`brain-market-comps-daily`), before the 3:15 AM diagnosis.
- `evidence.market` carries active and Top-10 medians, sold summary and `sold_source`, `sell_through_rate`, `demand_tier`, keywords, Top-10 mobile phrases, and teardown. Rules version is 3.
- `price_not_best_total` is set from market comps (fresh, not thin, at least 10% above the reference median).
- Flags only: `priced_above_market`, `priced_below_market`, `title_keyword_gap`, `thin_market`, `saturated`, and teardown gaps. On `low_ctr`, `title_keyword_gap` puts `title` before `photos` within allowed levers.
- No new cause, no new lever, no price write. Missing or stale comps change nothing.

## Rollback

Short form (details in [`RUNBOOK.md`](../plans/brain/66-listing-diagnosis-agent/RUNBOOK.md#rollback)):

1. Unschedule the two plan 66 crons (`listing_diagnose`, `listing_review`). With no diagnosis, the consumers hold all listing-optimizer writes (fail closed) — the safe stop.
2. To resume optimizer writes without plan 66, revert the plan 66 consumer commits and redeploy `brain-ebay-pulse`.
3. Leave `brain_listing_diagnoses` in place (history); drop only after step 2 is live.

Rollback never ends a listing, never writes a marketplace value, and never touches do-not-list rows.

## Risks / Concerns

- Dropping the table or crons before reverting the consumers holds every listing-optimizer write.
- Multi-buy no longer waits on diagnosis (plan 70), so the 3:00 AM clock order no longer holds it.
