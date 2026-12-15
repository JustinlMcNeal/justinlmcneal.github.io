# KK Brain — traffic and impressions

**Goal:** Store first-party site traffic, including views per product, and store our own eBay listing impressions, views, click-through, and conversion, then let SKU scores use those counts so the team can tell low visibility apart from weak conversion.

**Done when:** Site page views and per-product views are stored without customer identity; admin paths and obvious bots are left out; eBay traffic is read from the official Analytics traffic report and stored; a scope error is recorded and does not add scopes; the Brain page can show site traffic totals, per-product views, and eBay impressions; scores use the stored counts only after the minimum sample; a listing with many impressions and no sales scores below a listing with fewer impressions and real sales when the other inputs match; missing traffic stays unwired and invents no counts; live proofs sit in `EVIDENCE.md`; every earlier PHASES row is Done.

**Status:** Active

**Auto-chain:** on

**Gated phases:** 6 (apply, deploy, first read, push, score, cron, close)

**Auto-run-gated:** on

**Owner approval:** Justin approved full run 2026-12-14 (t201u): Auto-chain on, Auto-run-gated on; covers migrations, deploys, scoped pushes and capped live eBay writes for this plan's purpose. Customer email/SMS and spending still need his go.

- **Depends:** plan 43 Done; **batch sequence:** plans **32** and **57** Done (shared `brain-ebay-pulse` with 32; `brain.html`/`index.js` with 57). Phase 1 stays `Waiting (after 32 and 57 Done)` until both READMEs are Done; when the second closes, set phase 1 to `Not started` and run `next.ps1 -Send -Plan brain/44-traffic-impressions`.

**Trim:** Trimmed 2026-12-14 from 18 to 6 phases. Scopes: reuse existing consented `sell.analytics.readonly` only; no new scopes. If the stored token lacks it (`scope_missing`), that is a needs-Justin reconnect item.

