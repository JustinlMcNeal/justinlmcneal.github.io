# KK Brain — end game

**Goal:** Close the whole Brain. Re-audit every capability and plans 25-39, map the foundation wishlists to Done, Dropped, or Deferred, run a 30-day steady state with kill-switch, restore, and usage drills, and take Justin's written "Brain complete".

**Done when:** AUDIT.md has a live proof or an explicit gap for each ENDGAME capability and each plan 25-39; WISHLIST.md maps VISION, AUTONOMY, FUTURE, DASHBOARD-BRAINSTORM, and MARKETING-CONTEXT to a plan with Done, Dropped, or Deferred and a reason; the 30-day window shows zero marketplace writes missing a decision row and an act-log row; drills restored the kill switch and the usage number; HANDBOOK.md is the phone-first owner guide; the README contains Justin's sentence `Brain complete` and a date; the four indexes say Done (date).

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 10, 11, 12, 13
**Auto-run-gated:** off

Phase 13 is the owner's Brain complete sentence after day 30. Drills restore the prior value.

Phases 10-13 wait for owner go in that chat, then Smojo runs the local CLI. Phase 13 also waits until day 30 and needs Justin's own sentence.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · vision [`../01-foundation/VISION.md`](../01-foundation/VISION.md) · autonomy [`../01-foundation/AUTONOMY.md`](../01-foundation/AUTONOMY.md) · future [`../01-foundation/FUTURE.md`](../01-foundation/FUTURE.md) · wishlist [`../01-foundation/DASHBOARD-BRAINSTORM.md`](../01-foundation/DASHBOARD-BRAINSTORM.md) · marketing [`../01-foundation/MARKETING-CONTEXT.md`](../01-foundation/MARKETING-CONTEXT.md)

## Why

Plan 20 accepts eBay plus the KK site. Plan 24 accepts all channels and is not the final close. Plans 25-39 are the extension wave. This plan is the only one that signs "Brain complete".

## Not this plan

- Building a capability that 25-39 left unfinished. A gap is recorded, not quietly built here.
- Treating plan 24 as the final close. Its phrase is Brain 2.0 (all channels accepted).
- Deleting functions, crons, or secrets unless Justin names them in the sign-off chat. The default is a list only.
- A new edge function.
- Signing for Justin.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plan 20 Done, plan 24 Done or skipped by owner, and each of 25-39 Done or dropped by owner with the words recorded. Phase 1 does not promote otherwise. |
| 100% table | Re-audit Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, Governs itself, plus pods 21-23 and plans 25-39. |
| Dropped plans | A plan Justin explicitly drops is `dropped by owner` with the date and his words. It is not left Not started. A plan he did not mention stays a blocker. |
| Window | Phase 5 writes Window start as an ISO date. Phase 13 runs on or after that date plus 30 days. The Exit says so. Auto-chain does not dispatch phase 13. |
| Unaided writes | In the window, every marketplace write has a `brain_decisions` row and a `brain_act_log` row. Zero gaps, or stop. |
| Drills | Kill switch off, prove a write path refuses, restore the prior value. Restore drill rolls back and does not replace orders or products. Usage number above about 70% pauses heavy only, then restore the prior number. |
| Security | Re-read plan 09's audit. Names only. Note that `run-migration`, `run-migration-inventory`, and `db-check` were deleted on 2026-12-05. Record whether `send-push-notification` has in-code auth yet (plan 11). |
| Handbook | Phone-first: what needs me, kill switch, away mode (plan 38), gates $100 / $150 / $200, tools not in the profit number, who stays human (end listing, spend, gate raises). |
| Wishlist | Map sections, do not rewrite the foundation files. Etsy stays banned (Dropped). Expenses page rework stays roadmap Later (Deferred, not this plan). Baestao MCP stays parked unless plan 31 accepted it. |
| Retirement | RETIRE.md recommends keep or retire. Phase 13 deletes nothing unless Justin names the row in that chat. |

## Constraints

- Workers never apply, deploy, call a marketplace, print secrets, or push.
- Do not edit plan 20 or plan 24 folders except to read them.
- Do not edit ENDGAME.md, the domain README, the top README, or the roadmap until the close phase (that phase is the one allowed to set those statuses).
- Time-gated phase 13 must say the date rule in its Exit. Do not backdate Window start.
- Evidence has no secret values and no `bots.json`.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Shorter than 30 days if a pod was skipped? | No. 30 days from window start for whatever shipped. |
| Delete retired functions in this plan? | No. List them. Delete only a row you name in the sign-off chat. |
| A plan still Not started with no drop note? | Block promote. Do not mark it dropped yourself. |

## Shared files

Docs only, in this folder: AUDIT.md, WISHLIST.md, EVIDENCE-QUERIES.md, RETIRE.md, SECURITY-REAUDIT.md, HANDBOOK.md, EVIDENCE.md. Close edits this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. No brain function, no admin JS, no migration.

## Parallel chats

```text
OK:   phases 2 and 3 (both P, different files); phases 7 and 8 after phase 1 (P and X, different files) only when no solo is running
NOT:  solo beside anything; building feature code from a gap found in the audit
```

Up to 3 chats. This plan should not be Active beside an unfinished 25-39 plan.

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/40-brain-end-game-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270227`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- Do not sign Brain complete for Justin. Exit needs his sentence, the day-30 query, and zero unaudited marketplace writes.
- Drills restore `acts_enabled` and `usage_week_pct`. The restore drill rolls back. Do not replace `orders` or `products`. Do not DELETE `brain_decisions`.
- Plan 24 is all-channels accepted, not this close. Do not mark complete while a plan 25-39 is still Not started unless the owner dropped it in writing with a date.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/brain-end-game`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## Phase 1 findings

Not filled yet.

## Window start

Not set. Phase 5 writes the ISO date here.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#40-brain-end-game`](../INSPIRATION.md#40-brain-end-game). Sources: [`../inspiration/`](../inspiration/).
