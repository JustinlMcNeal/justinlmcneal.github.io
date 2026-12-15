-- ================================================================
-- KK Brain review sentiment view (brain/35-reviews-and-ugc phase 2)
--
-- NOT APPLIED. Apply only in gated phase 6 via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270222_v_brain_review_sentiment.sql
-- Never supabase db push.
--
-- One row per product code with KK site review ratings. reviews.product_id is
-- TEXT holding the product code (KK-XXXX) and joins products.code, not products.id.
-- No PII: reviewer_email, reviewer_name, phone and review text are never selected.
-- security_invoker, so reviews / products RLS applies. anon and PUBLIC revoked.
-- Rejected / spam reviews are excluded. low = rating <= 2.
-- Re-apply safe: CREATE OR REPLACE VIEW.
-- ================================================================

CREATE OR REPLACE VIEW public.v_brain_review_sentiment
WITH (security_invoker = true) AS
WITH r AS (
  SELECT rv.product_id AS product_code,
         rv.rating::int AS rating,
         rv.status,
         rv.photo_url IS NOT NULL AND btrim(rv.photo_url) <> '' AS has_photo,
         rv.created_at
  FROM public.reviews rv
  WHERE rv.product_id IS NOT NULL
    AND rv.rating BETWEEN 1 AND 5
    AND coalesce(rv.status, 'pending') NOT IN ('rejected', 'spam')
    AND (COALESCE(public.is_admin(), false) OR auth.role() = 'service_role')  -- admin / service role only (phase 6 audit fix)
)
SELECT r.product_code,
       p.id                                                        AS product_id,
       count(*)::int                                               AS reviews_total,
       count(*) FILTER (WHERE r.status = 'approved')::int          AS reviews_approved,
       round(avg(r.rating)::numeric, 2)                            AS avg_rating,
       count(*) FILTER (WHERE r.rating <= 2)::int                  AS low_count,
       count(*) FILTER (WHERE r.rating >= 4)::int                  AS high_count,
       count(*) FILTER (WHERE r.created_at >= now() - interval '90 days')::int AS reviews_90d,
       round(avg(r.rating) FILTER (WHERE r.created_at >= now() - interval '90 days')::numeric, 2) AS avg_rating_90d,
       count(*) FILTER (WHERE r.rating <= 2 AND r.created_at >= now() - interval '90 days')::int AS low_count_90d,
       count(*) FILTER (WHERE r.has_photo)::int                    AS photo_count,
       max(r.created_at)                                           AS last_review_at,
       max(r.created_at) FILTER (WHERE r.rating <= 2)              AS last_low_at,
       CASE
         WHEN count(*) = 0 THEN 'none'
         WHEN avg(r.rating) < 3 OR count(*) FILTER (WHERE r.rating <= 2 AND r.created_at >= now() - interval '90 days') > 0 THEN 'low'
         WHEN avg(r.rating) >= 4 THEN 'good'
         ELSE 'mixed'
       END                                                         AS sentiment
FROM r
LEFT JOIN public.products p ON p.code = r.product_code
GROUP BY r.product_code, p.id;

COMMENT ON VIEW public.v_brain_review_sentiment IS
  'KK Brain plan 35: per product code site review ratings (no PII). Join products.code. Read-only.';

-- Grants: anon / PUBLIC denied, authenticated SELECT (RLS via security_invoker), service role SELECT.
REVOKE ALL ON public.v_brain_review_sentiment FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_brain_review_sentiment TO authenticated, service_role;
