-- ================================================================
-- KK Brain learning loop — drift / calibration checks
-- (brain/07-learning-loop phase 5)
-- SELECT-only (no INSERT / UPDATE / DELETE, no DDL). Safe to run any
-- time after gated phase 9 (schema applied); checks 1-2 run even
-- before (they only read order views).
-- Run via: node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-experiments-check.sql
-- Each labelled query runs on its own; the expected value is in the
-- comment above it. Experiment checks ignore is_test rows.
--
-- Profit rules match v_order_summary_plus and Plan 06 1:1:
--   settled       = v_ebay_order_profit.finance_status IN ('complete', 'estimated_no_ad_fee')
--   single-SKU    = COUNT(DISTINCT product_code) = 1 per kk_order_id
--   non-cancelled = NOT (refund_status = 'full' AND
--                        COALESCE(refund_reason, 'cancelled_before_ship') = 'cancelled_before_ship')
--   mapped        = zero line_items_raw lines with product_id IS NULL
--                   (via orders_raw.stripe_checkout_session_id bridge)
--   refund-netted = ebay_net_profit_cents - post-ship refund_amount_cents
-- ================================================================

-- ----------------------------------------------------------------
-- check_1_negative_profit_single_sku_30d
-- Expected: informational (calibration for early-harm / revert).
-- Settled, single-SKU, non-cancelled, fully mapped eBay orders in the
-- last 30 days whose refund-netted profit is < 0, per SKU.
-- ----------------------------------------------------------------
WITH sales AS (
  SELECT s.kk_order_id, s.product_code, s.quantity, s.sold_at
  FROM public.v_ebay_product_recent_sales s
  WHERE s.sold_at >= now() - interval '30 days'
),
ord AS (
  SELECT kk_order_id,
         count(DISTINCT product_code) AS n_codes,
         min(product_code)            AS sku,
         sum(quantity)                AS units,
         min(sold_at)                 AS sold_at
  FROM sales
  GROUP BY kk_order_id
),
raw AS (
  SELECT o.kk_order_id,
         bool_or(o.refund_status = 'full'
                 AND COALESCE(o.refund_reason, 'cancelled_before_ship') = 'cancelled_before_ship') AS cancelled,
         sum(CASE WHEN (o.refund_status IS NOT NULL AND o.refund_status <> 'none')
                       OR COALESCE(o.refund_amount_cents, 0) > 0
                  THEN COALESCE(o.refund_amount_cents, 0) ELSE 0 END)          AS refund_cents,
         bool_or(EXISTS (
           SELECT 1 FROM public.line_items_raw li
           WHERE li.stripe_checkout_session_id = o.stripe_checkout_session_id
             AND li.product_id IS NULL))                                        AS has_unmapped_line
  FROM public.orders_raw o
  WHERE o.kk_order_id IN (SELECT kk_order_id FROM ord)
  GROUP BY o.kk_order_id
),
prof AS (
  SELECT p.kk_order_id,
         bool_and(p.finance_status IN ('complete', 'estimated_no_ad_fee')) AS settled,
         sum(p.ebay_net_profit_cents)                                      AS net_profit_cents
  FROM public.v_ebay_order_profit p
  WHERE p.kk_order_id IN (SELECT kk_order_id FROM ord)
  GROUP BY p.kk_order_id
),
judged AS (
  SELECT ord.sku, ord.kk_order_id, ord.units, ord.sold_at,
         prof.net_profit_cents - COALESCE(raw.refund_cents, 0) AS netted_profit_cents
  FROM ord
  JOIN prof ON prof.kk_order_id = ord.kk_order_id
  LEFT JOIN raw ON raw.kk_order_id = ord.kk_order_id
  WHERE ord.n_codes = 1
    AND prof.settled
    AND prof.net_profit_cents IS NOT NULL
    AND NOT COALESCE(raw.cancelled, false)
    AND NOT COALESCE(raw.has_unmapped_line, false)
)
SELECT 'check_1_negative_profit_single_sku_30d' AS check_name,
       j.sku,
       count(*)                     AS negative_orders,
       sum(j.units)                 AS units,
       sum(j.netted_profit_cents)   AS netted_profit_cents,
       min(j.netted_profit_cents)   AS worst_order_cents,
       max(j.sold_at)               AS last_sold_at
FROM judged j
WHERE j.netted_profit_cents < 0
GROUP BY j.sku
ORDER BY sum(j.netted_profit_cents) ASC, j.sku ASC;

-- ----------------------------------------------------------------
-- check_2_unsettled_finance_lag_7d
-- Expected: informational (sizes the 48h settlement grace).
-- Non-cancelled eBay orders from the last 7 days whose finance_status
-- is NOT settled yet, by status and age.
-- ----------------------------------------------------------------
SELECT 'check_2_unsettled_finance_lag_7d' AS check_name,
       p.finance_status,
       count(*)                                                           AS orders,
       round((extract(epoch FROM (now() - min(o.order_date))) / 3600.0)::numeric, 1) AS oldest_age_hours,
       round((extract(epoch FROM (now() - max(o.order_date))) / 3600.0)::numeric, 1) AS newest_age_hours
FROM public.v_ebay_order_profit p
JOIN public.orders_raw o
  ON o.stripe_checkout_session_id = p.stripe_checkout_session_id
WHERE o.order_date >= now() - interval '7 days'
  AND p.finance_status NOT IN ('complete', 'estimated_no_ad_fee')
  AND NOT (o.refund_status = 'full'
           AND COALESCE(o.refund_reason, 'cancelled_before_ship') = 'cancelled_before_ship')
GROUP BY p.finance_status
ORDER BY p.finance_status;

