-- 20270247 (2026-12-15, t210u): claim_listing_create_queue refuses ebay_do_not_list products.
-- KK-0005 was queued by the manual backlog sweep and published through plan 52 listing_create_auto.
-- Flagged or unknown-product rows in pending/held become 'skipped' (skipped_reason ebay_do_not_list).

CREATE OR REPLACE FUNCTION public.claim_listing_create_queue(
  p_limit  integer DEFAULT 5,
  p_worker text DEFAULT 'worker'
)
RETURNS SETOF public.brain_listing_create_queue
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit  integer := GREATEST(1, LEAST(COALESCE(p_limit, 5), 20));
  v_worker text    := COALESCE(NULLIF(btrim(COALESCE(p_worker, '')), ''), 'worker');
  v_ids    uuid[];
BEGIN
  -- Do-not-list guard (2026-12-15, t210u): backlog/manual queue inserts bypass
  -- enqueue_listing_create_ready, so flagged products are skipped here before any claim.
  -- Fail closed: a row is claimable only when its product exists and ebay_do_not_list is exactly false.
  UPDATE public.brain_listing_create_queue q
     SET status      = 'skipped',
         locked_at   = NULL,
         locked_by   = NULL,
         last_result = COALESCE(q.last_result, '{}'::jsonb)
                       || jsonb_build_object('skipped_reason', 'ebay_do_not_list', 'skipped_at', now())
   WHERE q.status IN ('pending', 'held')
     AND NOT EXISTS (SELECT 1 FROM public.products dp
                      WHERE dp.id = q.product_id AND dp.ebay_do_not_list IS FALSE);

  -- Stale reclaim: processing locked longer than 30 minutes returns to pending.
  UPDATE public.brain_listing_create_queue q
     SET status       = 'pending',
         locked_at    = NULL,
         locked_by    = NULL,
         available_at = now(),
         last_result  = COALESCE(q.last_result, '{}'::jsonb)
                        || jsonb_build_object(
                             'reclaimed_count', COALESCE((q.last_result ->> 'reclaimed_count')::integer, 0) + 1,
                             'reclaimed_at', now(),
                             'reclaimed_from', q.locked_by
                           )
   WHERE q.status = 'processing'
     AND COALESCE(q.locked_at, q.updated_at) < now() - interval '30 minutes';

  WITH eligible AS (
    SELECT q.id, q.product_id, q.created_at
      FROM public.brain_listing_create_queue q
     WHERE q.available_at <= now()
       AND EXISTS (SELECT 1 FROM public.products dp
                    WHERE dp.id = q.product_id AND dp.ebay_do_not_list IS FALSE)
       AND (
             q.status = 'pending'
             OR (
               q.status = 'held'
               AND (
                 EXISTS (SELECT 1 FROM public.products p
                          WHERE p.id = q.product_id AND p.updated_at > q.updated_at)
                 OR EXISTS (SELECT 1 FROM public.product_variants pv
                             WHERE pv.product_id = q.product_id AND pv.updated_at > q.updated_at)
               )
             )
           )
     FOR UPDATE OF q SKIP LOCKED
  ),
  one_per_product AS (
    SELECT DISTINCT ON (e.product_id) e.id, e.created_at
      FROM eligible e
     ORDER BY e.product_id, e.created_at ASC
  ),
  picked AS (
    SELECT o.id FROM one_per_product o
     ORDER BY o.created_at ASC, o.id
     LIMIT v_limit
  )
  SELECT array_agg(picked.id) INTO v_ids FROM picked;

  IF v_ids IS NULL OR cardinality(v_ids) = 0 THEN
    RETURN;
  END IF;

  UPDATE public.brain_listing_create_queue q
     SET attempt_count = q.attempt_count + CASE WHEN q.status = 'pending' THEN 1 ELSE 0 END,
         last_result   = CASE WHEN q.status = 'held'
                              THEN COALESCE(q.last_result, '{}'::jsonb)
                                   || jsonb_build_object('recheck_of_hold', q.hold_reason)
                              ELSE q.last_result END,
         status        = 'processing',
         locked_at     = now(),
         locked_by     = v_worker
   WHERE q.id = ANY (v_ids)
     AND q.status IN ('pending', 'held');

  RETURN QUERY
  SELECT q.*
    FROM public.brain_listing_create_queue q
   WHERE q.id = ANY (v_ids)
     AND q.status = 'processing'
     AND q.locked_by = v_worker
   ORDER BY q.created_at ASC, q.id;
END;
$$;
