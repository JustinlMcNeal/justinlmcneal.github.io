# eBay market comps (plan 71)

## Summary

A daily collector (`brain-ebay-pulse` mode `market_comps`) stores market context for each eligible active eBay listing: what comparable listings cost right now (official eBay Browse API, application token) and what similar items sold for (free-tier sold-comps providers CompSniper first, Soldgraph second, cached and capped). The nightly listing diagnosis reads that context into `brain_listing_diagnoses.evidence.market` and adds flags only. Comps never write a price, title, ad, offer, or listing. Target cost is $0 a month, with no scraping and no eBay web-page fetch. Plan: [`docs/plans/brain/71-ebay-market-comps/README.md`](../plans/brain/71-ebay-market-comps/README.md). Proof: [`EVIDENCE.md`](../plans/brain/71-ebay-market-comps/EVIDENCE.md). Diagnosis ops: [`listing-diagnosis-agent.md`](listing-diagnosis-agent.md).

## Current Status

- [x] [DONE] Plan 71 objects exist live: phase 6 read `brain_market_active_snapshots`, `brain_market_sold_cache`, `brain_market_provider_calls`, and `v_brain_market_comps_context`; phase 7 read and restored `brain_market_comps_config`.
- [x] [DONE] `brain-ebay-pulse` deployed 2026-12-22 (ET), version 84, unauthenticated POST returned 401 (EVIDENCE phase 7).
- [x] [DONE] Cron `brain-market-comps-daily` applied (jobid 127, active).
- [x] [DONE] First live run 2026-12-22: 6 snapshots, 1 CompSniper sold lookup, cache hit on the second run, cap-reached fail-closed test, caps restored to 40 / 80.
- [ ] [NEEDS REVIEW] Owner to eyeball the CompSniper dashboard to confirm the free plan and $0 (EVIDENCE phase 7: not verified from the repo side).
- [ ] [TODO] Follow-up: the CompSniper cache row had `sold_count` 17 but null sold median / p25 / p75 and an empty summary, so sold price comparison is not available yet (EVIDENCE phase 7 note).

## What is collected

### Layer 1 - active comps (official Browse API)

- Source: `GET /buy/browse/v1/item_summary/search` with the application token from `getAppToken()`. Never the seller user token. At most one search per eligible listing per ET day.
- Filters: `itemLocationCountry:US`, `buyingOptions:{FIXED_PRICE}`, condition (config `default_condition`, default `NEW`), `category_ids` = `products.ebay_category_id`, and `excludeSellers:{seller}` plus a client-side `seller.username` check. Default order is Best Match.
- Junk filter (client-side, before any price stat) drops lots, bundles, wholesale / bulk, for-parts / broken, and case-only / replacement-part titles, unless our own title contains the term. Stored counts: `raw_count`, `junk_excluded_count`, clean count.
- Per snapshot (`brain_market_active_snapshots`): clean active count, landed-price (item + shipping, cents) p25 / median / p75, `top10_n` and `top10_median_landed` (null under `top10_min_rows`, default 5), free-shipping share, `top_keywords`, `top10_mobile_phrases` (2-3 word phrases seen in at least 3 of the Top-10 titles, top 8), Top-10 teardown (`top10_free_shipping_pct`, `top10_avg_photo_count`, `top10_top_rated_pct`), our side (`our_landed_cents`, `our_photo_count`, `our_free_shipping`), `filters`, `thin_market` (under 5 clean comps).
- Returns and handling-time fields are absent on `ItemSummary` (phase 1 finding), so they are not collected.
- Browse budget: `browse_daily_cap`, default 40 a day, separate from the plan 61 probe cap (60 a day). Listings over the cap are returned in `skipped_cap`.

### Layer 2 - sold comps (CompSniper / Soldgraph)

