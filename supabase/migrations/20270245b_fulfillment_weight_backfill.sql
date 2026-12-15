-- ================================================================
-- KK Brain plan 60 phase 3 -- fulfillment weight backfill
-- fulfillment_shipments.package_weight_g_final := sum(line qty * products.weight_g)
-- for the order, ONLY where package_weight_g_final IS NULL (0 of 86 labels had it
-- on 2026-12-15). Never overwrites a recorded weight. Orders with any line whose
-- product has no weight are skipped (no partial guess). Weights are backfilled from
-- the catalog, not measured.
-- NOT APPLIED: phase 5 applies via
--   node scripts/supabase/brain-exec-sql.mjs --file <this file>
-- Re-run safe: the IS NULL guard makes a second run a no-op.
-- Count check after apply:
--   SELECT count(*) FILTER (WHERE package_weight_g_final IS NOT NULL) FROM public.fulfillment_shipments;
-- ================================================================

WITH line_w AS (
  SELECT
    l.stripe_checkout_session_id                                         AS sid,
    count(*)                                                             AS n_lines,
    count(*) FILTER (WHERE p.weight_g IS NOT NULL AND p.weight_g > 0)    AS n_weighted,
    sum(coalesce(l.quantity, 1) * p.weight_g) FILTER (WHERE p.weight_g > 0) AS grams
  FROM public.line_items_raw l
  LEFT JOIN public.products p ON p.code = l.product_id
  WHERE l.stripe_checkout_session_id IS NOT NULL
    AND l.product_id IS NOT NULL
  GROUP BY l.stripe_checkout_session_id
)
UPDATE public.fulfillment_shipments f
SET package_weight_g_final = round(w.grams)::int
FROM line_w w
WHERE f.stripe_checkout_session_id = w.sid
  AND f.package_weight_g_final IS NULL
  AND w.n_lines > 0
  AND w.n_weighted = w.n_lines
  AND w.grams > 0;
