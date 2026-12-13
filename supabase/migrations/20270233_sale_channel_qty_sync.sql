-- ================================================================
-- KK Brain sale channel qty sync (brain/48-sale-channel-qty-sync phase 2)
--
-- APPLIED 2026-12-13 (phase 6). Originally NOT APPLIED; applied in gated phase 6 (auto-approved t176u) via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270233_sale_channel_qty_sync.sql
-- Never supabase db push. Selftest after apply:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sale-channel-qty-sync-selftest.sql --expect-error brain_sale_channel_qty_sync_selftest_passed
-- Rollback: scripts/supabase/brain-sale-channel-qty-sync-rollback.sql
--
-- What this adds (README "Locked decisions"):
--   1. claim_inventory_sale_sync_jobs(p_limit, p_worker_id)  REPLACED
--      - at most one claimed job per variant
--      - skips a variant that already has a processing job
--      - risk-first: lowest queued available_qty (0 first), then available_at, created_at
--      - other pending jobs of a claimed variant -> skipped, last_error 'superseded'
--        (the claimed push re-reads current sellable at send time)
--      - FOR UPDATE SKIP LOCKED, limit clamped 1..50, service role only
--      - result rows returned in risk order
--   2. reclaim_stale_inventory_sale_sync_jobs(p_minutes default 15)
--      processing older than p_minutes -> pending, lock cleared; returns count
--   3. sale_sync_raises_today()  raises done today (America/New_York day):
--      jobs succeeded/partial whose last_result.direction = 'raise'
--      (the worker stores direction on last_result from phase 4)
--   4. enqueue_sale_sync_drift_jobs(p_max default 50)  drift scan: active eBay
--      cache qty <> available_qty_nonneg; skips do-not-list (fail closed),
--      site-only backorder, ended/unknown listings and variants with a pending or
--      processing job; lowers first, then raises within the remaining
--      daily_caps.sale_sync_raise room (0 when acts_enabled is not true).
--      Source 'kk', order id 'drift:<eastern_date>', line id = variant id,
--      key 'drift:<variant>:<eastern_date>:<hour>' (ON CONFLICT DO NOTHING).
--      Returns jsonb counts. Never writes a listing; the worker does.
--   5. v_sale_channel_sync_health  one row of queue counts, admin or service role
--      only (a signed-in non-admin sees 0 rows; anon has no grant).
--   6. brain_settings.daily_caps.sale_sync_raise = 50 when absent (kept if set).
--
-- Functions: SECURITY DEFINER, search_path = public, EXECUTE service_role only
-- (PUBLIC, anon, authenticated revoked). No new table, no Edge function.
-- Re-apply safe: CREATE OR REPLACE everywhere; seed keeps an existing cap.
-- ================================================================

-- ---------------------------------------------------------------
-- 1. Claim: one job per variant, risk-first, supersede siblings
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_inventory_sale_sync_jobs(
  p_limit     integer DEFAULT 10,
  p_worker_id text DEFAULT 'worker'
)
RETURNS SETOF public.inventory_sale_sync_queue
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit  integer := GREATEST(1, LEAST(COALESCE(p_limit, 10), 50));
  v_worker text    := COALESCE(NULLIF(BTRIM(COALESCE(p_worker_id, '')), ''), 'worker');
  v_ids    uuid[];
