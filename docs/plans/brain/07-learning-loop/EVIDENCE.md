# KK Brain learning loop — evidence

## Phase 9 — Apply migration, SQL self-test & calibration (2026-12-07)

Run by Smojo on DESKTOP-OBNQ0IS via `node scripts/supabase/brain-exec-sql.mjs` (no `supabase db push`, no deploy, no cron, zero marketplace calls).

- **Migration:** `--file supabase/migrations/20261220_brain_experiments.sql` → `APPLIED: supabase/migrations/20261220_brain_experiments.sql (rows=0)`.
- **SQL self-test:** `--file scripts/supabase/brain-experiments-selftest.sql --expect-error brain_experiments_selftest_passed` → `PASS: ... rolled back with expected message: brain_experiments_selftest_passed` (no persistent rows).
- **RLS audit:** `--audit-rls brain_experiments --views v_brain_experiments_active,v_brain_experiments_history,v_brain_failed_patterns` → RLS enabled; policies `brain_experiments_admin_select(SELECT)`, `brain_experiments_service_role_all(ALL)`; all 3 views `security_invoker=true`; anon/PUBLIC denied, authenticated SELECT-only; non-admin JWT SELECT = 0 rows on table + 3 views; REST anon probe HTTP 401 on all 4 → **`RLS_AUDIT_PASSED`**.
- **Calibration** (`--file scripts/supabase/brain-experiments-check.sql --split`, 7 statements):
  - check 1 — 30d negative-profit settled single-SKU eBay orders: **2 orders on 1 SKU** (KK-0017: 2 units, netted −539¢, worst order −444¢, last sold 2026-12-05).
  - check 2 — 7d unsettled finance lag: **0 orders** (empty result).
  - check 3 overdue active: 0 · check 4 stale proposed: 0 · check 5 open on do-not-list: 0 · check 6 unlinked/dangling/mismatched decisions: 0/0/0 · check 7 pending manual reverts: none.


## Phase 10 — Deploy `brain-ebay-pulse` (2026-12-07, Smojo)

- Pre-deploy rollback reference: `brain-ebay-pulse` ACTIVE version **6** (updated 2026-12-07 19:06:16 UTC); repo HEAD `66ce1c3557886ed5647d955d3a09d4b573fbb604` (working tree has uncommitted plan/function edits).
- `supabase/config.toml` `[functions.*]` count: **17** (unchanged, no new function).
- Deployed: `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` → "Deployed Functions on project yxdzvzscufkvewecvagq: brain-ebay-pulse". New ACTIVE version **7** (2026-12-07 19:36:50 UTC). Bundle includes `_shared/brainExperiment.ts` + `_shared/brainExperimentCore.ts`. (Harmless CLI WARN: static_files path `pages/admin/amazon.html` not read.)
- Auth check: `node scripts/supabase/invoke-brain-pulse.mjs --unauth-check` → `PASS: unauthenticated POST brain-ebay-pulse -> 401`.
- No `functions download`, no cron scheduled, no eBay / `brain-safe-act` calls, `auto_revert` not enabled, no secrets printed.


## Phase 11 — Live evaluate & `is_test` smoke (2026-12-07, Smojo)

Run on DESKTOP-OBNQ0IS against deployed `brain-ebay-pulse` v7 via `invoke-brain-pulse.mjs` + `brain-exec-sql.mjs`. Zero eBay calls, zero `brain-safe-act` calls, no cron armed, no secrets printed.

Baseline counts before any call: decisions 40, decision_events 70, snapshots 2, notifications 39, experiments 0.

