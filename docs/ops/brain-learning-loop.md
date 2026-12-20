# Brain learning loop: ops runbook

Plan: [`docs/plans/brain/07-learning-loop`](../plans/brain/07-learning-loop/README.md) · decisions: [`brain-decision-log.md`](brain-decision-log.md) · scores: [`brain-sku-score.md`](brain-sku-score.md) · do-not-list: [`DO-NOT-LIST.md`](../plans/brain/01-foundation/DO-NOT-LIST.md) · usage: [`USAGE.md`](../plans/brain/01-foundation/USAGE.md) · autonomy: [`AUTONOMY.md`](../plans/brain/01-foundation/AUTONOMY.md)

The learning loop gives every SKU a one-lever-at-a-time experiment: `propose → active → keep / revert / inconclusive`. It judges each change on settled, refund-netted, per-day profit and unit rates, stops clear harm early, waits for late eBay payouts, and refuses to repeat known losers.

**It never touches a marketplace.** Plan 07 makes zero eBay / Amazon / TikTok API calls and never calls `brain-safe-act`. A `revert` verdict is a judgment plus a bell alert for Justin. Nothing is undone on the channel automatically. Marketplace auto-undo is **not live** (see [Why auto_revert stays false](#why-auto_revert-stays-false)).

## Moving parts

| Piece | Path | Role |
|---|---|---|
| Schema, guard, unlock trigger, views | `supabase/migrations/20261220_brain_experiments.sql` | `brain_experiments`, `brain_experiments_guard` (BEFORE INSERT/UPDATE), `brain_decisions_experiment_unlock` (AFTER UPDATE OF status on `brain_decisions`), views `v_brain_experiments_active`, `v_brain_experiments_history`, `v_brain_failed_patterns` (all `security_invoker`, all `NOT is_test`). Applied in gated Phase 9 via `brain-exec-sql.mjs` (never `supabase db push`). |
| Pure rules core | `supabase/functions/_shared/brainExperimentCore.ts` | `canonicalLever`, `windowFor`, `normalizeChangeFingerprint`, `canMoveExperiment`, `eligibleOrders`, `netProfitCents`, `computeStretch`, `checkEarlyHarm`, `checkSettlementGrace`, `judgeExperiment`. Zero imports, zero I/O; Node 24 runs it directly. |
| DB helper | `supabase/functions/_shared/brainExperiment.ts` (Phase 6) | `proposeExperiment`, `activateExperiment`, `cancelStaleProposals`, `autoRevertAllowed`, `evaluateActiveExperiments`; re-exports `windowFor` for Plan 08. |
| Entry point | `brain-ebay-pulse` with `{"mode":"evaluate"}` (Phase 8) | Branches **before** `runAllSensors`, so a sensor failure can never block evaluation and no sensor queries run at 3 AM. Same auth as `store` / `score` (cron secret or admin JWT). Options: `dry_run: true` (zero writes), `include_test: true` (also evaluate `is_test` rows), `auto_revert` (clamped to false, see below). No new Edge Function; `config.toml` stays at 17. |
| Cron template + scheduler | `scripts/supabase/brain-experiment-eval-cron.sql` + `schedule-brain-experiment-eval-cron.mjs` | `brain-experiment-eval-daily`, 3:00 AM ET, `{"mode":"evaluate","auto_revert":false}`, `timeout_milliseconds := 60000`. Armed only in gated Phase 12. |
| Tests / checks / rollback | `scripts/brain/brain-experiment-selftest.mjs`, `scripts/supabase/brain-experiments-selftest.sql`, `brain-experiments-check.sql`, `brain-experiments-rollback.sql` | See [How to run things](#how-to-run-things). |

## One open experiment per SKU

- At most **one** `proposed` or `active` real experiment per SKU, across **all** platforms. Enforced by the partial unique index `brain_experiments_one_open_per_sku_uidx` on `(sku) WHERE status IN ('proposed','active') AND NOT is_test`. A second open row fails with `unique_violation`.
- Why: one lever at a time is the only way to know which change moved the numbers. Two levers on one SKU make every verdict ambiguous.
- `is_test = true` rows (smoke tests) never block a real row and are hidden from every view and from the drift checks.
- To try a new lever, the current one must close first (`kept` / `reverted` / `inconclusive` / `skipped` / `cancelled`).

## Matching proposal (plan 45)

A confirmed change in `brain-safe-act` (listing text, price, ads, Best Offer, bundle discount, image) uses one rule, `matchOpenExperiments` in `_shared/brainExperimentCore.ts`:

| Open real rows on the SKU | Result |
|---|---|
| None | Proceed; a new experiment is proposed and activated after the write. |
| Exactly one, `proposed`, same canonical lever | Proceed; after a successful write that proposed row is activated (`proposeOrMatchExperiment` re-reads it first). No second row. |
| One `proposed` with a different lever | Refuse (`open_experiment`). |
| Any `active` row | Refuse. |

- Bundle discount checks every member SKU; the matched row activated is the one on the bundle's experiment SKU.
- Image confirm also checks non-image levers, so an active price or title test refuses an image change.
- Canonical levers: `ebay_price` -> price, `ebay_ads` -> ads, `best_offer` -> ship_offer, `bundle_discount` -> bundle, title/description/aspects -> title.

## Experiments tab (plan 45)

`js/admin/brain/experiments.js` (read-only) shows three lists: **Active** (Eastern `days_in` / `days_left`), **Waiting proposals** (oldest first by Eastern `proposal_age_days`; amber at 14+ days, when the stale-proposal unlock is near), and **Recent results** (last 30 kept / reverted / inconclusive from `v_brain_experiments_history` with `closed_reason` in plain words, e.g. `sample_below_floor`, `window_keep_from_zero_baseline`).

## Statuses and moves

| From | Legal to | Notes |
|---|---|---|
| (insert) | `proposed`, `active`, `skipped` | |
| `proposed` | `active`, `skipped`, `cancelled` | |
| `active` | `kept`, `reverted`, `inconclusive`, `cancelled` | `active` requires `started_at` and `window_ends_at`. |
| `kept`, `reverted`, `inconclusive`, `skipped`, `cancelled` | none (terminal) | Identity, lifecycle, and window are frozen. Only bookkeeping (`reverted_on_channel_at`, `revert_eligible`, `metrics_after`, `after_snapshot_id`, `status_note`, `next_action`, `policy_flags`) may change. |

- **`skipped`** = lever intentionally not tried (system auto-skip or policy block before activate, e.g. Plan 08 smart skips). **`cancelled`** = withdrawn after propose (owner dismiss, 14d expire, stale sweep). Never use `skipped` for an owner dismiss.
- The guard pairs status with outcome: `kept = keep`, `reverted = revert`, `inconclusive = inconclusive`; every other status has `outcome` null. It stamps `closed_at` on entering a terminal status and `updated_at` on every write.

### Decision status map (Plan 05, guard-safe)

Every real experiment links one `brain_decisions` row via `decision_id`. `brainLogCore.ts` forbids `acted → acted`, `acted → approved`, `acted → dismissed`, and inserting a decision as `dismissed`, so:

| Experiment result | Decision |
|---|---|
| `keep` | Stays `acted`; set `status_note = 'experiment_kept'` + `metrics_after` directly (no `transitionDecision`). |
| `revert` | `transitionDecision` → `reverted` with an `experiment_*` status note (e.g. `experiment_harm_revert_needed`). |
| `inconclusive` | `transitionDecision` → `inconclusive`. |
| Refused proposal | `insertDecision` as `proposed` with `policy_flags.refused`, then `transitionDecision` → `dismissed` (`refused:<reason>`). Zero experiment rows are inserted. |

If the decision is already in the target status, the helper only updates `status_note` / `metrics_after` (no self-move). The experiment row is always closed **first**, then the decision.

## Canonical levers and windows

`canonicalLever()` maps every plan's lever token (case, space, and dash tolerant) to one canonical lever. The window clock starts at `started_at` when the row becomes `active`.

| Canonical lever | Aliases (Plans 07/08/14/15/16/29) | Window (days) | Default |
|---|---|---|---|
| `image` | `image`, `images` | 7–10 | 10 |
| `title` | `title`, `ebay_title`, `description`, `ebay_description`, `aspects`, `ebay_aspects` | 10–14 | 14 |
| `price` | `price`, `ebay_price` | 14–21 | 21 |
| `ads` | `ads`, `ebay_ads` | 14–21 | 21 |
| `bundle` | `bundle`, `bundle_discount` | 14–21 | 21 |
| `ship_offer` | `ship_offer`, `best_offer` | 14–21 | 21 |
| `relaunch` | `relaunch` | 14 | 14 |
| `season` | `season` | none | stays `proposed` (guard forbids `active`) |
| `supplier` | `supplier` | none | stays `proposed`, guard sets `next_action = 'ping_justin'` |

Unknown tokens return `null` and are refused. Plan 08 imports `windowFor` from `brainExperiment.ts` instead of hard-coding days.

### Stretch

Stretch only applies when `metrics_before.impressions` is a real number below the floor: +7 days, capped at the window max. Impressions and CTR are **unwired today** (no first-party CTR table; see `ctr-gap-note` in `brainPulseSensors.ts`), so every row gets `stretch_reason = 'impressions_unwired'` and `stretch_days = 0`. Never stretch on unwired data.

## Relaunch is one row with a package

A `relaunch` (Plan 08 revive week) is a **single** experiment row, not one row per changed field. The guard requires `relaunch_week = true` and a non-null `package` (JSON listing every change in the bundle) while the row is `proposed` or `active`. The verdict applies to the whole package.

## How a verdict is computed

### Which orders count (Plan 06 and `v_order_summary_plus` parity)

An eBay order counts toward an experiment only when **all** of these hold:

1. **Settled:** `v_ebay_order_profit.finance_status IN ('complete', 'estimated_no_ad_fee')`. Organic 0%-ad orders never get an ad-fee row and settle as `estimated_no_ad_fee`; dropping them would drop every non-promoted sale.
2. **Single-SKU:** `COUNT(DISTINCT product_code) = 1` and that code is the experiment SKU. Multi-qty and multi-variant orders of the same SKU still count.
3. **Fully mapped:** zero `line_items_raw` lines with `product_id IS NULL`, joined through the `orders_raw.stripe_checkout_session_id` bridge.
4. **Not cancelled before ship:** excludes `refund_status = 'full' AND COALESCE(refund_reason, 'cancelled_before_ship') = 'cancelled_before_ship'`.
5. **Inside the window:** ordered within `[started_at, min(now, window_ends_at)]`.

**Refund netting:** order profit = `ebay_net_profit_cents` minus post-ship `orders_raw.refund_amount_cents` (returns, refunded-kept-item). Pre-ship cancels are already excluded, so they are never double-counted.

### Rate-normalized metrics

Compare **per-day rates**, never raw totals, because windows differ in length:

- `units_per_day` = settled window units ÷ window days (elapsed days while mid-window).
- `profit_per_unit_cents` = refund-netted settled profit ÷ settled units (null with 0 units).
- Baseline: `baseline_units_per_day` and `baseline_profit_per_unit_cents` from `metrics_before` / `brain_sku_scores`.

### keep / revert / inconclusive

| Verdict | Rule (CTR unwired) |
|---|---|
| **revert** | Clear harm (see early-harm thresholds), or at window close `profit_per_unit_cents < 0`. |
| **keep** | No harm, `window_units >= 2`, and either (a) `units_per_day >= 1.15 × baseline` with `profit_per_unit_cents >= 0`, or (b) `profit_per_unit_cents` up `>= 15%` **or** `>= +50¢` vs baseline while `units_per_day >= 0.85 × baseline` (and still `>= 0`). |
| **inconclusive** | Everything else (`closed_reason` `sample_below_floor` when under 2 units, else `no_clear_signal`). The change stays live, the SKU unlocks, and the pattern is **not** banned. Do not thrash. |

When CTR is wired later, a CTR lift of `>= 1.15×` over `>= 200` impressions (with non-negative unit profit) also counts as `keep`.

## Mid-window early-harm stop

Every night, each `active` row is checked before its window ends. It closes `revert` early with `closed_reason = 'early_harm_stop'` when, on settled eligible refund-netted orders since `started_at`:

- `>= 2` orders have profit `< 0` (`harm_reason = 'losing_orders'`), or
- settled window net profit `<= -200` cents (`'window_net_loss'`), or
- (once wired) `ctr_after < 0.5 × ctr_before` over `>= 200` impressions (`'ctr_drop'`).

This stops a 21-day price or ads test from bleeding money until Day 21.

## 48h finance settlement grace

eBay payouts and labels settle late. At `now >= window_ends_at`, if no harm is visible yet **and** unsettled eligible orders (`finance_status NOT IN ('complete','estimated_no_ad_fee')`) exist inside `[started_at, window_ends_at]`, the row stays `active` with `closed_reason` hold `settlement_grace` and `settlement_grace_until = window_ends_at + 48h`. After 48h it closes on whatever has settled. Harm skips the grace. `brain-experiments-check.sql` check 2 sizes the real 7-day lag.

## Contamination protection (stockout / do-not-list)

A test starved of stock, or pulled by the do-not-list, did not fail on its merits. So:

- **At propose:** `proposeExperiment` resolves `products.code → products.id`, refuses unless `ebay_do_not_list === false` (fail closed: `true` or `null` both refuse), and for marketplace sales levers sums `v_inventory_channel_sync_candidates.available_qty_nonneg` **by `product_id`** (the view has no `code` column) and refuses `<= 0`.
- **Mid-window:** if `ebay_do_not_list` flips (`contamination_reason = 'do_not_list_flagged'`) or sellable qty hits 0 (`'stockout_in_window'`), the row closes `inconclusive` with `closed_reason = 'contaminated'`, unless `keep` is already clearly met at window end. A contaminated window **never** becomes `revert`, so it never bans a pattern.
- Hard rule stays: never relist or optimize onto eBay anything flagged `ebay_do_not_list` ([`DO-NOT-LIST.md`](../plans/brain/01-foundation/DO-NOT-LIST.md)), and backorder / hack-order SKUs are KK-site only.

## Failed-pattern refusal

- `change_fingerprint = lower(trim(regexp_replace(change_text, '\s+', ' ', 'g')))`, set by the guard on every write (`normalizeChangeFingerprint` matches it in TS). Whitespace and case variants collapse to one key.
- A new proposal is refused when `(sku, platform, canonical lever, change_fingerprint)` already has a prior non-test `outcome = 'revert'` (index `brain_experiments_failed_pattern_idx`, view `v_brain_failed_patterns`). A **different** fingerprint on the same lever is allowed.
- Only `revert` bans. `inconclusive` and contaminated closes never do.

## Stale-proposal unlock

A proposal must never deadlock a SKU:

1. **Decision trigger** (`brain_decisions_experiment_unlock`):
   - decision → `dismissed` (Justin dismisses the bell proposal): all linked `proposed` rows → `cancelled` (`decision_dismissed`), including `season` / `supplier` holds.
   - decision → `expired` (14d age timer): linked `proposed` non-`season` / `supplier` rows → `cancelled` (`decision_expired`).
   - decision `acted → reverted` from **owner bell Undo** (status note not `experiment_*`): any still-`active` linked row closes `reverted` (`status_note = 'owner_manual_undo'`), and `reverted_on_channel_at = now()` is stamped on linked reverted rows, so `revert_pending` clears with zero `brain-safe-act` edits. The evaluator's own `experiment_*` revert is skipped, so `revert_pending` stays true until something is actually undone.
   - The trigger never raises. A fault logs a `WARNING` and the decision move still succeeds.
2. **14d sweep:** `cancelStaleProposals` (runs in `mode:"evaluate"` when not `dry_run`) cancels `NOT is_test` non-`season` / `supplier` rows still `proposed` after 14 days.

## Revert bell alert

With `auto_revert` off and no Brain page until Plan 10, a 3 AM `revert` would be invisible. So each non-test `revert` upserts **one** `action` bell row in `brain_notifications`:

- `theme = 'experiment'` (Phase 8 adds it to `PulseItem["theme"]` and maps `THEME_LEVERS.experiment = 'learning'`),
- `decision_id` = the experiment's decision (so bell Undo moves the right decision),
- `dedupe_key = 'experiment-revert:<decision_id>'` with ignoreDuplicates, so reruns never spam.

Justin undoes the change by hand (or via bell Undo where a safe-act undo exists). `v_brain_experiments_history.revert_pending` (= `reverted` and `reverted_on_channel_at IS NULL`) and check 7 list what still waits on him. Quiet nights write **zero** rows: no empty digest, no bell.

## Why auto_revert stays false

- The cron always sends `"auto_revert": false`. `brain-ebay-pulse` clamps it to false unless the body says `true` **and** `autoRevertAllowed()` passes, and even then Plan 07 executes zero marketplace or `brain-safe-act` calls (`auto_revert_executed: false`).
- `autoRevertAllowed()` fails closed: it needs `brain_settings.acts_enabled === true`, and `brain_settings` does not exist until Plan 09.
- The only safe-act undo that exists is `ebay_qty_lower` → `ebay_qty_undo` (7-day window, live qty must still match). There is no title, price, ads, image, or bundle undo. `revert_eligible` is true only when the experiment's own `act_log_id` points to an `applied` `ebay_qty_lower` row under 7 days old with `undo_of` null.
- Live auto-revert ships only in a later, owner-approved plan (Plan 09+). Until then every revert is manual.

## Future act contract

Plans 14–16, 21, and 29 call `activateExperiment` after a channel write. It stores `metrics_before` + an `experiment_before` snapshot (`baseline_snapshot_id`), the `act_log_id`, and `before_patch` / `after_patch` JSON (title text, price cents, ad pct, discount pct, image URLs) next to `change_text`, then flips `proposed → active`. The evaluator writes an `experiment_after` snapshot (`after_snapshot_id`) on close.

## Usage class and schedule

- Job class **light** (keeps running past ~70% weekly usage per `USAGE.md`).
- `brain-experiment-eval-daily`: pg_cron `0 7,8 * * *` UTC with a guard that only fires in the 3 AM America/New_York hour (one call per day across DST). 1h after SKU scores (2 AM ET), 4h before Pulse (7 AM ET). `timeout_milliseconds := 60000` so a cold start never false-times-out.
- Armed only in gated Phase 12, after Phase 10 deploy and the Phase 11 live dry-run + `is_test` smoke pass.

## How to run things

Run everything from the repo root on Justin's PC. SQL goes through `node scripts/supabase/brain-exec-sql.mjs`, **never** `supabase db push`. Never print `.env` or secrets.

| Task | Command | Pass |
|---|---|---|
| Node self-test (pure core, no network/DB) | `node scripts/brain/brain-experiment-selftest.mjs` | exit 0 |
| Apply schema (gated Phase 9) | `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20261220_brain_experiments.sql` | no error |
| SQL self-test (rolled back) | `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-experiments-selftest.sql --expect-error brain_experiments_selftest_passed` | `PASS ... brain_experiments_selftest_passed`; any `brain_experiments_selftest_FAILED:` is a fail |
| RLS audit (RLS, `security_invoker`, non-admin zero rows, live `anon` HTTP denial) | `node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_experiments --views v_brain_experiments_active,v_brain_experiments_history,v_brain_failed_patterns` | `RLS_AUDIT_PASSED` |
| Drift / calibration check (SELECT only) | `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-experiments-check.sql --split` | checks 3–6 all `0`; 1, 2, 7 informational |
| Preview cron SQL (secret redacted, applies nothing) | `node scripts/supabase/schedule-brain-experiment-eval-cron.mjs --print` | shows `auto_revert":false`, `timeout_milliseconds := 60000` |
| Arm cron (gated Phase 12 only) | `node scripts/supabase/schedule-brain-experiment-eval-cron.mjs` | job row listed, `active = true` |
| Dry-run evaluate (after Phase 10 deploy) | `node scripts/supabase/invoke-brain-pulse.mjs --mode evaluate --dry-run` | 0 writes |
| Rollback (owner request only) | `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-experiments-rollback.sql` | see below |

### Drift checks (`brain-experiments-check.sql`)

| Check | Expected | Meaning |
|---|---|---|
| 1 `negative_profit_single_sku_30d` | informational | Settled single-SKU refund-netted losing orders per SKU (calibrates harm thresholds). |
| 2 `unsettled_finance_lag_7d` | informational | Unsettled orders by status and age (sizes the 48h grace). |
| 3 `overdue_active` | 0 | Active rows >48h past window end and past grace: evaluator is not running. |
| 4 `stale_proposed` | 0 | Non-season/supplier proposals >14d: sweep is not running. |
| 5 `open_on_do_not_list` | 0 | Open row on a SKU not explicitly `ebay_do_not_list = false` (or with no product). Close it by hand. |
| 6 `unlinked_decisions` | 0 / 0 | Real experiments missing a decision, or decision status off the map above. |
| 7 `pending_manual_reverts` | informational | Reverts still waiting on Justin to undo on the channel. |

### Rollback

`scripts/supabase/brain-experiments-rollback.sql` runs in one transaction and is idempotent: unschedules `brain-experiment-eval-daily`, drops the three views, the unlock trigger + function on `brain_decisions`, then `brain_experiments` and the guard function. **All experiment rows are lost.** `brain_decisions`, their events, and `theme = 'experiment'` bell rows stay (audit trail). Run only on Justin's request, or by Smojo in gated Phases 9–12 when the schema/cron is half-applied and unusable. Pause downstream readers (Plans 08, 10, 14–16, 18, 21, 29, 39) first. To revert the code, redeploy the previous `brain-ebay-pulse` version recorded in `EVIDENCE.md` (Phase 10).

## Troubleshooting

- **SKU stuck "open":** check `v_brain_experiments_active`. A `proposed` row clears when its decision is dismissed/expired or after the 14d sweep; an `active` row closes at window end (+48h grace max) or immediately on bell Undo.
- **Guard error `illegal status move` / `terminal and immutable`:** the caller tried a move outside the table above. Fix the caller; never disable the trigger.
- **Revert alert in the bell:** the change is still live on the channel. Undo it by hand, then the owner Undo (or a later channel-undo stamp) clears `revert_pending`.
- **No rows written on a night:** expected when nothing is due. No empty digest is sent.

## Data-based experiment stops (plan 67)

Plan 45 review rows with rules_version = 2 stop on data, not fixed windows. Steps, targets, cap, start gate, comparison group, keep bar, neutral table, result lines, and rollback: [experiment-data-stops.md](experiment-data-stops.md).

## Family listing learning (plan 64)

Plan 45 closes feed family learning: a plan 67 target_keep writes a family pattern, a revert writes a family refusal, and a family-watch harm revert demotes the pattern. See [family-listing-learning.md](family-listing-learning.md).
