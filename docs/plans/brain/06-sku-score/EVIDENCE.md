# KK Brain SKU score - evidence

## Phase 10 - Apply schema + SQL self-test (2026-12-07, Smojo, gated auto-run)

Commands run from repo root on DESKTOP-OBNQ0IS (no `supabase db push`, no deploy, no cron, no marketplace calls):

1. `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20261219_brain_sku_scores.sql`
   - `APPLIED: supabase/migrations/20261219_brain_sku_scores.sql (rows=0)`
2. `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sku-score-selftest.sql --expect-error brain_sku_score_selftest_passed`
   - `PASS: scripts/supabase/brain-sku-score-selftest.sql rolled back with expected message: brain_sku_score_selftest_passed`
3. `node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_sku_scores,brain_sku_score_history --views v_brain_sku_scores_heat`
   - First run: 1 failure - `v_brain_sku_scores_heat` still had default `authenticated` INSERT/UPDATE/DELETE grants (migration only revoked PUBLIC/anon on the view).
   - Fix: added `REVOKE ALL ON TABLE public.v_brain_sku_scores_heat FROM authenticated;` before the SELECT grant in `20261219_brain_sku_scores.sql` (same pattern as both tables), re-applied (idempotent, `APPLIED ... rows=0`), re-ran self-test (PASS), re-ran audit.
   - Final audit: RLS enabled + admin-select/service-role policies on both tables; view `security_invoker=true`; anon/PUBLIC denied and authenticated SELECT-only on both tables and the view; non-admin authenticated SELECT returned 0 rows on all three; REST anon probe HTTP 401 on all three; `RLS_AUDIT_PASSED`.

Exit: tables + `v_brain_sku_scores_heat` live; self-test passed and rolled back; `RLS_AUDIT_PASSED`; this section written.


## Phase 11 - Deploy Pulse + live dry_run calibration (2026-12-07, Smojo, gated auto-run)

Commands run from repo root on DESKTOP-OBNQ0IS (no `functions download`, no cron, no eBay/marketplace calls, no secrets printed):

1. Pre-deploy rollback reference: `git rev-parse HEAD` = `66ce1c3557886ed5647d955d3a09d4b573fbb604`; `supabase functions list` -> `brain-ebay-pulse` ACTIVE **version 5** (updated 2026-12-07 18:09:22 UTC); 98 active functions.
2. `supabase/config.toml` `[functions.*]` count = **17** (unchanged; no new function).
3. `node scripts/brain/brain-score-selftest.mjs` -> `37 passed, 0 failed, 2790 assertions`.
4. `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` -> deployed; list now shows **version 6** ACTIVE (2026-12-07 19:06:16 UTC); active function count still **98**. (CLI warned it could not read `pages/admin/amazon.html` from `amazonAuthUtils.ts` assets - non-fatal, pre-existing.)
5. `node scripts/supabase/invoke-brain-pulse.mjs --unauth-check` -> `PASS: unauthenticated POST brain-ebay-pulse -> 401`.
6. `node scripts/supabase/invoke-brain-pulse.mjs --mode score --dry-run` -> HTTP 200, `ok: true`, `score_date 2026-12-07`, `coefficients_version 2026-12-v1`, `written: {scores: 0, history: 0, pruned: 0}`.
7. Row check after dry_run: `scores_n = 0`, `history_n = 0`, `decisions_n (actor='sku-score') = 0` -> **0 rows written**.

### Live calibration (dry_run output, 2026-12-07)

Source counts: products 84, product_variants 252, gallery_rows 381, cache_rows 73, stock_rows 232, virtual_bundle_rules 10, sales_lines_90d 17, orders_90d 16, profit_rows 16, orders_raw_rows 16, unmapped_sessions 0, prev_score_rows 0, history_rows_7d 0.

| Platform | scored | excluded | insufficient_data | unscored |
|---|---|---|---|---|
| overall | 24 | 5 | 55 | - |
| ebay | 24 | 5 | 55 | - |
| site | - | - | - | 84 |
| amazon | - | - | - | 84 |

| Distribution (overall = ebay) | n | min | p25 | median | p75 | max |
|---|---|---|---|---|---|---|
| score | 24 | 12.27 | 34.09 | 34.09 | 38.18 | 70.99 |

Top 5: KK-0016 70.99 (velocity, medium) · KK-0070 57.88 (velocity, low) · KK-0023 51.98 (velocity, low) · KK-0072 50.50 (velocity, low) · KK-0013 45.61 (velocity, low).

Bottom 5: KK-0012 12.27 (stockout, low) · KK-0039 25.91 (velocity, low) · KK-0022 29.72 (stockout, medium) · KK_0064 34.09 (velocity, low) · KK_0066 34.09 (velocity, low).

Virtual bundles seen: KK-0016B, KK-0017B, KK-0059B, KK-0034B.

Excluded (`ebay_do_not_list`, score null): KK-0025, KK-0054, KK-0034, KK-0034B, KK-0033 (all 5 DO-NOT-LIST SKUs).

