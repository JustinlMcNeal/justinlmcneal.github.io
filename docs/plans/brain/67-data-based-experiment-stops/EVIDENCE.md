# KK Brain data-based experiment stops — live evidence

Recorded during Phase 5 (2026-12-20, America/New_York). Authorization: `Auto-run-gated: on` in `README.md` + owner standing go for internal infra.

---

## Phase 5 (old 12) — Apply migration + deploy touched functions

- **Migration applied:** `supabase/migrations/20270253_brain_experiment_data_stops.sql` via `node scripts/supabase/brain-exec-sql.mjs --file ...` → `APPLIED (rows=0)`.
- **SQL selftest:** `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-experiment-data-stops-selftest.sql --expect-error brain_experiment_data_stops_selftest_passed` → `PASS`.
- **Read-only check:** `scripts/supabase/brain-experiment-data-stops-check.sql --split` → 5/5 passed:
  - `check_1_columns`: all 8 new columns present (`rules_version`, `funnel_step`, `stop_metric`, `sample_target`, `sample_progress`, `min_ends_at`, `cap_ends_at`, `comparison`).
  - `check_2_checks_view`: 4 CHECK constraints present; `v_brain_experiments_active` `security_invoker = true`, 11 new/expected columns present.
  - `check_3_rls`: RLS enabled; policies `brain_experiments_admin_select:SELECT, brain_experiments_service_role_all:ALL`; `anon` SELECT false on table and view; `authenticated` SELECT true on view.
- **RLS audit:** `node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_experiments --views v_brain_experiments_active` → `RLS_AUDIT_PASSED` (non-admin authenticated SELECT returned 0 rows; REST anon probes returned HTTP 401).
- **Functions deployed (touched only):**
  - `brain-ebay-pulse` (v68 → v69, deployed 2026-12-20 08:12:00 ET)
  - `brain-safe-act` (v58 → v59, deployed 2026-12-20 08:12:04 ET)
  - Note: `supabase/config.toml` had an unrelated local `[local_smtp]` edit incompatible with CLI v2.72.4; temporarily shimmed to `[inbucket]` during deploy and restored byte-for-byte immediately after.
- **Function count:** **99 before → 99 after** (unchanged; no new Edge function, no new cron).
- **Unauthenticated POST 401 checks:**
  - `node scripts/supabase/invoke-brain-pulse.mjs --fn brain-ebay-pulse --unauth-check` → `PASS: unauthenticated POST brain-ebay-pulse -> 401`
  - `node scripts/supabase/invoke-brain-pulse.mjs --fn brain-safe-act --unauth-check` → `PASS: unauthenticated POST brain-safe-act -> 401`
- **Dry evaluate (pre-conversion) no-write proof:**
  - Command: `node scripts/supabase/invoke-brain-pulse.mjs --mode evaluate --dry-run`
  - Response: `http_status: 200, ok: true, dry_run: true, evaluated: 44, held: 44, closed: 0, writes: 0, review_note.written: null, revive.rows_written: 0`.
  - `brain_experiments` BEFORE: `total_rows=98, active_rows=46, v2_rows=0, max_updated_at=2026-12-18T09:00:30.494Z, max_closed_at=2026-12-17T00:48:27.876Z`.
  - `brain_experiments` AFTER: `total_rows=98, active_rows=46, v2_rows=0, max_updated_at=2026-12-18T09:00:30.494Z, max_closed_at=2026-12-17T00:48:27.876Z` (0 writes).

---

## Phase 5 (old 13) — Switch running experiments

- **Traffic watermark at dry run:** `lastImportedDate = 2026-12-19` (ET).
- **Active rows before conversion:** **46 total** (44 non-test, 2 `is_test = true`).
- **Eligible converted to `rules_version = 2`:** **38** (21 `click / clicks / 40`, 2 `conversion / views / 200`, 15 `money / clicks / 40`). All set `min_ends_at = started_at + 7d`, `cap_ends_at = started_at + 30d`, `window_ends_at = cap_ends_at`.
- **Skipped (left on `rules_version = 1`):** **8**
  - 3 frozen coin SKUs (`KK-0067` title, `KK-0069` title, `KK-0067-0069B` multi_buy) — untouched per hard rule.
  - 3 `platform = site` price rows (`KK-0006`, `KK-0009`, `KK-0010`) — outside this plan per `RULES.md`.
  - 2 `is_test = true` rows (`KK-0013` ads, `KK-0013` ship_offer) — ignored test rows.
  - 0 active `ebay_do_not_list` rows (verified against `products.ebay_do_not_list = true`).
