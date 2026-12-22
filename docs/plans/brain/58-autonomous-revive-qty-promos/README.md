# KK Brain — autonomous revive, qty fix, multi-buy and one promo source

**Goal:** The crew runs eBay and karrykraze.com on its own, and every automatic choice is backed by data. Revive hands work to the existing optimizers with no proposal step (proposing an end stays a proposal). eBay qty above sellable qty is lowered automatically. Eligible listings get eBay volume pricing (multi-buy) when the math clears the plan 54 floor. The two site promo paths are audited and merged into one source of truth, and fire sales become automatic with a hard cap. Every automatic action shows on the plan 56 Activity tab with a plain-English reason.

**Done when:** revive steps run through plans 49/51/53/54 without a proposal row, propose-end is still a proposal, caps / seasonal hold / frozen coins / DO-NOT-LIST / backorder exclusions still hold, and each SKU has at most one live revive bell item; eBay qty > sellable is lowered (never raised) through the plan 48 path with undo; multi-buy is on every eligible listing within the nightly cap, floor-checked, logged with undo; the promo audit names both code paths, tables and overlap, Justin has chosen the merge (gated), fire sales run automatically within the cap and triggers, and the manual promo page still works (or is retired per Justin); Activity shows each automatic action with its reason; `EVIDENCE.md` records dry runs and live proofs; indexes Done.

**Status:** Done

**Auto-chain:** on

**Gated phases:** 5 (promo merge + fire-sale automation; merge decided t197u), 6 (push + close)

**Auto-run-gated:** on

**Owner approval:** Justin approved full run 2026-12-14 (t197u): Auto-chain on, Auto-run-gated on, covers live eBay qty-lower, multi-buy volume pricing, revive levers and capped site fire sales per this README.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · revive [`../08-revive-workflow/`](../08-revive-workflow/) · revive relist [`../50-revive-relist/`](../50-revive-relist/) · text optimizer [`../49-listing-text-optimizer/`](../49-listing-text-optimizer/) · photo optimizer [`../51-listing-photo-optimizer/`](../51-listing-photo-optimizer/) · bundles [`../53-bundle-listing-create/`](../53-bundle-listing-create/) · price/ads/Best Offer [`../54-price-ads-offer-optimizer/`](../54-price-ads-offer-optimizer/) · qty sync [`../48-sale-channel-qty-sync/`](../48-sale-channel-qty-sync/) · site POD / fire sale [`../17-site-pod/`](../17-site-pod/) · Activity [`../56-brain-activity-log/`](../56-brain-activity-log/) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why (owner 2026-12-14, t195u)

Justin agreed revive should run on its own because it only hands off to the optimizers. He wants eBay qty mismatches fixed automatically and will recount stock himself. He wants multi-buy on every applicable listing with qty and math that clears. He suspects the plan 17 fire sale and the older admin promotions page are the same system in two places and wants an audit and one home. End state: eBay and the KK site run autonomously, with choices driven by collected data.

## Findings at draft (read-only, 2026-12-14)

- Revive bell: 59 open `theme = 'revive'` notifications, 15 distinct keys = 14 SKUs + the `revive-more` overflow row, 2026-12-06 to 2026-12-14. Dedupe keys include the date (`2026-12-11:revive-KK-0022`), so each daily pass opens a new row per SKU.
- Kill switch: `brain_settings.acts_enabled = true`; `streak_reset_at` 2026-12-09 10:03 PM ET. 40 `brain_act_log` rows since 2026-12-09, 18 in the last 24 h, last at 2026-12-14 8:56 PM ET. The open health bell "Brain kill switch tripped: acts paused" (2026-12-09 11:16 AM ET) is stale.
- Qty: 4 open `stock_sync` bell rows "eBay qty above sellable qty". `ebay_qty_lower` flag is true; `ebay_qty_raise` is false.
- Promos: both paths use the same `public.promotions` table. Plan 17 fire sale (`brainSiteActCore` `site_fire_sale_preview/confirm/undo`) inserts one product-scoped percentage row (default 20% / 14 days, code `FIRE-<SKU>-<date>-…`); 2 such rows exist (KK-0099, both inactive). The manual admin page `pages/admin/promotions.html` writes the same table (site-wide `scope_type = all`, category and product scopes, codes, SMS coupons ~2,700 rows). `v_home_active_promo` and `js/shared/promotions/promoDiscounts.js` read it. So it is one table with two writers, not two stores.
- Multi-buy: plan 15 `brainBundleAct` already has `get/create/update_volume_discount` with undo; coins KK-0067 and KK-0069 already carry buy 2+ save 10% (manual, 2026-12-10) and stay frozen.
- eBay active products: 30.

