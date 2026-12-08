# KK Brain — Advisor

**Goal:** A weekly heavy digest of suggestions (process, tools, gate raises, usage, what worked and what failed) that lands as a bell item Justin can read on the Brain page.

**Done when:** One published `brain_advisor_digests` row exists, a matching `brain_notifications` row uses theme `advisor`, the runbook states the weekly Smojo task, and no new edge function was deployed.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 6, 7, 8
**Auto-run-gated:** on

Gated phases only apply the digest table, insert one admin bell, and record the weekly trigger. No marketplace write, spend, customer email or push, or push to main.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · endgame [`../ENDGAME.md`](../ENDGAME.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · org [`../01-foundation/ORG.md`](../01-foundation/ORG.md) · dispatch [`../01b-dispatch-bridge/SETUP.md`](../01b-dispatch-bridge/SETUP.md) · fiscal [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md)

## Why

ORG puts Advisor across the crew: suggestions only, low cadence, so the weekly Super pool survives. USAGE classifies Advisor ideation as heavy and pauses it at about 70%. The dispatch bridge (`01b`) is a webhook with no schedule in `SETUP.md`. A new cron function would spend a slot on a project that already hit the 100-function cap.

## Not this plan

- Changing prices, listings, ads, stock, or gates. Smojo suggests; the owner decides (FISCAL, AUTONOMY).
- Empty digests. Quiet weeks produce no row (USAGE: cheap when quiet).
- Push or email. Plan 11 owns delivery. This plan inserts a bell row.
- Editing `brain-ebay-pulse`, `brainPulseSensors.ts`, `js/shared/adminNav.js`, or `pages/admin/brain.html` (plan 17 may be editing the page and the pulse files in parallel). The only edit to `brainPulseUtils.ts` is adding theme `advisor` and its `THEME_LEVERS` entry.

## Decisions / Locked

| Topic | Decision |
|---|---|
| Cadence | Weekly. Heavy. Skip when the manual weekly usage on the Brain page (plan 09) is over about 70%, or when that number cannot be read. |
| Schedule default | Smojo task through `scripts/kk-crew-dispatch/send.ps1`. No new function. No pg_cron row unless the owner overrides in this README during phase 1. |
| Inputs | Decision log (05), SKU scores (06), experiments (07), usage and kill-switch settings (09), trailing Orders-page profit for gate-raise suggestions (PROFIT-SOT, FISCAL). Phase 1 confirms real table and column names before later phases query them. |
| Output | Suggestions only: process improvements, tool-adoption ideas, gate-raise suggestions, usage and cost review, what worked and what failed. |
| Surface | `brain_notifications` theme `advisor` (bell and Today). `js/admin/brainAdvisor.js` mounts only if `#brain-advisor` or `[data-brain-panel=advisor]` is already on the page. |
| Model | The digest text is written by Smojo (Super pool, heavy). The edge tier does not call OpenAI or Grok. |
| RLS | New table copies `20261117_brain_act_log.sql`: RLS on, admin read via `COALESCE(public.is_admin(), false)`, service role all, revoke anon and public, grant authenticated SELECT only. |

## Constraints

- Do not print secrets, webhook URLs, or sender keys. `bots.json` stays unread.
- Higgsfield, Apify, Twilio, and Plaid stay on their own budgets. The digest may mention them; it may not start a spend.
- Gate raises ($100 / $150 / $200 combined Orders profit) are sentences in the digest, not updates to settings.
- Phase 1 records the live deployed function count (read-only). The count is evidence for the schedule default, not a license to add a function.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Weekly trigger: Smojo dispatch task, or a cron function if a slot is free? | Smojo dispatch task. No new function and no pg_cron. ENDGAME's "cron" cell is the override, not the default. |
| Publish a digest on a quiet week? | No. Skip and say so. |

## Shared files

Does not touch `js/shared/adminNav.js`, `brain-ebay-pulse`, `brainPulseSensors.ts`, `brain-safe-act`, or the eBay listing and ads functions. New files: `supabase/functions/_shared/brainAdvisorInputs.ts`, `js/admin/brainAdvisor.js`, `docs/ops/brain-advisor.md`, one migration under `supabase/migrations/`.

## Parallel chats

```text
OK:   phase 2 (migration file) with phase 3 (gather module), beside plan 17
NOT:  editing pulse files, adminNav.js, or brain.html. solo phases run alone.
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/18-advisor-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270205`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- Theme `advisor` goes on `PulseItem["theme"]` and `THEME_LEVERS`. This plan does not edit `adminNav.js`. Plan 10 owns `BELL_THEME_PAGES`; until then the theme falls through to `/pages/admin/index.html`.
- At about 70% weekly usage the digest writes zero rows and the phase records the skip. Empty weeks write zero rows.
- Default trigger is a `send.ps1` task, not pg_cron. A cron exists only if phase 1 recorded an owner override. Its body includes `timeout_milliseconds := 60000`, and the scheduler `--print` redacts secrets.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/advisor`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. Gated phases run under **Auto-run-gated:** on — owner standing go 2026-12-07. Smojo uses the local CLI in that PROMPTS block. No marketplace write, no spend, no customer email or push, and no push to main.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [../INSPIRATION.md#18-advisor](../INSPIRATION.md#18-advisor). Sources: [../inspiration/](../inspiration/).
