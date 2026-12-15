# KK Brain traffic and impressions — phases

**One phase per job.** Auto-chain stays off until promoted. `**Auto-run-gated:** off`. Gated phases **12, 13, 14, 15, 16, 17** wait for owner go. Close marks Done without `-Chain`. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `A` | Wave 3: SQL checks beside the traffic report parser |
| `B` | Wave 5: storefront tracker beside the admin Traffic section |
| `solo` | Schema, import wire, score math, live gates, and close |

## Waves

| Wave | Phases | Why |
|---|---|---|
| Wave 1 | Phase 1 | Dependency gate and findings |
| Wave 2 | Phase 2 | Traffic tables, RPC, and summary view |
| Wave 3 | Phases 3, 4 | Disjoint files: SQL checks and report parser |
| Wave 4 | Phase 5 | Import mode writes eBay traffic and prunes old site events |
| Wave 5 | Phases 6, 7 | Storefront tracker and admin Traffic section |
| Wave 6 | Phase 8 | Scores read stored counts |
| Wave 7 | Phases 9, 10, 11 | Cron files, runbook, offline proof |
| Wave 8 | Phases 12, 13, 14, 15, 16, 17 | Gated apply, deploy, first read, push, score proof, cron |
| Wave 9 | Phase 18 | Close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings | Not started | - | solo | Require plan **43** Status start with `Done`, and require `brainScoreCore.ts`, `brain-ebay-pulse`, and `pages/admin/brain.html` (else leave Not started). Mark this README, both indexes, and the roadmap Active. Set Auto-chain on and leave Auto-run-gated off. Record function count, whether `20270229` is free, that `analytics_daily.views` is unused by scores, that `get_traffic_report` is absent, and which refresh path lists `sell.analytics.readonly`. | README Phase 1 findings exist; indexes Active only when plan 43 is Done; phase 1 Done | Call eBay; apply SQL; promote when plan 43 is not Done |
| 2 | Schema | Not started | 1 | solo | Write `supabase/migrations/20270229_brain_traffic_impressions.sql` with a `NOT APPLIED` header. Create the tables, RLS, `record_site_page_view`, and `v_brain_traffic_summary` named in the README. Grant `record_site_page_view` execute to `anon` and `authenticated`. Keep table SELECT off anon. The RPC rejects admin paths, oversized fields, and a repeat view inside 30 minutes, and stores no identity columns. | Migration file exists with `NOT APPLIED`; anon has execute on the RPC and no table SELECT; phase 2 Done | Apply the migration; add an Edge function |
| 3 | SQL checks | Not started | 2 | A | Write `scripts/supabase/brain-traffic-selftest.sql` (rolled-back checks for RLS shape, RPC rejection of `/pages/admin` paths, and anon table denial, ending in `RAISE EXCEPTION 'brain_traffic_selftest_passed'`), `scripts/supabase/brain-traffic-check.sql` (SELECT-only counts by day, product, and import status), and `scripts/supabase/brain-traffic-rollback.sql` (drop view, RPC, and tables). | Three files exist; check SQL has no writes; self-test ends with the rollback exception; phase 3 Done | Run against the live database |
| 4 | Traffic report parser | Not started | 2 | A | Write `supabase/functions/_shared/ebayTrafficReport.ts` with no Deno URL imports required for parsing, plus `scripts/brain/44-traffic-impressions-p4-selftest.mjs`. Parse positional metrics, map listing id to product code, request `TOTAL_IMPRESSION_TOTAL`, and treat a scope error as `scope_missing`. Build the one-day `LISTING` query for `EBAY_US`. | Parser self-test exits 0 and covers positional metrics, the metric name, and scope_missing; phase 4 Done | Call the live API; use `LISTING_IMPRESSION_TOTAL` |
| 5 | Import mode | Not started | 3, 4 | solo | Add `mode: "traffic_import"` on `brain-ebay-pulse` before sensors. Read yesterday and the day before, upsert `brain_ebay_listing_traffic`, write `brain_traffic_import_status`, and delete site page-view events older than 90 days. On scope error, store `scope_missing` and return without adding scopes. `dry_run` writes nothing. | Mode runs before sensors, honors dry_run, and records scope_missing; phase 5 Done | Deploy; change a listing; add scopes |
| 6 | Storefront tracker | Not started | 5 | B | Add `js/shared/siteTraffic.js`. Record a page view after load, skip admin paths and obvious bots, send path, product code when known, referrer host, and `kk_site_sid`. Call `record_site_page_view` with the anon client. Load the script from each public page that already loads `js/shared/metaPixel.js`. Send `product.code` from `js/product/index.js` after the product loads. A failed write must not block render. | Tracker source skips admin and bots, and each current Meta pixel page includes the script; `node --check js/shared/siteTraffic.js` exits 0; phase 6 Done | Store email or IP; block page render; push to main |
| 7 | Traffic section | Not started | 5 | B | Add tab id `traffic` in `js/admin/brain/index.js`, create `js/admin/brain/traffic.js`, and add the tab control in `pages/admin/brain.html`. Read `v_brain_traffic_summary`. Show site page views, sessions, per-product views, and eBay impressions, views, click-through, and conversion. Read-only. Escape database strings. | Tab loads the summary view and shows those fields; `node --check` on the two JS files exits 0; phase 7 Done | Add a marketplace button; push to main |
| 8 | Score use | Not started | 6, 7 | solo | Update `brainScore.ts` to load trailing 90-day eBay impressions and site product views when the tables exist. Update `brainScoreCore.ts` with the locked sample, conversion, blend, and issue rules. Set `COEFFICIENTS_VERSION` to `2026-12-v3`. Keep weights unchanged. Missing tables or `scope_missing` leave ctr and conv `unwired` and invent no counts. Add `scripts/brain/44-traffic-impressions-selftest.mjs`. | Self-test exits 0 and covers the 10k-impression zero-sale case scoring below the 200-impression 100-sale case, thin sample, missing data, weak_conversion, and low_visibility; plan 43 self-test still exits 0; phase 8 Done | Change weights; invent counts |
| 9 | Cron files | Not started | 5 | solo | Write `scripts/supabase/brain-traffic-import-cron.sql` and `scripts/supabase/schedule-brain-traffic-import-cron.mjs` for `brain-traffic-import-nightly` at 01:30 America/New_York, body `{"mode":"traffic_import"}`, `timeout_milliseconds := 60000`, and a `__CRON_SECRET__` placeholder. `--print` redacts the secret. | Both files exist, contain no real secret, and `node scripts/supabase/schedule-brain-traffic-import-cron.mjs --print` exits 0 with the secret redacted; phase 9 Done | Schedule the live cron; print secrets |
| 10 | Runbook | Not started | 8, 9 | solo | Write `docs/ops/brain-traffic.md` covering site fields, exclusions, eBay metrics, scope_missing, score rules, retention, and cron. Link it from this README. Note the score version `2026-12-v3` in `docs/ops/brain-sku-score.md`. | Runbook exists and is linked; score runbook names `2026-12-v3`; phase 10 Done | Deploy; change weights |
| 11 | Offline proof | Not started | 10 | solo | Run the parser self-test, the traffic score self-test, the plan 43 self-test, and `node --check` on `siteTraffic.js` and `traffic.js`. Record commands and exit codes in `EVIDENCE.md`. | All listed commands exit 0; evidence lists them; phase 11 Done | Apply SQL; deploy; call eBay |
| 12 | Apply schema (GATED) | Not started | 11 | solo | Owner go. Apply `20270229_brain_traffic_impressions.sql` with `brain-exec-sql.mjs`. Run the traffic SQL self-test with `--expect-error brain_traffic_selftest_passed`. Audit RLS on the four traffic tables and `v_brain_traffic_summary`. Record results in `EVIDENCE.md`. | Tables exist; self-test passed and rolled back; RLS audit passed; phase 12 Done | `supabase db push`; deploy |
| 13 | Deploy import (GATED) | Not started | 12 | solo | Owner go. Record the current `brain-ebay-pulse` version. Deploy `brain-ebay-pulse` with `--no-verify-jwt`. Confirm unauthenticated invoke returns 401. Confirm function count is unchanged. Run `traffic_import` with `dry_run` only if phase 14 has not been approved; otherwise leave the live read to phase 14. Record the deploy and 401 in `EVIDENCE.md`. | 401 holds; function count unchanged; evidence updated; phase 13 Done | Run the live Analytics read; push to main; print secrets |
| 14 | First traffic read (GATED) | Not started | 13 | solo | Owner go. Invoke `traffic_import` once without dry_run. Record stored row counts, or `scope_missing` if the token lacks analytics access. A scope miss is a recorded result and still completes this phase when the status row exists. Do not add scopes. | Import status row exists; stored counts or scope_missing recorded; phase 14 Done | Change a listing; add scopes; print tokens |
| 15 | Push tracker and Traffic tab (GATED) | Not started | 14 | solo | Owner go for the `main` push. Push only `js/shared/siteTraffic.js`, `js/product/index.js`, the public pages that include the tracker, `js/admin/brain/index.js`, `js/admin/brain/traffic.js`, and `pages/admin/brain.html`. Record the paths in `EVIDENCE.md`. | Only those files are pushed; evidence records the push; phase 15 Done | Push unrelated files |
| 16 | Score dry run and write (GATED) | Not started | 15 | solo | Owner go. Deploy `brain-ebay-pulse` again if score code changed after phase 13. Run `mode score` with `dry_run` and confirm 0 writes. Then run `mode score` once. Record whether impressions were unwired or used, and confirm Amazon stays unscored. | Dry run wrote 0 rows; live write recorded; Amazon stays unscored; phase 16 Done | Invent traffic counts; change a listing |
| 17 | Schedule import cron (GATED) | Not started | 16 | solo | Owner go. Run the scheduler with `--print` and confirm the secret is redacted. Schedule `brain-traffic-import-nightly`. Confirm the `cron.job` row is active. Record the job row in `EVIDENCE.md`. | Cron row exists and is active; no secret printed; phase 17 Done | Print CRON_SECRET; schedule before phase 16 |
| 18 | Close | Not started | 17 | solo | Confirm phases 1–17 are Done and `EVIDENCE.md` has the gated proofs. Set Status `Done (YYYY-MM-DD)` and Auto-chain off on this README, and `Done (YYYY-MM-DD)` on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. | Four Status values are Done with the date; Auto-chain is off; phase 18 Done | Close with an open gated proof; start the next plan code |

## Suggested multi-chat sets

| Set | Phases | Notes |
|---|---|---|
| Wave 3 (`A`) | 3 + 4 | SQL checks and the report parser use different files |
| Wave 5 (`B`) | 6 + 7 | Storefront tracker and admin Traffic section use different files |

**Solo:** 1, 2, 5, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18. Do not run phases 5, 8, 13, or 16 beside another plan editing `brain-ebay-pulse` or the score files.

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
