# Audit: Brain 1.0 capability proof

## Summary

Brain 1.0 = eBay + KK site, plans 05–20 ([`ENDGAME.md`](../plans/brain/ENDGAME.md)). This file holds one live proof per ENDGAME capability. Plan: [`20-brain-1-0-close`](../plans/brain/20-brain-1-0-close/README.md).

Phase 2 (2026-12-09) wrote this skeleton. Phase 3 (2026-12-09) filled each row from SELECT-only checks via `node scripts/supabase/brain-exec-sql.mjs --file ...`. No INSERT, UPDATE, or marketplace call.

## Audit Status

- [x] Skeleton written (phase 2)
- [x] Live results or explicit gaps filled (phase 3)
- [x] Plan 02 sentence added (phase 6)

## Rules for every result

- A query error is a **gap**. It is not a zero, and it is not a clearance.
- **Do-not-list fails closed.** Read `products.ebay_do_not_list` directly. Proceed only when the value is exactly `false`. `loadEbayDoNotListProductIds` returns an empty set on lookup error (`_shared/ebayDoNotList.ts`); that empty set is **not** clearance.
- **Settled profit** sums `v_order_summary_plus.profit_cents` for `finance_status` in (`complete`, `estimated_no_ad_fee`) only (PROFIT-SOT). Tools stay outside the number. No second profit figure.
- Lever and window citations use plan 07 `canonicalLever` and `windowFor` only. Do not hardcode day counts.
- Score, profit, and cover queries skip `is_test` rows.
- SELECT only. No INSERT, UPDATE, DELETE. No marketplace API calls. No secret values.

## Capability proofs

| Capability | Proving plan(s) | Proof (live check) | Result | Gap / notes |
|---|---|---|---|---|
| **Senses** | 02, 03, 17; PROFIT-SOT | Orders-page profit from `v_order_summary_plus.profit_cents`, `finance_status` in (`complete`, `estimated_no_ad_fee`) only, for eBay and KK site, compared to the $100 / $150 / $200 gates. One source of truth; no second profit figure. | Live 2026-12-09: Orders-page profit, settled only (`finance_status` `complete` or `estimated_no_ad_fee` from `v_ebay_order_profit` / `v_amazon_order_profit`, joined on `stripe_checkout_session_id`). Last 30 days: 9 settled eBay orders, **$11.18**. Dec 2026 to date: 5 orders, **$10.28**. Below the $100 / $150 / $200 gates. Finance mix all time: eBay 65 complete, 12 estimated_no_ad_fee, 10 pending; Amazon 10 complete, 9 pending (pending excluded). | `v_order_summary_plus` has no `finance_status` column, so the status comes from the eBay/Amazon finance views. No KK site or Amazon orders in the last 62 days, so the site figure is $0 by absence of orders, not by query error. Tools stay outside the number. |
| **Remembers** | 05, 06 | `brain_decisions` has recent non-test proposal and act rows. SKU score rows exist with overall + per-platform scores and reasons. | Live: `brain_decisions` non-test rows: 34 proposed, 16 dismissed, 12 approved, 7 acted, 2 inconclusive (latest 2026-12-09). `brain_sku_scores`: 84 SKUs × 4 platforms (overall, ebay, site, amazon), 336 rows, all with `why`, computed 2026-12-09 07:00 UTC. | None. |
| **Acts safely** | 04, 09, 14, 15, 16 | Every applied marketplace write in `brain_act_log` has a `decision_id` whose `brain_decisions.is_test` is false. Kill-switch settings (`acts_enabled`) present in `brain_settings`. Do-not-list fails closed: affected products read `ebay_do_not_list` exactly `false`; no act touches a `true` row; empty-on-error is not clear. | Live: 12 `brain_act_log` marketplace writes (applied or undone). 12 of 12 have a `decision_id` that resolves to a `brain_decisions` row. 2 link to non-test decisions; 10 link to `is_test = true` decisions (live smokes from plans 09/14/15/16: qty lower/undo, listing text, bundle discount, price act, each applied then undone). `brain_settings.acts_enabled = true`, act-type toggles and daily caps present, `fail_streak_limit = 3`. Do-not-list read directly: 79 products `ebay_do_not_list = false`, 5 `true`. Acts touching a product not exactly `false`: **0**. Acts with no `product_id`: 0. | Pre-window. The 10 smoke writes tagged `is_test` would count as unaudited under the phase 12 rule if they fell inside the window; window start is phase 4 (not yet written), so they sit before it. Helper `loadEbayDoNotListProductIds` was not used as evidence. |
| **Learns** | 07, 08 | At least one experiment outcome (keep / revert / inconclusive), cited through `canonicalLever` and `windowFor` (no hardcoded days). Revive workflow state present. | Live: `brain_experiments` non-test: 4 proposed (bundle 3, image 1), 6 cancelled (price 4, bundle 2); no non-test keep/revert/inconclusive outcome yet. Test experiments closed with outcome `revert` (price 2, title 1, bundle 1, latest 2026-12-09). Windows come from `canonicalLever` + `windowFor` (`_shared/brainExperimentCore.ts`) and are stored per row in `window_days`. Revive: `v_brain_revive_board` 5 rows; 24 experiments carry a `revive_step` (steps 1–6); 55 `revive` notifications. | **Gap:** no non-test experiment outcome yet. Only `is_test` revert outcomes prove the close path. Non-test decisions show 2 `inconclusive`. |
| **Operates** | 12, 13, 18, 19 | Restock / parcel output, a trial-SKU sourcing row, a support draft awaiting Justin, and one published weekly Advisor digest (plan 18 trigger = weekly Smojo dispatch, no cron). A missing digest is a gap. | Live: restock theme has 2 notifications (latest 2026-12-09). `brain_advisor_digests`: 1 published (plan 18 trigger = weekly Smojo dispatch, no cron). `brain_trial_candidates`: 1 row, `is_test = true`. | **Gap:** `brain_support_drafts` has 0 rows (no draft awaiting Justin). **Gap:** no non-test trial-SKU sourcing row. Parcel output not separately queried here (restock bell is the proof). |
| **Reaches Justin** | 03, 10, 11 | A site bell notification theme that already exists has rows; Brain admin page live; admin Web Push smoke sent (email fallback off, plan 02 Parked per plan 11). | Live: existing bell themes with rows: revive 55, stock_sync 14, multi_buy 5, soft_profit 5, listing_draft 2, restock 2, velocity 2, health 1, advisor 1, bundle_draft 1, price_draft 1, other 1. `pages/admin/brain.html` exists. `brain_push_prefs`: 11 themes enabled. `brain_settings.email_fallback = false` (plan 11 smoke sent >= 1; plan 02 Parked). | None. The push smoke count is from plan 11's record, not re-queried. |
| **Governs itself** | 09; USAGE; this plan's drills 9–11 | `usage_week_pct` present in `brain_settings` (light vs heavy governor); kill switch present; restore drill script `scripts/brain/brain-backup-restore-drill.mjs` exists. Drill outcomes recorded by phases 9–11. | Live: `brain_settings.usage_week_pct = 26.20` (entered 2026-12-08 23:15 UTC), under the 70% heavy-work line. Kill switch `acts_enabled = true` present. `scripts/brain/brain-backup-restore-drill.mjs` exists. | Drill outcomes are pending phases 9–11 (gated). |

