# KK Brain — Amazon pod

**Goal:** Put Amazon on the same Brain as eBay (sensors, scores, cross-learn proposals, lower-only qty acts) by reusing the existing Amazon functions, after plan 20 is Done and trailing 30-day Orders-page profit clears the ~$150 gate.

**Done when:** Plan 20 is Done; trailing 30-day combined Orders profit is at or above ~$150 (or the owner overrode the gate in writing); SP-API re-enable follows `docs/ops/amazon-sp-api-pause.md` only; Amazon stock, listing, finance, order, and sales/traffic sensors read cached tables; SKU scores include an Amazon platform score; cross-learn rows are proposals only; one lower-only qty act and its undo are verified on one listing; every Amazon write has a decision-log row and an act-log row; no new edge function was deployed.

**Status:** Not started

**Auto-chain:** off

**Gated phases:** 11, 12

**Auto-run-gated:** off

Phase 11 re-enables a paid subscription and deploys the changed functions. Phase 12 writes Amazon qty on one listing. Standing go does not cover spend or that write. **Auto-run-gated** stays off.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · end game [`../ENDGAME.md`](../ENDGAME.md) · pause [`../../../ops/amazon-sp-api-pause.md`](../../../ops/amazon-sp-api-pause.md) · profit [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) · fiscal [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · scores [`../01-foundation/SKU-SCORE.md`](../01-foundation/SKU-SCORE.md)

## Why

Amazon code is already in the repo and the Professional subscription is paused. The Brain should sense and act through that code once the profit gate is real, instead of a second Amazon department.

## What the 2026-12-08 audit fixed

| Gap | Fix |
|---|---|
| Depends said plans 05–09 are "already in force." A failed profit read could still promote. | Hard-stop unless plan **20** is `Done`, trailing 30-day Orders profit is at or above ~$150 (or a written override is already in this README), and `brainLog.ts`, `brain_experiments`, `brain_settings`, and `brainScore.ts` exist. A query error is not $0 and not a pass. |
| `THEME_LEVERS` was locked on `brainPulseUtils.ts`. Shared files omitted both theme files. | Wire `amazon_stock`, `amazon_listing`, `amazon_finance`, `amazon_orders`, and `amazon_traffic` on `PulseItem` **and** `brainLogCore` `THEME_LEVERS`. |
| Shared files edit pulse, safe-act, `adminNav.js`, and `brain.html`. Execution locks also claimed `brainPulseSensors.ts` and `amazonAuthUtils.ts`, and invented pulse modes that skip `runAllSensors`. | One ownership story: those four, plus `brainPulseUtils.ts`, `brainLogCore.ts`, and `brainScore.ts`. Do not edit sensors or `amazonAuthUtils.ts`. No new pulse mode. Qty modes live on `brain-safe-act`. |
| Gated prompts said "Auto runs this" and had no exact CLI. Close used `-Chain`. | Owner-go CLI from the pause doc, `timeout_milliseconds := 60000` on the resumed Amazon crons, deploy of the two changed functions, then one lower-qty smoke. Close marks Done without `-Chain`. |
| Smojo slug was `complete plan brain/amazon-pod`. | `"complete plan 21-amazon-pod"`. |
| Do-not-list said fail closed, and phase 8 opened an experiment lever `amazon qty`. Live `canonicalLever` has no qty token. `windowFor` returns null for it. `loadEbayDoNotListProductIds` returns an empty set on lookup error. | Refuse on lookup error. The qty act does not open an experiment. Cross-learn levers must already map; days only from `windowFor`. |
| Phase 1 told workers to confirm a migration prefix before writing SQL. This plan adds no table. | Write no migration. Do not claim `20270207` or `20270208`. Plan 19 owns `20270206`. Plan 22 owns `20270209`. |

## Not this plan

- Rebuilding `amazon-*` or `sync-amazon-inventory-quantity`.
- Price, ads, Best Offer, or ending Amazon listings.
- Listing the adult-coin do-not-list SKUs, IP-risk SKUs, or site-only backorder SKUs on Amazon.
- TikTok Shop (plan 23) and social creative (plan 22).
- A new edge function. Extend `brain-ebay-pulse` and `brain-safe-act`.
- A new experiment lever or a hardcoded window. Qty is not in `canonicalLever`.
- Editing `brainPulseSensors.ts`, `amazonAuthUtils.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Decisions / locked

| Topic | Decision |
|---|---|
| Gate | Combined monthly profit on the Orders page, ~$150. Not revenue. Tools are not subtracted (FISCAL.md). Statuses `complete` and `estimated_no_ad_fee` only. A query error is not a pass. |
| Depends | Plan 20 `Done`, plus the gate (or a written override already in this README). Plans **05, 06, 07, 09** `Done`. Phase 1 stops otherwise. Require `_shared/brainLog.ts`, `brain_experiments`, `brain_settings`, and `_shared/brainScore.ts`. Do not recreate them. |
| Profit SOT | `v_order_summary_plus.profit_cents` via the Orders KPI path in `js/admin/lineItemsOrders/api.js`. The unfiltered path re-sums the latest 500 rows. If the window has 500 rows, sum per-platform (limit 10,000) and add those slices. Do not invent a second profit figure. |
| Subscription | Re-enable only with the pause-doc checklist (Seller Central Professional, `amazon-auth-start`, live-patch secrets, `scripts/supabase/resume-amazon-crons.mjs`). |
| Acts | Lower-only FBM qty, confirm each, undo, through `sync-amazon-inventory-quantity`. Modes `amazon_qty_preview`, `amazon_qty_confirm`, `amazon_qty_undo`. Same seatbelts as plan 09: missing or unreadable settings, a missing `amazon_qty_lower` flag, or a missing cap refuses. Do not add a settings column. Do not open a plan 07 experiment for qty. |
| Themes | `amazon_stock` → `qty`, `amazon_listing` → `listing`, `amazon_finance` → `price`, `amazon_orders` → `orders`, `amazon_traffic` → `traffic`, on `PulseItem` and `THEME_LEVERS` in `brainLogCore.ts`. Only `amazon_stock` gets Confirm / Undo. |
| Cross-learn | Proposal only. Lever token must be one `canonicalLever` already maps. Any window day count comes from `windowFor` of that token. Plan 06 gap is `max - min >= 20` on scored platforms. |
| Do-not-list | Fail closed unless `ebay_do_not_list === false`. Read the column. `loadEbayDoNotListProductIds` empty-on-error is not clearance. A per-SKU Amazon allow is a written owner exception. Current excluded codes include KK-0025, KK-0034, KK-0034B, KK-0054, and KK-0033. |
| Backorder | Site-only SKUs never reach Amazon. If `site_only_backorder` cannot be read, refuse. |
| Ban risk | Official SP-API and first-party tables only. Pulse reads caches. It does not call SP-API. |
| End listing | Always human. `amazon-delete-listing` is not a Brain act. |
| Usage | Pulse sensors that read cached rows are light. `amazon-ai-autofill` stays unwired and heavy. Resumed order and listing crons stay the existing jobs, classified light. |
| Function cap | Repo has 101 `supabase/functions/*/index.ts` files (2026-12-05). A deploy hit HTTP 402 that day. This plan deploys zero new functions. |
| Migration | No file. Leave `20270207` and `20270208` unclaimed. |

## Constraints

- `sync-amazon-inventory-quantity` returns `amazon_auth_paused` (403) when the seller is disconnected. Its preview path is labeled "SP-API validation preview" in code, so workers never invoke the function, preview included, until phase 12.
- Confirmed tables and views to read, not extend, unless phase 1 re-confirms them: `amazon_listings`, `v_amazon_order_profit`, `v_amazon_listing_workspace`, `v_amazon_unmapped_listings`, `v_amazon_drafts_issues`, `v_amazon_ready_to_push_products`, and the inventory channel view's `amazon_current_qty`. A missing source becomes one `source missing` item. It does not become an empty success.
- Virtual-bundle qty stays `get_channel_sync_available_qty` / the channel view, summed by `product_id` (`v_inventory_channel_sync_candidates` has no `code` column). `inventory_bundle_rules.rule_type = 'virtual_bundle'`. Do not push raw `product_variants.stock`.
- Every marketplace write logs through `_shared/brainLog.ts`, honors `brain_settings` (kill switch and caps), and links `brain_act_log`.
- One active experiment per SKU (plan 07). An Amazon qty act waits when one is open. It does not become that experiment.
- Amazon sensors run on the existing cached pulse scan. Do not add a pulse mode. Keep `preview`, `send`, and `store`.
- `resume-amazon-crons.mjs` must pass `timeout_milliseconds := 60000` on each `net.http_post` before phase 11 schedules. `--print` redacts the bearer. Do not reschedule eBay jobs.

## Open owner questions

| Question | Default if the owner shrugs |
|---|---|
| Profit or revenue for the gate? | Combined monthly profit, Orders page (ENDGAME). |
| What does Professional cost? | **Planning figure is ~$40/mo (owner, 2026-12-06).** Still confirm the live Seller Central price in the gated phase before any spend. |
| May adult-coin SKUs (KK-0025, KK-0034, KK-0034B, KK-0054) or KK-0033 go to Amazon? | No. Exclude every `ebay_do_not_list` SKU until a written per-SKU allow. |
| Re-enable the day the profit gate prints green? | No. Phase 11 still waits for an explicit go. |

## Shared files

Touches `supabase/functions/brain-ebay-pulse/index.ts` (phase 5 import, phase 7 cross-learn call), `supabase/functions/brain-safe-act/index.ts` (phases 8–9), `supabase/functions/_shared/brainPulseUtils.ts` (`PulseItem` theme union), `supabase/functions/_shared/brainLogCore.ts` (`THEME_LEVERS`), `supabase/functions/_shared/brainScore.ts` (Amazon platform score only), `js/shared/adminNav.js` (`BELL_THEME_PAGES` for the five Amazon themes; Confirm/Undo on `amazon_stock` only), `pages/admin/brain.html` (gate slice and cross-learn proposals), and `scripts/supabase/resume-amazon-crons.mjs` (timeout + redacting `--print` only).

Adds `_shared/brainAmazonSensors.ts` and `_shared/brainCrossLearn.ts`. Calls `sync-amazon-inventory-quantity` and does not edit it.

Does **not** edit `brainPulseSensors.ts`, `amazonAuthUtils.ts`, `ebay-manage-listing`, or `ebay-manage-ads`. Do not run beside another Active plan editing pulse, safe-act, utils, log core, `adminNav.js`, or `brain.html` (plans 14–17 and 22).

## Parallel chats

```text
OK after phase 1: phase 2 with phase 3 (different docs); phase 4 with phase 6 (sensors file vs brainScore.ts)
NOT: phase 5 with phase 7 (both edit brain-ebay-pulse — run 7 only after 5)
NOT: phase 4 or 5 editing brainPulseUtils.ts / brainLogCore.ts beside phase 6
NOT: this plan's pulse, safe-act, or brain.html edits beside plan 22
NOT: solo beside anything; a fourth chat
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/21-amazon-pod-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- This plan writes no migration. Never `supabase db push`. Do not claim prefix `20270207` or `20270208`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root. Deploy only `brain-ebay-pulse` and `brain-safe-act`.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`.
- Themes `amazon_stock` / `amazon_listing` / `amazon_finance` / `amazon_orders` / `amazon_traffic`: add to `PulseItem["theme"]` and to `THEME_LEVERS` in `brainLogCore.ts` (`qty`, `listing`, `price`, `orders`, `traffic`). Phase 10 adds `BELL_THEME_PAGES` for those five keys. Confirm and Undo exist only for `amazon_stock`. Do not change `stock_sync`.
- Smoke rows set `is_test` true on the decision. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never treat `loadEbayDoNotListProductIds` empty-on-error as clearance. Never auto-end a listing. `amazon-delete-listing` is not a Brain act. Unreadable `site_only_backorder` refuses.
- Solo locks for this plan: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseUtils.ts`, `brainLogCore.ts`, `brainScore.ts`, `js/shared/adminNav.js`, `pages/admin/brain.html`. Do **not** edit `brainPulseSensors.ts` or `amazonAuthUtils.ts`.
- Amazon sensors join the existing cached scan. Do not add a pulse mode. Keep `preview`, `send`, and `store`.
- A scan, dry run, or preview that finds nothing writes zero rows. A lookup error writes nothing and returns a refusal or a source-missing item. It does not write a clear bill of health.
- Amazon qty comes from `v_inventory_channel_sync_candidates` by `product_id`. Do not sum a code column.
- Re-enable follows `docs/ops/amazon-sp-api-pause.md` and `scripts/supabase/resume-amazon-crons.mjs`. Do not edit `amazonAuthUtils.ts`.
- Gate profit is Orders-page `profit_cents` for `complete` and `estimated_no_ad_fee`, not revenue. Tools stay outside the number.
- Cross-learn and any other experiment token go through `canonicalLever`. Days come only from `windowFor`. Do not hardcode 14 or 21. Do not pass `amazon qty` to either function.
- Resumed cron bodies include `timeout_milliseconds := 60000`. `--print` redacts secrets.

## How to execute

1. Wait until plan **20** is `Done` and the profit gate passes, or this README already contains a written override. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 21-amazon-pod"`. Smojo verifies plan 20 is `Done`, the gate or the written override is in this README, and no conflicting pulse / safe-act / `adminNav.js` plan is `Active`, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/amazon-pod phase N` (one phase per chat).
4. **Auto-run-gated:** off. Smojo stops at gated phases 11–12 for Justin's go in that chat (standing go does not cover Professional spend or a live Amazon qty write). After go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It marks phase 14 Done without `-Chain`.

## ENDGAME notes

Owner (2026-12-06): the real Amazon cost is probably ~$40/mo (Professional, per `docs/ops/amazon-sp-api-pause.md`), so plan with $40, not the earlier ~$25. Confirm in Seller Central before paying. The $150 profit gate is unchanged; with ~$40 of tooling the gate leaves less margin, which phase 2 should state.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#21-amazon-pod`](../INSPIRATION.md#21-amazon-pod). Sources: [`../inspiration/`](../inspiration/).
