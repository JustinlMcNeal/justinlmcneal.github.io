# KK Brain 1.0 close — phases

**One phase per job.** Auto-chain stays off until this plan is promoted. `**Auto-run-gated:** off` — gated phases **9–12** wait for Justin's go (live settings drills, then the acceptance sentence). Every phase marks via `mark-phase.ps1 -Chain` (close: Done without `-Chain`). Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

**Parallel:** up to 3 chats. Same letter, Depends met, different files. `solo` runs alone.

| Parallel | Meaning |
|---|---|
| `P` | Read-only audit notes |
| `D` | Database files (none in this plan) |
| `F` | Function code (none in this plan) |
| `U` | Admin UI (none in this plan) |
| `X` | Runbook and handoff |
| `solo` | Promote, evidence file, drills, sign-off, close |

Time-gated work is phase 12. Its Exit states the 30-day rule. Smojo stops before phases 9–12. After a successful gated phase, `-Chain` starts the next job. Phase 13 marks Done with no `-Chain`.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Done (2026-12-09) | - | solo | Require every plan README under `docs/plans/brain/` for **05–19** to start with `Done`, or a written waiver already in this README that names that plan (else leave Not started). Require `ENDGAME.md`, `_shared/brainLog.ts`, and live `brain_settings` (else leave Not started; do not recreate them). Map each capability to the plan that proves it. Record plan 02's status from plan 11's README, and plan 18's trigger line (weekly Smojo dispatch vs cron). Record that this plan writes no migration and claims no prefix (`20270205` plan 18, `20270206` plan 19, `20270209` plan 22; leave `20270207` and `20270208` free). On promote set Auto-chain on and leave Auto-run-gated off. | Findings list every plan 05–19; Active only when they are Done or waived in writing; phase 1 Done | Mark later phases Done; call marketplaces; write a waiver; write SQL; add a theme or a module |
| 2 | Audit skeleton | Done (2026-12-09) | 1 | P | Create `docs/ops/brain-1-0-audit.md` with one row per capability: Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, Governs itself. Name the proof each row needs, including fail-closed do-not-list (direct `ebay_do_not_list === false`; empty-on-error is not clear) and settled profit (`complete`, `estimated_no_ad_fee`) | File has all seven rows and a proof column | Fill live results yet |
| 3 | Read-only capability evidence | Done (2026-12-09) | 2 | solo | SELECT-only checks into the audit file. Cover decision rows, score rows, an experiment outcome (cite `canonicalLever` / `windowFor`, do not hardcode days), a site bell theme that already exists, Orders profit versus the three gates, and act-log coverage. A query error is a gap, not a zero and not a clearance | Each of the seven rows has a live result or an explicit gap; phase 3 Done | INSERT or UPDATE; print secrets; treat an error as clear |
| 4 | Window start | Done (2026-12-09) | 1 | solo | Write Window start as an ISO date in this README. That date starts the 30-day steady-state clock | README contains Window start and a parseable date | Backdate it; flip the kill switch |
| 5 | Orphan sweep | Done (2026-12-09) | 1 | P | List crons, function folders, `config.toml` entries, and secret names (names only) versus plans 02 and 04 cap notes. Write `docs/ops/brain-1-0-sweep.md`. A functions-list error is a gap line, not a zero count | Sweep file exists; no secret value appears; phase 5 Done | Delete a function, cron, or secret |
| 6 | Parked plan 02 check | Done (2026-12-09) | 3 | X | Read plan 02 and plan 11 READMEs. Write one sentence into the audit file: 02 is Done, or still Parked, with the pointer plan 11 left | Audit file contains that sentence; phase 6 Done | Revive email delivery; edit plan 02 code |
| 7 | Daily weekly monthly runbook | Done (2026-12-09) | 3 | X | Write `docs/ops/brain-1-0-runbook.md`: daily light checks, the weekly Advisor task from plan 18's README, monthly cap and do-not-list review. A missing published digest is a gap in the weekly section. Do not add a cron | File covers daily, weekly, and monthly; phase 7 Done | Invent a cron; skip the weekly section |
| 8 | Handoff | Done (2026-12-09) | 7 | X | Write `docs/ops/brain-1-0-handoff.md`: what 1.0 includes, what stays human, what 21–23 wait on, where drills and the runbook live | File links the audit and the runbook; phase 8 Done | Start plan 21 |
| 9 | Kill-switch drill (GATED) | Done (2026-12-09) | 4 | solo | Owner go in this chat. Read `acts_enabled` via `brain-settings-check.sql`. Turn it off with plan 09 `settings_update` (`is_test: true`). Prove `preview` refuses `kill_switch_off` with zero marketplace calls. Restore the prior value in the same visit | README records refuse-while-off and the restored value; phase 9 Done | Leave the switch off; write to a marketplace; invoke pulse; schedule cron |
| 10 | Restore drill (GATED) | Done (2026-12-09) | 9 | solo | Owner go. Run `node scripts/brain/brain-backup-restore-drill.mjs`. Record the rolled-back restore and that live `brain_*` counts match the pre-drill read. A changed live count is not a pass | README records the drill and the restored check; phase 10 Done | Restore over live orders or products; commit a dump |
| 11 | Usage governor drill (GATED) | Done (2026-12-09) | 10 | solo | Owner go. Read `usage_week_pct`. Set it above 70 via `settings_update` (`is_test: true`). Show heavy work would skip and light checks would still run, without starting Advisor. Restore the prior number, including null | README records the skip rule and the restored number; phase 11 Done | Leave the test number in place; start a heavy digest |
| 12 | Owner sign-off (GATED, time-gated) | Not started | 3,4,5,6,8,11 | solo | Owner go, on or after day 30. Write `docs/ops/brain-1-0-window.sql` (SELECT only) and run it with `brain-exec-sql.mjs`. Applied `brain_act_log` rows in the window need a `decision_id` whose `brain_decisions.is_test` is false. A query error stops the phase. When the query succeeds and returns no unaudited row, copy Justin's sentence `Brain 1.0 accepted` into this README | Window start plus 30 days has passed; the successful query result is in the README; the acceptance sentence is present; phase 12 Done | Sign on his behalf; treat an error as zero unaudited writes |
| 13 | Indexes + plan close (solo) | Not started | 12 | solo | Confirm phases 1–12 Done. Set Status Done (date) and Brain 1.0 accepted on this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated off. Mark phase Done **without** `-Chain` | All four say Done and 1.0 accepted; phase 13 Done | Leave a 05–19 plan looking Active; open plan 21's code; pass `-Chain` |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| 2 audit skeleton | 5 orphan sweep (own file) | — |

Phase 4 edits this README and runs alone. Phase 6 waits until phase 3 has finished the audit file.

**Solo:** 1, 3, 4, 9, 10, 11, 12, 13. Phases 9–12 wait for owner go in that chat. They still `-Chain` after Exit. Phase 13 does not.