- Adapter order: `PROVIDER_ORDER` = CompSniper, then Soldgraph (`_shared/marketSoldCompsCore.ts`). Keys are Edge function secrets `COMPSNIPER_API_KEY` and `SOLDGRAPH_API_KEY`. A missing key disables that provider; it is not an error.
- On 2026-12-22 only `COMPSNIPER_API_KEY` was set (names only), so Soldgraph made no call.
- Cache: `brain_market_sold_cache`, unique on (`provider`, `query_key`), `cache_days` default 30. Sibling listings that normalize to the same market query share one row and one call. A fresh row is reused, including a "zero sold" answer.
- Ledger: `brain_market_provider_calls` claims each attempted call before the request. Hard monthly cap per provider: `sold_monthly_cap`, default 80 (below the 100 free requests a month). The config check keeps `sold_monthly_cap` at or below 100.
- Priority until the cap: (1) `low_conversion` listings or price above the Top-10 median (active p75 when Top-10 is null); (2) listings with the `price` or `best_offer` lever; (3) keys with no sold cache.
- Stored: summary only (window, sold count, landed median / p25 / p75, Best Offer share when given, provider, fetched time). No buyer names.
- Fail closed: no key, cap reached, provider error, or timeout leaves `sold_source = none`; diagnosis keeps working on active comps alone. `quota_exceeded` is never retried in a loop; `rate_limited` gets at most one bounded retry.

### Who is never queried

`ebay_do_not_list`, backorder / `site_only_backorder`, and frozen coins are never queried. The 2026-12-22 dry run reported `skipped_blocked` KK-0067 / KK-0069 / KK-0067-0069B (`frozen_coin`) and `eligible_count` 45.

## Config: `brain_market_comps_config`

One row (`id = 1`). Defaults from the migration:

| Column | Default | Meaning |
|---|---|---|
| `browse_daily_cap` | 40 | Browse searches per ET day |
| `sold_monthly_cap` | 80 | Sold-comps calls per provider per month (max 100) |
| `cache_days` | 30 | Sold cache lifetime |
| `thin_market_min` | 5 | Under this many clean comps = `thin_market` |
| `price_gap_pct` | 10 | `priced_above_market` gap over the reference median |
| `max_comps_age_days` | 7 | Older comps never drive a price flag |
| `sell_through_high_pct` / `sell_through_low_pct` | 50 / 20 | `high_demand` / `crowded` cutoffs |
| `price_below_pct` | 15 | `priced_below_market` gap under the Top-10 median |
| `top10_min_rows` | 5 | Top-10 reference needs this many rows |
| `top10_phrase_min_titles` | 3 | Phrase must appear in this many Top-10 titles |
| `ebay_seller_username` | null | Own seller to exclude; env `EBAY_SELLER_USERNAME` overrides |
| `default_condition` | NEW | Condition filter |
| `our_free_shipping` | null | Our free-shipping flag for teardown gaps (null until verified) |

### Raise or lower a cap

SQL goes through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. Example (phase 7 lowered to 6 / 1 for the proof, then restored):

```sql
update brain_market_comps_config set browse_daily_cap = 40, sold_monthly_cap = 80;
select browse_daily_cap, sold_monthly_cap, cache_days from brain_market_comps_config;
```

Keep `sold_monthly_cap` at or below 80 so calls stay inside the free tier. 

## Providers: add or disable

- **Add Soldgraph:** Justin sets `SOLDGRAPH_API_KEY` as a Supabase function secret himself. Never paste or store a key value.
- **Disable a provider:** remove its key secret. With no key the provider is skipped and diagnosis falls back to `sold_source = none` when no other provider answers.
- Soldgraph is the fallback behind CompSniper; with a CompSniper key present and no Soldgraph key, Soldgraph shows as no call rather than a `skip:no_key` decision.

## Cron

`brain-market-comps-daily`, schedule `35 6,7 * * *` (2:35 AM ET), Eastern hour guard 2, mode `market_comps`. File: `supabase/SETUP_MARKET_COMPS_CRON.sql`. Order: visibility 2:15 -> market_comps 2:35 -> experiment eval 3:00 -> listing_diagnose 3:15 -> listing_review 3:40.

Run by hand (same auth as other pulse modes):

```
node scripts/supabase/invoke-brain-pulse.mjs --mode market_comps --dry-run
node scripts/supabase/invoke-brain-pulse.mjs --mode market_comps
```

