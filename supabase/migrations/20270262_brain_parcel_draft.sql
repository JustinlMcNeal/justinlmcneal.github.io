-- ================================================================
-- KK Brain crew parcel draft and incoming parcels
-- (brain/73-crew-parcel-draft-and-incoming phase 1)
--
-- STATUS: NOT APPLIED. Apply only in phase 2 via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270262_brain_parcel_draft.sql
-- Never supabase db push.
-- Selftest after apply (always rolls back):
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-parcel-draft-selftest.sql --expect-error brain_parcel_draft_selftest_passed
-- Check (SELECT-only): scripts/supabase/brain-parcel-draft-check.sql
-- Rollback:            scripts/supabase/brain-parcel-draft-rollback.sql
--
-- Prefix note: plan locked 20270261, but that prefix is already used by
-- 20270261_brain_item_specifics_auto_cron.sql. Phase 1 finding (i) records
-- the bump to 20270262.
--
-- Does not edit brain_restock_cover v1. No stock, channel qty, or
-- products.unit_cost write. auto_draft_enabled ships false.
-- Re-apply safe: IF NOT EXISTS / ADD COLUMN IF NOT EXISTS / CREATE OR REPLACE.
-- ================================================================

-- ---------------------------------------------------------------
-- 1. parcel_plan_items ownership + incoming columns
-- ---------------------------------------------------------------
ALTER TABLE public.parcel_plan_items
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS owner_edited boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS dismissed_until timestamptz NULL,
  ADD COLUMN IF NOT EXISTS line_kind text NULL,
  ADD COLUMN IF NOT EXISTS price_source text NULL,
  ADD COLUMN IF NOT EXISTS weight_source text NULL,
  ADD COLUMN IF NOT EXISTS brain_reason jsonb NULL,
  ADD COLUMN IF NOT EXISTS incoming_parcel_id uuid NULL,
  ADD COLUMN IF NOT EXISTS ordered_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS provisional_landed_usd numeric(12,4) NULL,
  ADD COLUMN IF NOT EXISTS actual_landed_usd numeric(12,4) NULL;

UPDATE public.parcel_plan_items
   SET source = 'manual'
 WHERE source IS NULL OR btrim(source) = '';

ALTER TABLE public.parcel_plan_items
  DROP CONSTRAINT IF EXISTS parcel_plan_items_source_check,
  DROP CONSTRAINT IF EXISTS parcel_plan_items_line_kind_check,
  DROP CONSTRAINT IF EXISTS parcel_plan_items_price_source_check,
  DROP CONSTRAINT IF EXISTS parcel_plan_items_weight_source_check,
  DROP CONSTRAINT IF EXISTS parcel_plan_items_brain_reason_check,
  DROP CONSTRAINT IF EXISTS parcel_plan_items_provisional_landed_check,
  DROP CONSTRAINT IF EXISTS parcel_plan_items_actual_landed_check;

ALTER TABLE public.parcel_plan_items
  ADD CONSTRAINT parcel_plan_items_source_check
    CHECK (source IN ('manual', 'brain')),
  ADD CONSTRAINT parcel_plan_items_line_kind_check
    CHECK (line_kind IS NULL OR line_kind IN ('restock', 'trial', 'manual')),
  ADD CONSTRAINT parcel_plan_items_price_source_check
    CHECK (price_source IS NULL OR price_source IN ('parcel_history', 'owner_quote')),
  ADD CONSTRAINT parcel_plan_items_weight_source_check
    CHECK (weight_source IS NULL OR weight_source IN ('parcel_history', 'product')),
  ADD CONSTRAINT parcel_plan_items_brain_reason_check
    CHECK (brain_reason IS NULL OR jsonb_typeof(brain_reason) = 'object'),
  ADD CONSTRAINT parcel_plan_items_provisional_landed_check
    CHECK (provisional_landed_usd IS NULL OR provisional_landed_usd >= 0),
  ADD CONSTRAINT parcel_plan_items_actual_landed_check
    CHECK (actual_landed_usd IS NULL OR actual_landed_usd >= 0);

CREATE INDEX IF NOT EXISTS parcel_plan_items_source_status_idx
  ON public.parcel_plan_items (source, status, owner_edited);
CREATE INDEX IF NOT EXISTS parcel_plan_items_incoming_idx
  ON public.parcel_plan_items (incoming_parcel_id)
  WHERE incoming_parcel_id IS NOT NULL;

