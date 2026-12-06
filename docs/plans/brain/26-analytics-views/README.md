# KK Brain — analytics views

**Goal:** Give sensors, scores, and the Brain page one cheap SQL layer for per-SKU velocity, profit per unit, listing-health inputs, stock and days-of-cover, and ad spend versus contribution, then point the sensors at it behind a flag that stays off until a live compare matches.

**Done when:** Five security-invoker views exist and anon cannot select them; `brainPulseSensors.ts` can read them when the flag is on and still uses today's queries when it is off; a live EXPLAIN and an old-vs-new compare are in `EVIDENCE.md`; indexes exist only where that timing showed a win; the flag is on only after the compare diff is zero; no new edge function was added.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 11, 12, 14

Gated phases apply SQL, deploy `brain-ebay-pulse`, run EXPLAIN on live, or flip the flag. Workers write files only. Auto runs 11, 12, and 14 with Justin's go.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · sensors [`../../../supabase/functions/_shared/brainPulseSensors.ts`](../../../supabase/functions/_shared/brainPulseSensors.ts) · score rules [`../06-sku-score/README.md`](../06-sku-score/README.md) · nightly job [`../../../scripts/supabase/brain-notifications-cron.sql`](../../../scripts/supabase/brain-notifications-cron.sql) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md)

## Why

Each sensor queries its own tables on every pulse run: `sensorStockSync` and `sensorAds` use `v_inventory_channel_sync_candidates` and `products`; `sensorVelocity`, `sensorMultiBuy`, `sensorSoftProfit`, and `sensorRevive` use `v_ebay_product_recent_sales`; listing health scans `products` plus `product_gallery_images`. The 7 AM job `brain-notifications-build-7am-et` calls `brain-ebay-pulse` `mode:"store"`. A small view set is the shared read. Plan 06's profit rule stays: single-line, `finance_status = complete` only.

## Not this plan

- A new profit SOT (plan 25) or a change to `v_order_summary_plus`.
- A new edge function, a new cron, or a materialized table unless phase 12 proves the view is slower than the old query.
- Marketplace writes, ads changes, or ending listings.
- Dropping plan 13's `brain_restock_cover()` if that function already exists. This view is the shared read. The function may stay.
- Editing `ebay-manage-listing`, `ebay-manage-ads`, or `js/shared/adminNav.js`.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 05 and 06 Done. Phase 1 stops if `brain_sku_scores` or `brainLog.ts` is missing. |
| Views | `v_brain_sku_velocity` (units 30d/90d, last_sold_at), `v_brain_sku_profit_unit` (single-line complete only), `v_brain_listing_health`, `v_brain_sku_cover` (sellable via `get_channel_sync_available_qty`, 30d primary, 90d only when 30d units are 0), `v_brain_sku_ads` (rate, sellable, attributed ad cents on single-SKU orders, unattributed remainder not smeared onto SKUs). |
| Do-not-list | Marketplace rows skip `ebay_do_not_list = true`. Cover skips live virtual parents (`inventory_bundle_rules.rule_type = 'virtual_bundle'`). |
| Flag | Code default off. If `brain_settings.act_type_enabled` exists, key `analytics_views` stays false until phase 14. Unreadable settings keep the old queries (a read path must not go dark). |
| Compare | Mode `analytics_compare` on `brain-ebay-pulse` returns counts only. It writes a decision row and does not write listings. |
| Refresh | No new cron. If a cache table is justified, the existing store mode refreshes it. Class light. |
| Indexes | Only columns named in phase 12's timing. No speculative indexes. |
| RLS | Views are security invoker. Revoke anon and public. Grant SELECT to authenticated and service_role. A cache table, if created, copies `20261117_brain_act_log.sql` (admin read via `COALESCE(public.is_admin(), false)`, service role all, authenticated SELECT only). |
| Phone | No new approval UI. Sensor output still lands in the existing bell, which Justin already reads on the PWA. |

## Constraints

- Workers never apply, deploy, run EXPLAIN on live, or call a marketplace.
- Do not run beside plan 25 or 27 while `brain-ebay-pulse` is being edited. Do not run beside plan 13 while `brainPulseSensors.ts` is being edited.
- Ban risk: first-party tables only. No eBay page scrape. No Analytics API call in this plan.
- The flag flip is not a marketplace act. It still gets a decision row.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Turn the flag on after a clean compare? | Yes, in gated phase 14, and only when the diff is zero. |
| Materialize the views? | No, unless phase 12 shows the view slower than the old sensor query. Then one cache table refreshed by mode store. |
| Which sensors switch? | All seven: stock, multi-buy, listing health, ads, soft profit, revive, velocity. Revive uses `last_sold_at` from the velocity view. |

## Shared files

Edits `supabase/functions/_shared/brainPulseSensors.ts` and `supabase/functions/brain-ebay-pulse/index.ts`. Adds `supabase/functions/_shared/brainAnalyticsCompare.ts`. Does not edit `js/shared/adminNav.js`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   phases 3-7 (all D, one view file each) after phase 2, up to 3 at a time
NOT:  solo beside anything; this plan beside 25 or 27 on brain-ebay-pulse, or beside 13 on brainPulseSensors.ts
```

Up to 3 chats. See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## How to execute

1. Leave Auto-chain off until Justin promotes the plan.
2. `Do KK brain/analytics-views phase N` — one phase per chat, from [`PROMPTS.md`](PROMPTS.md).
3. Mark a PHASES row Done only when its Exit is true.
4. Phases 11, 12, and 14 wait for Justin's go and are run by Auto.
5. The close phase sets Status Done (date) here, in `docs/plans/README.md`, in `docs/plans/brain/README.md`, and on the roadmap row.

## ENDGAME notes

The map says plan 26's gate is "apply". Deploy of `brain-ebay-pulse` is also required because the sensors ship inside that function, and the live EXPLAIN is gated per the corrections section. Plan 13 builds its own cover function; this plan does not delete it. ENDGAME's phase-count paragraph still stops at plan 24. Plan 24 is not the final close.
