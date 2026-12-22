# Plan 71 eBay market comps — EVIDENCE

## Phase 6 — Diagnosis wiring + prove (2026-12-21, read-only)

Dry run on 2026-12-21 (ET) with rules v3 (was 2). Sources were read through the same queries as `supabaseDiagnosisIo` inside a Postgres transaction with `transaction_read_only = on`, then `runListingDiagnose({ dryRun: true })` ran twice in memory: **before** = market sources removed (`market_comps: []`), **after** = live `v_brain_market_comps_context` + `brain_market_comps_config`. The writer throws if called. No deploy, no migration, no third-party or eBay call.

### Market data status

- `brain_market_active_snapshots` rows: **0**; `brain_market_sold_cache` rows: **0**; `brain_market_provider_calls` rows: **0**; `v_brain_market_comps_context` rows: **0**.
- The tables and view exist, but the collector (`market_comps` mode) has not run live: that happens in gated phase 7. So **no listing has comps today**, and every market column below is empty because there is no data, not because of a code error.
- Config `brain_market_comps_config` (live): thin_market_min 5, price_gap_pct 10.00, max_comps_age_days 7, sell_through_high_pct 50.00, sell_through_low_pct 20.00, price_below_pct 15.00, top10_min_rows 5.

### Summary

| Metric | Value |
|---|---|
| Active eBay product rows diagnosed | 48 |
| Diagnosis rows (before / after) | 48 / 48 |
| Listings with comps (evidence.market) | 0 of 48 |
| Cause changes before -> after | 0 |
| Lever changes before -> after | 0 |
| Causes before | visibility_first 2, stock_mismatch 12, open_experiment 23, healthy 2, under_floor 2, label_cost 7 |
| Causes after | visibility_first 2, stock_mismatch 12, open_experiment 23, healthy 2, under_floor 2, label_cost 7 |
| Levers before | category 1, none 47 |
| Levers after | category 1, none 47 |
| Before run vs stored diagnoses (2026-12-21, 48 rows): cause/lever mismatches | 0 |
| Top-10 vs overall active median gap | n/a — 0 comps rows, so no medians to compare |
| demand_tier counts | high_demand 0, balanced 0, crowded 0 (no comps; no sold data) |
| priced_below_market count | 0 |
| priced_above_market count | 0 |
| Teardown fields populated live | `top10_free_shipping_pct` 0, `top10_avg_photo_count` 0, `top10_top_rated_pct` 0, `our_photo_count` 0, `our_free_shipping` 0, `teardown` 0 (0 context rows) |
| DB unchanged across the dry run (snapshot / sold / ledger / view / diagnosis counts + diagnosis and config md5) | yes |
| Marketplace writes (before / after) | 0 / 0 |

The 50 / 20 / 15 defaults cannot be checked against a live distribution yet (0 comps rows, 0 sold rows). They stay as configured; recalibration waits for phase 7 live snapshots.

### Named examples

| SKU | eBay listing | Comps | Before cause / lever / flags | After cause / lever / flags | Market flags | Stored 2026-12-21 |
|---|---|---|---|---|---|---|
| KK-0070 | 377636114709 | no (0 snapshot rows) | healthy / none / — | healthy / none / — | — | healthy / none (rules v2) |
| KK-0064 (product code `KK_0064`) | 377636426744 | no (0 snapshot rows) | open_experiment / none / — | open_experiment / none / — | — | open_experiment / none (rules v2) |

No product has code `KK-0064`; the matching active product is `KK_0064` (underscore), used here.

### Per-listing before vs after

