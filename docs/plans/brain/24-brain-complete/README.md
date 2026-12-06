# KK Brain — complete

**Goal:** Accept the full end game: Brain 1.0 (plan 20) plus Amazon, social/creative, and TikTok, or a written owner skip for any pod that will not ship.

**Done when:** Every capability in ENDGAME's "100% done" table is evidenced or explicitly skipped by the owner; a steady-state window shows zero unaudited marketplace writes; kill-switch and restore drills have been re-run with every live pod; parked plan 02 and orphaned jobs are retired or listed as kept; the owner has signed; this README, both indexes, and the roadmap say Brain 2.0 (all channels accepted).

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 5, 6, 8, 10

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

## How to execute

1. Auto-chain stays off until the owner promotes this plan.
2. Phase 1 promotes only when 20 is Done and 21, 22, and 23 are each Done or skipped by owner.
3. One PROMPTS block per chat. Phase 4 does not mark itself Done before its date.
4. Phases 5, 6, 8, and 10 wait for Auto and the owner.
5. Close sets Brain 2.0 (all channels accepted) on this README, `docs/plans/brain/README.md`, `docs/plans/README.md`, and the roadmap.

## ENDGAME notes

ENDGAME says Brain 2.0 (all channels accepted) depends on 20-23 and that a skipped pod is recorded, not left open. It also says close updates `brain/README.md` and the roadmap. This plan does that in phase 11, after sign-off. Plan 20 remains the Brain 1.0 acceptance; this plan does not reopen it.
