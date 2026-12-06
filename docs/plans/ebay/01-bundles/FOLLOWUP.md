# eBay bundles — follow-up multi-item metric

**Do not claim success until this re-query is filled.** Baseline is [`BASELINE.md`](BASELINE.md) (2026-12-05: **0 / 7 = 0%**).

## When

| Anchor | Date |
|---|---|
| Go-live / smoke | 2026-12-05 ([`SMOKE.md`](SMOKE.md)) |
| Re-query window | **~2026-12-19 → 2026-12-26** (~2–3 weeks after go-live) |
| Compare window start | Keep **`2026-11-01`** (same as baseline) so the rate includes pre- and post-go-live |

Optional second cut: same query with `>= '2026-12-05'` only (post-go-live cohort). Record both if order volume is low.

## How to re-query

Same definition as baseline: multi-item when `total_items >= 2` **or** any line `product_id` is a trailing-`B` bundle code.

**SQL** (Supabase / `orders_raw` + `line_items_raw`):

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
  COUNT(*) FILTER (WHERE total_items >= 2)::int AS multi_item_orders,
  COUNT(*) FILTER (WHERE has_b_sku)::int AS b_sku_orders,
  COUNT(*) FILTER (WHERE total_items >= 2 OR has_b_sku)::int AS multi_or_b_orders
FROM with_flags;
```

**Script:** `tmp/baseline-multi-item-query.mjs` (phase 3 helper; same SQL). From repo root:

```text
node tmp/baseline-multi-item-query.mjs
```

Needs `.env` DB credentials via `scripts/supabase/dbConnect.mjs`.

## Where to write results

Append a dated **Results** section below (or create [`AFTER.md`](AFTER.md) in this folder and link it here). Include:

1. Query date  
2. Window used (`>= 2026-11-01` and optional post-go-live cut)  
3. `total_orders`, `multi_or_b_orders`, rate `%`  
4. One-line vs baseline (`0 / 7 = 0%` on 2026-12-05)  
5. Note if sample is still too small to judge

Ops pointer: [`../../../ops/ebay-growth-plan.md`](../../../ops/ebay-growth-plan.md) → active execution under this plan folder.

## Results (fill later)

| Field | Value |
|---|---|
| Query date | _TBD_ |
| Window | _TBD_ |
| Total eBay orders | _TBD_ |
| Multi-item or `*B` | _TBD_ |
| Rate | _TBD_ |
| vs baseline | _TBD_ |
