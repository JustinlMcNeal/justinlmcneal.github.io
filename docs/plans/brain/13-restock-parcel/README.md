# KK Brain — restock and parcel proposal

**Goal:** Turn 30-day sell-through (90-day backup) into one parcel order-list proposal on the admin bell, using the Parcel Planner shipping math, and never place an order.

**Done when:** A live bell item (theme `restock`) lists products, variants, qty, landed cost, and expected profit; physical and charged weight are each at or under 8.5 kg; cash is at or under both $500 and half of last-30-day Orders profit; about $50 is reserved as empty trial slots; a decision row exists; no supplier, eBay, Amazon, or TikTok call was made. Every earlier PHASES row is Done.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 8, 9

Gated = owner go, run by Auto. Phases 1-7 write docs, SQL, and code files only. Phases 8-9 apply the SQL and deploy the existing pulse function, then post one bell item.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../01-foundation/FUTURE.md`](../01-foundation/FUTURE.md) · [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) · [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · [`../06-sku-score/`](../06-sku-score/)

## Why

Flat "qty under 10" treats a fast seller and a dead SKU the same. The shop already fits inbound freight in `js/admin/parcelImports/utils/parcelPlanMath.js`. This plan fills a parcel from velocity and that math, then asks Justin. It does not check out.

## Not this plan

- Placing a Baestao / 1688 / Alibaba order, or any spend.
- Trial-SKU sourcing (plan 19). This plan only reserves the dollar slot.
- Baestao MCP.
- eBay qty writes, listing edits, ads, or ending listings.
- A second profit number. Last-30-day cash cap reads Orders-page profit (`v_order_summary_plus.profit_cents`).
- A new edge function. Extend the pulse sensors the daily job already runs.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plan 06 Done (scores). Decision log from plan 05. |
| Signal | 30-day velocity primary, 90-day secondary when 30-day units are 0. Not flat qty &lt; 10. |
| Stock | Admin sellable qty via `get_channel_sync_available_qty`. Not raw `product_variants.stock`. |
| Virtual bundles | Do not order a live virtual parent (`inventory_bundle_rules.rule_type = 'virtual_bundle'`). Order components. |
| Do-not-list | `products.ebay_do_not_list = true` stays off the generated list. |
| Math | `fixedCny + perKgCny * chargedKg`, `chargedKg = rawGrams * volumeFactor / 1000`. Fallbacks ¥300 + ¥55/kg and 1.25x, from `parcelPlanMath.js`. |
| Hard cap | Refuse a proposal whose physical grams or charged grams exceed 8500. Drop weakest lines until it fits. A single unit over 8.5 kg is excluded with a reason. |
| Soft cap | Min of $500 and 50% of trailing 30-day Orders profit. Missing or negative profit => cap $0 and an empty proposal. |
| Trials | Reserve ~$50 inside the cap for 2-4 empty slots. Plan 19 fills them. |
| Season | Inside a holiday window, ~25% of proposal value is themed (owner band is 25-50%). Lead time ~5 weeks. |
| Fill | Best expected profit per charged gram, while profit stays positive. Do not stop at the cheapest tiny box. |
| Output | One bell item. `proposeOnly: true`. Payload holds the lines. Act button opens Parcel Planner. No Order button. |
| Schedule | No new cron. The existing pulse run is enough. Class: **light** (deterministic formula). |
| Kill switch | A proposal is not a marketplace act. Still write a decision row (`lever` `restock_parcel`, status `proposed`, `usage_class` `light`). |
| Function cap | Auto hit a 402 on 2026-12-05. Do not add a function. `config.toml` already has `brain-ebay-pulse` (`verify_jwt = false`). |

## Constraints

- Current helper `parcel_planner_restock_suggestions` (migration `20261115_parcel_plan_items.sql`) uses a 90-day window, raw stock, and `line_items_raw.product_id` joined to `products.code`. Leave that function in place. Add a new function. Do not point the old planner at a broken signature.
- Bell inserts are service-role only (`20261116_brain_notifications.sql`). The sensor writes the row. The browser does not.
- `buildNotificationRows` today copies only `source`, `item_id`, `propose_only`, and `generated_at` into `payload`. The order list will not show until that copy includes the proposal lines.
- Theme must not be `stock_sync`. That theme gets a qty Confirm button in `js/shared/adminNav.js`.
- Authenticated users cannot INSERT `brain_notifications`.
- Plan 05's `_shared/brainLog.ts` and plan 06's `brain_sku_scores` are not in the tree yet (checked 2026-12-05). Phase 1 re-checks. Later phases use the real files and stop if they are missing. Do not invent those tables here.
- Orders profit can under-count if a query takes the latest 500 orders with no date filter (`PROFIT-SOT.md`). The profit query must filter the last 30 days. Phase 1 names the date column on `v_order_summary` / `v_order_summary_plus`.
- Backorder / hack-order is site behavior when stock is 0 (`js/shared/kkAvailableStock.js`). No `products.backorder` column was found in this pass. Phase 1 confirms. Until a real flag exists, do not invent one; the proposal stays review-only, which it already is.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| How themed is a holiday parcel, and which holidays? | 25% of proposal value, ~5 weeks ahead. Holidays: Christmas, Valentine's, July 4th. |
| Which SKUs count as themed? | No season column confirmed. Nov-Feb may fill the 25% with beanies already named in `docs/plans/ebay/01-bundles` (KK-0001, KK-0016, KK-0017, KK-0022, KK-0035). Valentine's and July 4th stay empty slots Justin fills. |
| Put do-not-list SKUs (site coins, TJ bag) on the generated list? | No. Add those by hand in Parcel Planner if the site needs them. |
| Last-30-day Orders profit missing or negative? | Soft cap $0. Empty proposal. No order. |

## Shared files

Touches `supabase/functions/_shared/brainPulseSensors.ts` and `supabase/functions/_shared/brainPulseUtils.ts` (phase 5, solo). Does not edit `brain-ebay-pulse/index.ts`, `js/shared/adminNav.js`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`. Deploy still redeploys `brain-ebay-pulse` because it imports the sensors. Do not run this beside another plan that is editing those two shared files.

## Parallel chats

```text
OK:   phases 3 and 4 together after phase 2 (SQL file vs parcelProposal.ts)
NOT:  phase 5 with anything (shared pulse files); this plan beside another editor of brainPulseSensors.ts or brainPulseUtils.ts
```

Safe beside plan 14 or plan 15 (those edit `brain-safe-act` and the bell, not the pulse files). Not beside both if those two are already sharing `brain-safe-act`.

## How to execute

1. One phase per chat. Phrase: `Do KK brain/restock-parcel phase N`.
2. Workers stop at the Exit. They do not apply, deploy, spend, or call a marketplace.
3. Phases 8 and 9 wait for Justin's go and run in Auto.
4. Close (phase 10) sets Status Done here, in `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`.