`dry_run` writes nothing and makes no third-party call. `dry_run_read` allows read-only Browse GETs only (0 writes, 0 sold calls).

## Reading `evidence.market`

Stored in `brain_listing_diagnoses.evidence`; KK Listings reads that column directly. Context source: view `v_brain_market_comps_context`. Diagnosis makes no network call. Rules version is 3 (`RULES_VERSION`).

- **Market:** `market_query`, `snapshot_et_date`, `comps_age_days`, `fresh`, `active_count`, `active_median_landed`, `top10_n`, `top10_median_landed`, `our_landed_cents`, `our_vs_active_pct`, `our_vs_top10_pct`, `price_reference` (`top10` or `active`), `reference_landed_cents`, `junk_excluded_count`.
- **Sold:** `sold_source` (`compsniper`, `soldgraph`, or `none`), `sold_count`, `sold_median_landed`, `sold_window_days`, `sell_through_rate`, `demand_tier` (`high_demand`, `balanced`, `crowded`; null on thin market or no sold data).
- **Title and teardown:** `top_competitor_keywords`, `top10_mobile_phrases`, `title_gap_basis`, `missing_phrases`, `missing_keywords`, `mobile_fold_gaps`, `top10_free_shipping_pct`, `top10_avg_photo_count`, `top10_top_rated_pct`, `our_photo_count`, `our_free_shipping`, `teardown`, `teardown_gaps` (`photo_count_below_top10`, `shipping_paid_vs_top10_free`).
- **Flags** (`MARKET_FLAGS`): `priced_above_market`, `priced_below_market`, `title_keyword_gap`, `thin_market`, `saturated`.
- `price_not_best_total` is true only when not thin, comps are 7 days old or less, and our landed price is at least 10% above the reference median (and above the sold median when sold data exists).
- `priced_below_market` is evidence only: at least 15% under the Top-10 median, not thin, fresh, `top10_n` 5 or more, not `low_conversion`, recent sales. Never set together with `priced_above_market`.
- No new cause, no new lever, no price write. On `low_ctr`, `title_keyword_gap` moves `title` ahead of `photos` within the levers that cause already allows.

## Clear the sold cache

No dedicated clear script exists in the repo. To make a query fetch again, delete its row from `brain_market_sold_cache` with `brain-exec-sql`. The next lookup claims a new ledger row, so it counts toward `sold_monthly_cap`. Do not delete ledger rows to get more calls; that would hide real usage against the cap.

## Check $0 spend and call counts

The ledger has no cost column (EVIDENCE phase 7). Check counts against the caps, and check the provider dashboard for the free plan and $0.

```sql
select provider, month_key, status, count(*) from brain_market_provider_calls group by provider, month_key, status order by month_key, provider;
select provider, query_key, sold_count, window_days, fetched_at, expires_at from brain_market_sold_cache order by fetched_at desc;
select et_date, count(*) from brain_market_active_snapshots group by et_date order by et_date desc;
```

Object and access health: `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-market-comps-check.sql --split`.

On 2026-12-22 the ledger held 1 CompSniper claim for month 2026-12, under the monthly cap of 80.

## Selftests

```
node scripts/brain/71-active-comps-selftest.mjs
node scripts/brain/71-sold-comps-selftest.mjs
node scripts/brain/71-market-comps-mode-selftest.mjs
node scripts/brain/71-diagnosis-market-selftest.mjs
```

These use fake deps: no network, no eBay, no provider, no DB. DB selftest: `scripts/supabase/brain-market-comps-selftest.sql`.

## Rollback

`scripts/supabase/brain-market-comps-rollback.sql` drops the context view, the cap-claim helper, and the four plan 71 tables. Plan 33 objects are not touched. Unschedule `brain-market-comps-daily` first and roll back the plan 71 code that reads these objects. Rollback never writes a marketplace value.

## Risks / Concerns

- Sold medians were null in the first CompSniper cache row, so sold price comparison is not available yet.
- The 50 / 20 / 15 defaults are untested starting guesses; phase 6 could not check them (0 comps rows then).
- $0 and the free plan are confirmed only by the owner looking at the provider dashboard.
