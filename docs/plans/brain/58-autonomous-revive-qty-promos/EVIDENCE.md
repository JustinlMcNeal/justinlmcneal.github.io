# Plan 58 evidence

Autonomous revive, qty fix, multi-buy and one promo source. Dry runs for phases 2, 3 and 5 are in [README.md](README.md). This file records the phase 6 apply, deploy and live proofs.

## Phase 6: apply, deploy, prove (2026-12-14, ET)

| Step | Result |
|---|---|
| Backup | `backups/58p6/brain_settings-before.json`, `backups/58p6/fire-promos-before.json` (local, not committed) |
| Migration | `20270243_promotions_campaign_tag.sql` applied via `brain-exec-sql.mjs`. `promotions` now has nullable `campaign_tag` and `campaign_id`; the 2 existing `FIRE-` rows are tagged `brain_fire_sale`, and 2,842 rows stay NULL. No rows deleted. |
| Flag | `brain_settings.act_type_enabled.site_fire_sale_auto = true` (`acts_enabled`, `site_fire_sale` and `ebay_qty_lower` are already true) |
| Deploy | `brain-ebay-pulse` deployed with `--no-verify-jwt`. No other function was touched by this plan, and `brain-safe-act` was not deployed. |

### Live proof: multi-buy (eBay write, owner-approved t197u)

- **SKU:** KK-0070, listing 377636114709. The pick came from the phase 3 planner: buy 2, save 10%; $19.99 becomes $17.99 per unit, with about $4.89 unit profit, which is above the plan 54 floor. Sellable 11, sold_30d 0, no competitor volume data.
- **Script:** `node scripts/brain/58-multibuy-p6-live-proof.mjs`, 10:39 PM ET.
- **eBay:** `create_volume_discount` returned 200, promotion `1616584814407@EBAY_US`. The `get_volume_discount` readback shows status **RUNNING**, rules min 2 at 10% off. `products.ebay_volume_promo_id` is set.
- **Log:** `brain_act_log` `415c6eb1-77b8-48ea-b0dc-c05334d4fbc3` (`ebay_bundle_discount`, lever `multi_buy`; undo is to end the promotion or update it back to the prior tiers). Plan 45 experiment `01c8e57b-0b0f-43ed-8bae-48c7e38ebc6a` (lever `multi_buy`, 21-day window).
- **Activity:** `v_brain_activity` shows `experiment:01c8e57b…` on KK-0070, source `auto`, with "multi_buy: none -> buy 2 save 10%" and its hypothesis.
- KK-0023 was the second phase 3 pick, but its listing is already in the charms buy 2+ ORDER_DISCOUNT group, so it was not touched. The planner should treat group promotions as existing multi-buy. This is noted as a follow-up.

### Live proof: qty lower

- **No eligible mismatch.** The phase 3 planner was re-run live at 10:37 PM ET: 0 rows with eBay qty above sellable, and 16 variation rows with no cached eBay qty were left alone. Within the rules ("never raise", lower only to sellable), there was nothing to lower, so no eBay qty write was made. The route (`ebay_qty_lower`, flag on, undo kept) is unchanged from plan 48 and proven there.

### Automatic fire sales

- `invoke-brain-pulse.mjs --mode evaluate --dry-run` after the deploy: `fire_sale_auto` ok, `enabled: true`, `auto_flag: true`, 0 live Brain fire sales, 2 slots. It would fire **KK-0072** (stock 11, 0 site sales in 30 days, about $7.20 left per sale) and **KK-0016** (stock 11, about $6.73 left), each 20% off for 14 days. KK-0070 is now skipped because of the open multi-buy experiment. The next live pulse evaluate creates them within the cap of 2.