## Justin's decisions (2026-12-14, t197u)

| # | Topic | Decision |
|---|---|---|
| 1 | Multi-buy tier | No fixed default tier. The Brain picks the tier (buy 2 / buy 3+) and the % for each SKU from data: plan 33 market intel competitor volume pricing where available, margin room above the plan 54 floor per unit, sell-through, watchers and stock. Each SKU runs as a plan 45 experiment that gets kept, adjusted or dropped. |
| 2 | Multi-buy caps | No nightly cap. Only one active change per SKU at a time, so it never overlaps a revive or price lever on the same SKU. Hold back 20% of eligible SKUs as a control group with no multi-buy, to measure lift. |
| 3 | Fire sales | At most 2 active, 20% off for 14 days, only on products with 0 site sales in 30 days and plenty of stock, never stacked. Each tagged with a campaign field (nullable `campaign_id` or campaign tag) for the future plan 59. |
| 4 | Promo page | `promotions.html` stays the manual page. Brain fire sales write to the same `promotions` table tagged `FIRE-` and show read-only on that page. Phase 5 merge decision answered; no longer waiting on Justin. |
| 5 | Revive | Fully autonomous. Only propose-end stays a suggestion. |
| 6 | Stale alert | Dismiss the stale 2026-12-09 "Brain kill switch tripped: acts paused" bell item (`acts_enabled` is true). Phase 1. |

## Owner questions (answered 2026-12-14, see decisions above)

| # | Question | Default |
|---|---|---|
| 1 | Max multi-buy discount? | Buy 2 save 5%, buy 3+ save 10%; never let per-unit price after discount go under the plan 54 floor. |
| 2 | Multi-buy nightly cap? | 3 listings per night. |
| 3 | Fire-sale cap and trigger? | Max 2 active fire sales, 20% for 14 days, only when 30-day site sales are 0 and stock cover is high; never stack with another active promo on that product. |
| 4 | Which promo page to keep? | Keep `promotions.html` as the manual page; Brain fire sales write the same `promotions` table with a `FIRE-` marker; show Brain-made fire sales on that page read-only. |
| 5 | Revive: keep any proposal at all? | Only propose-end stays a proposal; every optimizer step runs automatically. |

## Locked decisions (draft)

| Topic | Decision |
|---|---|
| Revive | Steps call existing optimizers (49 text, 51 photo, 53 bundles, 54 price/ads/Best Offer) directly under their own flags and caps. Propose-end stays a proposal. Caps, seasonal hold (`v_brain_sku_in_season`), frozen coins (KK-0067, KK-0069, Lucky Set), DO-NOT-LIST and backorder exclusions unchanged. |
| Bell | Revive dedupe key per SKU without the date; a new pass updates the live row instead of opening another. Existing duplicates collapse to the newest per SKU (dismiss older, logged). |
| Qty | Lower only, to plan 48 sellable qty. Never raise without stock. Undo kept. Waits for Justin's recount before turning on if he asks. |
| Multi-buy | eBay volume pricing via plan 15 volume discount actions. Skip coins, DO-NOT-LIST, backorder, and multi-variation listings if eBay rejects them (clean skip reason). No nightly cap; one active change per SKU; 20% control holdback. Every change logged in `brain_act_log` with undo. |
| Promos | Merge decided (t197u): `promotions` is the source of truth. No promo rows deleted by the plan. |
| Activity | Every automatic action writes its existing act/decision rows so `v_brain_activity` shows it; `activityCopy.js` gives plain-English reasons. |
| Hard rules | DO-NOT-LIST, frozen coins, backorder off marketplaces, no customer email or push, no spend, never print `bots.json` or `.env`, SQL via `brain-exec-sql.mjs`, `x-cron-secret` for cron, push from temp worktree off `origin/main` no force, `products.html` and `listingDraft.js` off main. |
| Migration | Prefix `20270243` if a migration is needed (free on 2026-12-14). |

