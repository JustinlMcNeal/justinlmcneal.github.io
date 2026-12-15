# KK Brain traffic and impressions — evidence

## Phase 11 — Offline proof (2026-12-15)

Run from the repo root on DESKTOP-OBNQ0IS. No SQL applied, no deploy, no eBay call.

| Command | Exit code |
|---|---|
| `node scripts/brain/44-traffic-impressions-p4-selftest.mjs` | 0 |
| `node scripts/brain/44-traffic-impressions-selftest.mjs` | 0 |
| `node scripts/brain/43-sku-score-accuracy-selftest.mjs` | 0 |
| `node --check js/shared/siteTraffic.js` | 0 |
| `node --check js/admin/brain/traffic.js` | 0 |

Result: all five commands exit 0.

## Phase 12 - Apply schema (2026-12-15)

Owner standing infra permission (2026-12-09). Run via brain-exec-sql.mjs; no db push, no deploy.

| Command | Result |
|---|---|
| node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270229_brain_traffic_impressions.sql | exit 0, APPLIED |
| node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-traffic-selftest.sql --expect-error brain_traffic_selftest_passed | exit 0, PASS rolled back (re-run after view fix: exit 0) |
| node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_site_page_views,brain_site_traffic_daily,brain_ebay_listing_traffic,brain_traffic_import_status --views v_brain_traffic_summary | first run exit 1: non-admin authenticated read 1 row (site_total aggregate row) from v_brain_traffic_summary |
| Fix: site_total branch of v_brain_traffic_summary now WHERE COALESCE(public.is_admin(), false) OR current_user IN (service_role, postgres); migration file updated; view re-applied (CREATE OR REPLACE VIEW block only) | exit 0, APPLIED |
| audit-rls re-run (same args) | exit 0: RLS on 4 tables, admin_select + service_role_all policies, anon/PUBLIC denied, non-admin 0 rows on 4 tables + view, REST anon 401 on all 5 |



## Phase 13 - Deploy import (2026-12-15)

Owner standing infra permission (2026-12-09). No live Analytics read, no push, no db push.

| Check | Result |
|---|---|
| Phase 12 status | Done (2026-12-15) |
| config.toml [functions.*] count | 18 (unchanged) |
| brain-ebay-pulse version before | 47 (2026-12-15 04:41:49 UTC) |
| supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt | exit 0, version 48 (2026-12-15 05:09:00 UTC) |
| Remote ACTIVE function count | 98 before, 98 after (unchanged) |
| node scripts/supabase/invoke-brain-pulse.mjs --unauth-check | PASS: unauthenticated POST -> 401 |
| traffic_import dry_run | Not run; payload scoped phase 13 to deploy + 401 only. Live read left to phase 14. |



## Phase 14 - First traffic read (2026-12-15)

Owner go via plan README (Auto-run-gated on, Justin approved 2026-12-14). No scopes added, no listing changed, no token text recorded.

| Check | Result |
|---|---|
| Phase 13 status | Done (2026-12-15) |
| node scripts/supabase/invoke-brain-pulse.mjs --mode traffic_import --omit-rows | HTTP 200, ok true, dry_run false, days 2026-12-14 + 2026-12-13, mapped_listings 37, scope_missing true, scopes_added false |
| eBay Analytics traffic_report | http 403 errorId 1100 Access denied (token lacks sell.analytics.readonly) on both days |
| brain_traffic_import_status | 2 rows: 2026-12-13 and 2026-12-14, status scope_missing, rows_stored 0 |
| Stored counts | brain_ebay_listing_traffic 0, brain_site_page_views 0, brain_site_traffic_daily 0 |
| Prune | cutoff 2026-09-16T05:10:43Z, deleted 0 |

Result: scope_missing recorded (accepted outcome per PHASES). eBay impressions stay unwired until the token is re-consented with sell.analytics.readonly.


## Phase 15 - Push tracker and Traffic tab (2026-12-15)

- Pushed from temp worktree off origin/main (5129919), no force: commit a92c924 -> main (5129919..a92c924).
- Files (23): js/shared/siteTraffic.js, js/admin/brain/traffic.js, js/product/index.js, js/admin/brain/index.js (traffic loader only), js/admin/brain/tabs.js ("traffic" added to TAB_IDS; "performance" kept), pages/admin/brain.html (Traffic button + panel only), index.html, pages/{catalog,checkout,contact,coupon,data-deletion,faq,leave-review,my-orders,privacy,product,returns,reviews,shipping,sms-signup,social,success}.html (tracker script after metaPixel.js).
- Local stale brain.html/index.js/tabs.js NOT copied. brain.html after merge: tab-performance present, data-seasons-mount present, ?v= tags present.
- Checks: node --check siteTraffic.js, traffic.js, brain/index.js, product/index.js exit 0; 56-brain-activity-log-selftest, 56-brain-activity-log-ui-selftest, 56-soft-refresh-selftest, 57-scores-tab-upgrade-selftest exit 0.



## Phase 16 - Score dry run and write (2026-12-15)

Owner go via plan README (Auto-run-gated on, Justin approved 2026-12-14). No listing changed, no traffic counts invented, no secrets printed.

| Check | Result |
|---|---|
| Phase 15 status | Done (2026-12-15) |
| Redeploy needed? | No. brainScore.ts / brainScoreCore.ts last written 2026-12-15 00:02 ET, brain-ebay-pulse/index.ts 2026-12-14 23:58 ET, both before the phase 13 deploy (v48, 05:09 UTC = 00:09 ET). Deployed code reports coefficients_version 2026-12-v3. |
| node scripts/supabase/invoke-brain-pulse.mjs --mode score --dry-run | exit 0, HTTP 200, dry_run true, ok true |
| Writes after dry run | brain_sku_score_history score_date 2026-12-15 = 0 rows; brain_sku_scores = 340 (unchanged) -> 0 writes |
| node scripts/supabase/invoke-brain-pulse.mjs --mode score | exit 0, HTTP 200, dry_run false, ok true; overall scored 30 / excluded 24 / insufficient 34; ebay scored 26 / excluded 26 / insufficient 36; site scored 4 / insufficient 84 |
| Rows after live write | brain_sku_score_history 2026-12-15 = 110; brain_sku_scores = 352 |
| Impressions | Unwired: traffic_ebay_wired 0, traffic_ebay_scope_missing 1 (token lacks sell.analytics.readonly, per phase 14); traffic_site_wired 0. ctr/conv stay unwired; no counts invented. |
| Amazon | counts.amazon unscored 88; amazon history rows today 0 -> stays unscored |

## Phase 17 — Schedule import cron (2026-12-15)

- `schedule-brain-traffic-import-cron.mjs --print`: secret shown as `<CRON_SECRET redacted>`; no secret printed.
- Applied `schedule-brain-traffic-import-cron.mjs` (exit 0).
- `cron.job` row: jobid `123`, jobname `brain-traffic-import-nightly`, schedule `30 5,6 * * *` (UTC, NY 1 AM guard), active `true`.

