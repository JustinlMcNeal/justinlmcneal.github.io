# KK Brain decision log — evidence

Recorded 2026-12-07 by Cursor Auto under the standing go in the plan README. Project `yxdzvzscufkvewecvagq`.

## Phase 11 — schema, triggers, self-test

- Precheck (read-only): none of the new tables or `decision_id` columns existed; `is_admin()` present; 37 bell rows, 15 act rows (8 not `previewed`).
- Applied `20261208_brain_decisions` then `20261209_brain_decisions_triggers` via the Supabase MCP.
- Self-test (`scripts/supabase/brain-decisions-selftest.sql`) ended with the exact rollback message `brain_decisions_selftest_passed`. Afterwards `brain_decisions` and `brain_decision_events` held 0 rows (nothing leaked).
- Post-apply checks: RLS on for all 3 tables; `anon` can SELECT none of the 3 tables or 2 views; `authenticated` has no INSERT/UPDATE/DELETE on the 3 tables; all 4 triggers present (`brain_decisions_guard`, `brain_decisions_write_event`, `brain_notifications_link_decision`, `brain_notifications_owner_move`); `brain_expire_open_decisions` executable by `service_role` only (anon false, authenticated false).
- Supabase security advisor: no finding mentions any new table, view or function.

## Phase 12 — backfill and reconcile

- Applied `20261210_brain_decisions_backfill`. Result: 37 bell rows, 37 decisions, 0 bell rows without `decision_id`, 0 non-preview act rows without `decision_id`, 0 decisions without a bell link.
- **Bug found and fixed in the backfill rules.** Live undo semantics are: the lowered row flips to `undone` and the undo is its own `applied` row with `undo_of` set. The first backfill counted undo rows as lowers, so the smoke decision came out `acted` instead of `reverted`. Fixed by a reconcile update (through the guard, so events were written) and by correcting `has_applied` / `all_undone` in the migration file (a lower is `applied` with `undo_of IS NULL`, or `undone`). The backfill only touches bell rows with `decision_id` null, so a re-run adds nothing.
- Reconcile (read-only comparison with the eBay cache, then guarded updates):
  - Smoke decision (`2026-12-07-smoke:stock-over-live-KK-0002`, `is_test`): `acted` -> `reverted`. The failed row `f034e9c2-…` landed; the lower `ff20188c-…` is `undone` and the undo `3ada19d4-…` is `applied`. Plan deviation: the plan said `inconclusive`, but `reverted -> inconclusive` is not a legal move and `reverted` is the true state.
  - Two decisions whose act rows were logged `failed` with `no_op` before the 2026-12-07 safe-act fix (rows `6f2ac327` KK-0002-YELLOW, `960ddc85` KK-0006-BLACK, `e9f6dcee` KK-0002-GREEN) -> `inconclusive`. The cache shows eBay 0 = sellable 0 for all three, so the lowers landed; they cannot be called `acted` without a read taken at the time.
  - `needs_reconcile` was cleared on all three and stamped `reconciled: 2026-12-07`.
- Backfill shape before reconcile: 20 `proposed`, 12 `approved` (bell Act link clicked, no act rows), 2 real `acted` (KK-0010-22CM, KK-0059-LIGHTB) plus 1 test `acted`, 2 `failed`. After reconcile: the test row is `reverted` and the 2 `failed` are `inconclusive`. Two bell rows had `dismissed_at`, but both had failed act rows, so they follow the act path (`dismissed` is terminal and could not follow a failed act).
- Re-run safety: the backfill's `WHERE decision_id IS NULL` filter and `ON CONFLICT (dedupe_key) DO NOTHING` mean a second run is a no-op (every bell row already has a decision).

## Phase 13 — deploy

- Rollback copies of the previously deployed `brain-safe-act` and `brain-ebay-pulse` were read with `get_edge_function` before deploying (the 12-07 `landedAfterError` fix may not be committed, so git HEAD is not a safe revert target). A revert is one redeploy of that saved code.
- `supabase functions deploy brain-safe-act` and `brain-ebay-pulse` with `--no-verify-jwt`.
- Unauthenticated POST: `brain-safe-act` -> 401, `brain-ebay-pulse` -> 401. `config.toml` still has 17 `[functions.` entries; no function added.

