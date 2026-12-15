# KK Brain eBay label cost cut - phase 5 evidence

Written 2026-12-15 ~2:10 AM ET by Smojo (plan 60 phase 5, gated, covered by t208u/t209u + Auto-run-gated on). No label bought, no spend, no buyer price change, no listing written.

## Apply

| Check | Result |
|---|---|
| 20270245_v_brain_label_cost.sql | Applied via brain-exec-sql (exit 0) |
| View grants | anon SELECT = false; authenticated (admin) SELECT = true; 27 rows |
| 20270245b_fulfillment_weight_backfill.sql | Applied (exit 0) |
| Backfill count | package_weight_g_final not null: 6 -> 234 of 267 shipments (228 null rows filled; IS NULL guard, nothing overwritten) |

## Deploy

| Check | Result |
|---|---|
| brain-ebay-pulse deploy | Deployed (exit 0) |
| --unauth-check | PASS: 401 |
| Function count | 98 ACTIVE before, 98 after (unchanged) |

Note: local supabase/config.toml has an uncommitted [inbucket] -> [local_smtp] rename that CLI 2.72.4 rejects. Deploy used the HEAD config.toml temporarily; the local edit was restored right after (backup: backups/config.toml.p60p5.bak).

## Dry run (invoke-brain-pulse.mjs --mode label_cost --dry-run)

Saved: backups/p60-label-cost-dry.json. ok, buys_label false, listing_write false, written 0.

| Fact | Value |
|---|---|
| SKUs | 27 (7 blocked: do-not-list / unknown SKU / frozen) |
| eBay orders / labels | 88 / 86 |
| Label spend vs net profit | $497.24 vs $167.52 (2.97x) |
| Light tier SKUs / label spend | 15 / $305.63 |
| Proposed (propose-only) | 2: KK-0032 (needs_check, est ~$5.29), KK-0018 (needs_check, est ~$4.45) |

## Live shipping-service changes

**0 changes.** Reason: phase 1 marked the only go tier (eBay Standard Envelope) conditional on SKUs confirmed flat (<= 1/4 in). Thickness is not stored for any SKU and CONFIRMED_FLAT_SKUS in _shared/labelServicePick.ts is empty, so the picker returns needs_check, not switch, for every SKU. Every other tier is no-go (Ground Advantage is already the cheapest parcel service). No plan 45 experiment opened, no brain_act_log write.

To unlock later: measure KK-0018 / KK-0032 (and KK-0019, KK-0015); if <= 1/4 in, add them to CONFIRMED_FLAT_SKUS and buy eBay Standard Envelope on the next order.
