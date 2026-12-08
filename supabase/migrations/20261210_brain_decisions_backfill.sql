-- ================================================================
-- KK Brain decision log — backfill (brain/05-decision-log phase 4)
-- Data only. Creates one brain_decisions row per existing bell row
-- (brain_notifications) that has no decision_id, links act rows
-- (brain_act_log) by notification_id, and moves each new decision to
-- its real status THROUGH the phase 3 guard so brain_decision_events
-- gets one row per move.
-- NOT APPLIED: Auto applies this to live in phase 12 (standing go),
-- after schema (20261208) and triggers (20261209) are live.
-- Safe to re-run: only bell rows with decision_id IS NULL are picked
-- up; inserts are ON CONFLICT (dedupe_key) DO NOTHING; status moves
-- only touch decisions still at the expected from-status; stamps only
-- fill NULL decision_id. A second run adds zero rows.
-- Rules (plan README "Backfill", "Test data", "Known bad row"):
--   * ts = bell created_at (never now()); actor = backfill;
--     usage_class = light; platform = ebay.
--   * issue_key = payload->>'item_id'; is_test = dedupe_key ILIKE '%smoke%'.
--   * metrics_before = {severity, item_id} only. No buyer text.
--   * previewed act rows are skipped entirely (never read for status,
--     never stamped).
--   * Source rows are never deleted; the only source-row writes are the
--     NULL -> decision_id stamps.
-- Lever map (phase 5 leverForTheme must mirror this):
--   stock_sync -> qty, multi_buy -> promo, listing_health -> listing,
--   ads -> ads, soft_profit -> price, velocity -> price,
--   revive -> relist, support -> support, gates -> gates, else other.
-- ================================================================

BEGIN;

-- Bell rows this run is backfilling (decision_id still NULL).
CREATE TEMP TABLE _bf_bell ON COMMIT DROP AS
SELECT n.id, n.dedupe_key, n.dismissed_at, n.acted_at, n.created_at
FROM public.brain_notifications n
WHERE n.decision_id IS NULL;

-- ----------------------------------------------------------------
-- Step 1. One proposed decision per bell row.
-- ----------------------------------------------------------------
INSERT INTO public.brain_decisions (
  ts, actor, sku, platform, lever, proposal, rationale, status,
  metrics_before, usage_class, notification_id, dedupe_key, issue_key,
  is_test, updated_at
)
SELECT
  n.created_at,
  'backfill',
  n.sku,
  'ebay',
  CASE n.theme
    WHEN 'stock_sync'     THEN 'qty'
    WHEN 'multi_buy'      THEN 'promo'
    WHEN 'listing_health' THEN 'listing'
    WHEN 'ads'            THEN 'ads'
    WHEN 'soft_profit'    THEN 'price'
    WHEN 'velocity'       THEN 'price'
    WHEN 'revive'         THEN 'relist'
    WHEN 'support'        THEN 'support'
    WHEN 'gates'          THEN 'gates'
    ELSE 'other'
  END,
  n.title,
  n.detail,
  'proposed',
  jsonb_build_object('severity', n.severity, 'item_id', n.payload->>'item_id'),
  'light',
  n.id,
  n.dedupe_key,
  n.payload->>'item_id',
  n.dedupe_key ILIKE '%smoke%',
  n.created_at
FROM public.brain_notifications n
JOIN _bf_bell b ON b.id = n.id
ON CONFLICT (dedupe_key) DO NOTHING;

-- ----------------------------------------------------------------
-- Step 2. Stamp decision_id on those bell rows (by dedupe_key).
--   UPDATE OF decision_id only: the dismissed_at / acted_at bell
--   triggers do not fire.
-- ----------------------------------------------------------------
UPDATE public.brain_notifications n
SET decision_id = d.id
FROM _bf_bell b
JOIN public.brain_decisions d ON d.dedupe_key = b.dedupe_key
WHERE n.id = b.id
  AND n.decision_id IS NULL;

