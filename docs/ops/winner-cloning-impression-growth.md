# Winner cloning and impression growth (plan 72)

## Summary

Brain turns what already works into more traffic and sales, proposals first. When a hero-photo or title change wins, it ranks weaker siblings for the same kind of change. It audits missing **Recommended** eBay item specifics. It gates ad boosts to proven converters behind stock and organic-rank guards, tapers boosts once organic rank holds, and gives the plan 42 seller-offer flow market-price context. Margin recovery and fresh relist are proposal-only. A read-only scorecard shows where each category stands. Plan 72 never ends, relists, or reprices anything by itself. Plan: [`docs/plans/brain/72-winner-cloning-and-impression-growth/README.md`](../plans/brain/72-winner-cloning-and-impression-growth/README.md) (evidence in `EVIDENCE.md` there).

## Current Status

- [x] [DONE] Migration `supabase/migrations/20270260_brain_growth.sql` live: config row read back and updated in phase 9 (2026-12-22).
- [x] [DONE] Deployed 2026-12-22: `brain-ebay-pulse` v86, `brain-safe-act` v71 (`ebay-taxonomy` v55 keeps eBay's aspect `usage` flag).
- [x] [DONE] First real `growth_scan` (2026-12-22): 0 proposals, 0 anti-patterns, 0 eBay calls, 0 writes. Reasons: no closed `target_keep` search-card teacher yet, listing specifics not stored (45 listings `aspects_unknown`), `v_brain_growth_winners` empty.
- No cron SQL for `growth_scan` exists in the repo (checked 2026-12-22); it runs when invoked.

## Where it runs

| Piece | File |
|---|---|
| Scan mode `growth_scan` (proposals only) on `brain-ebay-pulse` | `supabase/functions/_shared/growthScanMode.ts` |
| Winner test, guards, ad boost / taper planning | `supabase/functions/_shared/growthWinnerCore.ts` |
| Proposal lifecycle (`proposed` → `queued` → `applied` / `dismissed` / `expired`) | `supabase/functions/_shared/growthLifecycleCore.ts` |
| Plan 42 / plan 54 consumers (read config, flag-gated) | `supabase/functions/_shared/growthConsumerCore.ts` |
| Checks / rollback | `scripts/supabase/brain-growth-check.sql`, `scripts/supabase/brain-growth-rollback.sql` |

## Clone proposals

- **Teacher:** a closed real experiment (`is_test = false`) with plan 67 `target_keep` on a search-card lever (hero photo or title). Frozen coins never teach.
- **Family scope:** siblings in the same `family_key` with plan 70 `smoothed_search_ctr` below the teacher and the family median. Plan 64 stays the writer; it takes no ranked list, so the order is surfaced as proposals only.
- **Category scope:** same `ebay_category_id`, different family: proposal-only, never applied without a KK Listings / Justin confirm.
- **Demand weighting:** `growth_rank_score` = `priority_score` × demand weight from plan 71 `demand_tier` (`high_demand` 1.5, `balanced` 1.0, `crowded` 0.5; missing or thin = 1.0). Weights reorder only; they never raise a cap.
- **Limits:** max `clone_max_receivers_per_win` receivers per teacher; shares plan 64's nightly cap; one open experiment per listing; plan 64 refusals, do-not-list, frozen, backorder, and `ctr_exhausted` block a proposal. Text and photos are adapted, never copied (`CLONE_JACCARD` 0.9).

## Anti-patterns

A title pattern or hero-photo kind (`main_image_swap` / `unused_real_append`) that closes `reverted` `antipattern_min_reverts` (2) times in one family or category within `antipattern_window_days` (90), real experiments only, is stored in `brain_growth_antipatterns` until `expires_at` (last revert + `antipattern_ttl_days` 180). Matching patterns are filtered out of clone proposals and flagged `antipattern_hit` for KK Listings review. Plan 64 `brain_family_refusals` is unchanged.

## Recommended specifics

- Category aspects come from `ebay-taxonomy` (cache keeps eBay's `usage` flag). Required aspects stay plan 61's.
- A gap row (`kind = aspect_fill`) needs a value from the product's own facts or an exact same-aspect value a family sibling already uses; enumerated aspects must use eBay's allowed list. No source, no proposal. Never model-invented.
- Writes would go through `ebay-manage-listing` (plan 61 path), cap `aspect_fill_daily_cap` (3 per ET day), gated. No code path applies `aspect_fill` proposals today.

## Proven converter and guards

- **Proven converter** (`v_brain_growth_winners`): usable plan 70 search CTR, `smoothed_search_ctr ≥ p75_search_ctr` of its group, `sales_30d ≥ 2`, in stock, no open `price` / `ads` / `best_offer` experiment, not do-not-list / frozen / backorder, true profit after the proposed ad fee at or above the plan 65 floor.
- **Stock guard:** skip when `v_brain_sku_cover.available` < `min_ad_boost_stock` (3) or days of stock < `min_ad_boost_days_of_stock` (14) over `velocity_window_days` (30). Unknown quantity = skip.
- **Organic-rank guard:** plan 61 probe rank ≤ `ad_boost_organic_skip_top` (3) = skip; 4–`ad_boost_rank_max` (25) = eligible; beyond 25, absent, or older than `rank_max_age_days` (7) = skip.

## Ad boost and taper

- **Boost:** plan 54's ads lever only, +`winner_ad_raise_points` up to `winner_ad_max_rate_pct` (8.00 since 2026-12-22), never above plan 54's 10% cap, inside the exposure ceiling, never in a protected campaign, plan 54 daily cap and 14-day churn apply. Proposals carry the qualifying numbers or are refused.
- **Taper:** only for a listing raised by an applied plan 72 `ad_boost`. Once organic rank is ≤ `ad_taper_top_rank` (3) every observed day for `ad_taper_hold_days` (14), propose −`ad_taper_step_points` (2) points; below plan 54's 2% minimum it becomes `remove_listing_ad`. Plan 54 uses a taper only when it is `queued`, `decided_by` is set, and `dry_run = false`.

## Margin recovery and fresh relist (proposal-only)

- **`margin_recovery_price`:** a proven converter that plan 71 flags `priced_below_market` gets a +5% to +10% step proposal, never above the 10% move cap or `top10_median_landed`, never below the floor. Plan 72 has no price writer; applying is plan 54's price path on Justin's go.
- **`fresh_relist`:** an "End & Sell Similar" candidate when plan 71 `high_demand`, stock ≥ 3, 0 sales in 60 days, and `ctr_exhausted` or stalled (< 25 search impressions in 30 days). Needs Justin as `decided_by`. Plan 72 never ends or relists; proposal text must not claim a "Newly Listed" boost (no eBay doc found).
- Both flags ship and stay **false**; the scan skips them (`kinds_flag_off`). No consumer exists.

## Category domination scorecard

Read-only `v_brain_category_domination_scorecard`, one row per `ebay_category_id`: active listings, `top10_organic_count`, median smoothed search CTR vs store `p75_search_ctr` and the gap, plan 71 `top10_free_shipping_pct` / `top10_avg_photo_count` / `sell_through_rate` / `demand_tier` vs our free-shipping share and `our_photo_count`, `recommended_gap_count`, `top_structural_gap` (free shipping, photos, Recommended specifics, search CTR; `none` when none), and `sourcing_priority`. It writes nothing. 12 rows on 2026-12-22; demand columns are mostly empty until plan 71 sold comps fill.

## Offer context

With `offer_context_enabled` (true since 2026-12-22) and fresh, non-thin plan 71 comps, plan 42 orders candidates by plan 70 `priority_score` and, when our landed price is ≥ `offer_above_median_pct` (5) above the market median, sends the smallest floor-clearing step (15 / 10 / 5) that reaches the median. At or below market p25 = skip (`context_at_or_below_p25`). Thin, stale, or missing comps, or any read error = plan 42 as before. Plan 42's floor, 4-day frequency, daily cap, and kill switch are unchanged.

## Config (`brain_growth_config`, one row `id = 1`)

| Group | Columns (value 2026-12-22) |
|---|---|
| Clone | `clone_max_receivers_per_win`, `clone_category_scope` |
| Winner ads | `winner_ad_enabled` (true), `winner_ad_max_rate_pct` (8.00), `winner_ad_raise_points`, `winner_ad_max_listings` |
| Specifics | `aspect_fill_daily_cap` (3) |
| Offers | `offer_context_enabled` (true), `offer_above_median_pct` |
| Guards | `min_ad_boost_stock` (3), `min_ad_boost_days_of_stock` (14), `velocity_window_days`, `ad_boost_organic_skip_top` (3), `ad_boost_rank_max` (25), `rank_max_age_days` |
| Demand | `demand_weight_high` (1.5), `demand_weight_balanced` (1.0), `demand_weight_crowded` (0.5) |
| Margin recovery | `margin_recovery_enabled` (false), `margin_recovery_step_min_pct`, `margin_recovery_step_max_pct` |
| Taper | `ad_taper_enabled` (true), `ad_taper_top_rank` (3), `ad_taper_hold_days` (14), `ad_taper_step_points` (2) |
| Anti-patterns | `antipattern_min_reverts`, `antipattern_window_days`, `antipattern_ttl_days` |
| Fresh relist | `fresh_relist_enabled` (false), `fresh_relist_min_stock`, `fresh_relist_zero_sales_days`, `fresh_relist_stalled_impressions`, `fresh_relist_min_sell_through` |

Other tables: `brain_growth_proposals` (`kind`, listing / SKU, `family_key`, `ebay_category_id`, `pattern_key`, `payload`, scores, `status`, `dry_run`, `decided_by`), `brain_growth_antipatterns`. RLS: admin SELECT, service ALL, anon revoked; views `security_invoker`.

## Turn it off

Each switch is one `update public.brain_growth_config set … where id = 1` through `node scripts/supabase/brain-exec-sql.mjs` (never `supabase db push`):

| Piece | Off |
|---|---|
| Winner ad gate on plan 54 raises | `winner_ad_enabled = false` (plan 54 behaves as before) |
| Ad taper | `ad_taper_enabled = false` |
| Offer context on plan 42 | `offer_context_enabled = false` (plan 42 behaves as before) |
| Margin recovery / fresh relist | `margin_recovery_enabled` / `fresh_relist_enabled` = false (already off) |
| Clone, aspect-fill, anti-pattern rows | Stop invoking `growth_scan`; set open proposals to `dismissed`. They never write to eBay on their own. |
| Everything | `scripts/supabase/brain-growth-rollback.sql` |

## Manual checks

```bash
node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-growth-check.sql
node scripts/brain/72-growth-scan-selftest.mjs
node scripts/brain/72-consumers-selftest.mjs
```

## Risks / Concerns

- Demand weights, TTL, stalled-impressions and rank-age defaults are proposed values, not measured. Revisit `fresh_relist_stalled_impressions` once 30 days of search data exist.
- Recommended-specifics gaps stay unknown until each listing's current specifics are read and stored.
- Rank probe SKUs `KK-0064` / `KK-0066` map to `products.code` `KK_0064` / `KK_0066`.
- A taper's 14-day hold can first be met on 2026-12-29.
