-- ================================================================
-- KK Brain learning loop — experiments schema, guard, unlock trigger
-- and admin views (brain/07-learning-loop phase 2)
-- NOT APPLIED: Smojo applies this to live in gated phase 9 via
-- node scripts/supabase/brain-exec-sql.mjs (never supabase db push).
--
-- One row per one-lever-at-a-time experiment on a SKU:
--   proposed -> active | skipped | cancelled
--   active   -> kept | reverted | inconclusive | cancelled
--   kept, reverted, inconclusive, skipped, cancelled are terminal.
-- status <-> outcome: kept=keep, reverted=revert, inconclusive=inconclusive,
-- every other status has outcome null.
--
-- (a) brain_experiments_guard              BEFORE INSERT OR UPDATE on brain_experiments
-- (b) brain_decisions_experiment_unlock    AFTER UPDATE OF status on brain_decisions
--     (i)  dismissed -> cancel linked proposed rows (incl. season/supplier);
--          expired   -> cancel linked proposed non-season/supplier rows.
--     (ii) acted -> reverted (owner bell Undo) -> close still-active linked
--          rows as reverted (owner_manual_undo) and stamp
--          reverted_on_channel_at on linked reverted rows.
--          Skipped when the decision's status_note starts with
--          'experiment_' (the evaluator's own revert judgment, e.g.
--          'experiment_harm_revert_needed'), because then nothing was
--          undone on the channel yet and revert_pending must stay true.
-- (c) Views v_brain_experiments_active / _history / v_brain_failed_patterns
--     (security_invoker, NOT is_test).
--
-- RLS + grants copied from 20261117_brain_act_log.sql.
-- Every function sets search_path = public. Re-apply safe:
-- IF NOT EXISTS / CREATE OR REPLACE / DROP ... IF EXISTS.
-- ================================================================

-- ----------------------------------------------------------------
-- 1. brain_experiments
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_experiments (
  id                      uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  sku                     text          NOT NULL,
  platform                text          NOT NULL DEFAULT 'ebay',
  lever                   text          NOT NULL,
  hypothesis              text,
  change_text             text,
  change_fingerprint      text,
  before_patch            jsonb,
  after_patch             jsonb,
  status                  text          NOT NULL DEFAULT 'proposed',
  outcome                 text,
  status_note             text,
  closed_reason           text,
  baseline_snapshot_id    uuid          REFERENCES public.brain_metric_snapshots (id) ON DELETE SET NULL,
  after_snapshot_id       uuid          REFERENCES public.brain_metric_snapshots (id) ON DELETE SET NULL,
  decision_id             uuid          REFERENCES public.brain_decisions (id),
  act_log_id              uuid          REFERENCES public.brain_act_log (id) ON DELETE SET NULL,
  started_at              timestamptz,
  window_days             integer,
  window_ends_at          timestamptz,
  closed_at               timestamptz,
  stretch_days            integer       NOT NULL DEFAULT 0,
  stretch_reason          text,
  settlement_grace_until  timestamptz,
  metrics_before          jsonb         NOT NULL DEFAULT '{}'::jsonb,
  metrics_after           jsonb         NOT NULL DEFAULT '{}'::jsonb,
  harm                    boolean       NOT NULL DEFAULT false,
  harm_reason             text,
  contamination_reason    text,
  revert_eligible         boolean       NOT NULL DEFAULT false,
  reverted_on_channel_at  timestamptz,
  is_test                 boolean       NOT NULL DEFAULT false,
  -- Plan 08 (revive workflow) columns, reserved here:
  relaunch_week           boolean       NOT NULL DEFAULT false,
  package                 jsonb,
  revive_step             text,
  skips                   jsonb         NOT NULL DEFAULT '[]'::jsonb,
  next_action             text,
  policy_flags            jsonb         NOT NULL DEFAULT '{}'::jsonb,
  created_at              timestamptz   NOT NULL DEFAULT now(),
  updated_at              timestamptz   NOT NULL DEFAULT now(),
  -- skipped   = lever intentionally not tried (system auto-skip / policy
  --             block before activate, e.g. Plan 08 smart skips).
  -- cancelled = withdrawn after propose (owner dismiss, 14d expire,
  --             stale sweep, owner cancel mid-window). Never reuse
  --             skipped for an owner dismiss.
  CONSTRAINT brain_experiments_status_check
    CHECK (status IN ('proposed', 'active', 'kept', 'reverted',
                      'inconclusive', 'skipped', 'cancelled')),
  CONSTRAINT brain_experiments_outcome_check
    CHECK (outcome IS NULL OR outcome IN ('keep', 'revert', 'inconclusive')),
  CONSTRAINT brain_experiments_window_days_check
    CHECK (window_days IS NULL OR window_days > 0),
  CONSTRAINT brain_experiments_stretch_days_check
    CHECK (stretch_days >= 0)
);