## Not this plan

- Ending listings automatically (propose-end stays a proposal).
- Raising eBay qty.
- Sending coupons or promos to customers by email, SMS or push.
- Changing coin promos.

## Shared files

`supabase/functions/_shared/brainRevive.ts`, `brainReviveCore.ts`, `brainBundleAct.ts`, `brainSiteActCore.ts`, `brain-ebay-pulse/index.ts`, `brain-safe-act/index.ts`, `js/admin/brain/activityCopy.js`, `pages/admin/promotions.html` (read / small marker only). Solo vs other editors of these files.

## How to execute

1. Leave Backlog until Justin promotes.
2. Slug: `Do KK brain/autonomous-revive-qty-promos phase N`, one phase per job.
3. Close: Done on README + brain index + top index + roadmap.

## Phase 1 findings

Recorded 2026-12-14 10:15 PM ET (read-only except the one bell dismiss).

- **Depends:** plans 08, 15, 17, 48, 49, 50, 51, 53, 54, 56 all Done. README, brain index, top index and roadmap show Active; Auto-chain on, Auto-run-gated on.
- **Migration prefix:** `20270243` free (latest is `20270242_v_brain_activity.sql`).
- **Kill switch:** `brain_settings.acts_enabled = true`. Stale health bell `2026-12-09:health-kill-switch-tripped` (id `033c2dd9…`) dismissed (`dismissed_at` set).
- **Revive bell:** 67 open `theme = 'revive'` rows across 24 distinct keys (SKUs + `revive-more`); all 67 carry a `propose` payload. Dedupe keys are dated (`2026-12-05:revive-KK-0001`), so each pass opens new rows. `brainRevive*.ts` has ~106 `propose` references to route in phase 2.
- **Qty (plan 48):** flags `ebay_qty_lower = true`, `ebay_qty_raise = false`. 12 open `stock_sync` rows "eBay qty above sellable qty" on 4 SKUs (KK-0002, KK-0006, KK-0010, KK-0059), incl. 2 KK-0002 SMOKE TEST rows. No `ebay_qty_lower` act rows in the last 7 days (only one `ebay_qty_raise` + undo, 2026-12-13). Flag referenced in `brainExperiment.ts` and `brainGovernor.ts`.
- **Multi-buy:** plan 15 volume discounts log as `ebay_bundle_discount` (5 rows, last 2026-12-09). Coins KK-0067 / KK-0069 keep their manual buy 2+ save 10% and stay frozen. Per-listing volume state is read live in phase 3.
- **Promos:** one table, two writers. `promotions` by scope: `all` 1,953 active + 887 inactive (manual page + SMS coupons), `product` 1 active manual + 2 inactive `FIRE-` (plan 17), `category` 1 active. `created_by` is null on 2,842 rows (only 1 distinct creator), so the writer must be inferred from the `FIRE-` code prefix; phase 5 adds the campaign tag.
- **Activity copy:** `activityCopy.js` covers revive (5 refs) but has no copy for `ebay_qty_lower`, `ebay_bundle_discount` / volume or `site_fire_sale`; add in phase 5.
- **Act log, last 7 days:** most recent automatic acts are `ebay_ads_optimize_auto` / `ebay_best_offer_optimize_auto` (2026-12-14 8:56 PM ET), `image_auto` and `ebay_listing_text_auto`.
## Phase 2 results

Recorded 2026-12-14 10:20 PM ET. Code only (no deploy, no push, no eBay writes; deploy is phase 6).

