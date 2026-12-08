# KK Brain analytics views — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/analytics-views phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/26-analytics-views-pN-selftest.mjs`.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/analytics-views phase 1. SOLO.

Read: this README + PHASES phase 1; ENDGAME plan 26; supabase/functions/_shared/brainPulseSensors.ts; docs/plans/brain/06-sku-score/README.md; scripts/supabase/brain-notifications-cron.sql; confirm brainLog.ts and brain_sku_scores exist.

Do: If plan 05 or 06 is not Done, or those files are missing, stop and leave this plan Not started. Otherwise mark this plan, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active. Under "Phase 1 findings" name each sensor and the table it reads: sensorStockSync, sensorMultiBuy, sensorListingHealth, sensorAds, sensorSoftProfit, sensorRevive, sensorVelocity. Record whether brain_settings exists and the job name brain-notifications-build-7am-et. Count function entry files.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: edit sensors; apply SQL; call eBay; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 - Baseline query file

```text
Do KK brain/analytics-views phase 2.

Read: README findings; PHASES phase 2; brainPulseSensors.ts.

Do: Write COST.md with the current SELECT shape for each of the seven sensors and an EXPLAIN template for each. Mark the nightly pulse light. Do not execute the templates.

Exit when: COST.md lists seven sensors and contains no live output; phase 2 is Done.
Do not: run EXPLAIN on live; add an index; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Velocity view

```text
Do KK brain/analytics-views phase 3.

Read: README; PHASES phase 3; v_ebay_product_recent_sales (product_code, sold_at, quantity).

Do: One migration, next free prefix. Create v_brain_sku_velocity with security_invoker = true. Columns: product_code, units_30d, units_90d, last_sold_at. Revoke ALL from anon and public. Grant SELECT to authenticated and service_role.

Exit when: the file exists and has no anon grant; phase 3 is Done.
Do not: apply it; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Profit-per-unit view

```text
Do KK brain/analytics-views phase 4.

Read: README; PHASES phase 4; plan 06 profit rule; v_ebay_order_profit.

Do: One migration. Create v_brain_sku_profit_unit, security_invoker. Profit cents only when finance_status is complete or estimated_no_ad_fee and COUNT(DISTINCT product_code) = 1. Drop line_items_raw.product_id IS NULL via the orders_raw session bridge. Multi-line orders set profit null and still count in units_30d_multiline. Same grants as phase 3. Do not prorate.

Exit when: the file keeps multi-line profit null; phase 4 is Done.
Do not: apply it; add a Stripe fee; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Listing-health view

```text
Do KK brain/analytics-views phase 5.

Read: README; PHASES phase 5; sensorListingHealth in brainPulseSensors.ts.

Do: One migration. Create v_brain_listing_health, security_invoker. Active eBay products with ebay_do_not_list false, a boolean for an image (primary_image_url, catalog_image_url, or an active product_gallery_images row), and name length. Same grants. Do-not-list rows are absent.

Exit when: the file excludes ebay_do_not_list; phase 5 is Done.
Do not: apply it; call the eBay Analytics API; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Stock and cover view

```text
Do KK brain/analytics-views phase 6.

Read: README; PHASES phase 6; get_channel_sync_available_qty; inventory_bundle_rules; plan 13 README if present.

Do: One migration. Create v_brain_sku_cover, security_invoker. Sellable qty from get_channel_sync_available_qty. Days of cover from units_30d / 30, or units_90d / 90 when units_30d is 0. Skip ebay_do_not_list and live virtual parents (rule_type virtual_bundle). If brain_restock_cover already exists, comment that this view does not drop it. Same grants. Do not alter parcel_planner_restock_suggestions.

Exit when: the file exists and the old planner function is not in the migration; phase 6 is Done.
Do not: apply it; drop a plan 13 function; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Ads versus contribution view

```text
Do KK brain/analytics-views phase 7.

Read: README; PHASES phase 7; sensorAds; the phase 4 view file; ebay_finance_transactions NON_SALE_CHARGE in 20260822.

Do: One migration. Create v_brain_sku_ads, security_invoker. Columns: product code, ebay_ad_rate_pct, sellable, trailing 30d ad cents only for single-SKU orders, plus one remainder row for charges that do not map to a single SKU. Do not spread the remainder across SKUs. Same grants.

Exit when: the remainder row is explicit; phase 7 is Done.
Do not: apply it; call ebay-manage-ads; change a rate; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Compare helper

```text
Do KK brain/analytics-views phase 8.

Read: README; PHASES phase 8; the five view files; brainPulseSensors.ts.

Do: Add supabase/functions/_shared/brainAnalyticsCompare.ts. It runs the old sensor reads and the view reads and returns count diffs per sensor. No inserts. No marketplace client.

Exit when: `node scripts/brain/26-analytics-views-p8-selftest.mjs` exits 0 for that file; phase 8 is Done.
Do not: deploy; edit brainPulseSensors.ts; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 9 - Sensor flag refactor

```text
Do KK brain/analytics-views phase 9. SOLO.

