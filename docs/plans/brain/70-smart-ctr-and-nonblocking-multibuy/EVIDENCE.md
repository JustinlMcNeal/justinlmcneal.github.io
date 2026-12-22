# Evidence — plan 70 smart CTR and non-blocking multi-buy

## Phase 7 — selftests + live-DB dry run (2026-12-21 ET)

Read-only. Diagnosis: `runListingDiagnose({ dryRun: true })` with rules v2 over `supabaseDiagnosisIo` (writer throws). Multi-buy: `runQtyMultiBuyAuto({ dryRun: true })`. Script `scripts/brain/70-live-dry-run.mjs` blocks non-GET Supabase calls and every non-Supabase host. Not deployed; local code against live DB.

- Row counts before / after: brain_experiments 98 / 98; brain_act_log 172 / 172; brain_listing_diagnoses 96 / 96 -> **no change (no write)**
- Blocked calls (writes or non-Supabase hosts): none
- Diagnosis: active_listings 48, rows 48, excluded none, missing listing id none, marketplace_writes 0, written 0
- Causes (new): open_experiment 25, stock_mismatch 12, label_cost 7, under_floor 2, healthy 1, visibility_first 1
- Causes (stored 2026-12-21, rules v1): open_experiment 29, stock_mismatch 12, label_cost 7
- CTR basis: total_fallback 43, category:45230 4, store 1; thin (fallback to total-CTR rule): 43; CTR-exhausted: none

### Before vs after cause

| SKU | Listing | Old cause / lever | New cause / lever | CTR basis | Thin | Exhausted |
|---|---|---|---|---|---|---|
| KK-0067 | 377636106571 | stock_mismatch / none | stock_mismatch / none | store | no | no |
| KK-0023 | 377590225264 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-0070 | 377636114709 | open_experiment / none | open_experiment / none | category:45230 | no | no |
| KK-0046 | 377734149735 | stock_mismatch / none | stock_mismatch / none | total_fallback | yes | no |
| KK-0016 | 377143627739 | stock_mismatch / none | stock_mismatch / none | category:45230 | no | no |
| KK-0035 | 377146255310 | stock_mismatch / none | stock_mismatch / none | total_fallback | yes | no |
| KK-0072 | 377636116160 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-0001 | 377129618512 | stock_mismatch / none | stock_mismatch / none | total_fallback | yes | no |
| KK-0002 | 377131571269 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-0006 | 377194487652 | open_experiment / none | under_floor / none **(changed)** | total_fallback | yes | no |
| KK-0008 | 377134702047 | label_cost / none | label_cost / none | total_fallback | yes | no |
| KK-0009 | 377734151055 | open_experiment / none | under_floor / none **(changed)** | total_fallback | yes | no |
| KK-0010 | 377143510077 | open_experiment / none | healthy / none **(changed)** | total_fallback | yes | no |
| KK-0012 | 377143531211 | stock_mismatch / none | stock_mismatch / none | total_fallback | yes | no |
| KK-0013 | 377245723509 | label_cost / none | label_cost / none | total_fallback | yes | no |
| KK-0014 | 377730092189 | stock_mismatch / none | stock_mismatch / none | total_fallback | yes | no |
| KK-0015 | 377734156082 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-0016B | 377707627098 | stock_mismatch / none | stock_mismatch / none | total_fallback | yes | no |
| KK-0017 | 377143665432 | label_cost / none | label_cost / none | category:45230 | no | no |
| KK-0017B | 377707625653 | stock_mismatch / none | stock_mismatch / none | category:45230 | no | no |
| KK-0018 | 377734144004 | label_cost / none | label_cost / none | total_fallback | yes | no |
| KK-0019 | 377734144362 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-0020 | 377734147013 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-0022 | 377739776138 | label_cost / none | label_cost / none | total_fallback | yes | no |
| KK-0028 | 377326095496 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-0029 | 377734153825 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-0031 | 377730091138 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-0032 | 377326080162 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-0039 | 377127470760 | label_cost / none | label_cost / none | total_fallback | yes | no |
| KK-0041 | 377734151917 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-0042 | 377734148466 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-0043 | 377734144898 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-0045 | 377734157491 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-0051 | 377734161279 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-0059 | 377300355552 | label_cost / none | label_cost / none | total_fallback | yes | no |
| KK-0059B | 377707624776 | stock_mismatch / none | stock_mismatch / none | total_fallback | yes | no |
| KK-0067-0069B | 377722042996 | stock_mismatch / none | stock_mismatch / none | total_fallback | yes | no |
| KK-0067B | 377740840004 | stock_mismatch / none | stock_mismatch / none | total_fallback | yes | no |
| KK-0069 | 377636107901 | open_experiment / none | visibility_first / none **(changed)** | total_fallback | yes | no |
| KK-0071 | 377636104023 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-0073 | 377636110049 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-0099 | 377734157641 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-1012 | 377734145956 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-1013 | 377734156522 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-1052 | 377734152462 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK-1053 | 377734155503 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK_0064 | 377636426744 | open_experiment / none | open_experiment / none | total_fallback | yes | no |
| KK_0066 | 377194469550 | open_experiment / none | open_experiment / none | total_fallback | yes | no |

