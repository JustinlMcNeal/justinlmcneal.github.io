# KK Brain — learning loop

**Goal:** Give every SKU a disciplined one-lever-at-a-time experiment lifecycle (`propose → active → keep / revert / inconclusive`), protected against stockout noise, finance settlement lag, mid-window profit bleed, deadlocked proposals, and repeated failures.

**Done when:** `brain_experiments` and its guard/unlock triggers and admin views (`v_brain_experiments_active`, `v_brain_experiments_history`, `v_brain_failed_patterns`) are live with admin-only read RLS and a partial unique open index per non-test SKU; pure logic passes `node scripts/brain/brain-experiment-selftest.mjs` and DB invariants pass `brain-experiments-selftest.sql`; `mode:"evaluate"` on `brain-ebay-pulse` runs isolated before Pulse sensors, catches mid-window clear harm early, honors a 48h finance settlement grace at window end, turns stockout-contaminated windows `inconclusive` (never a false `revert` ban), writes guard-valid `brain_decisions` updates, raises an actionable linked bell alert on `revert`, and writes zero rows on quiet nights; `brain-experiment-eval-daily` cron is active at 03:00 ET (`light`, `auto_revert: false`, `timeout_milliseconds := 60000`); `EVIDENCE.md` records calibration, dry-run, and end-to-end `is_test` smoke proof with zero marketplace calls.

**Status:** Done (2026-12-07)

**Auto-chain:** off

**Auto-run-gated:** on

