# KK Brain traffic and impressions — prompts

**Every** PHASES row has a paste-ready block. Chat slug: `Do KK brain/traffic-impressions phase N`.

Hard rules: no marketplace write, no spend, no customer email or push, no secrets in output, no `supabase db push`, no `functions download` in the repo root, no push to `main` from a worker, no Deno requirement. Workers do not apply SQL, deploy, call the live Analytics API, or schedule cron. Gated blocks may do those steps only after owner go. The eBay traffic call is a read of our own listing analytics.

## Phase 1 — Promote + findings

```text
Do KK brain/traffic-impressions phase 1. SOLO.

Read: docs/plans/brain/44-traffic-impressions/README.md and PHASES phase 1; plan 43 Status; supabase/functions/_shared/brainScoreCore.ts; supabase/functions/brain-ebay-pulse/index.ts; pages/admin/brain.html; supabase/config.toml; supabase/functions/ebay-refresh-token/index.ts; supabase/functions/_shared/ebayUtils.ts; docs/ebayAPI/ebayAnalytics_001.md.

Do: If plan 43 Status does not start with Done, or a required file is missing, stop and leave this plan Not started. Otherwise mark this plan, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active. Set Auto-chain on and leave Auto-run-gated off. Under Phase 1 findings record the function count, whether supabase/migrations/20270229* is absent, that scores do not read analytics_daily.views, that get_traffic_report is absent, and which token refresh path lists sell.analytics.readonly.

Exit when: findings are in the README; indexes are Active only when plan 43 is Done; phase 1 Done.
Do not: call eBay; apply SQL; promote when plan 43 is not Done.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 1 -Status Done -Chain
Then stop.
```

## Phase 2 — Schema

```text
Do KK brain/traffic-impressions phase 2. SOLO.

Read: README tables and locked decisions; PHASES phase 2; supabase/migrations/20261117_brain_act_log.sql.

Do: Write supabase/migrations/20270229_brain_traffic_impressions.sql with a NOT APPLIED header. Create brain_site_page_views, brain_site_traffic_daily, brain_ebay_listing_traffic, brain_traffic_import_status, record_site_page_view, and v_brain_traffic_summary as the README specifies. Enable RLS. Admin SELECT via COALESCE(public.is_admin(), false). Service role ALL. Revoke anon and public on tables and the view. Grant authenticated SELECT. Grant record_site_page_view execute to anon and authenticated. The RPC rejects /pages/admin paths, oversized fields, and a repeat view for the same session key, path, and product code inside 30 minutes. Store no identity columns. The RPC also increments the daily totals.

Exit when: the migration file exists with the NOT APPLIED header, anon can execute the RPC, and anon has no table SELECT; phase 2 Done.
Do not: apply the migration; add an Edge function.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 2 -Status Done -Chain
Then stop.
```

## Phase 3 — SQL checks

```text
Do KK brain/traffic-impressions phase 3. Wave 3 parallel A. Edit only the SQL check files.

Read: PHASES phase 3; supabase/migrations/20270229_brain_traffic_impressions.sql.

Do: Write scripts/supabase/brain-traffic-selftest.sql covering RLS shape, RPC rejection of a /pages/admin path, and anon denial on the traffic tables, ending with RAISE EXCEPTION 'brain_traffic_selftest_passed'. Write scripts/supabase/brain-traffic-check.sql as SELECT-only counts by day, product, and import status. Write scripts/supabase/brain-traffic-rollback.sql dropping the view, the RPC, and the four tables.

Exit when: the three files exist, the check file has no writes, and the self-test ends with the rollback exception; phase 3 Done.
Do not: run these files against the live database.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 3 -Status Done -Chain
Then stop.
```

## Phase 4 — Traffic report parser

```text
Do KK brain/traffic-impressions phase 4. Wave 3 parallel A. Edit only the parser and its self-test.

Read: README eBay locks; PHASES phase 4; docs/ebayAPI/ebayAnalytics_001.md.

Do: Write supabase/functions/_shared/ebayTrafficReport.ts to parse positional traffic_report metrics, map listing id to product code, and build a one-day LISTING query for EBAY_US. Request TOTAL_IMPRESSION_TOTAL, LISTING_VIEWS_TOTAL, CLICK_THROUGH_RATE, SALES_CONVERSION_RATE, and TRANSACTION. Treat a scope error as scope_missing. Write scripts/brain/44-traffic-impressions-p4-selftest.mjs.

Exit when: node scripts/brain/44-traffic-impressions-p4-selftest.mjs exits 0; phase 4 Done.
Do not: call the live API; request LISTING_IMPRESSION_TOTAL.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 4 -Status Done -Chain
Then stop.
```

