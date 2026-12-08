-- ================================================================
-- KK Brain decision log — schema (brain/05-decision-log phase 2)
-- One lifecycle row per Pulse proposal / safe act (brain_decisions),
-- an append-only status history (brain_decision_events), before/after
-- metric snapshots (brain_metric_snapshots), decision_id links on the
-- bell (brain_notifications) and the act log (brain_act_log), and two
-- admin read views.
-- NOT APPLIED: Auto applies this to live in phase 11 (standing go).
-- Triggers/guard: 20261209_brain_decisions_triggers.sql (phase 3).
-- Backfill:       20261210_brain_decisions_backfill.sql (phase 4).
-- RLS pattern copied from 20261117_brain_act_log.sql.
-- Re-apply safe: IF NOT EXISTS / DROP POLICY IF EXISTS / CREATE OR REPLACE.
-- ================================================================

-- ----------------------------------------------------------------
-- 1. brain_decisions
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_decisions (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  ts                timestamptz   NOT NULL DEFAULT now(),
  actor             text          NOT NULL,
  sku               text,
  platform          text,
  lever             text          NOT NULL,
  proposal          text,
  rationale         text,
  status            text          NOT NULL DEFAULT 'proposed',
  status_note       text,
  metrics_before    jsonb         NOT NULL DEFAULT '{}'::jsonb,
  metrics_after     jsonb         NOT NULL DEFAULT '{}'::jsonb,
  policy_flags      jsonb         NOT NULL DEFAULT '{}'::jsonb,
  usage_class       text          NOT NULL,
  notification_id   uuid,
  dedupe_key        text,
  issue_key         text,
  is_test           boolean       NOT NULL DEFAULT false,
  decided_at        timestamptz,
  decided_by        uuid,
  updated_at        timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT brain_decisions_status_check
    CHECK (status IN ('proposed', 'approved', 'acted', 'reverted',
                      'inconclusive', 'dismissed', 'failed', 'expired')),
  CONSTRAINT brain_decisions_usage_class_check
    CHECK (usage_class IN ('light', 'heavy'))
);

COMMENT ON TABLE public.brain_decisions IS
  'KK Brain decision log: one lifecycle row per proposal (Pulse bell item or safe act). status = proposed|approved|acted|reverted|inconclusive|dismissed|failed|expired; legal moves enforced by the phase 3 guard trigger. dedupe_key = bell dedupe_key (unique); issue_key = item id without the date. Act rows link via brain_act_log.decision_id. Service role writes; admin reads.';

-- One decision per bell key (inserts use ON CONFLICT (dedupe_key) DO NOTHING).
-- Non-partial unique index so PostgREST ON CONFLICT (dedupe_key) works
-- (Justin, 12:53 PM ET 2026-12-07, option 2). NULLs stay allowed:
-- Postgres unique treats NULLs as distinct. DROP first so a re-run
-- upgrades an earlier partial version of this same index name.
DROP INDEX IF EXISTS public.brain_decisions_dedupe_key_uidx;
CREATE UNIQUE INDEX IF NOT EXISTS brain_decisions_dedupe_key_uidx
  ON public.brain_decisions (dedupe_key);

CREATE INDEX IF NOT EXISTS brain_decisions_sku_ts_idx
  ON public.brain_decisions (sku, ts DESC);
CREATE INDEX IF NOT EXISTS brain_decisions_issue_key_ts_idx
  ON public.brain_decisions (issue_key, ts DESC);
CREATE INDEX IF NOT EXISTS brain_decisions_status_ts_idx
  ON public.brain_decisions (status, ts DESC);
CREATE INDEX IF NOT EXISTS brain_decisions_notification_id_idx
  ON public.brain_decisions (notification_id);

ALTER TABLE public.brain_decisions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.brain_decisions FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_decisions FROM authenticated;
GRANT SELECT ON TABLE public.brain_decisions TO authenticated;
GRANT ALL ON TABLE public.brain_decisions TO service_role;

DROP POLICY IF EXISTS brain_decisions_admin_select ON public.brain_decisions;
CREATE POLICY brain_decisions_admin_select
  ON public.brain_decisions
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_decisions_service_role_all ON public.brain_decisions;
CREATE POLICY brain_decisions_service_role_all
  ON public.brain_decisions
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ----------------------------------------------------------------
-- 2. brain_decision_events (append-only history; written by the
--    phase 3 trigger for every status change)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_decision_events (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id       uuid          NOT NULL REFERENCES public.brain_decisions (id),
  ts                timestamptz   NOT NULL DEFAULT now(),
  from_status       text,
  to_status         text          NOT NULL,
  by_user           uuid,
  note              text
);

COMMENT ON TABLE public.brain_decision_events IS
  'KK Brain decision status history. One row per status change (from_status null on insert). No cascade: a decision with events cannot be deleted. Written by trigger; admin reads.';

CREATE INDEX IF NOT EXISTS brain_decision_events_decision_ts_idx
  ON public.brain_decision_events (decision_id, ts);

