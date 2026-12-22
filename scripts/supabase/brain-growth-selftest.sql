-- ================================================================
-- KK Brain winner cloning & impression growth self-test
-- (brain/72-winner-cloning-and-impression-growth phase 2)
-- Run ONLY after 20270260_brain_growth.sql is applied:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-growth-selftest.sql --expect-error brain_growth_selftest_passed
-- Every write here is undone: the block always ends in
-- RAISE EXCEPTION 'brain_growth_selftest_passed', which rolls back.
-- Covers:
--   - public.brain_growth_config (defaults, RLS, anon denied, range CHECKs)
--   - public.brain_growth_proposals (all 6 kinds: clone, aspect_fill, ad_boost,
--     margin_recovery_price, ad_taper, fresh_relist; open uniqueness;
--     fresh_relist decision lock without decided_by)
--   - public.brain_growth_antipatterns (family + category scopes, checks, unique active)
--   - public.v_brain_growth_winners (stock, rank, demand_tier, CTR, sales, profit columns)
--   - public.v_brain_category_domination_scorecard (top_structural_gap & sourcing_priority
--     across fixture categories)
-- ================================================================
DO $selftest$
DECLARE
  v_today      date := (now() AT TIME ZONE 'America/New_York')::date;
  v_ok         boolean;
  v_prop_id    uuid;
  v_p1         uuid;
  v_p2         uuid;
  v_p3         uuid;
  v_p4         uuid;
  v_gap        text;
  v_prio       integer;
  v_top10      integer;
  v_rec_gaps   integer;
  v_cnt        integer;
