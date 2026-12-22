# Listing CTR benchmark and multi-buy hygiene (plan 70)

## Summary

Nightly listing diagnosis (plan 66, rules v2) judges click-through on **eBay search CTR**, smoothed for small samples, against our own category or store benchmark with a floor. `low_ctr` names only search-card levers (hero photo #1, title). Two failed search-card experiments in 90 days mark a listing CTR-exhausted and move it to conversion levers. Every diagnosis row carries a `priority_score` (missed upside) and the queue sorts by it. Multi-buy ("Buy 2 save N%") is store hygiene with no experiment row, so it never holds the listing's one experiment slot. Plan: [`docs/plans/brain/70-smart-ctr-and-nonblocking-multibuy/README.md`](../plans/brain/70-smart-ctr-and-nonblocking-multibuy/README.md). Proof: [`EVIDENCE.md`](../plans/brain/70-smart-ctr-and-nonblocking-multibuy/EVIDENCE.md). Diagnosis ops: [`listing-diagnosis-agent.md`](listing-diagnosis-agent.md).

## Current Status

- [x] [DONE] Migration `20270258_brain_search_ctr_benchmark.sql` applied (config table, `v_brain_search_ctr_30d`, `brain_listing_diagnoses.priority_score`).
- [x] [DONE] `brain-ebay-pulse` v82 and `brain-safe-act` v69 deployed 2026-12-21 (ET), unauth 401 checked.
- [x] [DONE] Live night proof 2026-12-21: 48 / 48 diagnosis rows `rules_version = 2` with `priority_score` set; 2 open `multi_buy` experiments cancelled (`plan70_hygiene`), both eBay promotions still RUNNING.
- [ ] [TODO] Recheck the 200-impression minimum once about 30 days of search data exist (only 5 of 48 listings were judgeable on 2026-12-21).

## Config: `brain_ctr_benchmark_config`

One row (`id = 1`). Read at run time; code defaults apply if the row is missing. Changing a value needs no deploy. Not `brain_settings`.

| Column | Default | What it does |
|---|---|---|
| `search_window_days` | 30 | Days of `brain_ebay_listing_traffic` summed for search CTR. |
| `min_search_days` | 7 | Days with search data needed to judge on search CTR. |
| `min_search_impressions` | 200 | Search impressions needed to judge on search CTR. |
| `bayes_prior_impressions` | 100 | Weight of the prior in the smoothed CTR. |
| `min_category_listings` | 4 | Usable listings a category needs for its own benchmark; else the store. |
| `ctr_floor_start` | 0.015 | Lowest floor (1.5%). |
| `ctr_floor_target` | 0.020 | Highest floor (2.0%). |
| `ctr_floor_ramp` | 0.6 | Floor = clamp(ramp × store top-quartile search CTR, start, target). |
| `zero_sales_min_views` | 10 | Views with 0 sales that turn "CTR ok" into `low_conversion`. |
| `ctr_exhaust_window_days` | 90 | Window for counting failed search-card experiments (7–365). |
| `ctr_exhaust_max_fails` | 2 | Failed search-card experiments that mark a listing exhausted (1–10). |
| `priority_funnel_weight` | 1 | Multiplier on the `low_ctr` and `low_conversion` priority formulas. |

Change a value (internal, standing infra permission):

```text
node scripts/supabase/brain-exec-sql.mjs "UPDATE public.brain_ctr_benchmark_config SET min_search_impressions = 150 WHERE id = 1;"
```

The next `listing_diagnose` run uses it.

## Raw vs smoothed CTR

- **Raw:** `search_ctr` = search views ÷ search impressions over the window. Stored in evidence for audit.
- **Smoothed:** `smoothed_search_ctr` = (search views + `bayes_prior_impressions` × `prior_ctr`) ÷ (search impressions + `bayes_prior_impressions`). `prior_ctr` is the pooled search CTR of the usable listings in the benchmark group. Decisions use the smoothed number.
- **Benchmark:** top quartile of raw search CTR in the listing's category (4+ usable listings), else the whole store.
- **Threshold:** `low_ctr` when smoothed < max(0.7 × benchmark, floor). Strong CTR (low impressions path) = smoothed ≥ 1.5 × benchmark.
- **CTR ok but no sales:** at or above the threshold, 0 sales in 30 days, 14+ days of data, and views ≥ `zero_sales_min_views` → `low_conversion` with flag `ctr_ok` (not `healthy`).

## Reading `ctr_basis`

Each diagnosis row's evidence has `ctr_basis`:

| Value | Meaning |
|---|---|
| `category:<id>` | Judged on search CTR against that eBay category's benchmark. |
| `store` | Judged on search CTR against the store benchmark (category had under 4 usable listings). |
| `total_fallback` | Too little search data (under 200 search impressions or 7 days); used the old total-CTR rule. `ctr_thin: true`. |

Evidence also stores `search_ctr`, `smoothed_search_ctr`, `prior_ctr`, `bayes_prior_impressions`, `search_impressions_30d`, `search_days`, `ctr_benchmark`, `ctr_floor`.

## Search-card vs listing-page levers

| Surface | Levers | Cause that may name them |
|---|---|---|
| Search card | Hero photo (#1), title | `low_ctr` only |
| Listing page | Gallery photos #2–#12, description, item specifics, Best Offer, price | `low_conversion` only, never `low_ctr` |

## CTR exhaustion and how to clear it

- **Counts:** closed, non-test experiments in the last `ctr_exhaust_window_days` that changed the **hero photo** or the **title**, with status `reverted` or `inconclusive`. Classified from the raw stored lever, `change_text`, and `policy_flags` (never `LEVER_ALIASES`, which fold description and aspects into title).
- **Never counts:** description, item specifics, category, gallery adds or reorders, brighten, price, ads, Best Offer, multi-buy; `cancelled` or `skipped` rows.
- **Exhausted when:** `ctr_exhaust_max_fails` or more, or one failed hero photo plus one failed title. Diagnosis names `low_conversion` with flag `ctr_exhausted` and skips levers that already failed on the same target; lever `none` if nothing is open.
- **Clearing:** it rolls off on its own as experiments age past the window. There is **no per-listing clear field** (plan 70 phase 1 (detail 7); nobody was exhausted on 2026-12-21). To re-arm early, change the config for everyone: raise `ctr_exhaust_max_fails` or shorten `ctr_exhaust_window_days`, let one diagnosis run, then set it back. A per-listing clear needs a later plan.

## `priority_score` and queue order

| Cause | `priority_score` |
|---|---|
| `low_ctr` | weight × search impressions × max(0, max(benchmark, floor) − smoothed CTR) (missed clicks) |
| `low_conversion` | weight × warm views (search views, else views) × unit value (profit per unit when above 0, else the $2 thin-margin bar) |
| Every other cause | `expected_profit_usd` |

`rankCatalog` sorts `priority_score DESC`, then `expected_profit_usd DESC`, then `sku ASC`; missing inputs score 0, never null. Excluded or lever-`none` rows stay unranked. Components are in `evidence.priority`. Agent review may still re-rank (`reviewed_rank`); it never rewrites `priority_score`. At weight 1 a `low_conversion` row can outrank every profit row (phase 1 detail 6); lower `priority_funnel_weight` if that is unwanted.

## Multi-buy hygiene

- Runs inside the `evaluate` pulse (`runQtyMultiBuyAuto`, `brainQtyMultiBuyAuto.ts`). Tier and percent from `pickMultiBuy` (5–10%); per-unit price after discount must clear the plan 65 hard floor.
- **No `brain_experiments` row**, no 20% holdback, no diagnosis lever, not held by a missing diagnosis. Logged in `brain_act_log` as `ebay_bundle_discount`, lever `multi_buy`, `hygiene: true`, source `multi_buy_hygiene`, with undo text.
- **Waits** only for an open `price`, `best_offer`, or `ads` experiment. Other open experiments do not block it.
- **Skips:** coins, do-not-list, frozen coins, backorder, multi-variation, already has a volume promo, stock under 2, family excluded.
- **Switches:** `act_type_enabled.ebay_multibuy_auto`, `acts_enabled` kill switch, `daily_caps.ebay_bundle_discount`.
- Existing `multi_buy` experiments were cancelled 2026-12-21 with `closed_reason = 'plan70_hygiene'`; their promotions (`KK-0070` `1616584814407@EBAY_US`, `KK-0029` `1616585532307@EBAY_US`) stay live.

### Undo

- One promotion: `update_volume_discount` back to the prior tiers, or end the new promotion (act log undo text). This is a live eBay write; it needs Justin's go.
- Stop new adds: set `act_type_enabled.ebay_multibuy_auto = false` in `brain_settings` (internal). Existing promotions stay.

## Rollback

1. Turn the CTR rules down without a deploy: edit `brain_ctr_benchmark_config` (for example raise `min_search_impressions` so every listing uses `total_fallback`).
2. Stop multi-buy hygiene: `ebay_multibuy_auto = false`.
3. Full revert: revert the plan 70 code commit and redeploy `brain-ebay-pulse` and `brain-safe-act`. Leave the config table and `priority_score` column in place.

Rollback never ends a live promotion and never touches do-not-list rows.

## Risks / Concerns

- Only about 8 days of search data existed at launch, so most listings use `total_fallback` until about 30 days build up.
- Plan 67 comparison pools: `brainExperimentStopLoad.ts` still treats any applied `brain_act_log` row as a write with no lever filter, so a hygiene add drops that listing from every comparison pool, click-step included (phase 1 (j); checked by grep 2026-12-21). Conversion-step-only needs a loader change in a later plan.
- Hero vs gallery classification depends on `policy_flags.edit` plus `change_text`; an edit with neither can be misread.
