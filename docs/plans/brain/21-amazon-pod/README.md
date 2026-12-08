# KK Brain — Amazon pod

**Goal:** Put Amazon on the same Brain as eBay (sensors, scores, cross-learn proposals, lower-only qty acts) by reusing the existing Amazon functions, after plan 20 is Done and trailing 30-day Orders-page profit clears the ~$150 gate.

**Done when:** Plan 20 is Done; trailing 30-day combined Orders profit is at or above ~$150 (or the owner overrode the gate in writing); SP-API re-enable follows `docs/ops/amazon-sp-api-pause.md` only; Amazon stock, listing, finance, order, and sales/traffic sensors read cached tables; SKU scores include an Amazon platform score; cross-learn rows are proposals only; one lower-only qty act and its undo are verified on one listing; every Amazon write has a decision-log row and an act-log row; no new edge function was deployed.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 11, 12
**Auto-run-gated:** off

Phases 11-12 re-enable a paid subscription and write Amazon qty. Standing go does not cover spend or that write.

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
| Do-not-list | Fail closed unless `ebay_do_not_list === false`. A per-SKU Amazon allow is a written owner exception. Coins are untested on Amazon (DO-NOT-LIST.md). |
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

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/21-amazon-pod-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Fail closed unless `ebay_do_not_list === false`. `amazon-delete-listing` is not a Brain act.
- Amazon qty comes from `v_inventory_channel_sync_candidates` by `product_id`. Do not sum a code column.
- `amazonAuthUtils.ts` is solo. Re-enable follows `docs/ops/amazon-sp-api-pause.md` and `scripts/supabase/resume-amazon-crons.mjs`. Do not edit auth utils unless that doc names a change.
- Gate profit is Orders-page `profit_cents` for `complete` and `estimated_no_ad_fee`, not revenue. Tools stay outside the number.
- New Amazon modes on pulse branch before `runAllSensors` when they do not need an eBay scan. Keep `preview`, `send`, and `store`.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/amazon-pod`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## ENDGAME notes

Owner (2026-12-06): the real Amazon cost is probably ~$40/mo (Professional, per `docs/ops/amazon-sp-api-pause.md`), so plan with $40, not the earlier ~$25. Confirm in Seller Central before paying. The $150 profit gate is unchanged; with ~$40 of tooling the gate leaves less margin, which phase 2 should state.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#21-amazon-pod`](../INSPIRATION.md#21-amazon-pod). Sources: [`../inspiration/`](../inspiration/).
