# eBay Pulse v1 — evidence

## 2026-12-05 — SQL smoke against live project (`yxdzvzscufkvewecvagq`, Karry Kraze Website)

Same logic the sensors run, evaluated with SQL (no function deployed):

| Measure | Value |
|---|---|
| Active eBay listings (not do-not-list) | 27 |
| Revive candidates (no eBay sale in 30d) | 23 (sensor caps list at 20) |
| eBay orders in last 30d | 7 |
| Multi-buy orders (2+ units or 2+ products) | 0 → multi-buy sensor = **warn** |
| Finance-complete orders under ~$2 net profit (14d) | 3 → soft-profit sensor = **warn** |

Because these are non-zero, the actionable gate would send an email on the first real run.

## Schema fixes made before deploy

The first pass queried `orders` / `order_items` / `v_order_summary_plus.channel`, which do not exist in this database. Sensors now read `v_ebay_product_recent_sales` and `v_ebay_order_profit`. Joins verified: 4 of 7 recent sales match `products.code`.

## Not yet verified

- **Edge function deploy: blocked.** `brain-ebay-pulse` could not be deployed: the project returned `PaymentRequiredException: Max number of functions reached for project`. Needs a plan upgrade, a spend-cap change, or retiring an unused function (owner decision).
- **Live email send: not run.** Needs a deployed function plus `RESEND_API_KEY` (already used by other digests in this project).
- **Admin-authenticated preview: not run.** Needs deploy first.
