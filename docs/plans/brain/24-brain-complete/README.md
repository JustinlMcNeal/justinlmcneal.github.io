# KK Brain — complete

**Goal:** Accept Brain 2.0: Brain 1.0 (plan 20) plus Amazon, social/creative, and TikTok, or a written owner skip for any pod that will not ship.

**Done when:** Every capability in ENDGAME's "100% done" table is evidenced or explicitly skipped by the owner; a steady-state window shows zero unaudited marketplace writes; kill-switch and restore drills have been re-run with every live pod; parked plan 02 and orphaned jobs are retired or listed as kept; the owner has signed; this README, both indexes, and the roadmap say Brain 2.0 (all channels accepted).

**Status:** Not started

**Auto-chain:** off

**Gated phases:** 5, 6, 8, 10

**Auto-run-gated:** off

Phases 5, 6, 8, and 10 are not all internal-only. The kill-switch drill, the restore drill, a retire of a named cron or function, and the owner's accept sentence stay on Justin's go in that chat. Standing go does not cover them. This close is Brain 2.0, not the final end game (plan 40 is).

Phase 4 is time-gated and stays a worker phase. It stays Not started until the date in the evidence file has arrived. It does not chain before that date.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · end game [`../ENDGAME.md`](../ENDGAME.md) · Brain 1.0 [`../20-brain-1-0-close/`](../20-brain-1-0-close/) · Amazon [`../21-amazon-pod/`](../21-amazon-pod/) · social [`../22-social-creative-pod/`](../22-social-creative-pod/) · TikTok [`../23-tiktok-shop/`](../23-tiktok-shop/) · seatbelts [`../09-trust-and-seatbelts/`](../09-trust-and-seatbelts/)

## Why

Plans 21-23 can finish on different days, and the owner can skip one. "Brain 2.0 (all channels accepted)" is the single acceptance that those results still match the end game, including seatbelts. This folder audits and signs. It does not build a pod.

## What the 2026-12-08 audit fixed

| Gap | Fix |
|---|---|
| Promote treated a skip as soft, and phase 1 still said to confirm a migration prefix "if the README lists one." | Hard-stop unless plan **20** Status starts with `Done` and each of **21**, **22**, **23** is `Done` or that README contains `skipped by owner` plus a date. Silence is not a skip. This plan applies no migration and reserves no prefix. |
| Execution locks told the worker to add themes on `PulseItem` and `THEME_LEVERS`, and listed solo locks for pulse, sensors, `brain-safe-act`, `amazonAuthUtils.ts`, and `adminNav.js`. | This close adds no theme and edits none of those files. Shared files are this README, the two indexes, the roadmap, and the evidence docs in this folder. |
| Gated prompts 5, 6, 8, and 10 said "Auto runs…" and had no command. Close used `-Chain`. | Owner-go CLI: `brain-killswitch-drill.mjs`, `brain-backup-restore-drill.mjs`, and only a retire command phase 7 wrote and the owner confirmed. Phase 10 is Justin's sentence. Close marks Done without `-Chain`. |
| Smojo slug was `complete plan brain/brain-complete`. | `"complete plan 24-brain-complete"`. |
| Drills were described as new actuator work. | Re-run plan 09's existing drill scripts. A shipped pod is proved only with a refuse command that pod's README already prints. |

## Not this plan

