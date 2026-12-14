-- ================================================================
-- KK Brain listing create after receive (brain/52-listing-create-after-receive phase 2)
--
-- NOT APPLIED. Apply only in gated phase 6 (auto-approved t177u) via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270237_listing_create_after_receive.sql
-- Never supabase db push. Selftest after apply:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-create-after-receive-selftest.sql --expect-error brain_listing_create_after_receive_selftest_passed
-- Check (SELECT-only): scripts/supabase/brain-listing-create-after-receive-check.sql
-- Rollback:           scripts/supabase/brain-listing-create-after-receive-rollback.sql
--
-- What this adds (README "Locked decisions"):
--   0. public.brain_listing_create_config  single row (id 1) with go_live_at
--      (added in phase 5, before the phase 6 apply). The trigger and the scan
--      queue only parcels received on or after go_live_at; null = nothing is
--      eligible (fail closed). No backfill. Stamped to now() once at apply
--      (section 7); a guard trigger refuses moving it earlier.
--   1. public.brain_listing_create_queue  one row per product per attempt chain
--      status pending|processing|published|held|skipped|dead; hold_reason;
--      attempt_count; available_at; locked_at/locked_by; last_result jsonb.
--      Open row = pending|processing|held: at most one per product (partial
--      unique index). dedupe_key unique (receive:<import>:<product>,
--      scan:<product>:<eastern_date>).
--      RLS on: admin SELECT (authenticated + is_admin()), service role ALL.
--   2. Trigger trg_parcel_imports_listing_create_queue
--      AFTER UPDATE OF inventory_received_at ON parcel_imports, only when the
--      column goes NULL -> NOT NULL. Reads stock_ledger rows reason
--      'parcel_receive', reference_id = import id, change > 0. One row per
--      received product: pending when ebay_status is not_listed/draft/empty;
--      skipped (qty sync owns it) when active; skipped (relist path) when
--      ended or other. Do-not-list (fail closed), site-only backorder and
--      inactive products are never queued. An open held row is reset to
--      pending (new stock). Import / approve never queue (column untouched).
--      Never fails the receive: errors become a WARNING.
--   3. enqueue_listing_create_ready(p_max default 25)  self-healing scan:
--      active product, received stock (parcel_receive) in the last 60 days,
--      stocked active variant, not do-not-list, not backorder, no open row,
--      ebay_status not_listed (or draft with an applied plan 28
--      listing_create act = resume), not dead in the last 7 days, not
--      published in the last day. Returns jsonb counts.
--   4. claim_listing_create_queue(p_limit default 5, p_worker default 'worker')
--      reclaims processing rows locked > 30 min, then claims pending rows due
--      now plus held rows due now whose product or variants changed since the
--      hold; one per product, oldest first, FOR UPDATE SKIP LOCKED, limit
--      1..20. Pending claims add 1 to attempt_count.
--   5. v_listing_create_after_receive_health  one row of queue counts,
--      security_invoker; admin or service role only.
--   6. brain_settings seeds (kept if set):
--      act_type_enabled.listing_create_auto = false
--      daily_caps.listing_create_auto      = 10
--
-- Functions: SECURITY DEFINER, search_path = public, EXECUTE service_role only
-- (PUBLIC, anon, authenticated revoked). No Edge function. No listing write.
-- Re-apply safe: IF NOT EXISTS / CREATE OR REPLACE; seeds keep existing values.
-- ================================================================

-- ---------------------------------------------------------------
-- 0. Go-live config (single row; no backfill)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_listing_create_config (
  id          smallint PRIMARY KEY DEFAULT 1,
  go_live_at  timestamptz NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_listing_create_config_single_row CHECK (id = 1)
);

COMMENT ON TABLE public.brain_listing_create_config IS
  'Plan 52: single row. go_live_at = only parcels received on or after it are queued for automatic eBay listing create (no backfill). Null = nothing eligible. Stamped once at apply; never moved earlier (guard trigger).';