## Phase 5 — Import mode

```text
Do KK brain/traffic-impressions phase 5. SOLO.

Read: README import locks; PHASES phase 5; supabase/functions/brain-ebay-pulse/index.ts; supabase/functions/_shared/ebayTrafficReport.ts.

Do: Add mode traffic_import before sensors. Same cron secret or admin JWT auth as score. Read yesterday and the day before, upsert brain_ebay_listing_traffic, and write brain_traffic_import_status. Delete brain_site_page_views rows older than 90 days. On scope error, store scope_missing and do not add scopes. dry_run writes nothing. Map listing_id through products.ebay_listing_id.

Exit when: the mode runs before sensors, honors dry_run, and records scope_missing; phase 5 Done.
Do not: deploy; change a listing; add scopes.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 5 -Status Done -Chain
Then stop.
```

## Phase 6 — Storefront tracker

```text
Do KK brain/traffic-impressions phase 6. Wave 5 parallel B. Edit the tracker, product page script, and public pages that already load the Meta pixel.

Read: README site locks; PHASES phase 6; js/shared/metaPixel.js; js/product/index.js; js/config/env.js.

Do: Add js/shared/siteTraffic.js. After load, skip /pages/admin paths and user agents matching bot, crawl, spider, slurp, or preview. Send path, product code when known, referrer host, and session key kk_site_sid from localStorage. Call record_site_page_view. Include the script on each public page that already loads js/shared/metaPixel.js. From js/product/index.js, send product.code after the product loads. Ignore a failed write.

Exit when: the tracker skips admin and bots, those pages include the script, and node --check js/shared/siteTraffic.js exits 0; phase 6 Done.
Do not: store email or IP; block render; push to main; edit the Traffic tab.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 6 -Status Done -Chain
Then stop.
```

## Phase 7 — Traffic section

```text
Do KK brain/traffic-impressions phase 7. Wave 5 parallel B. Edit the Brain tab files only.

Read: README display lock; PHASES phase 7; js/admin/brain/index.js; pages/admin/brain.html; js/admin/brain/scores.js.

Do: Add tab id traffic in js/admin/brain/index.js, create js/admin/brain/traffic.js, and add the tab control in pages/admin/brain.html. Read v_brain_traffic_summary. Show site page views, sessions, per-product views, and eBay impressions, views, click-through, and conversion. Keep the tab read-only. Escape database strings.

Exit when: the tab reads the summary view, and node --check exits 0 for index.js and traffic.js; phase 7 Done.
Do not: add a marketplace button; push to main; edit siteTraffic.js.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 7 -Status Done -Chain
Then stop.
```

## Phase 8 — Score use

```text
Do KK brain/traffic-impressions phase 8. SOLO.

Read: README score locks; PHASES phase 8; supabase/functions/_shared/brainScore.ts; supabase/functions/_shared/brainScoreCore.ts.

Do: Load trailing 90-day eBay impressions and site product views when the tables exist. Keep weights unchanged. Set COEFFICIENTS_VERSION to 2026-12-v3. Apply conversion only when the 90-day count is at least 50. conversion_rate = min(1, units_90d / count). conversion_score = clamp(conversion_rate / 0.05 * 100, 0, 100). Listing becomes 0.5 * completeness + 0.5 * conversion_score. Below 50, keep completeness and mark thin_sample. Set traffic_issue to weak_conversion when count is at least 1000 and units_90d is 0. Set low_visibility when count is below 200, units_90d is 0, and age is at least 14 days. Missing tables or scope_missing leave ctr and conv unwired and invent no counts. Write scripts/brain/44-traffic-impressions-selftest.mjs. The fixture with 10000 impressions and 0 sales must score below the fixture with 200 impressions and 100 sales when other inputs match.

Exit when: the new self-test exits 0 and the plan 43 self-test exits 0; phase 8 Done.
Do not: change weights; invent counts; deploy.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 8 -Status Done -Chain
Then stop.
```

