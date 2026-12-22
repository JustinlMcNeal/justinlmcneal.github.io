# Price, ads, and Best Offer optimizer (plan 54)

## Summary

Daily job that tunes eBay price, eBay ad rate, eBay Best Offer settings and, separately, the KK site price from each channel's own settled profit. It changes one lever on one listing per write, at most 3 writes a night without Confirm, never below the hard profit floor, judges each change on true profit, restores losers and keeps winners as champions. Plan: `docs/plans/brain/54-price-ads-offer-optimizer/README.md`.

## Current Status

- [x] [DONE] Code: `brain-safe-act` mode `price_auto_apply` (phase 4) and `brain-ebay-pulse` mode `price_offer_optimize` (phase 5).
- [x] [DONE] Cron files written, not run: `supabase/SETUP_PRICE_OFFER_OPTIMIZE_CRON.sql`, `scripts/supabase/schedule-price-offer-optimize-cron.mjs`.
- [ ] [TODO] Phase 6: apply migration `20270239`, record the ad-exposure baseline, deploy both functions, dry run writes nothing.
- [ ] [TODO] Phase 7: live smoke with `is_test` (1 cent, restored), four auto flags on (Amazon stays off), cron scheduled.

## Flow

1. Cron `brain-price-offer-optimize-daily` (`15 10,11 * * *` UTC, `x-cron-secret`, timeout 300000) posts `{"mode":"price_offer_optimize"}` to `brain-ebay-pulse`. Only the run that is 6:15 AM ET proceeds; the other returns `skipped: "not_eastern_run_hour"`. It runs after plan 49 (4 AM ET) and the experiment evaluation (cron 111).
2. **Settle:** `brain-safe-act` `price_auto_apply` `{ action: "settle" }` closes eBay trials whose experiment ended, then `{ action: "judge_site" }` judges site trials on label-known site orders. `revert`, profit fall or early harm restores the previous value only if the live value still equals ours; `keep` stores a champion and rests 14 days; a challenger that loses restores the champion and records the lost value (never retried).
3. **Gate (read only):** kill switch `acts_enabled`; away mode (price, ads and site price wait, including restores; Best Offer settings still run); per-lever flags `act_type_enabled.ebay_price_optimize_auto`, `ebay_ads_optimize_auto`, `ebay_best_offer_optimize_auto`, `site_price_optimize_auto` (missing = off); per-lever daily caps; nightly cap 3. A closed gate means no writes tonight (not a failure).
4. **Pick:** eBay listings that are active with a listing or offer id, `ebay_do_not_list` false (fail closed), not site-only backorder, sellable stock above 0, no open real experiment (any lever, including a plan 49 title test), no text change in 7 days, a lever not changed in 14 days, no resting champion. Site products: active, price and stock above 0, not backorder, same experiment and churn rules. Rank: lowest channel score, then lowest 90-day settled profit per unit, then champions due for a challenge.
5. **Write:** one `price_auto_apply` `{ action: "write", product_id, channel, lever? }` per pick until 3 writes or 10 calls. With every lever open the lever is left to `price_auto_apply` (order: ads lower, price, Best Offer, ads raise); when a lever is capped or refused tonight the next open lever is sent explicitly. `price_auto_apply` reads the live value, refuses protected coin campaigns and promotions, checks the floor, writes ONE lever, reads it back, logs and starts one experiment.

Never Amazon, never copies a price across channels (an eBay change never writes `products.price`), never creates campaigns, never replies to offers, never ends a listing; no buyer names.

## Caps and flags

| Setting | Meaning |
|---|---|
| `brain_settings.acts_enabled` | Kill switch. Off stops writes and restores. |
| `act_type_enabled.<lever>_optimize_auto` | Four flags seeded false; turned on after the live smoke (phase 7). `amazon_price_optimize_auto` stays false. |
| `daily_caps.<lever>_optimize_auto` | Price 3, ads 2, Best Offer 2, site price 2 per ET day. |
| `daily_caps.price_offer_optimize_nightly` | 3 writes per night across all levers (never above 3). |
| Away mode | Skips price, ad and site price writes and restores; Best Offer settings still run. |

Hard floor: conservative landed CPI + eBay FVF (13.25% + $0.40) + ad fee + conservative label; the price must leave at least max($2.00, 10% of that landed). Plan 65 details: `true-profit-floor.md`. Each price move is at most 10%; ad rate raises +2 points and never above 10%. The manual plan 16 preview, Confirm and Undo path uses the same floor. Plan 16 `price_auto` still refuses.

