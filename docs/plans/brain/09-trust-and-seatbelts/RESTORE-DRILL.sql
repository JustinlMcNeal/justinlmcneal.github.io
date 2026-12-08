-- ================================================================
-- KK Brain backup + restore drill — SQL companion
-- (brain/09-trust-and-seatbelts phase 5; run live in gated phase 11)
--
-- The primary drill is the script (dumps to disk, then restores from the
-- dump inside a rolled-back transaction):
--
--   node scripts/brain/brain-backup-restore-drill.mjs --dry-spec   # offline spec, zero DB connection
--   node scripts/brain/brain-backup-restore-drill.mjs              # live drill (gated phase 11)
--
-- Dumps land in ~/.kk-brain-backups/<UTC stamp>/ (<table>.json + manifest.json
-- with row counts and SHA-256). That folder is OUTSIDE the git repo; never
-- copy or commit dump files. No secrets in this file: the script reads the DB
-- connection from .env / .env.local via scripts/supabase/dbConnect.mjs.
--
-- Table order (parent-first; live runs recompute it from pg_constraint):
--   brain_notifications, brain_act_log, brain_decisions, brain_settings,
--   brain_sku_scores, brain_sku_score_history, brain_decision_events,
--   brain_metric_snapshots, brain_experiments
-- Delete order is the reverse (child-first). FK triggers stay ON
-- (DISABLE TRIGGER USER only disables user triggers such as the decision
-- event/guard triggers), so the order matters.
--
-- Pass criteria: every table "match": true (row count + SHA-256), the
-- transaction rolled back, and post-rollback live counts did not drop.
-- Record the summary JSON (no secrets) in EVIDENCE.md during phase 11.
--
-- ----------------------------------------------------------------
-- Equivalent SQL-only drill (in-database copy instead of a disk dump).
-- Safe to run: it ALWAYS rolls back via the final exception, so the
-- passing output is an ERROR whose message is exactly
--     brain_restore_drill_passed
--   node scripts/supabase/brain-exec-sql.mjs --file docs/plans/brain/09-trust-and-seatbelts/RESTORE-DRILL.sql --expect-error brain_restore_drill_passed
-- It takes ACCESS EXCLUSIVE locks on the brain_* tables for the few seconds
-- it runs; run it outside the 7 AM / 8 AM ET cron windows.
-- ----------------------------------------------------------------

DO $drill$
DECLARE
  v_order  text[] := ARRAY[
    'brain_notifications', 'brain_act_log', 'brain_decisions', 'brain_settings',
    'brain_sku_scores', 'brain_sku_score_history', 'brain_decision_events',
    'brain_metric_snapshots', 'brain_experiments'
  ];
  v_tables text[] := ARRAY[]::text[];
  v_t      text;
  v_cols   text;
  v_i      integer;
  v_n_pre  bigint;
  v_n_post bigint;
  v_h_pre  text;
  v_h_post text;
BEGIN
  -- Only tables that exist on this database.
  FOREACH v_t IN ARRAY v_order LOOP
    IF to_regclass('public.' || v_t) IS NOT NULL THEN
      v_tables := array_append(v_tables, v_t);
    END IF;
  END LOOP;

  -- 1) Snapshot each table into a temp copy + record count/hash.
  CREATE TEMP TABLE _drill_digest (tbl text PRIMARY KEY, n bigint, h text) ON COMMIT DROP;
  FOREACH v_t IN ARRAY v_tables LOOP
    EXECUTE format('CREATE TEMP TABLE %I ON COMMIT DROP AS SELECT * FROM public.%I', '_drill_' || v_t, v_t);
    EXECUTE format(
      'INSERT INTO _drill_digest SELECT %L, count(*), encode(sha256(convert_to(COALESCE(string_agg(to_jsonb(t)::text, E''\n'' ORDER BY to_jsonb(t)::text), ''''), ''UTF8'')), ''hex'') FROM public.%I t',
      v_t, v_t);
  END LOOP;

  -- 2) Disable user triggers on every table.
  FOREACH v_t IN ARRAY v_tables LOOP
    EXECUTE format('ALTER TABLE public.%I DISABLE TRIGGER USER', v_t);
  END LOOP;

  -- 3) Child-first delete.
  FOR v_i IN REVERSE array_length(v_tables, 1) .. 1 LOOP
    EXECUTE format('DELETE FROM public.%I', v_tables[v_i]);
  END LOOP;

  -- 4) Parent-first restore (non-generated columns only).
  FOREACH v_t IN ARRAY v_tables LOOP
    SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY a.attnum) INTO v_cols
      FROM pg_attribute a
     WHERE a.attrelid = ('public.' || v_t)::regclass
       AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '';
    EXECUTE format('INSERT INTO public.%I (%s) SELECT %s FROM %I', v_t, v_cols, v_cols, '_drill_' || v_t);
  END LOOP;

  -- 5) Re-enable user triggers.
  FOREACH v_t IN ARRAY v_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE TRIGGER USER', v_t);
  END LOOP;

  -- 6) Verify count + SHA-256 per table.
  FOREACH v_t IN ARRAY v_tables LOOP
    SELECT n, h INTO v_n_pre, v_h_pre FROM _drill_digest WHERE tbl = v_t;
    EXECUTE format(
      'SELECT count(*), encode(sha256(convert_to(COALESCE(string_agg(to_jsonb(t)::text, E''\n'' ORDER BY to_jsonb(t)::text), ''''), ''UTF8'')), ''hex'') FROM public.%I t',
      v_t) INTO v_n_post, v_h_post;
    IF v_n_post IS DISTINCT FROM v_n_pre OR v_h_post IS DISTINCT FROM v_h_pre THEN
      RAISE EXCEPTION 'brain_restore_drill_FAILED: % drift (rows % -> %, sha256 % -> %)',
        v_t, v_n_pre, v_n_post, v_h_pre, v_h_post;
    END IF;
  END LOOP;

  -- 7) Always roll back (nothing above ever reaches production).
  RAISE EXCEPTION 'brain_restore_drill_passed';
END
$drill$;