- **Revive autonomous:** steps route straight to the optimizers under their own `act_type_enabled` flags, caps, floor and plan 45 experiment slot: price/ads/Best Offer -> plan 54 `price_auto_apply`, title -> plan 49 `listing_auto`, images -> plan 51 `image_auto` (flag `image_optimize_ebay`), bundle -> queues one plan 53 `brain_bundle_pack_marks` team mark (flag `bundle_listing_auto`; `bundle_create_auto` decides/publishes). A routed step logs an `approved` decision (`auto_handoff`, `propose_only: false`) plus an info bell; no proposed decision. Optimizer flag off => step waits (`optimizer_off:<reason>`), writes nothing. `propose_end` stays a proposal (`action` bell). Do-not-list, backorder, frozen coins, season hold and the nightly cap are unchanged.
- **Bell:** one undated key per SKU (`revive-<SKU>`, same id as the pulse revive sensor; `revive-more` too). A revive pass upserts that row (re-opens + refreshes it) and dismisses any other open revive row for the SKU; the pulse store writes revive rows with the undated key.
- **Files:** `supabase/functions/_shared/brainReviveCore.ts`, `brainRevive.ts`, `brainPulseUtils.ts`, `supabase/functions/brain-ebay-pulse/index.ts`; new `scripts/brain/58-autonomous-revive-qty-promos-p2-selftest.mjs`, `scripts/brain/58-revive-p2-dry-run.mjs`, `scripts/supabase/brain-58-revive-bell-collapse.sql`. No migration.
- **Selftest:** `node scripts/brain/58-autonomous-revive-qty-promos-p2-selftest.mjs` -> 38 passed, 0 failed (exit 0). Regression: plan 50 selftest 46/0, brain-revive selftest 43/0.
- **Bell collapse (logged):** `brain-58-revive-bell-collapse.sql` via brain-exec-sql: 67 open revive rows -> **51 dismissed** (`dismissed_at` set, payload `collapsed_by: brain/58 phase 2`), 16 kept (newest per SKU, renamed to the undated key).
- **Dry run:** `node scripts/brain/58-revive-p2-dry-run.mjs` (`runRevivePass` dryRun, live data, all six optimizer flags on): scanned 27; 2 new steps routed (KK-0032 image -> plan51_image_auto, KK-0001 bundle -> plan53_bundle_mark) + 3 waiting slots handed off (KK-0039 image, KK-0014 price, KK-0008 image); over_cap 8 (cap 5 kept); blocked frozen_coin 3, out_of_stock 3, sold_90d 2, sold_30d 2, listing_too_new 7; proposals 0, propose_ends 0, rows_written 0, revive decisions 34 -> 34 (0 new proposal rows); open revive bells 16 on 16 keys, max 1 per SKU. DRY RUN OK.


## Phase 3 results

