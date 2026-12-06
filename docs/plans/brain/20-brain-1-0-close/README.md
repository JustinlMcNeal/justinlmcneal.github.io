# KK Brain — 1.0 close

**Goal:** Accept Brain 1.0 (eBay + KK site, plans 05–19) only after a live proof per ENDGAME capability, a 30-day quiet window, kill-switch and restore drills, and a runbook.

**Done when:** Justin's sign-off sentence is in this README, the 30-day window shows zero unaudited marketplace writes, drills were restored to their prior settings, and the plan README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row say Done with Brain 1.0 accepted.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 9, 10, 11, 12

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

## How to execute

1. Phase 1 reads plans 05–19. If any is not Done and the README has no written waiver, stop without promoting.
2. One phase per chat: `Do KK brain/brain-1-0-close phase N`.
3. Phases 9–12 are Auto with owner go. Phase 12 also waits out the 30-day window.
4. Close sets Brain 1.0 accepted on this README, the top index, the brain index, and the roadmap row.
