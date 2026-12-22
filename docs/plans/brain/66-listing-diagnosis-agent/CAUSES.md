# Cause contract — listing diagnosis (plan 66)

## Summary

The daily diagnosis (3:15 AM ET, `brain-ebay-pulse` mode) writes one row per active eBay listing. A variation group counts as one listing. Each row names **one cause** and **at most one lever**. KK Listings (or Smojo until KK Listings exists) may change the lever only with a recorded data reason. The existing optimizers write only the named lever, behind the current auto flags, floors, caps, churn rules, one open experiment, kill switch, and do-not-list.

Source: README **Locked decisions** (2026-12-16), **Cause contract**, and **Amendment 2026-12-20** (funnel order, plan 67 start gate).

## Scope

- Active eBay listings (`products.ebay_status = 'active'`), including each variation group as one row.
- The matching KK site price or site photo moves with the eBay lever only when the same product is on the site.
- Site-only products are out of scope.

## Out of Scope

- Quantity sync, revive, seller offers, and listing create keep their own paths and their own gates.
- Never: end a listing, spend money, message a customer, scrape, invent quantity, or let the agent write a listing.

## Allowed levers (locked set)

Only these levers can be named. No other lever may be named.

| Lever | Writer (existing path) |
|---|---|
| `price` | price/ads/Best Offer optimizer (6:15 AM ET), with matching site price |
| `ads` | price/ads/Best Offer optimizer (6:15 AM ET) |
| `best_offer` | price/ads/Best Offer optimizer (6:15 AM ET) |
| `title` | text optimizer (4:00 AM ET) |
| `description` | text optimizer (4:00 AM ET) |
| `photos` | photo optimizer (4:30 AM ET), with matching site photo |
| `category` | visibility path (plan 61) |
| `item_specifics` | visibility path (plan 61) |
| `multi_buy` | multi-buy auto (inside 3:00 AM ET evaluate) |
| `pack` | pack create (5:30 AM ET, plan 53) |
| `none` | nothing writes for this listing tonight |

## Causes

| Cause | Funnel step | Trigger (data) | Lever it may name | Never |
|---|---|---|---|---|
| `under_floor` | profit | Live price is below the plan 65 true-profit floor. | `price` (raise toward the floor) | Move more than the existing 10% move cap or past the daily caps; cut price. |
| `ad_cost` | profit | Labeled sale lost money or sits under the floor mainly because of the promoted-listing fee. | `ads` (lower or remove the ad rate) | Raise the ad rate. |
| `label_cost` | profit | Labeled sale lost money mainly because label (postage) cost beat the shipping charged. | `price` (raise toward the floor), or hand off to `multi_buy` / `pack` | Cut price; invent a shipping-offer lever. |
| `fees` | profit | Labeled sale lost money mainly because of eBay fees at the sold price (including a low accepted offer). | `price` (raise toward the floor) or `best_offer` (raise the auto-decline line) | Cut price. |
| `thin_profit_hold` | profit | Profit per unit is positive but thin (at or just above the floor). | `ads` (cut), or hand off to `multi_buy` / `pack` | **Cut price.** |
| `low_impressions` | visibility | Trailing impressions are low for the listing's traffic band. | `title` (search terms) or `ads` only when profit per unit stays at or above the floor | Name a click or conversion lever ahead of it. |
| `category_or_specifics` | visibility | Category is wrong or weak, or required / high-value item specifics are missing (plan 61 triage). | `category` or `item_specifics` | — |
| `low_ctr` | click | Impressions are healthy, CTR is low for the cohort. | `photos` (main image) or `title` | Judge on fewer clicks than the plan 67 target. |
| `low_conversion` | conversion | Views are healthy (about 200+ page views in 30 days) with few or no sales. | `description`, `photos` (secondary), `item_specifics`, `best_offer`, or `price` only when the listing is clearly not the best total-cost option (plan 67 price track) | Cut below the floor. |
| `visibility_first` | visibility | The lever the funnel would name is a click, conversion, or money experiment that the plan 67 start gate would refuse (trailing-14-day pace projects more than 30 days to its target). | `category`, `item_specifics`, or `title` for search reach, else `none` | Start the refused experiment. |
| `stock_mismatch` | hold | eBay quantity and KK stock disagree, or stock is 0. | `none` (quantity sync owns the fix) | Invent quantity; write any diagnosis lever. |
| `open_experiment` | hold | The listing already has an open experiment. | `none` until it closes | Open a second experiment. |
| `label_pending` | hold | The newest sale has an unknown label cost. | `none` for profit levers; a visibility, click, or conversion cause may still be named | Treat the unlabeled sale as a loss. |
| `healthy` | — | Every funnel step and profit check passes. | `none` | Close a labeled losing sale as healthy. |

