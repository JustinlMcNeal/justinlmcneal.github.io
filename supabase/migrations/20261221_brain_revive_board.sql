-- ================================================================
-- KK Brain revive workflow — revive board view
-- (brain/08-revive-workflow phase 2)
-- NOT APPLIED: Smojo applies this to live in gated phase 8 via
-- node scripts/supabase/brain-exec-sql.mjs (never supabase db push).
--
-- View only: zero new tables, zero table ALTERs. Reads Plan 07
-- brain_experiments revive columns (20261220_brain_experiments.sql)
-- joined to products (name, ebay_status, ebay_do_not_list) on
-- products.code = brain_experiments.sku.
--
-- One row per (sku, platform): the latest step of the SKU's latest
-- revive cycle (policy_flags->>'revive_cycle_key', YYYY-MM-DD).
-- Consumers: Plan 10 js/admin/brain/revive.js, Plan 13 stop_restocking.
--
-- Phase 1 type-drift notes (honored here, no ALTER):
--   relaunch_week is boolean NOT NULL DEFAULT false -> filter on
--     relaunch_week = true (IS NOT NULL would match every row).
--   revive_step is text ('1'..'8') -> ordered via a guarded int cast
--     (non-numeric/empty/null => 0) instead of COALESCE(revive_step, 0).
--
-- security_invoker = true so brain_experiments admin-only RLS applies.
-- PUBLIC/anon revoked; SELECT to authenticated + service_role.
-- Re-apply safe (CREATE OR REPLACE). Rollback:
--   DROP VIEW IF EXISTS public.v_brain_revive_board;
-- ================================================================

CREATE OR REPLACE VIEW public.v_brain_revive_board
  WITH (security_invoker = true) AS
WITH revive_rows AS (
  SELECT
    e.*,
    COALESCE(e.policy_flags->>'revive_cycle_key', '0000-00-00') AS cycle_key,
    CASE
      WHEN e.revive_step ~ '^[0-9]+$' THEN e.revive_step::int
      ELSE 0
    END AS step_num
  FROM public.brain_experiments e
  WHERE NOT e.is_test
    AND (
      e.revive_step IS NOT NULL
      OR e.relaunch_week = true
      OR e.next_action IN ('propose_end', 'ping_justin', 'keep_watching', 'continue')
    )
),
latest AS (
  SELECT DISTINCT ON (r.sku, r.platform)
    r.*
  FROM revive_rows r
  ORDER BY
    r.sku,
    r.platform,
    r.cycle_key DESC,
    r.step_num DESC,
    r.created_at DESC
),
cycle_agg AS (
  SELECT
    r.sku,
    r.platform,
    r.cycle_key,
    COUNT(*) FILTER (
      WHERE r.status IN ('active', 'kept', 'reverted', 'inconclusive')
    ) AS tried_count
  FROM revive_rows r
  GROUP BY r.sku, r.platform, r.cycle_key
)
SELECT
  l.sku,
  p.name                                             AS product_name,
  l.platform,
  p.ebay_status,
  p.ebay_do_not_list,
  l.policy_flags->>'revive_cycle_key'                AS revive_cycle_key,
  l.revive_step                                      AS current_step,
  l.lever                                            AS current_lever,
  l.status                                           AS current_status,
  l.outcome                                          AS current_outcome,
  l.next_action,
  COALESCE(a.tried_count, 0)::int                    AS tried_count,
  jsonb_array_length(COALESCE(l.skips, '[]'::jsonb)) AS skipped_count,
  l.skips,
  l.package,
  l.relaunch_week,
  l.decision_id,
  l.started_at,
  l.window_ends_at,
  l.updated_at
FROM latest l
LEFT JOIN cycle_agg a
  ON a.sku = l.sku
 AND a.platform = l.platform
 AND a.cycle_key = l.cycle_key
LEFT JOIN public.products p
  ON p.code = l.sku;

COMMENT ON VIEW public.v_brain_revive_board IS
  'KK Brain revive board (Plan 08): one row per (sku, platform) = latest step of the latest revive_cycle_key, test rows excluded, with tried_count (active/kept/reverted/inconclusive steps in that cycle) and skipped_count (jsonb_array_length(skips)). security_invoker = true (brain_experiments admin-only RLS applies). Read-only; feeds Plan 10 revive.js and Plan 13 stop_restocking.';

REVOKE ALL ON TABLE public.v_brain_revive_board FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_brain_revive_board FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_revive_board TO authenticated;
GRANT SELECT ON TABLE public.v_brain_revive_board TO service_role;
