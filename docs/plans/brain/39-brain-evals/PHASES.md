# KK Brain evals — phases

**One phase per job.** Auto-chain stays off until this plan is promoted. Gated phases **11, 12** (apply, deploy and live preflight). Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Workers write docs, code, and SQL files only. They never apply, deploy, or call a marketplace.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Confirm plans 05, 07, and 09 are Done. Confirm brain_decisions, brain_settings, brain_act_log, and brain_notifications exist. Read sensorStockSync and plan 04 evidence for the five false positives and four real SKUs. Count functions. Mark indexes Active. On promote set Auto-chain on and leave Auto-run-gated unchanged. | README findings name the tables and the nine SKUs; indexes Active; phase 1 Done | Change sensors; call eBay; enable an act flag |
| 2 | Golden case list | Not started | 1 | P | Write GOLDEN-CASES.md and GOLDEN.json. Not actionable: KK-0012, KK-0035, KK-0059B, KK-0017B, KK-0016B, and do-not-list KK-0025, KK-0034, KK-0034B, KK-0054, KK-0033. Actionable stock-over-live: KK-0002, KK-0006, KK-0010, KK-0059. Each row has frozen sellable, ebay qty, listing status, and do-not-list. | Both files exist; the five false positives are expected_actionable false; phase 2 Done | Query live eBay; treat today's stock as the fixture |
| 3 | Cases table SQL | Not started | 2 | D | Add one migration creating brain_golden_cases and seeding the JSON rows. RLS on, admin select via COALESCE(public.is_admin(), false), service role all, revoke anon and public, grant authenticated SELECT only. | File exists; seed count matches GOLDEN.json; phase 3 Done | Apply it; grant anon |
| 4 | Eval runs table SQL | Not started | 1 | D | Add one migration creating brain_eval_runs (kind golden, quality, or preflight; act_type; passed; result jsonb). Same RLS shape as 20261117_brain_act_log.sql. No seed that marks a new act type passed. | File exists; no passing seed for price, ads, listing, bundle, or raise; phase 4 Done | Apply it; insert a passing preflight |
| 5 | Quality and false-positive views | Not started | 1 | D | Add one migration creating v_brain_decision_quality and v_brain_sensor_false_positives as security invoker views. Revoke anon and public. Grant authenticated SELECT only. | File exists; both views named; phase 5 Done | Apply it; edit brain_decisions |
| 6 | Replay script | Not started | 2 | X | Add scripts/brain/eval-replay.mjs. Read GOLDEN.json only. Actionable iff frozen sellable is below a known ebay qty, listing is active, and do-not-list is false. Exit 0 only when every row matches expected_actionable. No network. | Script exists; node script exits 0; phase 6 Done | Call eBay; read the live database |
| 7 | Local replay note | Not started | 6 | X | Write LOCAL-REPLAY.md with the command, the exit code, and the SKU counts (5 false positives, 4 real, 5 do-not-list). | File quotes exit 0 and those counts; phase 7 Done | Deploy; change the fixture to force a pass |
| 8 | Preflight gate | Not started | 3,4 | solo | Pure module or source-scan self-test (no Deno, no node: import). In brain-safe-act settings_update: refuse enabling any act type other than ebay_qty_lower unless the newest brain_eval_runs row for that act_type is kind preflight and passed true (code preflight_required). Do not change the ebay_qty_lower seed. Fail closed if the runs table is unreadable. | node scripts/brain/39-brain-evals-p8-selftest.mjs exits 0; preflight_required is documented; phase 8 Done | Deploy; enable a new act type; edit brain-ebay-pulse |
| 9 | Weekly eval mode | Not started | 5,8 | solo | Pure module or source-scan self-test (no Deno, no node: import). In brain-ebay-pulse add mode eval_weekly (admin JWT or x-cron-secret). Read the quality view, insert one bell theme eval and one decision lever eval_weekly, status proposed, usage_class light. Comment: no new cron; Smojo calls it weekly. | node scripts/brain/39-brain-evals-p9-selftest.mjs exits 0; mode does not add a function; phase 9 Done | Schedule cron; deploy; call a model |
| 10 | Advisor contract | Not started | 5 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/brainEvalReport.ts that reads the latest eval bell and the quality view. Write ADVISOR-CONTRACT.md: plan 18 includes that row and does not recompute it. Do not edit plan 18's files. | Helper and contract exist; node scripts/brain/39-brain-evals-p10-selftest.mjs exits 0; phase 10 Done | Edit brainAdvisorInputs.ts; deploy |
| 11 | Apply SQL (GATED: owner go) | Not started | 3,4,5,8,9 | solo | Auto applies the three migrations. Confirm RLS and that no act flag flipped. Confirm no new function. | Tables and views live; act flags unchanged; phase 11 Done | Deploy; insert a passing preflight; call eBay |
| 12 | Live preflight evidence (GATED: owner go) | Not started | 7,11 | solo | Auto deploys brain-safe-act and brain-ebay-pulse. Call settings_update to enable a fake act type and show preflight_required. Confirm ebay_qty_lower is unchanged. Run eval_weekly once. Write EVIDENCE.md with the refusal and the bell id. | Evidence shows the refusal, the unchanged flag, and one eval bell; phase 12 Done | Leave a new act type enabled; call eBay; print secrets |
| 13 | Runbook | Not started | 10,12 | X | Write RUNBOOK.md: how to add a golden case, how to run the replay, what preflight_required means, and the weekly Smojo task text. | RUNBOOK.md exists and links evidence; phase 13 Done | Enable an act type; add a cron |
| 14 | Indexes + plan close (solo) | Not started | 13 | solo | Confirm phases 1-13 are Done. Set Status Done (date) in this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four statuses say Done (date); phase 14 Done | Mark Done with phase 12 open; turn a flag on |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 3 cases SQL | Phase 4 runs SQL | Phase 5 quality views |
| Phase 6 replay script | Phase 10 advisor helper | (wait until phase 5 is Done for phase 10) |

**Solo:** 1, 8, 9, 11, 12, 14. Phases 11 and 12 are owner-go and are not auto-chained.

Phase 6 is letter X and phase 10 is letter F, so they are not the same wave. Run phase 6 after phase 2. Run phase 10 after phase 5, not beside phase 9 (phase 9 is solo).
