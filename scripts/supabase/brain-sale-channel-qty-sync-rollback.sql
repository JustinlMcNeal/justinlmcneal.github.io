-- ================================================================
-- KK Brain sale channel qty sync - rollback
-- (brain/48-sale-channel-qty-sync phase 2)
-- Undoes supabase/migrations/20270233_sale_channel_qty_sync.sql:
--   unschedules the plan 48 crons (if scheduled), drops the drift scan,
--   reclaim, raises-today functions and the health view, restores the
--   061B.2 claim function (FIFO, no per-variant rule), removes
--   daily_caps.sale_sync_raise. Queue rows are kept.
-- Re-schedule the old worker cron with supabase/SETUP_SALE_CHANNEL_SYNC_CRON.sql
-- history if needed (every 10 min). Redeploy the pre-plan-48 worker first,
-- since the plan 48 worker calls reclaim_stale_inventory_sale_sync_jobs.
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sale-channel-qty-sync-rollback.sql
-- ================================================================

DO $rb$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    PERFORM cron.unschedule(j.jobid)
       FROM cron.job j
      WHERE j.jobname IN ('process-sale-channel-sync-queue-every-2m', 'sale-channel-sync-drift-every-15m');
  END IF;
END
$rb$;

DROP VIEW IF EXISTS public.v_sale_channel_sync_health;
DROP POLICY IF EXISTS inventory_sale_sync_queue_admin_select ON public.inventory_sale_sync_queue;
DROP FUNCTION IF EXISTS public.enqueue_sale_sync_drift_jobs(integer);
DROP FUNCTION IF EXISTS public.sale_sync_raises_today();
DROP FUNCTION IF EXISTS public.reclaim_stale_inventory_sale_sync_jobs(integer);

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
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 10), 50));
BEGIN
  RETURN QUERY
  WITH picked AS (
    SELECT q.id
    FROM public.inventory_sale_sync_queue q
    WHERE q.status = 'pending'
      AND q.available_at <= now()
    ORDER BY q.available_at ASC, q.created_at ASC
    FOR UPDATE SKIP LOCKED
    LIMIT v_limit
  ),
  updated AS (
    UPDATE public.inventory_sale_sync_queue q
    SET
      status = 'processing',
      locked_at = now(),
      locked_by = NULLIF(BTRIM(COALESCE(p_worker_id, 'worker')), ''),
      updated_at = now()
    FROM picked
    WHERE q.id = picked.id
      AND q.status = 'pending'
    RETURNING q.*
  )
  SELECT * FROM updated;
END;
$$;

COMMENT ON FUNCTION public.claim_inventory_sale_sync_jobs(integer, text) IS
  'Worker: atomically claim pending sale sync queue jobs (Phase 061B.2).';

REVOKE ALL ON FUNCTION public.claim_inventory_sale_sync_jobs(integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_inventory_sale_sync_jobs(integer, text) TO service_role;

UPDATE public.brain_settings
   SET daily_caps = daily_caps - 'sale_sync_raise',
       updated_at = now()
 WHERE id = 1
   AND daily_caps ? 'sale_sync_raise';
