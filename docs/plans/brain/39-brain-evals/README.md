# KK Brain — evals

**Goal:** Put a regression harness in front of any new act flag: golden cases from real mistakes, a replay against frozen inputs, a decision-quality score, and a preflight that must pass before `brain_settings` can enable a new act type.

**Done when:** Golden cases include the 2026-12-05 stock false positives (KK-0012, KK-0035, KK-0059B, KK-0017B, KK-0016B) as not actionable and the real lowers (KK-0002, KK-0006, KK-0010, KK-0059) as actionable; `scripts/brain/eval-replay.mjs` exits 0 on the fixture; `v_brain_decision_quality` is live; `brain-safe-act` refuses to enable a new act type without a passing `brain_eval_runs` preflight and does not turn `ebay_qty_lower` off; a weekly eval mode can insert one bell for Advisor; EVIDENCE.md records the preflight refusal; no new edge function.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 11, 12

Phase 11 applies SQL. Phase 12 deploys and runs the live preflight. Workers do not run them.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · act evidence [`../04-safe-acts/EVIDENCE.md`](../04-safe-acts/EVIDENCE.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · sensors [`../../../supabase/functions/_shared/brainPulseSensors.ts`](../../../supabase/functions/_shared/brainPulseSensors.ts)

## Why

On 2026-12-05 the stock sensor flagged ended listings and virtual packs (KK-0012, KK-0035, KK-0059B, KK-0017B, KK-0016B) and missed real overs (KK-0002, KK-0006, KK-0010, KK-0059). Plan 04 fixed the sensor. Nothing stops the next act type from shipping without that kind of check. Plan 09's per-act flags should stay off until a preflight passes.

## Not this plan

- Turning on price, ads, listing, bundle, or raise flags. This plan only blocks a bad enable.
- A new edge function. Modes on `brain-safe-act` and `brain-ebay-pulse` only.
- Rewriting `sensorStockSync`. Replay checks a frozen fixture, not live eBay.
- The Advisor digest itself (plan 18). This plan writes the row Advisor reads.
- Auto-revert of listings.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 05, 07, and 09 Done. Phase 1 stops if `brain_decisions` or `brain_settings` is missing. |
| Golden cases | Table `brain_golden_cases`: slug, sensor, sku, expected_actionable, expected_item_prefix, frozen_input jsonb, notes. Seed the five false positives, the four real SKUs, and do-not-list SKUs KK-0025, KK-0034, KK-0034B, KK-0054, KK-0033 as never actionable. |
| Frozen input | The case row holds the inputs (sellable, eBay qty, listing status, do-not-list). Replay does not call eBay. Rule matches plan 04: `v_inventory_channel_sync_candidates` idea, actionable only when sellable is below known eBay qty, listing active, not do-not-list. |
| Runs | Table `brain_eval_runs`: id, started_at, kind (golden, quality, preflight), act_type, passed, result jsonb. Service role writes. Admin read. |
| Quality | View `v_brain_decision_quality`: counts of `brain_decisions.status` (proposed, approved, acted, reverted, inconclusive) and dismissed `brain_notifications`. |
| False positives | View `v_brain_sensor_false_positives`: stock_sync notifications whose sku is a golden case with expected_actionable false. Historical seeds do not insert notifications. |
| Preflight | `settings_update` may set `ebay_qty_lower` as plan 09 seeded it. Any other act type flips to true only when the newest `brain_eval_runs` row for that act_type has kind preflight and passed true. Otherwise refuse `preflight_required`. This plan never inserts a passing row for a new act type. |
| Weekly | `mode:"eval_weekly"` on `brain-ebay-pulse`. Light SQL rollup. One bell theme `eval` and one decision lever `eval_weekly`, status proposed. No new cron. A Smojo weekly task calls the mode. Advisor narration stays heavy in plan 18. |
| RLS | Copy `20261117_brain_act_log.sql`: RLS on, admin select via COALESCE(public.is_admin(), false), service role all, revoke anon and public, grant authenticated SELECT only. |
| Usage | Replay script and weekly rollup are light. They still run at 70% weekly usage. |

## Constraints

- Workers never apply, deploy, call eBay, or enable an act flag.
- Do not edit `brainPulseSensors.ts` or `js/shared/adminNav.js`.
- Do not run beside plan 37 (pulse) or plan 38 (`brain-safe-act`).
- Evidence files contain counts and SKUs, never secrets.
- Do-not-list cases must fail the replay if marked actionable.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Grandfather ebay_qty_lower past preflight? | Yes. Plan 09 already seeded it on. New types need a pass. |
| Is the weekly rollup light or heavy? | Light SQL. Advisor's write-up stays heavy in plan 18. |
| Who adds the next golden cases? | The act plan that introduces the flag, or you. Not an automatic scrape. |

## Shared files

Edits `supabase/functions/brain-safe-act/index.ts` and `supabase/functions/brain-ebay-pulse/index.ts`. Adds `scripts/brain/eval-replay.mjs`, `supabase/functions/_shared/brainEvalReport.ts`, and SQL files. Does not edit `js/shared/adminNav.js`, `brainPulseSensors.ts`, `pages/admin/brain.html`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   phases 3 and 4 (both D, different SQL) after phase 2; phase 6 (script) beside phase 5 (view) because files differ
NOT:  solo beside anything; this plan beside 37 or 38
```

Up to 3 chats.

## How to execute

1. Leave Auto-chain off until Justin promotes the plan.
2. `Do KK brain/brain-evals phase N` — one phase per chat.
3. Mark a row Done only when its Exit is true.
4. Phases 11 and 12 wait for Justin's go and are run by Auto.
5. Close sets Status Done (date) here, in `docs/plans/README.md`, in `docs/plans/brain/README.md`, and on the roadmap row.

## Phase 1 findings

Not filled yet.
