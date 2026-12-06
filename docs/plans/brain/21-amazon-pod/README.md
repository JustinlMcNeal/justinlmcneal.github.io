# KK Brain — Amazon pod

**Goal:** Put Amazon on the same Brain as eBay (sensors, scores, cross-learn proposals, lower-only qty acts) by reusing the existing Amazon functions, after plan 20 is Done and trailing 30-day Orders-page profit clears the ~$150 gate.

**Done when:** Plan 20 is Done; trailing 30-day combined Orders profit is at or above ~$150 (or the owner overrode the gate in writing); SP-API re-enable follows `docs/ops/amazon-sp-api-pause.md` only; Amazon stock, listing, finance, order, and sales/traffic sensors read cached tables; SKU scores include an Amazon platform score; cross-learn rows are proposals only; one lower-only qty act and its undo are verified on one listing; every Amazon write has a decision-log row and an act-log row; no new edge function was deployed.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 11, 12

Gated phases are run by Auto with the owner's go. Workers write docs, code, and SQL files only. They do not re-enable the subscription, deploy, resume crons, or call Amazon.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · end game [`../ENDGAME.md`](../ENDGAME.md) · pause [`../../../ops/amazon-sp-api-pause.md`](../../../ops/amazon-sp-api-pause.md) · profit [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) · fiscal [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · scores [`../01-foundation/SKU-SCORE.md`](../01-foundation/SKU-SCORE.md)

## Why

Amazon code is already in the repo and the Professional subscription is paused. The Brain should sense and act through that code once the profit gate is real, instead of a second Amazon department.

## Not this plan

- Rebuilding `amazon-*` or `sync-amazon-inventory-quantity`.
- Price, ads, Best Offer, or ending Amazon listings.
- Listing the adult-coin do-not-list SKUs, IP-risk SKUs, or site-only backorder SKUs on Amazon.
- TikTok Shop (plan 23) and social creative (plan 22).
- A new edge function. Extend `brain-ebay-pulse` and `brain-safe-act`.

## Decisions / locked

| Topic | Decision |
|---|---|
| Gate | Combined monthly profit on the Orders page, ~$150. Not revenue. Tools are not subtracted (FISCAL.md). |
| Depends | Plan 20 Done, plus the gate. Plans 05-09 are already in force: decision log, scores, experiments, kill switch, caps. |
| Profit SOT | `v_order_summary_plus.profit_cents` via the Orders KPI path in `js/admin/lineItemsOrders/api.js`. The unfiltered path re-sums the latest 500 rows. If the window has 500 rows, sum per-platform (limit 10,000) and add those slices. Do not invent a second profit figure. |
| Subscription | Re-enable only with the pause-doc checklist (Seller Central Professional, `amazon-auth-start`, live-patch secrets, `scripts/supabase/resume-amazon-crons.mjs`). |
| Acts | Lower-only FBM qty, confirm each, undo, through `sync-amazon-inventory-quantity`. Same seatbelts as plan 04 plus plan 09 settings. |
| Do-not-list | `products.ebay_do_not_list = true` stays off Amazon until the owner writes a per-SKU allow. Coins are untested on Amazon (DO-NOT-LIST.md). |
| Backorder | Site-only SKUs never reach Amazon. |
| Ban risk | Official SP-API and first-party tables only. Pulse reads caches. It does not call SP-API. |
| End listing | Always human. `amazon-delete-listing` is not a Brain act. |
| Usage | Pulse sensors that read cached rows are light. `amazon-ai-autofill` stays unwired and heavy. Resumed order and listing crons stay the existing jobs, classified light. |
| Function cap | Repo has 101 `supabase/functions/*/index.ts` files (2026-12-05). A deploy hit HTTP 402 that day. This plan deploys zero new functions. |

## Constraints

- `sync-amazon-inventory-quantity` returns `amazon_auth_paused` (403) when the seller is disconnected. Its preview path is labeled "SP-API validation preview" in code, so workers never invoke the function, preview included.
- Confirmed tables and views to read, not extend, unless phase 1 re-confirms them: `amazon_listings`, `v_amazon_order_profit`, `v_amazon_listing_workspace`, `v_amazon_unmapped_listings`, `v_amazon_drafts_issues`, `v_amazon_ready_to_push_products`, and the inventory channel view's `amazon_current_qty`. If a sensor's source is missing, the item says source missing.
- Virtual-bundle qty stays `get_channel_sync_available_qty` / the channel view. Do not push raw `product_variants.stock`.
- Every marketplace write logs through `_shared/brainLog.ts`, honors `brain_settings` (kill switch and caps), and links `brain_act_log`.
- One active experiment per SKU (plan 07). An Amazon qty act is that one lever, or it waits.
- Do not edit `brainPulseSensors.ts` or the eBay listing/ads functions.

## Open owner questions

| Question | Default if the owner shrugs |
|---|---|
| Profit or revenue for the gate? | Combined monthly profit, Orders page (ENDGAME). |
| What does Professional cost? | **Planning figure is ~$40/mo (owner, 2026-12-06).** Still confirm the live Seller Central price in the gated phase before any spend. |
| May adult-coin SKUs (KK-0025, KK-0034, KK-0034B, KK-0054) go to Amazon? | No. Exclude every `ebay_do_not_list` SKU until a written per-SKU allow. |
| Re-enable the day the profit gate prints green? | No. Phase 11 still waits for an explicit go. |

## Shared files

Touches `supabase/functions/brain-ebay-pulse/index.ts`, `supabase/functions/brain-safe-act/index.ts`, `js/shared/adminNav.js`, and `pages/admin/brain.html`. Adds `_shared/brainAmazonSensors.ts` and `_shared/brainCrossLearn.ts`. Calls `sync-amazon-inventory-quantity` and the plan 06 score function. Does not edit `brainPulseSensors.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK after phase 1: phase 2 with phase 3 (different docs); phase 4 with phase 6 (different code files)
NOT: phase 5 with phase 7 (both edit brain-ebay-pulse — different letters, still one file, run 7 only after 5)
NOT: this plan's brain-ebay-pulse or brain.html edits beside plan 22's wire or Brain-page edits
NOT: solo beside anything; a fourth chat
```

## How to execute

1. Leave Auto-chain off until the owner promotes the plan.
2. Phase 1 refuses to mark the plan Active when plan 20 is not Done or the profit gate fails, unless the owner overrides in writing.
3. One phase per chat. Paste the block from PROMPTS.md.
4. Phases 11 and 12 are Auto plus owner go.
5. Close updates this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`.

## ENDGAME notes

Owner (2026-12-06): the real Amazon cost is probably ~$40/mo (Professional, per `docs/ops/amazon-sp-api-pause.md`), so plan with $40, not the earlier ~$25. Confirm in Seller Central before paying. The $150 profit gate is unchanged; with ~$40 of tooling the gate leaves less margin, which phase 2 should state.