- KK-0070: old open_experiment -> new open_experiment (left healthy: yes)

### Raw vs smoothed search CTR near threshold (within ±40% of threshold, judged listings)

| SKU | Search imp | Search views | Days | Raw | Smoothed | Prior | Benchmark | Floor | Threshold | Basis | Cause |
|---|---|---|---|---|---|---|---|---|---|---|---|
| KK-0070 | 370 | 8 | 8 | 2.16% | 2.00% | 1.42% | 1.68% | 1.50% | 1.50% | category:45230 | open_experiment |
| KK-0046 | 154 | 2 | 8 | 1.30% | — | 1.19% | 1.52% | 1.50% | 1.50% | total_fallback | stock_mismatch |
| KK-0016 | 328 | 5 | 8 | 1.52% | 1.50% | 1.42% | 1.68% | 1.50% | 1.50% | category:45230 | stock_mismatch |
| KK-0013 | 59 | 1 | 8 | 1.69% | — | 1.19% | 1.52% | 1.50% | 1.50% | total_fallback | label_cost |
| KK-0016B | 85 | 1 | 8 | 1.18% | — | 1.42% | 1.68% | 1.50% | 1.50% | total_fallback | stock_mismatch |
| KK-0017 | 367 | 3 | 8 | 0.82% | 0.95% | 1.42% | 1.68% | 1.50% | 1.50% | category:45230 | label_cost |
| KK-0017B | 200 | 2 | 8 | 1.00% | 1.14% | 1.42% | 1.68% | 1.50% | 1.50% | category:45230 | stock_mismatch |
| KK-0071 | 55 | 1 | 8 | 1.82% | — | 1.19% | 1.52% | 1.50% | 1.50% | total_fallback | open_experiment |

### Top 20: new priority_score queue vs old expected-profit order

