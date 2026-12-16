# KK Brain — Activity choices and honest transparency

**Goal:** Keep the Brain Activity tab fully transparent, and make every remaining suggestion a real Approve/Deny choice while auto jobs, experiments, holds, and notes read as what they actually are.

**Done when:** Activity still opens on the last 7 days and shows every Brain row in that window; filters include Needs me, Happened, Blocked, and Notes; optimizer experiment occupancy rows read as happened events with before/after and no Approve; leftover Pulse notes for already-auto levers stop reprinting as fake suggestions; remaining human choices (under-$2 SKU fix, season tilt, propose-end, fillable parcel, unreceived parcel, advisor items) show why, before → after, expected profit change, and undo on the same line with Approve/Deny; same-lever rows can be batch approved or denied; Deny snoozes that SKU + lever for 14 days; listing/pack holds auto-fill conservative facts and keep Fix / Leave off only for true gaps; qty lower, capped qty raise, fire sale, revive handoff, multi-buy, and ads-pause-at-zero show as happened events; one live row per issue updates in place; selftests exit 0; gated apply/deploy/smoke restore any test write; runbook updated; every PHASES row Done.

**Status:** Active

**Auto-chain:** on

**Gated phases:** 5 (SQL apply + deploy), 6 (live smoke + scoped push + close)

**Auto-run-gated:** off

**Depends:** Plans 16, 18, 30, 32, 45, 48, 49, 50, 51, 52, 53, 54, 56, 58 Done. Reuse existing confirm/dismiss/`brain-safe-act`/sale-sync paths. No new Edge function.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · Activity [`../56-brain-activity-log/`](../56-brain-activity-log/) · pricing acts [`../16-pricing-ads-acts/`](../16-pricing-ads-acts/) · advisor [`../18-advisor/`](../18-advisor/) · qty raise [`../30-restock-raise-acts/`](../30-restock-raise-acts/) · seasons [`../32-seasonal-engine/`](../32-seasonal-engine/) · qty sync [`../48-sale-channel-qty-sync/`](../48-sale-channel-qty-sync/) · listing create [`../52-listing-create-after-receive/`](../52-listing-create-after-receive/) · packs [`../53-bundle-listing-create/`](../53-bundle-listing-create/) · price/ads [`../54-price-ads-offer-optimizer/`](../54-price-ads-offer-optimizer/) · revive [`../58-autonomous-revive-qty-promos/`](../58-autonomous-revive-qty-promos/) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why (owner interview 2026-12-16)

Live Activity, last 7 days, hide noise/test: **119** `proposed` decision rows and **0** Approve/Deny buttons. Plan 56 only shows buttons when a bell item has a confirm step and is not `propose_only`. Optimizers already auto-run price, ads, Best Offer, titles, photos, qty lower, multi-buy, fire sale, listing create, and revive handoff, while Pulse still writes the old info-only suggestions.

Owner locks from that interview:

| # | Lock |
|---|---|
| 1 | Show everything in the date window. Transparency stays. Filters do the narrowing. |
| 2 | Default still last 7 days, hide noise and `is_test`. New filters: Needs me, Happened, Blocked, Notes. |
| 3 | A suggestion the Brain will not auto-apply must have Approve and Deny. |
| 4 | Experiment occupancy rows are happened events, not suggestions. |
| 5 | Quiet-listing / revive notes are happened routing. Propose-end stays Approve/Deny. |
| 6 | Holds stay visible under Blocked. Auto-fill conservative facts first. Remaining true gaps get Fix / Leave off. |
| 7 | Fire sales stay auto. Frozen coins and stacked promos never appear as candidates. |
| 8 | Qty lower stays auto. Qty raise after receive is auto, capped, never above sellable, via plan 48 only. |
| 9 | Multi-buy stays auto per eligible SKU. Drop the shop-wide daily note. |
| 10 | Visibility hints stay visible as internal routing events. |
| 11 | Under-$2 profit becomes one Approve/Deny per weak SKU. |
| 12 | Each season tilt is one Approve/Deny. Calendar saves are Justin happened events. |
| 13 | Restock “nothing fillable” is a status event. Unreceived parcel and a real fillable parcel list are choices. Spend stays human until Approve. |
| 14 | Coupon counts are a daily status event. |
| 15 | Ads pause automatically at 0 sellable qty and restore when stock returns. |
| 16 | Advisor digest splits into per-item Approve/Deny. Health notes stay events; Fix only when a person must repair. |
| 17 | Deny snoozes that SKU + lever for 14 days. |
| 18 | Batch Approve/Deny for the same lever. Mixed levers stay one-by-one. |
| 19 | Choice detail: why, before → after, expected profit change, undo or no-undo. |
| 20 | Repeats keep one live row per issue. Expand holds the history. |

