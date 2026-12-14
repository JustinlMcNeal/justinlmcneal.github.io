-- ================================================================
-- KK Brain parcel automation: door time, late, receive gap, inbound views
-- (brain/31-parcel-automation phase 2)
--
-- NOT APPLIED. Apply in gated phase 5 after 20270218_brain_parcel_tracking.sql:
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270218b_brain_parcel_views.sql
-- Never supabase db push.
--
-- Views (all read only; admin or service role only: a signed-in non-admin
-- sees 0 rows; anon has no grant):
--   1. v_brain_parcel_door_time  one row per tracking row on an approved,
--      not voided import: door days = median door days for that shipper when
--      it has at least 3 delivered rows, else the 7-day baseline;
--      expected_door_at = shipped_at + door days.
--   2. v_brain_parcel_late  status label_created or in_transit, not received,
--      now past expected_door_at. Theme parcel_late (one bell per parcel per
--      Eastern day, written by pulse mode parcel_inbound).
--   3. v_brain_parcel_receive_gap  delivered and inventory_received_at null.
--      Columns (plan 30 contract): parcel_import_id, parcel_id, approved_at,
--      delivered_at, inventory_received_at.
--   4. v_brain_sku_inbound  unreceived matched business_inventory units on
--      approved imports, with ETA.
-- ================================================================

-- ---------------------------------------------------------------
-- 1. Door time
-- ---------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_brain_parcel_door_time AS
WITH shipper_stats AS (
  SELECT t.shipper,
         count(*)::integer AS delivered_count,
         percentile_cont(0.5) WITHIN GROUP (
           ORDER BY extract(epoch FROM (t.arrived_at - t.shipped_at)) / 86400.0
         ) AS median_door_days
    FROM public.brain_parcel_tracking t
   WHERE t.status = 'delivered'
     AND t.shipped_at IS NOT NULL
     AND t.arrived_at IS NOT NULL
   GROUP BY t.shipper
),
tracked AS (
  SELECT t.parcel_import_id,
         p.parcel_id,
         p.approved_at,
         p.inventory_received_at,
         t.tracking_number,
         t.shipper,
         t.status,
         t.shipped_at,
         t.arrived_at,
         COALESCE(s.delivered_count, 0) AS shipper_delivered_count,
         CASE WHEN COALESCE(s.delivered_count, 0) >= 3
              THEN round(s.median_door_days::numeric, 2)
              ELSE 7::numeric END AS door_days,
         CASE WHEN COALESCE(s.delivered_count, 0) >= 3
              THEN 'shipper_median' ELSE 'baseline_7d' END AS door_basis,
         t.updated_at
    FROM public.brain_parcel_tracking t
    JOIN public.parcel_imports p ON p.id = t.parcel_import_id
    LEFT JOIN shipper_stats s ON s.shipper = t.shipper
   WHERE p.status = 'approved'
     AND p.voided_at IS NULL
)
SELECT r.parcel_import_id, r.parcel_id, r.approved_at, r.inventory_received_at,
       r.tracking_number, r.shipper, r.status, r.shipped_at, r.arrived_at,
       r.shipper_delivered_count, r.door_days, r.door_basis,
       CASE WHEN r.shipped_at IS NULL THEN NULL
            ELSE r.shipped_at + make_interval(secs => (r.door_days * 86400)::double precision)
       END AS expected_door_at,
       r.updated_at
  FROM tracked r
 WHERE (COALESCE(public.is_admin(), false) OR auth.role() = 'service_role');

COMMENT ON VIEW public.v_brain_parcel_door_time IS
  'Plan 31: expected door time per tracked approved import. Shipper median when >= 3 delivered rows, else shipped_at + 7 days. Admin or service role only.';