INSERT INTO public.brain_listing_create_config (id, go_live_at)
VALUES (1, NULL)
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.trg_brain_listing_create_config_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.go_live_at IS NOT NULL AND NEW.go_live_at IS NOT NULL AND NEW.go_live_at < OLD.go_live_at THEN
    RAISE EXCEPTION 'brain_listing_create_config: go_live_at can not move earlier (% -> %)', OLD.go_live_at, NEW.go_live_at;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_brain_listing_create_config_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_brain_listing_create_config_guard ON public.brain_listing_create_config;
CREATE TRIGGER trg_brain_listing_create_config_guard
  BEFORE UPDATE ON public.brain_listing_create_config
  FOR EACH ROW EXECUTE FUNCTION public.trg_brain_listing_create_config_guard();

ALTER TABLE public.brain_listing_create_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_listing_create_config_admin_select ON public.brain_listing_create_config;
CREATE POLICY brain_listing_create_config_admin_select ON public.brain_listing_create_config
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_listing_create_config_service_all ON public.brain_listing_create_config;
CREATE POLICY brain_listing_create_config_service_all ON public.brain_listing_create_config
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_listing_create_config FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_listing_create_config TO authenticated;
GRANT ALL ON TABLE public.brain_listing_create_config TO service_role;

-- ---------------------------------------------------------------
-- 1. Queue table
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_listing_create_queue (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id     uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  import_id      uuid NULL REFERENCES public.parcel_imports(id) ON DELETE SET NULL,
  source         text NOT NULL DEFAULT 'receive',
  status         text NOT NULL DEFAULT 'pending',
  hold_reason    text NULL,
  attempt_count  integer NOT NULL DEFAULT 0,
  available_at   timestamptz NOT NULL DEFAULT now(),
  locked_at      timestamptz NULL,
  locked_by      text NULL,
  dedupe_key     text NOT NULL,
  last_error     text NULL,
  last_result    jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_listing_create_queue_status_check
    CHECK (status IN ('pending', 'processing', 'published', 'held', 'skipped', 'dead')),
  CONSTRAINT brain_listing_create_queue_source_check
    CHECK (source IN ('receive', 'scan', 'manual')),
  CONSTRAINT brain_listing_create_queue_attempt_check
    CHECK (attempt_count >= 0),
  CONSTRAINT brain_listing_create_queue_held_reason_check
    CHECK (status <> 'held' OR NULLIF(btrim(COALESCE(hold_reason, '')), '') IS NOT NULL),
  CONSTRAINT brain_listing_create_queue_dedupe_key_key UNIQUE (dedupe_key)
);

COMMENT ON TABLE public.brain_listing_create_queue IS
  'Plan 52: eBay listing create after receive queue. One open row (pending/processing/held) per product. Filled by the parcel_imports receive trigger and enqueue_listing_create_ready; worked by brain-ebay-pulse mode listing_create_after_receive via brain-safe-act listing_create_auto. Admin read, service role write.';

CREATE UNIQUE INDEX IF NOT EXISTS brain_listing_create_queue_open_product_uidx
  ON public.brain_listing_create_queue (product_id)
  WHERE status IN ('pending', 'processing', 'held');

CREATE INDEX IF NOT EXISTS brain_listing_create_queue_due_idx
  ON public.brain_listing_create_queue (status, available_at, created_at);

CREATE INDEX IF NOT EXISTS brain_listing_create_queue_product_idx
  ON public.brain_listing_create_queue (product_id, updated_at DESC);

DROP TRIGGER IF EXISTS trg_brain_listing_create_queue_updated_at ON public.brain_listing_create_queue;
CREATE TRIGGER trg_brain_listing_create_queue_updated_at
  BEFORE UPDATE ON public.brain_listing_create_queue
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.brain_listing_create_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_listing_create_queue_admin_select ON public.brain_listing_create_queue;
CREATE POLICY brain_listing_create_queue_admin_select ON public.brain_listing_create_queue
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_listing_create_queue_service_all ON public.brain_listing_create_queue;
CREATE POLICY brain_listing_create_queue_service_all ON public.brain_listing_create_queue
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_listing_create_queue FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_listing_create_queue TO authenticated;
GRANT ALL ON TABLE public.brain_listing_create_queue TO service_role;