BEGIN
  -- Lock every claimable pending row (other workers skip them), keep one
  -- row per variant (riskiest), then take the riskiest v_limit variants.
  WITH eligible AS (
    SELECT q.id, q.variant_id, q.available_qty, q.available_at, q.created_at
      FROM public.inventory_sale_sync_queue q
     WHERE q.status = 'pending'
       AND q.available_at <= now()
       AND NOT EXISTS (
             SELECT 1
               FROM public.inventory_sale_sync_queue p
              WHERE p.variant_id = q.variant_id
                AND p.status = 'processing'
           )
     FOR UPDATE OF q SKIP LOCKED
  ),
  one_per_variant AS (
    SELECT DISTINCT ON (e.variant_id)
           e.id, e.variant_id, e.available_qty, e.available_at, e.created_at
      FROM eligible e
     ORDER BY e.variant_id, e.available_qty ASC, e.available_at ASC, e.created_at ASC
  ),
  picked AS (
    SELECT o.id
      FROM one_per_variant o
     ORDER BY o.available_qty ASC, o.available_at ASC, o.created_at ASC
     LIMIT v_limit
  )
  SELECT array_agg(picked.id) INTO v_ids FROM picked;

  IF v_ids IS NULL OR cardinality(v_ids) = 0 THEN
    RETURN;
  END IF;

  UPDATE public.inventory_sale_sync_queue q
     SET status     = 'processing',
         locked_at  = now(),
         locked_by  = v_worker,
         updated_at = now()
   WHERE q.id = ANY (v_ids)
     AND q.status = 'pending';

  -- Superseded: the claimed push reads current sellable, so older or newer
  -- pending jobs for the same variant add nothing.
  UPDATE public.inventory_sale_sync_queue s
     SET status      = 'skipped',
         last_error  = 'superseded',
         last_result = COALESCE(s.last_result, '{}'::jsonb)
                       || jsonb_build_object('hint', 'superseded', 'superseded_by', c.id),
         locked_at   = NULL,
         locked_by   = NULL,
         updated_at  = now()
    FROM public.inventory_sale_sync_queue c
   WHERE c.id = ANY (v_ids)
     AND c.status = 'processing'
     AND s.variant_id = c.variant_id
     AND s.status = 'pending'
     AND s.id <> c.id;

  RETURN QUERY
  SELECT q.*
    FROM public.inventory_sale_sync_queue q
   WHERE q.id = ANY (v_ids)
     AND q.status = 'processing'
   ORDER BY q.available_qty ASC, q.available_at ASC, q.created_at ASC;
END;
$$;

COMMENT ON FUNCTION public.claim_inventory_sale_sync_jobs(integer, text) IS
  'Plan 48: claim pending sale sync jobs, one per variant, skip variants with a processing job, risk-first (queued qty 0 first), supersede other pending jobs of a claimed variant (skipped/superseded). SKIP LOCKED, limit 1..50. Service role only.';