BEGIN
  -- 1) Objects, RLS, anon denied.
  IF to_regclass('public.brain_growth_config') IS NULL
     OR to_regclass('public.brain_growth_proposals') IS NULL
     OR to_regclass('public.brain_growth_antipatterns') IS NULL
     OR to_regclass('public.v_brain_growth_winners') IS NULL
     OR to_regclass('public.v_brain_category_domination_scorecard') IS NULL THEN
    RAISE EXCEPTION 'selftest_fail: migration 20270260 objects missing';
  END IF;

  IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.brain_growth_config'::regclass)
     OR NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.brain_growth_proposals'::regclass)
     OR NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.brain_growth_antipatterns'::regclass) THEN
    RAISE EXCEPTION 'selftest_fail: RLS off on one or more plan 72 tables';
  END IF;

  IF has_table_privilege('anon', 'public.brain_growth_config', 'SELECT')
     OR has_table_privilege('anon', 'public.brain_growth_proposals', 'SELECT')
     OR has_table_privilege('anon', 'public.brain_growth_antipatterns', 'SELECT')
     OR has_table_privilege('anon', 'public.v_brain_growth_winners', 'SELECT')
     OR has_table_privilege('anon', 'public.v_brain_category_domination_scorecard', 'SELECT') THEN
    RAISE EXCEPTION 'selftest_fail: anon can read plan 72 objects';
  END IF;

  -- 2) Config defaults (reset row inside rolled-back tx).
  DELETE FROM public.brain_growth_config;
  INSERT INTO public.brain_growth_config (id) VALUES (1);

  SELECT (
    clone_max_receivers_per_win = 3
    AND clone_category_scope = true
    AND winner_min_sales_30d = 2
    AND winner_ad_enabled = false
    AND winner_ad_max_rate_pct IS NULL
    AND winner_ad_raise_points = 2
    AND winner_ad_max_listings = 3
    AND aspect_fill_daily_cap = 3
    AND offer_context_enabled = false
    AND offer_above_median_pct = 5
    AND min_ad_boost_stock = 3
    AND min_ad_boost_days_of_stock = 14
    AND velocity_window_days = 30
    AND ad_boost_organic_skip_top = 3
    AND ad_boost_rank_max = 25
    AND rank_max_age_days = 7
    AND demand_weight_high = 1.5
    AND demand_weight_balanced = 1.0
    AND demand_weight_crowded = 0.5
    AND margin_recovery_enabled = false
    AND margin_recovery_step_min_pct = 5
    AND margin_recovery_step_max_pct = 10
    AND ad_taper_enabled = false
    AND ad_taper_top_rank = 3
    AND ad_taper_hold_days = 14
    AND ad_taper_step_points = 2
    AND antipattern_min_reverts = 2
    AND antipattern_window_days = 90
    AND antipattern_ttl_days = 180
    AND fresh_relist_enabled = false
    AND fresh_relist_min_stock = 3
    AND fresh_relist_zero_sales_days = 60
    AND fresh_relist_stalled_impressions = 25
    AND fresh_relist_min_sell_through IS NULL
  ) INTO v_ok FROM public.brain_growth_config WHERE id = 1;

  IF v_ok IS NOT TRUE THEN
    RAISE EXCEPTION 'selftest_fail: brain_growth_config defaults mismatch';
  END IF;

  -- Config CHECK constraints.
  BEGIN
    INSERT INTO public.brain_growth_config (id) VALUES (2);
    RAISE EXCEPTION 'selftest_fail: second config row accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    UPDATE public.brain_growth_config SET winner_ad_max_rate_pct = 11 WHERE id = 1;
    RAISE EXCEPTION 'selftest_fail: winner_ad_max_rate_pct > 10 accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    UPDATE public.brain_growth_config SET margin_recovery_step_max_pct = 12 WHERE id = 1;
    RAISE EXCEPTION 'selftest_fail: margin_recovery_step_max_pct > 10 accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    UPDATE public.brain_growth_config SET ad_taper_step_points = 0 WHERE id = 1;
    RAISE EXCEPTION 'selftest_fail: ad_taper_step_points < 1 accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    UPDATE public.brain_growth_config SET ad_boost_organic_skip_top = 0 WHERE id = 1;
    RAISE EXCEPTION 'selftest_fail: ad_boost_organic_skip_top < 1 accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- 3) Proposals: each of the 6 kinds insertable.
  INSERT INTO public.brain_growth_proposals (kind, ebay_listing_id, sku, family_key, ebay_category_id, pattern_key, payload, priority_score, growth_rank_score, dry_run)
  VALUES
    ('clone',                 'st72_lid_1', 'ST72-01', 'st72_fam', 'st72_cat_ship', 'title_frontload', '{"lever":"title"}'::jsonb, 12.5, 18.75, false),
    ('aspect_fill',           'st72_lid_1', 'ST72-01', 'st72_fam', 'st72_cat_ship', 'Material',        '{"aspect":"Material","value":"Canvas"}'::jsonb, 4.0, 6.0, false),
    ('ad_boost',              'st72_lid_1', 'ST72-01', 'st72_fam', 'st72_cat_ship', 'boost_2pct',      '{"raise_points":2}'::jsonb, 10.0, 15.0, false),
    ('margin_recovery_price', 'st72_lid_1', 'ST72-01', 'st72_fam', 'st72_cat_ship', 'step_5pct',       '{"step_pct":5}'::jsonb, 8.0, 12.0, false),
    ('ad_taper',              'st72_lid_1', 'ST72-01', 'st72_fam', 'st72_cat_ship', 'taper_2pct',      '{"lower_points":2}'::jsonb, 5.0, 5.0, false);

  INSERT INTO public.brain_growth_proposals (kind, ebay_listing_id, sku, family_key, ebay_category_id, pattern_key, payload, priority_score, growth_rank_score, dry_run)
  VALUES ('fresh_relist', 'st72_lid_1', 'ST72-01', 'st72_fam', 'st72_cat_ship', 'stalled_60d', '{"zero_sales_days":65}'::jsonb, 6.0, 9.0, false)
  RETURNING id INTO v_prop_id;

  -- Duplicate open proposal on same (ebay_listing_id, kind, pattern_key, dry_run) rejected.
  BEGIN
    INSERT INTO public.brain_growth_proposals (kind, ebay_listing_id, sku, ebay_category_id, pattern_key, dry_run)
    VALUES ('clone', 'st72_lid_1', 'ST72-01', 'st72_cat_ship', 'title_frontload', false);
    RAISE EXCEPTION 'selftest_fail: duplicate open proposal accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- fresh_relist decision lock: cannot leave proposed without decided_by.
  BEGIN
    UPDATE public.brain_growth_proposals SET status = 'queued' WHERE id = v_prop_id;
    RAISE EXCEPTION 'selftest_fail: fresh_relist left proposed without decided_by';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- Setting decided_by allows leaving proposed.
  UPDATE public.brain_growth_proposals
     SET status = 'dismissed', decided_by = 'justin', decided_at = now()
   WHERE id = v_prop_id;

  -- 4) Anti-patterns: family and category rows, invalid scope rejected, duplicate active rejected.
  INSERT INTO public.brain_growth_antipatterns
    (scope, family_key, lever, pattern_key, reverted_count, experiment_ids, first_reverted_at, last_reverted_at, expires_at)
  VALUES
    ('family', 'st72_fam', 'title', 'all_caps_prefix', 2,
     ARRAY[gen_random_uuid(), gen_random_uuid()],
     now() - interval '20 days', now() - interval '2 days', now() + interval '178 days');

  INSERT INTO public.brain_growth_antipatterns
    (scope, ebay_category_id, lever, pattern_key, reverted_count, experiment_ids, first_reverted_at, last_reverted_at, expires_at)
  VALUES
    ('category', 'st72_cat_ship', 'photo', 'main_image_swap', 2,
     ARRAY[gen_random_uuid(), gen_random_uuid()],
     now() - interval '15 days', now() - interval '1 day', now() + interval '179 days');

  BEGIN
    INSERT INTO public.brain_growth_antipatterns
      (scope, family_key, lever, pattern_key, reverted_count, experiment_ids, first_reverted_at, last_reverted_at, expires_at)
    VALUES
      ('category', 'st72_fam', 'title', 'bad_scope', 2,
       ARRAY[gen_random_uuid(), gen_random_uuid()],
       now() - interval '10 days', now() - interval '1 day', now() + interval '170 days');
    RAISE EXCEPTION 'selftest_fail: category antipattern without ebay_category_id accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.brain_growth_antipatterns
      (scope, family_key, lever, pattern_key, reverted_count, experiment_ids, first_reverted_at, last_reverted_at, expires_at)
    VALUES
      ('family', 'st72_fam', 'title', 'all_caps_prefix', 2,
       ARRAY[gen_random_uuid(), gen_random_uuid()],
       now() - interval '10 days', now() - interval '1 day', now() + interval '170 days');
    RAISE EXCEPTION 'selftest_fail: duplicate active antipattern accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- 5) v_brain_growth_winners: verify stock, rank, demand, CTR, sales, profit columns execute cleanly.
  SELECT count(*)::integer INTO v_cnt
  FROM (
    SELECT product_id, sku, ebay_listing_id, smoothed_search_ctr, p75_search_ctr,
           sales_30d, profit_after_ad_fee_cents, qty_available, days_of_stock,
           organic_rank, organic_rank_date, demand_tier, stock_guard_ok, rank_guard_ok
    FROM public.v_brain_growth_winners
    LIMIT 5
  ) w;

  -- 6) v_brain_category_domination_scorecard: fixture categories with known gaps & sourcing_priority.
  INSERT INTO public.products (slug, name, price, code, is_active, ebay_status, ebay_listing_id, ebay_category_id, ebay_do_not_list, site_only_backorder)
  VALUES ('st72-ship', 'Selftest 72 Ship', 15, 'ST72-SHIP', true, 'active', 'st72_lid_ship', 'st72_cat_ship_f', false, false)
  RETURNING id INTO v_p1;

  INSERT INTO public.products (slug, name, price, code, is_active, ebay_status, ebay_listing_id, ebay_category_id, ebay_do_not_list, site_only_backorder)
  VALUES ('st72-photo', 'Selftest 72 Photo', 15, 'ST72-PHOTO', true, 'active', 'st72_lid_photo', 'st72_cat_photo_f', false, false)
  RETURNING id INTO v_p2;

  INSERT INTO public.products (slug, name, price, code, is_active, ebay_status, ebay_listing_id, ebay_category_id, ebay_do_not_list, site_only_backorder)
  VALUES ('st72-spec', 'Selftest 72 Spec', 15, 'ST72-SPEC', true, 'active', 'st72_lid_spec', 'st72_cat_spec_f', false, false)
  RETURNING id INTO v_p3;

  INSERT INTO public.products (slug, name, price, code, is_active, ebay_status, ebay_listing_id, ebay_category_id, ebay_do_not_list, site_only_backorder)
  VALUES ('st72-none', 'Selftest 72 None', 15, 'ST72-NONE', true, 'active', 'st72_lid_none', 'st72_cat_none_f', false, false)
  RETURNING id INTO v_p4;

  -- Plan 71 active snapshots + sold cache for fixture categories:
  --   st72_cat_ship_f : high_demand (STR 0.80), free_shipping gap = 0.80 -> top_structural_gap = free_shipping, sourcing_priority = 1
  --   st72_cat_photo_f: high_demand (STR 0.60), photo_count gap   = 0.50 -> top_structural_gap = photo_count,   sourcing_priority = 2
  --   st72_cat_spec_f : balanced    (STR 0.30), 1 open aspect_fill gap   -> top_structural_gap = recommended_specifics, sourcing_priority = NULL
  --   st72_cat_none_f : crowded     (STR 0.10), no shortfall             -> top_structural_gap = none,          sourcing_priority = NULL
  INSERT INTO public.brain_market_active_snapshots
    (product_id, listing_id, sku, market_query, et_date, active_count, raw_count, top10_n,
     top10_free_shipping_pct, top10_avg_photo_count, our_photo_count, our_free_shipping, sample_size, thin_market)
  VALUES
    (v_p1, 'st72_lid_ship',  'ST72-SHIP',  'st72_q_ship',  v_today, 20, 20, 10, 80.00, 6.00, 6, false, 20, false),
    (v_p2, 'st72_lid_photo', 'ST72-PHOTO', 'st72_q_photo', v_today, 20, 20, 10, 50.00, 8.00, 4, true,  20, false),
    (v_p3, 'st72_lid_spec',  'ST72-SPEC',  'st72_q_spec',  v_today, 70, 70, 10, 50.00, 6.00, 6, true,  20, false),
    (v_p4, 'st72_lid_none',  'ST72-NONE',  'st72_q_none',  v_today, 90, 90, 10, 50.00, 6.00, 8, true,  20, false);

  INSERT INTO public.brain_market_sold_cache
    (provider, query_key, first_sku, window_days, sold_count, fetched_at, expires_at)
  VALUES
    ('compsniper', 'st72_q_ship',  'ST72-SHIP',  90, 80, now(), now() + interval '30 days'),
    ('compsniper', 'st72_q_photo', 'ST72-PHOTO', 90, 30, now(), now() + interval '30 days'),
    ('compsniper', 'st72_q_spec',  'ST72-SPEC',  90, 30, now(), now() + interval '30 days'),
    ('compsniper', 'st72_q_none',  'ST72-NONE',  90, 10, now(), now() + interval '30 days');

  -- Open aspect_fill proposal in st72_cat_spec_f.
  INSERT INTO public.brain_growth_proposals (kind, ebay_listing_id, sku, ebay_category_id, pattern_key, dry_run)
  VALUES ('aspect_fill', 'st72_lid_spec', 'ST72-SPEC', 'st72_cat_spec_f', 'Color', false);

  -- Verify scorecard rows.
  SELECT top_structural_gap, sourcing_priority, top10_organic_count
    INTO v_gap, v_prio, v_top10
    FROM public.v_brain_category_domination_scorecard
   WHERE ebay_category_id = 'st72_cat_ship_f';
  IF v_gap <> 'free_shipping' OR v_prio <> 1 THEN
    RAISE EXCEPTION 'selftest_fail: st72_cat_ship_f expected free_shipping/1 got %/%', v_gap, v_prio;
  END IF;

  SELECT top_structural_gap, sourcing_priority
    INTO v_gap, v_prio
    FROM public.v_brain_category_domination_scorecard
   WHERE ebay_category_id = 'st72_cat_photo_f';
  IF v_gap <> 'photo_count' OR v_prio <> 2 THEN
    RAISE EXCEPTION 'selftest_fail: st72_cat_photo_f expected photo_count/2 got %/%', v_gap, v_prio;
  END IF;

  SELECT top_structural_gap, sourcing_priority, recommended_gap_count
    INTO v_gap, v_prio, v_rec_gaps
    FROM public.v_brain_category_domination_scorecard
   WHERE ebay_category_id = 'st72_cat_spec_f';
  IF v_gap <> 'recommended_specifics' OR v_prio IS NOT NULL OR v_rec_gaps <> 1 THEN
    RAISE EXCEPTION 'selftest_fail: st72_cat_spec_f expected recommended_specifics/NULL/1 got %/%/%', v_gap, v_prio, v_rec_gaps;
  END IF;

  SELECT top_structural_gap, sourcing_priority
    INTO v_gap, v_prio
    FROM public.v_brain_category_domination_scorecard
   WHERE ebay_category_id = 'st72_cat_none_f';
  IF v_gap <> 'none' OR v_prio IS NOT NULL THEN
    RAISE EXCEPTION 'selftest_fail: st72_cat_none_f expected none/NULL got %/%', v_gap, v_prio;
  END IF;

  RAISE EXCEPTION 'brain_growth_selftest_passed';
END;
$selftest$;
