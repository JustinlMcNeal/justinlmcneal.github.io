# KK Brain — SKU score

**Goal:** A nightly overall score and a per-platform score for every SKU, with a why-JSON, using the weight order in `SKU-SCORE.md`, and Pulse ranking that reads it.

**Done when:** `brain_sku_scores` and `brain_sku_score_history` are live with admin read RLS; a `mode:"score"` run on `brain-ebay-pulse` writes eBay and overall scores and a history row; `ebay_do_not_list = true` SKUs have a null eBay score and `why.excluded`; the cron `brain-sku-score-nightly` exists and is classified light; one live run's counts are recorded; Pulse store order for actionable SKU items follows overall score ascending, nulls last.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 8, 9, 10, 11

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · weights [`../01-foundation/SKU-SCORE.md`](../01-foundation/SKU-SCORE.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · profit SOT [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) · decision log [`../05-decision-log/README.md`](../05-decision-log/README.md)

## Why

Pulse can flag stock, ads, and 30-day silence, but it cannot rank "what to fix first." SKU-SCORE.md locks the weight order and leaves coefficients to be tuned on real data. This plan is that tuner, the nightly job, and the ranking feed.

## Not this plan

- Amazon or KK-site scores that pretend those pods exist (rows are stored, scores stay null until plans 17 and 21).
- A second profit source of truth. Orders-page profit stays the fiscal SOT. This score uses an eBay slice only.
- CTR, impressions, or ad-spend dollars. They are not in the repo.
- Per-line profit proration. The sales view says that blocker still stands.
- Auto-kill, repricing, scrape-to-reprice, or any marketplace write.
- A new edge function. Score is a mode on `brain-ebay-pulse`.
- The Brain page heat list (plan 10 reads this table later).

## Decisions / Locked

| Topic | Decision |
|---|---|
| Promote | Plan 05 Status must start with Done before phase 1 marks this plan Active. |
| Weights | Heaviest to lightest, from SKU-SCORE.md: profit, velocity, listing health, stock health, cross-channel upside. |
| Starting weights | `profit 40`, `velocity 25`, `listing 15`, `stock 15`, `cross 5`, version string on every row. Phase 4 may change numbers only after a recorded read-only pass. Missing subscores are left out and the present weights are renormalized. Missing is never stored as zero. |
| Cross-channel | Weight stays in the file. Contribution is 0 until a site or Amazon score exists. Overall equals the eBay score this plan, `why.overall_equals_ebay = true`. |
| Profit input | `v_ebay_order_profit.ebay_net_profit_cents` only when `finance_status` is complete AND the order has a single `product_code` in `v_ebay_product_recent_sales`. Multi-line orders count toward units, not toward profit. |
| Velocity | `units_30d` primary and `units_90d` secondary from `v_ebay_product_recent_sales.sold_at` and `quantity`. Starting blend: `max(units_30d, units_90d / 3)` so a quiet month does not hide a 90-day seller. |
| Listing health | Image present and name length, same signals as `sensorListingHealth`. `ctr` and `conv` stay null. `why.ctr = unwired`. |
| Stock | Sellable qty from `v_inventory_channel_sync_candidates.available_qty_nonneg` versus 30-day units. Do not divide by zero. Active listing with sellable 0 is the stockout case. |
| Ads | `products.ebay_ad_rate_pct` may sit in why-JSON. Do not invent ad-spend dollars (the column is a rate, migration `20261113`). |
| Do-not-list | `products.ebay_do_not_list = true`: no numeric eBay or overall score. `why.excluded = ebay_do_not_list`. Fail closed if the flag is null or the lookup errors. |
| Platforms | Rows for `overall`, `ebay`, `site`, `amazon`. `site` and `amazon` scores are null, `why.not_scored_this_plan = true`. |
| History | Every successful compute appends `brain_sku_score_history`. Current table is one row per `(sku, platform)`. |
| Decision log | One summary `brain_decisions` row per score run (`actor` `sku-score`, `lever` `score`, `usage_class` `light`), not one row per SKU. |
| Job class | Nightly compute is **light** (USAGE.md: rules in code, no model). |
| Function cap | No new function and no new `config.toml` block. `mode:"score"` on `brain-ebay-pulse`, cron secret or admin JWT, same contract as `mode:"store"`. |
| Cron | Job name `brain-sku-score-nightly`, 02:00 America/New_York, DST guard like `scripts/supabase/brain-notifications-cron.sql` (UTC hours 6 and 7, run only when ET hour is 2). Body `{"mode":"score"}`. Secret placeholder `__CRON_SECRET__` only. |
| Ranking | In `brain-ebay-pulse`, before bell rows are built, sort actionable items that have an overall score ascending (worst first). Unscored items keep today's order after scored ones. |
| Ban risk | Read first-party tables only. No eBay Analytics call and no page scrape in this plan. |

## Grounded now (phase 1 re-checks)

- No `brain_sku_scores` table in the repo.
- `v_ebay_product_recent_sales` columns: `product_code`, `sold_at`, `kk_order_id`, `quantity`, price cents, `variant_title`, `source`. View comment: impressions and clicks have no source; per-product profit is not exposed because order profit is not prorated.
- `v_ebay_order_profit` is per `kk_order_id` (`ebay_net_profit_cents`, `finance_status`), from migration `20260822`.
- `sensorListingHealth` pushes `ctr-gap-note`: no CTR table.
- Do-not-list is `products.ebay_do_not_list` (migration `20260913`). Known codes in DO-NOT-LIST.md: KK-0025, KK-0034, KK-0034B, KK-0054, KK-0033.
- Stock view used by sensors: `v_inventory_channel_sync_candidates`.
- `config.toml` lists 17 functions. Planning brief: a 402 on 2026-12-05 forced deletion of `run-migration`, `run-migration-inventory`, and `db-check`.

## Constraints

- Shared files this plan touches: `supabase/functions/brain-ebay-pulse/index.ts` and new `supabase/functions/_shared/brainScore.ts`. It does not touch `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.
- Do not edit `brain-ebay-pulse` while plan 05's wiring phases are open. This plan starts after 05 is Done.
- Suggested migration name `supabase/migrations/20261219_brain_sku_scores.sql` (confirm the prefix is free).
- RLS matches `20261117_brain_act_log.sql`.
- Workers do not apply, deploy, schedule, or call marketplaces. Phases 8-11 are Auto with owner go.

## Open owner questions

No ENDGAME open-decision row for plan 06.

| Question | Default if you shrug |
|---|---|
| Score the KK site or Amazon in this plan? | No. Null scores and `not_scored_this_plan` until plans 17 and 21. Overall equals eBay. |
| How should multi-line order profit count? | It does not. Single-line finance-complete orders only. |
| New function `brain-sku-score` instead of a pulse mode? | No. Mode on `brain-ebay-pulse`. |

## Parallel chats

```text
OK:   phase 2 (migration file) is done before code; no second chat on brain-ebay-pulse
NOT:  this plan beside 05, or beside any plan editing brain-ebay-pulse
```

## How to execute

1. Wait until plan 05 Status starts with Done. Leave **Auto-chain** off until you promote.
2. Chat slug: `Do KK brain/sku-score phase N`.
3. Phases 1-7 are files and a read-only tuning query. Phases 8-11 need owner go (apply, deploy, cron, one live score run).
4. Close updates this README, both plan indexes, and `docs/plans/roadmap.md`.