- **Nothing closed or reverted:** `active_total` stayed 46, `max_closed_at` unchanged at `2026-12-17T00:48:27.876Z`.
- **Post-conversion dry evaluate (v2 path + no-write proof):**
  - `node scripts/supabase/invoke-brain-pulse.mjs --mode evaluate --dry-run` → `http_status: 200, ok: true, dry_run: true, evaluated: 44, held: 44, closed: 0, writes: 0`.
  - Converted rows evaluated under `rules_version: 2` (e.g. `KK-0070`: `sample_progress=89.91, decision_reason=before_min`; `KK_0064`: `sample_progress=57.2, decision_reason=before_min`; `KK-0046`: `sample_progress=3.69, decision_reason=before_min`).
  - `brain_experiments` BEFORE vs AFTER post-conversion dry evaluate: `total_rows=98, active_total=46, active_v2=38, max_updated_at=2026-12-20T13:13:51.523Z, max_closed_at=2026-12-17T00:48:27.876Z` (identical; 0 writes).

### Dry list of all 46 active rows (computed before conversion; next review = 2026-12-21 03:00 ET)

| SKU | Platform | Lever | Test | Started (ET) | Step / Metric | Progress / Target | Min / Cap (ET) | Action & next review |
|---|---|---|---|---|---|---|---|---|
| `KK-0013` | ebay | `ads` | no | 2026-12-15 | money / clicks | 0 / 40 | 2026-12-22 / 2027-01-14 | convert → v2; next review: hold (before_min) |
| `KK-0072` | ebay | `ads` | no | 2026-12-15 | money / clicks | 0 / 40 | 2026-12-22 / 2027-01-14 | convert → v2; next review: hold (before_min) |
| `KK-0016` | ebay | `image` | no | 2026-12-17 | click / clicks | 37 / 40 | 2026-12-24 / 2027-01-16 | convert → v2; next review: hold (before_min) |
| `KK-0016B` | ebay | `image` | no | 2026-12-17 | click / clicks | 0 / 40 | 2026-12-24 / 2027-01-16 | convert → v2; next review: hold (before_min) |
| `KK-0032` | ebay | `image` | no | 2026-12-16 | click / clicks | 0 / 40 | 2026-12-23 / 2027-01-15 | convert → v2; next review: hold (before_min) |
| `KK-0039` | ebay | `image` | no | 2026-12-15 | click / clicks | 0 / 40 | 2026-12-22 / 2027-01-14 | convert → v2; next review: hold (before_min) |
| `KK-0059B` | ebay | `image` | no | 2026-12-17 | click / clicks | 0 / 40 | 2026-12-24 / 2027-01-16 | convert → v2; next review: hold (before_min) |
| `KK-0099` | ebay | `image` | no | 2026-12-15 | click / clicks | 0 / 40 | 2026-12-22 / 2027-01-14 | convert → v2; next review: hold (before_min) |
| `KK-1053` | ebay | `image` | no | 2026-12-17 | click / clicks | 0 / 40 | 2026-12-24 / 2027-01-16 | convert → v2; next review: hold (before_min) |
| `KK-0029` | ebay | `multi_buy` | no | 2026-12-15 | money / clicks | 0 / 40 | 2026-12-22 / 2027-01-14 | convert → v2; next review: hold (before_min) |
| `KK-0067-0069B` | ebay | `multi_buy` | no | 2026-12-16 | — | — | — | skip (frozen_sku); stays v1 |
| `KK-0070` | ebay | `multi_buy` | no | 2026-12-14 | money / clicks | 89.9 / 40 | 2026-12-21 / 2027-01-13 | convert → v2; next review: hold (before_min) |
| `KK_0064` | ebay | `price` | no | 2026-12-15 | money / clicks | 57.2 / 40 | 2026-12-22 / 2027-01-14 | convert → v2; next review: hold (before_min) |
| `KK_0066` | ebay | `price` | no | 2026-12-15 | money / clicks | 73.1 / 40 | 2026-12-22 / 2027-01-14 | convert → v2; next review: hold (before_min) |
| `KK-0015` | ebay | `price` | no | 2026-12-15 | money / clicks | 0 / 40 | 2026-12-22 / 2027-01-14 | convert → v2; next review: hold (before_min) |
| `KK-0017B` | ebay | `price` | no | 2026-12-14 | money / clicks | 19.1 / 40 | 2026-12-21 / 2027-01-13 | convert → v2; next review: hold (before_min) |
| `KK-0018` | ebay | `price` | no | 2026-12-16 | money / clicks | 0 / 40 | 2026-12-23 / 2027-01-15 | convert → v2; next review: hold (before_min) |
| `KK-0020` | ebay | `price` | no | 2026-12-17 | money / clicks | 0 / 40 | 2026-12-24 / 2027-01-16 | convert → v2; next review: hold (before_min) |
| `KK-0031` | ebay | `price` | no | 2026-12-15 | money / clicks | 0 / 40 | 2026-12-22 / 2027-01-14 | convert → v2; next review: hold (before_min) |
| `KK-0041` | ebay | `price` | no | 2026-12-16 | money / clicks | 0 / 40 | 2026-12-23 / 2027-01-15 | convert → v2; next review: hold (before_min) |
| `KK-0059` | ebay | `price` | no | 2026-12-15 | money / clicks | 0 / 40 | 2026-12-22 / 2027-01-14 | convert → v2; next review: hold (before_min) |
| `KK-1012` | ebay | `price` | no | 2026-12-17 | money / clicks | 0 / 40 | 2026-12-24 / 2027-01-16 | convert → v2; next review: hold (before_min) |
| `KK-0067B` | ebay | `ship_offer` | no | 2026-12-17 | money / clicks | 0 / 40 | 2026-12-24 / 2027-01-16 | convert → v2; next review: hold (before_min) |
| `KK-0008` | ebay | `title` | no | 2026-12-16 | click / clicks | 0 / 40 | 2026-12-23 / 2027-01-15 | convert → v2; next review: hold (before_min) |
| `KK-0014` | ebay | `title` | no | 2026-12-17 | click / clicks | 0 / 40 | 2026-12-24 / 2027-01-16 | convert → v2; next review: hold (before_min) |
| `KK-0017` | ebay | `title` | no | 2026-12-17 | click / clicks | 20 / 40 | 2026-12-24 / 2027-01-16 | convert → v2; next review: hold (before_min) |
| `KK-0019` | ebay | `title` | no | 2026-12-15 | click / clicks | 0 / 40 | 2026-12-22 / 2027-01-14 | convert → v2; next review: hold (before_min) |
| `KK-0022` | ebay | `title` | no | 2026-12-17 | click / clicks | 0 / 40 | 2026-12-24 / 2027-01-16 | convert → v2; next review: hold (before_min) |
| `KK-0023` | ebay | `title` | no | 2026-12-17 | conversion / views | 2 / 200 | 2026-12-24 / 2027-01-16 | convert → v2; next review: hold (before_min) |
| `KK-0028` | ebay | `title` | no | 2026-12-16 | click / clicks | 0 / 40 | 2026-12-23 / 2027-01-15 | convert → v2; next review: hold (before_min) |
| `KK-0042` | ebay | `title` | no | 2026-12-17 | click / clicks | 0 / 40 | 2026-12-24 / 2027-01-16 | convert → v2; next review: hold (before_min) |
| `KK-0043` | ebay | `title` | no | 2026-12-17 | conversion / views | 0 / 200 | 2026-12-24 / 2027-01-16 | convert → v2; next review: hold (before_min) |
| `KK-0045` | ebay | `title` | no | 2026-12-17 | click / clicks | 2 / 40 | 2026-12-24 / 2027-01-16 | convert → v2; next review: hold (before_min) |
| `KK-0046` | ebay | `title` | no | 2026-12-15 | click / clicks | 3.7 / 40 | 2026-12-22 / 2027-01-14 | convert → v2; next review: hold (before_min) |
| `KK-0051` | ebay | `title` | no | 2026-12-17 | click / clicks | 0 / 40 | 2026-12-24 / 2027-01-16 | convert → v2; next review: hold (before_min) |
| `KK-0067` | ebay | `title` | no | 2026-12-18 | — | — | — | skip (frozen_sku); stays v1 |
| `KK-0069` | ebay | `title` | no | 2026-12-14 | — | — | — | skip (frozen_sku); stays v1 |
| `KK-0071` | ebay | `title` | no | 2026-12-14 | click / clicks | 7.5 / 40 | 2026-12-21 / 2027-01-13 | convert → v2; next review: hold (before_min) |
| `KK-0073` | ebay | `title` | no | 2026-12-14 | click / clicks | 0 / 40 | 2026-12-21 / 2027-01-13 | convert → v2; next review: hold (before_min) |
| `KK-1013` | ebay | `title` | no | 2026-12-16 | click / clicks | 0 / 40 | 2026-12-23 / 2027-01-15 | convert → v2; next review: hold (before_min) |
| `KK-1052` | ebay | `title` | no | 2026-12-15 | click / clicks | 0 / 40 | 2026-12-22 / 2027-01-14 | convert → v2; next review: hold (before_min) |
| `KK-0006` | site | `price` | no | 2026-12-16 | — | — | — | skip (site_row_stays_v1); stays v1 |
| `KK-0009` | site | `price` | no | 2026-12-14 | — | — | — | skip (site_row_stays_v1); stays v1 |
| `KK-0010` | site | `price` | no | 2026-12-16 | — | — | — | skip (site_row_stays_v1); stays v1 |
| `KK-0013` | ebay | `ads` | yes | 2026-12-14 | — | — | — | skip (test_row); stays v1 |
| `KK-0013` | ebay | `ship_offer` | yes | 2026-12-14 | — | — | — | skip (test_row); stays v1 |