## Phase 9 — Cron files

```text
Do KK brain/traffic-impressions phase 9. SOLO.

Read: README cron lock; PHASES phase 9; scripts/supabase/brain-sku-score-cron.sql; scripts/supabase/schedule-brain-sku-score-cron.mjs.

Do: Write scripts/supabase/brain-traffic-import-cron.sql and scripts/supabase/schedule-brain-traffic-import-cron.mjs for job brain-traffic-import-nightly at 01:30 America/New_York, body {"mode":"traffic_import"}, timeout_milliseconds := 60000, and placeholder __CRON_SECRET__ only. Run the scheduler with --print.

Exit when: both files exist, contain no real secret, and --print exits 0 with the secret redacted; phase 9 Done.
Do not: schedule the live cron; print secrets.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 9 -Status Done -Chain
Then stop.
```

## Phase 10 — Runbook

```text
Do KK brain/traffic-impressions phase 10. SOLO.

Read: README; PHASES phase 10; docs/ops/brain-sku-score.md.

Do: Write docs/ops/brain-traffic.md covering site fields, exclusions, eBay metrics, scope_missing, score rules, 90-day event retention, and the nightly cron. Link it from the plan README. Note COEFFICIENTS_VERSION 2026-12-v3 in docs/ops/brain-sku-score.md.

Exit when: the runbook exists and is linked, and the score runbook names 2026-12-v3; phase 10 Done.
Do not: deploy; change weights.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 10 -Status Done -Chain
Then stop.
```

## Phase 11 — Offline proof

```text
Do KK brain/traffic-impressions phase 11. SOLO.

Read: PHASES phase 11.

Do: Run node scripts/brain/44-traffic-impressions-p4-selftest.mjs, node scripts/brain/44-traffic-impressions-selftest.mjs, node scripts/brain/43-sku-score-accuracy-selftest.mjs, node --check js/shared/siteTraffic.js, and node --check js/admin/brain/traffic.js. Write docs/plans/brain/44-traffic-impressions/EVIDENCE.md with those commands and exit codes.

Exit when: every listed command exits 0 and EVIDENCE.md lists them; phase 11 Done.
Do not: apply SQL; deploy; call eBay.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 11 -Status Done -Chain
Then stop.
```

## Phase 12 — Apply schema (GATED)

```text
Do KK brain/traffic-impressions phase 12. SOLO. Owner go required.

Read: PHASES phase 12; supabase/migrations/20270229_brain_traffic_impressions.sql; scripts/supabase/brain-traffic-selftest.sql.

Do:
1. Confirm phase 11 is Done.
2. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270229_brain_traffic_impressions.sql
3. node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-traffic-selftest.sql --expect-error brain_traffic_selftest_passed
4. node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_site_page_views,brain_site_traffic_daily,brain_ebay_listing_traffic,brain_traffic_import_status --views v_brain_traffic_summary
5. Record the commands and results in EVIDENCE.md.

Exit when: the tables exist, the self-test passed and rolled back, the RLS audit passed, and EVIDENCE.md is updated; phase 12 Done.
Do not: run supabase db push; deploy; print secrets.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 12 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 13 — Deploy import (GATED)

```text
Do KK brain/traffic-impressions phase 13. SOLO. Owner go required.

Read: PHASES phase 13; EVIDENCE.md; supabase/config.toml.

Do:
1. Confirm phase 12 is Done.
2. Record the current brain-ebay-pulse version from supabase functions list --project-ref yxdzvzscufkvewecvagq.
3. Confirm the config.toml function count is unchanged.
4. supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt
5. node scripts/supabase/invoke-brain-pulse.mjs --unauth-check
6. Record the deploy and the 401 result in EVIDENCE.md.

Exit when: unauthenticated invoke returns 401, function count is unchanged, and evidence is updated; phase 13 Done.
Do not: run the live Analytics read; push to main; print secrets; run functions download in the repo root.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 13 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 14 — First traffic read (GATED)