COMMENT ON TABLE public.brain_experiments IS
  'KK Brain learning loop: one lever-at-a-time experiment per SKU. status = proposed|active|kept|reverted|inconclusive|skipped|cancelled (skipped = pre-activate policy skip; cancelled = post-propose withdraw). outcome = keep|revert|inconclusive|null, paired with status by brain_experiments_guard. One open (proposed/active) non-test row per SKU. Service role writes (brain-ebay-pulse evaluate); admin reads.';
COMMENT ON COLUMN public.brain_experiments.status IS
  'proposed|active|kept|reverted|inconclusive|skipped|cancelled. skipped = pre-activate policy skip; cancelled = post-propose withdraw.';
COMMENT ON COLUMN public.brain_experiments.change_fingerprint IS
  'lower(trim(regexp_replace(change_text, ''\s+'', '' '', ''g''))) — set by brain_experiments_guard; failed-pattern key with (sku, platform, lever).';
COMMENT ON COLUMN public.brain_experiments.reverted_on_channel_at IS
  'When the change was actually undone on the channel. revert_pending = status reverted AND this is null.';

-- One open experiment per real SKU (all platforms); is_test never blocks.
CREATE UNIQUE INDEX IF NOT EXISTS brain_experiments_one_open_per_sku_uidx
  ON public.brain_experiments (sku)
  WHERE status IN ('proposed', 'active') AND NOT is_test;

-- Failed-pattern lookup (refuse repeat losers).
CREATE INDEX IF NOT EXISTS brain_experiments_failed_pattern_idx
  ON public.brain_experiments (sku, platform, lever, change_fingerprint)
  WHERE outcome = 'revert' AND NOT is_test;

-- Nightly evaluator: active rows due.
CREATE INDEX IF NOT EXISTS brain_experiments_active_due_idx
  ON public.brain_experiments (status, window_ends_at)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS brain_experiments_decision_id_idx
  ON public.brain_experiments (decision_id);

ALTER TABLE public.brain_experiments ENABLE ROW LEVEL SECURITY;

-- No public access; authenticated gets read only (RLS limits it to admins).
REVOKE ALL ON TABLE public.brain_experiments FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_experiments FROM authenticated;
GRANT SELECT ON TABLE public.brain_experiments TO authenticated;
GRANT ALL ON TABLE public.brain_experiments TO service_role;

