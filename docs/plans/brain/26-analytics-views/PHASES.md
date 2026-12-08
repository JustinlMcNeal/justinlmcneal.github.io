# KK Brain analytics views — phases

**One phase per job.** Auto-chain is off until this plan is promoted. Gated phases 11, 12, 14 are run by Auto with Justin's go. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Workers write docs, code, and SQL files only. They never apply, deploy, or call a marketplace.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Require plans 05 and 06 Done. Mark indexes Active. Read brainPulseSensors.ts (all seven sensors), v_ebay_product_recent_sales columns, v_ebay_order_profit, v_inventory_channel_sync_candidates, get_channel_sync_available_qty, inventory_bundle_rules, and brain-notifications-cron.sql. Record whether brain_settings and brain_sku_scores exist. Count function entry files. On promote set Auto-chain on and leave Auto-run-gated unchanged. | README Phase 1 findings name each sensor source and the function count; indexes Active; phase 1 Done | Change sensors; apply SQL; call eBay |
| 2 | Baseline query file | Not started | 1 | P | Write COST.md with the current sensor SELECT shapes and an EXPLAIN template for each. Do not run them. Class the nightly job light. | COST.md lists the seven sensors and is not executed; phase 2 Done | Run EXPLAIN on live; add an index |
| 3 | Velocity view | Not started | 2 | D | One migration: v_brain_sku_velocity from v_ebay_product_recent_sales. Columns product_code, units_30d, units_90d, last_sold_at. security_invoker. Revoke anon and public. Grant SELECT to authenticated and service_role. | File exists; no anon grant; phase 3 Done | Apply it; include do-not-list SKUs as ranked rows |
| 4 | Profit-per-unit view | Not started | 2 | D | One migration: v_brain_sku_profit_unit. Profit only when finance_status is complete or estimated_no_ad_fee and COUNT(DISTINCT product_code) = 1. Drop line_items_raw.product_id IS NULL via the orders_raw session bridge. Multi-line orders contribute units_30d_multiline and a null profit. Same grants. | File exists; multi-line profit is null; phase 4 Done | Apply it; prorate an order across SKUs; invent a Stripe fee |
| 5 | Listing-health view | Not started | 2 | D | One migration: v_brain_listing_health. Active eBay rows with ebay_do_not_list exactly false. Listing age is GREATEST(products.created_at, MIN(ebay_listing_inventory_cache.created_at)), fallback products.created_at. Image present or not (primary, catalog, or active gallery), and name length. Same grants. | File exists; do-not-list rows are absent; phase 5 Done | Apply it; call the eBay Analytics API |
| 6 | Stock and cover view | Not started | 2 | D | One migration: v_brain_sku_cover. Sellable summed by product_id from v_inventory_channel_sync_candidates (no code column) through get_channel_sync_available_qty. Days of cover from units_30d, else units_90d when 30d is 0. Skip ebay_do_not_list and live virtual parents. If brain_restock_cover already exists, add a comment that it may stay. Same grants. | File exists; the old planner function is untouched; phase 6 Done | Apply it; drop plan 13's function; order inventory |
| 7 | Ads versus contribution view | Not started | 2, 4 | D | One migration: v_brain_sku_ads. ebay_ad_rate_pct, sellable, trailing 30d attributed NON_SALE_CHARGE cents for single-SKU orders only, and one remainder row for charges that do not map to a single SKU. Same grants. | File exists; the remainder is not smeared; phase 7 Done | Apply it; change an ad rate; call ebay-manage-ads |
| 8 | Compare helper | Not started | 3, 4, 5, 6, 7 | F | Pure module or source-scan self-test (no Deno, no node: import). Add _shared/brainAnalyticsCompare.ts. It runs the old sensor reads and the view reads and returns count diffs. No inserts. No network except Supabase. | node scripts/brain/26-analytics-views-p8-selftest.mjs exits 0; phase 8 Done | Deploy; edit brainPulseSensors.ts; write a bell row |
| 9 | Sensor flag refactor | Not started | 8 | solo | Pure module or source-scan self-test (no Deno, no node: import). In brainPulseSensors.ts only, branch all seven sensors. Default off (old queries). If brain_settings.act_type_enabled analytics_views is true, read the views. If settings are unreadable, keep the old queries. Do not edit brain-ebay-pulse. | node scripts/brain/26-analytics-views-p9-selftest.mjs exits 0; the flag default is off; phase 9 Done | Deploy; turn the flag on; edit adminNav.js |
| 10 | Compare mode | Not started | 8, 9 | solo | Pure module or source-scan self-test (no Deno, no node: import). On brain-ebay-pulse add mode analytics_compare (admin JWT or x-cron-secret). Return the helper's diffs. Write one decision via brainLog.ts (lever analytics_compare, usage_class light) and insert nothing else. | node scripts/brain/26-analytics-views-p10-selftest.mjs exits 0; phase 10 Done | Deploy; flip the flag; call eBay |
| 11 | Apply and deploy (GATED: owner go) | Not started | 9, 10 | solo | Auto applies the five view migrations and deploys brain-ebay-pulse. Confirm the function count did not rise. Unauthenticated POST returns 401. Flag stays off. | Views live; deploy done; 401 recorded; phase 11 Done | Run EXPLAIN; turn the flag on; call a marketplace |
| 12 | Live EXPLAIN and compare (GATED: owner go) | Not started | 2, 11 | solo | Auto runs the COST.md EXPLAIN templates and one analytics_compare call. Write timings and diffs to EVIDENCE.md. Do not turn the flag on. If a diff is nonzero, leave the phase Not started and name the sensor. | EVIDENCE.md has seven timings and a zero diff, or the phase stays Not started; phase 12 Done | Add an index in this phase; spend; scrape |
| 13 | Index file from evidence | Not started | 12 | D | If EVIDENCE names a seq scan that is slower than the old query, add one migration with only those indexes, or one cache table with act-log RLS refreshed from mode store. If nothing qualifies, write the migration as comments that create nothing and say NONE. | The file exists and matches EVIDENCE; phase 13 Done | Apply it; index a column the evidence did not name |
| 14 | Apply indexes and flag (GATED: owner go) | Not started | 12, 13 | solo | Auto applies phase 13. If the file says NONE, record that and skip. Set act_type_enabled analytics_views true only when phase 12's diff is zero, and write a decision row. If the diff is not zero, do not flip the flag and leave the phase Not started. | Flag is true only after a zero diff; indexes match the file; phase 14 Done | Flip the flag on a nonzero diff; call eBay |
| 15 | Ops runbook | Not started | 14 | X | Write RUNBOOK.md: where the views live, how to read the flag, what a nonzero compare means, and that the 7 AM job stays the only schedule. Link EVIDENCE.md. | RUNBOOK.md exists and is linked; phase 15 Done | Deploy; change the flag |
| 16 | Indexes + plan close (solo) | Not started | 15 | solo | Confirm phases 1-15 are Done. Set Status Done (date) in this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four statuses are Done (date); phase 16 Done | Mark Done with the flag still off after a zero diff; start another plan |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 3 velocity | Phase 4 profit unit | Phase 5 listing health |
| Phase 6 cover | Phase 7 ads | (wait) phase 8 after 3-7 |

**Solo:** 1, 9, 10, 11, 12, 14, 16

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
