-- TIEOUT.sql - plan brain/25-profit-sot-audit, phase 7.
--
-- SELECT only. No INSERT, UPDATE, DELETE, DDL, or function call that writes.
-- Not run by the phase 7 worker. Phase 13 runs it read-only:
--   node scripts/supabase/brain-exec-sql.mjs --file docs/plans/brain/25-profit-sot-audit/TIEOUT.sql
-- Needs the three 20270212 migrations applied (phase 12).
--
-- Sample (15 rows, newest first by order_date):
--   5 eBay   : stripe_checkout_session_id LIKE 'ebay_%' AND finance_status = 'complete'
--   5 site   : stripe_checkout_session_id LIKE 'cs_live_%' OR 'cs_test_%'
--   5 multi  : line_count > 1, any channel, not already in the eBay or site picks
--
-- Checks:
--   Q1 per row : parts.profit_cents vs v_order_summary_plus.profit_cents within 1 cent
--   Q2         : every eBay session with finance_status = 'estimated' has NULL profit_cents
--                in both views (no fallthrough to v_order_financials)
--   Q3         : one summary row; overall_pass must be true
--
-- Columns are ids, channel, status, and cents only. No buyer name, email, or address.

-- Q1: 15-row sample with per-row tie-out
WITH parts AS (
  SELECT p.*
  FROM public.v_brain_order_profit_parts p
),
ebay_pick AS (
  SELECT stripe_checkout_session_id, 'ebay_complete'::text AS sample_group
  FROM parts
  WHERE stripe_checkout_session_id LIKE 'ebay_%'
    AND finance_status = 'complete'
  ORDER BY order_date DESC NULLS LAST, stripe_checkout_session_id
  LIMIT 5
),
site_pick AS (
  SELECT stripe_checkout_session_id, 'site'::text AS sample_group
  FROM parts
  WHERE stripe_checkout_session_id LIKE 'cs_live_%'
     OR stripe_checkout_session_id LIKE 'cs_test_%'
  ORDER BY order_date DESC NULLS LAST, stripe_checkout_session_id
  LIMIT 5
),
multi_pick AS (
  SELECT stripe_checkout_session_id, 'multi_line'::text AS sample_group
  FROM parts
  WHERE line_count > 1
    AND stripe_checkout_session_id NOT IN (SELECT stripe_checkout_session_id FROM ebay_pick)
    AND stripe_checkout_session_id NOT IN (SELECT stripe_checkout_session_id FROM site_pick)
  ORDER BY order_date DESC NULLS LAST, stripe_checkout_session_id
  LIMIT 5
),
sample AS (
  SELECT * FROM ebay_pick
  UNION ALL SELECT * FROM site_pick
  UNION ALL SELECT * FROM multi_pick
)
SELECT
  s.sample_group,
  p.stripe_checkout_session_id,
  p.order_date,
  p.channel,
  p.finance_status,
  p.line_count,
  p.earnings_cents,
  p.sale_fee_cents,
  p.per_order_ad_fee_cents,
  p.label_cost_cents,
  p.landed_cpi_cents,
  p.refund_amount_cents,
  p.stripe_fee_cents,
  p.profit_cents                                   AS parts_profit_cents,
  o.profit_cents                                   AS sot_profit_cents,
  (p.profit_cents - o.profit_cents)                AS diff_cents,
  CASE
    WHEN p.profit_cents IS NULL AND o.profit_cents IS NULL THEN true
    WHEN p.profit_cents IS NULL OR  o.profit_cents IS NULL THEN false
    ELSE abs(p.profit_cents - o.profit_cents) <= 1
  END                                              AS tie_out_pass
FROM sample s
JOIN parts p                        USING (stripe_checkout_session_id)
JOIN public.v_order_summary_plus o  USING (stripe_checkout_session_id)
ORDER BY
  CASE s.sample_group WHEN 'ebay_complete' THEN 1 WHEN 'site' THEN 2 ELSE 3 END,
  p.order_date DESC NULLS LAST;

