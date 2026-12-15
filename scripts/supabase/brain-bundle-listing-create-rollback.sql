-- ================================================================
-- KK Brain bundle listing create - rollback (brain/53-bundle-listing-create)
-- Run only if phase 5 must be undone:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-bundle-listing-create-rollback.sql
-- Drops plan 53 objects and seeds. Unschedules the cron if present. Does not
-- touch pack products, variants, bundle rules or listings already created.
-- ================================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'brain-bundle-listing-create-daily';
  END IF;
END;
$$;

DROP FUNCTION IF EXISTS public.mark_bundle_pack(uuid, text, uuid[], text);
DROP TRIGGER IF EXISTS trg_brain_bundle_pack_marks_guard ON public.brain_bundle_pack_marks;
DROP FUNCTION IF EXISTS public.trg_brain_bundle_pack_marks_guard();
DROP TABLE IF EXISTS public.brain_bundle_pack_marks;
DROP FUNCTION IF EXISTS public.brain_bundle_pack_member_refuse(uuid[]);
DROP FUNCTION IF EXISTS public.brain_bundle_pack_refuse_reason(text[]);

UPDATE public.brain_settings
   SET act_type_enabled = act_type_enabled - 'bundle_listing_auto',
       daily_caps = daily_caps - 'bundle_listing_auto',
       updated_at = now()
 WHERE id = 1;