- New acts, new sensors, new themes, new channels, or a new edge function.
- Editing `brain-ebay-pulse`, `brainPulseSensors.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `brain-safe-act`, `amazonAuthUtils.ts`, `js/shared/adminNav.js`, or the eBay listing and ads functions. File a defect back to the owning plan.
- A second profit figure. Evidence counts use Orders-page profit (plan 25 / PROFIT-SOT) when a profit number is cited.
- Lowering a fiscal gate.
- Marking a pod Done from here. The pod's own close does that. This plan records `skipped by owner` only when that pod README already says it.
- Calling this the final close. Plan 40 is.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plan **20** Status starts with `Done`. Each of **21**, **22**, and **23** Status starts with `Done`, or that README contains the words `skipped by owner` and a date. Phase 1 stops otherwise. Plan **09** is `Done (2026-12-07)`; drills call its scripts and do not rewrite them. |
| 100% done | ENDGAME table: Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, Governs itself. Brain 1.0 evidence is cited from plan 20. |
| Skips | A skipped pod is closed on its own README. It is not left Not started. Drills cover only pods that shipped. |
| Evidence window | 30 days after the last shipped pod's smoke, with zero marketplace writes that lack a decision row and an act-log row. The owner may write a shorter window on this README before phase 3. Until that date, phase 4 stays Not started and does not chain. |
| Drills | Kill switch: `node scripts/brain/brain-killswitch-drill.mjs` (off, `preview` refuses `kill_switch_off`, restore `acts_enabled` true, `is_test` true). Restore: `node scripts/brain/brain-backup-restore-drill.mjs --json` (transaction always rolls back; it already includes every live `public.brain_*` table). |
| Shipped pods | After the eBay drill, prove a shipped pod only by the refuse command that pod README already names, with the switch off, then restore before the next pod. A shipped pod with no refuse command is Blocked. Do not add an endpoint. |
| Parked | Plan 02 stays whatever plan 11 recorded. Phase 7 quotes that settlement. An open park blocks phase 7. This plan does not reopen email. |
| Usage | The audit is light: SQL and file reads. Do not re-run Advisor, Higgsfield, or a heavy digest to produce the audit. |
| Sign-off | Justin writes the accept sentence and the date on this README in phase 10. Smojo does not type it. |
| Migrations | None. Do not take a `202702xx` prefix. |
| Themes | None. `health` already exists on `PulseItem` and `THEME_LEVERS`. Do not add a key. |

## Constraints

- Read-only SQL for the evidence counts uses `node scripts/supabase/brain-exec-sql.mjs --file` or `--query`. Marketplace APIs are not called.
- Do not print secrets while listing functions or cron names.
- Retire in phase 8 only rows phase 7 listed and the owner confirmed in that chat. The 2026-12-05 deletions (`run-migration`, `run-migration-inventory`, `db-check`) are already done.
- Function-folder count is evidence, not a new build.
- Close is the only phase that writes "Brain 2.0 (all channels accepted)" into the indexes.
- `brain-killswitch-drill.mjs` ends with `acts_enabled` true. If the pre-drill value is already false, do not run it; mark phase 5 Blocked and leave the switch as it was.

## Open owner questions

| Question | Default if the owner shrugs |
|---|---|
| May a skipped pod still count as Brain 2.0 (all channels accepted)? | Yes, when the skip is written on that pod's README with a date. Silence is not a skip. |
| Shorter than 30 days of steady state? | No. Keep 30 days from the last shipped smoke. |
| Who signs? | Justin, in phase 10, in writing on this README. |

## Shared files

Close edits this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. Worker phases write `ACCEPTANCE.md`, `EVIDENCE-QUERIES.sql`, `EVIDENCE.md`, `RETIRE.md`, and `HANDOFF.md` in this folder. This plan does not edit `brain-ebay-pulse`, `brainPulseSensors.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `brain-safe-act`, `amazonAuthUtils.ts`, `js/shared/adminNav.js`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK after phase 1: phase 2, phase 3, and phase 7 (different docs)
NOT: phase 5 with phase 6 (phase 6 waits until the kill switch is back on)
NOT: solo beside anything
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated:** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- This plan adds no module under `supabase/functions/` and no `scripts/brain/24-brain-complete-pN-selftest.mjs`. Do not require `deno check` or `deno test`.
- Evidence SQL is `node scripts/supabase/brain-exec-sql.mjs --file docs/plans/brain/24-brain-complete/EVIDENCE-QUERIES.sql --split` or `--query` for a single SELECT. Never `supabase db push`. Never `supabase functions download` in the repo root.
- Do not INSERT marketplace rows. Drill scripts may insert `is_test` decision rows. Do not DELETE `brain_decisions`.
- Do not add a `PulseItem` theme or a `THEME_LEVERS` key. Do not edit `BELL_THEME_PAGES`.
- Solo work is the four index files at close, plus the live drill scripts in phases 5 and 6. Do not edit those scripts beside plan 09 (plan 09 is already Done).
- A scan that finds nothing writes zero rows. An empty retire list records `none` and still completes after owner go.
- Fail closed on do-not-list elsewhere stays the owning plan's rule. This plan never auto-ends a listing and never writes a marketplace.
- Retire only a command phase 7 wrote and the owner confirmed. `cron.unschedule` runs for that job id only, via `brain-exec-sql.mjs --query`. Do not unschedule every job.

## How to execute

1. Wait until plan **20** is `Done` and each of **21**, **22**, and **23** is `Done` or `skipped by owner` with a date. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 24-brain-complete"`. Smojo verifies that gate, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/brain-complete phase N` (one phase per chat).
4. **Auto-run-gated:** off. Smojo stops at phases 5, 6, 8, and 10 for Justin's go in that chat. After the go, run the local CLI in the PROMPTS block. Standing go does not cover those phases.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated. The close mark-phase call has no `-Chain`.

## ENDGAME notes

ENDGAME says Brain 2.0 depends on 20-23 and that a skipped pod is recorded, not left open. Close updates `brain/README.md` and the roadmap in phase 11, after sign-off. Plan 20 remains the Brain 1.0 acceptance. This plan does not edit ENDGAME.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#24-brain-complete`](../INSPIRATION.md#24-brain-complete). Sources: [`../inspiration/`](../inspiration/).
