# Revive and relist: ops runbook

Plan: [`docs/plans/brain/50-revive-relist`](../plans/brain/50-revive-relist/README.md) · base workflow: [`brain-revive-workflow.md`](brain-revive-workflow.md) · text optimizer: [plan 49](../plans/brain/49-listing-text-optimizer/README.md) · price optimizer: [plan 54](../plans/brain/54-price-ads-offer-optimizer/README.md) · review: [plan 45](../plans/brain/45-experiment-review/README.md) · do-not-list: [`DO-NOT-LIST.md`](../plans/brain/01-foundation/DO-NOT-LIST.md)

Plan 50 makes the nightly revive pass **start** the next fix on a quiet eBay SKU instead of only proposing it. Revive itself writes no listing: it hands the step to the optimizer that owns that lever.

> **Revive never ends a listing.** `propose_end` is a proposal only, and only after at least one applied try. Justin ends listings by hand.

## Where it runs

| Piece | Path | Role |
|---|---|---|
| Pure rules | `supabase/functions/_shared/brainReviveCore.ts` | Season hold, checklist order, frozen coins, open-experiment gate, applied tries, routes (`routeForLever`). |
| Pass | `supabase/functions/_shared/brainRevive.ts` | `runRevivePass(service, { dryRun, includeTest, cap: 5, flags, handoff })`. |
| Entry | `brain-ebay-pulse` `{"mode":"evaluate"}` (cron 111) | Reads flags, passes a handoff that calls `brain-safe-act`. No new cron. |
| Board | `v_brain_revive_board` (`security_invoker = true`, adds `current_applied`) | Migration `20270235_revive_relist.sql` (applied in phase 5). |
| Selftest | `node scripts/brain/50-revive-relist-selftest.mjs` | Offline, exits 0. |

## Who applies each step

| Step | Optimizer | Needs (`acts_enabled` on, plus) |
|---|---|---|
| Title | plan 49 `listing_auto` (`ebay_title`) | `act_type_enabled.ebay_listing_text_auto` |
| Price | plan 54 `price_auto_apply` (`ebay_price`) | `act_type_enabled.ebay_price_optimize_auto` |
| Ads | plan 54 (`ebay_ads`) | `act_type_enabled.ebay_ads_optimize_auto` |
| Best Offer | plan 54 (`ebay_best_offer`) | `act_type_enabled.ebay_best_offer_optimize_auto` |
| Bundle, image, supplier | none | Stay proposals. Image ages out as `image_apply_unavailable`, not a try. |

A flag off, or settings unreadable, means the step stays a proposal. The optimizers keep their own floors, caps, churn limits and restores.

## Rules the pass enforces

- Skips do-not-list (fail closed), site-only backorder and the adult coins KK-0025, KK-0034, KK-0034B, KK-0054. Sellable novelty coins are ordinary revive listings.
- A seasonal SKU out of season is held (`season_hold`) before step 1.
- A SKU with an open experiment waits, unless it is the one proposed row of the step's lever (plan 45 match rule); that row is handed to its optimizer.
- At most 5 new actions a pass (steps, handoffs and propose-ends together), worst eBay score first, SKU tie-break. One action per SKU per lever per pass.
- A try counts only when the change was applied (`active`, `kept`, `reverted`, `inconclusive`). Proposed, cancelled, expired or skipped do not count.
- Smoke runs (`include_test`) and `dry_run` never call an optimizer.

## Health

A thrown pass or a failed optimizer call (no answer or 5xx) writes **one** health decision and bell per Eastern day, dedupe `revive-fail:<date>`. An optimizer refusal is not a failure. Results come back in the evaluate JSON as `revive`, `revive_error` and `revive_health`.

## How to run things

| Task | Command |
|---|---|
| Offline selftest | `node scripts/brain/50-revive-relist-selftest.mjs` |
| Dry run (no writes, no handoff) | `brain-ebay-pulse` `{"mode":"evaluate","dry_run":true}` |
| Skip revive for a night | `{"mode":"evaluate","skip_revive":true}` |
| Turn a lever's handoff off | Set its `act_type_enabled` flag false; revive falls back to proposals. |

SQL goes through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`.
