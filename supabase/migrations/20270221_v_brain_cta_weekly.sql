-- ================================================================
-- KK Brain CTA weekly funnel view (brain/34-cta-ab-rotation phase 2)
--
-- NOT APPLIED. Apply only in gated phase 5 via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270221_v_brain_cta_weekly.sql
-- Never supabase db push.
--
-- One row per ISO week (Monday, UTC) and label_type: prints from cta_label_prints and
-- scans from cta_label_scans (label_type denormalized, falling back to the link's
-- label_type via token). Scans are a leading count only (ATTRIBUTION.md). No session,
-- order, token, IP hash or user agent is selected. label_type check is untouched.
-- security_invoker; admin / service role only; anon / PUBLIC revoked.
-- Re-apply safe: CREATE OR REPLACE VIEW.
-- ================================================================

CREATE OR REPLACE VIEW public.v_brain_cta_weekly
WITH (security_invoker = true) AS
WITH prints AS (
  SELECT date_trunc('week', p.printed_at AT TIME ZONE 'UTC')::date AS week_start,
         p.label_type,
         count(*)::int                                   AS prints,
         count(*) FILTER (WHERE p.order_source = 'kk')::int     AS prints_kk,
         count(*) FILTER (WHERE p.order_source = 'ebay')::int   AS prints_ebay,
         count(*) FILTER (WHERE p.order_source = 'amazon')::int AS prints_amazon
  FROM public.cta_label_prints p
  GROUP BY 1, 2
),
scans AS (
  SELECT date_trunc('week', s.scanned_at AT TIME ZONE 'UTC')::date AS week_start,
         COALESCE(s.label_type, l.label_type, 'unknown')          AS label_type,
         count(*)::int                                           AS scans,
         count(DISTINCT s.token)::int                            AS unique_tokens_scanned
  FROM public.cta_label_scans s
  LEFT JOIN public.cta_label_links l ON l.token = s.token
  GROUP BY 1, 2
)
SELECT COALESCE(pr.week_start, sc.week_start)              AS week_start,
       COALESCE(pr.label_type, sc.label_type)              AS label_type,
       CASE COALESCE(pr.label_type, sc.label_type)
            WHEN 'channel_cta' THEN 'direct15'
            ELSE NULL END                                  AS default_coupon_code,
       COALESCE(pr.prints, 0)                              AS prints,
       COALESCE(pr.prints_kk, 0)                           AS prints_kk,
       COALESCE(pr.prints_ebay, 0)                         AS prints_ebay,
       COALESCE(pr.prints_amazon, 0)                       AS prints_amazon,
       COALESCE(sc.scans, 0)                               AS scans,
       COALESCE(sc.unique_tokens_scanned, 0)               AS unique_tokens_scanned,
       CASE WHEN COALESCE(pr.prints, 0) = 0 THEN NULL
            ELSE round(COALESCE(sc.unique_tokens_scanned, 0)::numeric / pr.prints, 4)
       END                                                 AS scan_rate
FROM prints pr
FULL OUTER JOIN scans sc
  ON sc.week_start = pr.week_start AND sc.label_type = pr.label_type
WHERE (COALESCE(public.is_admin(), false) OR auth.role() = 'service_role');

COMMENT ON VIEW public.v_brain_cta_weekly IS
  'KK Brain plan 34: CTA insert prints and scans per ISO week and label_type. Scans are a leading count, not sales. Read-only.';

REVOKE ALL ON public.v_brain_cta_weekly FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_brain_cta_weekly TO authenticated, service_role;
