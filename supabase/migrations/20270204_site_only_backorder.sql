-- KK Brain plan 17-site-pod phase 4: site-only backorder (hack-order) flag
-- STATUS: NOT APPLIED. Phase 9 applies it with owner go via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270204_site_only_backorder.sql
-- Never supabase db push.

BEGIN;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS site_only_backorder boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.products.site_only_backorder IS
  'Intentional hack-order / backorder SKU sold on the KK site only (4-6 week wait). When true, marketplace (eBay/Amazon) relist and qty raises must refuse; lowering qty toward 0 stays allowed; never auto-ends a listing. Set by owner approval only; zero stock alone does not set it.';

COMMIT;
