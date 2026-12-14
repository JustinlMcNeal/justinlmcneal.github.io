# KK Brain evals: evidence

## Phase 5: apply, deploy, live preflight (2026-12-14, auto-approved t182u)

Zero eBay calls, zero marketplace writes, no flag changed, no git push, no secrets printed.

| Check | Result |
|---|---|
| Offline | `eval-replay.mjs` PASS 17/17; `39-brain-evals-selftest.mjs` 44 passed, 0 failed |
| Migrations | `20270226_brain_golden_cases.sql`, `20270226b_brain_eval_runs.sql`, `20270226c_brain_eval_views.sql` APPLIED via `brain-exec-sql.mjs` |
| SQL selftest | `brain-evals-selftest.sql --expect-error brain_evals_selftest_passed` PASS (rolled back) |
| SQL check | 17 golden cases (17 locked seeds), do-not-list actionable 0; anon denied, authenticated no writes |
| RLS audit | `--audit-rls brain_golden_cases,brain_eval_runs --views v_brain_decision_quality,v_brain_sensor_false_positives` RLS_AUDIT_PASSED (first run hit a stale PostgREST cache 404 on one view; `NOTIFY pgrst, 'reload schema'` then pass) |
| Deploy | `brain-safe-act` and `brain-ebay-pulse` deployed `--no-verify-jwt` (no 502) |
| Unauthenticated POST | brain-safe-act 401, brain-ebay-pulse 401 |
| Function count | 98 before, 98 after (no new Edge function) |
| Passing preflight | `eval_preflight` act_type `ebay_qty_lower` (already on): passed, run `6831cd02-0e43-4d4f-9113-a5439ba195f5`, 17/17 |
| Gate refusal | admin `settings_update {act_type_enabled:{brain39_fake_probe:true}, is_test:true}` -> `ok:false`, `preflight_required`; 0 decisions added; key not written |
| Flags | `act_type_enabled`, `daily_caps`, `acts_enabled` byte-identical before and after |
| Weekly eval | `eval_weekly` `is_test:true`: passed, written 1, run `afd7bc04-d874-4561-8824-b66bfc2c450d`, quality 1 (17/17), no bell (no failure) |

Script: `node scripts/brain/39-brain-evals-live.mjs` (exit 0). Admin JWT minted with generateLink + verifyOtp and signed out in `finally`.


## Phase 6 push (2026-12-14)

Scoped push from a temp worktree off origin/main, no force: commit a9fa7a2 (20 files: 3 migrations, 2 SQL scripts, GOLDEN.json, replay/selftest/live scripts, brainEvalCore.ts, brain-safe-act and brain-ebay-pulse index.ts, runbook, plan 39 docs, 3 index rows). Plan 39 Done.
