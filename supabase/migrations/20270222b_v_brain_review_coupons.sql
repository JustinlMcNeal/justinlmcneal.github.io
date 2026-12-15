-- ================================================================
-- KK Brain review coupon view (brain/35-reviews-and-ugc phase 2)
--
-- NOT APPLIED. Apply only in gated phase 6 via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270222b_v_brain_review_coupons.sql
-- Never supabase db push.
--
-- One row per product code: review coupons issued vs redeemed (used_at is not null).
-- review_coupons joins reviews on review_id. Coupon codes, reviewer email / name,
-- phone and used_order_id are never selected. security_invoker; anon / PUBLIC revoked.
-- Re-apply safe: CREATE OR REPLACE VIEW.
-- ================================================================

CREATE OR REPLACE VIEW public.v_brain_review_coupons
WITH (security_invoker = true) AS
SELECT rv.product_id                                                   AS product_code,
       p.id                                                            AS product_id,
       count(rc.id)::int                                               AS coupons_issued,
       count(rc.id) FILTER (WHERE rc.used_at IS NOT NULL)::int         AS coupons_redeemed,
       CASE WHEN count(rc.id) = 0 THEN NULL
            ELSE round((count(rc.id) FILTER (WHERE rc.used_at IS NOT NULL))::numeric / count(rc.id), 4)
       END                                                             AS redemption_rate,
       count(rc.id) FILTER (WHERE rc.used_at IS NULL AND rc.expires_at IS NOT NULL AND rc.expires_at < now())::int AS coupons_expired,
       count(rc.id) FILTER (WHERE rc.created_at >= now() - interval '90 days')::int AS coupons_issued_90d,
       count(rc.id) FILTER (WHERE rc.used_at >= now() - interval '90 days')::int    AS coupons_redeemed_90d,
       round(avg(rc.discount_value)::numeric, 2)                       AS avg_discount_value,
       max(rc.created_at)                                              AS last_issued_at,
       max(rc.used_at)                                                 AS last_redeemed_at
FROM public.review_coupons rc
JOIN public.reviews rv ON rv.id = rc.review_id
LEFT JOIN public.products p ON p.code = rv.product_id
WHERE (COALESCE(public.is_admin(), false) OR auth.role() = 'service_role')  -- admin / service role only (phase 6 audit fix)
GROUP BY rv.product_id, p.id;

COMMENT ON VIEW public.v_brain_review_coupons IS
  'KK Brain plan 35: review coupon issued vs redeemed per product code (no codes, no PII). Read-only.';

REVOKE ALL ON public.v_brain_review_coupons FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_brain_review_coupons TO authenticated, service_role;
