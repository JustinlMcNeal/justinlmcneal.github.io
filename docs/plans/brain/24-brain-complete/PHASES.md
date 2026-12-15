# Brain 2.0 (all channels accepted) — phases

**One phase per job.** Auto-chain off until promoted. Gated phases 5, 6, 8, and 10 wait for Justin's go in that chat (`**Auto-run-gated:** off`). Phase 4 is time-gated and does not chain before its end date. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / research / locks (docs) |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

No database migration and no function build. This plan audits and accepts.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings | Not started | - | solo | Require plan **20** Status to start with `Done`, and each of **21**, **22**, **23** to start with `Done` or to contain `skipped by owner` plus a date (else leave Not started). Confirm plan **09** is `Done (2026-12-07)` and name `scripts/brain/brain-killswitch-drill.mjs` and `scripts/brain/brain-backup-restore-drill.mjs`. Mark this plan, both indexes, and the roadmap Active. On promote set Auto-chain on and leave Auto-run-gated off. Record that this plan reserves no migration prefix and adds no theme. | README lists each pod status; indexes Active only on that condition; phase 1 Done | Mark Brain 2.0; edit pod code; reserve a `202702xx` prefix; promote on silence |
| 2 | Pod acceptance matrix | Not started | 1 | P | Write ACCEPTANCE.md with one row per ENDGAME capability and one row per pod. A skip cell quotes the owner's words and the date from that pod README. Cite plan 20 for eBay and the KK site. | ACCEPTANCE.md covers Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, Governs itself, plus pods 20-23; phase 2 Done | Change a pod README status |
| 3 | Evidence query pack | Not started | 1 | P | Write EVIDENCE-QUERIES.sql (SELECT or WITH only). Count marketplace act rows since each shipped pod's smoke that lack a decision id. Put the window end date in a SQL comment on line 1 and in the README (30 days after the latest smoke, or the owner's shorter date already written here). Skip pods whose README says `skipped by owner`. | The SQL file is SELECT-only and names one calendar end date; phase 3 Done | Run the queries against live; call a marketplace |
| 4 | Evidence window | Not started | 2,3 | solo | If today is before the end date, leave this phase Not started and do not chain. On or after that date, run `node scripts/supabase/brain-exec-sql.mjs --file docs/plans/brain/24-brain-complete/EVIDENCE-QUERIES.sql --split` and write EVIDENCE.md. | EVIDENCE.md shows the date, the counts, and zero gaps; phase 4 Done | Mark Done before the end date; update marketplace data; chain while the date is in the future |
| 5 | Kill-switch drill | Not started | 4 | solo | GATED, owner go in this chat. Record `acts_enabled`. If it is already false, Blocked and do not run the drill. Run `node scripts/brain/brain-killswitch-drill.mjs` (it restores `acts_enabled` true). For each shipped pod, turn the switch off with that drill's `settings_update` (`is_test` true), run only the refuse command that pod README already names, then restore `acts_enabled` true before the next pod. Record off, refuse, and on in EVIDENCE.md. | EVIDENCE.md records off, refuse, on, for eBay and every shipped pod; `acts_enabled` is true; phase 5 Done | Leave the switch off; drill a skipped pod; invent an actuator; send email or push |
| 6 | Restore drill | Not started | 5 | solo | GATED, owner go in this chat. Require phase 5 left `acts_enabled` true. Run `node scripts/brain/brain-backup-restore-drill.mjs --json`. Record backup counts, the rollback, and the post-rollback live counts in EVIDENCE.md. | EVIDENCE.md records backup, rollback, and matching live counts; phase 6 Done | Restore over orders or products; commit dumps; print secrets |
| 7 | Parked and orphan list | Not started | 1 | P | Write RETIRE.md: plan 02's settlement quoted from plan 11, cron job name plus job id, and function folders that look abandoned. Each retire row includes the exact command, or `needs owner command`. Delete nothing. An open park on plan 02 blocks this phase. | RETIRE.md lists plan 02 and each candidate with keep or retire; phase 7 Done | Unschedule; delete a function; invent a command |
| 8 | Retire or archive | Not started | 7 | solo | GATED, owner go in this chat. Run only retire commands the owner confirmed on RETIRE.md rows. A cron row uses `brain-exec-sql.mjs --query` with `cron.unschedule` for that job id only. If every row is keep, or the list is empty, record `none`. | README states what changed or `none`; phase 8 Done | Unschedule every job; delete a function the owner did not name; touch live listings |
| 9 | Handoff and runbook | Not started | 5,6,8 | X | Write HANDOFF.md: daily, weekly, and monthly ops across the pods that shipped, usage classes, and where kill switch and profit gates live. Link it from the README. | HANDOFF.md linked from the README; phase 9 Done | Change code |
| 10 | Owner sign-off | Not started | 9 | solo | GATED, owner go. Justin writes the accept sentence, the date, and any skip notes on this README. Smojo does not type the sentence. | README contains the owner's accept sentence and the date; phase 10 Done | Accept without the owner; set index Status to Done (phase 11 does that) |
| 11 | Indexes + plan close (solo) | Not started | 10 | solo | Confirm phases 1-10 are Done and no pod among 21, 22, 23 is still Not started (Done or `skipped by owner` with a date). Set Status Done (date) and the words Brain 2.0 (all channels accepted) on this README, both indexes, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated off. Mark this phase Done with no `-Chain`. | Those four say Done (date) and Brain 2.0 (all channels accepted); phase 11 Done | Mark complete while a pod is still Not started; add phases; pass `-Chain` |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 2 acceptance matrix | Phase 3 evidence queries | Phase 7 retire list |

**Solo:** 1, 4, 5, 6, 8, 10, 11. Phase 6 waits until `acts_enabled` is true again.
