# KK Brain experiment review accuracy — evidence

## Phase 5 - apply, deploy, evaluate (2026-12-14, ~12:02-12:06 AM ET)

Owner approval t182u (Auto-run-gated on). Run by Smojo from DESKTOP-OBNQ0IS. No marketplace write, no listing change, no spend, no secrets or buyer names printed.

| Check | Result |
|---|---|
| Migration 20270230_brain_experiment_review.sql | Applied via brain-exec-sql.mjs (exit 0) |
| SQL selftest (--expect-error brain_experiment_review_selftest_passed) | PASS (rolled back) |
| Check SQL (--split) | policy_flags column present; view grants anon false / authenticated true; open rows 11 proposed, 0 active, 0 due, 0 stockout_seen, 0 thin_extended; cron 111 brain-experiment-eval-daily `0 7,8 * * *` active (unchanged) |
| RLS audit (brain_experiments, v_brain_experiments_active) | RLS_AUDIT_PASSED: RLS on, admin SELECT + service ALL, view security_invoker=true, anon/PUBLIC denied, authenticated SELECT-only, non-admin reads 0 rows, anon REST probes 401 |
| Local selftest scripts/brain/45-experiment-review-selftest.mjs | exit 0 |
| Function count before / after | 98 / 98 |
| brain-ebay-pulse before / after | v27 (2026-12-14 04:40 UTC) / v28 (05:02 UTC), --no-verify-jwt |
| brain-safe-act before / after | v30 (2026-12-14 04:40 UTC) / v31 (05:02 UTC), --no-verify-jwt |
| Unauthenticated POST brain-ebay-pulse / brain-safe-act | 401 / 401 |
| evaluate dry_run | ok true; evaluated 0 (no active experiments), closed 0, writes 0, errors []; review_note not written; eval_health null; revive dry: 2 would-propose (KK-0014, KK-0031 price), rows_written 0 |
| Writes during dry run | brain_experiments fingerprint, counts (39), brain_decisions (233), brain_act_log (49) identical before/after |
| evaluate live (once) | ok true, dry_run false; evaluated 0, closed 0, real_closed 0, bells 0, writes 0, errors []; stale_sweep 0; review_note dedupe experiment-review:2026-12-14 not written (0 closes, quiet night as designed); eval_health null. Revive step (existing nightly behaviour) wrote 2 proposed price experiments (KK-0014, KK-0031) with their 2 decisions; brain_act_log unchanged (49) |
| auto_revert_executed | false on the run; rows with policy_flags.auto_revert_executed or reverted_on_channel_at: 0 before, 0 after |
| Drift checks | products price/ebay_price_cents fingerprint identical before/after live run; cron.job fingerprint (jobid, name, schedule, active, md5(command)) identical; 0 drift |


## Phase 6 — push + close (2026-12-14)

- Scoped push from a temp worktree off origin/main, no force: commit 4b5beea (0502115..4b5beea). 18 files: migration 20270230, SQL selftest/check, both selftests, brainExperimentCore.ts, brainExperiment.ts, brain-safe-act/index.ts, brain-ebay-pulse/index.ts, experiments.js, brain-learning-loop.md, plan 45 docs, and one plan 45 row added to each of the three indexes.
- Pre-push in worktree: 45-experiment-review-selftest exit 0; brain-experiment-selftest all checks passed; node --check experiments.js exit 0.
- README and three indexes Status Done (2026-12-14); Auto-chain off.