| SKU | Comps | Active n | Top-10 n | Top-10 median (c) | Active median (c) | Price ref | Sold source | Sell-through | Demand tier | Before cause / lever / flags | After cause / lever / flags | Market flags |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| KK_0064 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK_0066 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-0001 | no | — | — | — | — | — | — | — | — | stock_mismatch / none / — | stock_mismatch / none / — | — |
| KK-0002 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-0006 | no | — | — | — | — | — | — | — | — | under_floor / none / — | under_floor / none / — | — |
| KK-0008 | no | — | — | — | — | — | — | — | — | label_cost / none / — | label_cost / none / — | — |
| KK-0009 | no | — | — | — | — | — | — | — | — | under_floor / none / — | under_floor / none / — | — |
| KK-0010 | no | — | — | — | — | — | — | — | — | healthy / none / — | healthy / none / — | — |
| KK-0012 | no | — | — | — | — | — | — | — | — | stock_mismatch / none / — | stock_mismatch / none / — | — |
| KK-0013 | no | — | — | — | — | — | — | — | — | label_cost / none / — | label_cost / none / — | — |
| KK-0014 | no | — | — | — | — | — | — | — | — | stock_mismatch / none / — | stock_mismatch / none / — | — |
| KK-0015 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-0016 | no | — | — | — | — | — | — | — | — | stock_mismatch / none / — | stock_mismatch / none / — | — |
| KK-0016B | no | — | — | — | — | — | — | — | — | stock_mismatch / none / — | stock_mismatch / none / — | — |
| KK-0017 | no | — | — | — | — | — | — | — | — | label_cost / none / — | label_cost / none / — | — |
| KK-0017B | no | — | — | — | — | — | — | — | — | stock_mismatch / none / — | stock_mismatch / none / — | — |
| KK-0018 | no | — | — | — | — | — | — | — | — | label_cost / none / — | label_cost / none / — | — |
| KK-0019 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-0020 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-0022 | no | — | — | — | — | — | — | — | — | label_cost / none / — | label_cost / none / — | — |
| KK-0023 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-0028 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-0029 | no | — | — | — | — | — | — | — | — | visibility_first / category / visibility | visibility_first / category / visibility | — |
| KK-0031 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-0032 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-0035 | no | — | — | — | — | — | — | — | — | stock_mismatch / none / — | stock_mismatch / none / — | — |
| KK-0039 | no | — | — | — | — | — | — | — | — | label_cost / none / — | label_cost / none / — | — |
| KK-0041 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-0042 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-0043 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-0045 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-0046 | no | — | — | — | — | — | — | — | — | stock_mismatch / none / — | stock_mismatch / none / — | — |
| KK-0051 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-0059 | no | — | — | — | — | — | — | — | — | label_cost / none / — | label_cost / none / — | — |
| KK-0059B | no | — | — | — | — | — | — | — | — | stock_mismatch / none / — | stock_mismatch / none / — | — |
| KK-0067 | no | — | — | — | — | — | — | — | — | stock_mismatch / none / — | stock_mismatch / none / — | — |
| KK-0067-0069B | no | — | — | — | — | — | — | — | — | stock_mismatch / none / — | stock_mismatch / none / — | — |
| KK-0067B | no | — | — | — | — | — | — | — | — | stock_mismatch / none / — | stock_mismatch / none / — | — |
| KK-0069 | no | — | — | — | — | — | — | — | — | visibility_first / none / — | visibility_first / none / — | — |
| KK-0070 | no | — | — | — | — | — | — | — | — | healthy / none / — | healthy / none / — | — |
| KK-0071 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-0072 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-0073 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-0099 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-1012 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-1013 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-1052 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |
| KK-1053 | no | — | — | — | — | — | — | — | — | open_experiment / none / — | open_experiment / none / — | — |

### Thin comps and cause

**No listing changed cause only because comps were thin.** Live, 0 listings have comps at all, and the before/after comparison shows 0 cause changes and 0 lever changes across 48 rows. By construction, market context never enters `funnelCause` or the profit/hold rules; it only sets `price_not_best_total` (forced false on thin or stale comps) and adds flags, and on `low_ctr` a `title_keyword_gap` can reorder title before photos within the levers `low_ctr` already allows. `71-diagnosis-market-selftest.mjs` covers the thin cases.

### No new cause, lever, or write kind

`CAUSES` (14), `LEVERS` (11), `CAUSE_LEVERS.low_ctr` = [photos, title], `HELD_WRITE_KINDS` and `UNHELD_WRITE_KINDS` are asserted unchanged by `71-diagnosis-market-selftest.mjs` and `66-listing-diagnosis-selftest.mjs`. Phase 1 (i): KK Listings reads `brain_listing_diagnoses.evidence` directly, so `listingReviewMode.ts` was not changed.

## Phase 7 - GATED Keys, deploy, live proof (2026-12-22, ET)

