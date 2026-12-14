# KK Brain revive and relist — evidence

## Phase 5 — apply, deploy, dry run (2026-12-14, ~12:45 AM ET)

Run by Smojo under owner approval t182u (Auto-run-gated on).

| Check | Result |
|---|---|
| Offline selftest `node scripts/brain/50-revive-relist-selftest.mjs` | 46 passed, 0 failed |
| Apply `20270235_revive_relist.sql` via `brain-exec-sql.mjs` | APPLIED (rows=0) |
| SQL selftest `--expect-error brain_revive_relist_selftest_passed` | PASS (rolled back) |
| Check SQL `brain-revive-relist-check.sql --split` | 5/5 ran: grants anon_select false, auth_write false; board 13 rows, tried_total 0; frozen coins open 0; do-not-list open 0; SKUs with >1 open step 0 |
| RLS audit `brain_experiments` + `v_brain_revive_board` | RLS_AUDIT_PASSED (security_invoker=true, anon 401, non-admin 0 rows) |
| Deploy `brain-ebay-pulse` `--no-verify-jwt` | Deployed (no 502, `--use-api` not needed) |
| Unauthenticated POST | 401 |
| Edge function count | 98 before, 98 after (unchanged) |

## Dry run `{"mode":"evaluate","dry_run":true}`

- Evaluate: ok true, writes 0, bells 0, errors none, auto_revert_executed false.
- Revive: scanned 27, cap 5, rows_written 0, handoffs 0, applied 0, started_cycles 0, proposals 0, propose_ends 0, revive_error null, revive_health null.
- Blocked: frozen_coin 3 (coins untouched), listing_too_new 7, out_of_stock 3, sold_30d 2, sold_90d 2. Paused step_open 5. Over cap 3.
- Would hand off (dry run, not called): KK-0059, KK_0064, KK_0066, KK-0001, KK-0002 — step 1 price via plan 54 `price_auto_apply`.
- No listing change, no end.

## Counts after phase 5

| Item | Count |
|---|---|
| Open proposals on `v_brain_revive_board` | 13 |
| Applied steps (`current_applied`) | 0 |
| Propose-end in this dry run | 0 |

## Follow-up note

- Source `v_brain_sku_in_season` reported `missing` in the revive pass sources, so the season hold has no live season data yet (no SKU was season-held in this run).
