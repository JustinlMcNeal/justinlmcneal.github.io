# Plan 13 restock-parcel — EVIDENCE

## Phase 10 — Apply SQL + self-test (GATED) — 2026-12-08 (ET)

Run by Smojo via local CLI under Auto-run-gated: on (owner standing go 2026-12-07). No deploy, no bell post, no supplier/marketplace call, no `supabase db push`.

1. Apply: `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20261225_brain_restock_cover.sql`
   -> `APPLIED: supabase/migrations/20261225_brain_restock_cover.sql (rows=0)`
2. Self-test: `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-restock-selftest.sql --expect-error brain_restock_selftest_passed`
   -> `PASS: scripts/supabase/brain-restock-selftest.sql rolled back with expected message: brain_restock_selftest_passed` (0 rows persisted)
3. Grants (pg_proc / has_function_privilege):

| function | anon | public | authenticated | service_role | security definer |
|---|---|---|---|---|---|
| brain_restock_cover | false | false | true | true | false (INVOKER) |
| brain_restock_cash_cap | false | false | true | true | false (INVOKER) |
| parcel_planner_restock_suggestions (unchanged) | false | false | true | true | false |

4. Drift check (`brain-restock-check.sql`, SELECT-only): candidate_count 4 (7d: 3), zero_sellable 3, suggested_units_total 9, missing_weight 0, missing_cny_price 1, single_unit_overweight 0, profit_30d_cents 2423, soft_cap_usd 12.12, do_not_list_leak 0, virtual_parent_leak 0, contract_bad 0, revive_board_present true, push_prefs_present true.

Exit: functions live; self-test rolled back; anon denied.


## Phase 11 — Deploy + calibrate (GATED) — 2026-12-08 (ET)

Run by Smojo via local CLI under Auto-run-gated: on (owner standing go 2026-12-07). No store run, no email/push, no supplier/marketplace call.

1. Function count: config.toml 18 [functions.*] blocks; supabase/functions 101 dirs (excl. _shared) — unchanged from Phase 1 (no new function).
2. Deploy: supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt -> "Deployed Functions on project yxdzvzscufkvewecvagq: brain-ebay-pulse" (exit 0).
3. Fail-closed: invoke-brain-pulse.mjs --unauth-check -> PASS: unauthenticated POST brain-ebay-pulse -> 401.
4. Calibrate: invoke-brain-pulse.mjs --mode restock -> HTTP 200, ok, compute_only true, written 0, meta.writes 0.
   Write check (before -> after): brain_notifications 67 -> 67 (latest id unchanged), brain_decisions 77 -> 77.

Calibration JSON (summary):

    {
      "item": { "id": "restock-parcel", "theme": "restock", "severity": "warn", "title": "Restock parcel: nothing fillable", "payload": { "lines": [], "physical_g": 0, "charged_g": 0, "cash_usd": 0, "soft_cap_usd": 12.12, "trial_slots": 2 x 3.03, "themed_slots": 1 x 1.52 (christmas), "reason": "empty_after_filters" } },
      "meta": {
        "status": "warn", "reason": "empty_after_filters", "today_et": "2026-12-08", "cover_days": 45,
        "candidates_total": 4, "candidates_after_filters": 4,
        "excluded_stop_restocking": [], "excluded_score": [],
        "skipped": [{ "code": "KK-0035", "reason": "missing_unit_price_cny" }], "dropped": [],
        "caps": { "profit_30d_usd": 24.23, "soft_cap_usd": 12.12, "trial_reserve_usd": 6.06, "themed_budget_usd": 1.52, "hard_cap_grams": 8500 },
        "totals": { "units": 0, "charged_grams": 0, "cash_usd": 0, "expected_profit_usd": 0 },
        "holiday": { "open": true, "holiday": "christmas", "days_until": 17, "beanie": true },
        "model_source": "fitted", "fit_samples": 6, "model": { "fixedCny": 392.65, "perKgCny": 27.36, "volumeFactor": 1.263, "fxRate": 7.21 },
        "sources": { "cover": "ok", "cash_cap": "ok", "parcel_fit": "ok", "sku_scores": "ok", "revive_board": "ok" },
        "writes": 0
      }
    }

Calibration note: projected weight/cash = 0 g / $0. The soft cap ($12.12 = 50% of $24.23 30d profit), minus the ~$6 trial reserve, leaves too little room for a positive-profit line once the fitted parcel fixed fee (~¥393) is counted. KK-0035 needs a last CNY unit price. The proposal correctly warns rather than inventing lines.

Exit: deploy clean; 401 holds; mode:"restock" wrote 0; calibration recorded.



## Phase 12 — Live store smoke (GATED) — 2026-12-08 (ET)

Run by Smojo via local CLI under Auto-run-gated: on (owner standing go 2026-12-07). Zero marketplace writes, zero spend, zero customer email/push, no push to main.

1. Store run #1: `node scripts/supabase/invoke-brain-pulse.mjs --mode store` (non-dry) -> HTTP 200, ok, created_for_date 2026-12-08, row_count 10, written 2, skipped_existing 8, decisions_created 2, decision_errors [], push: 1 admin digest (theme velocity, owner device only; restock is warn so not pushed).
2. Restock bell row (sensor `sensorRestockParcel` emitted it on the store path):
   - bell id `d3d0e8cc-afe5-47fa-9b79-15513d964cb5`, dedupe_key `2026-12-08:restock-parcel`, theme `restock`, severity `warn`
   - payload: reason `empty_after_filters`, lines 0, physical_g 0, charged_g 0 (<= 8500), cash_usd 0 (<= soft_cap_usd 12.12 and <= $500 cap), trial_slots 2 x $3.03, url `/pages/admin/parcelImports.html#parcelPlanner`
   - decision id `5c00d96d-994f-4140-ba50-01fc2c2ebfea` (store `buildProposalRow` path), lever `restock_parcel`, status `proposed`; bell.decision_id linked.
   - Honest outcome = explicit warn `empty_after_filters` (same as Phase 11 calibration: $12.12 soft cap minus ~$6 trial reserve cannot cover the fitted ~¥393 parcel fixed fee with positive profit; KK-0035 missing CNY price).
3. Store run #2 same ET date: written 0, skipped_existing 10, decisions_created 0, decisions_linked_existing 0, push skipped (no_fresh_action).
   Counts before -> after run #2: restock bell rows 1 -> 1, restock-parcel decisions 1 -> 1, brain_decisions 79 -> 79, brain_notifications 69 -> 69. Idempotent.
4. External calls: none to supplier or marketplace. `parcelProposal.ts` / `parcelProposalCore.ts` / `brainPulseSensors.ts` contain no fetch / eBay / Amazon / supplier calls (grep clean); the only outbound call in run #1 was the existing owner admin digest push (send-push-notification, target admin). No Order/Confirm button added.

Exit: evidence complete; store decision + caps quoted; idempotent.
