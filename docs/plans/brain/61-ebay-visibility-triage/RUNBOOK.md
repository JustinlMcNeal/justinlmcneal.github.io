# KK Brain eBay visibility triage - runbook

Plan 61. Written 2026-12-15 (phase 6). Read-only triage plus a capped, undoable category / item-specifics lever. No scraping, no spend.

## Reading the funnel

Brain page, **Tools** tab, section **eBay visibility** (`js/admin/brain/visibility.js`, reads `v_brain_visibility_triage` + `brain_visibility_findings`):

- Funnel: 30-day impressions, views, click-through, units for listable active eBay listings (from plan 44 traffic).
- Ranked queue by **lost clicks**: clicks a listing would have earned at the best-quartile click-through of our own listings.
- Cause and owner per listing, plus the latest rank probe position.
- `window_ok` false means traffic covers too few days; treat causes as hints until it turns true.

Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode visibility --dry-run` returns the same queue plus up to 10 propose-only `visibility_fix` decisions (deduped per listing and cause). Non-dry runs only insert proposed decisions; no bell, no listing write.

## Cohort A vs B

| Cohort | Rule | Problem | First look |
|---|---|---|---|
| A | >= 500 impressions (30d) | Seen but not clicked | Title front, main photo, price |
| M | 50-499 impressions | Middle | Same as A, lower priority |
| B | < 50 impressions | Not seen | Category, item specifics, photos, stock |

Phase 1 found category and title length do **not** explain the 45230 vs 45237 gap (see [VISIBILITY-FINDINGS.md](VISIBILITY-FINDINGS.md)).

## Causes and owners

| Cause | Means | Owner |
|---|---|---|
| title_front | First 40 chars weak; click-through under half of best quartile | Plan 49 text optimizer (hint row) |
| photo | Low gallery image count | Plan 51 photo optimizer (hint row) |
| price | Price out of line with comps | Plan 54 price optimizer (hint row) |
| category | Looks miscategorised; verify with `get_item` | Plan 61 (capped lever) |
| aspects | Required / recommended item specifics missing or placeholder | Plan 61 (capped lever) |
| policy | Shipping / returns policy issue | Manual |
| stock | Out of stock | None (restock) |
| other | No fix signal | None |

Hints never edit plans 49, 51 or 54; their churn limits still apply. Do-not-list, backorder/hack-order and frozen coins (KK-0067, KK-0069, Lucky Set) are refused.

## Category / specifics changes and undo

Phase 5 made **0** live changes (all aspects candidates already had required specifics; category candidates were plausible fits). Follow-up: KK-0029 and KK-0019 carry Color `Default`; a true color from the photos is a valid aspects fix later.

Cap: 2 listings per day, 6 total, one change per listing, only through `ebay-manage-listing`. To undo one:

1. Find the row in `brain_act_log` for that SKU; it holds the before category / aspects.
2. Restore the before value through the same `ebay-manage-listing` path.
3. Close the plan 45 experiment (lever `category` or `aspects`) as restored. Stop and restore all if two changes settle worse.

## Rank probe cap

- Cron `brain-visibility-probe-nightly` (jobid 124, 02:15 AM ET, `x-cron-secret`), body `{"mode":"visibility","probe":true}`.
- Official eBay Browse API search only, one call per listing per ET day, `PROBE_DAILY_CAP` = 60, top 200 results scanned. No page scraping.
- Positions land in plan 33 `brain_market_comps` (source `ebay_api_own`), so the title-gap and price-position views fill from it.
- Pause: `select cron.unschedule('brain-visibility-probe-nightly');` via `brain-exec-sql.mjs`.

## Plan 72 readers (2026-12-22)

- **Recommended specifics:** plan 72 audits missing **Recommended** aspects from `ebay-taxonomy` (cache now keeps eBay's `usage` flag) as `aspect_fill` proposals. Required aspects stay with this plan. Any write would go through `ebay-manage-listing` on a gated pass.
- **Rank history:** plan 72 reads the daily rank probe history (`brain_market_comps`, `source = 'ebay_api_own'`, `raw.kind = 'visibility_rank_probe'`, `raw.position`, `observed_on`) for its ad-boost organic-rank guard (4–25, ≤ 7 days old) and its 14-day Top-3 ad taper. Changing the probe cap, keyword, or daily cadence changes those guards. Probe SKUs `KK-0064` / `KK-0066` map to `KK_0064` / `KK_0066`.
- See [`docs/ops/winner-cloning-impression-growth.md`](../../../ops/winner-cloning-impression-growth.md).
