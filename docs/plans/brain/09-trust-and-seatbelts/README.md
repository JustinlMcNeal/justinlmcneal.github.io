# KK Brain — trust and seatbelts

**Goal:** Put a global kill switch, per-act-type flags, and daily caps in the database, make `brain-safe-act` fail closed when it cannot read them, and add the health, usage, audit, and restore seatbelts every later write plan must honor.

**Done when:** `brain_settings` is live with RLS; `brain-safe-act` refuses acts when settings are unreadable and no longer uses a hard-coded cap of 10; a missed 7 AM ET notification build raises a bell item; N consecutive failed acts flip the kill switch; heavy work pauses at 70% weekly usage or when the manual number is missing; a security audit, a restore drill, and a DB-password rotation checklist exist; evidence for the gated drills is recorded.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 8, 9, 10, 11

Gated phases apply the migration, deploy, schedule the heartbeat cron, or touch live data. Workers write files only. Auto runs 8-11 with Justin's go.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · autonomy [`../01-foundation/AUTONOMY.md`](../01-foundation/AUTONOMY.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · act log [`../../../supabase/migrations/20261117_brain_act_log.sql`](../../../supabase/migrations/20261117_brain_act_log.sql) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why

Plan 04 locks the daily cap as `DAILY_CAP = 10` inside `supabase/functions/brain-safe-act/index.ts` (lines 38, 509, 796, 827). There is no kill switch, no per-act-type flag, and no usage throttle in code. The 7 AM ET job is `brain-notifications-build-7am-et` (`scripts/supabase/brain-notifications-cron.sql`, job documented in plan 03). If that job goes silent, nothing raises a bell item. Later act plans (14-16) are not allowed to write until this plan's switch, caps, and governor exist.

## Not this plan

- The Admin Brain page (plan 10 owns the screen; this plan only stores the settings and the write mode the page will call).
- Push, chat, or email retirement (plan 11).
- Price, ads, title, bundle, or end-listing acts.
- Actually rotating the database password (this plan writes the checklist; Justin rotates).
- A new edge function. Extend `brain-safe-act` and `brain-ebay-pulse`. Auto hit a function-count 402 on 2026-12-05 and deleted `run-migration`, `run-migration-inventory`, and `db-check`.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plan 05 Done, which itself requires plan 04 Done. Phase 1 stops if `_shared/brainLog.ts` or `brain_decisions` is missing. |
| Kill switch | Column `acts_enabled`. Unreadable settings or a missing row: refuse every act (fail closed). Do not fall back to `DAILY_CAP`. |
| Seed | `acts_enabled` true, `ebay_qty_lower` enabled, daily cap 10, so plan 04's qty acts keep working. Every other act type disabled until its own plan enables it. |
| Cap count | Same rule as plan 04: `applied` + `undone` rows today in America/New_York. The number comes from `daily_caps`, not a constant. |
| Anomaly stop | After `fail_streak_limit` consecutive `brain_act_log` rows with status `failed` (write failures, not preview refusals), set `acts_enabled` false, write a decision row, and insert a `health` bell item. |
| Usage | Manual `usage_week_pct` on this table (the Grok dashboard has no API). Null or >= 70: heavy pauses, light continues. Higgsfield, Apify, Twilio, and Plaid keep their own budgets. |
| Heartbeat | Light. A `mode:"heartbeat"` on `brain-ebay-pulse`, not a new function. Missed 7 AM ET build (no succeeded run of `brain-notifications-build-7am-et` by 7:30 AM America/New_York) inserts one `health` / `action` bell row. |
| Decision log | Settings changes and the anomaly flip go through `_shared/brainLog.ts`. A settings write that cannot log a decision does not write. |
| RLS | Copy `20261117_brain_act_log.sql`: RLS on, admin read via `COALESCE(public.is_admin(), false)`, service role all, revoke anon/public, grant authenticated SELECT only. No authenticated UPDATE. Justin changes settings through an admin-only mode on `brain-safe-act`. |
| Ban risk | No marketplace calls in this plan. Official data and first-party tables only. |
| End listing / do-not-list / profit | Unchanged. This plan does not end listings, does not act on do-not-list SKUs, and does not invent a profit number. |

## Constraints

- Workers never apply migrations, deploy, schedule cron, print secrets, or push to main.
- Heartbeat and the anomaly check are light. They still run when heavy work is paused.
- Do not edit `js/shared/adminNav.js`, `brainPulseSensors.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.
- Do not run this plan beside another plan that is editing `brain-safe-act` or `brain-ebay-pulse`. Plan 08 is the ENDGAME side-by-side partner only if phase 1 confirms it does not touch those files.
- Evidence files record counts and timestamps, never service-role keys, cron secrets, or the database password.
- The restore drill dumps brain tables and proves a rollback. It does not replace production with an older copy.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| How is weekly usage entered (manual number vs estimate)? | Manual number on the Brain page (column lives here; the form is plan 10) |
| How many consecutive failed acts flip the kill switch? | 3 |
| Seed the kill switch on or off? | On for `ebay_qty_lower` only, cap 10; every other act type off. Unreadable settings still refuse all acts |
| Rotate the DB password inside this plan? | No. Write the checklist. Close does not wait on the rotation |

## Shared files

This plan edits `supabase/functions/brain-safe-act/index.ts`, `supabase/functions/brain-ebay-pulse/index.ts`, and adds `supabase/functions/_shared/brainGovernor.ts`. It does not edit `js/shared/adminNav.js`, `brainPulseSensors.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   Phases 3 and 5 (both F, different files) after phase 2; phases 6 and 7 (both X, different files)
NOT:  solo beside anything; two phases editing brain-safe-act or brain-ebay-pulse; a fourth chat
```

Up to 3 chats. See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## How to execute

1. Leave Auto-chain off until Justin promotes the plan.
2. `Do KK brain/trust-and-seatbelts phase N` — one phase per chat, from [`PROMPTS.md`](PROMPTS.md).
3. Mark a PHASES row Done only when its Exit is true.
4. Phases 8-11 wait for Justin's go and are run by Auto.
5. The close phase sets Status Done (date) here, in `docs/plans/README.md`, in `docs/plans/brain/README.md`, and on the roadmap row.
