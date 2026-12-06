# KK Brain learning loop — phases

**One-and-done.** Auto-chain stays off until promote. Gated phases 7, 8, 9, 10 are Auto with owner go. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

**Parallel:** up to 3 chats. The evaluator edit to `brain-ebay-pulse` is `solo`.

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database and cron files |
| `F` | Edge function code |
| `U` | Admin UI (none here; Experiments tab is plan 10) |
| `X` | Docs |
| `solo` | Shared files, live gates, close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Re-check plans 05 and 06 are Done. Confirm brain_act_log undo is qty-only, impressions are unwired, and brain_settings is absent. Append findings. Mark indexes Active only if both plans are Done. Leave Auto-chain off | Findings list the undo limit and the missing settings table; phase 1 Done only when 05 and 06 are Done | Add a function; call eBay; turn on auto-revert |
| 2 | Experiments migration file | Not started | 1 | D | Write one migration for brain_experiments, including revive_step, skips, next_action, relaunch_week, package, and change_text. Partial unique index on sku where status is proposed or active. RLS copied from 20261117_brain_act_log.sql | File exists; plan 08's column list is in the file; anon revoked | Apply it; edit pulse |
| 3 | Experiment rules module | Not started | 2 | F | Add supabase/functions/_shared/brainExperiment.ts: windows, stretch refusal while impressions are null, harm rule, failed-pattern refusal, relaunch as one lever, proposeExperiment, and autoRevertAllowed that returns false without brain_settings | deno check passes; autoRevertAllowed does not fetch eBay | Deploy; import brain-safe-act |
| 4 | Harm notes (read-only) | Not started | 3 | solo | SELECT-only: count single-line finance-complete orders with profit under 0 in 30 days. Record the count and the harm rule in the README. No experiment rows | README has the count from the query or the phase stays Not started if the DB cannot be read | INSERT; create an experiment; call eBay |
| 5 | Wire mode evaluate | Not started | 4 | solo | Add mode evaluate on brain-ebay-pulse. Close due active experiments, write metrics_after and one light decision per closure. Zero due experiments writes nothing. Ignore auto_revert true unless settings are readable and true. Do not call brain-safe-act | deno check passes; score and store modes unchanged | Deploy; marketplace calls; empty digest row |
| 6 | Cron SQL file | Not started | 5 | D | Add scripts/supabase/brain-experiment-eval-cron.sql for job brain-experiment-eval-daily at 03:00 America/New_York (UTC 7 and 8, ET-hour guard). Body includes auto_revert false. Comment the job as light. Placeholder secret only | File exists; body cannot enable revert; no real secret | Schedule it; deploy |
| 7 | Apply migration (GATED) | Not started | 6 | solo | Auto applies the experiments migration on owner go | Table live; unique index present; non-admin select returns no rows | Deploy; insert a fake experiment by hand |
| 8 | Deploy pulse (GATED) | Not started | 7 | solo | Auto deploys brain-ebay-pulse. No new function | Unauthenticated POST returns 401 | Schedule cron; call eBay; set auto_revert true |
| 9 | Schedule cron (GATED) | Not started | 8 | solo | Auto schedules brain-experiment-eval-daily from the SQL file | cron.job row exists and the command still says auto_revert false | Enable revert; print the secret |
| 10 | Evaluate evidence (GATED) | Not started | 9 | solo | Auto calls mode evaluate with dry_run true. Record the due count and that zero rows were written | dry_run wrote nothing; job row still has auto_revert false | A live revert; an eBay call; a handmade active experiment |
| 11 | Runbook | Not started | 10 | X | Write docs/ops/brain-learning-loop.md: windows, harm rule, failed-pattern key, and why auto-revert stays off until plan 09 | File exists and is linked from this README | Document a marketplace undo as if it shipped |
| 12 | Indexes + plan close (solo) | Not started | 11 | solo | Confirm rows 1-11 are Done. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row | All four Status values are Done (date) | Close if auto_revert was turned on or the migration is unapplied |

## Suggested three-chat sets

None. Run one phase at a time so the pulse file and the cron gate stay single-threaded.

**Solo:** 1, 4, 5, 7, 8, 9, 10, 12

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
