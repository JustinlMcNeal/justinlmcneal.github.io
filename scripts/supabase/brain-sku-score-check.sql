-- ================================================================
-- KK Brain SKU score — drift checks (brain/06-sku-score phase 5)
-- SELECT-only (no writes, no DDL). Safe to run any time after gated
-- phase 10 (schema applied); meaningful after phase 12 (live writes).
-- Run via: node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sku-score-check.sql
-- Each labelled query runs on its own; the expected value is in the
-- comment above it. Phases 12 and 14 stop if a check that expects 0
-- is non-zero. Decision checks ignore is_test rows (NOT is_test).
-- ================================================================

-- ----------------------------------------------------------------
-- check_1_scores_by_platform_state_confidence
-- Expected: informational. ebay rows mostly scored; site/amazon
-- unscored until Plans 17/21; excluded = ebay_do_not_list SKUs.
-- ----------------------------------------------------------------
SELECT 'check_1_scores_by_platform_state_confidence' AS check_name,
       s.platform,
       s.state,
       s.confidence,
       count(*)        AS n,
       min(s.score)    AS min_score,
       max(s.score)    AS max_score
FROM public.brain_sku_scores s
GROUP BY s.platform, s.state, s.confidence
ORDER BY s.platform, s.state, s.confidence;

-- ----------------------------------------------------------------
-- check_2_do_not_list_with_ebay_score
-- Expected: violations = 0. Any product whose ebay_do_not_list is not
-- explicitly false (true or NULL, fail closed) must have no numeric
-- ebay score (state = 'excluded', score IS NULL).
-- ----------------------------------------------------------------
SELECT 'check_2_do_not_list_with_ebay_score' AS check_name,
       count(*) AS violations,
       COALESCE(array_agg(s.sku ORDER BY s.sku) FILTER (WHERE s.sku IS NOT NULL), ARRAY[]::text[]) AS skus
FROM public.brain_sku_scores s
JOIN public.products p
  ON p.id = s.product_id
  OR (s.product_id IS NULL AND p.code = s.sku)
WHERE s.platform = 'ebay'
  AND s.score IS NOT NULL
  AND p.ebay_do_not_list IS DISTINCT FROM false;

-- ----------------------------------------------------------------
-- check_3_duplicate_history
-- Expected: duplicate_groups = 0 (UNIQUE (sku, platform, score_date)).
-- ----------------------------------------------------------------
SELECT 'check_3_duplicate_history' AS check_name,
       count(*) AS duplicate_groups
FROM (
  SELECT h.sku, h.platform, h.score_date
  FROM public.brain_sku_score_history h
  GROUP BY h.sku, h.platform, h.score_date
  HAVING count(*) > 1
) d;

-- ----------------------------------------------------------------
-- check_4_staleness
-- Expected: max_age_hours < 48 once the nightly cron is armed
-- (Pulse marks score_stale > 48h, falls back to sensor order > 168h).
-- ----------------------------------------------------------------
SELECT 'check_4_staleness' AS check_name,
       max(s.computed_at)                                          AS latest_computed_at,
       round((extract(epoch FROM (now() - max(s.computed_at))) / 3600.0)::numeric, 2) AS max_age_hours,
       round((extract(epoch FROM (now() - min(s.computed_at))) / 3600.0)::numeric, 2) AS oldest_row_age_hours
FROM public.brain_sku_scores s;

-- ----------------------------------------------------------------
-- check_5_sku_score_decisions
-- Expected: one acted row per ET score date (dedupe_key
-- sku-score:<score_date>); none left at 'approved'.
-- ----------------------------------------------------------------
SELECT 'check_5_sku_score_decisions' AS check_name,
       d.status,
       count(*)       AS n,
       max(d.ts)      AS latest_ts,
       max(d.dedupe_key) AS latest_dedupe_key
FROM public.brain_decisions d
WHERE d.actor = 'sku-score'
  AND NOT d.is_test
GROUP BY d.status
ORDER BY d.status;

-- ----------------------------------------------------------------
-- check_6_top_5_scored
-- Expected: informational. Highest overall scores.
-- ----------------------------------------------------------------
SELECT 'check_6_top_5_scored' AS check_name,
       s.sku, s.score, s.confidence, s.delta_7d,
       s.why->>'top_drag' AS top_drag, s.computed_at
FROM public.brain_sku_scores s
WHERE s.platform = 'overall'
  AND s.state = 'scored'
ORDER BY s.score DESC, s.sku ASC
LIMIT 5;

-- ----------------------------------------------------------------
-- check_7_bottom_5_scored
-- Expected: informational. Lowest overall scores (fix candidates).
-- ----------------------------------------------------------------
SELECT 'check_7_bottom_5_scored' AS check_name,
       s.sku, s.score, s.confidence, s.delta_7d,
       s.why->>'top_drag' AS top_drag, s.computed_at
FROM public.brain_sku_scores s
WHERE s.platform = 'overall'
  AND s.state = 'scored'
ORDER BY s.score ASC, s.sku ASC
LIMIT 5;
