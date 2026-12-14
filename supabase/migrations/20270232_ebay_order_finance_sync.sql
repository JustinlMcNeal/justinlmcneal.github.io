-- ================================================================
-- KK Brain eBay order and finance sync (brain/47-ebay-order-finance-sync phase 2)
--
-- NOT APPLIED. Applied only in gated phase 6 via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270232_ebay_order_finance_sync.sql
-- Never supabase db push. Selftest after apply:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-ebay-order-finance-sync-selftest.sql --expect-error brain_ebay_order_finance_sync_selftest_passed
-- Check (SELECT-only):
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-ebay-order-finance-sync-check.sql --split
-- Rollback: scripts/supabase/brain-ebay-order-finance-sync-rollback.sql
--
-- What this adds (README "Locked decisions"):
--   1. ebay_sync_runs   run log: job orders|finances, trigger
--      cron|poll|manual|after_orders|catchup, started/finished, ok, days_back,
--      counts jsonb, error <= 300 chars. No token, header or buyer data.
--   2. ebay_sync_locks  one row per held job lock (orders, finances).
--      Both tables: RLS on, admin SELECT (is_admin()), service role ALL,
--      anon and PUBLIC revoked, authenticated SELECT only (RLS filters).
--   3. acquire_ebay_sync_lock(job, owner) -> boolean
--      true when taken; false while another owner holds it; a lock older than
--      10 minutes is taken over. release_ebay_sync_lock(job, owner) -> boolean
--      deletes the row only for that owner. Service role only.
--   4. relink_ebay_finance_sessions() -> integer
--      finance rows whose session joins no order move to the order session for
--      their ebay_order_id: ebay_api_<orderId> preferred, else ebay_<orderId>.
--      Run once here; phase 5 finance sync links new rows the same way.
--   5. v_ebay_order_profit REPLACED, same columns in the same order
--      (dependent views v_brain_order_profit_parts and v_order_summary_plus kept):
--      - latest SALE row per session (transaction_date, then synced_at)
--      - label known: cost > 0, or cost 0/null and label_status not shipped
--        or label_purchased; shipped or label_purchased with cost 0/null is
--        unknown -> 'partial' when a SALE exists, net profit null
--      - canceled shipment -> 'canceled', full refund -> 'refunded', net
--        profit null (never settled sale profit); a partial refund amount is
--        subtracted from net profit
--      - security_invoker = true
--
-- Functions: SECURITY DEFINER, search_path = public, EXECUTE service_role only.
-- No Edge function. Re-apply safe: IF NOT EXISTS / CREATE OR REPLACE / DROP
-- POLICY IF EXISTS; the relink is idempotent.
-- ================================================================

