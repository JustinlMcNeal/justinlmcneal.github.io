# KK Brain — end game

**Goal:** Close the whole Brain. Re-audit every capability and plans 25-39, map the foundation wishlists to Done, Dropped, or Deferred, run a 30-day steady state with kill-switch, restore, and usage drills, and take Justin's written "Brain complete".

**Done when:** AUDIT.md has a live proof or an explicit gap for each ENDGAME capability and each plan 25-39; WISHLIST.md maps VISION, AUTONOMY, FUTURE, DASHBOARD-BRAINSTORM, and MARKETING-CONTEXT to a plan with Done, Dropped, or Deferred and a reason; the 30-day window shows zero marketplace writes missing a decision row and an act-log row; drills restored the kill switch and the usage number; HANDBOOK.md is the phone-first owner guide; the README contains Justin's sentence `Brain complete` and a date; the four indexes say Done (date).

**Status:** Not started

**Auto-chain:** off

**Gated phases:** 10, 11, 12, 13

**Auto-run-gated:** off

Phases 10-12 re-run plan 09's kill-switch drill, restore drill, and usage drill, and restore the prior values in the same visit. Phase 13 is Justin's sentence `Brain complete` on or after day 30. Standing go does not cover a live settings change, a retire, or the acceptance sentence. **Auto-run-gated** stays off. This folder audits and signs. It does not build a capability.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · vision [`../01-foundation/VISION.md`](../01-foundation/VISION.md) · autonomy [`../01-foundation/AUTONOMY.md`](../01-foundation/AUTONOMY.md) · future [`../01-foundation/FUTURE.md`](../01-foundation/FUTURE.md) · wishlist [`../01-foundation/DASHBOARD-BRAINSTORM.md`](../01-foundation/DASHBOARD-BRAINSTORM.md) · marketing [`../01-foundation/MARKETING-CONTEXT.md`](../01-foundation/MARKETING-CONTEXT.md)

## Why

Plan 20 accepts eBay plus the KK site. Plan 24 accepts all channels and is not the final close. Plans 25-39 are the extension wave. This plan is the only one that signs "Brain complete".

## What the 2026-12-09 audit fixed

| Gap | Fix |
|---|---|
| How to execute said `complete plan brain/brain-end-game` and treated promote as a soft "once Depends are Done." | Hard-stop unless plan **20** is `Done`, plan **24** is `Done` or `skipped by owner` with a date, and each of **25–39** is `Done` or `dropped by owner` with his words and a date. Slug is `"complete plan 40-brain-end-game"`. Silence does not drop a plan. |
| Execution locks told workers to add themes, reserve `20270227`, and solo-lock pulse, sensors, `brain-safe-act`, `amazonAuthUtils.ts`, and `adminNav.js`. Shared files said docs only. | No theme, no migration, no self-test, no function. Do not edit `PulseItem` or `brainLogCore` `THEME_LEVERS`. Leave `20270227` unclaimed. |
| Gated prompts said "Auto runs…" and pasted Pulse, Cron, Deploy, and RLS CLI this close never uses. Close used `-Chain`. | Owner-go CLI: `brain-killswitch-drill.mjs`, `brain-backup-restore-drill.mjs --json`, a `settings_update` usage drill with `is_test: true`, and a SELECT-only window query. Close marks Done without `-Chain`. |
| Phase 13 could be read as a build step, and a failed query could be read as zero unaudited writes. | Milestone close only. A gap is recorded. An error is not zero. Drill rows are `is_test` and the window query skips them. Never DELETE `brain_decisions`. |

## Not this plan

- Building a capability that 25-39 left unfinished. A gap is recorded, not quietly built here.
- A new act, sensor, theme, table, edge function, cron, or migration. This plan reserves no prefix.
- Treating plan 24 as the final close. Its phrase is Brain 2.0 (all channels accepted).
- Deleting functions, crons, secrets, or `brain_decisions` unless Justin names a retire row in the sign-off chat. The default is a list only.
- Signing for Justin.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plan **20** Status starts with `Done`. Plan **24** Status starts with `Done`, or that README contains `skipped by owner` and a date. Each of **25–39** Status starts with `Done`, or that README contains `dropped by owner`, his words, and a date. Phase 1 stops otherwise. Silence is not a drop. Phase 1 does not write the drop. |
| 100% table | Re-audit Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, Governs itself, plus pods 21-23 and plans 25-39. |
| Dropped plans | A plan Justin explicitly drops is `dropped by owner` with the date and his words. It is not left Not started. A plan he did not mention stays a blocker. |
| Window | Phase 5 writes Window start as an ISO date. Phase 13's Exit is true only on or after that date plus 30 days. The chain waits there (`WAITING ON OWNER`) until Justin's go and that date. It does not run on day 1. |
| Unaided writes | In the window, every marketplace write has a `brain_decisions` row and a `brain_act_log` row. The query skips `is_test` drill rows. A query error is not a zero. Never DELETE `brain_decisions`. |
| Drills | Kill switch: `node scripts/brain/brain-killswitch-drill.mjs` (off, preview refuses `kill_switch_off`, restore `acts_enabled` true, `is_test` true). If `acts_enabled` is already false, mark Blocked and do not run it. Restore: `node scripts/brain/brain-backup-restore-drill.mjs --json` (transaction always rolls back; it does not replace orders or products). Usage: `settings_update` with `is_test: true`, then restore the prior `usage_week_pct`, including null. |
| Migrations | None. Do not claim `20270227` or any other prefix. Plan 38 owns `20270225`. Plan 39 owns `20270226`. |
| Themes | None. Do not edit `PulseItem` or `THEME_LEVERS`. |
| Security | Re-read plan 09's audit. Names only. Note that `run-migration`, `run-migration-inventory`, and `db-check` were deleted on 2026-12-05. Record whether `send-push-notification` has in-code auth yet (plan 11). |
| Handbook | Phone-first: what needs me, kill switch, away mode (plan 38), gates $100 / $150 / $200, tools not in the profit number, who stays human (end listing, spend, gate raises). |
| Wishlist | Map sections, do not rewrite the foundation files. Etsy stays banned (Dropped). Expenses page rework stays roadmap Later (Deferred, not this plan). Baestao MCP stays parked unless plan 31 accepted it. |
| Retirement | RETIRE.md recommends keep or retire and, for a retire row, the exact command or the words `needs owner command`. Phase 13 runs a command only when Justin names that row in that chat. The default is none. Do not DELETE `brain_decisions`. |

