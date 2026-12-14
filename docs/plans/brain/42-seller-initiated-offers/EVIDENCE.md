# KK Brain seller-initiated offers — evidence

## Phase 5 - apply, deploy, live smoke, arm (2026-12-13, ~11:40-11:50 PM ET)

Owner approval t182u (Auto-run-gated on). Run by Smojo from DESKTOP-OBNQ0IS. No secrets or buyer names printed. No coin, DNL or backorder listing touched.

| Check | Result |
|---|---|
| Local selftest (42-seller-initiated-offers-selftest.mjs) | 109 passed, 0 failed (exit 0) |
| Migration 20270227_seller_initiated_offers.sql | Applied via brain-exec-sql.mjs (exit 0) |
| SQL selftest (--expect-error brain_seller_offer_selftest_passed) | PASS (rolled back) |
| RLS audit brain_seller_offer_log | RLS_AUDIT_PASSED: RLS on, admin SELECT + service ALL, anon/PUBLIC denied, authenticated SELECT-only, non-admin reads 0 rows, anon REST probe 401 (after NOTIFY pgrst reload schema; first probe 404 PGRST205 from stale cache) |
| Function count before / after | 98 / 98 |
| brain-safe-act before / after | v29 / v30 (--no-verify-jwt) |
| brain-ebay-pulse before / after | v26 / v27 (--no-verify-jwt) |
| Unauthenticated POST brain-safe-act seller_offer_auto | 401 |
| Unauthenticated POST brain-ebay-pulse seller_offer_tick | 401 |
| Dry run (seller_offer_tick, flags off) | ok true; eligible_on_ebay 4; planned 1 (KK-0017B listing 377707625653, 15%, 2499 -> 2124, floor 1877); skipped KK-0067 frozen_coin, KK-0073 below_floor (floor 1333), KK_0064-PURPLE open_experiment; sent 0, failures none |
| Live smoke | KK-0017B (Cat Ear Beanie 2-Pack Grey): ebay_do_not_list false, site_only_backorder false, not a coin, offer clears floor. Flags set true with cap temporarily 1, real tick: sent 1 (HTTP 200, 1 offer), log row status sent with offer id, 15%, 2124 cents, floor 1877, sent 2026-12-14 04:41:53 UTC (11:41 PM ET), expires 2026-12-16 04:41 UTC. Judge ran: due 0. Cap then set back to 5 |
| Flags (brain_settings) | act_type_enabled.ebay_seller_offer true, seller_offer_auto true, daily_caps.ebay_seller_offer 5, acts_enabled true |
| Cron | schedule-seller-offer-tick-cron.mjs exit 0. jobid 119 brain-seller-offer-tick `35 */2 * * *` active; command has x-cron-secret header, brain-ebay-pulse URL, body seller_offer_tick, timeout 60000 (checked by pattern, command not printed) |
| Crons 96, 97, 111, 113-118 | jobname, schedule, active and md5(command) identical before and after |
| check.sql | check_1 all true; check_2 anon_any false, auth_write false, rls_on true; check_3 flags true, cap 5; check_6 cron active |
| Note | An earlier real tick ran before the flag update took (quoting error); it returned flag_off, sent nothing, judge due 0 |

## Phase 6 - push + close (2026-12-13, ~11:50 PM ET)

| Check | Result |
|---|---|
| Scoped push | Commit ef63593 on main from temp worktree off origin/main (5a5be5d..ef63593), no force; 19 named files only (migration, 2 SQL scripts, 3 shared files, brain-safe-act and brain-ebay-pulse index.ts, selftest, cron script + SETUP SQL, runbook, plan 42 docs, 3 indexes) |
| Selftest in worktree | 109 passed, 0 failed |
| Status | README and three indexes Done (2026-12-13); Auto-chain off |
