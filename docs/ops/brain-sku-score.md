# Brain SKU score: ops runbook

Plain-English guide (factors, chart score moves): [`brain-sku-score-guide.md`](brain-sku-score-guide.md) · Plan: [`docs/plans/brain/06-sku-score`](../plans/brain/06-sku-score/README.md) · accuracy: [`43-sku-score-accuracy`](../plans/brain/43-sku-score-accuracy/README.md) · weights lock: [`SKU-SCORE.md`](../plans/brain/01-foundation/SKU-SCORE.md) · do-not-list: [`DO-NOT-LIST.md`](../plans/brain/01-foundation/DO-NOT-LIST.md) · usage: [`USAGE.md`](../plans/brain/01-foundation/USAGE.md) · decision log: [`brain-decision-log.md`](brain-decision-log.md)

The nightly SKU score gives every product a `0-100` score per platform, plus subscores, a confidence level, 7-day deltas, and a structured `why` JSON. Pulse uses it to rank items. Scoring is read-only against marketplaces: it makes no eBay/Amazon/TikTok API calls, no repricing, and never ends listings.

## Moving parts

| Piece | Path | Role |
|---|---|---|
| Pure math + rank core | `supabase/functions/_shared/brainScoreCore.ts` | `computeSkuScores()`, `rankPulseItemsByScore()`, constants. No Deno, `node:*`, HTTP, or DB imports, so Node 24 runs it directly. |
| DB loader / writer | `supabase/functions/_shared/brainScore.ts` | `loadSkuScoreSources`, `runSkuScore`, `loadSkuScoresForPulse`, ET `score_date`, decision-log summary. |
| Entry point | `brain-ebay-pulse` with `{"mode":"score"}` (optional `"dry_run": true`) | Early exit **before** `runAllSensors`, so nightly scoring never runs sensors. Same auth as Pulse (cron secret or admin JWT). No new Edge Function. |
| Schema | `supabase/migrations/20261219_brain_sku_scores.sql`, `20270228_brain_sku_score_accuracy.sql` (plan 43) | `brain_sku_scores`, `brain_sku_score_history`, `v_brain_sku_scores_heat`; plan 43 adds `products.seasonal_quiet`, `brain_set_product_seasonal_quiet()` and heat-view why-columns. |
| Cron template | `scripts/supabase/brain-sku-score-cron.sql` + `schedule-brain-sku-score-cron.mjs` | `brain-sku-score-nightly`. |
| Tests / checks / rollback | `scripts/brain/brain-score-selftest.mjs`, `scripts/brain/43-sku-score-accuracy-selftest.mjs`, `scripts/supabase/brain-sku-score-selftest.sql`, `brain-sku-score-check.sql`, `brain-sku-score-rollback.sql` | See below. |

## Weights and `COEFFICIENTS_VERSION` governance

- Locked weights (from `SKU-SCORE.md`): **profit 40, velocity 25, listing 15, stock 15, cross 5**.
- Current version: `COEFFICIENTS_VERSION = "2026-12-v3"` in `brainScoreCore.ts` (plan 44: listing subscore blends traffic conversion once the 90-day impression/view sample is >= 50, plus `why.traffic_issue`; weights unchanged; see [`brain-traffic.md`](brain-traffic.md)). Previous: `"2026-12-v2"` (plan 43: multi-SKU allocation, site channel, contribution-weighted overall; weights unchanged). Every row stores `coefficients_version`.
- A missing subscore stays `null` in `subscores` (never `0`). The present weights renormalize, subject to the guardrails below.
- **Any** change to a weight, curve, cap, or threshold must:
  1. update `brainScoreCore.ts` and bump `COEFFICIENTS_VERSION` (e.g. `2026-12-v2`),
  2. pass `node scripts/brain/brain-score-selftest.mjs`,
  3. get redeployed in `brain-ebay-pulse`, then run `--mode score --dry-run` and compare the before/after distributions,
  4. record the change in the plan `README.md`, `EVIDENCE.md`, and this file,
  5. mirror weights in `js/admin/brain/scoreChangeExplain.js` (`FACTORS`, `CROSS_WEIGHT`) and update `scoreGuide.js` + [`brain-sku-score-guide.md`](brain-sku-score-guide.md), so the Performance chart's score-move breakdown stays correct.
  Weight changes (not just bug fixes) need Justin's OK first, since `SKU-SCORE.md` is a brain lock.