-- ---------------------------------------------------------------
-- 2. Receive trigger (NULL -> NOT NULL only)
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_parcel_imports_listing_create_queue()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_go_live timestamptz;
BEGIN
  IF OLD.inventory_received_at IS NOT NULL OR NEW.inventory_received_at IS NULL THEN
    RETURN NEW;
  END IF;

  BEGIN
    -- No backfill: nothing queues unless go_live_at is set and this receive is on or after it.
    SELECT c.go_live_at INTO v_go_live FROM public.brain_listing_create_config c WHERE c.id = 1;
    IF v_go_live IS NULL OR NEW.inventory_received_at < v_go_live THEN
      RETURN NEW;
    END IF;

    -- New stock arrived: an open held row for a received product retries now.
    UPDATE public.brain_listing_create_queue q
       SET status       = 'pending',
           available_at = now(),
           import_id    = NEW.id,
           last_result  = COALESCE(q.last_result, '{}'::jsonb)
                          || jsonb_build_object('requeued_by_receive', NEW.id, 'prior_hold_reason', q.hold_reason),
           hold_reason  = NULL
     WHERE q.status = 'held'
       AND q.product_id IN (
             SELECT sl.product_id
               FROM public.stock_ledger sl
              WHERE sl.reason = 'parcel_receive'
                AND sl.reference_id = NEW.id::text
                AND sl.change > 0
           );

    INSERT INTO public.brain_listing_create_queue (
      product_id, import_id, source, status, hold_reason, dedupe_key, last_result
    )
    SELECT r.product_id,
           NEW.id,
           'receive',
           CASE WHEN r.ebay_status IN ('not_listed', 'draft') THEN 'pending' ELSE 'skipped' END,
           NULL,
           'receive:' || NEW.id::text || ':' || r.product_id::text,
           jsonb_build_object(
             'plan', 'brain/52',
             'trigger', 'parcel_receive',
             'ebay_status', r.ebay_status,
             'units_received', r.units,
             'hint', CASE
                       WHEN r.ebay_status IN ('not_listed', 'draft') THEN 'queued'
                       WHEN r.ebay_status = 'active' THEN 'active_listing_qty_sync'
                       WHEN r.ebay_status = 'ended' THEN 'ended_relist_path'
                       ELSE 'existing_listing_' || r.ebay_status
                     END
           )
      FROM (
        SELECT sl.product_id,
               sum(sl.change)::integer AS units,
               lower(COALESCE(NULLIF(btrim(p.ebay_status), ''), 'not_listed')) AS ebay_status
          FROM public.stock_ledger sl
          JOIN public.products p ON p.id = sl.product_id
         WHERE sl.reason = 'parcel_receive'
           AND sl.reference_id = NEW.id::text
           AND sl.change > 0
           AND p.is_active IS TRUE
           AND p.ebay_do_not_list IS FALSE          -- fail closed: null counts as do-not-list
           AND p.site_only_backorder IS NOT TRUE
         GROUP BY sl.product_id, p.ebay_status
      ) r
     WHERE NOT EXISTS (
             SELECT 1
               FROM public.brain_listing_create_queue o
              WHERE o.product_id = r.product_id
                AND o.status IN ('pending', 'processing', 'held')
           )
    ON CONFLICT DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    -- Never block a receive; the scan in the worker self-heals.
    RAISE WARNING 'brain/52 listing create queue trigger failed for import %: %', NEW.id, SQLERRM;
  END;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.trg_parcel_imports_listing_create_queue() IS
  'Plan 52: when parcel_imports.inventory_received_at goes NULL -> NOT NULL, queue one brain_listing_create_queue row per received product (stock_ledger parcel_receive for that import). Pending for not_listed/draft, skipped for active (qty sync) or ended (relist). Skips do-not-list, backorder, inactive. Never fails the receive.';