## Health

- A run failure (settle or judge_site error, pick or gate read, 401/403 or 5xx from `price_auto_apply`) or a read-back mismatch after a write writes ONE health decision and bell per ET day (dedupe `price-optimize-fail:<eastern_date>`). A failed note never changes a listing result.
- Read-only checks: `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-price-ads-offer-optimizer-check.sql --split`
- Trials: `brain_price_offer_trials` (status `live`, `refused`, `failed`, `readback_failed`, `restored`, `lost`); champions: `brain_price_offer_champions`; config: `brain_price_offer_config` (ad-exposure baseline).

## Manual runs

- Dry run (settle, judge_site and writes previewed through `price_auto_apply` dry_run; nothing written, no hour check, flags ignored for the preview): POST `brain-ebay-pulse` with `{"mode":"price_offer_optimize","dry_run":true}` using the cron secret, the service key or an admin session.
- Real run outside 6:15 AM ET: `{"mode":"price_offer_optimize","force":true}` with the cron secret or the service key only (an admin session gets 403).
- Schedule (phase 7 only): `node scripts/supabase/schedule-price-offer-optimize-cron.mjs` (`--dry-run` prints the SQL with secrets masked).

## Rollback

1. Turn the four `act_type_enabled.*_optimize_auto` flags off (settings_update) to stop new writes at once.
2. Restore a live trial if needed: `price_auto_apply` `{ action: "restore", trial_id }` (only when the live value still equals ours).
3. Redeploy `brain-safe-act` and `brain-ebay-pulse` without the plan 54 modes if needed.
4. `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-price-ads-offer-optimizer-rollback.sql` (unschedules the cron, drops the three tables, removes the flags and caps).

## Verification Steps

- [x] `node scripts/brain/54-price-ads-offer-optimizer-selftest.mjs`, `...-p4-selftest.mjs` and `...-p5-selftest.mjs` exit 0 (phase 5).
- [ ] Unauthenticated `price_auto_apply` returns 401; an admin real run of `price_offer_optimize` returns 403.
- [ ] Dry run writes no trial, act, decision or bell rows and lists protected and coordinated skips.
- [ ] `cron.job` shows `brain-price-offer-optimize-daily` active; crons 96, 97, 111 and 113–117 unchanged.

## Risks / Concerns

- [ ] [RISK] Frequent price changes can hurt eBay search: kept to one change per lever per listing per 14 days and 3 writes a night.
- [ ] [RISK] Ad spend creep: raises need traffic evidence, cap at 10% per listing, and total exposure cannot rise more than 10% above the go-live baseline.
- [ ] [RISK] Protected coin promos: unreadable campaigns or promotions refuse the write.

## Data-based experiment stops (plan 67)

Price, ads, Best Offer, shipping offer, multi-buy, and bundle experiments close on 40 clicks and are judged on settled profit per impression. Settle reads the new close reasons: target_keep crowns a champion; neutral_revert restores the previous value, not lost; not_enough_traffic leaves the value as is. See [experiment-data-stops.md](experiment-data-stops.md).

## Winner ad gate, guards and taper (plan 72, 2026-12-22)

- With `brain_growth_config.winner_ad_enabled` true (on since 2026-12-22, ceiling `winner_ad_max_rate_pct` 8.00), an ad raise needs the listing in `v_brain_growth_winners` plus the stock guard (available ≥ 3 and ≥ 14 days of stock) and the organic-rank guard (plan 61 rank 4–25, fresh within 7 days). Plan 54's 10% cap, +2 step, exposure ceiling, daily cap, and 14-day churn are unchanged.
- With `ad_taper_enabled` true, an `ad_taper` proposal (only for a plan 72 boost whose organic rank held Top 3 for 14 days) lowers the rate 2 points through the existing explicit lower path, only when `queued`, `decided_by` set, and `dry_run = false`. Below 2% it becomes `remove_listing_ad`.
- Plan 72 has no price writer; `margin_recovery_price` proposals are applied only through this plan's price path on Justin's go.
- Off: `winner_ad_enabled = false` / `ad_taper_enabled = false`. See [winner-cloning-impression-growth.md](winner-cloning-impression-growth.md).
