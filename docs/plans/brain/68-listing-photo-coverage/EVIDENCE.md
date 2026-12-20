# KK Brain listing photo coverage — live evidence (Plan 68)

## Phase 12 — Apply + deploy (2026-12-20)

- **Migration applied:** `supabase/migrations/20270254_brain_photo_coverage.sql` applied via `node scripts/supabase/brain-exec-sql.mjs` (never `supabase db push`).
- **SQL selftest:** `PASS` (`scripts/supabase/brain-photo-coverage-selftest.sql` rolled back with `brain_photo_coverage_selftest_passed`).
- **Health check & RLS audit:**
  - All 3 tables exist (`brain_photo_labels`, `brain_photo_shot_overrides`, `brain_photo_coverage`), RLS ON, `anon`/`PUBLIC` revoked (`anon_any: false`), `authenticated` `DELETE` denied.
  - `brain_photo_coverage` passed `brain-exec-sql.mjs --audit-rls brain_photo_coverage` (`RLS_AUDIT_PASSED`, anon REST probe HTTP 401, non-admin authenticated SELECT 0 rows).
  - `brain_settings`: `acts_enabled = true`, `act_type_enabled.photo_coverage_ebay = false`, `daily_caps.photo_coverage = 10`.
- **Edge functions deployed (clean worktree, `--no-verify-jwt`, 99 ACTIVE total — count unchanged):**
  - `f5f1185c-0af6-44af-993f-71c9e4253ef5 | brain-ebay-pulse                       | brain-ebay-pulse                       | ACTIVE | 74      | 2026-12-20 19:35:56`
  - `cd227df1-662e-4e21-9d19-1b0c2f30b0e1 | brain-safe-act                         | brain-safe-act                         | ACTIVE | 63      | 2026-12-20 19:34:54`
- **Unauthenticated probes:** `coverage_upload` -> HTTP 401, `coverage_add` -> HTTP 401, `photo_coverage_check` -> HTTP 401.
- **Live marketplace writes:** 0. Flag `photo_coverage_ebay` remains `false`.

## Phase 13 — Label Backfill (2026-12-20)
- Exported all **269** live photos across **48** active eBay listings via `scripts/brain/68-photo-labels-export.mjs` (`backups/plan68-label-thumbs/manifest.json`).
- Visually inspected all 269 photos across 9 numbered contact sheets and imported via `scripts/brain/68-photo-labels-import.mjs --apply` (`errors: 0`).
- DB verification (`public.brain_photo_labels`): **269** rows (`219 real`, `50 generated`, **8 unconfirmed** with `confidence < 0.8`).
- Counts by `shot_type`: `lifestyle: 73`, `main: 48`, `angle_3_4: 42`, `scale: 26`, `detail_primary: 17`, `included_items: 16`, `infographic: 16`, `detail_hardware: 14`, `top_down: 8`, `side_angle: 5`, `back: 4`.

## Phase 14 — First Coverage Run (2026-12-20, 0 eBay writes)
- Hardened `brain-ebay-pulse` (`photoCoverageLoad.ts` bulk read-only `list_items` prefetch + 429 retry + `<= 5` open cap; `index.ts` `photo_coverage_check` mode parser + read-only `list_items` allowlist) and redeployed `brain-ebay-pulse` **ACTIVE** (`--no-verify-jwt`).
- Executed `photo_coverage_check` (`dry_run: true` then `dry_run: false`, **0 live eBay writes**, `act_type_enabled.photo_coverage_ebay = false`).
- Live result: `active_listings: 48`, `checked_listings: 48`, `fetch_errors: 0`, `coverage_written: 48`, average coverage score **0.370 (37.0%)**.
- Open `Needs image` decisions (`brain_decisions`, `lever = photo_coverage`, `status = proposed`): **4** items (all `open_exps = 0`, `ebay_do_not_list = false`, `site_only_backorder = false`):
  1. `KK-0016` — Fuzzy Beanie (2/7 shots, 4,662 30d impressions, 22/24 slots free)
  2. `KK-0070` — Women's Hooded Knit Balaclava with Pom Pom (1/7 shots, 3,629 30d impressions, 23/24 slots free)
  3. `KK_0066` — 8-Ball Dice Charm Keychain (0/7 shots, 3,519 30d impressions, 23/24 slots free) — single-SKU, recommended Phase 15 smoke test candidate
  4. `KK_0064` — Blue Bell Flower Charm Keychain (0/7 shots, 2,699 30d impressions, 23/24 slots free)
- **Stopped before gated Phase 15** (live eBay add/undo smoke test + arming `act_type_enabled.photo_coverage_ebay`).

## Phase 15 — Live Add/Undo Smoke Test & Flag Arm (2026-12-20)
- Owner approval: Justin approved Phase 15 live smoke test + undo on `KK_0066`, arming `photo_coverage_ebay = true`, and closeout through Phase 17 (`t246s1338`).
- Settings armed (`brain_settings` id=1): `acts_enabled = true`, `act_type_enabled.photo_coverage_ebay = true`, `daily_caps.photo_coverage = 10`.
- Smoke test caught and fixed 3 live-path bugs in `supabase/functions/_shared/photoCoverageAct.ts` (unwrapping `callImageListing` `{ httpStatus, data: { item } }`, aligning `brain_act_log` columns to `before_text`/`after_text`/`lever`, and appending `product_gallery_images` at `max(position) + 1`), then redeployed `brain-safe-act` (`ACTIVE`, `--no-verify-jwt`).
- **Clean end-to-end smoke test on `KK_0066` (8-Ball Dice Charm Keychain, single-SKU, `qty: 10`, `open_exps: 0`, not DNL/frozen/backorder):**
  - Live eBay BEFORE: **1** URL (`catalog/1768527116838-mcxbno.webp`); site gallery: **5** rows.
  - `coverage_upload` -> auto `coverage_add` (`angle_3_4`, `real`): HTTP **200**, `written: true`, `read_back_ok: true`, `site_copied: true`, `act_log_id: 159b4214-15a5-4628-9ed8-df713550f60e` (`status: applied`).
  - Live eBay AFTER: **2** URLs (before URL + `brain-photo-coverage/a53c9740-63d6-4a18-a4b2-636dcfe36624/1d64136d-28ea-436a-8cb5-5895783924e7.jpg`); site gallery: **6** rows; `brain_image_originals` provenance recorded (`source = coverage_upload`); `brain_photo_labels` recorded (`label_source = upload`).
  - `coverage_undo` (`act_log_id: 159b4214-15a5-4628-9ed8-df713550f60e`): HTTP **200**, `restored: true`, `read_back_ok: true`, `site_removed: true`, `undo_act_log_id: aac12f97-1d0c-47b5-a074-b513e2cb9759`.
  - Live eBay RESTORED: **1** URL (`matchesBeforeExact: true`); site gallery: **5** rows; original `brain_act_log` status: `undone`; smoke-test label cleaned.
