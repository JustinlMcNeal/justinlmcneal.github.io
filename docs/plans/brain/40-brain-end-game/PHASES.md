# KK Brain end game — phases

**One phase per job.** Auto-chain stays off until this plan is promoted. Gated phases **10, 11, 12, 13**. Phase 13 is also time-gated (window start plus 30 days). **Auto-run-gated** stays off. Standing go does not cover the drills, a retire, or the acceptance sentence. This plan adds no theme, no migration, and no self-test. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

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
| 1 | Promote + findings (solo) | Not started | - | solo | Hard-stop unless plan 20 Status starts with Done, plan 24 is Done or skipped by owner with a date, and each of 25-39 is Done or dropped by owner with his words and a date. Silence is not a drop. List each status. Count functions. Record that this plan writes no SQL, claims no prefix (leave 20270227 unclaimed), and adds no PulseItem theme. Do not call 24 the final close. Mark indexes Active only on that condition. On promote set Auto-chain on and leave Auto-run-gated off. | README lists every plan status; indexes Active only if the condition holds; phase 1 Done | Waive a plan yourself; edit pod code; mark Brain complete; reserve a prefix |
| 2 | Capability audit skeleton | Not started | 1 | P | Write AUDIT.md with one row per ENDGAME capability (Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, Governs itself), one row per pod 21-23, and one row per plan 25-39. Proof column empty. | File has those rows and a proof column; phase 2 Done | Fill live query results; change a plan status |
| 3 | Wishlist map | Not started | 1 | P | Write WISHLIST.md. Map VISION, AUTONOMY, FUTURE, DASHBOARD-BRAINSTORM, and MARKETING-CONTEXT sections to a plan number. Status column left for phase 4. Etsy is Dropped (banned). Expenses page rework is Deferred to roadmap Later. | File names each source section and a plan or an explicit deferral; phase 3 Done | Rewrite the foundation files; invent a new plan number |
| 4 | Fill statuses | Not started | 2,3 | solo | Read-only. Set each audit and wishlist row to Done, Dropped, or Deferred with a reason. A drop quotes the owner. A gap stays Deferred or a named gap, not a silent build. | Both files have a status and a reason on every row; phase 4 Done | INSERT or UPDATE live data; start a feature |
| 5 | Window start | Not started | 4 | solo | Write Window start as an ISO date under that heading in this README. That date starts the 30-day clock. | README contains Window start and a parseable date; phase 5 Done | Backdate it; flip the kill switch |
| 6 | Evidence query pack | Not started | 5 | P | Write EVIDENCE-QUERIES.md with one SELECT (no INSERT, UPDATE, or DELETE): marketplace act rows in the window that lack a decision id or an act-log row. Skip is_test rows. State the window end date (start plus 30 days). | File has the SELECT and the end date; phase 6 Done | Run the query on live in this phase; call a marketplace; DELETE brain_decisions |
| 7 | Retirement list | Not started | 1 | P | Write RETIRE.md. Cron names, function folders, secret names only, and parked plans (including plan 02). Recommend keep or retire. A retire row includes the exact later command or the words needs owner command. | File lists each candidate with keep or retire; no secret value; phase 7 Done | Unschedule; delete a function; print a secret; DELETE brain_decisions |
| 8 | Security re-audit | Not started | 1 | X | Write SECURITY-REAUDIT.md. Every brain_ table and brain function: RLS, grants, verify_jwt, in-code auth. Record the 2026-12-05 deletion of run-migration, run-migration-inventory, and db-check. Record send-push-notification auth as plan 11 left it. | File names each brain table and function; no secret value; phase 8 Done | Change grants; deploy |
| 9 | Phone handbook | Not started | 4 | X | Write HANDBOOK.md for a phone: what needs me, kill switch, away mode, gates $100 / $150 / $200, tools not in the profit number, and what stays human (end listing, spend, gate raises). Point at plan 38 and plan 37. | HANDBOOK.md covers those headings and links the audit; phase 9 Done | Change code; require a desktop-only step for an approval |
| 10 | Kill-switch drill (GATED: owner go) | Not started | 5 | solo | Owner go in this chat. If acts_enabled is already false, mark Blocked and do not run the drill. Otherwise run node scripts/brain/brain-killswitch-drill.mjs. It sets acts_enabled false with is_test true, requires preview to refuse kill_switch_off, and restores acts_enabled true. Record the JSON in EVIDENCE.md. | Evidence shows refuse-while-off and acts_enabled true; phase 10 Done | Leave the switch off; write to a marketplace; send push or email; DELETE brain_decisions |
| 11 | Restore drill (GATED: owner go) | Not started | 10 | solo | Owner go in this chat. Confirm acts_enabled is true. Run node scripts/brain/brain-backup-restore-drill.mjs --json. The transaction rolls back. Record pre counts and post-rollback live counts. Do not replace orders or products. | Evidence shows before and after counts match; phase 11 Done | Commit a dump; print credentials; DELETE brain_decisions |
| 12 | Usage drill (GATED: owner go) | Not started | 11 | solo | Owner go in this chat. Read usage_week_pct, including null. Set it above 70 with settings_update and is_test true. Show heavy would skip and light would still run. Restore the prior number, including null, in the same visit. Do not start a heavy digest. | Evidence records the skip rule and the restored number; phase 12 Done | Leave the test number in place; start a heavy digest |
| 13 | Owner sign-off (GATED, time-gated) | Not started | 6,7,8,9,12 | solo | Owner go, and only on or after window start plus 30 days. Run the SELECT from EVIDENCE-QUERIES.md with brain-exec-sql.mjs --query. A query error is not zero. Skip is_test. Require zero unaudited marketplace writes. Paste the result. Retire a row only if Justin names a command phase 7 already wrote. Default is none. Copy his sentence Brain complete and the date into this README. Do not type it for him. Do not DELETE brain_decisions. | Window start plus 30 days has passed; query result is in EVIDENCE.md; the README has Brain complete and a date; phase 13 Done | Sign on his behalf; ignore a stray write; backdate the window; build a gap |
| 14 | Indexes + plan close (solo) | Not started | 13 | solo | Confirm phases 1-13 are Done. Set Status Done (date) and Brain complete on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated off. Mark phase 14 Done with mark-phase.ps1 and no -Chain. | All four say Done (date) and Brain complete; phase 14 Done | Mark complete while a 25-39 plan is still Not started; add phases; use -Chain |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 2 audit skeleton | Phase 3 wishlist map | Phase 7 retire list |
| Phase 8 security re-audit | Phase 9 phone handbook | (phase 6 waits until phase 5) |

**Solo:** 1, 4, 5, 10, 11, 12, 13, 14. Phases 10-13 wait for owner go (Auto-run-gated off). After Exit, their Chain line still starts the next job. Phase 13 also waits until window start plus 30 days. Phase 14 marks Done with no -Chain.
