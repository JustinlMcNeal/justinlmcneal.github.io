-- eBay Promoted Listings General (CPS) MVP
-- Shared campaign config + per-product live ad rate cache

BEGIN;

CREATE TABLE IF NOT EXISTS public.ebay_marketing_config (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  campaign_id text,
  campaign_name text NOT NULL DEFAULT 'KK Promoted General',
  default_bid_pct numeric(5, 2) NOT NULL DEFAULT 2.0
    CHECK (default_bid_pct >= 2.0 AND default_bid_pct <= 100.0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.ebay_marketing_config (id, campaign_name, default_bid_pct)
VALUES (1, 'KK Promoted General', 2.0)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.ebay_marketing_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ebay_marketing_config_admin_all ON public.ebay_marketing_config;
CREATE POLICY ebay_marketing_config_admin_all
  ON public.ebay_marketing_config
  FOR ALL
  TO authenticated
  USING (COALESCE(public.is_admin(), false))
  WITH CHECK (COALESCE(public.is_admin(), false));

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS ebay_ad_id text,
  ADD COLUMN IF NOT EXISTS ebay_ad_rate_pct numeric(5, 2),
  ADD COLUMN IF NOT EXISTS ebay_ad_synced_at timestamptz;

COMMENT ON COLUMN public.products.ebay_ad_id IS 'eBay Promoted Listings General ad id (CPS)';
COMMENT ON COLUMN public.products.ebay_ad_rate_pct IS 'Live CPS ad rate percent (bidPercentage) when promoted';
COMMENT ON COLUMN public.products.ebay_ad_synced_at IS 'When ebay_ad_id / ebay_ad_rate_pct were last synced from Marketing API';

COMMIT;