-- ---------------------------------------------------------------
-- 1. Run log
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ebay_sync_runs (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job          text NOT NULL CHECK (job IN ('orders', 'finances')),
  trigger      text NOT NULL CHECK (trigger IN ('cron', 'poll', 'manual', 'after_orders', 'catchup')),
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz,
  ok           boolean,
  days_back    integer CHECK (days_back IS NULL OR days_back BETWEEN 0 AND 365),
  counts       jsonb NOT NULL DEFAULT '{}'::jsonb,
  error        text CHECK (error IS NULL OR char_length(error) <= 300),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ebay_sync_runs_job_started_idx
  ON public.ebay_sync_runs (job, started_at DESC);
CREATE INDEX IF NOT EXISTS ebay_sync_runs_job_trigger_started_idx
  ON public.ebay_sync_runs (job, trigger, started_at DESC);

COMMENT ON TABLE public.ebay_sync_runs IS
  'Plan 47: one row per ebay-sync-orders / ebay-sync-finances run (job, trigger, start, finish, ok, days_back, counts, error <= 300 chars). No token, header or buyer data. Admin SELECT, service role ALL.';

-- ---------------------------------------------------------------
-- 2. Job locks
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ebay_sync_locks (
  job          text PRIMARY KEY CHECK (job IN ('orders', 'finances')),
  owner        text NOT NULL CHECK (char_length(owner) BETWEEN 1 AND 120),
  acquired_at  timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.ebay_sync_locks IS
  'Plan 47: held eBay sync job locks (orders, finances). Poll and full order sync share orders. Stale after 10 minutes. Use acquire_ebay_sync_lock / release_ebay_sync_lock.';

-- RLS + grants for both tables
ALTER TABLE public.ebay_sync_runs  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ebay_sync_locks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ebay_sync_runs_admin_select ON public.ebay_sync_runs;
CREATE POLICY ebay_sync_runs_admin_select ON public.ebay_sync_runs
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS ebay_sync_runs_service_all ON public.ebay_sync_runs;
CREATE POLICY ebay_sync_runs_service_all ON public.ebay_sync_runs
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS ebay_sync_locks_admin_select ON public.ebay_sync_locks;
CREATE POLICY ebay_sync_locks_admin_select ON public.ebay_sync_locks
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS ebay_sync_locks_service_all ON public.ebay_sync_locks;
CREATE POLICY ebay_sync_locks_service_all ON public.ebay_sync_locks
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.ebay_sync_runs  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ebay_sync_locks FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ebay_sync_runs  TO authenticated;
GRANT SELECT ON TABLE public.ebay_sync_locks TO authenticated;
GRANT ALL ON TABLE public.ebay_sync_runs  TO service_role;
GRANT ALL ON TABLE public.ebay_sync_locks TO service_role;

-- ---------------------------------------------------------------
-- 3. Lock helpers
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.acquire_ebay_sync_lock(
  p_job   text,
  p_owner text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner text := left(NULLIF(BTRIM(COALESCE(p_owner, '')), ''), 120);
  v_got   text;
BEGIN
  IF p_job IS NULL OR p_job NOT IN ('orders', 'finances') THEN
    RAISE EXCEPTION 'ebay_sync_lock: unknown job %', p_job USING ERRCODE = '22023';
  END IF;
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'ebay_sync_lock: owner required' USING ERRCODE = '22023';
  END IF;

  -- Free -> insert. Held -> update only when stale (10 minutes); otherwise
  -- the conflict update is skipped and nothing is returned.
  INSERT INTO public.ebay_sync_locks AS l (job, owner, acquired_at)
  VALUES (p_job, v_owner, now())
  ON CONFLICT (job) DO UPDATE
     SET owner = EXCLUDED.owner,
         acquired_at = EXCLUDED.acquired_at
   WHERE l.acquired_at < now() - interval '10 minutes'
  RETURNING l.owner INTO v_got;

  RETURN v_got IS NOT NULL AND v_got = v_owner;
END;
$$;

COMMENT ON FUNCTION public.acquire_ebay_sync_lock(text, text) IS
  'Plan 47: take the eBay sync lock for job orders|finances. True when taken; false while another owner holds a lock younger than 10 minutes; a stale lock is taken over. Service role only.';

CREATE OR REPLACE FUNCTION public.release_ebay_sync_lock(
  p_job   text,
  p_owner text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner text := left(NULLIF(BTRIM(COALESCE(p_owner, '')), ''), 120);
  v_n     integer;
BEGIN
  IF v_owner IS NULL THEN
    RETURN false;
  END IF;
  DELETE FROM public.ebay_sync_locks
   WHERE job = p_job
     AND owner = v_owner;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n > 0;
END;
$$;

COMMENT ON FUNCTION public.release_ebay_sync_lock(text, text) IS
  'Plan 47: release the eBay sync lock for job only when p_owner holds it. True when released. Service role only.';

REVOKE ALL ON FUNCTION public.acquire_ebay_sync_lock(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_ebay_sync_lock(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.acquire_ebay_sync_lock(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_ebay_sync_lock(text, text) TO service_role;

-- ---------------------------------------------------------------
-- 4. Finance session relink
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.relink_ebay_finance_sessions()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_n integer;
BEGIN
  WITH cand AS (
    SELECT f.id,
           CASE
             WHEN EXISTS (SELECT 1 FROM public.orders_raw o
                           WHERE o.stripe_checkout_session_id = 'ebay_api_' || BTRIM(f.ebay_order_id))
               THEN 'ebay_api_' || BTRIM(f.ebay_order_id)
             WHEN EXISTS (SELECT 1 FROM public.orders_raw o
                           WHERE o.stripe_checkout_session_id = 'ebay_' || BTRIM(f.ebay_order_id))
               THEN 'ebay_' || BTRIM(f.ebay_order_id)
           END AS target
      FROM public.ebay_finance_transactions f
     WHERE NULLIF(BTRIM(COALESCE(f.ebay_order_id, '')), '') IS NOT NULL
       AND (f.stripe_checkout_session_id IS NULL
            OR NOT EXISTS (SELECT 1 FROM public.orders_raw o
                            WHERE o.stripe_checkout_session_id = f.stripe_checkout_session_id))
  )
  UPDATE public.ebay_finance_transactions f
     SET stripe_checkout_session_id = c.target,
         updated_at = now()
    FROM cand c
   WHERE f.id = c.id
     AND c.target IS NOT NULL
     AND f.stripe_checkout_session_id IS DISTINCT FROM c.target;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

COMMENT ON FUNCTION public.relink_ebay_finance_sessions() IS
  'Plan 47: finance rows whose session joins no order move to ebay_api_<orderId> when that order exists, else ebay_<orderId>. Rows that already join an order are untouched. Returns rows moved. Service role only.';

REVOKE ALL ON FUNCTION public.relink_ebay_finance_sessions() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.relink_ebay_finance_sessions() TO service_role;

SELECT public.relink_ebay_finance_sessions() AS finance_rows_relinked;

-- ---------------------------------------------------------------
-- 5. v_ebay_order_profit (same columns, same order)
-- ---------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_ebay_order_profit
WITH (security_invoker = true)
AS
WITH sale_txn AS (
  -- Latest SALE row per session: transaction_date, then synced_at.
  SELECT DISTINCT ON (t.stripe_checkout_session_id)
         t.stripe_checkout_session_id,
         t.ebay_order_id,
         t.amount_cents          AS sale_amount_cents,
         t.total_fee_cents       AS sale_fee_cents,
         t.fee_final_value_cents,
         t.fee_regulatory_cents,
         t.fee_international_cents,
         t.fee_other_cents,
         t.fee_breakdown         AS sale_fee_breakdown,
         t.transaction_date      AS finance_synced_at
    FROM public.ebay_finance_transactions t
   WHERE t.transaction_type = 'SALE'::text
     AND t.stripe_checkout_session_id IS NOT NULL
   ORDER BY t.stripe_checkout_session_id,
            t.transaction_date DESC NULLS LAST,
            t.synced_at DESC NULLS LAST,
            t.id
), order_charges AS (
  SELECT t.stripe_checkout_session_id,
         sum(t.amount_cents) AS total_charge_cents,
         jsonb_agg(jsonb_build_object(
           'transaction_id', t.transaction_id,
           'amount_cents',   t.amount_cents,
           'fee_breakdown',  t.fee_breakdown)) AS charge_rows
    FROM public.ebay_finance_transactions t
   WHERE t.transaction_type = 'NON_SALE_CHARGE'::text
   GROUP BY t.stripe_checkout_session_id
), item_costs AS (
  SELECT li.stripe_checkout_session_id,
         round(sum(public.order_line_cpi_usd(p.unit_cost, pv.unit_cost_override_cents::numeric, p.weight_g)
                   * li.quantity::numeric) * 100::numeric)::integer AS product_cost_cents
    FROM public.line_items_raw li
    LEFT JOIN public.products p ON p.code = li.product_id
    LEFT JOIN public.product_variants pv
           ON pv.product_id = p.id
          AND NULLIF(TRIM(BOTH FROM li.variant), ''::text) IS NOT NULL
          AND lower(TRIM(BOTH FROM pv.option_value)) = lower(TRIM(BOTH FROM li.variant))
   GROUP BY li.stripe_checkout_session_id
), base AS (
  SELECT o.stripe_checkout_session_id,
         o.kk_order_id,
         o.subtotal_paid_cents,
         o.tax_cents,
         o.total_paid_cents,
         o.refund_amount_cents,
         st.sale_amount_cents,
         st.sale_fee_cents,
         st.fee_final_value_cents,
         st.fee_regulatory_cents,
         st.fee_international_cents,
         st.fee_other_cents,
         st.sale_fee_breakdown,
         st.finance_synced_at,
         oc.total_charge_cents,
         oc.charge_rows,
         ic.product_cost_cents,
         fs.label_cost_cents,
         (fs.id IS NOT NULL) AS has_shipment,
         -- Label known: cost > 0, or cost 0/null and not shipped/label_purchased.
         (COALESCE(fs.label_cost_cents, 0) > 0
          OR COALESCE(fs.label_status, ''::text) NOT IN ('shipped', 'label_purchased')) AS label_known,
         (COALESCE(fs.label_status, ''::text) = 'cancelled')  AS is_canceled,
         (COALESCE(o.refund_status, ''::text) = 'full')       AS is_refunded
    FROM public.orders_raw o
    LEFT JOIN sale_txn st      ON st.stripe_checkout_session_id = o.stripe_checkout_session_id
    LEFT JOIN order_charges oc ON oc.stripe_checkout_session_id = o.stripe_checkout_session_id
    LEFT JOIN item_costs ic    ON ic.stripe_checkout_session_id = o.stripe_checkout_session_id
    LEFT JOIN public.fulfillment_shipments fs ON fs.stripe_checkout_session_id = o.stripe_checkout_session_id
   WHERE o.stripe_checkout_session_id ~~ 'ebay_api_%'::text
      OR o.stripe_checkout_session_id ~~ 'ebay_%'::text
)
SELECT b.stripe_checkout_session_id,
       b.kk_order_id,
       b.subtotal_paid_cents AS buyer_subtotal_cents,
       b.tax_cents           AS buyer_tax_cents,
       b.total_paid_cents    AS buyer_total_cents,
       b.sale_amount_cents,
       b.sale_fee_cents,
       b.fee_final_value_cents,
       b.fee_regulatory_cents,
       b.fee_international_cents,
       b.fee_other_cents,
       b.sale_fee_breakdown,
       b.finance_synced_at,
       COALESCE(b.total_charge_cents, 0::bigint) AS per_order_ad_fee_cents,
       b.charge_rows AS ad_fee_breakdown,
       CASE
         WHEN b.sale_amount_cents IS NOT NULL
           THEN b.sale_amount_cents - COALESCE(b.total_charge_cents, 0::bigint)
         ELSE NULL::bigint
       END AS ebay_order_earnings_cents,
       CASE
         WHEN b.sale_amount_cents IS NOT NULL
           THEN b.sale_fee_cents + COALESCE(b.total_charge_cents, 0::bigint)
         ELSE NULL::bigint
       END AS ebay_total_fee_cents,
       COALESCE(b.product_cost_cents, 0) AS product_cost_cents,
       b.label_cost_cents AS shippo_label_cost_cents,
       CASE
         WHEN b.is_canceled OR b.is_refunded THEN NULL::bigint
         WHEN b.sale_amount_cents IS NOT NULL
          AND (b.total_charge_cents IS NOT NULL OR b.finance_synced_at < (now() - '01:00:00'::interval))
          AND b.label_known
           THEN b.sale_amount_cents
                - COALESCE(b.total_charge_cents, 0::bigint)
                - COALESCE(b.product_cost_cents, 0)
                - COALESCE(b.label_cost_cents, 0)
                - COALESCE(b.refund_amount_cents, 0)
         ELSE NULL::bigint
       END AS ebay_net_profit_cents,
       CASE
         WHEN b.is_canceled THEN 'canceled'::text
         WHEN b.is_refunded THEN 'refunded'::text
         WHEN b.sale_amount_cents IS NOT NULL AND b.total_charge_cents IS NOT NULL AND b.label_known
           THEN 'complete'::text
         WHEN b.sale_amount_cents IS NOT NULL AND b.total_charge_cents IS NULL
          AND b.finance_synced_at >= (now() - '01:00:00'::interval) AND b.label_known
           THEN 'estimated'::text
         WHEN b.sale_amount_cents IS NOT NULL AND b.total_charge_cents IS NULL
          AND b.finance_synced_at < (now() - '01:00:00'::interval) AND b.label_known
           THEN 'estimated_no_ad_fee'::text
         WHEN b.sale_amount_cents IS NOT NULL AND NOT b.label_known
           THEN 'partial'::text
         WHEN b.sale_amount_cents IS NULL AND b.has_shipment AND b.label_known
           THEN 'pending_finances'::text
         ELSE 'missing'::text
       END AS finance_status
  FROM base b;

COMMENT ON VIEW public.v_ebay_order_profit IS
  'Plan 47: eBay order profit. Latest SALE per session; label known = cost > 0 or not shipped/label_purchased; shipped/label_purchased with cost 0/null -> partial; canceled/refunded never settled. security_invoker.';


-- Phase 6 grant fix: view is read-only for authenticated (RLS via security_invoker); anon/PUBLIC denied.
REVOKE ALL ON TABLE public.v_ebay_order_profit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.v_ebay_order_profit TO authenticated;
GRANT ALL ON TABLE public.v_ebay_order_profit TO service_role;

NOTIFY pgrst, 'reload schema';