1. **Dry run** — `--mode evaluate --dry-run` → HTTP 200, `ok:true, dry_run:true, evaluated:0, writes:0, bells:0, auto_revert_executed:false`. Counts unchanged (40/70/2/39/0).
2. **Live empty queue** — body `{"mode":"evaluate","auto_revert":false}` → HTTP 200, `evaluated:0, writes:0, bells:0`, `stale_sweep {stale:0,cancelled:0,decisions_expired:0}`, `auto_revert_allowed:false`. Counts unchanged (40/70/2/39/0) → **0 decisions, 0 snapshots, 0 bell rows written**.
3. **`is_test` lifecycle smoke** (`scripts/supabase/brain-experiments-smoke-p11.sql`):
   - Decision `310d3585-8258-4e9a-a6c8-9ac7d1742439` (`is_test=true`, KK-0017, lever price) moved `proposed → approved → acted` through `brain_decisions_guard`; experiment `40ccfb0d-6de7-422b-b73f-c1942b8bd6a2` (`is_test=true`, `active`, started now−22d, `window_ends_at` now−1d, baseline 0.5 u/d @ 300¢/u).
   - Before evaluate: unique open SKU index ignores `is_test` — a real `proposed` KK-0017 row inserted fine inside a rolled-back block (`smoke-p11-unique.sql` → `PASS ... p11_unique_index_ignores_is_test`); real experiment rows stay 0.
   - Evaluate `{"mode":"evaluate","include_test":true,"auto_revert":false}` → HTTP 200, `evaluated:1, closed:1, reverted:1, writes:4, errors:[]`, `auto_revert_executed:false`.
   - Result: experiment `reverted` / outcome `revert` / `closed_reason window_harm` / `harm_reason negative_profit_per_unit` / `closed_at` stamped; `after_snapshot_id` → snapshot `f230f2a0-...` (`window_label experiment_after`, source `experiment_eval`); decision `acted → reverted` (guard-valid, event row written, `metrics_after` set, note `experiment_harm_revert_needed`). Decision events: null→proposed→approved→acted→reverted.
   - **Linked bell:** evaluator skips the bell for `is_test` rows by design (`outcome==='revert' && !isTest`; `brain_notifications` has no `is_test` column, so a test bell would hit Justin's real bell). Proof by rolled-back probe (`smoke-p11-bell.sql`): the exact `upsertRevertBell` row shape (`theme experiment`, `severity action`, `decision_id` = test decision, `dedupe_key experiment-revert:310d3585-...`) inserts, is linked, and a 2nd upsert is a no-op → `PASS ... p11_linked_bell_probe_passed`. Notifications stay 39.
   - View exclusion after close: `v_brain_experiments_active` 0, `v_brain_experiments_history` 0, `v_brain_failed_patterns` (KK-0017) 0, `v_brain_decisions_open` 0, `v_brain_decisions_recent` 0 for the test ids.
   - Closed `is_test=true` audit rows kept (no DELETE). Final: real experiment rows 0, test rows 1.
4. **Drift** — `brain-experiments-check.sql --split`: check 3 overdue 0 · check 4 stale 0 (held 0) · check 5 do-not-list 0 · check 6 unlinked/dangling/mismatched 0/0/0 · check 7 pending manual reverts none · check 2 unsettled lag none. **All drift counts 0.** (Check 1 calibration unchanged: KK-0017 2 negative orders, −539¢ — business signal, not drift.)

## Phase 12 — evaluator cron armed (2026-12-07, Smojo)

- `node scripts/supabase/schedule-brain-experiment-eval-cron.mjs --print`: secret shown as `<CRON_SECRET redacted>`; body `{"mode":"evaluate","auto_revert":false}`; `timeout_milliseconds := 60000`; ET hour `= 3` guard present.
- Applied `node scripts/supabase/schedule-brain-experiment-eval-cron.mjs` -> `APPLIED ... (rows=0)` (generated SQL temp file removed; no secret printed).
- Verified via `brain-exec-sql.mjs --query` on `cron.job`:

| jobid | jobname | schedule | active | auto_revert_false | timeout_60s | et3_guard |
|---|---|---|---|---|---|---|
| 111 | brain-experiment-eval-daily | 0 7,8 * * * | true | true | true | true |

- Zero eBay / `brain-safe-act` calls; `auto_revert` stays false.

## Phase 13 — plan close (2026-12-07, Smojo)
- Phases 1–12 Done in PHASES.md; EVIDENCE.md (phases 9–12) and docs/ops/brain-learning-loop.md present.
- Live cron.job: brain-experiment-eval-daily active, schedule 0 7,8 * * *, command has "auto_revert":false (no true), timeout_milliseconds := 60000.
- Plan 08 columns live on brain_experiments: revive_step, skips, next_action, relaunch_week, package, change_text, policy_flags; windowFor re-exported from _shared/brainExperiment.ts.
- brain-experiments-check.sql --split drift: overdue 0, stale 0, do-not-list 0, unlinked/dangling/mismatched 0/0/0, pending manual reverts 0 (check 1 calibration: KK-0017 2 negative single-SKU orders, -539c netted).
- Status Done (2026-12-07) in README + 3 indexes; Auto-chain off. No deploy, migration, cron change, eBay call, or push.