---

## Phase 6 (old 14) — First live review check (run early with owner go, 2026-12-20 08:23–08:24 ET)

- **Authorization:** Owner explicitly approved running the live experiment review immediately ("We can run it now so it can complete") instead of waiting until 2026-12-21 03:00 ET.
- **Live invoke:** `node scripts/supabase/invoke-brain-pulse.mjs --mode evaluate`
  - Response: `http_status: 200, ok: true, dry_run: false, evaluated: 44, held: 44, closed: 0, kept: 0, reverted: 0, inconclusive: 0, writes: 38, auto_revert_executed: false, errors: []`.
  - Side-effect check: `revive_rows_written: 0, revive_applied: 0, fire_sale_written: 0, qty_lower_written: 0, multi_buy_written: 0` (0 marketplace writes, 0 reverts).
- **DB verification (`brain_experiments`, active rows):**
  - **38 / 38** active `rules_version = 2` rows now have non-null `sample_progress` and `comparison` (`updated_at` 08:23:29–08:24:06 ET). Top progress rows match Phase 5 dry list: `KK-0070` (89.91/40 clicks), `KK_0066` (73.06/40), `KK_0064` (57.2/40), `KK-0016` (36.96/40), `KK-0017` (20.04/40), `KK-0017B` (19.08/40), `KK-0071` (7.54/40), `KK-0046` (3.69/40).
  - **0 closes, 0 reverts** — matches Phase 5 (old 13) dry list (all 38 v2 rows held with `before_min`).
  - **8 / 8** `rules_version = 1` rows untouched (`has_progress: 0, has_comp: 0`, `max_updated_at: 2026-12-18T09:00:30.494Z`): 3 frozen coins (`KK-0067`, `KK-0069`, `KK-0067-0069B`), 3 site rows, 2 test rows.
- **Morning note (`review_note`):** `{ written: null, dedupe_key: "experiment-review:2026-12-20", closes: 0, error: null }` — no error; suppressed as expected because 0 rows closed.
- **New optimizer start / `visibility_first` hold verification:**
  - Live dry-runs of `listing_text_optimize` (`considered: 48, eligible: 0, open_experiment: 45, no_stock: 3`), `listing_photo_optimize` (`considered: 48, eligible: 0, open_experiment: 45, no_stock: 3`), and `price_offer_optimize` (`http_status: 200, ok: true, eBay eligible: 0, site preview: 1, site hold: 4`) confirmed all 45 in-stock eBay listings currently have an open experiment.
  - All 10 v2 start paths and the `visibility_first` start-gate hold are verified by `scripts/brain/67-data-stops-selftest.mjs` (**50 passed, 0 failed**) and `scripts/brain/67-experiment-copy-selftest.mjs` (**24 passed, 0 failed**), plus all modified optimizer selftests (`45`, `49` 102/102, `51` 91/91, `54-p4` 77/77, `54`, `62` 31/31) passed with exit code 0.