-- Decisions in scope for status moves, with act-row facts
-- (previewed rows excluded everywhere).
CREATE TEMP TABLE _bf_dec ON COMMIT DROP AS
SELECT
  d.id                                  AS decision_id,
  b.dismissed_at,
  b.acted_at,
  -- A lower is an applied row with undo_of NULL, or a row later flipped to
  -- undone. An undo is itself an applied row with undo_of set (not a lower).
  (EXISTS (SELECT 1 FROM public.brain_act_log a
           WHERE a.notification_id = b.id AND a.status = 'applied' AND a.undo_of IS NULL)
   OR EXISTS (SELECT 1 FROM public.brain_act_log a
              WHERE a.notification_id = b.id AND a.status = 'undone')) AS has_applied,
  EXISTS (SELECT 1 FROM public.brain_act_log a
          WHERE a.notification_id = b.id AND a.status <> 'previewed') AS has_acts,
  NOT EXISTS (SELECT 1 FROM public.brain_act_log a
              WHERE a.notification_id = b.id
                AND a.status NOT IN ('previewed', 'failed'))
    AND EXISTS (SELECT 1 FROM public.brain_act_log a
                WHERE a.notification_id = b.id AND a.status = 'failed') AS only_failed,
  -- Reverted: at least one lower was undone and no lower (applied, undo_of
  -- NULL) is still standing.
  EXISTS (SELECT 1 FROM public.brain_act_log a
          WHERE a.notification_id = b.id AND a.status = 'undone')
    AND NOT EXISTS (
      SELECT 1 FROM public.brain_act_log a
      WHERE a.notification_id = b.id AND a.status = 'applied' AND a.undo_of IS NULL
    ) AS all_undone,
  (SELECT min(a.created_at) FROM public.brain_act_log a
   WHERE a.notification_id = b.id AND a.status <> 'previewed') AS first_act_at
FROM _bf_bell b
JOIN public.brain_decisions d ON d.dedupe_key = b.dedupe_key
WHERE d.status = 'proposed';

-- ----------------------------------------------------------------
-- Step 3. Status moves through the guard (one UPDATE per legal move,
--   in order, so the events trigger writes one row per move).
--   Act evidence wins over a dismiss: a dismissed bell row whose item
--   has applied/failed act rows follows the act path, because
--   dismissed is terminal and could not later move to approved.
-- ----------------------------------------------------------------

-- 3a. proposed -> dismissed (dismissed_at set, no real act rows).
UPDATE public.brain_decisions d
SET status = 'dismissed',
    status_note = 'backfill: bell dismissed',
    decided_at = COALESCE(d.decided_at, x.dismissed_at)
FROM _bf_dec x
WHERE d.id = x.decision_id
  AND d.status = 'proposed'
  AND x.dismissed_at IS NOT NULL
  AND NOT x.has_acts;

-- 3b. proposed -> approved (any applied, only failed, or acted_at set
--     with no real act rows).
UPDATE public.brain_decisions d
SET status = 'approved',
    status_note = CASE
      WHEN x.has_acts THEN 'backfill: safe-act confirm'
      ELSE 'backfill: owner_act_link'
    END,
    decided_at = COALESCE(d.decided_at, x.first_act_at, x.acted_at)
FROM _bf_dec x
WHERE d.id = x.decision_id
  AND d.status = 'proposed'
  AND (x.has_applied OR x.only_failed
       OR (x.acted_at IS NOT NULL AND NOT x.has_acts));

-- 3c. approved -> acted (any applied act row).
UPDATE public.brain_decisions d
SET status = 'acted',
    status_note = 'backfill: act row applied'
FROM _bf_dec x
WHERE d.id = x.decision_id
  AND d.status = 'approved'
  AND x.has_applied;

-- 3d. acted -> reverted (every applied row has an undone row).
UPDATE public.brain_decisions d
SET status = 'reverted',
    status_note = 'backfill: every applied act row undone'
FROM _bf_dec x
WHERE d.id = x.decision_id
  AND d.status = 'acted'
  AND x.all_undone;

-- 3e. approved -> failed (the only non-previewed act rows are failed).
UPDATE public.brain_decisions d
SET status = 'failed',
    status_note = 'backfill: only failed act rows'
FROM _bf_dec x
WHERE d.id = x.decision_id
  AND d.status = 'approved'
  AND x.only_failed;

-- ----------------------------------------------------------------
-- Step 4. Stamp decision_id on act rows (non-previewed) via the bell.
-- ----------------------------------------------------------------
UPDATE public.brain_act_log a
SET decision_id = n.decision_id
FROM public.brain_notifications n
WHERE a.notification_id = n.id
  AND n.decision_id IS NOT NULL
  AND a.decision_id IS NULL
  AND a.status <> 'previewed';

-- ----------------------------------------------------------------
-- Step 5. Flag decisions whose act rows look like a no-op / matched
--   (phase 12 reconciles; known row f034e9c2-...).
-- ----------------------------------------------------------------
UPDATE public.brain_decisions d
SET policy_flags = d.policy_flags || jsonb_build_object('needs_reconcile', true)
WHERE NOT (d.policy_flags @> '{"needs_reconcile": true}'::jsonb)
  AND EXISTS (
    SELECT 1 FROM public.brain_act_log a
    WHERE a.decision_id = d.id
      AND a.status <> 'previewed'
      AND (a.error ILIKE '%no_op%' OR a.error ILIKE '%matched%')
  );

COMMIT;