```text
Do KK brain/traffic-impressions phase 14. SOLO. Owner go required for the live Analytics read.

Read: PHASES phase 14; EVIDENCE.md.

Do:
1. Confirm phase 13 is Done.
2. Invoke brain-ebay-pulse with mode traffic_import and dry_run false, using the existing invoke script or the cron secret path already used for mode score.
3. Read brain_traffic_import_status and the stored traffic counts with brain-exec-sql.mjs SELECT queries.
4. Record stored row counts, or scope_missing when the token lacks analytics access. Do not add scopes. A recorded scope miss still completes this phase.
5. Write the result to EVIDENCE.md. Do not write token text.

Exit when: an import status row exists and EVIDENCE.md records counts or scope_missing; phase 14 Done.
Do not: change a listing; add scopes; print tokens.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 14 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 15 — Push tracker and Traffic tab (GATED)

```text
Do KK brain/traffic-impressions phase 15. SOLO. Owner go required for the push to main.

Read: PHASES phase 15.

Do: Confirm phase 14 is Done. Push only js/shared/siteTraffic.js, js/product/index.js, the public pages that include the tracker, js/admin/brain/index.js, js/admin/brain/traffic.js, and pages/admin/brain.html. Record those paths in EVIDENCE.md. Leave unrelated dirty files unstaged.

Exit when: only those files are pushed and EVIDENCE.md records the push; phase 15 Done.
Do not: push unrelated files. PUSH SAFEGUARD (2026-12-15): plan 44 work lives in Justin's local checkout, which is stale (base 858ce1f, before plans 57/32 and the Performance fixes). Push ONLY from a temp worktree off origin/main, no force. Never copy the local brain.html, js/admin/brain/index.js or js/admin/brain/tabs.js over main: that would revert the Performance tab (plan 57), the seasons mount (plan 32) and the ?v= script versions + Performance fallback (dc96be2). Instead start from origin/main and merge only the Traffic additions: the traffic loader line in index.js, "traffic" in TAB_IDS in tabs.js (keep "performance" and the scores alias), and the Traffic tab button + panel in brain.html (keep Performance, seasons mount, ?v= tags and fallback). After merging, confirm brain.html still has tab-performance, data-seasons-mount and ?v=, and run the plan 56 and 57 selftests.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 15 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 16 — Score dry run and write (GATED)

```text
Do KK brain/traffic-impressions phase 16. SOLO. Owner go required.

Read: PHASES phase 16; EVIDENCE.md.

Do:
1. Confirm phase 15 is Done.
2. If score code changed after the phase 13 deploy, deploy brain-ebay-pulse again with --no-verify-jwt and confirm unauthenticated invoke returns 401.
3. node scripts/supabase/invoke-brain-pulse.mjs --mode score --dry-run
4. Confirm the dry run wrote 0 score rows.
5. node scripts/supabase/invoke-brain-pulse.mjs --mode score
6. Record whether impressions were unwired or used, and confirm Amazon stays unscored.

Exit when: the dry run wrote 0 rows, the live write is recorded, and Amazon stays unscored; phase 16 Done.
Do not: invent traffic counts; change a listing; print secrets.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 16 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 17 — Schedule import cron (GATED)

```text
Do KK brain/traffic-impressions phase 17. SOLO. Owner go required.

Read: PHASES phase 17; scripts/supabase/schedule-brain-traffic-import-cron.mjs.

Do:
1. Confirm phase 16 is Done.
2. node scripts/supabase/schedule-brain-traffic-import-cron.mjs --print
3. Confirm the secret is redacted.
4. node scripts/supabase/schedule-brain-traffic-import-cron.mjs
5. node scripts/supabase/brain-exec-sql.mjs --query "SELECT jobid, jobname, schedule, active FROM cron.job WHERE jobname = 'brain-traffic-import-nightly'"
6. Record the job row in EVIDENCE.md.

Exit when: the cron row exists and is active, and no secret was printed; phase 17 Done.
Do not: print CRON_SECRET; schedule before phase 16.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 17 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 18 — Close

```text
Do KK brain/traffic-impressions phase 18. SOLO.

Read: README, PHASES, EVIDENCE.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1–17 are Done and EVIDENCE.md has the gated proofs. Set Status Done (YYYY-MM-DD) and Auto-chain off on this README, and Done (YYYY-MM-DD) on docs/plans/README.md, docs/plans/brain/README.md, and docs/plans/roadmap.md.

Exit when: the four Status values are Done with the date and Auto-chain is off; phase 18 Done.
Do not: close with an open gated proof; start the next plan code; push to main.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 18 -Status Done
Then stop.
```
