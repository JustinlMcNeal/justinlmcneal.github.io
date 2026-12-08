# Brain 2.0 (all channels accepted) — phases

**One phase per job.** Auto-chain off until promoted. Gated phases 5, 6, 8, and 10 are Auto with owner go. Phase 4 is time-gated. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / research / locks (docs) |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

No database or function build. This plan audits and accepts.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings | Not started | - | solo | Read ENDGAME's 100% done table and the READMEs of plans 20, 21, 22, 23, and parked 02. Promote only when 20 is Done and each of 21, 22, 23 is Done or says skipped by owner On promote set Auto-chain on and leave Auto-run-gated unchanged. | README lists each pod status; indexes Active only on that condition; phase 1 Done | Mark Brain 2.0 (all channels accepted); edit pod code |
| 2 | Pod acceptance matrix | Not started | 1 | P | Write ACCEPTANCE.md with one row per ENDGAME capability and one row per pod. A skip cell quotes the owner's words and the date | ACCEPTANCE.md covers Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, Governs itself, plus pods 20-23; phase 2 Done | Change a pod README status |
| 3 | Evidence query pack | Not started | 1 | P | Write EVIDENCE-QUERIES.md with read-only SQL: marketplace act rows since each shipped pod's smoke that lack a decision id, plus the window end date (30 days after the latest smoke, or the owner's shorter date) | The file has the SQL and a concrete end date; phase 3 Done | Run the queries against live in this phase; call a marketplace |
| 4 | Evidence window | Not started | 2,3 | solo | On or after the end date, run the queries read-only and write EVIDENCE.md. Zero unaudited writes, or list the rows and stop without marking Done | EVIDENCE.md shows the date, the counts, and zero gaps; phase 4 Done | Mark Done before the end date; update marketplace data |
| 5 | Kill-switch drill | Not started | 4 | solo | GATED, Auto, owner go. Turn acts off, prove each shipped pod's actuator refuses, turn acts on, and log the drill | EVIDENCE.md records off, refuse, on, for every shipped pod; phase 5 Done | Leave the switch off; drill a skipped pod; send email or push |
| 6 | Restore drill | Not started | 5 | solo | GATED, Auto, owner go. Repeat the plan 09 restore drill for brain tables, including tables pods 21-23 actually added | EVIDENCE.md records backup, restore, and a row-count check; phase 6 Done | Restore over unrelated schemas; print secrets |
| 7 | Parked and orphan list | Not started | 1 | P | Write RETIRE.md: plan 02's settled status from plan 11, cron names, and function folders that look abandoned. Recommend keep or retire. Delete nothing | RETIRE.md lists plan 02 and each candidate with keep or retire; phase 7 Done | Unschedule; delete a function |
| 8 | Retire or archive | Not started | 7 | solo | GATED, Auto, owner go. Archive or unschedule only the retire rows the owner confirmed. If the list is empty or all keep, record none | README states what changed or none; phase 8 Done | Delete a function the owner did not name; touch eBay live listings |
| 9 | Handoff and runbook | Not started | 5,6,8 | X | Write HANDOFF.md: daily, weekly, and monthly ops across the pods that shipped, usage classes, and where kill switch and profit gates live | HANDOFF.md linked from the README; phase 9 Done | Change code |
| 10 | Owner sign-off | Not started | 9 | solo | GATED, Auto with the owner. Justin writes accepted, the date, and any skip notes on this README | README contains the owner's accept sentence and the date; phase 10 Done | Accept without the owner; start a new pod |
| 11 | Indexes + plan close (solo) | Not started | 10 | solo | Set Status Done (date) and the words Brain 2.0 (all channels accepted) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Require phases 1-10 Done. Set Auto-chain off. Leave Auto-run-gated unchanged.| Those four say Done (date) and Brain 2.0 (all channels accepted); phase 11 Done | Mark complete while a pod is still Not started; add phases |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 2 acceptance matrix | Phase 3 evidence queries | Phase 7 retire list |

**Solo:** 1, 4, 5, 6, 8, 10, 11. Phase 6 waits until the kill switch is back on.