| # | New (priority_score) | Score | Cause | Old (expected_profit) | Expected $ | Stored rank v1 |
|---|---|---|---|---|---|---|
| 1 | KK-0067 | 13.98 | stock_mismatch | KK-0067 | 13.98 | 1 |
| 2 | KK-0023 | 8.77 | open_experiment | KK-0023 | 8.77 | 2 |
| 3 | KK-0070 | 4.93 | open_experiment | KK-0070 | 4.93 | 3 |
| 4 | KK-0046 | 3.90 | stock_mismatch | KK-0046 | 3.90 | 4 |
| 5 | KK-0016 | 3.16 | stock_mismatch | KK-0016 | 3.16 | 5 |
| 6 | KK-0035 | 1.35 | stock_mismatch | KK-0035 | 1.35 | 6 |
| 7 | KK-0072 | 0.28 | open_experiment | KK-0072 | 0.28 | 7 |
| 8 | KK-0001 | 0.00 | stock_mismatch | KK_0064 | 0.00 | 8 |
| 9 | KK-0002 | 0.00 | open_experiment | KK_0066 | 0.00 | 9 |
| 10 | KK-0006 | 0.00 | under_floor | KK-0001 | 0.00 | 10 |
| 11 | KK-0008 | 0.00 | label_cost | KK-0002 | 0.00 | 11 |
| 12 | KK-0009 | 0.00 | under_floor | KK-0006 | 0.00 | 12 |
| 13 | KK-0010 | 0.00 | healthy | KK-0008 | 0.00 | 13 |
| 14 | KK-0012 | 0.00 | stock_mismatch | KK-0009 | 0.00 | 14 |
| 15 | KK-0013 | 0.00 | label_cost | KK-0010 | 0.00 | 15 |
| 16 | KK-0014 | 0.00 | stock_mismatch | KK-0012 | 0.00 | 16 |
| 17 | KK-0015 | 0.00 | open_experiment | KK-0013 | 0.00 | 17 |
| 18 | KK-0016B | 0.00 | stock_mismatch | KK-0014 | 0.00 | 18 |
| 19 | KK-0017 | 0.00 | label_cost | KK-0015 | 0.00 | 19 |
| 20 | KK-0017B | 0.00 | stock_mismatch | KK-0016B | 0.00 | 20 |

- Rows with null priority_score: 0

### Lever check

- low_ctr rows: 0 (none)
- low_ctr rows naming gallery photo, description, or item specifics: **0**
- low_conversion: none

### Thin search data flips

- Listings on the total-CTR fallback whose cause changed: KK-0006 open_experiment->under_floor, KK-0009 open_experiment->under_floor, KK-0010 open_experiment->healthy, KK-0069 open_experiment->visibility_first

### Multi-buy auto scan (dry run)

- ok true, enabled true, scanned 48, planned 0, written 0, errors none
- Planned: none
- Skips by reason: multi_variation_skip 22, open_revive_step 3, already_has_multi_buy 8, floor_no_room_at_5pct 8, open_price_experiment 4, diagnosis_family_excluded 1, stock_below_2 2
- Diagnosis gate: {"held":null,"skipped":{"family_excluded":1}}
- Qty lower (same run, dry): planned 0, written 0

### Open multi_buy experiments to cancel in phase 8 (closed reason plan70_hygiene)

| Experiment id | SKU | Status | Created | Test |
|---|---|---|---|---|
| 13352a23-7e10-4a79-abed-6739540b9820 | KK-0029 | active | 2026-12-15 | no |
| 01c8e57b-0b0f-43ed-8bae-48c7e38ebc6a | KK-0070 | active | 2026-12-15 | no |


### Suites and type check (phase 7)

| Suite | Exit | Result |
|---|---|---|
| 70-ctr-benchmark-selftest.mjs | 0 | 16 passed, 0 failed |
| 70-priority-selftest.mjs | 0 | 10 passed, 0 failed |
| 70-ctr-exhaustion-selftest.mjs | 0 | 25 passed, 0 failed |
| 70-diagnosis-ctr-selftest.mjs | 0 | 8 passed, 0 failed |
| 70-multibuy-hygiene-selftest.mjs | 0 | 24 passed, 0 failed |
| 66-listing-diagnosis-selftest.mjs | 0 | 66 passed, 0 failed |
| 66-listing-multibuy-pack-consumer-selftest.mjs | 0 | 22 passed, 0 failed |
| 67-data-stops-selftest.mjs | 0 | 50 passed, 0 failed |
| 64-family-cause-gate-selftest.mjs | 0 | 32 passed, 0 failed |