-- ---------------------------------------------------------------
-- 2. Incoming parcels
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_incoming_parcels (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  name              text          NOT NULL,
  ordered_at        timestamptz   NOT NULL DEFAULT now(),
  status            text          NOT NULL DEFAULT 'ordered',
  tracking_number   text          NULL,
  shipper           text          NULL,
  shipped_at        timestamptz   NULL,
  delivered_at      timestamptz   NULL,
  parcel_import_id  uuid          NULL REFERENCES public.parcel_imports(id) ON DELETE SET NULL,
  eta_date          date          NULL,
  notes             text          NULL,
  created_at        timestamptz   NOT NULL DEFAULT now(),
  updated_at        timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT brain_incoming_parcels_name_check
    CHECK (btrim(name) <> ''),
  CONSTRAINT brain_incoming_parcels_status_check
    CHECK (status IN ('ordered', 'at_warehouse', 'shipped', 'delivered', 'received', 'cancelled')),
  CONSTRAINT brain_incoming_parcels_tracking_check
    CHECK (tracking_number IS NULL OR btrim(tracking_number) <> ''),
  CONSTRAINT brain_incoming_parcels_import_key UNIQUE (parcel_import_id)
);

COMMENT ON TABLE public.brain_incoming_parcels IS
  'Plan 73: parcels Justin marked ordered, tracked until received. Admin all through the page. Never changes stock.';

CREATE INDEX IF NOT EXISTS brain_incoming_parcels_status_idx
  ON public.brain_incoming_parcels (status, ordered_at DESC);

DROP TRIGGER IF EXISTS brain_incoming_parcels_set_updated_at ON public.brain_incoming_parcels;
CREATE TRIGGER brain_incoming_parcels_set_updated_at
  BEFORE UPDATE ON public.brain_incoming_parcels
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.parcel_plan_items
  DROP CONSTRAINT IF EXISTS parcel_plan_items_incoming_parcel_fk;
ALTER TABLE public.parcel_plan_items
  ADD CONSTRAINT parcel_plan_items_incoming_parcel_fk
    FOREIGN KEY (incoming_parcel_id) REFERENCES public.brain_incoming_parcels(id) ON DELETE SET NULL;

-- ---------------------------------------------------------------
-- 3. Owner quotes (history; newest wins)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_product_quotes (
  id                  uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id          uuid          NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  unit_price_cny      numeric(10,2) NOT NULL,
  seller_freight_cny  numeric(10,2) NULL,
  weight_g            numeric(10,1) NULL,
  note                text          NULL,
  created_at          timestamptz   NOT NULL DEFAULT now(),
  created_by          uuid          NULL,
  CONSTRAINT brain_product_quotes_price_check CHECK (unit_price_cny > 0),
  CONSTRAINT brain_product_quotes_freight_check
    CHECK (seller_freight_cny IS NULL OR seller_freight_cny >= 0),
  CONSTRAINT brain_product_quotes_weight_check
    CHECK (weight_g IS NULL OR weight_g > 0)
);

COMMENT ON TABLE public.brain_product_quotes IS
  'Plan 73: Justin typed ¥ quotes. Newest row per product wins. Does not change products or past imports.';

CREATE INDEX IF NOT EXISTS brain_product_quotes_product_created_idx
  ON public.brain_product_quotes (product_id, created_at DESC);

-- ---------------------------------------------------------------
-- 4. Config (one row, id = 1)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_parcel_draft_config (
  id                       smallint PRIMARY KEY DEFAULT 1,
  auto_draft_enabled       boolean  NOT NULL DEFAULT false,
  dismiss_snooze_days      integer  NOT NULL DEFAULT 14,
  quote_max_age_days       integer  NOT NULL DEFAULT 180,
  warehouse_days_default   integer  NOT NULL DEFAULT 7,
  updated_at               timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_parcel_draft_config_one_row CHECK (id = 1),
  CONSTRAINT brain_parcel_draft_config_snooze_check
    CHECK (dismiss_snooze_days >= 1 AND dismiss_snooze_days <= 90),
  CONSTRAINT brain_parcel_draft_config_quote_age_check
    CHECK (quote_max_age_days >= 1 AND quote_max_age_days <= 730),
  CONSTRAINT brain_parcel_draft_config_warehouse_check
    CHECK (warehouse_days_default >= 1 AND warehouse_days_default <= 60)
);

COMMENT ON TABLE public.brain_parcel_draft_config IS
  'Plan 73: one-row crew draft config. auto_draft_enabled ships false. Admin SELECT, service ALL.';