- Deltas across a version bump are not apples to apples. Readers comparing `delta_7d` should check that `coefficients_version` matches.

## Subscore rules (eBay channel)

| Subscore | Source & rule |
|---|---|
| **Profit (40)** | Trailing 90d `v_ebay_order_profit.ebay_net_profit_cents` minus post-ship `orders_raw.refund_amount_cents`. Counts only **settled** orders, `finance_status IN ('complete', 'estimated_no_ad_fee')`. Organic 0%-ad sales never get a `NON_SALE_CHARGE` row and settle as `estimated_no_ad_fee` after 1h, so they **must** count (same rule as `v_order_summary_plus` and Plan 07). Excludes orders cancelled before ship (`refund_status = 'full' AND COALESCE(refund_reason,'cancelled_before_ship') = 'cancelled_before_ship'`), orders with more than one distinct `product_code` (Plan 06 only; plan 43 allocates them instead, see below), and orders with any unmapped line (`line_items_raw.product_id IS NULL`). Curve: `0.8 × unit-profit sigmoid` (centered on half the `200¢` bar) `+ 0.2 × trailing contribution`, then **shrunk toward 50 by `n/(n+3)`** (`n` = qualifying orders). `why.estimated_unit_margin_cents` (catalog price vs landed CPI) is context only, never realized SOT. |
| **Velocity (25)** | `max(units_30d, units_90d / 3)` from `v_ebay_product_recent_sales` (cancelled-before-ship orders excluded) → `100 × (1 − e^(−monthly/3))`. |
| **Listing (15)** | Active gallery images (`3+` = 30, `1-2` = 15), title length (`35+` = 20, `8-34` = 10), category + price + offer/listing link (10 + 10 + 15), `ebay_volume_promo_id` (15). `why.ctr` / `why.conv` = `"unwired"` until traffic counts exist (plan 44, `2026-12-v3`: see [`brain-traffic.md`](brain-traffic.md)). |
| **Stock (15)** | Per `products.code` from `v_inventory_channel_sync_candidates.available_qty_nonneg` (honors reservations + live virtual bundles). 0 sellable = `0` (`stockout` when listed). Drain = direct units + virtual-bundle component pull (grouped per `(bundle_variant_id, component_product_id)`, so multi-variant bundles like `KK-0016B` never multiply the pull). Cover `< 7d` = 20-40 (`cover_risk`), 7-30d = 60-100, 30-180d = 100, `> 180d` = 80 (`overstock`). 0 drain in 90d with stock = **neutral 50** (`idle_stock`, never 100). `ebay_current_qty > sellable` on any variant = −40 (`oversell_drift`). Virtual parents set `why.is_virtual_bundle = true`. |
| **Cross (5)** | `null` while only eBay is scored. Activates when 2 or more channels are `scored` (see Extension hooks). |

### Guardrails (applied after renormalization, in this order)

1. **Returns drag:** with `>= 2` post-ship refunded orders in 90d, subtract `min(15, max(5, return_rate × 30))` pts (`why.returns_90d`, `flags.returns_drag`).
2. **Negative-profit bleed cap:** `>= 2` qualifying orders with average net profit/unit `< 0¢` → score `<= 35` (`flags.negative_profit_bleed`).
3. **Dead-90d ceiling:** `units_90d = 0` and listing age `>= 14d` → score `<= 40` (`flags.dead_90d_cap`). This keeps a 0-sale SKU from outranking a real seller through renormalization.
4. **14-day new-listing grace:** age = `GREATEST(products.created_at, MIN(ebay_listing_inventory_cache.created_at))` (falls back to `products.created_at`), so an old KK-site SKU newly listed on eBay still gets launch grace (`flags.new_listing_grace`).

