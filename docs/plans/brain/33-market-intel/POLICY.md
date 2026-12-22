# KK Brain market intel — source policy

**Plan:** brain/33-market-intel · **Written:** 2026-12-14 (phase 2) · **Enforced by:** `brain_market_imports_source_check` and `brain_market_comps_source_check` in `supabase/migrations/20270240_brain_market_intel.sql`

## Allowed sources

| Source key | What it is | How it gets in |
|---|---|---|
| `own_sales` | Our own eBay and site orders (`v_ebay_product_recent_sales`, orders tables). | Read from our DB by the service role. |
| `own_analytics` | Our own site analytics (`analytics_daily`). | Read from our DB by the service role. |
| `ebay_api_own` | Official eBay APIs already authorized for our own seller account. | Existing brain OAuth token, our account only. |
| `seller_hub_export_paste` | A Seller Hub export file Justin already downloaded himself. | Pasted on the phone screen (`comps_ingest`). |
| `terapeak_export_paste` | A Terapeak export file Justin already downloaded himself. | Pasted on the phone screen (`comps_ingest`). |

No other source key is accepted. The database rejects any other value.

## Forbidden

- Scraping eBay pages, Seller Hub HTML or Terapeak HTML.
- Competitor crawls of any site.
- Any HTTP fetch of an eBay web page (APIs for our own account are the only eBay network calls).
- Both Apify actors: **not accepted**. Neither may be added as a source, called, or scheduled.
- Buyer names or buyer contact data in comps rows.

## Output rules

- Price position, title-keyword gaps and own demand are views only.
- Gaps become **proposed** decisions only, deduped per SKU per Eastern day. No price, title, ad or listing change is made by this plan.
- No proposal targets frozen coins KK-0067, KK-0069 or KK-0067-0069B.
- No proposal suggests listing a DO-NOT-LIST (`ebay_do_not_list`) or backorder SKU on eBay.
- Test rows carry `is_test = true`; voided imports set `voided_at` and drop out of views.

## Access

RLS on both tables: admin SELECT, service role ALL, anon denied. Ingest and void run only as modes `comps_ingest` / `comps_void` on `brain-ebay-pulse` (admin or service).


## Amendment 2026-12-22 (plan 71)

Source: [plan 71 README](../71-ebay-market-comps/README.md) **Locked decisions**, Policy row (owner promoted plan 71 on 2026-12-21). Ops: [`docs/ops/market-comps.md`](../../../ops/market-comps.md).

- **Allowed for market context only:** the official eBay Browse API (`GET /buy/browse/v1/item_summary/search` with the application token) for active-competition comps, and two named hosted sold-comps providers, **CompSniper** (first) and **Soldgraph** (second), behind a 30-day cache and a hard monthly cap per provider. Calls run only from the `market_comps` collector mode on `brain-ebay-pulse`.
- **Scope:** read-only market context stored in plan 71's own tables and shown in listing diagnosis `evidence.market` and flags. No price, title, ad, offer, or listing write comes from comps.
- **Forbidden list unchanged:** scraping eBay pages, Seller Hub or Terapeak HTML, competitor crawls, any HTTP fetch of an eBay web page, both Apify actors, and buyer names in comps rows stay forbidden.
- **Plan 33 unchanged:** plan 33 tables, constraints, views, source keys, and the paste flow are not changed by this amendment. The allowed source-key table above still governs plan 33 ingest.