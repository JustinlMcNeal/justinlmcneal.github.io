# KK Brain — evals

**Goal:** Put a regression harness in front of any new act flag: golden cases from real mistakes, a replay against frozen inputs, a decision-quality score, and a preflight that must pass before `brain_settings` can enable a new act type.

**Done when:** Golden cases include the 2026-12-05 stock false positives (KK-0012, KK-0035, KK-0059B, KK-0017B, KK-0016B) as not actionable and the real lowers (KK-0002, KK-0006, KK-0010, KK-0059) as actionable; `scripts/brain/eval-replay.mjs` exits 0 on the fixture; `v_brain_decision_quality` is live; `brain-safe-act` refuses to enable a new act type without a passing `brain_eval_runs` preflight and does not turn `ebay_qty_lower` off; a weekly eval mode can insert one bell for Advisor; EVIDENCE.md records the preflight refusal; no new edge function.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 11, 12
**Auto-run-gated:** on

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
| Quality | View `v_brain_decision_quality`: counts of `brain_decisions.status` (proposed, approved, acted, reverted, inconclusive, dismissed, failed, expired), excluding `is_test` rows. Dismissals come from the decision log (plan 05 triggers), not a bell join. |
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

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/39-brain-evals-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270226`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- Theme `eval` goes on `PulseItem["theme"]` and `THEME_LEVERS`. `eval_weekly` branches before `runAllSensors`, inserts one bell and one decision (`proposed`), and adds no cron.
- `settings_update` refuses a new act type with `preflight_required` unless the newest preflight passed. The smoke must leave `ebay_qty_lower` unchanged and must not leave the fake type enabled.
- Do not edit plan 18's files. The contract doc tells plan 18 to read the eval row. Reserved migration prefix `20270226`.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/brain-evals`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. Gated phases run under **Auto-run-gated:** on — owner standing go 2026-12-07. Smojo uses the local CLI in that PROMPTS block. No marketplace write, no spend, no customer email or push, and no push to main.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## Phase 1 findings

Not filled yet.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#39-brain-evals`](../INSPIRATION.md#39-brain-evals). Sources: [`../inspiration/`](../inspiration/).