`why.top_drag` names the guardrail when one fired (`negative_profit_bleed`, `dead_90d`, `returns`, `oversell_drift`, `stockout`). Otherwise it names the weakest weighted subscore.

## States and DB invariants

- `state` is one of `scored / excluded / unscored / insufficient_data`.
- DB `CHECK`: numeric `score` (`0..100`) **if and only if** `state = 'scored'`. Every other state has `score IS NULL` and `confidence = 'none'`. The core mirrors this in `validateScoreRow`.
- `platform` is one of `overall / ebay / site / amazon / tiktok`.
- Unlisted or ended eBay products → `insufficient_data`. `site` / `amazon` / `tiktok` → `unscored` until their pods ship.
- `brain_sku_scores` keeps one current row per `(sku, platform)`. `brain_sku_score_history` is `UNIQUE (sku, platform, score_date)` (`America/New_York` date) and stores only `overall`, `ebay` and (plan 43) `site` rows in `scored` or `excluded` state. Same-day re-runs upsert and never duplicate. History rows keep `subscores`, `why` and `coefficients_version` (the chart's score-move breakdown reads them); `delta_prev` / `delta_7d` live only on `brain_sku_scores`.
- RLS: both tables are admin-only `SELECT` (`COALESCE(public.is_admin(), false)`), `service_role` ALL, `PUBLIC` and `anon` revoked. `v_brain_sku_scores_heat` is `security_invoker = true`.

## Plan 43: accuracy (`2026-12-v2`)

What changed on top of the Plan 06 rules above. Weights stay 40/25/15/15/5; impressions stay unwired (plan 44).

| Topic | Rule |
|---|---|
| Multi-SKU profit | Mixed-cart orders are no longer dropped. A settled order's net profit is split across its mapped SKUs by line revenue `quantity * COALESCE(post_discount_unit_price_cents, unit_price_cents)` (from `line_items_raw`); if all line revenue is 0, by quantity (same as plan 45). The split sums back to the order profit, so Orders-page profit never changes. `why.allocated_multi_sku_orders` counts them. Orders with any unmapped line are still excluded. |
| Settled (plan 47) | `finance_status IN ('complete','estimated_no_ad_fee')` only. `partial` (label cost unknown) is not fully settled: counted in `why.label_unknown_orders` / `unsettled_orders`, never as a profit order. |
| Site | Scored from KK site orders: `v_order_summary_plus` sessions `cs_live_%` in 90d (`profit_cents` = Orders profit SOT) + their `line_items_raw`. `cs_test_%` is ignored. Confidence is `low` while the SKU has fewer than 5 site profit orders. No listing subscore on site. |
| Amazon | Always `unscored` (`why.reason = 'amazon_unscored'`). |
| Overall | With 2+ scored channels, platforms are weighted by trailing contribution (equal when none is positive); `why.platform_weights`. |
| Seasonal | `products.seasonal_quiet` is loaded into `why.seasonal_quiet` (context for plan 50 season hold; no weight). Before migration `20270228` is applied the loader retries without the column (`source_counts.seasonal_quiet_wired = 0`). |
| Catalog margin | `why.estimated_unit_margin_cents = ebay_price_cents - products.unit_cost * 100` (context only, never realized profit). |
| Storage keys | Every row stores `why.profit_orders`, `why.units_90d`, `why.days_of_cover`; `overall` sums ebay + site and stores `why.platform_gap`. The heat view and Scores tab read these. |
| Idempotency | One current row per `(sku, platform)`, one history row per `(sku, platform, Eastern date)`. A same-day re-run updates, never duplicates. |
| Gap proposals | `overall.why.platform_gap >= 20` writes one `proposed` decision per SKU per Eastern day: actor `sku-score`, lever `score`, dedupe `sku-score-gap:<sku>:<date>`. Propose only, nothing changes automatically. Max 100 per run (rest counted as `gaps.skipped`). Dry runs only report `gaps.candidates`. |
| Health | A failed real run (source read, compute, invalid row or write) writes one `proposed` health decision per Eastern day: lever `health`, dedupe `sku-score-fail:<date>`. Previous scores are kept. Dry runs write nothing. |
| Ranking inputs | `loadSkuScoresForPulse` meta now carries `confidence`, `units_90d`, `days_of_cover`, `profit_orders`, `platform_gap` from the overall row. `rankPulseItemsByScore` still orders by severity tier first. |
| Scores tab | `js/admin/brain/scores.js` shows per channel confidence, profit-order count, units 90d and subscores (P/V/L/S/X), plus the platform gap badge (`review` at >= 20), days of cover and seasonal quiet. Falls back to Plan 06 columns until the migration is applied. |

Verify offline: `node scripts/brain/43-sku-score-accuracy-selftest.mjs` (pure math + loader/writer/gap/health against an in-memory fake client). Live proof after deploy: run `mode score` twice the same Eastern day and confirm history, `sku-score-gap:*` and `sku-score:<date>` counts do not grow.

## Do-not-list and future site coins

- If `products.ebay_do_not_list` is not explicitly `false` (`true` **or `null`**, fail closed), the `ebay` row is `state = 'excluded'`, `score = null`, `why.excluded = 'ebay_do_not_list'` (or `'do_not_list_unconfirmed'` for null). Known codes: `KK-0025`, `KK-0034`, `KK-0034B`, `KK-0054`, `KK-0033`.
- Until `site` is scored, `overall` for those SKUs is also `excluded`. Once Plan 17 scores `site`, legal site-only SKUs get a `site`-backed `overall` automatically while `ebay` stays permanently `excluded`. No migration is needed.
- **Hard rule for every reader:** `state = 'excluded'` on a channel is a hard block for acts/experiments on that channel. A score never justifies relisting a do-not-list SKU on eBay, and backorder/hack-order SKUs stay KK-site only.

## Pulse ranking and staleness

`rankPulseItemsByScore()` (called from Pulse `store` / `preview` / `send` via `loadSkuScoresForPulse`):

1. **Severity tier first:** `action` → `warn` → kept `info`. A score never lifts a `warn` above an `action`.
2. Within a tier, scored items first:
   - **Protect-hero themes** (`stock_sync`, `velocity`): **high score first**, so a bestseller stockout beats a slow-mover stockout.
   - **Fix themes** (`revive`, `listing_health`, `soft_profit`, `ads`, `multi_buy`, other): **low score first**.
3. Unscored items follow in their original sensor order. No item is ever dropped.
4. `revive-more` stays pinned right after the last `revive` item.
5. Bell `payload` gains `{ sku_score, score_state, score_top_drag, score_stale, coefficients_version }`.

Staleness (`brainScore.ts`): newest `computed_at` older than **48h** (`SCORE_STALE_WARN_HOURS`) → `score_stale = true` (warning only, still ranks). Older than **168h / 7d** (`SCORE_STALE_FALLBACK_HOURS`), or missing or errored → **fail open** to the original sensor order. A score read error never breaks Pulse.

## Usage class and schedule

- **Light** job (`USAGE.md`): keeps running past the ~70% weekly usage pool. It does DB reads and upserts only, with no LLM, image, or research calls.
- `brain-sku-score-nightly`: `0 6,7 * * *` UTC with an ET hour = 2 guard → exactly one run at **02:00 America/New_York** all year, 5h before the 7 AM Pulse. `timeout_milliseconds := 60000`, body `{"mode":"score"}`. The template only carries `__CRON_SECRET__`. The scheduler substitutes `CRON_SECRET` from `.env` at apply time and never prints it.
- The run aborts with **zero writes** if any source query errors or `products` is empty.
- Decision log: one summary row per ET score date via `_shared/brainLog.ts` (`actor = 'sku-score'`, `lever = 'score'`, `usage_class = 'light'`, `dedupe_key = 'sku-score:<score_date>'`, `is_test = false`), inserted `approved` then moved to `acted`. Logging fails open. Readers always filter `NOT is_test`.

## How to run things

All SQL goes through `node scripts/supabase/brain-exec-sql.mjs`. **Never** `supabase db push`. Never print `.env` or `bots.json`.

```powershell
# Pure-logic self-test (no network / DB / secrets)
node scripts/brain/brain-score-selftest.mjs

# Rolled-back SQL self-test (after the migration is applied). PASS = this exact error
node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sku-score-selftest.sql --expect-error brain_sku_score_selftest_passed

# RLS / security_invoker / anon audit
node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_sku_scores,brain_sku_score_history --views v_brain_sku_scores_heat

# Dry-run scoring on deployed code (writes 0 rows)
node scripts/supabase/invoke-brain-pulse.mjs --mode score --dry-run

# Live scoring (idempotent per ET day)
node scripts/supabase/invoke-brain-pulse.mjs --mode score

# Drift checks (SELECT-only)
node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sku-score-check.sql --split
node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-decisions-check.sql --split

# Cron: preview (secret redacted), then apply
node scripts/supabase/schedule-brain-sku-score-cron.mjs --print
node scripts/supabase/schedule-brain-sku-score-cron.mjs
```

### Drift check (`brain-sku-score-check.sql`)

| Check | Expect |
|---|---|
| `check_1_scores_by_platform_state_confidence` | Informational: eBay mostly `scored`, site/amazon `unscored`. |
| `check_2_do_not_list_with_ebay_score` | **0** violations. |
| `check_3_duplicate_history` | **0** duplicate groups. |
| `check_4_staleness` | `max_age_hours < 48` once cron is armed. |
| `check_5_sku_score_decisions` | One `acted` row per ET date, none left `approved`. |
| `check_6_top_5_scored` / `check_7_bottom_5_scored` | Informational sanity check (no dead SKU at the top, no excluded SKU anywhere). |

If any zero-expected check is non-zero, stop, mark the phase or incident Blocked, and tell Justin.

### Rollback

`scripts/supabase/brain-sku-score-rollback.sql` (one transaction, idempotent): unschedules `brain-sku-score-nightly`, drops `v_brain_sku_scores_heat`, then `brain_sku_score_history` and `brain_sku_scores`. All score data is lost. `brain_decisions` rows with `actor = 'sku-score'` stay as the audit trail. Run only on Justin's request, or in gated phases 10-13 if the schema or cron is half-applied and unusable. To pause without losing data, unschedule the cron only. Pulse then fails open (stale warning after 48h, sensor order after 7d).

```powershell
node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sku-score-rollback.sql
```

Function rollback: redeploy the previous `brain-ebay-pulse` version recorded in `EVIDENCE.md` (Phase 11). Never run `supabase functions download` in the repo root.

## Extension hooks

| Plan | Hook |
|---|---|
| **10 Brain page** | Reads `v_brain_sku_scores_heat` (name, `ebay_status`, score, deltas, `why`) for the Scores tab. Admin-only RLS already in place. |
| **13 Restock parcel** | Uses score as a restock tie-break. Skips `why.is_virtual_bundle = true` parents (restock the components). Uses `flags.cover_risk` / `stockout`. |
| **17 Site pod** | Plan 43 scores `site` from site orders itself (see below). A pod may still pass `site` inputs into `computeSkuScores()` via `channelInputs` (they win over site orders). Legal site-only coins get a `site`-backed `overall`. `ebay` stays `excluded`. |
| **21 Amazon** | Scores `amazon` the same way. With 2+ channels scored, `cross` (5) activates and `why.cross_learn_candidate = true` when the channel gap is `>= 20` pts (never across `excluded`). |
| **23 TikTok** | `tiktok` is already in the platform check. Same `channelInputs` path, no migration. |
| **26 Analytics views** | Reads `brain_sku_score_history` for trends (`delta_7d`, distribution by `score_date`). Compare only within one `coefficients_version`. |
| **32 Seasonal** | Populates `why.seasonal_tilt` (reserved, no weight change without a version bump). |
| **35 Reviews** | Populates `why.review_sentiment` (reserved, no weight change without a version bump). |

Any new weighted input is a coefficient change. Follow the governance steps above.