## Phase 3 queries

Run 2026-12-09 ET, all SELECT: `brain_settings`; `brain_decisions` by `is_test`/`status`; `brain_sku_scores` by platform; `brain_experiments` by `is_test`/`status`/`outcome`/`lever`/`window_days`; `v_brain_revive_board`; `brain_notifications` by theme; `brain_act_log` joined to `brain_decisions` and `products.ebay_do_not_list`; `brain_support_drafts`, `brain_trial_candidates`, `brain_advisor_digests`, `brain_push_prefs`; `v_order_summary_plus` joined to the eBay/Amazon finance views. No query errored.

## Plan 02 status

Plan 02 (eBay Pulse v1) is still **Parked**, not Done: plan 11 phase 12 (2026-12-08) moved Brain delivery to admin Web Push (smoke sent = 1, failed = 0), set `brain_settings.email_fallback` to false, and pointed plan 02 at [`11-push-and-chat/EVIDENCE.md`](../plans/brain/11-push-and-chat/EVIDENCE.md), leaving plan 02 Parked because its email Done-when is not met as written ([`02-ebay-pulse/README.md`](../plans/brain/02-ebay-pulse/README.md)).

## Verification Checklist

- [x] All seven capability rows present with a proof column
- [x] Each row has a live result or an explicit gap (phase 3)
- [x] No secret value appears in this file
- [x] No query error recorded as zero or clear

## Update Log

### 2026-12-09

- [x] Phase 2: created skeleton with seven capability rows and proof column; results left empty
- [x] Phase 3: SELECT-only evidence in all seven rows. Gaps: no non-test experiment outcome, no support draft, no non-test trial SKU. Settled profit $11.18 last 30 days, below the $100 gate. 12/12 act-log writes have decision rows; 10 are test smokes (pre-window). 0 acts on a do-not-list product
- [x] Phase 6: plan 02 sentence added from plan 11's README (still Parked; pointer to plan 11 EVIDENCE). No email re-enabled, no plan 02 code edited