INSERT INTO public.brain_parcel_draft_config (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS brain_parcel_draft_config_set_updated_at ON public.brain_parcel_draft_config;
CREATE TRIGGER brain_parcel_draft_config_set_updated_at
  BEFORE UPDATE ON public.brain_parcel_draft_config
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------
-- 5. RLS + grants (Data API is not auto-exposed)
-- ---------------------------------------------------------------
ALTER TABLE public.brain_incoming_parcels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brain_product_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brain_parcel_draft_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_incoming_parcels_admin_all ON public.brain_incoming_parcels;
CREATE POLICY brain_incoming_parcels_admin_all
  ON public.brain_incoming_parcels
  FOR ALL TO authenticated
  USING (COALESCE(public.is_admin(), false))
  WITH CHECK (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_incoming_parcels_service_all ON public.brain_incoming_parcels;
CREATE POLICY brain_incoming_parcels_service_all
  ON public.brain_incoming_parcels
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS brain_product_quotes_admin_select ON public.brain_product_quotes;
CREATE POLICY brain_product_quotes_admin_select
  ON public.brain_product_quotes
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_product_quotes_admin_insert ON public.brain_product_quotes;
CREATE POLICY brain_product_quotes_admin_insert
  ON public.brain_product_quotes
  FOR INSERT TO authenticated
  WITH CHECK (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_product_quotes_service_all ON public.brain_product_quotes;
CREATE POLICY brain_product_quotes_service_all
  ON public.brain_product_quotes
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS brain_parcel_draft_config_admin_select ON public.brain_parcel_draft_config;
CREATE POLICY brain_parcel_draft_config_admin_select
  ON public.brain_parcel_draft_config
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_parcel_draft_config_service_all ON public.brain_parcel_draft_config;
CREATE POLICY brain_parcel_draft_config_service_all
  ON public.brain_parcel_draft_config
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_incoming_parcels FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_product_quotes FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_parcel_draft_config FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.brain_incoming_parcels TO authenticated;
GRANT SELECT, INSERT ON TABLE public.brain_product_quotes TO authenticated;
GRANT SELECT ON TABLE public.brain_parcel_draft_config TO authenticated;
GRANT ALL ON TABLE public.brain_incoming_parcels TO service_role;
GRANT ALL ON TABLE public.brain_product_quotes TO service_role;
GRANT ALL ON TABLE public.brain_parcel_draft_config TO service_role;

-- ---------------------------------------------------------------
-- 6. Cover v2 (does not replace v1)
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.brain_restock_cover_v2(
  p_cover_days integer DEFAULT 45
)
RETURNS TABLE (
  product_id          uuid,
  code                text,
  name                text,
  sellable            integer,
  units_30d           integer,
  units_90d           integer,
  days_of_cover       numeric,
  suggested_qty       integer,
  unit_weight_g       numeric,
  last_unit_price_cny numeric,
  sell_price_usd      numeric,
  inbound_units       integer,
  owner_quote_cny     numeric,
  owner_quote_at      timestamptz
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH cfg AS (
    SELECT COALESCE(
             (SELECT c.quote_max_age_days FROM public.brain_parcel_draft_config c WHERE c.id = 1),
             180
           ) AS quote_max_age_days
  ),
  sales AS (
    SELECT
      li.product_id AS code,
      COALESCE(SUM(li.quantity) FILTER (
        WHERE li.order_date >= now() - interval '30 days'
      ), 0)::int AS units_30d,
      COALESCE(SUM(li.quantity), 0)::int AS units_90d
    FROM line_items_raw li
    LEFT JOIN orders_raw o
      ON o.stripe_checkout_session_id = li.stripe_checkout_session_id
    WHERE li.order_date >= now() - interval '90 days'
      AND NOT (
        o.refund_status IS NOT DISTINCT FROM 'full'
        AND COALESCE(o.refund_reason, 'cancelled_before_ship') = 'cancelled_before_ship'
      )
    GROUP BY 1
  ),
  live_virtual_parents AS (
    SELECT DISTINCT r.bundle_variant_id AS variant_id
    FROM inventory_bundle_rules r
    WHERE r.rule_type = 'virtual_bundle'
      AND r.is_active = true
  ),
  sellable AS (
    SELECT
      v.product_id,
      COALESCE(SUM(GREATEST(public.get_channel_sync_available_qty(v.id), 0)), 0)::int AS sellable
    FROM product_variants v
    WHERE v.is_active
      AND NOT EXISTS (
        SELECT 1 FROM live_virtual_parents vp WHERE vp.variant_id = v.id
      )
    GROUP BY 1
  ),
  last_buy AS (
    SELECT DISTINCT ON (m.product_id)
      m.product_id, i.unit_price_cny, i.item_weight_grams, i.quantity
    FROM parcel_import_item_mappings m
    JOIN parcel_import_items i ON i.id = m.parcel_import_item_id
    WHERE m.product_id IS NOT NULL
    ORDER BY m.product_id, i.created_at DESC
  ),
  plan_inbound AS (
    SELECT i.product_id, COALESCE(SUM(i.qty), 0)::int AS inbound_units
    FROM public.parcel_plan_items i
    LEFT JOIN public.brain_incoming_parcels p ON p.id = i.incoming_parcel_id
    WHERE i.product_id IS NOT NULL
      AND i.status = 'ordered'
      AND (p.id IS NULL OR p.status NOT IN ('received', 'cancelled'))
    GROUP BY 1
  ),
  import_inbound AS (
    SELECT s.product_id, COALESCE(SUM(s.inbound_units), 0)::int AS inbound_units
    FROM public.v_brain_sku_inbound s
    WHERE s.product_id IS NOT NULL
    GROUP BY 1
  ),
  newest_quote AS (
    SELECT DISTINCT ON (q.product_id)
      q.product_id, q.unit_price_cny, q.created_at
    FROM public.brain_product_quotes q
    CROSS JOIN cfg
    WHERE q.created_at >= now() - make_interval(days => cfg.quote_max_age_days)
    ORDER BY q.product_id, q.created_at DESC
  ),
  base AS (
    SELECT
      p.id,
      p.code,
      p.name,
      COALESCE(se.sellable, 0) AS sellable,
      COALESCE(pi.inbound_units, 0) + COALESCE(ii.inbound_units, 0) AS inbound_units,
      sa.units_30d,
      sa.units_90d,
      CASE
        WHEN sa.units_30d > 0 THEN sa.units_30d::numeric / 30
        ELSE sa.units_90d::numeric / 90
      END AS per_day,
      lb.unit_price_cny,
      COALESCE(
        CASE WHEN lb.quantity > 0 AND lb.item_weight_grams > 0
             THEN round(lb.item_weight_grams / lb.quantity, 1) END,
        p.weight_g
      ) AS unit_weight_g,
      COALESCE(p.ebay_price_cents / 100.0, p.price) AS sell_price_usd,
      nq.unit_price_cny AS owner_quote_cny,
      nq.created_at AS owner_quote_at
    FROM products p
    JOIN sales sa ON sa.code = p.code
    LEFT JOIN sellable se ON se.product_id = p.id
    LEFT JOIN last_buy lb ON lb.product_id = p.id
    LEFT JOIN plan_inbound pi ON pi.product_id = p.id
    LEFT JOIN import_inbound ii ON ii.product_id = p.id
    LEFT JOIN newest_quote nq ON nq.product_id = p.id
    WHERE p.is_active
      AND p.ebay_do_not_list = false
      AND COALESCE(p.site_only_backorder, false) = false
      AND upper(replace(p.code, '_', '-')) NOT IN (
        'KK-0025', 'KK-0034', 'KK-0034B', 'KK-0054',
        'KK-0067', 'KK-0069', 'KK-0067-0069B', 'KK-0067B'
      )
      AND EXISTS (
        SELECT 1 FROM product_variants v2
        WHERE v2.product_id = p.id
          AND v2.is_active
          AND NOT EXISTS (
            SELECT 1 FROM live_virtual_parents vp WHERE vp.variant_id = v2.id
          )
      )
  )
  SELECT
    b.id,
    b.code,
    b.name,
    b.sellable,
    b.units_30d,
    b.units_90d,
    round((b.sellable + b.inbound_units) / b.per_day, 1) AS days_of_cover,
    GREATEST(CEIL(b.per_day * p_cover_days * 1.5) - (b.sellable + b.inbound_units), 0)::int AS suggested_qty,
    b.unit_weight_g,
    b.unit_price_cny AS last_unit_price_cny,
    b.sell_price_usd,
    b.inbound_units,
    b.owner_quote_cny,
    b.owner_quote_at
  FROM base b
  WHERE b.per_day > 0
    AND (b.sellable + b.inbound_units) / b.per_day < p_cover_days
  ORDER BY (b.sellable + b.inbound_units) / b.per_day ASC, b.units_30d DESC, b.units_90d DESC;
$$;

COMMENT ON FUNCTION public.brain_restock_cover_v2(integer) IS
  'Plan 73: v1 cover columns plus inbound_units and newest owner quote. Cover uses sellable + inbound (ordered plan rows + v_brain_sku_inbound). Skips do-not-list, frozen coins, and site-only backorder. Does not replace brain_restock_cover v1.';

REVOKE ALL ON FUNCTION public.brain_restock_cover_v2(integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.brain_restock_cover_v2(integer) TO authenticated, service_role;