Refunds: the dry_run response has no refund breakdown; read-only check of `orders_raw` for the 90d sales orders -> 15 with no refund, 1 `refund_status = full`.

Calibration verdict: no coefficient distortion - hero seller KK-0016 tops the list, stockouts sit at the bottom, no excluded SKU scored, and the 34.09 cluster (p25 = median) sits below the dead-90d ceiling (<= 40) and below the top sellers (inferred as 0-sale SKUs; not broken out per SKU in dry_run output). `COEFFICIENTS_VERSION` stays `2026-12-v1`; no redeploy. Note: two SKUs use underscore codes (`KK_0064`, `KK_0066`) - catalog data quirk, not a scoring bug.

Exit: 401 holds; function count unchanged (17 config / 98 active); dry_run wrote 0 rows; calibration table recorded here.


## Phase 12 - Live score write x2 & Pulse rank proof (2026-12-07, Smojo, gated auto-run)

Commands run from repo root on DESKTOP-OBNQ0IS (no marketplace calls, no email/push, no cron, no secrets printed). Row 11 verified Done.

1. `node scripts/supabase/invoke-brain-pulse.mjs --mode score` (run 1) -> HTTP 200, ok, score_date 2026-12-07, coefficients_version 2026-12-v1, written {scores: 336, history: 58, pruned: 0}, decision_id bdbe20ce-873b-499b-a50f-2d1488b7af8c, decision_created true, decision_status acted.
2. Same command (run 2, same ET date) -> HTTP 200, prev_score_rows 336, identical distribution (n 24, min 12.27, p25 34.09, median 34.09, p75 38.18, max 70.99), written {scores: 336, history: 58, pruned: 0} (upserts), same decision_id, decision_created **false**, decision_status acted.
3. `brain-exec-sql.mjs --file scripts/supabase/brain-sku-score-check.sql --split` and `--file scripts/supabase/brain-decisions-check.sql --split` -> exit 0.
4. `node scripts/supabase/invoke-brain-pulse.mjs --mode store --dry-run` -> HTTP 200, ok.

### Proofs

| # | Proof | Result |
|---|---|---|
| 1 | Table/history counts | `brain_sku_scores` = **336** (84 SKUs x 4 platforms); `brain_sku_score_history` = **58** (all score_date 2026-12-07: overall + ebay for 24 scored + 5 excluded) |
| 2 | 2nd run idempotent | History still 58 after run 2; check_3 duplicate_history groups = **0**; `brain_decisions` actor='sku-score' NOT is_test = **1** row, status `acted`, dedupe_key `sku-score:2026-12-07` (no per-SKU decisions) |
| 3 | DO-NOT-LIST excluded | KK-0025, KK-0033, KK-0034, KK-0034B, KK-0054 -> overall + ebay all `state = excluded`, `score IS NULL`; check_2 do_not_list_with_ebay_score violations = **0** |
| 4 | Drift checks clean | sku-score check: 0 do-not-list violations, 0 duplicate history, staleness 0.00h, 1 acted summary decision. decisions check: checks 2-8 (null decision bell/act rows, acted w/o applied act, applied act not acted, needs_reconcile, proposed w/o bell >1h, proposed >14d) all **empty** |
| 5 | Pulse store dry_run ranking | score_ranking {status ok, ranked true, scored_items 24, stale false, age 0h, 2026-12-07 / 2026-12-v1}; 8 rows, would_write **0**, would_log 0. Today has no `action` severity items (all `warn` + 1 `info`), so severity-first order holds trivially (warn before info). Fix-theme `revive` items ordered low-score first (KK-0039 25.91, KK-0022 29.72, KK-0032 34.09, KK-0001 38.18), each with `payload.sku_score`; unscored KK-0059B (`insufficient_data`, sku_score null) kept, not dropped (0 unscored dropped); `revive-more` info pinned last. All 8 dedupe keys already stored for today -> 0 bell writes |

Exit: all 5 live proofs recorded; zero drift violations; single summary decision (actor='sku-score', status='acted', NOT is_test). Cron not scheduled (Phase 13).


## Phase 13 — Nightly cron scheduled (2026-12-07)

- `node scripts/supabase/schedule-brain-sku-score-cron.mjs --print`: exit 0; secret shown only as `<CRON_SECRET redacted>` (no secret printed).
- `node scripts/supabase/schedule-brain-sku-score-cron.mjs`: exit 0 ("Scheduling brain-sku-score-nightly…").
- Verify: `brain-exec-sql.mjs --query "SELECT jobid, jobname, schedule, active FROM cron.job WHERE jobname = 'brain-sku-score-nightly'"`

| jobid | jobname | schedule | active |
|---|---|---|---|
| 110 | brain-sku-score-nightly | `0 6,7 * * *` | true |

- Schedule matches template (06:00/07:00 UTC with ET-hour = 2 guard → one 2 AM ET run/day). No marketplace calls.