## Live hold facts (2026-12-16, read-only)

Open listing-create holds: 12 `missing_specifics`, 2 `missing_weight` even though KK-0029 and KK-1052 already have `products.weight_g`, 2 `missing_landed_cost`, 1 `floor_refused`. KK-0005 is `ebay_do_not_list` and must refuse, not hold. Several listed SKUs already have `ebay_status = active` and should skip create. Open pack holds: `no_stock` and “single has 3 active variants” labeled `missing_required_field`. KK-0035 stock is 0. KK-0013 single stock is 6 while the pack hold says `no_stock`.

## Not this plan

- Hiding rows from the default date window except existing noise / `is_test` defaults
- A second approval system beside the bell / `brain-safe-act` / dismiss paths
- Auto-ending a listing
- Parcel spend, supplier orders, or gate raises without Approve
- Guessing Unbranded brand, inventing a cheaper cost, or listing do-not-list / IP / frozen / backorder / 0-stock SKUs
- New Edge function, new eBay OAuth scopes, customer email or push
- Plan 59 campaigns, Amazon/TikTok/Walmart pods, specialist bots
- Enabling RLS on the 2026-12-16 backup tables (separate ops note)
- Changing Performance-tab Approve rules except shared helpers this plan must keep compatible

## Locked decisions

