-- ================================================================
-- KK Brain restock and parcel - SELECT-only drift check
-- (brain/13-restock-parcel phase 4)
-- Read-only: zero writes, zero DDL. Safe to run any time after
-- supabase/migrations/20261225_brain_restock_cover.sql is applied:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-restock-check.sql
--
-- Every *_leak / *_bad count should be 0. candidate_count and
-- soft_cap_usd are informational (feed the phase 11 calibrate notes).
-- ================================================================

WITH cover AS (
  SELECT * FROM public.brain_restock_cover(45)
),
cap AS (
  SELECT * FROM public.brain_restock_cash_cap()
),
live_virtual_parents AS (
  SELECT DISTINCT r.bundle_variant_id AS variant_id
    FROM public.inventory_bundle_rules r
   WHERE r.rule_type = 'virtual_bundle'
     AND r.is_active = true
)
SELECT
  (SELECT count(*) FROM cover)                                          AS candidate_count,
  (SELECT count(*) FROM cover WHERE sellable = 0)                       AS candidates_zero_sellable,
  (SELECT COALESCE(sum(suggested_qty), 0) FROM cover)                   AS suggested_units_total,
  (SELECT count(*) FROM cover
    WHERE unit_weight_g IS NULL OR unit_weight_g <= 0)                  AS candidates_missing_weight,
  (SELECT count(*) FROM cover
    WHERE last_unit_price_cny IS NULL OR last_unit_price_cny <= 0)      AS candidates_missing_cny_price,
  (SELECT count(*) FROM cover
    WHERE unit_weight_g > 8500)                                         AS candidates_single_unit_overweight,
  (SELECT profit_30d_cents FROM cap)                                    AS profit_30d_cents,
  (SELECT soft_cap_usd FROM cap)                                        AS soft_cap_usd,
  (SELECT count(*) FROM cover c
     JOIN public.products p ON p.id = c.product_id
    WHERE p.ebay_do_not_list IS DISTINCT FROM false)                    AS do_not_list_leak,
  (SELECT count(*) FROM cover c
    WHERE NOT EXISTS (
      SELECT 1 FROM public.product_variants v
       WHERE v.product_id = c.product_id
         AND v.is_active
         AND v.id NOT IN (SELECT variant_id FROM live_virtual_parents)
    ))                                                                  AS virtual_parent_leak,
  (SELECT count(*) FROM cover
    WHERE suggested_qty < 0 OR sellable < 0 OR days_of_cover >= 45)     AS contract_bad,
  (SELECT count(*) FROM public.brain_restock_cover(7))                  AS candidate_count_7d,
  (to_regclass('public.v_brain_revive_board') IS NOT NULL)              AS revive_board_present,
  (to_regclass('public.brain_push_prefs') IS NOT NULL)                  AS push_prefs_present;
