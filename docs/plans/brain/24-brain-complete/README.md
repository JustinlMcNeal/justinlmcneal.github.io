# KK Brain — complete

**Goal:** Accept the full end game: Brain 1.0 (plan 20) plus Amazon, social/creative, and TikTok, or a written owner skip for any pod that will not ship.

**Done when:** Every capability in ENDGAME's "100% done" table is evidenced or explicitly skipped by the owner; a steady-state window shows zero unaudited marketplace writes; kill-switch and restore drills have been re-run with every live pod; parked plan 02 and orphaned jobs are retired or listed as kept; the owner has signed; this README, both indexes, and the roadmap say Brain 2.0 (all channels accepted).

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 5, 6, 8, 10
**Auto-run-gated:** off

Phase 10 is the owner's acceptance sentence. This close is Brain 2.0, not the final end game.

Phase 4 is time-gated (the evidence window). It is still a worker phase: it stays Not started until the date in the evidence file has arrived. Phases 5, 6, 8, and 10 are Auto with the owner's go (live kill switch, restore, cron retire, sign-off).

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · end game [`../ENDGAME.md`](../ENDGAME.md) · Brain 1.0 [`../20-brain-1-0-close/`](../20-brain-1-0-close/) · Amazon [`../21-amazon-pod/`](../21-amazon-pod/) · social [`../22-social-creative-pod/`](../22-social-creative-pod/) · TikTok [`../23-tiktok-shop/`](../23-tiktok-shop/)

## Why

Plans 21-23 can finish on different days, and the owner can skip one. "Brain 2.0 (all channels accepted)" is the single acceptance that those results still match the end game, including seatbelts, not a second build of the pods.

## Not this plan

- New acts, new sensors, or new channels.
- Editing `brain-ebay-pulse`, `brainPulseSensors.ts`, `brain-safe-act`, `js/shared/adminNav.js`, or the eBay listing and ads functions, except to file a defect back to the owning plan.
- Lowering a fiscal gate.
- Marking a pod Done from here. The pod's own close does that. This plan records skipped by owner when the owner wrote the skip.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 20, 21, 22, and 23. Each must be Done, or that README must say skipped by owner with a date. |
| 100% done | ENDGAME table: Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, Governs itself. Brain 1.0 evidence is cited from plan 20, not re-built. |
| Skips | A skipped pod is closed. It is not left Not started. Drills cover only pods that shipped. |
| Evidence window | 30 days after the last shipped pod's smoke, with zero marketplace writes that lack a decision row and an act-log row. The owner may write a shorter window. Until that date, phase 4 stays Not started. |
| Drills | Kill switch and restore use the plan 09 procedures again, now with every live pod's actuator in the proof. |
| Parked | Plan 02 (ebay-pulse, parked on email) must already have been settled by plan 11. This plan checks that settlement and lists leftovers. |
| Usage | The audit is light if it is SQL and file reads. A full re-simulation of heavy Advisor or Higgsfield is out of scope. |
| Sign-off | The owner writes the accept. Smojo does not accept the end game alone. |

## Constraints

- Read-only SQL is allowed for the evidence counts. Marketplace APIs are not.
- Do not print secrets while listing functions or cron names.
- Retire in phase 8 only names that phase 7 listed and the owner confirmed. The 2026-12-05 deletions (run-migration, run-migration-inventory, db-check) are already done; do not hunt them.
- Function-folder count is evidence, not a new build.
- Close is the only phase that writes "Brain 2.0 (all channels accepted)" into the indexes.

## Open owner questions

| Question | Default if the owner shrugs |
|---|---|
| May a skipped pod still count as Brain 2.0 (all channels accepted)? | Yes, when the skip is written on that pod's README. Silence is not a skip. |
| Shorter than 30 days of steady state? | No. Keep 30 days from the last shipped smoke. |
| Who signs? | Justin, in phase 10, in writing on this README. |

## Shared files

Close edits this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not edit `js/shared/adminNav.js`, `brain-ebay-pulse`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK after phase 1: phase 2, phase 3, and phase 7 (different docs)
NOT: phase 5 with phase 6 (both live drills — phase 6 depends on 5)
NOT: solo beside anything
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/24-brain-complete-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Do not call this plan the final close. Plan 40 is.
- Retire only names the owner confirmed. An empty list records `none` and still completes.
- Drills restore `acts_enabled` and do not write a marketplace.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/brain-complete`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## ENDGAME notes

ENDGAME says Brain 2.0 (all channels accepted) depends on 20-23 and that a skipped pod is recorded, not left open. It also says close updates `brain/README.md` and the roadmap. This plan does that in phase 11, after sign-off. Plan 20 remains the Brain 1.0 acceptance; this plan does not reopen it.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#24-brain-complete`](../INSPIRATION.md#24-brain-complete). Sources: [`../inspiration/`](../inspiration/).
