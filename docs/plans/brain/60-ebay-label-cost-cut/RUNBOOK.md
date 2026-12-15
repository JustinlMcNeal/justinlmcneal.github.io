# KK Brain eBay label cost cut - runbook

Plan 60. Written 2026-12-15 (phase 6). Read-only advice plus a capped, undoable shipping-service lever. The Brain never buys a label.

## What the section shows

Brain page, **Tools** tab, section **eBay label cost** (`js/admin/brain/labelCost.js`, reads `v_brain_label_cost`):

- Label spend vs net profit on eBay orders (phase 5 dry run: $497.24 vs $167.52, 2.97x).
- Light-tier (<= 85 g) orders and label spend.
- Per SKU: orders, labels paid, avg label, weight, service mix, suggested service and saving per order / month.
- "Buy this service next time" text only. No Buy button, no label purchase.

Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode label_cost --dry-run` returns the same report plus propose-only `label_service_pick` rows (max 10 per run, one per SKU). Non-dry runs only insert proposed decisions; no bell, no listing write.

## Cheapest-service rule per tier

From [LABEL-FINDINGS.md](LABEL-FINDINGS.md), coded in `supabase/functions/_shared/labelServicePick.ts`:

| Tier | Service | Verdict |
|---|---|---|
| <= 85 g, item <= $20, flat (<= 1/4 in), SKU in `CONFIRMED_FLAT_SKUS` | eBay Standard Envelope (~$1.07) | switch |
| <= 85 g, likely flat (KK-0018, KK-0019, KK-0032, KK-0015) but not measured | Envelope candidate | needs_check |
| everything else (incl. 86-113 g, 114-210 g, > 210 g) | USPS Ground Advantage | keep (already cheapest parcel service) |
| null weight, ebay_do_not_list, backorder, frozen coins KK-0067 / KK-0069 / Lucky Set | none | refuse |

To unlock a SKU: measure it; if <= 1/4 in thick, add it to `CONFIRMED_FLAT_SKUS`, redeploy brain-ebay-pulse, and buy eBay Standard Envelope on its next order by hand.

## Live shipping changes and undo

Phase 5 made **0** live changes (no SKU confirmed flat), so nothing needs undoing today.

If a later run changes a listing's shipping service (cap: 3 per day, 10 total, via `ebay-manage-listing`):

1. Find the row in `brain_act_log` for that SKU; it holds the before value (undo).
2. Restore the old shipping service / fulfillment policy through the same `ebay-manage-listing` path with the before value.
3. Close the plan 45 experiment (lever `shipping`) as restored. Stop and restore all if two changes settle worse than baseline.

Never change do-not-list, backorder/hack-order or frozen-coin listings. Never change what the buyer pays.

## Weights are backfilled, not measured

`20270245b_fulfillment_weight_backfill.sql` copied `products.weight_g` into `fulfillment_shipments.package_weight_g_final` only where it was null (228 rows filled, 234 of 267 now set). These are catalog item weights, not scale weights with packaging. Enter the real package weight when a label is bought to sharpen the tiers.
