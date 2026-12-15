# KK Brain — autonomous revive, qty fix, multi-buy and one promo source

**Goal:** The crew runs eBay and karrykraze.com on its own, and every automatic choice is backed by data. Revive hands work to the existing optimizers with no proposal step (proposing an end stays a proposal). eBay qty above sellable qty is lowered automatically. Eligible listings get eBay volume pricing (multi-buy) when the math clears the plan 54 floor. The two site promo paths are audited and merged into one source of truth, and fire sales become automatic with a hard cap. Every automatic action shows on the plan 56 Activity tab with a plain-English reason.

**Done when:** revive steps run through plans 49/51/53/54 without a proposal row, propose-end is still a proposal, caps / seasonal hold / frozen coins / DO-NOT-LIST / backorder exclusions still hold, and each SKU has at most one live revive bell item; eBay qty > sellable is lowered (never raised) through the plan 48 path with undo; multi-buy is on every eligible listing within the nightly cap, floor-checked, logged with undo; the promo audit names both code paths, tables and overlap, Justin has chosen the merge (gated), fire sales run automatically within the cap and triggers, and the manual promo page still works (or is retired per Justin); Activity shows each automatic action with its reason; `EVIDENCE.md` records dry runs and live proofs; indexes Done.

**Status:** Active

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

Empty until promote.