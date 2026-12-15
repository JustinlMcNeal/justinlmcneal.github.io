# KK Brain bundle listing create — evidence

## Phase 5 - apply, deploy, smoke, arm (2026-12-14, ~8:10-8:25 PM ET)

Owner approval t183u (Auto-run-gated on). Run by Smojo from DESKTOP-OBNQ0IS. No eBay or Amazon write happened, no customer contact, no spend, no secrets printed.

| Check | Result |
|---|---|
| Migration 20270238_bundle_listing_create.sql | Applied via brain-exec-sql.mjs (exit 0); NOTIFY pgrst reload |
| SQL selftest (--expect-error brain_bundle_listing_create_selftest_passed) | PASS (rolled back) after one fix (below) |
| SELECT-only check | grants ok (bad 0, not secdef 0, 4 functions, RLS on); guarded codes 6, DNL products 5, backorder 0; active bundle rules 12 |
| RLS audit (--audit-rls brain_bundle_pack_marks) | RLS_AUDIT_PASSED; non-admin reads 0 rows; anon REST probe 401 |
| Node selftest | 53-bundle-listing-create-selftest.mjs 100 passed, 0 failed |
| Function count before / after | 98 / 98 |
| brain-safe-act | v37 -> v38 (01:09 UTC) -> redeployed twice more with the fixes below, --no-verify-jwt |
| brain-ebay-pulse | v37 -> v38 (01:09 UTC), --no-verify-jwt |
| Unauthenticated POST brain-safe-act bundle_create_auto / brain-ebay-pulse bundle_listing_create | 401 / 401 |
| Nightly dry run (before arm) | HTTP 200, gate act_type_disabled, candidates 8, would_publish 2 (KK-0035B, KK-0013B), held 4, skipped 2 (KK-0016B, KK-0017B already active), refused 0, failures [] |
| is_test smoke (cron secret, force) | HTTP 200, gate open, cap 1. Shells created for KK-0035B and KK-0013B (inactive product, 1 variant, virtual_bundle rule 2x single). **Published 0.** KK-0035B held no_stock (single stock 0). KK-0013B qty 3 (plan 48 sync), price 2299 > summed floor 1728, publish came back held `missing_specifics` -> one hold bell (theme bundle_draft). KK-0022/0070/0072/0023 held (single has 3 active variants). failures [], health null |
| Price vs summed plan 54 floor | KK-0013B 2299 > 1728; KK-0035B 2299 > 1656 |
| Guards | No coin, DNL, backorder or licensed item became a candidate; locked packs KK-0016B / KK-0017B skipped pack_already_active |
| Arm | brain_settings act_type_enabled.bundle_listing_auto false -> **true**; daily_caps 2; acts_enabled true; away_mode false |
| Cron | jobid 122 brain-bundle-listing-create-daily, 30 9,10 * * *, active |
| Dry run after arm | HTTP 200, gate open, would_publish 2, held 4 |

### Fixes made during phase 5

1. **SQL selftest:** set `products.ebay_do_not_list = NULL` but the live column is NOT NULL. Removed that case (a null DNL cannot occur; fail-closed covered by the core selftest). Backup in %TEMP%.
2. **Pack qty always 0:** plan 48 `get_channel_sync_available_qty` only counts a virtual bundle when `is_bundle_live_deduction_enabled` is true, which needs an `inventory_bundle_variant_settings` row (virtual on, mode live, stock acknowledged). The shell step now upserts that row after the rules. KK-0013B readiness 9/9, qty 3.
3. **Held profit-check marks lost their sale count:** on the next run they loaded from the marks table with `singleSales: null` and were skipped `no_sale` (14-day recheck lockout). `loadCandidates` now fills the sale count for profit-check marks. The 6 smoke marks wrongly set skipped were restored to held.

### Follow-up (not a blocker)

- New packs hold on `missing_specifics` at the plan 52/28 publish gate: the shell does not carry the single's eBay item specifics. Until shell specifics are copied (or set in admin), packs will hold with one bell per day instead of publishing. Locked packs and DNL items are untouched.