- Type check: Node v24.15.0 `node --check` exit 0 on listingCtrBenchmarkCore, listingCtrExhaustionCore, listingPriorityCore, listingDiagnosisCore, listingDiagnosisMode, listingDiagnosisMultiBuyPackConsumer, brainQtyMultiBuyAuto, brainQtyMultiBuyCore (.ts).
- Dry-run script `scripts/brain/70-live-dry-run.mjs` exit 0 (no write, no blocked call, no low_ctr lever violation). It maps the Deno `https://esm.sh/@supabase/supabase-js@2` import to the npm package and stubs the two live-write sync modules (`inventoryEbaySyncUtils.ts`, `inventoryEbayVariationSyncUtils.ts`) to throw, so no eBay path can run. Migration 20270258 objects were already present in the DB (config table, `v_brain_search_ctr_30d`, `priority_score` column) at run time.
- Local code against the live DB, not the deployed function: the deployed pulse still runs rules v1 until phase 8 deploys.

### Notes on the dry run

- The 4 changed causes (KK-0006, KK-0009 open_experiment -> under_floor; KK-0010 -> healthy; KK-0069 -> visibility_first) are **not** caused by thin search data: their only open experiments (price x3, title x1) were cancelled with `owner_stop_v1` at 2026-12-21 7:22 PM ET, after the stored v1 rows were written. None moved into or out of low_ctr / low_conversion.
- KK-0070 is not healthy: it stays `open_experiment` because its one open experiment is the `multi_buy` row 01c8e57b (to be cancelled in phase 8). Its search CTR is judged on category 45230 (4 usable listings): raw 2.16%, smoothed 2.00% vs threshold 1.50% (floor binds over 0.7 x 1.68%) -> CTR ok, so once the multi_buy slot clears it cannot be named low_ctr.
- Only 5 of 48 listings meet the 200 search impressions / 7 days minimum (4 category 45230, 1 store); 43 use the total-CTR fallback. No low_ctr rows today; no CTR-exhausted listings.
- Multi-buy hygiene dry run planned 0 (8 already have a multi-buy, 22 multi-variation, 8 floor no room at 5%, 4 open price experiment, 3 open revive step, 2 stock below 2, 1 family excluded); 0 writes, no errors.


## Phase 8 — Deploy + retire + live proof (2026-12-21 ET)

Justin's go received in chat at 2026-12-21 10:05 PM ET ("go brain/70 phase 8").

### 1. Edge function deploys + ACTIVE / unauth 401 checks

- `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` -> deployed, `ACTIVE`, version `82`, updated `2026-12-22 03:09:32 UTC` (2026-12-21 10:09 PM ET).
- `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` -> deployed, `ACTIVE`, version `69`, updated `2026-12-22 03:09:36 UTC` (2026-12-21 10:09 PM ET).
- Unauthenticated POST checks (`node scripts/supabase/invoke-brain-pulse.mjs --fn <fn> --unauth-check`):
  - `brain-ebay-pulse` -> `401` (PASS)
  - `brain-safe-act` -> `401` (PASS)

### 2. Cancel open `multi_buy` experiments + live promotion read-back

- Cancelled all **2** open (`status = 'active'`) `multi_buy` experiments via `node scripts/supabase/brain-exec-sql.mjs` with `status = 'cancelled'`, `closed_reason = 'plan70_hygiene'`, `closed_at = 2026-12-22T03:10:13.331Z` (2026-12-21 10:10 PM ET):
  - `01c8e57b-0b0f-43ed-8bae-48c7e38ebc6a` — `KK-0070` (promo `1616584814407@EBAY_US`)
  - `13352a23-7e10-4a79-abed-6739540b9820` — `KK-0029` (promo `1616585532307@EBAY_US`)