**Gated phases:** 9, 10, 11, 12

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · revive [`../01-foundation/REVIVE-CHECKLIST.md`](../01-foundation/REVIVE-CHECKLIST.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · autonomy [`../01-foundation/AUTONOMY.md`](../01-foundation/AUTONOMY.md) · scores [`../06-sku-score/README.md`](../06-sku-score/README.md) · decisions [`../05-decision-log/README.md`](../05-decision-log/README.md) · runbook [`docs/ops/brain-learning-loop.md`](../../../ops/brain-learning-loop.md)

## Why

ENDGAME's Learn pillar is one lever at a time, a right-sized window, then `keep` / `revert` / `inconclusive` — without thrashing on low volume or repeating known losers. Plans 08 (revive), 10 (Brain page), 14 (listing acts), 15 (bundles), 16 (pricing/ads), 18 (Advisor), 21 (Amazon), 29 (images), and 39 (evals) all build on this table and module.

## What the 2026-12-07 audit fixed

| Gap in the first draft | Fix in this version |
|---|---|
| `PHASES` required `deno check`, which is not installed on this host, and put a live DB read in Phase 4 that stalled worker auto-chain. | Split pure `_shared/brainExperimentCore.ts` (erasable TS only, tested via `node scripts/brain/brain-experiment-selftest.mjs`) from `_shared/brainExperiment.ts`. Move live calibration reads into Gated Phase 9 (`brain-experiments-check.sql`), put the runbook before gated cutover so worker phases 1–8 never stall, and smoke-test live `mode:"evaluate"` in Phase 11 **before** arming the 3 AM cron in Phase 12. |
| `keep` mapped to `brain_decisions.status = 'approved'` (illegal `acted → approved` in Plan 05's guard + stuck in `v_brain_decisions_open`), while `insertDecision` rejects `dismissed` on insert and `transitionDecision` rejects `acted → acted`. | Guard- and helper-safe sequence: `keep` updates `status_note = 'experiment_kept'` + `metrics_after` while keeping `status = 'acted'`; `revert` / `inconclusive` call `transitionDecision` to `reverted` / `inconclusive`; refusals insert `proposed` (`policy_flags.refused`) then `transitionDecision` to `dismissed`. |
| `brain-ebay-pulse` ran `runAllSensors()` unconditionally before checking `mode`, so a 3 AM sensor glitch crashed `evaluate`. | `mode:"evaluate"` dispatches **before** `runAllSensors(service)`. |
| Filtering `finance_status = 'complete'` dropped 100% of organic / 0%-ad eBay orders (`v_ebay_order_profit` marks non-ad orders `'estimated_no_ad_fee'`), ignored refunds/cancels, dropped multi-variant single-SKU orders, and left `keep` vs `inconclusive` undefined. | Match `v_order_summary_plus` and Plan 06 1:1: settled = `finance_status IN ('complete', 'estimated_no_ad_fee')`, single-SKU = `COUNT(DISTINCT product_code) = 1`, exclude orders with any `line_items_raw.product_id IS NULL` line (via `orders_raw.stripe_checkout_session_id` bridge), exclude `cancelled_before_ship`, subtract post-ship `refund_amount_cents`, and compare per-day rates with a `>= 2` unit sample floor while CTR is unwired. |
| 21-day price/ads experiments bled negative profit until Day 21; Day-10 closures missed unsettled Day 8–10 eBay payouts; mid-window stockouts caused false failures. | Nightly **early-harm stop** on active rows; **48h finance settlement grace** when unsettled window orders exist and no harm is visible yet; **contamination guard** (`stockout_in_window` / `do_not_list` → `inconclusive`, never a false `revert` pattern ban). |
| Dismissing a bell proposal left `brain_experiments.status = 'proposed'` (deadlocking the SKU), and clicking bell **Undo** mid-window moved `brain_decisions` to `'reverted'` while leaving the experiment `'active'` (locking the SKU and crashing Day-21 `transitionDecision`). | Added `cancelled` status + DB trigger on `brain_decisions`: `dismissed`/`expired` auto-cancels `proposed` rows, and `acted → reverted` (owner bell Undo) immediately closes any still-`active` experiment as `reverted` and stamps `reverted_on_channel_at` (clearing `revert_pending`) with zero `brain-safe-act` edits. Evaluator also sweeps >14d stale proposals. |
| With `auto_revert: false` and no Brain page until Plan 10, a 3 AM `revert` judgment was invisible to Justin. | Non-test `outcome = 'revert'` upserts one `action` bell row (`theme = 'experiment'`, `decision_id` stamped to the experiment decision, idempotent `dedupe_key = 'experiment-revert:<decision_id>'`) so Justin sees harm immediately without nightly spam. |
| Exact `change_text` matching missed whitespace/case variants; lever names differed across Plans 08/14/15/16/29; `revert_eligible` matched any historical qty act on the SKU; no `is_test` isolation. | Normalized `change_fingerprint`, `canonicalLever` alias map, `before_patch`/`after_patch` JSONB for future channel acts, `act_log_id`-scoped 7d qty undo check, `is_test` column + SQL self-test, drift check, and rollback scripts. |
| Gated phases waited on Cursor Auto / owner go, cron omitted `timeout_milliseconds`, and `theme = 'experiment'` was untyped. | `**Auto-run-gated:** on` (Smojo runs 9–12 via local CLI); cron sets `timeout_milliseconds := 60000`; Phase 8 adds `experiment` to `PulseItem` + `THEME_LEVERS` (`experiment → learning`). |

## Not this plan

- Applying title, price, ads, image, or bundle marketplace writes (plans 14, 15, 16, 29).
- Revive checklist sequencing and propose-end package builder (plan 08 — this plan reserves all its columns and exports `windowFor`).
- A new edge function (`config.toml` stays at 17 entries; `evaluate` is a mode on `brain-ebay-pulse`).
- Live auto-revert (`brain_settings` waits on plan 09; `auto_revert` stays `false`, and this plan never calls `brain-safe-act` or eBay).
- Ending listings, stretching windows on unwired CTR, or sending email/push.

## Decisions / Locked

| Topic | Decision |
|---|---|
| Promote | Plans 05 and 06 must show Status `Done` before Phase 1 marks this plan `Active`. |
| One open per SKU | Partial unique index on `(sku) WHERE status IN ('proposed', 'active') AND NOT is_test`. Blocks concurrent levers across all platforms for real SKUs; `is_test` smoke rows never block production. |
| Statuses & moves | `proposed → active \| skipped \| cancelled`; `active → kept \| reverted \| inconclusive \| cancelled`. Terminal states are immutable via `brain_experiments_guard`. **`skipped`** = lever intentionally not tried (system auto-skip / policy block before activate — e.g. Plan 08 smart skips); **`cancelled`** = withdrawn after propose (owner dismiss, 14d expire, or stale sweep). Never reuse `skipped` for owner dismiss. |
| Proposal & manual-undo sync | DB trigger on `brain_decisions`: (i) `dismissed` moves all linked `proposed` experiments (including `season`/`supplier` holds when Justin explicitly dismisses) to `cancelled`, while `expired` (14d age timer) cancels linked `proposed` non-`season`/`supplier` rows; (ii) `acted → reverted` (owner bell Undo) immediately closes any still-`active` experiment as `reverted` (`status_note = 'owner_manual_undo'`) and stamps `reverted_on_channel_at = now()` on linked `reverted` rows so `revert_pending` clears automatically. Evaluator also sweeps >14d unactivated non-`season`/`supplier` `proposed` rows (`NOT is_test`). |
| Canonical levers & windows | `image`/`images` → `image` (7–10d, default 10); `title`/`ebay_title`/`description`/`ebay_description`/`aspects`/`ebay_aspects` → `title` (10–14d, default 14); `price`/`ebay_price`, `ads`/`ebay_ads`, `bundle`/`bundle_discount`, `ship_offer`/`best_offer` → 14–21d, default 21; `relaunch` → default 14d (`relaunch_week = true`, `package` required, still one row); `season` and `supplier` → null window, stay `proposed` (`supplier` sets `next_action = 'ping_justin'`, guard forbids `active`). Clock starts at `started_at` when status becomes `active`. |
| Stretch | Only when `metrics_before.impressions` is a number below floor (+7d up to window cap). While impressions are null, set `stretch_reason = 'impressions_unwired'` and `stretch_days = 0`. |
| Contamination guard | `proposeExperiment` resolves `products.code → product_id`, refuses `ebay_do_not_list !== false`, and sums `v_inventory_channel_sync_candidates.available_qty_nonneg` by `product_id` (view has no `code` column), refusing `<= 0` on marketplace sales levers. If `ebay_do_not_list` flips mid-window or `sellable_qty` hits `0` without clearing `keep`, close `inconclusive` (`contamination_reason = 'do_not_list_flagged'` or `'stockout_in_window'`) — never ban a stockout-starved lever as `revert`. |
| Early harm & clear harm | Settled (`finance_status IN ('complete', 'estimated_no_ad_fee')`) single-SKU (`COUNT(DISTINCT product_code) = 1`, zero unmapped `line_items_raw` lines, non-cancelled) refund-netted `profit_per_unit_cents < 0` at window close triggers `revert`. Mid-window active rows stop early (`closed_reason = 'early_harm_stop'`) when `>= 2` such settled orders have `profit < 0` or settled window net profit `<= -200` cents (or when wired `ctr_after < 0.5 * ctr_before` over `>= 200` impressions). |
| Settlement grace | At `now >= window_ends_at`, if no harm is visible yet and unsettled non-cancelled orders (`finance_status NOT IN ('complete', 'estimated_no_ad_fee')`) exist inside `[started_at, window_ends_at]`, hold closing up to `window_ends_at + 48 hours` (`settlement_grace_until`) so late eBay payouts/labels are not missed. |
| `keep` vs `inconclusive` | Exclude `cancelled_before_ship` (`refund_status = 'full'` and `COALESCE(refund_reason, 'cancelled_before_ship') = 'cancelled_before_ship'`), exclude orders with any unmapped `line_items_raw.product_id IS NULL` line (via `orders_raw` session bridge — 1:1 Plan 06 parity), and subtract post-ship `orders_raw.refund_amount_cents`. Compare per-day rates (`units_per_day`, `profit_per_unit_cents`), never raw totals. Without wired CTR, `keep` requires no harm, `window_units >= 2`, and either `units_per_day >= 1.15 * baseline_units_per_day` with `profit_per_unit_cents >= 0` or `profit_per_unit_cents` up `>= 15%` (or `+50c`) at `>= 0.85 * baseline_units_per_day`. Otherwise `inconclusive` (keep change live, do not thrash, do not ban pattern). |
| Failed patterns | Normalized `change_fingerprint = lower(trim(regexp_replace(change_text, '\s+', ' ', 'g')))`. Refuse a new proposal when `(sku, platform, canonical_lever, change_fingerprint)` has a prior non-test `outcome = 'revert'`. Different `change_fingerprint` is allowed. |
| Undo & auto-revert | `revert_eligible` is true only when the experiment's own `act_log_id` points to an `applied` `ebay_qty_lower` row under 7 days old with `undo_of` null. Cron (`schedule-brain-experiment-eval-cron.mjs`) sends `auto_revert: false` and is armed in Phase 12 only after Phase 11 live smoke passes; `autoRevertAllowed` fails closed without `brain_settings.acts_enabled === true`; Plan 07 never calls `brain-safe-act` or eBay. On non-test `revert`, upsert one `action` bell row (`theme = 'experiment'`, `decision_id` = experiment decision, `dedupe_key = 'experiment-revert:<decision_id>'`, ignoreDuplicates) so Justin can undo manually without nightly spam. |
| Future act contract | `before_patch jsonb` and `after_patch jsonb` store structured channel values (title text, price cents, ad pct, discount pct, image URLs) alongside `change_text`, plus `activateExperiment` helper for Plans 14–16, 21, and 29. |
| Snapshots & theme | `baseline_snapshot_id` / `after_snapshot_id` FK → `public.brain_metric_snapshots(id) ON DELETE SET NULL`. Phase 8 adds `experiment` to `PulseItem["theme"]` and `THEME_LEVERS` (`experiment → learning`) so typed helpers and Plan 10 stay honest. |
| Plan 08 columns | `revive_step`, `skips`, `next_action`, `relaunch_week`, `package`, `change_text`, `policy_flags` all ship in `20261220_brain_experiments.sql`, and `_shared/brainExperiment.ts` re-exports `windowFor`. Phase 8 leaves a clear post-`evaluateActiveExperiments` hook comment for Plan 08's `runRevivePass`. |
| Quiet & job class | Evaluator is **light** (runs past 70% weekly usage). Zero closures and zero stale sweeps write zero DB rows (USAGE.md). Cron uses `timeout_milliseconds := 60000`. |
| RLS & profit SOT | RLS matches `20261117_brain_act_log.sql` on table and `security_invoker` views. Profit reads `v_ebay_order_profit` (`complete` + `estimated_no_ad_fee`) + `orders_raw` refund status + unmapped-line exclusion on single-SKU (`COUNT(DISTINCT product_code) = 1`) orders, matching `v_order_summary_plus` and Plan 06; Orders page stays the fiscal SOT. |

### Decision status map (Plan 05 `brainLog` & DB guard-safe)

| Experiment event / outcome | `brain_decisions.status` | Exact helper sequence (`brainLog.ts` compliant) |
|---|---|---|
| Proposal created | `proposed` | `insertDecision` (`status = 'proposed'`), linked via `decision_id` |
| `keep` | `acted` | Keep `status = 'acted'` and update `status_note = 'experiment_kept'` + `metrics_after` directly (never `transitionDecision(..., 'acted')` on an already-`acted` row, and never `'approved'`) |
| `revert` | `reverted` | `transitionDecision(sb, id, 'reverted', 'experiment_harm_revert_needed', { metrics_after })`; emits 1 linked `experiment` bell alert; blocks Plan 16 auto-price count |
| `inconclusive` | `inconclusive` | `transitionDecision(sb, id, 'inconclusive', note, { metrics_after })`; change stays live |
| Refused (`do_not_list`, stockout, open lock, failed pattern) | `dismissed` | `insertDecision` (`status = 'proposed'`, `policy_flags.refused`) then `transitionDecision(sb, id, 'dismissed', 'refused:' + reason)`; zero experiment rows inserted |

## Constraints & Security callouts

- **Shared files touched:** `supabase/functions/brain-ebay-pulse/index.ts`, `supabase/functions/_shared/brainPulseUtils.ts` (`experiment` theme only), `supabase/functions/_shared/brainLogCore.ts` (`THEME_LEVERS.experiment` only), plus new `_shared/brainExperimentCore.ts`, `_shared/brainExperiment.ts`, `20261220_brain_experiments.sql`, `scripts/brain/brain-experiment-selftest.mjs`, `scripts/supabase/brain-experiment*`, and `docs/ops/brain-learning-loop.md`. Does **not** touch `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.
- **RLS:** Table enables RLS, revoke `PUBLIC` and `anon`, grant `authenticated` `SELECT` only behind `COALESCE(public.is_admin(), false)`, `service_role` `ALL`. Views set `security_invoker = true` and revoke `PUBLIC`/`anon`.
- **Rollout order (gated, `Auto-run-gated: on`):** schema + rolled-back SQL self-test + RLS/anon audit (9) → deploy + 401 (10) → live dry-run + `is_test` smoke (11) → schedule cron (12). Workers run Phases 1–8 first, then Smojo executes Phases 9–12 strictly sequentially (`solo`) under owner standing go (2026-12-07: internal DB/Edge/cron only; zero marketplace writes, zero spend, zero email/push, zero push to `main`).
- Do not run Phase 8 or 10 beside any plan editing `brain-ebay-pulse`.

## Parallel chats

```text
OK:   Wave 3 (Parallel A): phases 3 + 4 + 5 together (3 separate chats)
OK:   Wave 4 (Parallel B): phases 6 + 7 together (2 separate chats)
NOT:  solo phases beside anything; editing brain-ebay-pulse beside another plan; enabling auto_revert
```

## How to execute

1. Wait until plans 05 and 06 are `Done`.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 07-learning-loop"`. Smojo verifies 05+06 are `Done` and no shared-file plan is `Active`, sets `**Status:** Active`, `**Auto-chain:** on`, and `**Auto-run-gated:** on` across this README and indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/learning-loop phase N` (one phase per chat; parallel Waves 3 & 4 update `PHASES.md` atomically via `mark-phase.ps1`).
4. Phases 1–8 write docs, SQL, shared code, and offline Node self-tests; Phases 9–12 run sequentially (`solo`) using `scripts/supabase/brain-exec-sql.mjs`, `scripts/supabase/invoke-brain-pulse.mjs`, `supabase functions deploy`, and `schedule-brain-experiment-eval-cron.mjs`, recording live proofs in `EVIDENCE.md`.
5. Phase 13 sets Status `Done (YYYY-MM-DD)` and `**Auto-chain:** off` here, plus `Done (YYYY-MM-DD)` in `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`.

## Decision log note

Plan 05 is Done (2026-12-07). Any read of `brain_decisions` must filter `NOT is_test` (the views `v_brain_decisions_recent` and `v_brain_decisions_open` already do). Status values are proposed, approved, acted, reverted, inconclusive, dismissed, failed, expired. Write decisions through `_shared/brainLog.ts` (`insertDecision`), never directly.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#07-learning-loop`](../INSPIRATION.md#07-learning-loop). Sources: [`../inspiration/`](../inspiration/).


## Phase 1 findings

_Recorded 2026-12-07 by Smojo (read-only; no code, SQL, deploy, or eBay calls)._

- **Promote gate:** 05-decision-log Status = `Done (2026-12-07 ...)`; 06-sku-score Status = `Done (2026-12-07)`. All four indexes (this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, `docs/plans/roadmap.md`) show `Active`. `**Auto-chain:** on` and `**Auto-run-gated:** on` preserved.
- **`_shared/brainLogCore.ts` exports:** `STATUSES`, `DecisionStatus`, `LEGAL_MOVES`, `USAGE_CLASSES`/`UsageClass`, `isStatus`, `isUsageClass`, `canMove`, `assertMove`, `THEME_LEVERS`, `leverForTheme`, `issueKeyFromItemId`, `isTestKey`, `DecisionInsert`, `validateDecisionInsert`, `NotificationLike`, `buildProposalRow`, `VERIFY_SOURCES`, `buildActMetrics`.
- **`LEGAL_MOVES`:** proposed -> approved/dismissed/expired; approved -> acted/failed/inconclusive; acted -> reverted/inconclusive; failed -> approved/inconclusive; reverted -> approved; inconclusive/dismissed/expired terminal. So `acted -> acted` and `acted -> approved` are illegal (keep must stay `acted` + `status_note`), and `acted -> dismissed` is illegal.
- **`validateDecisionInsert`:** requires `actor`, `lever`, `usage_class` (light/heavy); a new row may only start `proposed` or `approved` (refusals must insert `proposed` then `transitionDecision` -> `dismissed`).
- **`_shared/brainLog.ts` exports:** `insertDecision` (-> `{id, created}`), `ensureDecisionForNotification`, `TransitionExtra` (`metrics_after`/`metrics_before`), `transitionDecision(sb, id, to, note, extra)` (reads status, `assertMove`, conditional update on prior status; throws on illegal or self move and on concurrent change), `recordSnapshot`.
- **`_shared/brainScore.ts` exports:** `SCORE_STALE_WARN_HOURS` 48, `SCORE_STALE_FALLBACK_HOURS` 168, `SKU_SCORE_ACTOR`, `easternScoreDate`, `shiftDateKey`, `loadSkuScoreSources`, `runSkuScore`, `loadSkuScoresForPulse` (+ types); pure logic lives in `brainScoreCore.ts`.
- **`THEME_LEVERS` today:** stock_sync->qty, multi_buy->promo, listing_health->listing, ads->ads, soft_profit->price, velocity->price, revive->relist, support->support, gates->gates. No `experiment` key yet.
- **`PulseItem["theme"]` today** (`_shared/brainPulseUtils.ts`): stock_sync, multi_buy, listing_health, ads, soft_profit, revive, velocity, support, gates, other. `experiment` not present (Phase 8 adds it).
- **Settled finance values:** `20260822_update_order_summary_landed_cpi.sql` sets `v_ebay_order_profit.finance_status` to `'complete'` (l.219/313) or `'estimated_no_ad_fee'` (l.229); `v_order_summary_plus` treats `ep.finance_status IN ('complete','estimated_no_ad_fee')` as settled (l.341). Refund fields come from `orders_raw`: `refund_status`, `refund_reason`, `refund_amount_cents`; `refund_status='full' AND COALESCE(refund_reason,'cancelled_before_ship')='cancelled_before_ship'` = pre-ship cancel; `returned` / `refunded_kept_item` subtract `refund_amount_cents`.
- **Safe-act undo limits** (`brain-safe-act/index.ts`): `ACT_TYPE = "ebay_qty_lower"`, `UNDO_ACT_TYPE = "ebay_qty_undo"`, `UNDO_WINDOW_MS = 7d`; undo only for an `applied` row under 7 days old whose live eBay qty still equals its logged after qty; logs a new row with `undo_of`; decision moves `acted -> reverted` only when every applied row is undone. v1 is lower-only. No title/price/ads/image undo exists.
- **Impressions/CTR unwired:** `brainPulseSensors.ts` `ctr-gap-note` (l.293) says no first-party CTR table exists. Stretch must use `impressions_unwired` / 0 days.
- **`brain_settings`:** not found in any `supabase/migrations/*.sql` (waits on plan 09); `autoRevertAllowed` must fail closed.
- **`brain-ebay-pulse/index.ts`:** `type Mode = "preview" | "send" | "store" | "score"` (l.37); `mode === "score"` branches at l.311 before `items = await runAllSensors(service)` at l.328, so `evaluate` slots in the same pre-sensor spot.
- **`supabase/config.toml`:** 17 `[functions.*]` entries (stays 17).
- **Migration prefix:** `20261220` is free (latest: `20261219_brain_sku_scores.sql`).

## Phase 9 calibration (2026-12-07)

- Migration `20261220_brain_experiments.sql` applied live; self-test `brain_experiments_selftest_passed` (rolled back); `RLS_AUDIT_PASSED`.
- **30d negative-profit settled single-SKU eBay orders:** 2 (1 SKU, KK-0017, netted −539¢). Early-harm stop is rare at current volume, so it should rarely fire on noise.
- **7d unsettled finance lag:** 0 orders — the 48h settlement grace is expected to trigger rarely. Details in [`EVIDENCE.md`](EVIDENCE.md).