## Constraints

- Workers never apply, deploy, call a marketplace, print secrets, push, or DELETE `brain_decisions`.
- Do not edit plan 20 or plan 24 folders except to read them.
- Do not edit ENDGAME.md, the domain README, the top README, or the roadmap until the close phase (that phase is the one allowed to set those statuses).
- Do not edit `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `amazonAuthUtils.ts`, or `js/shared/adminNav.js`.
- Time-gated phase 13 must say the date rule in its Exit. Do not backdate Window start.
- Evidence has no secret values and no `bots.json`. A failed evidence query is a gap, not a zero.
- Do not add a phase, a theme, a table, or a function to close a gap found in the audit.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Shorter than 30 days if a pod was skipped? | No. 30 days from window start for whatever shipped. |
| Delete retired functions in this plan? | No. List them. Delete only a row you name in the sign-off chat. |
| A plan still Not started with no drop note? | Block promote. Do not mark it dropped yourself. |

## Shared files

Docs only, in this folder: AUDIT.md, WISHLIST.md, EVIDENCE-QUERIES.md, RETIRE.md, SECURITY-REAUDIT.md, HANDBOOK.md, EVIDENCE.md. Close edits this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. No brain function, no admin JS, no migration, no self-test. Does not edit `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `amazonAuthUtils.ts`, or `js/shared/adminNav.js`. No `PulseItem` theme. No `THEME_LEVERS` key. No `BELL_THEME_PAGES` key. No reserved prefix (`20270227` stays unclaimed).

## Parallel chats

```text
OK:   phases 2, 3, and 7 (all P, different files) after phase 1
OK:   phases 8 and 9 (both X, different files) when no solo is running
NOT:  solo beside anything; building feature code from a gap found in the audit
```

Up to 3 chats. This plan should not be Active beside an unfinished 25-39 plan.

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated:** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- This plan adds no module and no `scripts/brain/40-brain-end-game-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Do not add a `node:` import under `supabase/functions/`.
- No migration file and no `supabase db push`. The window check is the SELECT written in `EVIDENCE-QUERIES.md`, run with `node scripts/supabase/brain-exec-sql.mjs --query "..."`. Do not pass the markdown file to `--file`. A query error is a gap, not a zero. Never `supabase functions download`. No deploy.
- Do not `insertDecision` from this plan. Plan 09's drill scripts already log the kill-switch drill. Do not DELETE `brain_decisions`. Do not add a `PulseItem` theme or a `THEME_LEVERS` key. Do not edit `BELL_THEME_PAGES`.
- Drills pass `is_test: true`. The window query skips `is_test` rows. Score and profit evidence, if a number is cited, uses `finance_status` `complete` or `estimated_no_ad_fee` only. Do not invent a second profit figure.
- Fail closed on do-not-list stays the owning plan's rule. This plan never auto-ends a listing and never writes a marketplace. `loadEbayDoNotListProductIds` empty-on-error is not clearance.
- Files this plan may edit: this README, the three indexes, and the seven docs named under Shared files. Do not edit `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `amazonAuthUtils.ts`, or `js/shared/adminNav.js`.
- The kill-switch drill ends with `acts_enabled` true. If it is already false, mark phase 10 Blocked and leave the switch as it was. The usage drill restores the prior `usage_week_pct`, including null. The restore drill does not replace `orders` or `products`.
- No reserved migration prefix. Do not take `20270225` (plan 38), `20270226` (plan 39), or `20270227`.
- Do not sign Brain complete for Justin. Phase 13 Exit needs his sentence, the day-30 query, and zero unaudited marketplace writes.
- Plan 24 is all-channels accepted, not this close. Do not mark complete while a plan 25-39 is still Not started unless that README already says `dropped by owner` with his words and a date.
- Retire only a command phase 7 wrote and Justin names in the phase 13 chat. Default is none.

## How to execute

1. Wait until plan **20** is `Done`, plan **24** is `Done` or `skipped by owner` with a date, and each of **25–39** is `Done` or `dropped by owner` with his words and a date. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 40-brain-end-game"`. Smojo verifies that gate, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/brain-end-game phase N` (one phase per chat).
4. **Auto-run-gated:** off. Smojo stops at phases 10, 11, 12, and 13 for Justin's go in that chat. Standing go does not cover a live settings change, a retire, or the acceptance sentence. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`, a pulse invoke, or a cron.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated. The close mark-phase call has no `-Chain`.

## Phase 1 findings

Not filled yet.

## Window start

Not set. Phase 5 writes the ISO date here.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#40-brain-end-game`](../INSPIRATION.md#40-brain-end-game). Sources: [`../inspiration/`](../inspiration/).