Gated phases apply SQL, deploy, call the eBay Analytics read, push storefront and admin files to `main`, write scores, or schedule the import cron. Standing go does not cover the push to `main` or the first live Analytics read.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · score plan [`../43-sku-score-accuracy/README.md`](../43-sku-score-accuracy/README.md) · prior scores [`../06-sku-score/README.md`](../06-sku-score/README.md) · eBay traffic report [`../../../ebayAPI/ebayAnalytics_001.md`](../../../ebayAPI/ebayAnalytics_001.md) · ops [`../../../ops/brain-sku-score.md`](../../../ops/brain-sku-score.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

> Note 2026-12-14 (t201u): this plan is trimmed to 6 phases (see PHASES.md). Older phase numbers below refer to the 18-phase draft. Phase 6 is the gated apply/deploy/first read/push/score/cron/close phase, covered by the t201u approval.

## Why

The team cannot see how much traffic the site gets, or how often each product is viewed. `analytics_daily.views` exists and sums to 0 on every stored row. Website product-day rows stop at 2026-09-16. The Meta pixel sends `PageView` and `ViewContent` to Meta, and this database does not keep those counts. eBay impressions and click-through are documented on `GET /sell/analytics/v1/traffic_report` and are not stored. Scores currently mark click-through and conversion as `unwired`. Plan 43 improves profit and platform scores first. This plan collects the traffic, then lets scores read it.

## Locked decisions (owner 2026-12-10)

| Topic | Decision |
|---|---|
| Depends | Plan **43** Status starts with `Done` before this plan is promoted. Scores ship first. |
| Site source | Store first-party page views in this database, including views per product. Keep the Meta pixel for ads. Do not treat Meta counts as the score input. |
| Site identity | Store path, product code when the page is a product page, referrer host, Eastern metric date, and a random browser session key. Store no email, name, phone, IP, or account id. |
| Site exclusions | Do not record paths under `/pages/admin`. Do not record a user agent that matches bot, crawl, spider, slurp, or preview. |
| Site dedupe | Count one view per session key, path, and product code within 30 minutes. |
| Site write path | Add no Edge function. The storefront calls `record_site_page_view` through the anon key. The function validates input and writes with definer rights. Anon cannot select the traffic tables. |
| eBay source | Read our own listing traffic from `GET https://api.ebay.com/sell/analytics/v1/traffic_report`. Store `TOTAL_IMPRESSION_TOTAL`, `LISTING_VIEWS_TOTAL`, `CLICK_THROUGH_RATE`, `SALES_CONVERSION_RATE`, and `TRANSACTION`. Use metric name `TOTAL_IMPRESSION_TOTAL`. `LISTING_IMPRESSION_TOTAL` is not a valid metric name. |
| eBay window | Pull one Eastern day per listing request, for yesterday and the day before, because the report lags 24–48 hours. Dimension is `LISTING`. Marketplace filter is `EBAY_US`. Map `listing_id` to `products.ebay_listing_id`. |
| eBay scope | The read needs `sell.analytics.readonly`. A scope error or 401/403 is stored as `scope_missing` on `brain_traffic_import_status`. Do not add scopes from this plan. A reconnect is an owner step, recorded when the status is `scope_missing`. |
| eBay write | This read changes no listing, price, quantity, or ad. |
| Amazon | Do not import Amazon traffic here. Amazon stays unscored. |
| Score use | After counts exist, scores read trailing 90-day impressions for eBay and trailing 90-day product views for the site. Conversion affects the listing subscore only when the 90-day impression or view count is at least 50. Below 50, keep listing completeness and set the conversion note to `thin_sample`. |
| Conversion math | `conversion_rate = min(1, units_90d / impressions_or_views_90d)`. `conversion_score = clamp(conversion_rate / 0.05 * 100, 0, 100)`. When the sample is at least 50, listing subscore is `0.5 * completeness + 0.5 * conversion_score`. Profit stays weight 40. Bump `COEFFICIENTS_VERSION` to `2026-12-v3`. |
| Issue label | Set `why.traffic_issue = 'weak_conversion'` when impressions or views are at least 1000 and `units_90d` is 0. Set `why.traffic_issue = 'low_visibility'` when impressions or views are below 200, `units_90d` is 0, and listing age is at least 14 days. Otherwise leave `traffic_issue` null. Both issues can still be improved. The score is lower for many impressions and no sales than for fewer impressions and real sales, other inputs equal. |
| Missing data | If the traffic tables are absent, empty, or the import status is `scope_missing`, keep `why.ctr = "unwired"` and `why.conv = "unwired"` and do not invent counts. `analytics_daily.views` stays unused as a score source while it is 0. |
| Display | Add a read-only Traffic section on the Brain page showing site page views, site sessions, per-product views, and eBay impressions, views, click-through, and conversion. Escape database strings. |
| Retention | Delete site page-view events older than 90 days during the nightly import. Keep daily totals. |
| Function cap | Add no Edge function. The eBay import is `mode: "traffic_import"` on `brain-ebay-pulse`, before sensors, cron secret or admin JWT. |
| Cron | Job `brain-traffic-import-nightly`, light class, 01:30 America/New_York, body `{"mode":"traffic_import"}`, `timeout_milliseconds := 60000`. Arm it only after the first successful import proof. |
| Migration | Prefix `20270229`. Phase 1 confirms no `supabase/migrations/20270229*` file. Do not take `20270228` (plan 43) or `20270227` (plan 42). |
| Plan numbers | This work is plan 44. Experiment review accuracy is plan 45. Inbound Best Offer counters are plan 46. |

## Not this plan

- Changing profit, velocity, listing, stock, or cross weights.
- Scoring Amazon from `amazon-sales-traffic`.
- Reading Meta Pixel counts back as the traffic source.
- Competitor scrapes, Seller Hub paste import, or listing changes.
- A new Edge function.
- Filling `analytics_daily.views` with estimated counts.
- Storing customer identity with page views.
- Inbound Best Offer counters (plan 46).

## Tables

`brain_site_page_views`: `id`, `seen_at`, `metric_date`, `session_key`, `path`, `product_code`, `referrer_host`. RLS on. Admin SELECT via `COALESCE(public.is_admin(), false)`. Service role ALL. Revoke anon and public.

`brain_site_traffic_daily`: `metric_date`, `path`, `product_code`, `page_views`, `sessions`. Unique on `(metric_date, path, COALESCE(product_code, ''))`. Same RLS.

`brain_ebay_listing_traffic`: `listing_id`, `product_code`, `metric_date`, `impressions`, `views`, `click_through_rate`, `sales_conversion_rate`, `transactions`, `fetched_at`. Unique on `(listing_id, metric_date)`. Same RLS.

`brain_traffic_import_status`: one row per import day, `status` in `ok`, `scope_missing`, `error`, plus `detail` with no token text. Same RLS.

`v_brain_traffic_summary`: `security_invoker = true`, admin read of site totals and per-product views for the trailing 30 and 90 days, plus latest eBay traffic per product. Revoke anon and public. Grant authenticated SELECT.

## Shared files

Touches new migration `20270229_brain_traffic_impressions.sql`, new `js/shared/siteTraffic.js`, public pages that already load `js/shared/metaPixel.js`, `js/product/index.js` so a product view can send `product.code`, `supabase/functions/brain-ebay-pulse/index.ts`, new `_shared/ebayTrafficReport.ts`, `_shared/brainScore.ts`, `_shared/brainScoreCore.ts`, `js/admin/brain/index.js`, new `js/admin/brain/traffic.js`, `pages/admin/brain.html`, cron files `scripts/supabase/brain-traffic-import-cron.sql` and `schedule-brain-traffic-import-cron.mjs`, and `docs/ops/brain-traffic.md`. Does not edit `ebay-manage-listing` or `ebay-manage-ads`. Do not run beside another Active editor of `brain-ebay-pulse`, `brainScore.ts`, `brainScoreCore.ts`, or `brain.html`.

## Constraints

- Storefront tracking must not block page render. A failed view write is ignored by the page.
- Session key lives in `localStorage` under `kk_site_sid` and is created with `crypto.randomUUID` when missing.
- Referrer host is at most 120 characters. Path is at most 200 characters. Session key is at most 80 characters.
- Traffic report parsing uses header metric order. `applicable: false` counts as null and is stored as 0 only when the metric is a count.
- Do not print access tokens or the cron secret.
- SQL apply uses `node scripts/supabase/brain-exec-sql.mjs`. Never `supabase db push`.
- Decision writes, if any import summary is logged, go through `_shared/brainLog.ts` and filter `NOT is_test`.

## Parallel chats

```text
OK:   after phase 2, SQL checks beside the traffic report parser
OK:   after phase 5, storefront tracker beside the admin Traffic section
NOT:  beside another Active editor of brain-ebay-pulse, brainScoreCore.ts, or brain.html
```

## How to execute

1. Wait until plan 43 Status starts with `Done`.
2. Tell Smojo `"complete plan 44-traffic-impressions"`.
3. Chat slug: `Do KK brain/traffic-impressions phase N`.
4. Gated phases 12–17 wait for owner go. Phase 14 is the first live Analytics read. Phase 15 pushes the named storefront and admin files.
5. Close marks this README, both indexes, and the roadmap `Done (YYYY-MM-DD)`.

## Grounded now (phase 1 re-checks)

- `analytics_daily` has `views integer NOT NULL DEFAULT 0`. Live sums are 0 for website, eBay, and Amazon rows.
- No `ebay-analytics.html` page exists.
- `get_traffic_report` is not implemented in `ebay-manage-listing`.
- Refresh scopes in `ebay-refresh-token` can include `sell.analytics.readonly`. `ebayUtils.ts` refresh scopes do not list that scope. A token issued without the scope cannot gain it on refresh.
- Product pages expose `product.code` and already send Meta `ViewContent`.
- `supabase/config.toml` has 18 `[functions.*]` entries.
- Prefix `20270229` had no migration file when this plan was written.
