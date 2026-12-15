# KK Brain analytics views: evidence

## Phase 5: apply, deploy, EXPLAIN, compare, flag (2026-12-14, auto-approved t183u)

| Check | Result |
|---|---|
| Apply | `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270241_brain_analytics_views.sql` -> APPLIED |
| SQL selftest | `--file scripts/supabase/brain-analytics-views-selftest.sql --expect-error brain_analytics_views_selftest_passed` -> PASS (rolled back) |
| SELECT check | `brain-analytics-views-check.sql --split`: v_brain_sku_cover 87 rows (5 with cover), v_brain_sku_ads 27 rows (ad_spend_cents 1479); flag seeded false |
| security_invoker | `security_invoker=true` on all five views (pg_class.reloptions) |
| Grants | anon: none (denied). PUBLIC: none. authenticated: SELECT only on all five. service_role keeps full default privileges (backend role; not a client role) |
| Deploy | `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` -> deployed (no 502) |
| Unauth | POST with no auth -> 401 |
| Cron caller | `analytics_compare` via cron secret -> 403 `admin_or_service_only` (as designed) |

## EXPLAIN (ANALYZE) timings

| View | Planning ms | Execution ms |
|---|---|---|
| v_brain_sku_velocity | 36.9 | 7.5 |
| v_brain_sku_profit_unit | 591.0 | 230.4 |
| v_brain_listing_health | 20.4 | 8.4 |
| v_brain_sku_cover | 20.8 | 345.9 |
| v_brain_sku_ads | 10.5 | 80.0 |

## Compare and flag

- Script: `node scripts/brain/26-analytics-views-p5-invoke.mjs compare` (short-lived admin JWT via generateLink + verifyOtp, signed out in finally; no tokens or emails printed).
- `analytics_compare`: HTTP 200, ok true, zero true, total_diff 0, errors []. revive 26 old / 26 new, diff 0; velocity 0 / 0, diff 0. written 0.
- `analytics_flag` enable true: decision allowed (`compare_zero`), flag now `true` (readable), written 1.
- Rollback: `node scripts/brain/26-analytics-views-p5-invoke.mjs flag-off` (see RUNBOOK).

## Existing readers still work

- `invoke-brain-pulse.mjs --mode preview --dry-run` with flag on: HTTP 200 ok, score_ranking present, no errors.
- `v_brain_sku_scores_heat` 85 rows; `brain_sku_scores` 340 rows; existing views unchanged.
- Zero marketplace calls or writes, no customer email or push, no git push.

