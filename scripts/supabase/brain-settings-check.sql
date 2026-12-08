-- ================================================================
-- KK Brain trust and seatbelts — drift / health check (SELECT-only)
-- (brain/09-trust-and-seatbelts phase 5)
-- Read-only: zero INSERT/UPDATE/DELETE/DDL. Run after phase 9 apply and
-- any time later:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-settings-check.sql --split
-- Expected (healthy): check_1 rows = 1 with acts_enabled shown;
-- check_2 shows the 7 AM job active (and the 8 AM heartbeat job active
-- after phase 12); check_3 ok = true; check_4 real_fail_streak below
-- fail_streak_limit; check_5 unlinked_health_bells = 0; check_6 = 0.
-- ================================================================

-- check_1: singleton settings row and current seatbelt values.
SELECT 'check_1_brain_settings' AS check_name,
       (SELECT count(*) FROM public.brain_settings) AS rows,
       s.acts_enabled,
       s.act_type_enabled,
       s.daily_caps,
       s.fail_streak_limit,
       s.streak_reset_at,
       s.usage_week_pct,
       s.usage_entered_at,
       (s.usage_week_pct IS NULL OR s.usage_week_pct >= 70) AS heavy_paused,
       (s.usage_entered_at IS NULL OR s.usage_entered_at < now() - interval '7 days') AS usage_stale,
       s.updated_at
  FROM public.brain_settings s
 WHERE s.id = 1;

-- check_2: 7 AM pulse build + 8 AM heartbeat cron rows.
SELECT 'check_2_cron_jobs' AS check_name,
       j.jobid, j.jobname, j.schedule, j.active
  FROM cron.job j
 WHERE j.jobname IN ('brain-notifications-build-7am-et', 'brain-pulse-heartbeat-8am-et')
 ORDER BY j.jobname;

-- check_3: morning pulse health right now.
SELECT 'check_3_morning_pulse_health' AS check_name,
       public.brain_check_morning_pulse_health() AS health;

-- check_4: consecutive real write failures since streak_reset_at (ignores
-- previewed rows and non-write failed rows; resets on applied/undone).
WITH s AS (
  SELECT streak_reset_at, fail_streak_limit FROM public.brain_settings WHERE id = 1
),
last_ok AS (
  SELECT max(a.created_at) AS at
    FROM public.brain_act_log a, s
   WHERE a.created_at >= s.streak_reset_at
     AND a.status IN ('applied', 'undone')
)
SELECT 'check_4_act_fail_streak' AS check_name,
       count(a.id) AS real_fail_streak,
       max(s.fail_streak_limit) AS fail_streak_limit,
       count(a.id) >= max(s.fail_streak_limit) AS at_or_over_limit
  FROM s
  CROSS JOIN last_ok
  LEFT JOIN public.brain_act_log a
    ON a.created_at >= s.streak_reset_at
   AND (last_ok.at IS NULL OR a.created_at > last_ok.at)
   AND a.status = 'failed'
   AND NOT (COALESCE(a.error, '') LIKE 'no_op:%'
         OR COALESCE(a.error, '') LIKE 'dry_run:%'
         OR COALESCE(a.error, '') LIKE 'live_patch_disabled:%');

-- check_5: health bell rows missing a decision link (must be 0).
SELECT 'check_5_unlinked_health_bells' AS check_name,
       count(*) AS unlinked_health_bells
  FROM public.brain_notifications n
 WHERE n.theme = 'health'
   AND n.decision_id IS NULL;

-- check_6: settings privileges drift (must be 0 rows of bad grants).
SELECT 'check_6_grant_drift' AS check_name,
       (has_table_privilege('anon', 'public.brain_settings', 'SELECT')::int
        + has_table_privilege('authenticated', 'public.brain_settings', 'UPDATE')::int
        + has_table_privilege('authenticated', 'public.brain_settings', 'INSERT')::int
        + has_table_privilege('authenticated', 'public.brain_settings', 'DELETE')::int
        + has_function_privilege('anon', 'public.brain_check_morning_pulse_health(timestamptz)', 'EXECUTE')::int
        + has_function_privilege('authenticated', 'public.brain_check_morning_pulse_health(timestamptz)', 'EXECUTE')::int
       ) AS bad_grants;
