# KK Brain — Advisor

**Goal:** A weekly heavy digest of suggestions (process, tools, gate raises, usage, what worked and what failed) that lands as a bell item Justin can read on the Brain page.

**Done when:** One published `brain_advisor_digests` row exists, a matching `brain_notifications` row uses theme `advisor`, the runbook states the weekly Smojo task, and no new edge function was deployed.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 6, 7, 8

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · endgame [`../ENDGAME.md`](../ENDGAME.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · org [`../01-foundation/ORG.md`](../01-foundation/ORG.md) · dispatch [`../01b-dispatch-bridge/SETUP.md`](../01b-dispatch-bridge/SETUP.md) · fiscal [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md)

## Why

ORG puts Advisor across the crew: suggestions only, low cadence, so the weekly Super pool survives. USAGE classifies Advisor ideation as heavy and pauses it at about 70%. The dispatch bridge (`01b`) is a webhook with no schedule in `SETUP.md`. A new cron function would spend a slot on a project that already hit the 100-function cap.

## Not this plan

- Changing prices, listings, ads, stock, or gates. Smojo suggests; the owner decides (FISCAL, AUTONOMY).
- Empty digests. Quiet weeks produce no row (USAGE: cheap when quiet).
- Push or email. Plan 11 owns delivery. This plan inserts a bell row.
- Editing `brain-ebay-pulse`, `brainPulseSensors.ts`, `brainPulseUtils.ts`, `js/shared/adminNav.js`, or `pages/admin/brain.html` (plan 17 may be editing the page and the pulse files in parallel).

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

## How to execute

1. Promote only after plans 07 and 10 are Done.
2. One phase per chat: `Do KK brain/advisor phase N`.
3. Workers write files only. Phases 6, 7, and 8 are Auto with owner go.
4. Close updates this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row.