-- Q2: estimated eBay sessions must have NULL profit (no fee-blind fallthrough)
SELECT
  ep.stripe_checkout_session_id,
  ep.finance_status,
  o.profit_cents                                   AS sot_profit_cents,
  p.profit_cents                                   AS parts_profit_cents,
  f.profit_cents                                   AS fee_blind_fallback_cents,
  (o.profit_cents IS NULL AND p.profit_cents IS NULL) AS estimated_null_pass
FROM public.v_ebay_order_profit ep
JOIN public.v_order_summary_plus o          USING (stripe_checkout_session_id)
LEFT JOIN public.v_brain_order_profit_parts p USING (stripe_checkout_session_id)
LEFT JOIN public.v_order_financials f       USING (stripe_checkout_session_id)
WHERE ep.finance_status = 'estimated'
ORDER BY o.order_date DESC NULLS LAST
LIMIT 50;

-- Q3: one-row summary for EVIDENCE.md
WITH all_rows AS (
  SELECT
    p.stripe_checkout_session_id,
    p.channel,
    p.finance_status,
    p.line_count,
    p.order_date,
    p.profit_cents AS parts_profit_cents,
    o.profit_cents AS sot_profit_cents
  FROM public.v_brain_order_profit_parts p
  JOIN public.v_order_summary_plus o USING (stripe_checkout_session_id)
),
row_check AS (
  SELECT
    *,
    CASE
      WHEN parts_profit_cents IS NULL AND sot_profit_cents IS NULL THEN true
      WHEN parts_profit_cents IS NULL OR  sot_profit_cents IS NULL THEN false
      ELSE abs(parts_profit_cents - sot_profit_cents) <= 1
    END AS tie_out_pass
  FROM all_rows
),
win30 AS (
  SELECT * FROM row_check WHERE order_date >= (now() - interval '30 days')
),
est AS (
  SELECT
    COUNT(*)                                                   AS estimated_ebay_rows,
    COUNT(*) FILTER (WHERE sot_profit_cents IS NOT NULL
                        OR parts_profit_cents IS NOT NULL)     AS estimated_ebay_non_null
  FROM row_check
  WHERE stripe_checkout_session_id LIKE 'ebay_%'
    AND finance_status = 'estimated'
)
SELECT
  (SELECT COUNT(*) FROM row_check WHERE channel = 'ebay' AND finance_status = 'complete') AS ebay_complete_available,
  (SELECT COUNT(*) FROM row_check WHERE channel = 'site')                                 AS site_available,
  (SELECT COUNT(*) FROM row_check WHERE line_count > 1)                                   AS multi_line_available,
  (SELECT COUNT(*) FROM row_check WHERE NOT tie_out_pass)                                 AS all_time_row_failures,
  (SELECT COUNT(*) FROM win30)                                                             AS win30_rows,
  (SELECT COUNT(*) FROM win30 WHERE NOT tie_out_pass)                                     AS win30_row_failures,
  (SELECT COALESCE(SUM(parts_profit_cents), 0) FROM win30)                                AS win30_parts_total_cents,
  (SELECT COALESCE(SUM(sot_profit_cents), 0) FROM win30)                                  AS win30_sot_total_cents,
  (SELECT COALESCE(SUM(parts_profit_cents), 0) - COALESCE(SUM(sot_profit_cents), 0) FROM win30) AS win30_total_diff_cents,
  est.estimated_ebay_rows,
  est.estimated_ebay_non_null,
  (
    (SELECT COUNT(*) FROM row_check WHERE NOT tie_out_pass) = 0
    AND abs((SELECT COALESCE(SUM(parts_profit_cents), 0) - COALESCE(SUM(sot_profit_cents), 0) FROM win30)) <= 100
    AND est.estimated_ebay_non_null = 0
  )                                                                                        AS overall_pass
FROM est;