-- ---------------------------------------------------------------
-- 2. Late parcels
-- ---------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_brain_parcel_late AS
SELECT d.parcel_import_id, d.parcel_id, d.tracking_number, d.shipper, d.status,
       d.shipped_at, d.expected_door_at, d.door_days, d.door_basis,
       round((extract(epoch FROM (now() - d.expected_door_at)) / 86400.0)::numeric, 1) AS days_late,
       (now() AT TIME ZONE 'America/New_York')::date AS eastern_day,
       'parcel-late:' || d.parcel_import_id::text || ':' ||
         to_char((now() AT TIME ZONE 'America/New_York')::date, 'YYYY-MM-DD') AS bell_dedupe_key
  FROM public.v_brain_parcel_door_time d
 WHERE d.status IN ('label_created', 'in_transit')
   AND d.inventory_received_at IS NULL
   AND d.expected_door_at IS NOT NULL
   AND now() > d.expected_door_at
   AND (COALESCE(public.is_admin(), false) OR auth.role() = 'service_role');

COMMENT ON VIEW public.v_brain_parcel_late IS
  'Plan 31: tracked parcels still label_created/in_transit past expected door time and not received. Theme parcel_late, one bell per parcel per Eastern day (bell_dedupe_key). Admin or service role only.';

-- ---------------------------------------------------------------
-- 3. Arrived, not received (plan 30 contract columns)
-- ---------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_brain_parcel_receive_gap AS
SELECT p.id AS parcel_import_id,
       p.parcel_id,
       p.approved_at,
       COALESCE(t.arrived_at, t.updated_at) AS delivered_at,
       p.inventory_received_at
  FROM public.brain_parcel_tracking t
  JOIN public.parcel_imports p ON p.id = t.parcel_import_id
 WHERE t.status = 'delivered'
   AND p.status = 'approved'
   AND p.voided_at IS NULL
   AND p.inventory_received_at IS NULL
   AND (COALESCE(public.is_admin(), false) OR auth.role() = 'service_role');

COMMENT ON VIEW public.v_brain_parcel_receive_gap IS
  'Plan 31 (plan 30 contract): delivered parcels with inventory_received_at null. Columns parcel_import_id, parcel_id, approved_at, delivered_at, inventory_received_at. Theme parcel_not_received stays plan 30''s. Admin or service role only.';

-- ---------------------------------------------------------------
-- 4. Inbound units per SKU
-- ---------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_brain_sku_inbound AS
SELECT m.product_id,
       pr.code AS sku,
       m.product_variant_id,
       p.id AS parcel_import_id,
       p.parcel_id,
       p.approved_at,
       sum(COALESCE(i.quantity, 0))::integer AS inbound_units,
       t.status AS tracking_status,
       d.expected_door_at
  FROM public.parcel_imports p
  JOIN public.parcel_import_item_mappings m ON m.parcel_import_id = p.id
  JOIN public.parcel_import_items i ON i.id = m.parcel_import_item_id
  LEFT JOIN public.products pr ON pr.id = m.product_id
  LEFT JOIN public.brain_parcel_tracking t ON t.parcel_import_id = p.id
  LEFT JOIN public.v_brain_parcel_door_time d ON d.parcel_import_id = p.id
 WHERE p.status = 'approved'
   AND p.voided_at IS NULL
   AND p.inventory_received_at IS NULL
   AND m.product_id IS NOT NULL
   AND m.row_type = 'business_inventory'
   AND (COALESCE(public.is_admin(), false) OR auth.role() = 'service_role')
 GROUP BY m.product_id, pr.code, m.product_variant_id, p.id, p.parcel_id, p.approved_at,
          t.status, d.expected_door_at;

COMMENT ON VIEW public.v_brain_sku_inbound IS
  'Plan 31: unreceived matched business_inventory units on approved, not voided imports, with tracking status and expected door time. Read only. Admin or service role only.';

-- ---------------------------------------------------------------
-- 5. Grants
-- ---------------------------------------------------------------
REVOKE ALL ON TABLE public.v_brain_parcel_door_time   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.v_brain_parcel_late        FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.v_brain_parcel_receive_gap FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.v_brain_sku_inbound        FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.v_brain_parcel_door_time   TO authenticated, service_role;
GRANT SELECT ON TABLE public.v_brain_parcel_late        TO authenticated, service_role;
GRANT SELECT ON TABLE public.v_brain_parcel_receive_gap TO authenticated, service_role;
GRANT SELECT ON TABLE public.v_brain_sku_inbound        TO authenticated, service_role;
