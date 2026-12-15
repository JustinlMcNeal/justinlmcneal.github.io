# Plan 43 SKU score accuracy - evidence

## Phase 5 - apply, deploy, dry run, live write (2026-12-14, auto-approved t183u)

| Step | Result |
|---|---|
| Migration `20270228_brain_sku_score_accuracy.sql` | APPLIED via brain-exec-sql.mjs |
| SQL selftest | PASS, rolled back with `brain_sku_score_accuracy_selftest_passed` |
| Check SQL | check_1 all true; check_2 anon_exec false, anon_heat false; check_3 0 dupes; check_5 0 seasonal_quiet |
| RLS audit | RLS_AUDIT_PASSED (scores, history, heat view; anon REST 401) |
| Deploy `brain-ebay-pulse` | Deployed (--no-verify-jwt), no --use-api needed |
| Function count | 98 before, 98 after |
| Unauthenticated score | 401 |
| `mode score` dry run | 200, coefficients 2026-12-v2, site_orders_90d 1; history 468 and gap proposals 0 unchanged |
| Live run 1 (score_date 2026-12-14) | 200 ok; history 468 -> 476 (today 70); gap proposals 0; gap errors 0 |
| Live run 2 (same Eastern date) | 200 ok; history 476 (today 70), 0 duplicate history groups, 0 gap proposals / 0 gap dupes |
| Orders-page profit (sum `v_order_summary_plus.profit_cents`) | 452686 before and after |

No marketplace writes. No secrets printed.

## Phase 6 push + close (2026-12-14)

Scoped push from a temp worktree off origin/main, no force: migration 20270228, SQL selftest/check, brainScoreCore.ts, brainScore.ts, scores.js, 43 selftest, runbook, plan 43 docs, three indexes. brain-ebay-pulse/index.ts unchanged vs origin/main, not pushed. Selftest and node --check re-run in worktree: PASS. README and three indexes Status Done (2026-12-14), Auto-chain off.

Push commit: 8cb9cb1 (origin/main).
