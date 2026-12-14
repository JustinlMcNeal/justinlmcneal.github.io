-- ================================================================
-- KK Brain revive and relist - revive board view refresh
-- (brain/50-revive-relist phase 2)
-- NOT APPLIED: Smojo applies this to live in gated phase 5 via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270235_revive_relist.sql
-- (never supabase db push).
--
-- View only: zero new tables, zero table ALTERs, no cron, no Edge function.
-- Replaces public.v_brain_revive_board (plan 08, 20261221_brain_revive_board.sql)
-- keeping every existing column in the same order and adding one column at
-- the end (CREATE OR REPLACE VIEW only allows appending):
--
--   current_applied boolean - true when the latest revive step's change
--     actually ran on the channel: status in (active, kept, reverted,
--     inconclusive) AND (started_at IS NOT NULL OR act_log_id IS NOT NULL
--     OR policy_flags->>'applied' = 'true'), unless policy_flags->>'applied'
--     = 'false' says the change never ran. A proposed, cancelled, skipped or
--     expired step is never applied (locked decision "Tried").
--
-- tried_count keeps its plan 08 meaning (unchanged column contract).
-- security_invoker = true so brain_experiments admin-only RLS applies.
-- PUBLIC/anon revoked; SELECT to authenticated + service_role.
-- Re-apply safe (CREATE OR REPLACE). Rollback: re-apply
--   supabase/migrations/20261221_brain_revive_board.sql after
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
  l.updated_at,
  (
    l.status IN ('active', 'kept', 'reverted', 'inconclusive')
    AND COALESCE(l.policy_flags->>'applied', '') <> 'false'
    AND (
      l.started_at IS NOT NULL
      OR l.act_log_id IS NOT NULL
      OR l.policy_flags->>'applied' = 'true'
    )
  )                                                  AS current_applied
FROM latest l
LEFT JOIN cycle_agg a
  ON a.sku = l.sku
 AND a.platform = l.platform
 AND a.cycle_key = l.cycle_key
LEFT JOIN public.products p
  ON p.code = l.sku;

ALTER VIEW public.v_brain_revive_board SET (security_invoker = true);

COMMENT ON VIEW public.v_brain_revive_board IS
  'KK Brain revive board (Plan 08, refreshed Plan 50): one row per (sku, platform) = latest step of the latest revive_cycle_key, test rows excluded, with tried_count (active/kept/reverted/inconclusive steps in that cycle), skipped_count (jsonb_array_length(skips)) and current_applied (latest step status is active/kept/reverted/inconclusive and the change ran: started_at, act_log_id or policy_flags.applied=true, never when policy_flags.applied=false). security_invoker = true (brain_experiments admin-only RLS applies). Read-only.';

COMMENT ON COLUMN public.v_brain_revive_board.current_applied IS
  'Plan 50: true only when the latest revive step change was applied on the channel. Proposed, cancelled, skipped or expired steps are false and are never counted as a try.';

REVOKE ALL ON TABLE public.v_brain_revive_board FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_brain_revive_board FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_revive_board TO authenticated;
GRANT SELECT ON TABLE public.v_brain_revive_board TO service_role;
