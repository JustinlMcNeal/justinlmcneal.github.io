# KK Brain — analytics views

**Goal:** Give sensors, scores, and the Brain page one cheap SQL layer for per-SKU velocity, profit per unit, listing-health inputs, stock and days-of-cover, and ad spend versus contribution, then point the sensors at it behind a flag that stays off until a live compare matches.

**Done when:** Five security-invoker views exist and anon cannot select them; `brainPulseSensors.ts` can read them when the flag is on and still uses today's queries when it is off; a live EXPLAIN and an old-vs-new compare are in `EVIDENCE.md`; indexes exist only where that timing showed a win; the flag is on only after the compare diff is zero; no new edge function was added.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 11, 12, 14
**Auto-run-gated:** on

Gated phases apply SQL, deploy `brain-ebay-pulse`, run EXPLAIN on live, or flip the flag. Workers write files only. Smojo runs 11, 12, and 14 under the standing go (2026-12-07).

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · sensors [`../../../supabase/functions/_shared/brainPulseSensors.ts`](../../../supabase/functions/_shared/brainPulseSensors.ts) · score rules [`../06-sku-score/README.md`](../06-sku-score/README.md) · nightly job [`../../../scripts/supabase/brain-notifications-cron.sql`](../../../scripts/supabase/brain-notifications-cron.sql) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md)

## Why

Each sensor queries its own tables on every pulse run: `sensorStockSync` and `sensorAds` use `v_inventory_channel_sync_candidates` and `products`; `sensorVelocity`, `sensorMultiBuy`, `sensorSoftProfit`, and `sensorRevive` use `v_ebay_product_recent_sales`; listing health scans `products` plus `product_gallery_images`. The 7 AM job `brain-notifications-build-7am-et` calls `brain-ebay-pulse` `mode:"store"`. A small view set is the shared read. Settled profit is single-SKU (`COUNT(DISTINCT product_code) = 1`) with `finance_status` `complete` or `estimated_no_ad_fee`. Drop `line_items_raw.product_id IS NULL` via the `orders_raw` session bridge.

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
| Views | `v_brain_sku_velocity` (units 30d/90d, last_sold_at), `v_brain_sku_profit_unit` (single-SKU, `complete` or `estimated_no_ad_fee`), `v_brain_listing_health`, `v_brain_sku_cover` (sellable via `get_channel_sync_available_qty`, 30d primary, 90d only when 30d units are 0), `v_brain_sku_ads` (rate, sellable, attributed ad cents on single-SKU orders, unattributed remainder not smeared onto SKUs). |
| Do-not-list | Fail closed unless `ebay_do_not_list` is exactly false. Cover skips live virtual parents (`inventory_bundle_rules.rule_type = 'virtual_bundle'`). |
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

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/26-analytics-views-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270213`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- Settled profit in `v_brain_sku_profit_unit` is `finance_status` `complete` or `estimated_no_ad_fee`, single-SKU (`COUNT(DISTINCT product_code) = 1`). Drop null `line_items_raw.product_id` via the `orders_raw` session bridge. Multi-line profit stays null. Do not prorate.
- Sum stock from `v_inventory_channel_sync_candidates` by `product_id`. There is no code column. Cover skips `rule_type = 'virtual_bundle'` parents.
- Listing age on `v_brain_listing_health` is `GREATEST(products.created_at, MIN(ebay_listing_inventory_cache.created_at))`, fallback `products.created_at`.
- Fail closed unless `ebay_do_not_list` is exactly false. Views: `security_invoker = true`, revoke PUBLIC and anon.
- Mode `analytics_compare` branches before `runAllSensors`, writes one decision, and inserts zero bells. The flag stays off until the diff is zero. Reserved prefixes `20270213` plus letter suffixes. Keep `preview`, `send`, and `store`.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/analytics-views`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. Gated phases run under **Auto-run-gated:** on — owner standing go 2026-12-07. Smojo uses the local CLI in that PROMPTS block. No marketplace write, no spend, no customer email or push, and no push to main.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## ENDGAME notes

The map says plan 26's gate is "apply". Deploy of `brain-ebay-pulse` is also required because the sensors ship inside that function, and the live EXPLAIN is gated per the corrections section. Plan 13 builds its own cover function; this plan does not delete it. ENDGAME's phase-count paragraph still stops at plan 24. Plan 24 is not the final close.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [../INSPIRATION.md#26-analytics-views](../INSPIRATION.md#26-analytics-views). Sources: [../inspiration/](../inspiration/).