ALTER TABLE public.brain_decision_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.brain_decision_events FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_decision_events FROM authenticated;
GRANT SELECT ON TABLE public.brain_decision_events TO authenticated;
GRANT ALL ON TABLE public.brain_decision_events TO service_role;

DROP POLICY IF EXISTS brain_decision_events_admin_select ON public.brain_decision_events;
CREATE POLICY brain_decision_events_admin_select
  ON public.brain_decision_events
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_decision_events_service_role_all ON public.brain_decision_events;
CREATE POLICY brain_decision_events_service_role_all
  ON public.brain_decision_events
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ----------------------------------------------------------------
-- 3. brain_metric_snapshots (before/after reads per act line)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_metric_snapshots (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id       uuid          REFERENCES public.brain_decisions (id),
  sku               text,
  platform          text,
  captured_at       timestamptz   NOT NULL DEFAULT now(),
  window_label      text,
  metrics           jsonb         NOT NULL DEFAULT '{}'::jsonb,
  source            text
);

COMMENT ON TABLE public.brain_metric_snapshots IS
  'KK Brain metric snapshots tied to a decision (e.g. safe-act before/after reads). window_label e.g. before|after; source names the read. Service role writes; admin reads.';

CREATE INDEX IF NOT EXISTS brain_metric_snapshots_decision_idx
  ON public.brain_metric_snapshots (decision_id, captured_at);

ALTER TABLE public.brain_metric_snapshots ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.brain_metric_snapshots FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_metric_snapshots FROM authenticated;
GRANT SELECT ON TABLE public.brain_metric_snapshots TO authenticated;
GRANT ALL ON TABLE public.brain_metric_snapshots TO service_role;

DROP POLICY IF EXISTS brain_metric_snapshots_admin_select ON public.brain_metric_snapshots;
CREATE POLICY brain_metric_snapshots_admin_select
  ON public.brain_metric_snapshots
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_metric_snapshots_service_role_all ON public.brain_metric_snapshots;
CREATE POLICY brain_metric_snapshots_service_role_all
  ON public.brain_metric_snapshots
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ----------------------------------------------------------------
-- 4. decision_id links on the bell and the act log (plain uuid, no FK)
-- ----------------------------------------------------------------
ALTER TABLE public.brain_notifications
  ADD COLUMN IF NOT EXISTS decision_id uuid;
CREATE INDEX IF NOT EXISTS brain_notifications_decision_id_idx
  ON public.brain_notifications (decision_id);

ALTER TABLE public.brain_act_log
  ADD COLUMN IF NOT EXISTS decision_id uuid;
CREATE INDEX IF NOT EXISTS brain_act_log_decision_id_idx
  ON public.brain_act_log (decision_id);

-- ----------------------------------------------------------------
-- 5. Admin read views (security_invoker: caller's RLS applies)
-- ----------------------------------------------------------------

-- Last 90 days, real rows only. repeat_days = distinct UTC days in the
-- prior 30 days (inclusive of this row's day) with a non-test decision
-- for the same issue_key and sku.
CREATE OR REPLACE VIEW public.v_brain_decisions_recent
  WITH (security_invoker = true) AS
SELECT
  d.*,
  (
    SELECT count(DISTINCT (d2.ts AT TIME ZONE 'UTC')::date)
    FROM public.brain_decisions d2
    WHERE d2.issue_key = d.issue_key
      AND d2.sku IS NOT DISTINCT FROM d.sku
      AND NOT d2.is_test
      AND d2.ts >  d.ts - interval '30 days'
      AND d2.ts <= d.ts
  )::integer AS repeat_days
FROM public.brain_decisions d
WHERE NOT d.is_test
  AND d.ts >= now() - interval '90 days';

COMMENT ON VIEW public.v_brain_decisions_recent IS
  'KK Brain decisions from the last 90 days, test rows excluded, with repeat_days (same issue_key + sku, prior 30 days). security_invoker; admin only via table RLS.';

-- Open = proposed or approved, real rows only.
CREATE OR REPLACE VIEW public.v_brain_decisions_open
  WITH (security_invoker = true) AS
SELECT
  d.*,
  (now()::date - (d.ts AT TIME ZONE 'UTC')::date)::integer AS days_open
FROM public.brain_decisions d
WHERE NOT d.is_test
  AND d.status IN ('proposed', 'approved');

COMMENT ON VIEW public.v_brain_decisions_open IS
  'KK Brain open decisions (proposed|approved), test rows excluded, with days_open. security_invoker; admin only via table RLS.';

REVOKE ALL ON TABLE public.v_brain_decisions_recent FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_brain_decisions_recent FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_decisions_recent TO authenticated;
GRANT SELECT ON TABLE public.v_brain_decisions_recent TO service_role;

REVOKE ALL ON TABLE public.v_brain_decisions_open FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_brain_decisions_open FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_decisions_open TO authenticated;
GRANT SELECT ON TABLE public.v_brain_decisions_open TO service_role;