Owner go: Justin set COMPSNIPER_API_KEY himself as a Supabase function secret today. "supabase secrets list --project-ref yxdzvzscufkvewecvagq" (names only) shows COMPSNIPER_API_KEY present and no SOLDGRAPH_API_KEY, so Soldgraph is expected to be skipped. No key value was printed or stored.

### Deploy

- Deployed brain-ebay-pulse only (Phase 1 (l): only brain-ebay-pulse bundles this plan's files) with "supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt".
- Built from a scratch detached worktree at c078f7e (HEAD) with only this plan's six function files copied in (brain-ebay-pulse/index.ts, listingDiagnosisCore.ts, listingDiagnosisMode.ts, marketActiveCompsCore.ts, marketCompsMode.ts, marketSoldCompsCore.ts). Reason: the main working tree has uncommitted edits to 9 other files that brain-ebay-pulse bundles (brainReviveCore, brainScoreCore, bundleListingCreateCore, holdAutofillCore, labelServicePick, listingTextOptimizeNightly, marketIntelCore (FROZEN_SKUS), priceOfferOptimizeNightly, visibilityTriage), and those were kept out of the deploy.
- "supabase functions list": brain-ebay-pulse **ACTIVE**, version 83 -> **84**, updated 2026-12-22 15:47:53 UTC (10:47 AM ET).
- "node scripts/supabase/invoke-brain-pulse.mjs --unauth-check": **PASS: unauthenticated POST brain-ebay-pulse -> 401**.
- Deployed mode answers: "--mode market_comps --dry-run" -> HTTP 200, ok true, eligible_count 45, skipped_blocked KK-0067 / KK-0069 / KK-0067-0069B (frozen_coin).

### Live market_comps on a handful of listings

To keep the first live run to a handful, brain_market_comps_config was temporarily set to browse_daily_cap = 6 and sold_monthly_cap = 1 (originals 40 / 80). Then "node scripts/supabase/invoke-brain-pulse.mjs --mode market_comps" (live).

| Check | Result |
|---|---|
| Run result | HTTP 200, ok true, dry_run false, et_date 2026-12-22 |
| Snapshots written | **6** (brain_market_active_snapshots 0 -> 6): KK_0064, KK_0066, KK-0001, KK-0002, KK-0006, KK-0008 |
| Browse calls vs cap | **6 called / 6 ok / 0 errors**, cap 6 for the proof run (normal cap 40). 39 eligible listings skipped by the temporary cap |
| listing_write / marketplace_writes in response | false / 0 |

Snapshot rows (landed cents):

| SKU | Market query | Active n | Active median | Top-10 n | Top-10 median | Our landed | Thin |
|---|---|---|---|---|---|---|---|
| KK_0064 | bell flower charm keychain | 11 | 1250 | 10 | 1300 | 1045 | no |
| KK_0066 | ball dice charm keychain | 50 | 1505 | 10 | 1377 | 1235 | no |
| KK-0001 | ribbed knit earflap beanie | 34 | 2250 | 10 | 1945 | 1999 | no |
| KK-0002 | tote heart embossed | 50 | 4297 | 10 | 5800 | 1997 | no |
| KK-0006 | celestial round bag | 48 | 2998 | 10 | 3224 | 2497 | no |
| KK-0008 | pear drop glitter charm | 2 | 1599 | 2 | - | 1299 | yes |

### Sold lookup per provider + ledger

- **CompSniper:** sold_called 1, sold_written 1, sold_errors empty. Ledger row brain_market_provider_calls: id c0d48ce3-f565-4338-b699-977c00e43e04, provider compsniper, month_key 2026-12, claimed_at 2026-12-22 15:48:41 UTC (10:48 AM ET), status **ok**, sku KK-0001, query_key "ribbed knit earflap beanie", http_status **200**.
- Cache row brain_market_sold_cache: provider compsniper, query_key "ribbed knit earflap beanie", first_sku KK-0001, window_days 90, **sold_count 17**, expires 2027-01-21 (30-day cache). sold_median_landed_cents / p25 / p75 are **null** and summary is {} (see note below).
- **Soldgraph:** no key set, so no Soldgraph request was made and no Soldgraph ledger row exists (ledger grouped by provider: compsniper 1). With a CompSniper key present the adapter uses CompSniper first and Soldgraph is only a fallback, so "no key" shows as no call rather than a skip:no_key decision. Skip confirmed by absence: 0 Soldgraph rows.
- Ledger count after the live run: **1** CompSniper claim for month 2026-12, under the normal monthly cap of 80.

### Cache hit (no second request)

Second live market_comps run, same day, caps still 6 / 1:

| | Before | After |
|---|---|---|
| brain_market_provider_calls rows | 1 | **1** |
| brain_market_sold_cache rows | 1 | 1 (fetched_at unchanged 15:48:41 UTC) |
| brain_market_active_snapshots rows | 6 | 6 |

Response: "ribbed knit earflap beanie" decision **use_cache** (provider compsniper), sold_cache_hits 1, sold_called 0, browse_called 0 (already_done_today 6), snapshots_written 0. Ledger count unchanged at 1 proves no second provider request.

### Cap-reached fail-closed test (lowered cap) + restore

- With sold_monthly_cap = 1 and 1 CompSniper claim already counted, the first live run returned sold_skipped_cap 44 and the other 44 planned lookups show decision skip:cap (provider null). The second run also shows skip:cap for those 44. Ledger stayed at 1, so no provider call went past the cap.
- Browse side: with browse_daily_cap = 6, browse_called was 6 and 39 listings were returned in skipped_cap.
- **Restore:** update brain_market_comps_config set browse_daily_cap = 40, sold_monthly_cap = 80. Read back: **browse_daily_cap 40, sold_monthly_cap 80**, cache_days 30 (updated 2026-12-22 15:49:22 UTC = 10:49 AM ET).

### Provider cost / free plan

- The ledger has no cost column. It records 1 CompSniper call (status ok, HTTP 200), within the free-tier allowance the plan assumes (monthly cap 80, below 100 free requests). No credits bought, no card added.
- **Owner to eyeball the CompSniper dashboard** to confirm the free plan and $0. Not verified from here.

### Cron

- Applied supabase/SETUP_MARKET_COMPS_CRON.sql through "node scripts/supabase/brain-exec-sql.mjs". The file holds SUPABASE_SERVICE_ROLE_KEY / CRON_SECRET placeholders. Instead of writing secret values into a file, the job command was copied inside Postgres from the existing brain-listing-diagnose-daily job, with listing_diagnose -> market_comps and the ET hour guard "= 3" -> "= 2".
- Check: cron.job jobid 127, brain-market-comps-daily, schedule "35 6,7 * * *", active true, body market_comps, hour guard 2, no placeholder left, and the command matches the diagnosis job apart from mode and hour (same headers).

### Nightly diagnosis + KK Listings review

- Before: 2026-12-22 diagnoses 48 rows, rules v2, **0** with evidence.market.
- "node scripts/supabase/invoke-brain-pulse.mjs --mode listing_diagnose" (live): HTTP 200, written 48, marketplace_writes 0.
- After: 48 rows, rules **v3**, **6** rows with evidence.market (the 6 snapshotted SKUs). KK-0001 evidence.market: sold_source compsniper, sold_count 17, sell_through_rate 0.3333, demand_tier balanced. KK-0008 flags thin_market + title_keyword_gap. KK_0066 and KK-0002 flag saturated. Causes seen: healthy, label_cost, open_experiment, stock_mismatch, under_floor, visibility_first.
- KK Listings review: "--mode listing_review --dry-run" -> HTTP 200, ok true, status reviewed, rows 48, already_reviewed 48, listing_writes 0, marketplace_writes 0.

### No price / title / listing write

- products signature (md5 over ebay_price_cents, name, ebay_status, ebay_listing_id) before aa39ee8eba340955651ae2799c79d153 and after aa39ee8eba340955651ae2799c79d153; price md5 before and after 7a9ed5d032e7ed2c0f09ada4dc20110b; 89 rows both times.

### Note for follow-up (not blocking the proof rows)

- The CompSniper cache row has sold_count 17 but null sold median / p25 / p75 and an empty summary, so sold price comparison is not available yet; sell-through and demand tier did compute for KK-0001.