The cause list may grow only by a later locked owner decision. `low_conversion` and `visibility_first` come from the 2026-12-20 amendment.

## Diagnosis order

Evaluate top to bottom. The first rule that fires names the cause.

1. **Protected — excluded, fail closed.** `ebay_do_not_list`, backorder / `site_only_backorder`, and the operating freeze (KK-0025, KK-0034, KK-0034B, KK-0054) get no lever. Any doubt about protection holds the listing.
2. **Holds.** `stock_mismatch`, then `open_experiment`.
3. **Profit (labeled loss first).** If a labeled sale lost money, name the biggest of `under_floor`, `ad_cost`, `label_cost`, `fees`. Otherwise `under_floor` if the live price is below the floor, then `thin_profit_hold`.
4. **Label pending.** If the newest sale's label cost is unknown, profit causes wait (`label_pending` is recorded as a hold note). Continue to the funnel steps.
5. **Visibility.** `low_impressions`, then `category_or_specifics`.
6. **Click.** `low_ctr`.
7. **Conversion.** `low_conversion`.
8. **Healthy.** Only when nothing above fires and no labeled losing sale exists.

Funnel exceptions (amendment 2026-12-20):

- A healthy step is skipped; the diagnosis moves to the next step.
- Strong CTR on low impressions: name the conversion lever and flag the listing for visibility.
- About 200+ page views in 30 days with almost no sales: a conversion lever may come before click.
- If the plan 67 start gate would refuse the named lever's experiment, name `visibility_first` instead.

## Losing-sale rule

- A sale with a **known label cost** and **negative profit** must name a profit cause (`under_floor`, `ad_cost`, `label_cost`, or `fees`). It never closes as `healthy`.
- If a hold (stock mismatch, open experiment, family freeze, protected) blocks the lever, the cause is still recorded and the lever is `none` or another unblocked lever. The loss shows on what-needs-me.
- A sale with an **unknown label cost** is not a loss yet. Profit levers wait (`label_pending`). Visibility, stock, and open-experiment holds can still be diagnosed.
- Thin profit may cut ads or hand off to multi-buy or pack. It never cuts price.
- An under-floor price rises toward the floor inside the existing 10% move and caps.

## Holds and gates

- **Family freeze (plan 64).** A freeze wins for that lever. Diagnosis may name a different unfrozen lever on that sibling. `teach_only` members (KK-0067, KK-0069, KK-0067-0069B) and `excluded` members (KK-0067B) get lever `none`.
- **Open experiment.** One listing, one lever, one open experiment.
- **Fail closed.** A failed diagnosis pass, or any active eBay listing without that day's diagnosis, holds title, photo, price, ads, Best Offer, site price, category, specifics, multi-buy, and pack writes.
- **Auto flags.** If the lever family's auto flag is on, the existing safe path writes. If it is off, the path drafts for Smojo.
- **Usage.** At 70% weekly usage or in away mode, the agent review skips. Diagnosis still runs. Writes use the diagnosis lever. The skipped review cannot reorder or change a lever.
- **Lever change.** KK Listings / Smojo may change the lever only with a recorded data reason, only to a lever in the locked set, and safety gates still block the write.

## Amendment 2026-12-21 (plan 70)

Source: [plan 70 README](../70-smart-ctr-and-nonblocking-multibuy/README.md) **Locked decisions** (owner 2026-12-21). Rules version 2 (`RULES_VERSION` in `listingDiagnosisMode.ts`). This amendment overrides the `low_ctr`, `low_conversion`, `label_cost`, and `thin_profit_hold` rows above where they differ. Ops: [`docs/ops/listing-ctr-benchmark.md`](../../../ops/listing-ctr-benchmark.md).

