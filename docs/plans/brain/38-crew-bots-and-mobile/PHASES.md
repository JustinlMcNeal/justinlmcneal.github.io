# KK Brain crew bots and mobile — phases

**One phase per job.** Auto-chain stays off until this plan is promoted. Gated phases **12, 13** (SQL, deploy `brain-safe-act`, push to main, phone evidence). **Auto-run-gated** stays off. Standing go does not cover the push to main. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Workers write docs, code, and SQL files only. They never apply, deploy, spend, or call a marketplace.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Done (2026-12-09) | - | solo | Hard-stop unless plans 10, 11, and 18 Status start with Done and pages/admin/brain.html, scripts/kk-crew-dispatch/next.ps1, and brainGovernor.ts exist. Inventory brain-safe-act, send-push-notification actions, sw.js notificationclick, and SMOJO-STANDING.md. Record the chat home and the function count. Confirm no supabase/migrations/20270225* file (neighbors plan 37 20270224, plan 39 20270226). Record that this plan adds no PulseItem theme and does not edit brainLogCore. Mark indexes Active. On promote set Auto-chain on and leave Auto-run-gated off. | README findings list where each surface runs; indexes Active; phase 1 Done | Create a bot; deploy; call a marketplace; add a theme |
| 2 | Template decision | Done (2026-12-09) | 1 | P | Write TEMPLATE-DECISION.md with one row per department. State that no Grok template catalog is in the repo. Decision is scratch-with-locks and no new bot, unless Justin has already named a template in the README. | Seven department rows exist; none invents a template name; phase 2 Done | Call grok.com; create a bot; edit standing rules in the bot UI |
| 3 | Routing table | Done (2026-12-09) | 1 | P | Write ROUTING.md. Map request types to one department, one plan, and one mode or bell theme. Include cash (plan 37), weekly Advisor (dispatch task, no cron), and away toggle. Smojo routes. Channel packs are not departments. | File covers the seven departments and those examples; phase 3 Done | Add a function; duplicate an eBay department and an Amazon department |
| 4 | Standing orders | Done (2026-12-09) | 2,3 | X | Write STANDING-ORDERS.md. Per department: may read, may propose, may act, never. Never list matches the locks: end-listing, do-not-list, backorder on marketplaces, spend, gate raises, auto-send of buyer mail. | File has all seven sections; phase 4 Done | Grant a department a marketplace write that has no confirm |
| 5 | Scoreboard view | Done (2026-12-09) | 3 | D | Add supabase/migrations/20270225_v_brain_dept_scoreboard.sql creating v_brain_dept_scoreboard (security invoker). Group brain_decisions by the lever-to-department map from ROUTING.md. Counts: proposed, approved, acted, reverted, inconclusive, dismissed, failed, expired. Exclude is_test rows. Revoke anon and public. Grant authenticated SELECT only. | File exists; anon not granted; phase 5 Done | Apply it; invent actor bot names |
| 6 | Away-mode columns | Done (2026-12-09) | 1 | D | Add supabase/migrations/20270225b_brain_settings_away_mode.sql altering brain_settings: away_mode boolean not null default false. If phase 1 says the table is missing, stop Blocked on plan 09 and do not create the table. | Migration matches that, or the README says Blocked; phase 6 Done | Apply it; default the flag on |
| 7 | Scoreboard and needs-me UI | Done (2026-12-09) | 5 | U | Add js/admin/brain/crewMobile.js only. Department counts, and a "what needs me" list of open action bell rows with a thumb-sized open control. One column. Empty state if the view is missing. | node syntax check passes; phase 7 Done | Edit brain.html; call brain-safe-act from this file |
| 8 | Push action URLs | Done (2026-12-09) | 1 | U | In sw.js notificationclick, keep dismiss as close. For approve or undo, open the admin brain URL with query action and notification id. Do not fetch an act endpoint from the worker. Leave the default Open and Dismiss actions in send-push-notification. | The click handler appends the query and does not call an act URL; phase 8 Done | Deploy; send a push; edit pwa.js |
| 9 | Wire the Brain page | Done (2026-12-09) | 7,8 | solo | Add the crewMobile script and a Crew tab on pages/admin/brain.html. Needs-me is the first block. Record a 390px note in the README. | Script tag present; phase 9 Done | Push to main; edit adminNav.js in this phase |
| 10 | Bell phone pass and quick replies | Done (2026-12-09) | 9 | solo | In js/shared/adminNav.js, make confirm, dismiss, and undo usable one-handed. On fetch failure, store the id in localStorage kk-brain-retry and retry on online through brain-safe-act. Add three short quick-reply chips on the chat home phase 1 named (afford, what needs me, away). If chat UI is missing, chips live on the needs-me list instead. Do not change stock_sync rules. | node syntax check passes; stock_sync confirm path still present; phase 10 Done | Perform a live confirm; edit brain-ebay-pulse |
| 11 | Away enforcement | Done (2026-12-09) | 6,10 | solo | Pure module or source-scan self-test (no Deno, no node: import). In brain-safe-act and brainGovernor.ts: when away_mode is true, refuse price and ads acts. Allow ebay_qty_lower only when that flag is already on. Export away_mode. Settings toggle logs a decision or does not write. Unreadable settings still fail closed. If brainGovernor.ts is missing, stop Blocked on plan 09. Do not edit brain-ebay-pulse. | node scripts/brain/38-crew-bots-and-mobile-p11-selftest.mjs exits 0; refusal codes are listed in the README; phase 11 Done | Deploy; turn away_mode on; call eBay; add a function |
| 12 | Deploy and admin push (GATED: owner go) | Done (2026-12-09) | 4,11 | solo | Owner go in this chat. Standing go does not cover the push to main. Apply 20270225_v_brain_dept_scoreboard.sql and 20270225b_brain_settings_away_mode.sql, audit RLS on brain_settings, deploy brain-safe-act, then commit and push only pages/admin/brain.html, js/admin/brain/crewMobile.js, js/shared/adminNav.js, and sw.js. Re-check the function count. No new function. | SQL live; function deployed; named files on main; phase 12 Done | Send a customer push; create a Grok bot; call eBay; push unrelated files |
| 13 | Phone evidence (GATED: owner go) | Done (2026-12-10) | 12 | solo | Owner go in this chat. Standing go does not cover this pass. On a phone-width session: open needs-me, open a bell row, show a push approve URL landing on confirm without an act, set away_mode true with is_test true and show a price or ads preview refuses with zero marketplace calls, then set away_mode false. Write EVIDENCE.md. Do not DELETE brain_decisions. | Evidence shows the four checks and away_mode restored off; phase 13 Done | Leave away mode on; lower an eBay qty; send a customer push; print secrets |
| 14 | Runbook | Done (2026-12-10) | 4,13 | X | Write RUNBOOK.md: how Smojo routes, how to read the scoreboard, phone confirm, push actions, offline retry, and away mode. Link standing orders and evidence. | RUNBOOK.md exists and is linked from the README; phase 14 Done | Change live flags |
| 15 | Indexes + plan close (solo) | Done (2026-12-10) | 14 | solo | Confirm phases 1-14 are Done. Set Status Done (date) in this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated off. Mark phase 15 Done with mark-phase.ps1 and no -Chain. | All four statuses say Done (date); phase 15 Done | Mark Done with phase 13 open; create a bot; use -Chain |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 2 template decision | Phase 3 routing table | (wait) |
| Phase 5 scoreboard SQL | Phase 6 away columns | (wait) |
| Phase 7 crewMobile.js | Phase 8 sw.js actions | (wait) |

**Solo:** 1, 9, 10, 11, 12, 13, 15. Phases 12 and 13 wait for owner go (Auto-run-gated off). After Exit, their Chain line still starts the next job. Standing go does not cover phase 12's push to main. Phase 15 marks Done with no -Chain.
