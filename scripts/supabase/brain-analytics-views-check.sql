-- KK Brain analytics views SELECT-only check (brain/26-analytics-views phase 2). Run after apply:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-analytics-views-check.sql --split
SELECT 'v_brain_sku_velocity' AS view, count(*) AS rows FROM public.v_brain_sku_velocity;
SELECT 'v_brain_sku_profit_unit' AS view, count(*) AS rows, sum(settled_units) AS units FROM public.v_brain_sku_profit_unit;
SELECT 'v_brain_listing_health' AS view, count(*) AS rows FROM public.v_brain_listing_health;
SELECT 'v_brain_sku_cover' AS view, count(*) AS rows, count(days_of_cover) AS with_cover FROM public.v_brain_sku_cover;
SELECT 'v_brain_sku_ads' AS view, count(*) AS rows, sum(ad_spend_cents) AS ad_spend_cents FROM public.v_brain_sku_ads;
SELECT c.relname, c.reloptions FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
WHERE ns.nspname = 'public' AND c.relname IN ('v_brain_sku_velocity','v_brain_sku_profit_unit','v_brain_listing_health','v_brain_sku_cover','v_brain_sku_ads');
SELECT act_type_enabled -> 'analytics_views' AS analytics_views FROM public.brain_settings;
