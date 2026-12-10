-- Plan brain/25-profit-sot-audit phase 6: trailing-30-day gate tracker.
-- Source of truth is v_order_summary_plus.profit_cents only (no second formula).
-- Slices match the Orders platform filter (applyPlatformFilter in js/admin/lineItemsOrders/api.js):
--   all  = every row (Amazon is counted here only)
--   ebay = stripe_checkout_session_id LIKE 'ebay_%'   (covers live ebay_api_ ids)
--   site = stripe_checkout_session_id LIKE 'cs_live_%' OR LIKE 'cs_test_%'   (Orders "kk" filter)
-- Null profit_cents rows are excluded from the sum and counted as pending.
-- Tool costs (Grok, Higgsfield, Amazon API ~$40/mo) are NOT subtracted; see tools_reminder.
-- No row limit. Not applied by the worker; phase 12 applies via brain-exec-sql.mjs.

DROP VIEW IF EXISTS public.v_brain_gate_tracker;

CREATE VIEW public.v_brain_gate_tracker
WITH (security_invoker = true) AS
WITH win AS (
  SELECT
    o.stripe_checkout_session_id,
    o.order_date,
    o.profit_cents
  FROM public.v_order_summary_plus o
  WHERE o.order_date >= (now() - interval '30 days')
),
tagged AS (
  SELECT w.*, 'all'::text AS slice, 1 AS slice_order FROM win w
  UNION ALL
  SELECT w.*, 'ebay'::text, 2 FROM win w
  WHERE w.stripe_checkout_session_id LIKE 'ebay_%'
  UNION ALL
  SELECT w.*, 'site'::text, 3 FROM win w
  WHERE w.stripe_checkout_session_id LIKE 'cs_live_%'
     OR w.stripe_checkout_session_id LIKE 'cs_test_%'
),
slices AS (
  SELECT * FROM (VALUES ('all'::text, 1), ('ebay'::text, 2), ('site'::text, 3)) AS v(slice, slice_order)
),
agg AS (
  SELECT
    s.slice,
    s.slice_order,
    COALESCE(SUM(t.profit_cents) FILTER (WHERE t.profit_cents IS NOT NULL), 0)::bigint AS profit_cents,
    COUNT(t.stripe_checkout_session_id)::integer                                       AS order_count,
    COUNT(t.stripe_checkout_session_id) FILTER (WHERE t.profit_cents IS NOT NULL)::integer AS priced_count,
    COUNT(t.stripe_checkout_session_id) FILTER (WHERE t.profit_cents IS NULL)::integer     AS pending_count
  FROM slices s
  LEFT JOIN tagged t ON t.slice = s.slice
  GROUP BY s.slice, s.slice_order
)
SELECT
  a.slice,
  a.slice_order,
  (now() - interval '30 days')                   AS window_start,
  now()                                          AS window_end,
  a.profit_cents,
  a.order_count,
  a.priced_count,
  a.pending_count,
  GREATEST(0, 10000 - a.profit_cents)::bigint    AS distance_to_100_cents,
  GREATEST(0, 15000 - a.profit_cents)::bigint    AS distance_to_150_cents,
  GREATEST(0, 20000 - a.profit_cents)::bigint    AS distance_to_200_cents,
  (a.profit_cents >= 10000)                      AS gate_100_cleared,
  (a.profit_cents >= 15000)                      AS gate_150_cleared,
  (a.profit_cents >= 20000)                      AS gate_200_cleared,
  'Order contribution only. Tools are not in this number (Grok/Super, Higgsfield, Amazon API about $40/mo). Pending orders are not counted.'::text
                                                 AS tools_reminder
FROM agg a;

COMMENT ON VIEW public.v_brain_gate_tracker IS
  'Plan 25 phase 6. Trailing 30 days on order_date. Sums v_order_summary_plus.profit_cents for all / ebay_% / cs_live_%|cs_test_%; null profit counted as pending. Tools not subtracted.';

REVOKE ALL ON public.v_brain_gate_tracker FROM PUBLIC;
REVOKE ALL ON public.v_brain_gate_tracker FROM anon;
GRANT SELECT ON public.v_brain_gate_tracker TO authenticated, service_role;