REVOKE ALL ON FUNCTION public.claim_inventory_sale_sync_jobs(integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_inventory_sale_sync_jobs(integer, text) TO service_role;

-- ---------------------------------------------------------------
-- 2. Reclaim stuck processing jobs
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reclaim_stale_inventory_sale_sync_jobs(
  p_minutes integer DEFAULT 15
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_minutes integer := GREATEST(1, COALESCE(p_minutes, 15));
  v_count   integer := 0;
BEGIN
  UPDATE public.inventory_sale_sync_queue q
     SET status       = 'pending',
         locked_at    = NULL,
         locked_by    = NULL,
         available_at = now(),
         updated_at   = now(),
         metadata     = COALESCE(q.metadata, '{}'::jsonb)
                        || jsonb_build_object(
                             'reclaimed_count', COALESCE((q.metadata ->> 'reclaimed_count')::integer, 0) + 1,
                             'reclaimed_at', now(),
                             'reclaimed_from', q.locked_by
                           )
   WHERE q.status = 'processing'
     AND COALESCE(q.locked_at, q.updated_at) < now() - make_interval(mins => v_minutes);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

COMMENT ON FUNCTION public.reclaim_stale_inventory_sale_sync_jobs(integer) IS
  'Plan 48: processing sale sync jobs locked longer than p_minutes (default 15) return to pending with the lock cleared. Returns the count. Service role only.';

REVOKE ALL ON FUNCTION public.reclaim_stale_inventory_sale_sync_jobs(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reclaim_stale_inventory_sale_sync_jobs(integer) TO service_role;

-- ---------------------------------------------------------------
-- 3. Raises done today (Eastern day)
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sale_sync_raises_today()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(*)::integer
    FROM public.inventory_sale_sync_queue q
   WHERE q.status IN ('succeeded', 'partial')
     AND q.last_result ->> 'direction' = 'raise'
     AND q.updated_at >= (((now() AT TIME ZONE 'America/New_York')::date)::timestamp
                          AT TIME ZONE 'America/New_York');
$$;

COMMENT ON FUNCTION public.sale_sync_raises_today() IS
  'Plan 48: count of sale sync jobs that raised a listing today (America/New_York day): status succeeded/partial and last_result.direction = raise. Compared to brain_settings.daily_caps.sale_sync_raise. Service role only.';

REVOKE ALL ON FUNCTION public.sale_sync_raises_today() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sale_sync_raises_today() TO service_role;

-- ---------------------------------------------------------------
-- 4. Drift scan
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enqueue_sale_sync_drift_jobs(
  p_max integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_max            integer := GREATEST(1, LEAST(COALESCE(p_max, 50), 200));
  v_now_et         timestamp := now() AT TIME ZONE 'America/New_York';
  v_date           text;
  v_hour           text;
  v_acts           boolean;
  v_cap_raw        text;
  v_cap            integer;
  v_used           integer;
  v_open_raises    integer;
  v_raise_room     integer;
  v_lowers         integer := 0;
  v_raises         integer := 0;
  v_raise_drift    integer := 0;
BEGIN
  v_date := to_char(v_now_et, 'YYYY-MM-DD');
  v_hour := to_char(v_now_et, 'HH24');

  SELECT s.acts_enabled, s.daily_caps ->> 'sale_sync_raise'
    INTO v_acts, v_cap_raw
    FROM public.brain_settings s
   WHERE s.id = 1;

  -- Missing cap falls back to the seed (50), same as saleChannelSyncCore.resolveRaiseCap.
  v_cap := CASE WHEN v_cap_raw ~ '^\s*\d+\s*$' THEN btrim(v_cap_raw)::integer ELSE 50 END;
  v_used := public.sale_sync_raises_today();
  SELECT count(*)::integer INTO v_open_raises
    FROM public.inventory_sale_sync_queue q
   WHERE q.status IN ('pending', 'processing')
     AND q.metadata ->> 'direction' = 'raise';
  v_raise_room := CASE WHEN v_acts IS TRUE
                       THEN GREATEST(v_cap - v_used - v_open_raises, 0)
                       ELSE 0 END;

  CREATE TEMP TABLE IF NOT EXISTS pg_temp.sale_sync_drift_candidates (
    variant_id uuid PRIMARY KEY,
    product_id uuid,
    sellable   integer NOT NULL,
    ebay_qty   integer NOT NULL,
    direction  text NOT NULL
  ) ON COMMIT DROP;
  TRUNCATE pg_temp.sale_sync_drift_candidates;

  INSERT INTO pg_temp.sale_sync_drift_candidates (variant_id, product_id, sellable, ebay_qty, direction)
  SELECT DISTINCT ON (c.variant_id)
         c.variant_id,
         c.product_id,
         c.available_qty_nonneg,
         c.ebay_current_qty,
         CASE WHEN c.available_qty_nonneg < c.ebay_current_qty THEN 'lower' ELSE 'raise' END
    FROM public.v_inventory_channel_sync_candidates c
    JOIN public.products p ON p.id = c.product_id
   WHERE c.is_active IS TRUE
     AND NULLIF(btrim(COALESCE(c.ebay_listing_id, '')), '') IS NOT NULL
     AND lower(COALESCE(c.ebay_listing_status, 'not_listed')) <> ALL (
           ARRAY['not_listed', 'ended', 'out_of_stock', 'withdrawn', 'inactive']
         )
     AND c.ebay_current_qty IS NOT NULL
     AND c.available_qty_nonneg IS NOT NULL
     AND c.available_qty_nonneg <> c.ebay_current_qty
     AND p.ebay_do_not_list IS FALSE          -- fail closed: null counts as do-not-list
     AND p.site_only_backorder IS NOT TRUE
     AND NOT EXISTS (
           SELECT 1
             FROM public.inventory_sale_sync_queue q
            WHERE q.variant_id = c.variant_id
              AND q.status IN ('pending', 'processing')
         )
   ORDER BY c.variant_id;

  SELECT count(*)::integer INTO v_raise_drift
    FROM pg_temp.sale_sync_drift_candidates WHERE direction = 'raise';

  -- Lowers first (oversell protection): zero sellable first, then biggest gap.
  INSERT INTO public.inventory_sale_sync_queue (
    source_channel, target_channels, product_id, variant_id, available_qty,
    external_order_id, external_line_id, push_idempotency_key, sync_context, metadata
  )
  SELECT 'kk', ARRAY['ebay']::text[], d.product_id, d.variant_id, d.sellable,
         'drift:' || v_date, d.variant_id::text,
         'drift:' || d.variant_id::text || ':' || v_date || ':' || v_hour,
         jsonb_build_object('trigger_source', 'drift', 'trigger_reference_type', 'drift_scan'),
         jsonb_build_object('plan', 'brain/48', 'direction', 'lower',
                            'drift_ebay_qty', d.ebay_qty, 'drift_sellable', d.sellable)
    FROM pg_temp.sale_sync_drift_candidates d
   WHERE d.direction = 'lower'
   ORDER BY (d.sellable = 0) DESC, (d.ebay_qty - d.sellable) DESC, d.variant_id
   LIMIT v_max
  ON CONFLICT (push_idempotency_key) DO NOTHING;
  GET DIAGNOSTICS v_lowers = ROW_COUNT;

  -- Raises within the remaining cap room (never above sellable; worker re-reads).
  IF v_raise_room > 0 AND v_max - v_lowers > 0 THEN
    INSERT INTO public.inventory_sale_sync_queue (
      source_channel, target_channels, product_id, variant_id, available_qty,
      external_order_id, external_line_id, push_idempotency_key, sync_context, metadata
    )
    SELECT 'kk', ARRAY['ebay']::text[], d.product_id, d.variant_id, d.sellable,
           'drift:' || v_date, d.variant_id::text,
           'drift:' || d.variant_id::text || ':' || v_date || ':' || v_hour,
           jsonb_build_object('trigger_source', 'drift', 'trigger_reference_type', 'drift_scan'),
           jsonb_build_object('plan', 'brain/48', 'direction', 'raise',
                              'drift_ebay_qty', d.ebay_qty, 'drift_sellable', d.sellable)
      FROM pg_temp.sale_sync_drift_candidates d
     WHERE d.direction = 'raise'
     ORDER BY (d.sellable - d.ebay_qty) DESC, d.variant_id
     LIMIT LEAST(v_max - v_lowers, v_raise_room)
    ON CONFLICT (push_idempotency_key) DO NOTHING;
    GET DIAGNOSTICS v_raises = ROW_COUNT;
  END IF;

  TRUNCATE pg_temp.sale_sync_drift_candidates;

  RETURN jsonb_build_object(
    'eastern_date',     v_date,
    'hour',             v_hour,
    'lowers_enqueued',  v_lowers,
    'raises_enqueued',  v_raises,
    'raise_drift',      v_raise_drift,
    'raises_deferred',  GREATEST(v_raise_drift - v_raises, 0),
    'raise_cap',        v_cap,
    'raises_today',     v_used,
    'open_raise_jobs',  v_open_raises,
    'acts_enabled',     COALESCE(v_acts, false)
  );
END;
$$;

COMMENT ON FUNCTION public.enqueue_sale_sync_drift_jobs(integer) IS
  'Plan 48 drift scan: enqueue eBay qty fixes where the active eBay cache qty differs from available_qty_nonneg. Skips do-not-list (fail closed), site-only backorder, ended listings, variants with a pending/processing job. Lowers first, then raises within daily_caps.sale_sync_raise room (0 when acts_enabled is off). Key drift:<variant>:<eastern_date>:<hour>. Service role only; pg_cron every 15 min.';

REVOKE ALL ON FUNCTION public.enqueue_sale_sync_drift_jobs(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_sale_sync_drift_jobs(integer) TO service_role;

-- ---------------------------------------------------------------
-- 5. Health view (admin or service role only)
-- Not security_invoker: the queue table is service-role-only under RLS, so
-- the view reads as its owner and gates rows itself (plan 30 pattern).
-- ---------------------------------------------------------------
-- Phase 6 fix: security_invoker view (repo RLS audit rule); admins read the
-- queue through this admin-only SELECT policy, service role keeps ALL.
DROP POLICY IF EXISTS inventory_sale_sync_queue_admin_select ON public.inventory_sale_sync_queue;
CREATE POLICY inventory_sale_sync_queue_admin_select ON public.inventory_sale_sync_queue
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));
-- RLS already denied these; drop the stale broad grants (audit: no anon/PUBLIC leak).
REVOKE ALL ON TABLE public.inventory_sale_sync_queue FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.inventory_sale_sync_queue FROM authenticated;
GRANT SELECT ON TABLE public.inventory_sale_sync_queue TO authenticated;

CREATE OR REPLACE VIEW public.v_sale_channel_sync_health
WITH (security_invoker = true, security_barrier = true)
AS
WITH bounds AS (
  SELECT (((now() AT TIME ZONE 'America/New_York')::date)::timestamp
          AT TIME ZONE 'America/New_York') AS day_start
),
agg AS (
  SELECT
    count(*) FILTER (WHERE q.status = 'pending')                                        AS pending,
    count(*) FILTER (WHERE q.status = 'processing')                                     AS processing,
    count(*) FILTER (WHERE q.status = 'pending'
                       AND q.available_at < now() - interval '30 minutes')              AS stale_pending,
    count(*) FILTER (WHERE q.status = 'processing'
                       AND COALESCE(q.locked_at, q.updated_at) < now() - interval '15 minutes')
                                                                                        AS stuck_processing,
    count(*) FILTER (WHERE q.status = 'failed')                                         AS failed,
    count(*) FILTER (WHERE q.status = 'dead')                                           AS dead_total,
    count(*) FILTER (WHERE q.status = 'dead' AND q.updated_at >= b.day_start)           AS dead_today,
    count(*) FILTER (WHERE q.status = 'succeeded' AND q.updated_at >= b.day_start)      AS succeeded_today,
    count(*) FILTER (WHERE q.status = 'partial' AND q.updated_at >= b.day_start)        AS partial_today,
    count(*) FILTER (WHERE q.status = 'dry_run' AND q.updated_at >= b.day_start)        AS dry_run_today,
    count(*) FILTER (WHERE q.status = 'skipped' AND q.updated_at >= b.day_start)        AS skipped_today,
    count(*) FILTER (WHERE q.status = 'skipped' AND q.last_error = 'superseded'
                       AND q.updated_at >= b.day_start)                                 AS superseded_today,
    count(*) FILTER (WHERE q.status = 'skipped'
                       AND (q.last_error = 'raise_deferred' OR q.last_result ->> 'hint' = 'raise_deferred')
                       AND q.updated_at >= b.day_start)                                 AS raise_deferred_today,
    count(*) FILTER (WHERE q.status IN ('succeeded', 'partial')
                       AND q.last_result ->> 'direction' = 'raise'
                       AND q.updated_at >= b.day_start)                                 AS raises_today,
    count(*) FILTER (WHERE q.status IN ('succeeded', 'partial')
                       AND q.last_result ->> 'direction' = 'lower'
                       AND q.updated_at >= b.day_start)                                 AS lowers_today,
    count(*) FILTER (WHERE q.sync_context ->> 'trigger_source' = 'drift'
                       AND q.created_at >= b.day_start)                                 AS drift_enqueued_today,
    min(q.available_at) FILTER (WHERE q.status = 'pending')                             AS oldest_pending_at,
    max(q.created_at)                                                                   AS last_job_at,
    max(q.updated_at)                                                                   AS last_update_at
  FROM bounds b
  LEFT JOIN public.inventory_sale_sync_queue q ON true
  GROUP BY b.day_start
)
SELECT
  a.pending, a.processing, a.stale_pending, a.stuck_processing, a.failed,
  a.dead_total, a.dead_today, a.succeeded_today, a.partial_today, a.dry_run_today,
  a.skipped_today, a.superseded_today, a.raise_deferred_today,
  a.raises_today, a.lowers_today, a.drift_enqueued_today,
  CASE WHEN (s.daily_caps ->> 'sale_sync_raise') ~ '^\s*\d+\s*$'
       THEN btrim(s.daily_caps ->> 'sale_sync_raise')::integer
       ELSE 50 END                                                                      AS raise_cap,
  s.acts_enabled,
  a.oldest_pending_at, a.last_job_at, a.last_update_at
FROM agg a
LEFT JOIN public.brain_settings s ON s.id = 1
WHERE (COALESCE(public.is_admin(), false) OR auth.role() = 'service_role');

COMMENT ON VIEW public.v_sale_channel_sync_health IS
  'Plan 48: one row of sale channel qty sync queue health (pending, stale, stuck, dead, today counts by status, raises vs cap). Admin or service role only; a signed-in non-admin sees 0 rows; anon has no grant.';

REVOKE ALL ON TABLE public.v_sale_channel_sync_health FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_sale_channel_sync_health FROM authenticated;
GRANT SELECT ON TABLE public.v_sale_channel_sync_health TO authenticated;
GRANT SELECT ON TABLE public.v_sale_channel_sync_health TO service_role;

-- ---------------------------------------------------------------
-- 6. Seed daily_caps.sale_sync_raise = 50 when absent
-- ---------------------------------------------------------------
UPDATE public.brain_settings
   SET daily_caps = COALESCE(daily_caps, '{}'::jsonb) || jsonb_build_object('sale_sync_raise', 50),
       updated_at = now()
 WHERE id = 1
   AND NOT (COALESCE(daily_caps, '{}'::jsonb) ? 'sale_sync_raise');
