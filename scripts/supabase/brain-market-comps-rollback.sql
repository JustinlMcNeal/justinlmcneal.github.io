-- ================================================================
-- KK Brain eBay market comps rollback (brain/71-ebay-market-comps phase 2)
-- Undoes 20270259_brain_market_comps_v2.sql: drops the context view, the
-- cap-claim helper, and the four plan 71 tables. Plan 33 objects are not touched.
-- Run only if the plan 71 changes must be backed out (plan 71 code that reads
-- these objects must be rolled back first):
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-market-comps-rollback.sql
-- ================================================================
BEGIN;

DROP VIEW IF EXISTS public.v_brain_market_comps_context;
DROP FUNCTION IF EXISTS public.brain_market_claim_provider_call(text, text, text);
DROP TABLE IF EXISTS public.brain_market_provider_calls;
DROP TABLE IF EXISTS public.brain_market_sold_cache;
DROP TABLE IF EXISTS public.brain_market_active_snapshots;
DROP TABLE IF EXISTS public.brain_market_comps_config;

COMMIT;
