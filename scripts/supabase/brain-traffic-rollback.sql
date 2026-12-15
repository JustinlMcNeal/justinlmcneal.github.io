-- ================================================================
-- KK Brain traffic rollback (brain/44-traffic-impressions phase 3)
-- Undoes supabase/migrations/20270229_brain_traffic_impressions.sql:
-- drops the summary view, the RPC, and the four traffic tables.
-- Destructive: deletes all stored traffic. Owner go only:
--   node scripts/supabase/brain-exec-sql.mjs scripts/supabase/brain-traffic-rollback.sql
-- ================================================================
BEGIN;

DROP VIEW IF EXISTS public.v_brain_traffic_summary;

DROP FUNCTION IF EXISTS public.record_site_page_view(text, text, text, text);

DROP TABLE IF EXISTS public.brain_site_page_views;
DROP TABLE IF EXISTS public.brain_site_traffic_daily;
DROP TABLE IF EXISTS public.brain_ebay_listing_traffic;
DROP TABLE IF EXISTS public.brain_traffic_import_status;

COMMIT;
