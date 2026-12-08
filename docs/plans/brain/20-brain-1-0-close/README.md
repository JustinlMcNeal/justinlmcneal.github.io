# KK Brain — 1.0 close

**Goal:** Accept Brain 1.0 (eBay + KK site, plans 05–19) only after a live proof per ENDGAME capability, a 30-day quiet window, kill-switch and restore drills, and a runbook.

**Done when:** Justin's sign-off sentence is in this README, the 30-day window shows zero unaudited marketplace writes, drills were restored to their prior settings, and the plan README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row say Done with Brain 1.0 accepted.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 9, 10, 11, 12
**Auto-run-gated:** off

Phase 12 is the owner's acceptance sentence after the 30-day window. Drills must restore the prior value.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · vision [`../01-foundation/VISION.md`](../01-foundation/VISION.md) · autonomy [`../01-foundation/AUTONOMY.md`](../01-foundation/AUTONOMY.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md)

## Why

ENDGAME defines Brain 1.0 as plans 05–20: senses, memory, safe acts, learning, operations, reaching Justin, and self-government, proven on live data. This folder is the audit and the signature. It does not add a channel.

## Not this plan

- Amazon, social creative, or TikTok (plans 21–23, behind fiscal gates).
- New marketplace behavior, new tables, or new edge functions.
- A second profit figure. Gates and evidence use Orders-page profit (PROFIT-SOT).
- Printing secret values. The orphan sweep lists secret names only.

## Decisions / Locked

| Topic | Decision |
|---|---|
| Dependency | Plans 05 through 19 are Done before this plan promotes. A written owner override in this README can waive a named plan; silence does not. |
| 100% table | Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, Governs itself (ENDGAME). One live proof each, written into `docs/ops/brain-1-0-audit.md`. |
| Always human | End listing, supplier payment, spend, gate raises, do-not-list acts, backorder SKUs on marketplaces. |
| Window | 30 calendar days after the start date phase 4 writes. Every marketplace write in that window has a decision row and an act-log row. |
| Advisor schedule | If plan 18 recorded "weekly Smojo dispatch, no cron", that documented task plus one published digest counts as the Advisor proof. A missing pg_cron row is not a fail in that case. |
| Plan 02 | Confirm plan 11's resolution. If 02 is still Parked, the audit says so in one sentence. Do not reopen email delivery here. |
| Drills | Kill switch, restore (plan 09 drill), usage governor. Each drill restores the previous value in the same visit. |
| Sign-off | Close cannot run until the README contains the sentence `Brain 1.0 accepted` from Justin. |
| Usage | Evidence queries are light. Do not start Advisor, sourcing research, or image generation to produce the audit. |

## Constraints

- Workers never call eBay, Amazon, TikTok, or social APIs. Read-only SQL is allowed in phases 3 and 5. Live setting changes are phases 9–11 (Auto, owner go).
- Phase 12 is gated so auto-chain does not dispatch it on day 1 and then block the plan. Its Exit carries the 30-day rule.
- Function-cap history: 100 deployed functions, with retirements recorded in plan 02 and plan 04 evidence. The sweep compares repo folders, `supabase/config.toml`, and a read-only functions list. It deletes nothing.
- Time-gated Exit (phase 12): the calendar date is at least 30 days after the ISO date stored under "Window start" in this README.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Does a documented weekly Smojo dispatch satisfy Advisor when plan 18 installed no cron? | Yes, when one digest row was published and the task text is in the runbook. |
| What sentence counts as acceptance? | `Brain 1.0 accepted`, copied into this README during phase 12. |

## Shared files

Close edits this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. Drills write `brain_settings` only long enough to prove the switch, then restore it. New docs: `docs/ops/brain-1-0-audit.md`, `docs/ops/brain-1-0-sweep.md`, `docs/ops/brain-1-0-runbook.md`, `docs/ops/brain-1-0-handoff.md`. No pulse, nav, or marketplace function edits.

## Parallel chats

```text
OK:   phases 5 and 6 together after phase 1 (orphan sweep, plan 02 check)
NOT:  drills beside each other. They share brain_settings. solo and gated stay alone.
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/20-brain-1-0-close-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- The kill-switch drill turns `acts_enabled` off, proves a write path refuses before any marketplace call, then restores the prior value. Do not leave it off.
- The usage drill restores the prior `usage_week_pct`. The restore drill does not replace `orders` or `products`.
- Phase 12 Exit is true only when the window start plus 30 days has passed, the unaudited-write query is in the README, and Justin's sentence is present. Do not sign for him.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/brain-1-0-close`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [../INSPIRATION.md#20-brain-1-0-close](../INSPIRATION.md#20-brain-1-0-close). Sources: [../inspiration/](../inspiration/).
