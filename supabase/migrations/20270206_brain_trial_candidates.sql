-- ================================================================
-- KK Brain new-item sourcing — trial candidates (brain/19-new-item-sourcing phase 4)
-- One row per trial-SKU candidate Justin pastes into the admin sourcing
-- button. Written only by brain-ebay-pulse trial modes (service role):
-- trial_save inserts status 'proposed'; trial_reject sets 'rejected' and
-- keeps the row (no DELETE). Admin reads in pages/admin/brain.html.
-- channel_fit fails closed to 'site'; 'ebay' only after a direct products
-- read returned ebay_do_not_list = false (brainTrialPolicy.ts).
-- NOT APPLIED: Smojo applies this to live in phase 9 via
-- node scripts/supabase/brain-exec-sql.mjs --file (never supabase db push).
-- ================================================================

CREATE TABLE IF NOT EXISTS public.brain_trial_candidates (
  id                  uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  working_name        text          NOT NULL,
  source              text          NOT NULL DEFAULT 'baestao',
  demand_note         text,
  landed              jsonb         NOT NULL DEFAULT '{}'::jsonb,
  hard_no_flags       text[]        NOT NULL DEFAULT '{}'::text[],
  channel_fit         text          NOT NULL DEFAULT 'site',
  status              text          NOT NULL DEFAULT 'proposed',
  estimated_cost_usd  numeric(10,2),
  decision_id         uuid,
  is_test             boolean       NOT NULL DEFAULT false,
  created_at          timestamptz   NOT NULL DEFAULT now(),
  created_by          uuid,
  CONSTRAINT brain_trial_candidates_source_check
    CHECK (source IN ('baestao', '1688', 'alibaba', 'aliexpress', 'other')),
  CONSTRAINT brain_trial_candidates_channel_fit_check
    CHECK (channel_fit IN ('ebay', 'site')),
  CONSTRAINT brain_trial_candidates_status_check
    CHECK (status IN ('proposed', 'shortlisted', 'rejected')),
  CONSTRAINT brain_trial_candidates_cost_check
    CHECK (estimated_cost_usd IS NULL OR estimated_cost_usd >= 0)
);

COMMENT ON TABLE public.brain_trial_candidates IS
  'KK Brain trial-SKU candidates (~$50 / 2-4 SKU slot in a parcel proposal). Service role writes via brain-ebay-pulse trial_save / trial_reject; admin reads. status = proposed|shortlisted|rejected; rejected rows are kept. decision_id points at the brain_decisions row (lever supplier). channel_fit = ebay|site, fail closed to site.';

-- Recent-candidates list + decision lookup.
CREATE INDEX IF NOT EXISTS brain_trial_candidates_created_at_idx
  ON public.brain_trial_candidates (created_at);
CREATE INDEX IF NOT EXISTS brain_trial_candidates_decision_id_idx
  ON public.brain_trial_candidates (decision_id);

ALTER TABLE public.brain_trial_candidates ENABLE ROW LEVEL SECURITY;

-- No public access; authenticated gets read only (RLS limits it to admins).
REVOKE ALL ON TABLE public.brain_trial_candidates FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_trial_candidates FROM authenticated;
GRANT SELECT ON TABLE public.brain_trial_candidates TO authenticated;
GRANT ALL ON TABLE public.brain_trial_candidates TO service_role;

-- Admin-only read.
DROP POLICY IF EXISTS brain_trial_candidates_admin_select ON public.brain_trial_candidates;
CREATE POLICY brain_trial_candidates_admin_select
  ON public.brain_trial_candidates
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

-- Service role writes (brain-ebay-pulse trial modes).
DROP POLICY IF EXISTS brain_trial_candidates_service_role_all ON public.brain_trial_candidates;
CREATE POLICY brain_trial_candidates_service_role_all
  ON public.brain_trial_candidates
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