-- ----------------------------------------------------------------
-- check_3_overdue_active
-- Expected: overdue = 0. Active rows more than 48h past
-- window_ends_at (and past any settlement_grace_until) mean the
-- nightly evaluator is not closing them.
-- ----------------------------------------------------------------
SELECT 'check_3_overdue_active' AS check_name,
       count(*) AS overdue,
       COALESCE(array_agg(e.sku || ' ' || e.lever || ' ends ' || e.window_ends_at::text
                          ORDER BY e.window_ends_at)
                FILTER (WHERE e.id IS NOT NULL), ARRAY[]::text[]) AS rows
FROM public.brain_experiments e
WHERE NOT e.is_test
  AND e.status = 'active'
  AND e.window_ends_at < now() - interval '48 hours'
  AND (e.settlement_grace_until IS NULL OR e.settlement_grace_until < now());

-- ----------------------------------------------------------------
-- check_4_stale_proposed
-- Expected: stale = 0 (the evaluator sweeps >14d unactivated
-- non-season/supplier proposals to cancelled). season/supplier holds
-- are listed separately as informational.
-- ----------------------------------------------------------------
SELECT 'check_4_stale_proposed' AS check_name,
       count(*) FILTER (WHERE e.lever NOT IN ('season', 'supplier')) AS stale,
       count(*) FILTER (WHERE e.lever IN ('season', 'supplier'))     AS held_season_supplier,
       COALESCE(array_agg(e.sku || ' ' || e.lever || ' since ' || e.created_at::date::text
                          ORDER BY e.created_at)
                FILTER (WHERE e.lever NOT IN ('season', 'supplier')), ARRAY[]::text[]) AS stale_rows
FROM public.brain_experiments e
WHERE NOT e.is_test
  AND e.status = 'proposed'
  AND e.created_at < now() - interval '14 days';

-- ----------------------------------------------------------------
-- check_5_open_on_do_not_list
-- Expected: violations = 0. Open (proposed/active) rows on a SKU whose
-- ebay_do_not_list is not explicitly false (true or NULL, fail closed),
-- or whose SKU has no products row at all.
-- ----------------------------------------------------------------
SELECT 'check_5_open_on_do_not_list' AS check_name,
       count(*) AS violations,
       COALESCE(array_agg(e.sku || ' ' || e.status || ' ' || e.lever
                          || CASE WHEN p.id IS NULL THEN ' (no product)' ELSE '' END
                          ORDER BY e.sku)
                FILTER (WHERE e.id IS NOT NULL), ARRAY[]::text[]) AS rows
FROM public.brain_experiments e
LEFT JOIN public.products p ON p.code = e.sku
WHERE NOT e.is_test
  AND e.status IN ('proposed', 'active')
  AND p.ebay_do_not_list IS DISTINCT FROM false;

-- ----------------------------------------------------------------
-- check_6_unlinked_decisions
-- Expected: unlinked = 0 and mismatched = 0. Every real experiment
-- carries a decision_id; the decision status must match the Plan 05
-- map (proposed -> proposed|approved, active|kept -> acted,
-- reverted -> reverted, inconclusive -> inconclusive,
-- cancelled -> dismissed|expired|failed, skipped -> any closed).
-- ----------------------------------------------------------------
SELECT 'check_6_unlinked_decisions' AS check_name,
       count(*) FILTER (WHERE e.decision_id IS NULL)                     AS unlinked,
       count(*) FILTER (WHERE e.decision_id IS NOT NULL AND d.id IS NULL) AS dangling,
       count(*) FILTER (
         WHERE d.id IS NOT NULL AND NOT (
              (e.status = 'proposed'     AND d.status IN ('proposed', 'approved'))
           OR (e.status IN ('active', 'kept') AND d.status = 'acted')
           OR (e.status = 'reverted'     AND d.status = 'reverted')
           OR (e.status = 'inconclusive' AND d.status = 'inconclusive')
           OR (e.status = 'cancelled'    AND d.status IN ('dismissed', 'expired', 'failed'))
           OR (e.status = 'skipped')
         ))                                                              AS mismatched,
       COALESCE(array_agg(e.sku || ' exp=' || e.status || ' dec=' || COALESCE(d.status, 'null'))
                FILTER (WHERE e.decision_id IS NULL OR d.id IS NULL OR NOT (
              (e.status = 'proposed'     AND d.status IN ('proposed', 'approved'))
           OR (e.status IN ('active', 'kept') AND d.status = 'acted')
           OR (e.status = 'reverted'     AND d.status = 'reverted')
           OR (e.status = 'inconclusive' AND d.status = 'inconclusive')
           OR (e.status = 'cancelled'    AND d.status IN ('dismissed', 'expired', 'failed'))
           OR (e.status = 'skipped'))), ARRAY[]::text[])                AS rows
FROM public.brain_experiments e
LEFT JOIN public.brain_decisions d ON d.id = e.decision_id
WHERE NOT e.is_test;

-- ----------------------------------------------------------------
-- check_7_pending_manual_reverts
-- Expected: informational; each row waits on Justin (bell Undo or a
-- manual channel undo). revert_pending = reverted AND
-- reverted_on_channel_at IS NULL.
-- ----------------------------------------------------------------
SELECT 'check_7_pending_manual_reverts' AS check_name,
       h.sku,
       h.platform,
       h.lever,
       h.change_text,
       h.harm_reason,
       h.closed_at,
       h.revert_eligible,
       h.decision_id
FROM public.v_brain_experiments_history h
WHERE h.revert_pending
ORDER BY h.closed_at ASC NULLS LAST, h.sku ASC;
