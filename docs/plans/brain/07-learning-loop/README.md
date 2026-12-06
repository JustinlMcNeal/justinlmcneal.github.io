# KK Brain — learning loop

**Goal:** One open experiment per SKU, one lever, a baseline snapshot, a window by change type, and a nightly evaluator that records keep, revert, or inconclusive.

**Done when:** `brain_experiments` is live with admin read RLS and a unique open experiment per SKU; `mode:"evaluate"` on `brain-ebay-pulse` closes due experiments and writes a decision row; it does not call eBay; relaunch-week is one `lever = relaunch` row; a repeated failed `(sku, platform, lever, change_text)` is refused; cron `brain-experiment-eval-daily` exists, classified light, with `auto_revert` false; a dry run writes nothing.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 7, 8, 9, 10

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · revive sketch [`../01-foundation/REVIVE-CHECKLIST.md`](../01-foundation/REVIVE-CHECKLIST.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · autonomy [`../01-foundation/AUTONOMY.md`](../01-foundation/AUTONOMY.md) · scores [`../06-sku-score/README.md`](../06-sku-score/README.md) · decisions [`../05-decision-log/README.md`](../05-decision-log/README.md)

## Why

ENDGAME's Learn row is one lever at a time, a window, then keep / revert / inconclusive, without repeating a failure. Qty undo exists from plan 04. Title, price, ads, and image acts do not exist yet (plans 14 and 16). This plan stores the experiment and judges it. It does not invent those acts.

## Not this plan

- Applying title, price, ads, image, or bundle changes (plans 14, 15, 16).
- The revive checklist order and propose-end package (plan 08). This plan only reserves the columns 08 needs.
- A new edge function. Evaluate is a mode on `brain-ebay-pulse`.
- Live auto-revert. The only undoable act today is `ebay_qty_lower` in `brain-safe-act`. Calling it would be a marketplace write, and `brain_settings` (plan 09) does not exist, so the kill switch cannot be read. Fail closed.
- Ending listings. Stretching windows on CTR. CTR is unwired.
- Email or push.

## Decisions / Locked

| Topic | Decision |
|---|---|
| Promote | Plans 05 and 06 must show Status Done before phase 1 marks this plan Active. |
| One open experiment | Partial unique index on `sku` where `status` is `proposed` or `active`. Stricter than the word "active" so two levers cannot sit open. Platform does not get its own open row. |
| One lever | `lever` is a single token. Relaunch-week is the token `relaunch` plus `package jsonb` and `relaunch_week = true`. Still one row. |
| Hypothesis | Required text on every row. |
| Baseline | `baseline_snapshot_id` nullable FK to `brain_metric_snapshots`, plus `metrics_before` jsonb copied at start. |
| Windows | Image 7-10 days, default 10. Title 10-14, default 14. Price, ads, bundle, and ship/offer 14-21, default 21. The clock starts when status becomes `active`, not when it is proposed. |
| Season and supplier | No day window. Status stays `proposed`. Supplier's next action is ping Justin (REVIVE-CHECKLIST). Do not auto-start a window. |
| Stretch | Only if `metrics_before.impressions` is a number and is below the recorded floor. While impressions are null, set `stretch_reason` to `impressions_unwired` and do not add days. |
| Outcomes | `keep`, `revert`, `inconclusive` on the experiment. The decision-status map is the table below. |
| Clear harm | Single-line finance-complete profit per unit under 0 in the window. If `ctr` exists on both snapshots, also harm when ctr is under half the baseline. No ctr, no ctr harm. Clear harm records outcome `revert`. This plan does not call an undo. |
| Undo | `revert_eligible` is true only when a `brain_act_log` row for that SKU is `applied`, has `undo_of` null, and `act_type` is `ebay_qty_lower`. No other undo exists in code. The flag is stored for a later plan. |
| Auto-revert | Helper may describe a revert. The cron body is `{"mode":"evaluate","auto_revert":false}`. The function ignores `auto_revert: true` unless `brain_settings.acts_enabled` is readable and true. Missing table means no revert call. This plan never calls `brain-safe-act` or eBay. |
| Failed patterns | Refuse a new open experiment when the same `sku + platform + lever + change_text` already has `outcome = revert`. Different `change_text` is allowed. Log the refusal on the decision row, do not insert a second open experiment. |
| Empty runs | If no experiment is due, write nothing. No empty digest (USAGE.md). |
| Job class | Evaluator is **light**. |
| Columns for plan 08 | Include `revive_step int null`, `skips jsonb not null default '[]'`, `next_action text null`, `relaunch_week boolean not null default false`, `package jsonb null`, `change_text text null`, `policy_flags jsonb`. Plan 08 must not need its own migration. |
| RLS | Same pattern as `20261117_brain_act_log.sql`. |
| Profit SOT | Metrics read the same eBay views as plan 06. They do not redefine Orders-page profit. |
| Do-not-list | `proposeExperiment` refuses `ebay_do_not_list` not exactly false. |

### Decision status map for a judgment

| Outcome | `brain_decisions.status` |
|---|---|
| keep | `approved` |
| revert | `reverted` |
| inconclusive | `inconclusive` |
| refused (failed pattern or do-not-list) | `inconclusive` with `policy_flags.refused` |

## Grounded now (phase 1 re-checks)

- No `brain_experiments` in the repo.
- Undo in `brain-safe-act` restores qty only, and only for an `applied` row under 7 days when live qty still matches. This plan does not call that path.
- Impressions are absent (`20260512` view comment and `ctr-gap-note` in `brainPulseSensors.ts`).
- `brain_settings` is plan 09 and is not in migrations.
- `config.toml` has 17 function entries. Do not add one.

## Constraints

- Shared files this plan touches: `supabase/functions/brain-ebay-pulse/index.ts`, new `supabase/functions/_shared/brainExperiment.ts`, and calls into `_shared/brainLog.ts` (do not rewrite the helper's contract). It does not touch `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.
- Do not edit `brain-ebay-pulse` in parallel with another plan. 05 and 06 must be Done.
- Suggested migration `supabase/migrations/20261220_brain_experiments.sql` (confirm the prefix is free).
- Workers stop before phase 7. Phases 7-10 are Auto with owner go.

## Open owner questions

No ENDGAME open-decision row for plan 07.

| Question | Default if you shrug |
|---|---|
| Turn on qty auto-revert before plan 09's kill switch exists? | No. Record `revert` and leave Undo on the bell. |
| Stretch windows while impressions are unwired? | No. Tag `impressions_unwired`. |
| One open experiment per SKU, or per SKU and platform? | Per SKU. An eBay experiment blocks another open experiment on that SKU. |

## Parallel chats

```text
OK:   in order; migration file does not share a chat with the pulse edit
NOT:  beside any plan editing brain-ebay-pulse; flipping auto_revert on
```

## How to execute

1. Wait until plans 05 and 06 are Done. Leave **Auto-chain** off until you promote.
2. Chat slug: `Do KK brain/learning-loop phase N`.
3. Phases 1-6 write files and a read-only harm note. Phases 7-10 need owner go.
4. Close updates this README, both plan indexes, and the roadmap row.
