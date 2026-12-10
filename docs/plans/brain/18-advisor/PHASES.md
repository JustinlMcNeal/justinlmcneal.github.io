# KK Brain Advisor — phases

**One phase per job.** Auto-chain off until promoted. `**Auto-run-gated:** on` — gated phases **6, 7** are internal SQL only (apply, then one `is_test` digest or a zero-row skip) under owner standing go 2026-12-07. Every phase marks via `mark-phase.ps1 -Chain` (close: Done without `-Chain`). Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

**Parallel:** up to 3 chats. Same letter, Depends met, different files. `solo` runs alone.

| Parallel | Meaning |
|---|---|
| `P` | Prep / runbook |
| `D` | Database files |
| `F` | Edge helper code (no new function folder) |
| `U` | Admin UI file |
| `X` | Docs |
| `solo` | Promote, theme wire, live apply, publish, close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Done (2026-12-09) | - | solo | Require plans **05, 06, 07, 09, and 10** Status start with `Done`, and `_shared/brainLog.ts`, `brainLogCore.ts`, `brainPulseUtils.ts`, `brain_settings`, `brain_notifications`, and `pages/admin/brain.html` exist (else leave Not started). Mark indexes Active. Write Phase 1 findings: decision, score, experiment, and settings column names; `usage_week_pct`; the settled profit filter (`complete` and `estimated_no_ad_fee`); that `01b` SETUP.md has no schedule; deployed function count; prefix `20270205` free; `canonicalLever("advisor")` is null. On promote set Auto-chain on and leave Auto-run-gated on. | Findings section exists; Active only when those deps exist; phase 1 Done | Add a function; edit pulse, sensors, adminNav, or brain.html; print secrets; promote if deps are missing |
| 2 | Digest table migration file | Done (2026-12-09) | 1 | D | Write `supabase/migrations/20270205_brain_advisor_digests.sql` only: id, week_start unique, body, suggestions jsonb, usage_class default heavy, status draft or published, notification_id, created_at. RLS copied from `20261117_brain_act_log.sql` (admin SELECT via `COALESCE(public.is_admin(), false)`, service role all, revoke anon and public, authenticated SELECT only). | File matches that RLS pattern; not applied; phase 2 Done | Apply it; grant anon; use prefix `20270206` |
| 3 | Advisor input gather | Done (2026-12-09) | 1 | F | Pure module. Add `supabase/functions/_shared/brainAdvisorInputs.ts`. Read-only packet from the phase 1 names: recent decisions, score moves, experiment outcomes, `usage_week_pct`, trailing Orders profit versus $100, $150, and $200. No network. If a required table or `brain_settings` cannot be read, the loader throws. Do not return a soft "missing" field that later phases treat as empty-and-fine. | `node scripts/brain/18-advisor-p3-selftest.mjs` exits 0; phase 3 Done | Call a model; write a digest row; stub a missing table |
| 4 | Weekly task text | Done (2026-12-09) | 3 | P | Write `docs/ops/brain-advisor.md`. Task is heavy, suggestions only, skip when `usage_week_pct` is null or `>= 70`, no empty digest, no setting changes, no marketplace writes. Include the exact `send.ps1 -Task` string and no secrets. | File contains the task string and the skip rule; phase 4 Done | Dispatch Smojo; schedule cron; deploy |
| 5 | Theme wire + reader (solo) | Done (2026-12-09) | 2 | solo | Add `advisor` to `PulseItem["theme"]` in `brainPulseUtils.ts`. Set `THEME_LEVERS.advisor = "advisor"` in `brainLogCore.ts`. Add `js/admin/brainAdvisor.js` to list published digests and theme `advisor` bells. Mount only when `#brain-advisor` or `[data-brain-panel=advisor]` is already present. Source-scan self-test. | `node scripts/brain/18-advisor-p5-selftest.mjs` exits 0; `node --check js/admin/brainAdvisor.js` passes; brain.html and adminNav.js untouched; phase 5 Done | Edit brain.html, adminNav.js, pulse, or sensors; open an experiment; hardcode 14 or 21 |
| 6 | Apply digest table (GATED) | Done (2026-12-09) | 2 | solo | Standing go: apply `20270205_brain_advisor_digests.sql`. Audit RLS. Record proof in EVIDENCE.md. | Table exists; output contains `RLS_AUDIT_PASSED`; anon has no grant; phase 6 Done | Publish a digest; deploy; invoke Pulse; schedule cron |
| 7 | Publish one digest (GATED) | Done (2026-12-09) | 4, 5, 6 | solo | Standing go: read `usage_week_pct`. If null or `>= 70`, or the packet is a quiet week, write the reason in the README and insert zero rows. Otherwise insert one `proposed` `is_test` decision (lever `advisor`, usage_class heavy), one published digest, and one `advisor` bell with that `decision_id` and a `test:` dedupe key. | Both rows exist, or the README records the skip and no new rows were inserted; phase 7 Done | Send push or email; change a gate; call a marketplace; DELETE `brain_decisions`; deploy |
| 8 | Record the weekly trigger | Done (2026-12-09) | 7 | X | Write the weekly trigger in the README: the `send.ps1 -Task` string from the runbook. No pg_cron. No new function. | README states that trigger; function count unchanged; phase 8 Done | Add a function; install cron; dispatch Smojo |
| 9 | Indexes + plan close (solo) | Done (2026-12-09) | 8 | solo | Confirm phases 1–8 Done and EVIDENCE.md has the phase 6 RLS proof plus the phase 7 row ids or the skip note. Set Status Done (date) and Auto-chain off on this README; Done on `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap. Leave Auto-run-gated on. Mark phase Done **without** `-Chain`. | All four statuses Done (date); phase 9 Done | Start another plan's code; mark Done with no phase 7 evidence |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| 2 migration file | 3 input gather | 4 runbook after 3 |

**Solo:** 1, 5, 6, 7, 9. Phase 5 is the only edit to `brainPulseUtils.ts` and `brainLogCore.ts`. Do not run it while plan 17 (or 13–16) is Active on those files. This plan does not edit `brain.html`.