| Topic | Decision | Date |
|---|---|---|
| Surface | `pages/admin/brain.html#activity`, `js/admin/brain/activity.js`, `activityCopy.js`. Performance may import shared choice helpers; do not rewrite plan 57 layout. | 2026-12-16 |
| Default feed | Last 7 days, hide noise and test, show every remaining kind. Filters: existing Type/Department/Status/Source/SKU/date plus Needs me, Happened, Blocked, Notes. Keep Needs attention. | 2026-12-16 |
| Buckets | Needs me = open Approve/Deny or Fix/Leave-off. Happened = writes, approvals, experiments, auto handoffs, status events. Blocked = remaining holds after autofill. Notes = hints, coupon/health/advisor leftovers that are not choices. | 2026-12-16 |
| Experiment rows | Recast occupancy decisions (`Experiment price/title/image/ads on …`) as happened experiment/write events. Status may stay `proposed` in SQL until the writer is fixed; copy and bucket must not say suggestion or “nothing to approve.” Prefer transitioning those decisions to `acted` when the trial starts. | 2026-12-16 |
| Auto levers | Revive handoff, price/ads/Best Offer/site price optimize, listing text, photos, qty lower, plan 48 qty raise, multi-buy, site fire sale, listing create after ready inputs, ads pause at 0 qty. Activity shows the write. No Approve. | 2026-12-16 |
| Qty raise | Use plan 48 `sale_sync_raise` only. Never above sellable. Do-not-list and backorder refuse. Plan 30 Confirm raise stays for a person-started raise. Do not add a third raise writer. Phase 1 records whether 48 raises already run live. | 2026-12-16 |
| Ads at 0 | Pause promoted rate to 0 / off when sellable qty is 0. Restore the prior rate when sellable qty returns. Undo exists. Frozen-coin ad campaigns stay protected. | 2026-12-16 |
| Fire sale | Keep plan 58 auto fire sale. Stop candidate bells. Skip frozen coins KK-0067, KK-0069, Lucky Set, adult do-not-list coins, and any SKU with an active promo. | 2026-12-16 |
| Holds autofill | Fill eBay specifics from product fields, variant options, and the most common values on our live listings in the same category. Use product or variant weight when `> 0`. If weight is still missing, use the **heavier** weight among similar live SKUs in that category. Use parcel/cost records when present. If cost is still missing, use the **higher** landed cost among similar live SKUs. After any fill, price must still clear the plan 54 floor. Log every guess on Activity. Refuse do-not-list, IP, frozen coins, backorder, missing real photo, and 0 stock. | 2026-12-16 |
| Remaining holds | After autofill, Blocked rows show Fix (open the product field) and Leave off (dismiss + do not retry that SKU until inputs change or 14 days pass). No fake Approve-to-publish. | 2026-12-16 |
| Under $2 | Replace the shop-wide daily note with one proposed row per weak SKU. Choices: raise price inside caps/floor, or cut ads. Approve applies through existing price/ads confirm or auto path named in phase 1. Deny snoozes that SKU. | 2026-12-16 |
| Season tilt | One Approve/Deny per open season tilt. Approve applies that season’s title/bundle tilt through existing plan 49 / 15 / 53 paths, never a new writer. Deny snoozes that season lever 14 days. Calendar save rows are Justin happened events. | 2026-12-16 |
| Propose-end | Approve ends through the existing revive propose-end confirm path. Deny leaves the listing up and snoozes 14 days. Never auto-end. | 2026-12-16 |
| Restock | “Nothing fillable” is Happened. Unreceived parcel: Receive opens Parcel Planner / existing receive path; Deny snoozes. Fillable parcel list: Approve/Deny before spend. | 2026-12-16 |
| Advisor | Split digest suggestions into per-item rows. If an item already has an act path, Approve runs it. If not, Approve marks accepted and deep-links to the owning page. Gate raises never auto-apply. Deny snoozes that item key 14 days. | 2026-12-16 |
| Deny learn | Store snooze key `sku|lever` or season/advisor item key, `until = now + 14 days`. Same issue may return after expiry if the numbers still say so. | 2026-12-16 |
| Batch | Checkboxes on Needs me rows. Batch Approve/Deny only when every selected row shares one lever and one confirm family. Mixed selection disables batch. | 2026-12-16 |
| One live row | Dedupe on `issue_key` (no date). A later day updates `ts`, title, detail, and metrics on the same live decision/bell. Expand shows prior values. | 2026-12-16 |
| Writers to quiet | Stop daily Pulse suggestion bells for revive-quiet, fire-sale candidate, qty mismatch, shop-wide multi-buy rate, shop-wide under-$2, and coupon counts as proposals. Keep one status/happened row where the lock says so. | 2026-12-16 |
| Schema | Prefer extending `v_brain_activity` with `bucket` and `issue_key` if cheap. Snooze table `brain_choice_snoozes` if no existing store fits. Migration prefix `20270250*` after phase 1 confirms free. `20270249*` stays reserved for plan 62 if unused. `security_invoker`, revoke PUBLIC/anon, GRANT admin/service_role. | 2026-12-16 |
| Function cap | No new Edge function. Pulse, safe-act, and sale-sync stay the hosts. | 2026-12-16 |
| Never auto | End listing, supplier switch, parcel spend, gate raise, do-not-list, frozen coins, backorder, customer email/push. | 2026-12-16 |
| Parallel | Up to 3 chats when PHASES Parallel allows. Shared Activity, pulse, safe-act, listing-create, and bundle files are `solo`. | 2026-12-16 |

## Parallel chats

```text
OK:   Same Parallel letter, Depends met, different primary files (up to 3 chats)
NOT:  solo + anything; activity.js + activityCopy.js together; pulse + safe-act together; fourth chat
```

## How to execute

1. Promoted 2026-12-16 on Justin's request to do plan 63. Trimmed 16 -> 6 phases (map in PHASES.md).
2. Smojo: `"complete plan 63-activity-choices"`.
3. Slug: `Do KK brain/activity-choices phase N`.
4. Close: Done on README + brain index + top index + roadmap.

## Open owner questions

| Question | Default if shrug |
|---|---|
| Promote when? | After current Active work; Justin says go. |
| Similar-SKU match for guesses? | Same internal `category_id`, live listing, not do-not-list. Need at least 2 peers; else leave the hold. |
| Under-$2 apply path? | Existing `ebay_price_act` / ads confirm if auto flags refuse; otherwise plan 54 auto apply after Approve. Phase 1 names the live path. |