REVOKE ALL ON FUNCTION public.trg_parcel_imports_listing_create_queue() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_parcel_imports_listing_create_queue ON public.parcel_imports;
CREATE TRIGGER trg_parcel_imports_listing_create_queue
  AFTER UPDATE OF inventory_received_at ON public.parcel_imports
  FOR EACH ROW
  WHEN (OLD.inventory_received_at IS NULL AND NEW.inventory_received_at IS NOT NULL)
  EXECUTE FUNCTION public.trg_parcel_imports_listing_create_queue();

-- ---------------------------------------------------------------
-- 3. Self-healing scan
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enqueue_listing_create_ready(
  p_max integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_max      integer := GREATEST(1, LEAST(COALESCE(p_max, 25), 100));
  v_date     text    := to_char(now() AT TIME ZONE 'America/New_York', 'YYYY-MM-DD');
  v_ready    integer := 0;
  v_enqueued integer := 0;
  v_go_live  timestamptz;
BEGIN
  -- No backfill: null go_live_at => nothing is eligible.
  SELECT c.go_live_at INTO v_go_live FROM public.brain_listing_create_config c WHERE c.id = 1;
  IF v_go_live IS NULL THEN
    RETURN jsonb_build_object('eastern_date', v_date, 'ready', 0, 'enqueued', 0, 'deferred', 0,
                              'max', v_max, 'go_live_at', NULL, 'reason', 'go_live_unset');
  END IF;

  CREATE TEMP TABLE IF NOT EXISTS pg_temp.listing_create_ready_candidates (
    product_id    uuid PRIMARY KEY,
    ebay_status   text NOT NULL,
    last_receive  timestamptz
  ) ON COMMIT DROP;
  TRUNCATE pg_temp.listing_create_ready_candidates;

  INSERT INTO pg_temp.listing_create_ready_candidates (product_id, ebay_status, last_receive)
  SELECT p.id,
         lower(COALESCE(NULLIF(btrim(p.ebay_status), ''), 'not_listed')),
         rcv.last_receive
    FROM public.products p
    JOIN LATERAL (
      -- The receiving parcel must be received on or after go_live_at (no backfill).
      SELECT max(pi.inventory_received_at) AS last_receive
        FROM public.stock_ledger sl
        JOIN public.parcel_imports pi ON pi.id::text = sl.reference_id
       WHERE sl.product_id = p.id
         AND sl.reason = 'parcel_receive'
         AND sl.change > 0
         AND pi.inventory_received_at IS NOT NULL
         AND pi.inventory_received_at >= v_go_live
         AND pi.inventory_received_at >= now() - interval '60 days'
    ) rcv ON rcv.last_receive IS NOT NULL
   WHERE p.is_active IS TRUE
     AND p.ebay_do_not_list IS FALSE            -- fail closed
     AND p.site_only_backorder IS NOT TRUE
     AND (
           lower(COALESCE(NULLIF(btrim(p.ebay_status), ''), 'not_listed')) = 'not_listed'
           OR (
             lower(btrim(p.ebay_status)) = 'draft'
             AND EXISTS (                       -- resume only a plan 28 confirmed draft
               SELECT 1
                 FROM public.brain_act_log a
                WHERE a.product_id = p.id
                  AND a.act_type = 'listing_create'
                  AND a.status = 'applied'
                  AND a.undo_of IS NULL
             )
           )
         )
     AND EXISTS (
           SELECT 1
             FROM public.product_variants pv
            WHERE pv.product_id = p.id
              AND pv.is_active IS NOT FALSE
              AND COALESCE(pv.stock, 0) > 0
         )
     AND NOT EXISTS (
           SELECT 1
             FROM public.brain_listing_create_queue q
            WHERE q.product_id = p.id
              AND (
                    q.status IN ('pending', 'processing', 'held')
                    OR (q.status = 'dead' AND q.updated_at >= now() - interval '7 days')
                    OR (q.status = 'published' AND q.updated_at >= now() - interval '1 day')
                  )
         );
  GET DIAGNOSTICS v_ready = ROW_COUNT;

  INSERT INTO public.brain_listing_create_queue (
    product_id, import_id, source, status, dedupe_key, last_result
  )
  SELECT c.product_id,
         NULL,
         'scan',
         'pending',
         'scan:' || c.product_id::text || ':' || v_date,
         jsonb_build_object('plan', 'brain/52', 'trigger', 'scan',
                            'ebay_status', c.ebay_status, 'last_receive_at', c.last_receive,
                            'hint', CASE WHEN c.ebay_status = 'draft' THEN 'draft_resume' ELSE 'queued' END)
    FROM pg_temp.listing_create_ready_candidates c
   ORDER BY c.last_receive ASC, c.product_id
   LIMIT v_max
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_enqueued = ROW_COUNT;

  TRUNCATE pg_temp.listing_create_ready_candidates;

  RETURN jsonb_build_object(
    'eastern_date', v_date,
    'ready',        v_ready,
    'enqueued',     v_enqueued,
    'deferred',     GREATEST(v_ready - v_enqueued, 0),
    'max',          v_max,
    'go_live_at',   v_go_live
  );
END;
$$;

COMMENT ON FUNCTION public.enqueue_listing_create_ready(integer) IS
  'Plan 52 scan: queue active products with parcel_receive stock in the last 60 days and a stocked variant, ebay_status not_listed (or draft with an applied plan 28 listing_create act), not do-not-list (fail closed), not backorder, no open row, not dead in 7 days, not published in 1 day. Key scan:<product>:<eastern_date>. Service role only.';

REVOKE ALL ON FUNCTION public.enqueue_listing_create_ready(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_listing_create_ready(integer) TO service_role;

-- ---------------------------------------------------------------
-- 4. Claim (with 30-minute stale reclaim)
-- ---------------------------------------------------------------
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

COMMENT ON FUNCTION public.claim_listing_create_queue(integer, text) IS
  'Plan 52: reclaim processing rows locked > 30 min, then claim due pending rows and due held rows whose product or variants changed since the hold; one per product, oldest first, SKIP LOCKED, limit 1..20; pending claims add 1 to attempt_count. Service role only.';

REVOKE ALL ON FUNCTION public.claim_listing_create_queue(integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_listing_create_queue(integer, text) TO service_role;

-- ---------------------------------------------------------------
-- 5. Health view (security_invoker; table RLS gives admin SELECT)
-- ---------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_listing_create_after_receive_health
WITH (security_invoker = true, security_barrier = true)
AS
WITH bounds AS (
  SELECT (((now() AT TIME ZONE 'America/New_York')::date)::timestamp
          AT TIME ZONE 'America/New_York') AS day_start
),
agg AS (
  SELECT
    count(q.id) FILTER (WHERE q.status = 'pending')                                     AS pending,
    count(q.id) FILTER (WHERE q.status = 'pending' AND q.available_at <= now())         AS pending_due,
    count(q.id) FILTER (WHERE q.status = 'processing')                                  AS processing,
    count(q.id) FILTER (WHERE q.status = 'processing'
                          AND COALESCE(q.locked_at, q.updated_at) < now() - interval '30 minutes')
                                                                                        AS stuck_processing,
    count(q.id) FILTER (WHERE q.status = 'held')                                        AS held,
    count(q.id) FILTER (WHERE q.status = 'dead')                                        AS dead_total,
    count(q.id) FILTER (WHERE q.status = 'dead' AND q.updated_at >= b.day_start)        AS dead_today,
    count(q.id) FILTER (WHERE q.status = 'published' AND q.updated_at >= b.day_start)   AS published_today,
    count(q.id) FILTER (WHERE q.status = 'published')                                   AS published_total,
    count(q.id) FILTER (WHERE q.status = 'skipped' AND q.updated_at >= b.day_start)     AS skipped_today,
    count(q.id) FILTER (WHERE q.source = 'receive' AND q.created_at >= b.day_start)     AS receive_enqueued_today,
    count(q.id) FILTER (WHERE q.source = 'scan' AND q.created_at >= b.day_start)        AS scan_enqueued_today,
    min(q.available_at) FILTER (WHERE q.status = 'pending')                             AS oldest_pending_at,
    max(q.created_at)                                                                   AS last_row_at,
    max(q.updated_at)                                                                   AS last_update_at
  FROM bounds b
  LEFT JOIN public.brain_listing_create_queue q ON true
  GROUP BY b.day_start
),
holds AS (
  SELECT COALESCE(jsonb_object_agg(h.hold_reason, h.n), '{}'::jsonb) AS held_by_reason
    FROM (SELECT q.hold_reason, count(*)::integer AS n
            FROM public.brain_listing_create_queue q
           WHERE q.status = 'held'
           GROUP BY q.hold_reason) h
)
SELECT
  a.pending, a.pending_due, a.processing, a.stuck_processing, a.held, h.held_by_reason,
  a.dead_total, a.dead_today, a.published_today, a.published_total, a.skipped_today,
  a.receive_enqueued_today, a.scan_enqueued_today,
  CASE WHEN (s.daily_caps ->> 'listing_create_auto') ~ '^\s*\d+\s*$'
       THEN btrim(s.daily_caps ->> 'listing_create_auto')::integer
       ELSE 10 END                                                                      AS auto_cap,
  (s.act_type_enabled ->> 'listing_create_auto') = 'true'                               AS auto_enabled,
  s.acts_enabled,
  a.oldest_pending_at, a.last_row_at, a.last_update_at,
  cfg.go_live_at
FROM agg a
CROSS JOIN holds h
LEFT JOIN public.brain_settings s ON s.id = 1
LEFT JOIN public.brain_listing_create_config cfg ON cfg.id = 1
WHERE (COALESCE(public.is_admin(), false) OR auth.role() = 'service_role');

COMMENT ON VIEW public.v_listing_create_after_receive_health IS
  'Plan 52: one row of listing create after receive queue health (pending, due, stuck, held by reason, dead, published/skipped today, enqueue sources, auto flag and cap). Admin or service role only; a signed-in non-admin sees 0 rows; anon has no grant.';

REVOKE ALL ON TABLE public.v_listing_create_after_receive_health FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.v_listing_create_after_receive_health TO authenticated;
GRANT SELECT ON TABLE public.v_listing_create_after_receive_health TO service_role;

-- ---------------------------------------------------------------
-- 6. Seeds (kept if already set)
-- ---------------------------------------------------------------
UPDATE public.brain_settings
   SET act_type_enabled = COALESCE(act_type_enabled, '{}'::jsonb) || jsonb_build_object('listing_create_auto', false),
       updated_at = now()
 WHERE id = 1
   AND NOT (COALESCE(act_type_enabled, '{}'::jsonb) ? 'listing_create_auto');

UPDATE public.brain_settings
   SET daily_caps = COALESCE(daily_caps, '{}'::jsonb) || jsonb_build_object('listing_create_auto', 10),
       updated_at = now()
 WHERE id = 1
   AND NOT (COALESCE(daily_caps, '{}'::jsonb) ? 'listing_create_auto');

-- ---------------------------------------------------------------
-- 7. Go-live stamp (once at apply; never moved earlier). Only parcels
--    received on or after this moment are ever listed automatically.
-- ---------------------------------------------------------------
UPDATE public.brain_listing_create_config
   SET go_live_at = now()
 WHERE id = 1 AND go_live_at IS NULL;