- **Date:** 2026-12-14 (ET). No eBay/Amazon write, no deploy, no migration, no commit/push, no prod DB write.
- **Files:** `supabase/functions/_shared/brainQtyMultiBuyCore.ts` (pure core: `planQtyLowers` lower-only, `isHoldback` deterministic 20% FNV bucket, `pickMultiBuy`, `unitFloor`, `volumeTiers`, `multiBuyActRecord`), `scripts/brain/58-autonomous-revive-qty-promos-p3-selftest.mjs`, `scripts/brain/58-qty-multibuy-p3-dry-run.mjs`.
- **Qty lower:** target = sellable only when eBay qty > sellable; a raise, unknown qty, do-not-list/unknown flag, backorder or non-lower sync action is never planned. It rides the existing `ebay_qty_lower` route (`update_qty` / `variation_update_qty`) with its undo. Hooking the pulse to call that confirm automatically ships with the phase 6 deploy.
- **Multi-buy:** pct starts from sell-through (fast 5, some 7, slow 8, slow + deep stock 10), lifts toward the plan 33 competitor median gap when we price above it, +1 for watchers with no sale (watchers not in the data yet), clamp 5-10, steps down until the per-unit price clears the plan 54 floor (profit >= $2 soft bar, single-unit label). Tier 3 only with sellable >= 6, sold_30d <= 1 and price <= $15. Skips: frozen coins, do-not-list, backorder, existing multi-buy, open experiment, open revive step, open price lever, stock < 2, unknown cost/price. Variation listings are tried; an eBay API rejection at apply time becomes `multi_variation_skip`. Applies via plan 15 `create/update_volume_discount` (`ebay_bundle_discount`, undo restores the prior tiers), each as a plan 45 experiment (lever `multi_buy`).
- **Selftests:** p3 34/34 pass. Regression: plan 48 94/94, plan 45 77/77, plan 58 p2 38/38. `15-bundles-engine-p6-selftest` shows 42 passed / 2 failed (text scans of `brain-safe-act/index.ts`, which carries someone else's uncommitted edits; I did not touch it or `brainBundleAct.ts`).
- **Dry run** (`node scripts/brain/58-qty-multibuy-p3-dry-run.mjs`, live read-only; act log 63 -> 63, experiments 50 -> 50): scanned 30 eBay-active products, 67 channel rows.
  - Qty lowers planned: **0** (no row has eBay qty > sellable among readable rows; 16 variation rows have no eBay qty cached and are left alone).
  - Multi-buy planned: **KK-0070** buy 2 / 10% ($19.99 -> $17.99, unit profit $4.89, sellable 11, sold_30d 0, no comp data); **KK-0023** buy 2 / 8% ($13.99 -> $12.87, unit profit $3.26, sellable 5, sold_30d 0, no comp data). Both are variation listings.
  - Control group (holdback): KK-0016B.
  - Skips (27): open_experiment 11, already_has_multi_buy 7, open_revive_step 3, frozen_coin 3 (KK-0067, KK-0069, KK-0067-0069B), stock_below_2 2, floor_no_room_at_5pct 1 (KK-0072).

## Phase 5 results

- **Date:** 2026-12-14 (ET), dry run 10:35 PM ET. Code only: no prod write to `promotions` / acts / decisions, no migration applied, no deploy, no eBay/Amazon write, no customer email/SMS/push, no commit/push.
- **Decision recorded (t197u):** `public.promotions` is the one source of truth. `pages/admin/promotions.html` stays the manual page. Brain fire sales write the same table tagged `FIRE-` (code prefix; plus `campaign_tag = 'brain_fire_sale'` and nullable `campaign_id` once migration 20270243 is applied) and show **read-only** on that page (badge "Brain fire sale · read-only", no Edit button; undo stays in the Brain). Nothing deleted.
- **Fire sales visible:** plan 17 `buildFireSalePromotion` now writes `requires_code = false` (FIRE- code kept as the tag), so the grid / cart apply the drop (AUDIT conflict 1). Undo (`site_fire_sale_undo`, FIRE- check) unchanged.
- **Automatic fire sales** (`runAutoFireSales`, hooked into pulse `evaluate` after revive, fail-open, `skip_fire_sale` / `include_test` skip): max **2** live Brain fire sales, **20% / 14 days**, product scope, site only; 0 site units in 30 days (`line_items_raw`, non-`ebay_api_`/`amazon_` sessions); stock >= 5 and >= 60 days cover at the 90-day all-channel rate; clears the ~$2 soft bar after 20%; never stacked (no other live auto promo at any scope and no live product-scoped promo covers it; site-wide SMS/VIP code coupons don't block); skips frozen coins, open experiments, and a Brain fire sale on the product in the last 60 days. Ranked most stock, then most profit left. Each writes one promotions row + one `brain_decisions` row (actor `site_pod`, approved -> acted, `policy_flags.site_act = site_fire_sale`, `auto: true`, `campaign_tag`, `campaign_id: null`), same shape as plan 17 so the existing undo works; decision failure switches the promo off (never deletes). Missing campaign columns => retried without them (FIRE- code is the tag). **Writes only when `acts_enabled`, `act_type_enabled.site_fire_sale` AND `act_type_enabled.site_fire_sale_auto` are true** (fail closed; `site_fire_sale_auto` is unset today, phase 6 turns it on with the deploy).
- **Activity copy:** `activityCopy.js` `autoKind` / `autoReason` (plain-English why) for revive handoffs (`auto_handoff` / "handed to planNN_…"), `ebay_qty_lower`, multi-buy (`ebay_bundle_discount` / volume / lever `multi_buy`) and `site_fire_sale`; summary carries the reason, `describe().reason` added, titles "Revive step handed to an optimizer for …" / "Started|Ended a site fire sale on …". File 487 lines.
- **Files:** new `supabase/functions/_shared/brainFireSaleAutoCore.ts`, `supabase/migrations/20270243_promotions_campaign_tag.sql` (not applied; phase 6), `scripts/brain/58-autonomous-revive-qty-promos-p5-selftest.mjs`, `scripts/brain/58-fire-sale-p5-dry-run.mjs`; edited `supabase/functions/_shared/brainSiteActCore.ts` (+2 lines), `supabase/functions/brain-ebay-pulse/index.ts` (+12 lines), `js/admin/brain/activityCopy.js`, `js/admin/promotions/renderTable.js`, `scripts/brain/56-brain-activity-log-selftest.mjs` (qty summary now starts "Qty 5 → 2. eBay showed 5…"). Backups in `kk6/_backup_58p5/`. `brain-safe-act/index.ts` and `brainBundleAct.ts` untouched.
- **Selftests:** p5 **24/24**. Regression: plan 58 p2 38/38, p3 34/34; plan 56 activity selftest pass, UI selftest pass; plan 17 p2 14/14, p5 17/17, p6 12/12, p3 7/8 and p7 20/22 — those 3 failures are pre-existing text scans (pulse `Mode` union / `sensorRevive` / `brain-safe-act changed` from other uncommitted edits; p7 fails the same with the pre-phase pulse file).
- **Dry run** (`node scripts/brain/58-fire-sale-p5-dry-run.mjs`, real loader + planner, `dryRun: true`): gate ok, auto flag off (so a live run writes nothing until phase 6). Scanned 76 active products; 0 live Brain fire sales, 2 slots. **Would fire:** **KK-0070** (stock 11, 0 site / 1 all-channel sale in 90d, ~$14.65 left per sale) and **KK-0072** (stock 11, ~$7.20 left). Over cap (eligible next): KK-0016, KK-0043, KK-1012, KK-0034, KK-0017, KK-0013, KK-0058, KK-0042, KK-0020, KK-0023. Skips: stock_below_min 48, open_experiment 5 (KK-0059, KK-0071, KK_0066, KK-0002, KK-0073), profit_unknown 5 (KK-1032, KK-1031, KK-0030, KK-0057, KK-0045 — no unit_cost), soft_bar_not_cleared 3 (KK-1047, KK-0018, KK-0019), frozen_coin 2, fire_sale_cooldown 1 (KK-0099, plan 17 smoke today). No candidate had another live promo. Counts unchanged: promotions 2,844 -> 2,844, brain_act_log 63 -> 63, brain_decisions 276 -> 276. DRY RUN OK. Note: KK-0070 is also the p3 eBay multi-buy pick; once that experiment opens, the fire-sale planner skips it (open_experiment) and the next eligible SKU takes the slot.
- **Phase 6 to-do:** apply 20270243 (adds nullable columns, tags the existing FIRE- rows); deploy `brain-ebay-pulse`; set `act_type_enabled.site_fire_sale_auto = true`; prove one evaluate run (or dry run) shows `fire_sale_auto`.

## Phase 6 results

- **Date:** 2026-12-14 (ET). Details in [`EVIDENCE.md`](EVIDENCE.md).
- Migration `20270243` applied (campaign_tag / campaign_id, 2 FIRE- rows tagged); `brain-ebay-pulse` deployed; `site_fire_sale_auto` on.
- **Live multi-buy:** KK-0070 buy 2 save 10%, eBay promotion `1616584814407@EBAY_US` RUNNING, act log + plan 45 experiment, shows on Activity.
- **Qty lower:** no eBay qty above sellable right now, so there was nothing to lower (no write). The route is unchanged.
- **Fire sales:** dry run after deploy shows KK-0072 + KK-0016 would fire (cap 2). The next live evaluate starts them.
- **Follow-up:** the multi-buy planner should skip listings already in a group ORDER_DISCOUNT (KK-0023 is in the charms buy 2+ group).
- Scoped push from a temp worktree off `origin/main`. Plan Done.

## Note — plan 70 (2026-12-21)

Multi-buy from this plan is now **store hygiene**, not a plan 45 experiment ([plan 70](../70-smart-ctr-and-nonblocking-multibuy/README.md), Pillar 3). `runQtyMultiBuyAuto` writes no `brain_experiments` row, drops the 20% holdback, needs no diagnosis lever, and waits only on an open price / Best Offer / ads experiment. Logged as `ebay_bundle_discount`, lever `multi_buy`, `hygiene: true`, source `multi_buy_hygiene`. The open KK-0070 and KK-0029 `multi_buy` experiments were cancelled 2026-12-21 (`plan70_hygiene`); both promotions stay RUNNING. Qty lower and fire sales are unchanged. Ops: [`docs/ops/listing-ctr-benchmark.md`](../../../ops/listing-ctr-benchmark.md).
