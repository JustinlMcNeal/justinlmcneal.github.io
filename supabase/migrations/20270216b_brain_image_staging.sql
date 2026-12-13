-- ================================================================
-- KK Brain image pipeline — staging tables + private bucket
-- (brain/29-image-pipeline phase 4)
-- brain_image_originals: append-only copy of every URL a listing had
--   before an image act. Insert-only (no UPDATE/DELETE grant; trigger
--   blocks UPDATE/DELETE for every role).
-- brain_image_jobs: one staged image set per listing. Undo reads
--   before_urls. act_log_id points at the brain_act_log row.
-- Bucket product-image-staging: private (public false), admin read.
--   Improved bytes never overwrite the products bucket originals.
-- RLS shape copied from 20261117_brain_act_log.sql.
-- Seeds nothing that enables an act (ebay_image_set stays off).
-- NOT APPLIED: phase 13 applies this via brain-exec-sql.mjs (owner go).
-- ================================================================

-- ---------------------------------------------------------------
-- brain_image_originals (append-only)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_image_originals (
  id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id  uuid          NOT NULL,
  sku         text,
  url         text          NOT NULL,
  source      text          NOT NULL DEFAULT 'listing',
  stored_at   timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT brain_image_originals_product_url_key UNIQUE (product_id, url),
  CONSTRAINT brain_image_originals_url_nonempty CHECK (length(btrim(url)) > 0)
);

COMMENT ON TABLE public.brain_image_originals IS
  'KK Brain image pipeline: append-only originals. brain-safe-act copies current listing URLs here before the first image apply. Never UPDATE or DELETE (trigger refuses).';

CREATE INDEX IF NOT EXISTS brain_image_originals_sku_idx
  ON public.brain_image_originals (sku);

CREATE OR REPLACE FUNCTION public.brain_image_originals_append_only()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
BEGIN
  RAISE EXCEPTION 'brain_image_originals_append_only'
    USING HINT = 'brain_image_originals is insert-only; keep every original URL.';
END;
$fn$;

DROP TRIGGER IF EXISTS brain_image_originals_no_update_delete ON public.brain_image_originals;
CREATE TRIGGER brain_image_originals_no_update_delete
  BEFORE UPDATE OR DELETE ON public.brain_image_originals
  FOR EACH ROW EXECUTE FUNCTION public.brain_image_originals_append_only();

ALTER TABLE public.brain_image_originals ENABLE ROW LEVEL SECURITY;

-- No public access; authenticated gets read only (RLS limits it to admins).
-- No authenticated INSERT/UPDATE/DELETE.
REVOKE ALL ON TABLE public.brain_image_originals FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_image_originals FROM authenticated;
GRANT SELECT ON TABLE public.brain_image_originals TO authenticated;
GRANT ALL ON TABLE public.brain_image_originals TO service_role;

DROP POLICY IF EXISTS brain_image_originals_admin_select ON public.brain_image_originals;
CREATE POLICY brain_image_originals_admin_select
  ON public.brain_image_originals
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_image_originals_service_role_all ON public.brain_image_originals;
CREATE POLICY brain_image_originals_service_role_all
  ON public.brain_image_originals
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ---------------------------------------------------------------
-- brain_image_jobs
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_image_jobs (
  id           uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id   uuid          NOT NULL,
  sku          text,
  role         text,
  status       text          NOT NULL DEFAULT 'proposed',
  before_urls  jsonb         NOT NULL DEFAULT '[]'::jsonb,
  after_urls   jsonb         NOT NULL DEFAULT '[]'::jsonb,
  tool         text,
  cost_cents   integer       NOT NULL DEFAULT 0,
  note         text,
  decision_id  uuid,
  act_log_id   uuid,
  created_at   timestamptz   NOT NULL DEFAULT now(),
  updated_at   timestamptz   NOT NULL DEFAULT now(),
  created_by   uuid,
  CONSTRAINT brain_image_jobs_status_check
    CHECK (status IN ('proposed', 'approved', 'applied', 'reverted', 'rejected')),
  CONSTRAINT brain_image_jobs_role_check
    CHECK (role IS NULL OR role IN ('lifestyle', 'scale', 'variant', 'other')),
  CONSTRAINT brain_image_jobs_before_urls_array
    CHECK (jsonb_typeof(before_urls) = 'array'),
  CONSTRAINT brain_image_jobs_after_urls_array
    CHECK (jsonb_typeof(after_urls) = 'array'),
  CONSTRAINT brain_image_jobs_after_urls_max24
    CHECK (jsonb_array_length(after_urls) <= 24),
  CONSTRAINT brain_image_jobs_cost_nonneg
    CHECK (cost_cents >= 0)
);

COMMENT ON TABLE public.brain_image_jobs IS
  'KK Brain image pipeline jobs. status = proposed|approved|applied|reverted|rejected; role = lifestyle|scale|variant|other (person-set label, null until set). before_urls is the undo set; act_log_id -> brain_act_log.id; decision_id -> brain_decisions.id. Service role writes via brain-safe-act; admin reads.';

CREATE INDEX IF NOT EXISTS brain_image_jobs_product_idx
  ON public.brain_image_jobs (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS brain_image_jobs_status_idx
  ON public.brain_image_jobs (status, created_at DESC);

ALTER TABLE public.brain_image_jobs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.brain_image_jobs FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_image_jobs FROM authenticated;
GRANT SELECT ON TABLE public.brain_image_jobs TO authenticated;
GRANT ALL ON TABLE public.brain_image_jobs TO service_role;

DROP POLICY IF EXISTS brain_image_jobs_admin_select ON public.brain_image_jobs;
CREATE POLICY brain_image_jobs_admin_select
  ON public.brain_image_jobs
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_image_jobs_service_role_all ON public.brain_image_jobs;
CREATE POLICY brain_image_jobs_service_role_all
  ON public.brain_image_jobs
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ---------------------------------------------------------------
-- Private staging bucket (idempotent). public = false. Admin read only.
-- Service role writes bypass RLS. No public, anon, or upload policy.
-- ---------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('product-image-staging', 'product-image-staging', false)
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS product_image_staging_admin_select ON storage.objects;
CREATE POLICY product_image_staging_admin_select
  ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'product-image-staging' AND COALESCE(public.is_admin(), false));
