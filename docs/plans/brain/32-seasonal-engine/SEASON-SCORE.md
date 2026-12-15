# KK Brain seasonal engine — score and revive contract

Phase 10 (2026-12-14). How the season flag meets the SKU score (plan 06) and revive (plan 08). No profit formula here; nothing ends a listing.

## Rule

- A SKU listed in `v_brain_sku_in_season` (tagged via `brain_sku_season_tags`, season `in_window` or `in_lead`) is **in season**.
- In-season SKUs keep **90-day velocity** (`why.units_90d`). A quiet 30 days is not "dead" for them.
- Season is a **flag**, not a second score. There is one SKU score number per row.

## Score (plan 06)

- File: `supabase/functions/_shared/brainScore.ts` (`loadSkuScoreSources`).
- Read only: step 1b selects `code` from `v_brain_sku_in_season` where `in_season` is true. A code there sets the existing `seasonal_quiet` input true (ORed with `products.seasonal_quiet`). No new weight, cap, or score field.
- Fail open: if the view is missing (before phase 13 applies `20270219b`), the set is empty and scoring is unchanged.
- Health sources: `season_in_season_wired` (1/0) and `season_in_season_skus` (count).
- `brainScoreCore.ts` is unchanged. The 90-day dead cap (`DEAD_90D_CAP`) already looks at 90 days, not 30.

## Revive (plan 08)

- File: `supabase/functions/_shared/brainRevive.ts` (pure rules in `brainReviveCore.ts`).
- Its start rule is unchanged: a revive cycle starts only on a 90-day-quiet, 90-day-aged, in-stock listing (`REVIVE_QUIET_DAYS_LONG = 90`, `REVIVE_MIN_LISTING_AGE_DAYS = 90`). A quiet 30 days never starts revive.
- `brainRevive.ts` already reads `v_brain_sku_in_season` and fails open. Note: it filters on a `sku` column and reads `seasonal` / `in_season`; the view exposes `code`, `in_window`, `in_lead`. Fixed 2026-12-14 before apply: `20270219b_v_brain_season_open.sql` now exposes `sku` (= `code`), `seasonal` (true for tagged SKUs) and `in_season` (any tagged season in_window or in_lead), one row per tagged SKU, so revive can hold off-season seasonal SKUs. Selftest: `scripts/brain/32-seasonal-engine-sku-view-selftest.mjs`.

## Not here

- No profit or margin math. No end-listing, ad, title, or bundle write. Acts stay with plans 14-17.

**Links:** [`README.md`](README.md) · [`SEASONS.md`](SEASONS.md) · [`../06-sku-score/README.md`](../06-sku-score/README.md) · [`../08-revive-workflow/README.md`](../08-revive-workflow/README.md)