- Verified remaining open `multi_buy` experiments: `0`.
- Live promotion read-back via `ebay-manage-listing` (`action: "get_volume_discount"`) — **0 promotions ended or edited**:
  - `KK-0070` `1616584814407@EBAY_US` -> HTTP `200`, `status: "RUNNING"`, `type: "VOLUME_DISCOUNT"`, Buy 2 save `10%` (intact)
  - `KK-0029` `1616585532307@EBAY_US` -> HTTP `200`, `status: "RUNNING"`, `type: "VOLUME_DISCOUNT"`, Buy 2 save `8%` (intact)

### 3. Live multi-buy hygiene pass

- Invoked deployed `brain-ebay-pulse` v82: `node scripts/supabase/invoke-brain-pulse.mjs --body '{"mode":"evaluate","skip_fire_sale":true,"skip_revive":true}'` -> HTTP `200`, `ok: true`, `dry_run: false`, `qty_multibuy_auto.ok: true`.
- `qty_multibuy_auto.multi_buy`: `enabled: true`, `scanned: 48`, `planned: []`, `written: []`, `errors: []`.
- Skip breakdown across all 48 active eBay listings: `multi_variation_skip: 22`, `already_has_multi_buy: 8`, `floor_no_room_at_5pct: 8`, `open_price_experiment: 4`, `open_revive_step: 3`, `stock_below_2: 2`, `diagnosis_family_excluded: 1` (48/48).
- Row counts before / after: `brain_experiments` `98 / 98` (0 created); `brain_act_log` (`act_type = 'ebay_bundle_discount'`) `8 / 8` (0 created).
- Live undo note: because 0 new promotions were planned on today's catalog (every eligible non-variation SKU with room above the plan 65 hard floor already has a multi-buy, has an open price experiment/revive step, stock < 2, or family exclusion), 0 new promotions were written and 0 live promotions were ended (respecting the "never end or edit any existing promotion" rule). Hygiene no-experiment + `source: "multi_buy_hygiene"` + undo metadata contract verified by `node scripts/brain/70-multibuy-hygiene-selftest.mjs` (`24 passed, 0 failed`).

### 4. Live nightly diagnosis + KK Listings review

- Invoked deployed `brain-ebay-pulse` v82: `node scripts/supabase/invoke-brain-pulse.mjs --body '{"mode":"listing_diagnose"}'` -> HTTP `200`, `ok: true`, `dry_run: false`, `diag_date: "2026-12-21"`, `written: 48`, `marketplace_writes: 0`.
- DB verification (`brain_listing_diagnoses WHERE diag_date = '2026-12-21'`):
  - `rules_version = 2`: **48 / 48** rows; `priority_score` set on **48 / 48** (7 positive: `KK-0067` 13.98, `KK-0023` 8.77, `KK-0070` 4.93, `KK-0046` 3.90, `KK-0016` 3.16, `KK-0035` 1.35, `KK-0072` 0.28).
  - Queue order: actionable `rank 1` (`KK-0029`, `visibility_first` / `category`, freed from its cancelled `multi_buy` experiment), followed by non-actionable rows ordered by `priority_score` descending (`rank 2..8` = 13.98 down to 0.28).
  - `KK-0070` freed from `open_experiment` -> `healthy`, `rank 4`, `priority_score = 4.93`, `ctr_basis = category:45230`, `smoothed_search_ctr = 0.020049`.
  - Causes: `open_experiment: 23`, `stock_mismatch: 12`, `label_cost: 7`, `healthy: 2`, `under_floor: 2`, `visibility_first: 2`.
  - `ctr_basis`: `total_fallback: 43`, `category:45230: 4`, `store: 1`.
- KK Listings review: reset today's `review_status` to `pending` and invoked `node scripts/supabase/invoke-brain-pulse.mjs --body '{"mode":"listing_review"}'` -> HTTP `200`, `ok: true`, `reviewer: "smojo"`, `status: "reviewed"`, `rows: 48`, `pending: 48`, `written: 48`, `refused: []`, `marketplace_writes: 0`; DB confirmed all 48 rows `review_status = 'confirmed'` at `2026-12-22T03:15:58.699Z` (2026-12-21 10:15 PM ET).
