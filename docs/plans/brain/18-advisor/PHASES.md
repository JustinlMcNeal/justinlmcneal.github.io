# KK Brain Advisor — phases

**One phase per job.** Auto-chain stays off until this plan is promoted. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

**Parallel:** up to 3 chats. Same letter, Depends met, different files. `solo` runs alone.

| Parallel | Meaning |
|---|---|
| `P` | Prep / runbook |
| `D` | Database files |
| `F` | Edge helper code (no new function folder) |
| `U` | Admin UI file |
| `X` | Docs |
| `solo` | Live apply, publish, schedule, close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Mark this plan Active only if 07 and 10 are Done. Confirm decision, score, experiment, and settings table names. Record deployed function count and that 01b SETUP.md has no schedule. Write the schedule decision in the README On promote set Auto-chain on and leave Auto-run-gated unchanged. | Findings name real tables; schedule decision is written; Active only when 07 and 10 are Done | Add a function; edit pulse files; print secrets |
| 2 | Digest table migration file | Not started | 1 | D | Write one migration for brain_advisor_digests: id, week_start unique, body, suggestions jsonb, usage_class default heavy, status draft or published, notification_id, created_at. RLS copied from 20261117_brain_act_log.sql | File matches that RLS pattern; not applied | Apply it; grant anon |
| 3 | Advisor input gather | Not started | 1 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/brainAdvisorInputs.ts. Read-only packet: recent decisions, score moves, experiment outcomes, usage number, trailing Orders profit versus 100, 150, and 200. No network | node scripts/brain/18-advisor-p3-selftest.mjs exits 0; module exports a packet type and a loader | Call a model; write a digest row |
| 4 | Weekly task text | Not started | 3 | P | Write docs/ops/brain-advisor.md. Task is heavy, suggestions only, skip over about 70% usage, no empty digest, no setting changes, no marketplace writes. Include the send.ps1 task string without secrets | File contains the task string and the skip rule | Dispatch Smojo; schedule a cron |
| 5 | Advisor reader script | Not started | 2 | U | Add js/admin/brainAdvisor.js. It lists published digests and theme advisor bell rows. Mount only when #brain-advisor or data-brain-panel=advisor already exists | node --check passes; brain.html is untouched | Edit brain.html, adminNav.js, or pulse files |
| 6 | Apply digest table (GATED) | Not started | 2 | solo | Auto, owner go: apply the migration. Confirm RLS and the unique week_start | Table exists; anon has no grant | Publish a digest; deploy a function |
| 7 | Publish one digest (GATED) | Not started | 4,6 | solo | Auto, owner go: if usage is over about 70%, skip and record why. Otherwise have Smojo write one heavy digest, then insert one published row and one brain_notifications row theme advisor | Both rows exist, or the README records a usage skip | Send push or email; change a gate; call marketplaces |
| 8 | Record the weekly trigger (GATED) | Not started | 7 | solo | Auto, owner go: write the weekly trigger in the README. Default is the send.ps1 task, no pg_cron and no new function. Install a cron only if phase 1 recorded an owner override | README states the trigger; function count unchanged | Add a function without that override |
| 9 | Indexes + plan close (solo) | Not started | 8 | solo | Confirm phases 1-8 Done. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four statuses Done | Start another plan's code |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| 2 migration file | 3 input gather | 5 reader after 2 |

**Solo:** 1, 6, 7, 8, 9. Safe beside plan 17 because the file lists do not overlap.