DROP POLICY IF EXISTS brain_experiments_admin_select ON public.brain_experiments;
CREATE POLICY brain_experiments_admin_select
  ON public.brain_experiments
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_experiments_service_role_all ON public.brain_experiments;
CREATE POLICY brain_experiments_service_role_all
  ON public.brain_experiments
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ----------------------------------------------------------------
-- (a) Guard: fingerprint, legal moves, lever rules, status<->outcome,
--     closed_at, terminal immutability, updated_at.
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.brain_experiments_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_terminal text[] := ARRAY['kept', 'reverted', 'inconclusive', 'skipped', 'cancelled'];
BEGIN
  NEW.updated_at := now();
  NEW.lever := lower(btrim(NEW.lever));
  NEW.platform := lower(btrim(NEW.platform));

  -- Normalized fingerprint (from change_text when present).
  IF NEW.change_text IS NOT NULL THEN
    NEW.change_fingerprint := lower(btrim(regexp_replace(NEW.change_text, '\s+', ' ', 'g')));
  ELSIF NEW.change_fingerprint IS NOT NULL THEN
    NEW.change_fingerprint := lower(btrim(regexp_replace(NEW.change_fingerprint, '\s+', ' ', 'g')));
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status NOT IN ('proposed', 'active', 'skipped') THEN
      RAISE EXCEPTION 'brain_experiments: new row must start proposed, active or skipped (got %)', NEW.status
        USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    -- Terminal rows: identity, lifecycle and window are frozen. Only
    -- follow-up bookkeeping (reverted_on_channel_at, revert_eligible,
    -- metrics_after, after_snapshot_id, status_note, next_action,
    -- policy_flags) may still change.
    IF OLD.status = ANY (v_terminal) THEN
      IF NEW.status IS DISTINCT FROM OLD.status
         OR NEW.outcome IS DISTINCT FROM OLD.outcome
         OR NEW.sku IS DISTINCT FROM OLD.sku
         OR NEW.platform IS DISTINCT FROM OLD.platform
         OR NEW.lever IS DISTINCT FROM OLD.lever
         OR NEW.change_text IS DISTINCT FROM OLD.change_text
         OR NEW.change_fingerprint IS DISTINCT FROM OLD.change_fingerprint
         OR NEW.before_patch IS DISTINCT FROM OLD.before_patch
         OR NEW.after_patch IS DISTINCT FROM OLD.after_patch
         OR NEW.decision_id IS DISTINCT FROM OLD.decision_id
         OR NEW.started_at IS DISTINCT FROM OLD.started_at
         OR NEW.window_ends_at IS DISTINCT FROM OLD.window_ends_at
         OR NEW.closed_at IS DISTINCT FROM OLD.closed_at
         OR NEW.is_test IS DISTINCT FROM OLD.is_test THEN
        RAISE EXCEPTION 'brain_experiments: row % is terminal (%) and immutable', OLD.id, OLD.status
          USING ERRCODE = 'check_violation';
      END IF;
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
      IF NOT (
           (OLD.status = 'proposed' AND NEW.status IN ('active', 'skipped', 'cancelled'))
        OR (OLD.status = 'active'   AND NEW.status IN ('kept', 'reverted', 'inconclusive', 'cancelled'))
      ) THEN
        RAISE EXCEPTION 'brain_experiments: illegal status move % -> % (experiment %)',
          OLD.status, NEW.status, OLD.id
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;

  -- Lever rules.
  IF NEW.lever = 'supplier' AND NEW.next_action IS NULL THEN
    NEW.next_action := 'ping_justin';
  END IF;

  IF NEW.status = 'active' THEN
    IF NEW.lever IN ('season', 'supplier') THEN
      RAISE EXCEPTION 'brain_experiments: lever % never goes active (hold as proposed)', NEW.lever
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.started_at IS NULL OR NEW.window_ends_at IS NULL THEN
      RAISE EXCEPTION 'brain_experiments: active requires started_at and window_ends_at'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF NEW.lever = 'relaunch' AND NEW.status IN ('proposed', 'active')
     AND (NOT NEW.relaunch_week OR NEW.package IS NULL) THEN
    RAISE EXCEPTION 'brain_experiments: lever relaunch requires relaunch_week = true and a package'
      USING ERRCODE = 'check_violation';
  END IF;

  -- status <-> outcome pairing (fill the paired outcome when omitted).
  IF NEW.status = 'kept' THEN
    NEW.outcome := COALESCE(NEW.outcome, 'keep');
  ELSIF NEW.status = 'reverted' THEN
    NEW.outcome := COALESCE(NEW.outcome, 'revert');
  ELSIF NEW.status = 'inconclusive' THEN
    NEW.outcome := COALESCE(NEW.outcome, 'inconclusive');
  END IF;

  IF NOT (
       (NEW.status = 'kept'         AND NEW.outcome = 'keep')
    OR (NEW.status = 'reverted'     AND NEW.outcome = 'revert')
    OR (NEW.status = 'inconclusive' AND NEW.outcome = 'inconclusive')
    OR (NEW.status IN ('proposed', 'active', 'skipped', 'cancelled') AND NEW.outcome IS NULL)
  ) THEN
    RAISE EXCEPTION 'brain_experiments: status % cannot carry outcome %', NEW.status, NEW.outcome
      USING ERRCODE = 'check_violation';
  END IF;

  -- Stamp closed_at on entering a terminal status.
  IF NEW.status = ANY (v_terminal) AND NEW.closed_at IS NULL THEN
    NEW.closed_at := now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS brain_experiments_guard ON public.brain_experiments;
CREATE TRIGGER brain_experiments_guard
  BEFORE INSERT OR UPDATE ON public.brain_experiments
  FOR EACH ROW
  EXECUTE FUNCTION public.brain_experiments_guard();

-- ----------------------------------------------------------------
-- (b) Decision -> experiment unlock / manual-undo sync. Never raises:
--     an experiment fault must not block a decision status move.
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.brain_decisions_experiment_unlock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NULL;
  END IF;

  BEGIN
    -- (i) Proposal withdrawn.
    IF NEW.status = 'dismissed' THEN
      UPDATE public.brain_experiments
         SET status = 'cancelled',
             status_note = 'decision_dismissed',
             closed_reason = 'decision_dismissed'
       WHERE decision_id = NEW.id
         AND status = 'proposed';
    ELSIF NEW.status = 'expired' THEN
      UPDATE public.brain_experiments
         SET status = 'cancelled',
             status_note = 'decision_expired',
             closed_reason = 'decision_expired'
       WHERE decision_id = NEW.id
         AND status = 'proposed'
         AND lever NOT IN ('season', 'supplier');
    END IF;

    -- (ii) Owner bell Undo (acted -> reverted), not the evaluator's own
    --      'experiment_*' revert judgment.
    IF OLD.status = 'acted' AND NEW.status = 'reverted'
       AND COALESCE(NEW.status_note, '') NOT LIKE 'experiment\_%' THEN
      UPDATE public.brain_experiments
         SET status = 'reverted',
             outcome = 'revert',
             status_note = 'owner_manual_undo',
             closed_reason = 'owner_manual_undo',
             reverted_on_channel_at = now()
       WHERE decision_id = NEW.id
         AND status = 'active';

      UPDATE public.brain_experiments
         SET reverted_on_channel_at = now()
       WHERE decision_id = NEW.id
         AND status = 'reverted'
         AND reverted_on_channel_at IS NULL;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'brain_decisions_experiment_unlock: decision % (% -> %): % (%)',
      NEW.id, OLD.status, NEW.status, SQLERRM, SQLSTATE;
  END;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS brain_decisions_experiment_unlock ON public.brain_decisions;
