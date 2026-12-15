-- ================================================================
-- KK Brain eBay visibility findings (brain/61-ebay-visibility-triage phase 2)
-- brain_visibility_findings: one OPEN finding per listing (sku) and cause.
--   cause: category | aspects | title_front | price | photo | policy | stock | other
--   owner: 49 (text) | 51 (photo) | 54 (price) | 61 (category/aspects, phase 5)
--          | 48 (qty sync) | none
--   status: open | handed_off | fixed | dismissed | refused
-- Hand-offs to plans 49, 51 and 54 are hint rows only (status handed_off);
-- this table never changes a listing.
-- RLS: admin read (is_admin), service_role write; no anon/public.
-- NOT APPLIED: phase 5 applies via
--   node scripts/supabase/brain-exec-sql.mjs --file <this file>
-- Re-apply safe: IF NOT EXISTS / DROP POLICY IF EXISTS.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.brain_visibility_findings (
  id             bigserial     PRIMARY KEY,
  sku            text          NOT NULL,
  listing_id     text,
  cause          text          NOT NULL,
  owner          text          NOT NULL DEFAULT 'none',
  status         text          NOT NULL DEFAULT 'open',
  cohort         text,
  lost_clicks    integer       NOT NULL DEFAULT 0 CHECK (lost_clicks >= 0),
  rank_position  integer,
  evidence       text,
  detail         jsonb         NOT NULL DEFAULT '{}'::jsonb,
  created_at     timestamptz   NOT NULL DEFAULT now(),
  updated_at     timestamptz   NOT NULL DEFAULT now(),
  resolved_at    timestamptz,
  CONSTRAINT brain_visibility_findings_cause_check
    CHECK (cause IN ('category', 'aspects', 'title_front', 'price', 'photo', 'policy', 'stock', 'other')),
  CONSTRAINT brain_visibility_findings_owner_check
    CHECK (owner IN ('49', '51', '54', '61', '48', 'none')),
  CONSTRAINT brain_visibility_findings_status_check
    CHECK (status IN ('open', 'handed_off', 'fixed', 'dismissed', 'refused')),
  CONSTRAINT brain_visibility_findings_cohort_check
    CHECK (cohort IS NULL OR cohort IN ('A', 'B', 'M')),
  CONSTRAINT brain_visibility_findings_evidence_len
    CHECK (evidence IS NULL OR char_length(evidence) <= 500)
);

-- One open finding per listing and cause.
CREATE UNIQUE INDEX IF NOT EXISTS brain_visibility_findings_open_uniq
  ON public.brain_visibility_findings (sku, cause)
  WHERE status = 'open';
CREATE INDEX IF NOT EXISTS brain_visibility_findings_status_idx
  ON public.brain_visibility_findings (status, lost_clicks DESC);

COMMENT ON TABLE public.brain_visibility_findings IS
  'KK Brain plan 61: visibility cause per eBay listing (one open row per sku+cause). owner 49/51/54 = hint for that optimizer; 61 = phase 5 capped category/aspects fix; 48 = qty sync; none = no lever. Never changes a listing.';

ALTER TABLE public.brain_visibility_findings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.brain_visibility_findings FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_visibility_findings FROM authenticated;
GRANT SELECT ON TABLE public.brain_visibility_findings TO authenticated;
GRANT ALL ON TABLE public.brain_visibility_findings TO service_role;

DROP POLICY IF EXISTS brain_visibility_findings_admin_select ON public.brain_visibility_findings;
CREATE POLICY brain_visibility_findings_admin_select ON public.brain_visibility_findings
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_visibility_findings_service_role_all ON public.brain_visibility_findings;
CREATE POLICY brain_visibility_findings_service_role_all ON public.brain_visibility_findings
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON SEQUENCE public.brain_visibility_findings_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.brain_visibility_findings_id_seq TO service_role;
