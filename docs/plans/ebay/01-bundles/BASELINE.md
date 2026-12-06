# eBay bundles — multi-item baseline

**Query date:** 2026-12-05  
**Window:** orders with `COALESCE(order_date, created_at)::date >= 2026-11-01`  
**Source:** `orders_raw` + `line_items_raw` (eBay = `stripe_checkout_session_id LIKE 'ebay_%'`)

## Definition

An order counts as **multi-item / 2-pack** when either:

1. `orders_raw.total_items >= 2`, or
2. any line `product_id` matches a `*B` bundle code (normalized trailing `B`, e.g. `KK-0059B`)

## Results

| Metric | Value |
|---|---|
| Total eBay orders in window | **7** |
| Multi-item (`total_items >= 2`) | **0** |
| Orders with `*B` product code | **0** |
| Multi-item **or** `*B` | **0** |
| Baseline rate | **0%** (0 / 7) |
| First / last order day | 2026-11-11 → 2026-12-05 |

## Orders in window (all single-item)

| Order day | KK order id | Product | Qty |
|---|---|---|---|
| 2026-11-11 | EBAY-15-15407-45114 | KK-0070 | 1 |
| 2026-11-14 | EBAY-26-15400-35281 | KK-0017 | 1 |
| 2026-11-22 | EBAY-14-15454-35804 | KK-0072 | 1 |
| 2026-11-26 | EBAY-27-15450-58475 | KK-0016 | 1 |
| 2026-12-02 | EBAY-01-15528-98769 | KK-0016 | 1 |
| 2026-12-04 | EBAY-10-15516-98367 | KK-0017 | 1 |
| 2026-12-05 | EBAY-05-15534-84427 | KK-0017 | 1 |

Catalog has `KK-0034B` and `KK-0059B`, but neither appears on any eBay order in this window.

## Re-query (for phase 14)

```sql
WITH ebay_orders AS (
  SELECT
    o.stripe_checkout_session_id,
    COALESCE(o.order_date, o.created_at)::date AS order_day,
    COALESCE(o.total_items, 0) AS total_items
  FROM orders_raw o
  WHERE o.stripe_checkout_session_id LIKE 'ebay_%'
    AND COALESCE(o.order_date, o.created_at)::date >= '2026-11-01'::date
),
with_flags AS (
  SELECT
    e.*,
    EXISTS (
      SELECT 1
      FROM line_items_raw li
      WHERE li.stripe_checkout_session_id = e.stripe_checkout_session_id
        AND regexp_replace(upper(coalesce(li.product_id, '')), '[^A-Z0-9]', '', 'g') ~ 'B$'
    ) AS has_b_sku
  FROM ebay_orders e
)
SELECT
  COUNT(*)::int AS total_orders,
  COUNT(*) FILTER (WHERE total_items >= 2 OR has_b_sku)::int AS multi_or_b_orders
FROM with_flags;
```

Helper script used for this snapshot: `tmp/baseline-multi-item-query.mjs`.
