# Brain traffic and impressions: ops runbook

Plan: [44-traffic-impressions](../plans/brain/44-traffic-impressions/README.md) · scores: [brain-sku-score.md](brain-sku-score.md) · eBay report: [ebayAnalytics_001.md](../ebayAPI/ebayAnalytics_001.md) · do-not-list: [DO-NOT-LIST.md](../plans/brain/01-foundation/DO-NOT-LIST.md)

## Summary

Brain stores first-party site page views (including per-product views) and our own eBay listing traffic, then SKU scores read those counts (COEFFICIENTS_VERSION 2026-12-v3). Everything here is read-only against marketplaces: no listing, price, quantity, or ad changes, and no Edge function was added.

## Moving parts

| Piece | Path | Role |
|---|---|---|
| Schema | supabase/migrations/20270229_brain_traffic_impressions.sql | brain_site_page_views, brain_site_traffic_daily, brain_ebay_listing_traffic, brain_traffic_import_status, record_site_page_view(), v_brain_traffic_summary |
| Storefront tracker | js/shared/siteTraffic.js (+ js/product/index.js sends product.code) | Calls record_site_page_view with the anon key after load; failures are ignored |
| Report parser | supabase/functions/_shared/ebayTrafficReport.ts | Builds the one-day LISTING query for EBAY_US and parses positional metrics |
| Import mode | brain-ebay-pulse with {"mode":"traffic_import"} (optional "dry_run": true) | Runs before sensors; cron secret or admin JWT |
| Score use | _shared/brainScore.ts, _shared/brainScoreCore.ts | Loads trailing 90-day counts and applies the rules below |
| Admin view | js/admin/brain/traffic.js, Traffic tab in pages/admin/brain.html | Read-only; escapes DB strings |
| Cron | scripts/supabase/brain-traffic-import-cron.sql + schedule-brain-traffic-import-cron.mjs | brain-traffic-import-nightly |
| Checks / rollback | scripts/supabase/brain-traffic-selftest.sql, brain-traffic-check.sql, brain-traffic-rollback.sql | Rolled-back self-test, SELECT-only drift counts, drop script |
| Offline tests | scripts/brain/44-traffic-impressions-p4-selftest.mjs, 44-traffic-impressions-selftest.mjs | Parser and score math |

## Site fields

Stored per view: seen_at, metric_date (America/New_York), session_key, path, product_code (product pages only), referrer_host.

- Session key: localStorage kk_site_sid, created with crypto.randomUUID when missing (max 80 chars).
- Path max 200 chars; referrer host max 120 chars.
- No email, name, phone, IP, or account id is ever stored.
- Dedupe: one view per session key + path + product code within 30 minutes (enforced in the RPC).
- Anon can execute record_site_page_view only; anon and public cannot SELECT any traffic table. Admin SELECT via COALESCE(public.is_admin(), false); service role ALL.

## Exclusions

- Paths under /pages/admin are never recorded (tracker skips them and the RPC rejects them).
- User agents matching bot, crawl, spider, slurp, or preview are skipped.
- Meta Pixel PageView / ViewContent still go to Meta for ads but are not a score input.
- analytics_daily.views stays unused as a score source while it is 0.
- Amazon traffic is not imported; Amazon stays unscored.

## eBay metrics

Source: GET https://api.ebay.com/sell/analytics/v1/traffic_report, dimension LISTING, marketplace EBAY_US, one Eastern day per request for yesterday and the day before (report lags 24-48h). listing_id maps to products.ebay_listing_id.

| Metric | Column |
|---|---|
| TOTAL_IMPRESSION_TOTAL | impressions |
| LISTING_VIEWS_TOTAL | views |
| CLICK_THROUGH_RATE | click_through_rate |
| SALES_CONVERSION_RATE | sales_conversion_rate |
| TRANSACTION | transactions |

- Use TOTAL_IMPRESSION_TOTAL. LISTING_IMPRESSION_TOTAL is not a valid metric name.
- Parsing follows header metric order. applicable: false is null, stored as 0 only for count metrics.
- Upsert key: (listing_id, metric_date).

## scope_missing

- The read needs sell.analytics.readonly. A scope error or 401/403 writes status scope_missing on brain_traffic_import_status and the import returns without adding scopes.
- detail never contains token text.
- Fix is an owner step: reconnect eBay with the analytics scope (ebay-refresh-token lists it; a token issued without it cannot gain it on refresh). This plan never adds scopes.

## Score rules (2026-12-v3)

Weights stay profit 40, velocity 25, listing 15, stock 15, cross 5.

- Inputs: trailing 90-day eBay impressions and trailing 90-day site product views.
- Sample: conversion counts only when the 90-day impression/view count is at least 50. Below 50, eBay keeps listing completeness and why.conv = thin_sample.
- conversion_rate = min(1, units_90d / impressions_or_views_90d)
- conversion_score = clamp(conversion_rate / 0.05 * 100, 0, 100)
- eBay listing subscore with sample >= 50: 0.5 * completeness + 0.5 * conversion_score. Site listing uses conversion_score only, with a >= 50 view sample.
- why.traffic_issue = weak_conversion when count >= 1000 and units_90d = 0; low_visibility when count < 200, units_90d = 0, and listing age >= 14 days; otherwise null.
- Many impressions with no sales scores below fewer impressions with real sales, other inputs equal.
- Missing data: tables absent, empty, or status scope_missing keeps why.ctr = "unwired" and why.conv = "unwired". No counts are invented.

## Retention

The nightly import deletes brain_site_page_views rows older than 90 days. brain_site_traffic_daily totals are kept.

## Nightly cron

- Job brain-traffic-import-nightly, light usage class, body {"mode":"traffic_import"}, timeout_milliseconds := 60000.
- Schedule 30 5,6 * * * UTC with an ET-hour guard so it runs once at 01:30 America/New_York all year.
- The template carries only __CRON_SECRET__; the scheduler fills CRON_SECRET from .env at apply time and --print redacts it.
- Arm only after the first successful import proof (plan 44 gated phases).

## How to run things

All SQL goes through node scripts/supabase/brain-exec-sql.mjs. Never supabase db push. Never print .env or bots.json.

```powershell
# Offline tests
node scripts/brain/44-traffic-impressions-p4-selftest.mjs
node scripts/brain/44-traffic-impressions-selftest.mjs

# Rolled-back SQL self-test (after apply). PASS = this exact error
node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-traffic-selftest.sql --expect-error brain_traffic_selftest_passed

# RLS audit
node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_site_page_views,brain_site_traffic_daily,brain_ebay_listing_traffic,brain_traffic_import_status --views v_brain_traffic_summary

# Drift counts (SELECT-only)
node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-traffic-check.sql --split

# Cron: preview (secret redacted), then apply
node scripts/supabase/schedule-brain-traffic-import-cron.mjs --print
node scripts/supabase/schedule-brain-traffic-import-cron.mjs
```

## Verification Steps

- [ ] [VERIFY] Admin paths and bot UAs produce no rows in brain_site_page_views.
- [ ] [VERIFY] Anon cannot SELECT any traffic table (RLS audit).
- [ ] [VERIFY] brain_traffic_import_status has a row per import day (ok, scope_missing, or error).
- [ ] [VERIFY] No page-view event older than 90 days after the nightly import.

## Risks / Concerns

- [ ] [RISK] Token without sell.analytics.readonly leaves eBay ctr/conv unwired until the owner reconnects.
- [ ] [RISK] Ad blockers and bots that fake a browser UA skew site counts; treat them as directional.
