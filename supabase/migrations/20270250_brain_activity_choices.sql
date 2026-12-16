-- ================================================================
-- KK Brain Activity choices (brain/63-activity-choices phase 1)
-- NOT APPLIED. Phase 5 (gated) applies via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270250_brain_activity_choices.sql
-- Never `supabase db push`.
--
-- What this adds:
--   * public.brain_choice_snoozes: Deny on an Activity choice snoozes that
--     issue for 14 days. snooze_key = 'sku|lever' (e.g. 'KK-0020|under_2')
--     or a season / advisor item key ('season|christmas|tilt', 'advisor|<item_key>').
--     Writers skip proposing a key while until > now(); the same issue may
--     return after expiry if the numbers still say so (README "Deny learn").
--   * public.v_brain_choice_snoozes_active (security_invoker): live snoozes only.
--
-- v_brain_activity is NOT changed here: phase 1 findings chose client-side
-- buckets (js/admin/brain/activityBucket.js). brain_decisions already has an
-- issue_key column (163 of 321 last-7-day rows set), so no new issue_key column.
-- No DROP of v_brain_activity.
--
-- Security: RLS on; admin (is_admin()) SELECT only; writes via service_role
-- (brain-safe-act / pulse). REVOKE PUBLIC/anon. Re-apply safe (IF NOT EXISTS /
-- DROP POLICY IF EXISTS / CREATE OR REPLACE VIEW).
-- ================================================================

CREATE TABLE IF NOT EXISTS public.brain_choice_snoozes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snooze_key  text NOT NULL,
  lever       text,
  sku         text,
  until       timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  decision_id uuid REFERENCES public.brain_decisions(id) ON DELETE SET NULL,
  created_by  uuid,
  note        text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_choice_snoozes_key_chk CHECK (length(btrim(snooze_key)) > 0),
  CONSTRAINT brain_choice_snoozes_until_chk CHECK (until > created_at)
);

-- One live row per key: a repeat Deny extends `until` (upsert on snooze_key).
CREATE UNIQUE INDEX IF NOT EXISTS brain_choice_snoozes_key_uq ON public.brain_choice_snoozes (snooze_key);
CREATE INDEX IF NOT EXISTS brain_choice_snoozes_until_idx ON public.brain_choice_snoozes (until);

COMMENT ON TABLE public.brain_choice_snoozes IS
  'KK Brain plan 63: Deny on an Activity choice snoozes snooze_key (sku|lever or season/advisor item key) until `until` (default now()+14 days). Writers skip proposing a key while until > now(). Admin read; service_role write.';

ALTER TABLE public.brain_choice_snoozes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.brain_choice_snoozes FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS brain_choice_snoozes_admin_read ON public.brain_choice_snoozes;
CREATE POLICY brain_choice_snoozes_admin_read ON public.brain_choice_snoozes
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

GRANT SELECT ON TABLE public.brain_choice_snoozes TO authenticated;
GRANT ALL ON TABLE public.brain_choice_snoozes TO service_role;

-- Live snoozes only (security_invoker: callers see what table RLS allows).
CREATE OR REPLACE VIEW public.v_brain_choice_snoozes_active
WITH (security_invoker = true)
AS
SELECT s.snooze_key, s.lever, s.sku, s.until, s.decision_id, s.created_by, s.note, s.created_at, s.updated_at
FROM public.brain_choice_snoozes s
WHERE s.until > now();

COMMENT ON VIEW public.v_brain_choice_snoozes_active IS
  'KK Brain plan 63: snoozes whose until is still in the future. security_invoker; admin read via table RLS.';

REVOKE ALL ON TABLE public.v_brain_choice_snoozes_active FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.v_brain_choice_snoozes_active TO authenticated;
GRANT SELECT ON TABLE public.v_brain_choice_snoozes_active TO service_role;
