# KK Brain — Advisor

**Goal:** A weekly heavy digest of suggestions (process, tools, gate raises, usage, what worked and what failed) that lands as one bell item Justin can read.

**Done when:** Theme `advisor` is on `PulseItem` and on `THEME_LEVERS` in `brainLogCore.ts`; `docs/ops/brain-advisor.md` states the weekly `send.ps1` task; either one published `brain_advisor_digests` row plus a matching `brain_notifications` row (theme `advisor`, `decision_id` set, `payload.is_test` true) exists, or the README records a usage or quiet-week skip with zero new rows; no new edge function was deployed. Every earlier PHASES row is Done.

**Status:** Active

**Auto-chain:** on

**Gated phases:** 6, 7

**Auto-run-gated:** on

Gated work is internal only: apply the digest table, then either insert one `is_test` digest + bell or skip with zero rows. No marketplace write, no spend, no customer email or push, no push to `main`, no new function, no pg_cron. Smojo runs phases 6–7 under owner standing go (2026-12-07) via the local CLI in each PROMPTS block.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · endgame [`../ENDGAME.md`](../ENDGAME.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · org [`../01-foundation/ORG.md`](../01-foundation/ORG.md) · dispatch [`../01b-dispatch-bridge/SETUP.md`](../01b-dispatch-bridge/SETUP.md) · fiscal [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · profit [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) · decisions [`../05-decision-log/`](../05-decision-log/) · scores [`../06-sku-score/`](../06-sku-score/) · experiments [`../07-learning-loop/`](../07-learning-loop/) · settings [`../09-trust-and-seatbelts/`](../09-trust-and-seatbelts/) · brain page [`../10-brain-page/`](../10-brain-page/)

## Why

ORG puts Advisor across the crew: suggestions only, low cadence, so the weekly Super pool survives. USAGE classifies Advisor ideation as heavy and pauses it at about 70% (`brain_settings.usage_week_pct` null or `>= 70`). The dispatch bridge (`01b`) is a webhook with no schedule in `SETUP.md`. A new cron function would spend a slot on a project that already hit the 100-function cap.

## What the 2026-12-08 audit fixed

| Gap | Fix |
|---|---|
| Promote only checked plans 07 and 10. Later phases allowed a missing table to come back as a soft packet field. | Hard-stop in phase 1 unless **05, 06, 07, 09, and 10** are `Done` and `brainLog.ts`, `brain_settings`, `brain_notifications`, and `pages/admin/brain.html` exist. |
| Theme `advisor` was aimed at `THEME_LEVERS` inside `brainPulseUtils.ts`. The live map is `brainLogCore.ts`. | Add `advisor` on `PulseItem["theme"]` and `THEME_LEVERS.advisor` in `brainLogCore.ts`. |
| Shared-files omitted those two files. Execution-locks listed `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `adminNav.js`, which this plan does not edit. | Solo locks are only `brainPulseUtils.ts` and `brainLogCore.ts`. |
| Gated phases 6–8 pasted deploy, Pulse, and cron CLI this plan never runs, and said "Run by Auto". Phase 8's default is a README sentence. Close used `-Chain`. | Gated set is 6–7 (SQL apply, then one `is_test` publish or a zero-row skip) with exact `brain-exec-sql` commands. Close marks Done without `-Chain`. |
| Smojo slug was `complete plan brain/advisor`. | `"complete plan 18-advisor"`. |
| A shrug could still install pg_cron. | Weekly trigger stays the `send.ps1` task. This plan does not schedule cron. |

## Not this plan

- Changing prices, listings, ads, stock, or gates. Smojo suggests; the owner decides (FISCAL, AUTONOMY).
- Empty digests. Quiet weeks and unreadable or high usage write zero rows (USAGE: cheap when quiet).
- Push or email. Plan 11 owns delivery. This plan inserts a bell row.
- Editing `brain-ebay-pulse`, `brainPulseSensors.ts`, `brain-safe-act`, `amazonAuthUtils.ts`, `js/shared/adminNav.js`, or `pages/admin/brain.html`. Plan 17 may be editing the page, nav, and pulse files in parallel.
- Opening a `brain_experiments` row. `canonicalLever("advisor")` is null. Do not invent a window and do not hardcode 14 or 21 days.
- Calling `loadEbayDoNotListProductIds`. This plan does not list or end anything.

## Decisions / Locked

| Topic | Decision |
|---|---|
| Depends | Plans **05, 06, 07, 09, and 10** Status starts with `Done`. `_shared/brainLog.ts`, `_shared/brainLogCore.ts`, `_shared/brainPulseUtils.ts`, `brain_settings`, `brain_notifications`, and `pages/admin/brain.html` exist. Phase 1 leaves **Not started** otherwise. |
| Cadence | Weekly. Heavy. Skip when `brain_settings.usage_week_pct` is null, unreadable, or `>= 70`. |
| Schedule | `powershell -NoProfile -File scripts/kk-crew-dispatch/send.ps1 -Task "<text in the runbook>"`. No new function. No pg_cron. ENDGAME's "cron" cell is not the default, and this plan does not install one. |
| Inputs | Decision log (05), SKU scores (06), experiments (07), `usage_week_pct` (09), trailing Orders-page profit for gate-raise *sentences* (PROFIT-SOT, FISCAL: about $100 / $150 / $200). Phase 1 writes the real table and column names. Later phases use those names. A missing required object is Blocked, not an empty success. |
| Profit | Orders-page profit only. Phase 1 copies the settled filter (`complete` and `estimated_no_ad_fee`). Do not invent a second profit figure. |
| Output | Suggestions only: process, tools, gate-raise sentences, usage and cost, what worked and what failed. Gate numbers are not written back to settings. |
| Surface | `brain_notifications` theme `advisor`. `js/admin/brainAdvisor.js` lists published digests and mounts only when `#brain-advisor` or `[data-brain-panel=advisor]` is already on the page. This plan does not add that hook. |
| Theme lever | `THEME_LEVERS.advisor = "advisor"` in `brainLogCore.ts`. Same string on the decision row. Not a Plan 07 canonical lever, so no experiment and no `windowFor` day count. |
| Deep link | Do not edit `BELL_THEME_PAGES` (plan 10 owns `adminNav.js`; plan 17 may edit it). Unknown themes fall through to `/pages/admin/index.html`. |
| Model | Digest text is written by Smojo (Super pool, heavy) inside phase 7. The edge tier does not call OpenAI or Grok. |
| RLS | New table copies `20261117_brain_act_log.sql`: RLS on, admin SELECT via `COALESCE(public.is_admin(), false)`, service role all, revoke anon and public, grant authenticated SELECT only. |
| Proof row | `brain_decisions.status` is `proposed` only (`insertDecision` rule). `is_test` true. Bell `decision_id` set, `dedupe_key` prefixed `test:`, `payload.is_test` true. Do not DELETE `brain_decisions`. |

## Constraints

- Do not print secrets, webhook URLs, or sender keys. `bots.json` stays unread.
- Higgsfield, Apify, Twilio, and Plaid stay on their own budgets. The digest may mention them; it may not start a spend.
- Phase 1 records the live deployed function count (read-only). The count is evidence for "no new function", not a license to add one.
- Reserved migration prefix `20270205` (14 = `20270201`, 15 = `20270202`, 16 = `20270203`, 17 = `20270204`). Do not take `20270206` (plan 19). A second file in this plan uses a letter suffix.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Weekly trigger: Smojo dispatch task, or a cron function? | Smojo `send.ps1` task. No new function and no pg_cron. |
| Publish a digest on a quiet week, or when usage is null or at least 70%? | No. Skip, record why, write zero rows. |

## Shared files

Edits `supabase/functions/_shared/brainPulseUtils.ts` (`PulseItem` theme union only) and `supabase/functions/_shared/brainLogCore.ts` (`THEME_LEVERS.advisor` only). New files: `supabase/functions/_shared/brainAdvisorInputs.ts`, `js/admin/brainAdvisor.js`, `docs/ops/brain-advisor.md`, `supabase/migrations/20270205_brain_advisor_digests.sql`. Does **not** touch `brain-ebay-pulse`, `brainPulseSensors.ts`, `brain-safe-act`, `amazonAuthUtils.ts`, `js/shared/adminNav.js`, `pages/admin/brain.html`, `ebay-manage-listing`, or `ebay-manage-ads`. Do not run phase 5 beside an Active plan editing `brainPulseUtils.ts` or `brainLogCore.ts` (13–17).

## Parallel chats

```text
OK:   after phase 1, phases 2, 3, and 4 together (different files)
NOT:  phase 5 beside any other edit of brainPulseUtils.ts or brainLogCore.ts
solo: 1, 5, 6, 7, 9
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated:** on. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/18-advisor-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero Deno, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. Prove the theme edit with a self-test that reads source. Do not import an edge file that uses Deno.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`.
- This plan does not deploy a function and does not schedule cron.
- `insertDecision` only with status `proposed` or `approved`. The proof row is `proposed`. No self-transition. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`.
- Theme `advisor`: `PulseItem["theme"]` in `brainPulseUtils.ts` and `THEME_LEVERS.advisor = "advisor"` in `brainLogCore.ts`. Do not edit `BELL_THEME_PAGES`.
- Do not open an experiment. Do not hardcode 14 or 21. `windowFor` is not used.
- Smoke rows set `payload.is_test` true. Score and profit queries skip them.
- This plan does not list or end listings. Do not call `loadEbayDoNotListProductIds` (it returns an empty set on error).
- Solo locks for this plan: `brainPulseUtils.ts`, `brainLogCore.ts`. Do not edit `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, or `adminNav.js`.
- A quiet week or a usage skip writes zero rows.
- Reserved migration prefix `20270205`. Phase 1 confirms no file already uses it.

## How to execute

1. Wait until plans **05, 06, 07, 09, and 10** are `Done` and the files in Decisions exist. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 18-advisor"`. Smojo verifies those five plans are `Done` and no conflicting `brainPulseUtils.ts` / `brainLogCore.ts` plan is `Active`, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** on`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/advisor phase N` (one phase per chat).
4. **Auto-run-gated:** on. Phases 6–7 run under owner standing go 2026-12-07. Smojo uses the local CLI in that PROMPTS block. Standing go does not cover marketplace writes, spend, customer email or push, or push to `main` — this plan does none of those.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated. Mark phase 9 Done **without** `-Chain`.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [../INSPIRATION.md#18-advisor](../INSPIRATION.md#18-advisor). Sources: [../inspiration/](../inspiration/).
