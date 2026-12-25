# How product scores work (plain-English guide)

Technical runbook: [`brain-sku-score.md`](brain-sku-score.md) · math: `supabase/functions/_shared/brainScoreCore.ts` · chart explainer: `js/admin/brain/scoreChangeExplain.js`

## Summary

Every night at **2 AM ET**, each product gets a **0-100 score** for each channel (eBay, Site) and an **Overall** score. Higher means healthier. Scoring only reads data; it never changes a listing, price, or stock. Pulse uses the score to decide what to look at first. The Performance tab shows the score, a chart of how it changed, and why.

## What goes into a score

Each factor is scored 0-100 on its own, then blended by weight.

| Factor | Weight | What it measures |
|---|---|---|
| Profit | 40% | Real profit per unit over the last 90 days, from settled orders only (after fees, shipping, ads and refunds). Few orders pull it toward 50 until there is enough evidence (3 orders = halfway trusted). |
| Sales speed | 25% | Units per month: the better of the last 30 days or the 90-day average. 1 sale/month ≈ 28, 3 ≈ 63, 6 ≈ 86, then it flattens toward 100. |
| Listing quality | 15% | eBay only. Photos (3+ = full marks), title length (35+ characters), category, price, live listing, volume promo. Once the listing has 50+ impressions in 90 days, half of this becomes how well views turn into sales (5% conversion = full marks). |
| Stock health | 15% | Days of stock left at the current sales pace. 30-180 days = 100; 7-30 days = 60-100; under 7 days = 20-40; over 180 days = 80. Sold out = 0. Stock that never sells = 50. eBay showing more than you have = −40. |

**Missing data is left out, not counted as zero.** If a factor has no data (for example, profit before the first settled order, or sales speed during the first 14 days of a listing), the other factors are scaled up to fill its share. This is why a score can jump when a factor joins or leaves.

## Penalties and caps

Applied after blending, in this order:

1. **Returns:** 2+ refunded orders in 90 days subtracts 5-15 points.
2. **Losing money:** 2+ orders that lost money on average caps the score at **35**.
3. **No sales in 90 days:** caps the score at **40** once the listing is 14+ days old.
4. **New listing grace:** the first 14 days on eBay skip the sales-based caps (a relist restarts this).

## Overall score

- **One channel scored:** Overall equals that channel's score.
- **Two or more channels:** each channel is weighted by how much profit it made (equal if none made profit), and the best channel's score adds a **5%** bonus.
- A channel marked **excluded** (for example eBay do-not-list items) is never scored and never justifies listing there.

## Reading the score chart

Open a product row in **Brain → Performance** to see the chart.

- **Black line:** score over time. The axis zooms to the product's range, so a 5-point move is easy to see.
- **Green ▲ / red ▼ on the line:** days the score moved **1 point or more**. The number next to it (for example `+5`) is the change.
- **Hover a marker** (or read **Score moves** under the chart on a phone) to see:
  - the change, from → to (for example `+5 (62 → 67)`);
  - which factors caused it and by how many points (for example `Sales speed +5 (units 30d 2 → 4)`);
  - penalties or caps that switched on or off;
  - a note when the scoring formula itself changed that day;
  - store changes (price, title, photos, promos) made **before** that score. A change you make today shows up in tomorrow's score.
- **Pink shapes under the axis:** store changes by type (see the legend). Click any marker to open that day in Activity.

### How the breakdown is calculated

The chart compares each day's saved score with the previous day's:

- A factor scored on both days gets `(change in its 0-100 score) × its weight ÷ total weight of the factors counted that day`.
- A factor that joined or left the blend gets the rest of the blend's movement (that is the rescaling described above), labelled with why, for example "left out during new-listing grace, relisted".
- Penalties and caps get whatever the blend doesn't explain.
- For a blended Overall, each channel gets `its share × its score change`, plus the 5% best-channel bonus.

The parts always add up to the real score change. Parts under 0.05 points are hidden.

## Examples from live data

| Product · day | Move | Breakdown shown |
|---|---|---|
| KK-0067 · Dec 11 | +13.7 | Sales speed +5.3 (units 30d 1 → 2) · Stock +3.2 · Profit +2.8 (avg profit/unit $6.96 → $7.52) · Listing +2.4 (volume promo added) |
| KK-0029 · Dec 17 | +31.8 | Sales speed +31.8 (left out during new-listing grace, relisted) |
| KK-0015 · Dec 16 (eBay) | −11.4 | Stock −13.6 (no recent sales, idle stock scores 50) · Penalties +2.3 (no-sales cap holding the score back less) |

## Keeping this accurate

- When a weight, curve, cap, or threshold changes in `brainScoreCore.ts`, update `FACTORS` / `CROSS_WEIGHT` in `js/admin/brain/scoreChangeExplain.js`, the panel copy in `js/admin/brain/scoreGuide.js`, and this guide in the same change.
- Run `node scripts/brain/57-scores-tab-upgrade-selftest.mjs` after any change to the chart or explainer.

## Experiments on the Performance tab (plan 67)

An open experiment shows progress toward its data target, for example "23 of 40 clicks · day 9 (min 7, cap 30)". A closed one shows a plain result line, for example "CTR 1.1% → 1.6% on 4,200 impressions, similar listings flat, +45%, kept". How to read these: [experiment-data-stops.md](experiment-data-stops.md).