CREATE TRIGGER brain_decisions_experiment_unlock
  AFTER UPDATE OF status ON public.brain_decisions
  FOR EACH ROW
  EXECUTE FUNCTION public.brain_decisions_experiment_unlock();

-- Trigger functions are not callable by API roles (triggers still fire).
REVOKE EXECUTE ON FUNCTION public.brain_experiments_guard()           FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.brain_decisions_experiment_unlock() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------
-- (c) Admin read views (security_invoker: caller's RLS applies)
-- ----------------------------------------------------------------

-- Open = proposed or active, real rows only.
CREATE OR REPLACE VIEW public.v_brain_experiments_active
  WITH (security_invoker = true) AS
SELECT
  e.*,
  CASE WHEN e.started_at IS NULL THEN NULL
       ELSE (now()::date - (e.started_at AT TIME ZONE 'UTC')::date)::integer
  END AS days_in,
  CASE WHEN e.window_ends_at IS NULL THEN NULL
       ELSE ((e.window_ends_at AT TIME ZONE 'UTC')::date - now()::date)::integer
  END AS days_left,
  (e.status = 'active' AND e.window_ends_at IS NOT NULL AND e.window_ends_at <= now()) AS is_due
FROM public.brain_experiments e
WHERE NOT e.is_test
  AND e.status IN ('proposed', 'active');

COMMENT ON VIEW public.v_brain_experiments_active IS
  'KK Brain open experiments (proposed|active), test rows excluded, with days_in, days_left, is_due. security_invoker; admin only via table RLS.';

-- Closed = every terminal status, real rows only.
CREATE OR REPLACE VIEW public.v_brain_experiments_history
  WITH (security_invoker = true) AS
SELECT
  e.*,
  (e.status = 'reverted' AND e.reverted_on_channel_at IS NULL) AS revert_pending
FROM public.brain_experiments e
WHERE NOT e.is_test
  AND e.status IN ('kept', 'reverted', 'inconclusive', 'skipped', 'cancelled');

COMMENT ON VIEW public.v_brain_experiments_history IS
  'KK Brain closed experiments (kept|reverted|inconclusive|skipped|cancelled), test rows excluded, with revert_pending. security_invoker; admin only via table RLS.';

-- Failed patterns = prior non-test revert per (sku, platform, lever, fingerprint).
CREATE OR REPLACE VIEW public.v_brain_failed_patterns
  WITH (security_invoker = true) AS
SELECT
  e.sku,
  e.platform,
  e.lever,
  e.change_fingerprint,
  count(*)::integer                                        AS revert_count,
  max(e.closed_at)                                         AS last_reverted_at,
  (array_agg(e.id ORDER BY e.closed_at DESC NULLS LAST))[1] AS last_experiment_id
FROM public.brain_experiments e
WHERE NOT e.is_test
  AND e.outcome = 'revert'
GROUP BY e.sku, e.platform, e.lever, e.change_fingerprint;

COMMENT ON VIEW public.v_brain_failed_patterns IS
  'KK Brain failed patterns: (sku, platform, lever, change_fingerprint) with a prior non-test revert; proposals matching a row here are refused. security_invoker; admin only via table RLS.';

REVOKE ALL ON TABLE public.v_brain_experiments_active FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_brain_experiments_active FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_experiments_active TO authenticated;
GRANT SELECT ON TABLE public.v_brain_experiments_active TO service_role;

REVOKE ALL ON TABLE public.v_brain_experiments_history FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_brain_experiments_history FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_experiments_history TO authenticated;
GRANT SELECT ON TABLE public.v_brain_experiments_history TO service_role;

REVOKE ALL ON TABLE public.v_brain_failed_patterns FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_brain_failed_patterns FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_failed_patterns TO authenticated;
GRANT SELECT ON TABLE public.v_brain_failed_patterns TO service_role;
