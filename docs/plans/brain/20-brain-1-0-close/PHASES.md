# KK Brain 1.0 close — phases

**One phase per job.** Auto-chain stays off until this plan is promoted. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

**Parallel:** up to 3 chats. Same letter, Depends met, different files. `solo` runs alone.

| Parallel | Meaning |
|---|---|
| `P` | Read-only audit notes |
| `D` | Database files (none in this plan) |
| `F` | Function code (none in this plan) |
| `U` | Admin UI (none in this plan) |
| `X` | Runbook and handoff |
| `solo` | Promote, evidence file, drills, sign-off, close |

Time-gated work is phase 12. Its Exit states the 30-day rule. It is gated so auto-chain does not dispatch it early and stall the plan.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Read ENDGAME's 100% table and plans 05-19. List each status. Promote this plan only if every one is Done, or a named waiver is already written here. Map each capability to the plan that proves it. Note plan 02's status and plan 18's trigger On promote set Auto-chain on and leave Auto-run-gated unchanged. | Findings list every plan 05-19; Active only when they are Done or waived in writing | Mark later phases Done; call marketplaces; waive a plan yourself |
| 2 | Audit skeleton | Not started | 1 | P | Create docs/ops/brain-1-0-audit.md with one row per capability: Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, Governs itself. Name the proof each row needs | File has all seven rows and a proof column | Fill live results yet |
| 3 | Read-only capability evidence | Not started | 2 | solo | Run SELECT-only checks and write results into the audit file. Cover decision rows, score rows, an experiment outcome, a site bell theme, Orders profit versus the three gates, and act-log coverage. No marketplace APIs | Each of the seven rows has a live result or an explicit gap | INSERT or UPDATE; print secrets |
| 4 | Window start | Not started | 1 | solo | Write Window start as an ISO date in this README. That date starts the 30-day steady-state clock | README contains Window start and a parseable date | Backdate it; flip the kill switch |
| 5 | Orphan sweep | Not started | 1 | P | List crons, function folders, config.toml entries, and secret names (names only) versus plans 02 and 04 cap notes. Write docs/ops/brain-1-0-sweep.md | Sweep file exists; no secret value appears | Delete a function, cron, or secret |
| 6 | Parked plan 02 check | Not started | 3 | X | Read plan 02 and plan 11 READMEs. Write one sentence into the audit file: 02 is Done, or still Parked, with the pointer plan 11 left | Audit file contains that sentence | Revive email delivery; edit plan 02 code |
| 7 | Daily weekly monthly runbook | Not started | 3 | X | Write docs/ops/brain-1-0-runbook.md: daily light checks, weekly Advisor task, monthly cap and do-not-list review. Point at plan 18's task text | File covers daily, weekly, and monthly | Invent a new cron |
| 8 | Handoff | Not started | 7 | X | Write docs/ops/brain-1-0-handoff.md: what 1.0 includes, what stays human, what 21-23 wait on, where drills and the runbook live | File links the audit and the runbook | Start plan 21 |
| 9 | Kill-switch drill (GATED) | Not started | 4 | solo | Auto, owner go: read acts_enabled, turn it off, prove a marketplace write path refuses, restore the prior value. Record before and after | README records refuse-while-off and the restored value | Leave the switch off; write to a marketplace |
| 10 | Restore drill (GATED) | Not started | 9 | solo | Auto, owner go: rerun the plan 09 brain-table restore drill. Record what was restored and that production settings match the pre-drill read | README records the drill and the restored check | Restore over live orders or products |
| 11 | Usage governor drill (GATED) | Not started | 10 | solo | Auto, owner go: set the manual weekly usage above about 70%, show heavy work would skip and light checks would still run, then restore the prior number | README records the skip rule and the restored number | Leave the test number in place; start a heavy digest |
| 12 | Owner sign-off (GATED, time-gated) | Not started | 3,4,5,6,8,11 | solo | Auto with Justin, on or after day 30: run the unaudited-write query for the window. Require zero marketplace writes missing a decision row and an act-log row. Paste the result. Copy Justin's sentence Brain 1.0 accepted into this README | Window start plus 30 days has passed; query result is in the README; the acceptance sentence is present | Sign on his behalf; ignore a stray unaudited write |
| 13 | Indexes + plan close (solo) | Not started | 12 | solo | Confirm phases 1-12 Done. Set Status Done (date) and Brain 1.0 accepted on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four say Done and 1.0 accepted | Leave a 05-19 plan looking Active; open plan 21's code |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| 2 audit skeleton | 5 orphan sweep (own file) | 4 window start is solo, run alone |

**Solo:** 1, 3, 4, 9, 10, 11, 12, 13. Phases 9-12 are owner-go and are not auto-chained.