- **Basis.** CTR is judged on eBay **search** CTR, not total CTR. `smoothed_search_ctr` = (search views + `bayes_prior_impressions` × `prior_ctr`) ÷ (search impressions + `bayes_prior_impressions`); `prior_ctr` = pooled search CTR of the usable listings in the benchmark group. Raw `search_ctr` is stored beside it.
- **Thresholds.** Benchmark = top-quartile raw search CTR of our own category (4+ usable listings), else the store. Floor = clamp(0.6 × store top quartile, 1.5%, 2.0%). `low_ctr` when smoothed < max(0.7 × benchmark, floor). Needs 200+ search impressions and 7+ search days; below that the old total-CTR rule applies with `ctr_basis: total_fallback`. All values live in `brain_ctr_benchmark_config`.
- **Lever split.** `low_ctr` = search-card levers only: **hero photo #1** and **title**. Gallery photos #2–#12, description, and item specifics belong to `low_conversion` only.
- **Not stuck healthy.** At or above the threshold with views and 0 sales (14+ days, views ≥ `zero_sales_min_views`) → `low_conversion` with flag `ctr_ok`.
- **CTR exhaustion.** 2+ failed (`reverted` / `inconclusive`) hero-photo or title experiments in 90 days, or one of each → never `low_ctr`; `low_conversion` with flag `ctr_exhausted`, skipping levers that failed on the same target.
- **Multi-buy.** `label_cost` and `thin_profit_hold` no longer hand off to `multi_buy`; multi-buy is store hygiene outside diagnosis (plan 70 Pillar 3). `pack` hand-off is unchanged.
- **Rank.** Every row has `priority_score`: `low_ctr` = weight × search impressions × max(0, target − smoothed); `low_conversion` = weight × warm views × unit value; else `expected_profit_usd`. Order: `priority_score DESC`, `expected_profit_usd DESC`, `sku ASC`.


## Amendment 2026-12-22 (plan 71)

Source: [plan 71 README](../71-ebay-market-comps/README.md) **Locked decisions**, Integration with listing diagnosis (owner 2026-12-21). Rules version 3 (`RULES_VERSION` in `listingDiagnosisMode.ts`). Proof: [plan 71 EVIDENCE](../71-ebay-market-comps/EVIDENCE.md). Ops: [`docs/ops/market-comps.md`](../../../ops/market-comps.md).

- **Market context in evidence.** The diagnosis reads `v_brain_market_comps_context` (no network call) and writes `evidence.market`: active count and medians, `top10_median_landed`, `price_reference`, sold summary and `sold_source`, keywords, Top-10 mobile phrases, teardown, `comps_age_days`, `thin_market`.
- **Price signal.** The existing `price_not_best_total` fact is true only when the listing is not `thin_market`, comps are at most `max_comps_age_days` (7) old, and our landed price is at least `price_gap_pct` (10%) above the reference median (`top10_median_landed` when `top10_n` is at least 5, else the clean active median), and above the sold median when sold data exists. This sets flag `priced_above_market`. The `price` lever still goes through the plan 65 / 67 gates unchanged.
- **Demand.** `sell_through_rate` = sold count / (clean active count + sold count), only with unexpired sold data. Evidence-only `demand_tier`: `high_demand`, `balanced`, or `crowded` (defaults 50 / 20).
- **Flags only:** `priced_above_market`, evidence-only `priced_below_market` (at least 15% under the Top-10 median, fresh, not thin, `top10_n` 5 or more, not `low_conversion`, recent sales; never together with `priced_above_market`), `title_keyword_gap`, `thin_market`, `saturated`, and teardown gaps (`photo_count_below_top10`, `shipping_paid_vs_top10_free`).
- **Title order.** On `low_ctr`, `title_keyword_gap` moves `title` ahead of `photos` within the levers `low_ctr` already allows.
- **No new cause, no new lever, no price write.** The cause table and the allowed lever set above are unchanged. Market context never enters the cause rules; `thin_market`, `saturated`, `demand_tier`, `priced_below_market`, and teardown gaps are evidence only.

## Verification Steps

- [x] Every README cause is listed: `under_floor`, `ad_cost`, `label_cost`, `fees`, `thin_profit_hold`, `low_ctr`, `low_impressions`, `category_or_specifics`, `stock_mismatch`, `open_experiment`, `label_pending`, `healthy`.
- [x] Losing-sale rule stated.
- [x] Funnel order from the 2026-12-20 amendment encoded.
- [x] Label-pending, family freeze, open experiment, and healthy covered.
- [x] Every named lever is inside the locked lever set.
- [x] Phase 4 pure module and selftest implement this order (`supabase/functions/_shared/listingDiagnosisCore.ts`, `scripts/brain/66-listing-diagnosis-selftest.mjs`).

## Final Status

- [x] Phase 2 contract written 2026-12-20. No code, SQL, deploy, or listing write.
