-- ================================================================
-- KK Brain decision log — drift checks (brain/05-decision-log phase 9)
-- SELECT-only. Safe to run any time after phase 11 (schema + triggers)
-- and phase 12 (backfill + reconcile). Run each labelled query on its
-- own; the expected value is in the comment above it. Phases 12 and 14
-- stop if a check that expects 0 is non-zero.
-- Drift checks ignore is_test rows (README: always filter NOT is_test)
-- except check 1, which reports them.
-- ================================================================

-- ----------------------------------------------------------------
-- check_1_decisions_by_status
-- Expected: informational. Only the eight README statuses appear;
-- is_test = true rows are the smoke / self-test rows only.
-- ----------------------------------------------------------------
SELECT 'check_1_decisions_by_status' AS check_name,
       d.status,
       d.is_test,
       count(*) AS n
FROM public.brain_decisions d
GROUP BY d.status, d.is_test
ORDER BY d.is_test, d.status;

-- ----------------------------------------------------------------
-- check_2_bell_rows_null_decision
-- Expected: 0 rows (after phase 12; Pulse store links new rows).
-- ----------------------------------------------------------------
SELECT 'check_2_bell_rows_null_decision' AS check_name,
       n.id, n.dedupe_key, n.created_for_date, n.created_at
FROM public.brain_notifications n
WHERE n.decision_id IS NULL
ORDER BY n.created_at DESC;

-- ----------------------------------------------------------------
-- check_3_act_rows_null_decision
-- Expected: 0 rows. previewed rows are allowed to have no decision.
-- ----------------------------------------------------------------
SELECT 'check_3_act_rows_null_decision' AS check_name,
       a.id, a.status, a.sku, a.notification_id, a.created_at
FROM public.brain_act_log a
WHERE a.decision_id IS NULL
  AND a.status <> 'previewed'
ORDER BY a.created_at DESC;

-- ----------------------------------------------------------------
-- check_4_acted_without_applied_act
-- Expected: 0 rows. Every safe-act decision marked acted has at least
-- one applied act row (ignores non-act decisions like sku-score).
-- ----------------------------------------------------------------
SELECT 'check_4_acted_without_applied_act' AS check_name,
       d.id, d.sku, d.actor, d.ts, d.status_note
FROM public.brain_decisions d
WHERE d.status = 'acted'
  AND d.actor = 'safe-act'
  AND NOT d.is_test
  AND NOT EXISTS (
    SELECT 1 FROM public.brain_act_log a
    WHERE a.decision_id = d.id
      AND a.status = 'applied'
  )
ORDER BY d.ts DESC;

-- ----------------------------------------------------------------
-- check_5_applied_act_decision_not_acted
-- Expected: 0 rows. An applied act row's decision is acted or reverted.
-- (An applied row whose decision is inconclusive or missing shows here;
-- any such row must carry a reconcile status_note.)
-- ----------------------------------------------------------------
SELECT 'check_5_applied_act_decision_not_acted' AS check_name,
       a.id AS act_id, a.sku, a.created_at,
       a.decision_id, d.status AS decision_status, d.status_note
FROM public.brain_act_log a
LEFT JOIN public.brain_decisions d ON d.id = a.decision_id
WHERE a.status = 'applied'
  AND (d.id IS NULL OR (NOT d.is_test AND d.status NOT IN ('acted', 'reverted')))
ORDER BY a.created_at DESC;

-- ----------------------------------------------------------------
-- check_6_needs_reconcile
-- Expected: informational list; after phase 12 every row has a
-- non-null status_note (missing_note = true count must be 0).
-- ----------------------------------------------------------------
SELECT 'check_6_needs_reconcile' AS check_name,
       d.id, d.sku, d.status, d.status_note,
       (d.status_note IS NULL) AS missing_note
FROM public.brain_decisions d
WHERE d.policy_flags @> '{"needs_reconcile": true}'::jsonb
  AND NOT d.is_test
ORDER BY d.ts DESC;

-- ----------------------------------------------------------------
-- check_7_proposed_without_bell_over_1h
-- Expected: 0 rows. A proposal older than 1 hour has a bell row
-- (by notification_id or by dedupe_key).
-- ----------------------------------------------------------------
SELECT 'check_7_proposed_without_bell_over_1h' AS check_name,
       d.id, d.dedupe_key, d.actor, d.ts
FROM public.brain_decisions d
WHERE d.status = 'proposed'
  AND NOT d.is_test
  AND d.ts < now() - interval '1 hour'
  AND NOT EXISTS (
    SELECT 1 FROM public.brain_notifications n
    WHERE n.id = d.notification_id
       OR n.decision_id = d.id
       OR (d.dedupe_key IS NOT NULL AND n.dedupe_key = d.dedupe_key)
  )
ORDER BY d.ts;

-- ----------------------------------------------------------------
-- check_8_proposed_older_than_14d
-- Expected: 0 rows (the daily Pulse store runs the 14-day expiry).
-- ----------------------------------------------------------------
SELECT 'check_8_proposed_older_than_14d' AS check_name,
       d.id, d.dedupe_key, d.sku, d.ts
FROM public.brain_decisions d
WHERE d.status = 'proposed'
  AND NOT d.is_test
  AND d.ts < now() - interval '14 days'
ORDER BY d.ts;
