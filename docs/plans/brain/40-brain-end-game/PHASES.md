# KK Brain end game — phases

**One phase per job.** Auto-chain stays off until this plan is promoted. Gated phases **10, 11, 12, 13**. Phase 13 is also time-gated (window start plus 30 days). Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

No database or function build. This plan audits, drills, and accepts. Workers never apply, deploy, or call a marketplace.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Read ENDGAME and the READMEs of plans 20, 24, and 25-39. Promote only when 20 is Done, 24 is Done or skipped by owner, and each of 25-39 is Done or dropped by owner with his words and a date. List function count. Do not call 24 the final close. Mark indexes Active only on that condition. On promote set Auto-chain on and leave Auto-run-gated unchanged. | README lists every plan status; indexes Active only if the condition holds; phase 1 Done | Waive a plan yourself; edit pod code; mark Brain complete |
| 2 | Capability audit skeleton | Not started | 1 | P | Write AUDIT.md with one row per ENDGAME capability (Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, Governs itself), one row per pod 21-23, and one row per plan 25-39. Proof column empty. | File has those rows and a proof column; phase 2 Done | Fill live query results; change a plan status |
| 3 | Wishlist map | Not started | 1 | P | Write WISHLIST.md. Map VISION, AUTONOMY, FUTURE, DASHBOARD-BRAINSTORM, and MARKETING-CONTEXT sections to a plan number. Status column left for phase 4. Etsy is Dropped (banned). Expenses page rework is Deferred to roadmap Later. | File names each source section and a plan or an explicit deferral; phase 3 Done | Rewrite the foundation files; invent a new plan number |
| 4 | Fill statuses | Not started | 2,3 | solo | Read-only. Set each audit and wishlist row to Done, Dropped, or Deferred with a reason. A drop quotes the owner. A gap stays Deferred or a named gap, not a silent build. | Both files have a status and a reason on every row; phase 4 Done | INSERT or UPDATE live data; start a feature |
| 5 | Window start | Not started | 4 | solo | Write Window start as an ISO date under that heading in this README. That date starts the 30-day clock. | README contains Window start and a parseable date; phase 5 Done | Backdate it; flip the kill switch |
| 6 | Evidence query pack | Not started | 5 | P | Write EVIDENCE-QUERIES.md with read-only SQL: marketplace act rows in the window that lack a decision id or an act-log row, plus the window end date (start plus 30 days). | File has the SQL and the end date; phase 6 Done | Run the queries on live in this phase; call a marketplace |
| 7 | Retirement list | Not started | 1 | P | Write RETIRE.md. Cron names, function folders, secret names only, and parked plans (including plan 02). Recommend keep or retire. | File lists each candidate with keep or retire; no secret value; phase 7 Done | Unschedule; delete a function; print a secret |
| 8 | Security re-audit | Not started | 1 | X | Write SECURITY-REAUDIT.md. Every brain_ table and brain function: RLS, grants, verify_jwt, in-code auth. Record the 2026-12-05 deletion of run-migration, run-migration-inventory, and db-check. Record send-push-notification auth as plan 11 left it. | File names each brain table and function; no secret value; phase 8 Done | Change grants; deploy |
| 9 | Phone handbook | Not started | 4 | X | Write HANDBOOK.md for a phone: what needs me, kill switch, away mode, gates $100 / $150 / $200, tools not in the profit number, and what stays human (end listing, spend, gate raises). Point at plan 38 and plan 37. | HANDBOOK.md covers those headings and links the audit; phase 9 Done | Change code; require a desktop-only step for an approval |
| 10 | Kill-switch drill (GATED: owner go) | Not started | 5 | solo | Auto, owner go. Read acts_enabled, turn it off, prove a marketplace write path refuses, restore the prior value. Record before and after in EVIDENCE.md. | Evidence shows refuse-while-off and the restored value; phase 10 Done | Leave the switch off; write to a marketplace; send push or email |
| 11 | Restore drill (GATED: owner go) | Not started | 10 | solo | Auto, owner go. Rerun the plan 09 brain-table restore inside a transaction that rolls back. Record counts. Do not replace orders or products. | Evidence shows before and after counts match; phase 11 Done | Commit a dump; print credentials |
| 12 | Usage drill (GATED: owner go) | Not started | 11 | solo | Auto, owner go. Set usage_week_pct above about 70, show heavy would skip and light would still run, restore the prior number. | Evidence records the skip rule and the restored number; phase 12 Done | Leave the test number in place; start a heavy digest |
| 13 | Owner sign-off (GATED, time-gated) | Not started | 6,7,8,9,12 | solo | Auto with Justin, on or after window start plus 30 days. Run the evidence queries. Require zero unaudited marketplace writes. Paste the result. Retire a row only if Justin names it in this chat. Copy his sentence Brain complete and the date into this README. Exit is true only when that date rule holds, the query shows zero gaps, and the sentence is present. | Window start plus 30 days has passed; query result is in EVIDENCE.md; the README has Brain complete and a date; phase 13 Done | Sign on his behalf; ignore a stray write; backdate the window |
| 14 | Indexes + plan close (solo) | Not started | 13 | solo | Confirm phases 1-13 are Done. Set Status Done (date) and Brain complete on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four say Done (date) and Brain complete; phase 14 Done | Mark complete while a 25-39 plan is still Not started; add phases |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 2 audit skeleton | Phase 3 wishlist map | Phase 7 retire list |
| Phase 8 security re-audit | Phase 9 phone handbook | (phase 6 waits until phase 5) |

**Solo:** 1, 4, 5, 10, 11, 12, 13, 14. Phases 10-13 are owner-go and are not auto-chained. Phase 13 is time-gated.