Read: README; PHASES phase 9; brainPulseSensors.ts; brainAnalyticsCompare.ts.

Do: In brainPulseSensors.ts only, branch all seven sensors. Default is the old query. If brain_settings.act_type_enabled has analytics_views true, read the views. If settings cannot be read, keep the old queries. Do not edit brain-ebay-pulse. Leave the flag off in any seed you touch.

Exit when: `node scripts/brain/26-analytics-views-p9-selftest.mjs` exits 0; a search shows the default is off; phase 9 is Done.
Do not: deploy; set the flag true; edit adminNav.js; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 10 - Compare mode

```text
Do KK brain/analytics-views phase 10. SOLO.

Read: README; PHASES phase 10; brain-ebay-pulse/index.ts; brainAnalyticsCompare.ts; brainLog.ts.

Do: Add mode analytics_compare, authorized like mode store. Return the helper diffs. Write one decision (lever analytics_compare, usage_class light). Insert no bell and no listing row.

Exit when: `node scripts/brain/26-analytics-views-p10-selftest.mjs` exits 0; phase 10 is Done.
Do not: deploy; flip the flag; call eBay; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 11 - Apply and deploy (GATED: owner go)

```text
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. SOLO.

Do KK brain/analytics-views phase 11. SOLO.

Read: README; PHASES phase 11; the five view migrations; brain-ebay-pulse/index.ts.

Do: This phase is gated. Auto runs it with Justin's go. Workers do not run it. Apply the five view migrations. Deploy brain-ebay-pulse only. Confirm the deployed function count did not rise. Record an unauthenticated 401. Leave analytics_views false.

Exit when: views are live; the function is deployed; the 401 is in the README; phase 11 is Done.
Do not: run EXPLAIN; turn the flag on; call a marketplace.
Stop.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 11 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Live EXPLAIN and compare (GATED: owner go)

```text
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. SOLO.

Do KK brain/analytics-views phase 12. SOLO.

Read: COST.md; PHASES phase 12; EVIDENCE.md if it exists.

Do: This phase is gated. Auto runs it with Justin's go. Workers do not run it. Run each EXPLAIN template and one analytics_compare call. Write timings and diffs to EVIDENCE.md. Do not turn the flag on. If any sensor diff is nonzero, leave the phase Not started and name that sensor.

Exit when: EVIDENCE.md has seven timings and a zero diff; phase 12 is Done.
Do not: add an index in this phase; scrape; spend.
Stop.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 13 - Index file from evidence

```text
Do KK brain/analytics-views phase 13.

Read: EVIDENCE.md; PHASES phase 13; 20261117_brain_act_log.sql for RLS shape if you add a table.

Do: If EVIDENCE names a seq scan slower than the old query, add one migration with only those indexes. If the view is slower than the old sensor query, one cache table is allowed, RLS copied from the act log (admin read via COALESCE(public.is_admin(), false), service role all, revoke anon/public, authenticated SELECT only), refreshed from mode store, class light. If nothing qualifies, the migration is comments only and says NONE.

Exit when: the file matches EVIDENCE; phase 13 is Done.
Do not: apply it; index a column the evidence did not name; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 14 - Apply indexes and flag (GATED: owner go)

```text
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. SOLO.

Do KK brain/analytics-views phase 14. SOLO.

Read: EVIDENCE.md; the phase 13 migration; PHASES phase 14; brain_settings columns from plan 09.

Do: This phase is gated. Auto runs it with Justin's go. Workers do not run it. Apply phase 13. If it says NONE, record that and skip. Set act_type_enabled analytics_views true only when phase 12's diff is zero, and write a decision row (lever analytics_views, usage_class light). If the diff is not zero, do not flip the flag and leave this phase Not started.

Exit when: the flag is true only after a zero diff; indexes match the file; phase 14 is Done.
Do not: flip the flag on a nonzero diff; call eBay.
Stop.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 14 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 15 - Ops runbook

```text
Do KK brain/analytics-views phase 15.

Read: README; EVIDENCE.md; COST.md.

Do: Write RUNBOOK.md: the five views, how to read the analytics_views flag, what a nonzero compare means, and that brain-notifications-build-7am-et stays the only schedule. Link EVIDENCE.md from the README.

Exit when: RUNBOOK.md exists and is linked; phase 15 is Done.
Do not: deploy; change the flag; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 15 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 16 - Indexes + plan close (solo)

```text
Do KK brain/analytics-views phase 16. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-15 are Done, including gated 11, 12, and 14. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four statuses say Done (date); phase 16 is Done.
Do not: mark Done with the flag still off after a zero diff; start another plan's code.
Stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/26-analytics-views -Phase 16 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