## Phase 14 — live evidence

1. **dry_run:** `mode:"store", dry_run:true` -> `row_count 8, would_write 0, would_log 0, decision_check ok`. Added zero decisions.
2. **Idempotency:** two real `mode:"store"` runs -> both `written 0, decisions_created 0, decisions_linked_existing 0, decision_errors [], expired_count 0, expire_error null`.
3. **Creation path (live):** removed one untouched proposal (`2026-12-07:revive-more`: bell row, decision, one event; no acts), then ran `store`. Result `written 1, decisions_created 1, decision_errors []`. The recreated row: actor `pulse`, status `proposed`, lever `relist`, `usage_class light`, `issue_key revive-more`, `metrics_before {item_id, severity}`, decision -> bell and bell -> decision both linked (the bell AFTER INSERT trigger set `notification_id`), exactly one insert event. A further `store` run added nothing. Totals stayed 37/37.
4. **Dismissal:** synthetic `is_test` bell row + decision, then `dismissed_at` set as the bell does. Decision became `dismissed`, note `owner_dismiss`, history `-> proposed | proposed>dismissed (owner_dismiss)`.
5. **KK-0002-GREEN smoke repeat** (synthetic bell `d7ef3887-…`, decision `fa799bea-…`, `is_test`):
   - Setup: GREEN offer `154739964011` 0 -> 1 via `update_offer` (read back: 1), cache refreshed.
   - Preview: GREEN 1 -> 0 is the only acting line; WHITE is a raise and skipped.
   - Confirm: `applied 1`, `decision_status acted`, `verify {result: recheck, target 0, observed 0}`, reason "lowered (patch errored; eBay recheck confirmed the new qty)" — the post-write read-back caught an eBay patch error that still applied.
   - Undo: act `a84d8ff2-…` -> `undone`, undo row `a3839ec5-…` applied (0 -> 1, `undo_of a84d8ff2`), `decision_status reverted`, note "undo: every applied row undone".
   - Events: `-> proposed | proposed>approved [safe_act_confirm by <admin>] | approved>acted [verified (recheck): KK-0002-GREEN -> 0 [recheck]] | acted>reverted [undo: every applied row undone]`.
   - Snapshots (2): `act_before live_read {ebay_qty 1, sellable_qty 0}`, `act_after live_read {ebay_qty 0, target_qty 0, verify_source recheck}`.
   - Act rows carry `decision_id`. Cap used 6/10 that day.
   - Reset: `update_offer` with quantity 0 returned success but did not apply (offer stayed 1 after 14 s). Reset through `sync-ebay-inventory-quantity` (`variation_child_update_qty`, quantity 0) instead, as in plan 04. eBay read: offer 0, item 0. Cache refreshed: `KK-0002-GREEN` eBay 0, sellable 0, `no_change`.
6. **Final drift checks (all zero):** bell rows without decision, non-preview act rows without decision, `acted` without an `applied` act, `applied` act whose decision is not `acted`/`reverted`, `needs_reconcile`, `proposed` with no bell over 1 hour, `proposed` over 14 days, decisions without an event, smoke rows not flagged `is_test`. Totals: 36 real decisions, 3 test.
7. **401 check:** done once, right after the phase 13 deploy (both 401). No redeploy happened after it.

## Notes and gaps

- `sync_run_id` is `null` on both smoke act rows and `runId` is `null` in the sync result. The variation path does not create a sync-run row (same in plan 04 evidence), so "the sync run carries the decision id" is not testable on variation listings. The decision id is still passed in `syncContext`, and the act rows carry `decision_id`. Not a decision-log defect.
- Between phase 11 and the phase 13 deploy no live act ran, so no decision was logged by the trigger path as `owner_act_link` by mistake.
- The `reverted -> inconclusive` gap above: a reconcile that wants to downgrade a reverted decision needs a deliberate guard exception. Not needed now.
- The condition-cleared expiry rule is built but off (`p_apply_cleared = false`); proposals expire only after 14 days. Nothing expired yet (no proposal is old enough).
- Test rows left in the table on purpose (excluded from both views): the three smoke/dismissal decisions and their bell rows. They are marked `is_test`.
