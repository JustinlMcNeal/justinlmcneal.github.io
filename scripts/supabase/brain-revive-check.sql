-- ================================================================
-- KK Brain revive workflow - drift checks
-- (brain/08-revive-workflow phase 4)
-- SELECT-only. Zero writes, zero DDL. Run after phase 8 / phase 10:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-revive-check.sql --split
-- Every check returns (check_name, drift, sample). Healthy = drift 0
-- on checks 1-5. Check 6 is the board summary (informational).
-- Real rows only (NOT is_test) unless noted.
-- ================================================================

-- 1. Revive rows (open steps or propose_end) on ebay_do_not_list SKUs
SELECT
  'do_not_list_revive_leak'::text AS check_name,
  COUNT(*)::int                   AS drift,
  (array_agg(DISTINCT e.sku))[1:10] AS sample
FROM public.brain_experiments e
JOIN public.products p ON p.code = e.sku
WHERE NOT e.is_test
  AND p.ebay_do_not_list = true
  AND (e.revive_step IS NOT NULL OR e.next_action = 'propose_end')
  AND (e.status IN ('proposed', 'active') OR e.next_action = 'propose_end');

-- 2. propose_end with 0 tried steps and 0 owner dismissals in the cycle
SELECT
  'propose_end_without_trials'::text AS check_name,
  COUNT(*)::int                      AS drift,
  (array_agg(b.sku ORDER BY b.sku))[1:10] AS sample
FROM public.v_brain_revive_board b
WHERE b.next_action = 'propose_end'
  AND b.tried_count = 0
  AND NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(b.skips, '[]'::jsonb)) s
    WHERE s->>'reason' = 'owner_dismissed'
  );

-- 3a. More than one propose_end decision per (sku, cycle)
--     dedupe_key = 'revive-propose-end:<sku>:<cycle>'
SELECT
  'duplicate_propose_end_decisions'::text AS check_name,
  COUNT(*)::int                           AS drift,
  (array_agg(d.k ORDER BY d.k))[1:10]     AS sample
FROM (
  SELECT split_part(dedupe_key, ':', 2) || ':' || split_part(dedupe_key, ':', 3) AS k
  FROM public.brain_decisions
  WHERE lever = 'propose_end'
    AND NOT is_test
    AND dedupe_key LIKE 'revive-propose-end:%'
  GROUP BY 1
  HAVING COUNT(*) > 1
) d;

-- 3b. propose_end decisions whose key does not follow the cycle format
SELECT
  'propose_end_bad_dedupe_key'::text AS check_name,
  COUNT(*)::int                      AS drift,
  (array_agg(dedupe_key))[1:10]      AS sample
FROM public.brain_decisions
WHERE lever = 'propose_end'
  AND NOT is_test
  AND (dedupe_key IS NULL OR dedupe_key !~ '^revive-propose-end:[^:]+:[0-9]{4}-[0-9]{2}-[0-9]{2}$');

-- 3c. More than one experiment row stamped propose_end per (sku, cycle)
SELECT
  'duplicate_propose_end_stamps'::text AS check_name,
  COUNT(*)::int                        AS drift,
  (array_agg(x.k ORDER BY x.k))[1:10]  AS sample
FROM (
  SELECT e.sku || ':' || COALESCE(e.policy_flags->>'revive_cycle_key', '?') AS k
  FROM public.brain_experiments e
  WHERE NOT e.is_test
    AND e.next_action = 'propose_end'
  GROUP BY 1
  HAVING COUNT(*) > 1
) x;

-- 4. Open revive steps on out-of-stock SKUs (qty summed by product_id)
SELECT
  'open_revive_step_on_oos'::text AS check_name,
  COUNT(*)::int                   AS drift,
  (array_agg(DISTINCT e.sku))[1:10] AS sample
FROM public.brain_experiments e
JOIN public.products p ON p.code = e.sku
LEFT JOIN (
  SELECT sc.product_id, SUM(COALESCE(sc.available_qty_nonneg, 0))::int AS sellable_qty
  FROM public.v_inventory_channel_sync_candidates sc
  GROUP BY sc.product_id
) q ON q.product_id = p.id
WHERE NOT e.is_test
  AND e.revive_step IS NOT NULL
  AND e.status IN ('proposed', 'active')
  AND e.lever NOT IN ('season', 'supplier')
  AND COALESCE(q.sellable_qty, 0) <= 0;

-- 5. Smoke bell rows that are not parked on 2000-01-01 (would show in live bell)
SELECT
  'smoke_bell_not_parked'::text AS check_name,
  COUNT(*)::int                 AS drift,
  (array_agg(dedupe_key))[1:10] AS sample
FROM public.brain_notifications
WHERE theme = 'revive'
  AND dedupe_key LIKE 'smoke-%'
  AND created_for_date <> DATE '2000-01-01';

-- 6. Board summary (informational)
SELECT
  'board_summary'::text                          AS check_name,
  COALESCE(current_status, '-') || ' / ' || COALESCE(next_action, '-') AS bucket,
  COUNT(*)::int                                  AS skus,
  SUM(tried_count)::int                          AS tried_total,
  SUM(skipped_count)::int                        AS skipped_total
FROM public.v_brain_revive_board
GROUP BY 1, 2
ORDER BY 3 DESC;
