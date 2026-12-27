-- Plan 73 SELECT-only check. Safe on live. No writes.
SELECT
  to_regclass('public.brain_incoming_parcels') IS NOT NULL AS incoming_table,
  to_regclass('public.brain_product_quotes') IS NOT NULL AS quotes_table,
  to_regclass('public.brain_parcel_draft_config') IS NOT NULL AS config_table,
  to_regprocedure('public.brain_restock_cover_v2(integer)') IS NOT NULL AS cover_v2,
  to_regprocedure('public.brain_restock_cover(integer)') IS NOT NULL AS cover_v1_untouched;

SELECT column_name
  FROM information_schema.columns
 WHERE table_schema = 'public'
   AND table_name = 'parcel_plan_items'
   AND column_name IN (
     'source', 'owner_edited', 'dismissed_until', 'line_kind', 'price_source',
     'weight_source', 'brain_reason', 'incoming_parcel_id', 'ordered_at',
     'provisional_landed_usd', 'actual_landed_usd'
   )
 ORDER BY column_name;

SELECT id, auto_draft_enabled, dismiss_snooze_days, quote_max_age_days, warehouse_days_default
  FROM public.brain_parcel_draft_config;

SELECT source, status, count(*) AS n
  FROM public.parcel_plan_items
 GROUP BY 1, 2
 ORDER BY 1, 2;

SELECT count(*) AS cover_v2_rows,
       count(*) FILTER (WHERE inbound_units > 0) AS with_inbound,
       count(*) FILTER (WHERE last_unit_price_cny IS NULL AND owner_quote_cny IS NULL) AS needs_price
  FROM public.brain_restock_cover_v2(45);
