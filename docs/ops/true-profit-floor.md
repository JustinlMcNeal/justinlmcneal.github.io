# True $2 profit floor (plan 65)

Automatic price, ad, Best Offer, seller-offer, multi-buy, pack, listing-create, and site-price writes refuse a sale that would leave less than $2 after conservative landed cost, fees, ads, and label. Listings already under that floor raise inside the existing plan 54 caps. Thin profit holds price. Plan: `docs/plans/brain/65-true-profit-floor/README.md`.

## Floor inputs

| Input | Rule |
|---|---|
| Landed CPI | Higher of product default CPI (`order_line_cpi_usd`) and each active variant override CPI. Missing cost refuses. |
| Label | Higher of the weight-tier estimate, `v_brain_label_cost` paid average, and the last paid eBay label. A $0 paid label is ignored. Missing estimate and missing paid label refuse. |
| Fees | eBay 13.25% + $0.40 plus the listing ad rate. Site uses card fee 2.9% + $0.30. |
| Margin | `max($2.00, 10% of conservative landed CPI)`. |

A live price under the floor is `below_floor`. KK-0059 Yellow at $12.35 with 10% ads, $3.29 landed, and a $5.97 label fails this floor.

## Price, ads, and other levers

- Under floor: raise toward the floor. Step = min(10% of price, distance to floor).
- At or above the floor and 90-day profit per unit under $2, or profit unknown: hold price.
- Raise above the floor only with sold-price evidence.
- Never lower because units are 0 or profit is thin. A healthy profit per unit may still lower toward a sold price that stays at or above the floor.
- Ads still lower when profit per unit is under $2.
- Best Offer auto-accept and auto-decline stay at or above the floor.
- Seller offers, multi-buy, packs, and listing create use the same floor.
- Site fire-sale math subtracts the weight-tier label and keeps the $2 bar.

After a raise, keep the floor price. Ads down, multi-buy, 2-pack, title, and photo come first. Price does not cut through the floor.

## Scoring

eBay experiment windows and 90-day profit count a sale only after label cost is known. `complete` with label $0 maps to `label_pending` and stays pending. A keep cannot fire on negative labeled profit per unit. Orders KPI math is unchanged.

## Caps and skips

Reuse plan 54: price 3/day, nightly 3, max 10% move, one lever, 14-day lever churn, one open experiment per SKU. Adult coins KK-0025 / KK-0034 / KK-0034B / KK-0054, do-not-list, and backorder stay refused. Sellable novelty coins use the same floor as other listings. Nightly pick ranks under-floor listings first. Missing floor skips `floor_unreachable`. One 10% step that cannot reach the floor still takes the capped step; the SKU stays eligible on a later night after churn.

Leave the live KK-0059 $12.35 experiment alone until its label is bought and the current judge runs. No manual listing edits.

## Nightly dry run

```powershell
node scripts/supabase/invoke-brain-pulse.mjs --mode price_offer_optimize --dry-run
```

Dry-run writes nothing. Unauthenticated `price_auto_apply` returns 401.

## Rollback

1. Turn `act_type_enabled.ebay_price_optimize_auto`, `ebay_ads_optimize_auto`, `ebay_best_offer_optimize_auto`, and `site_price_optimize_auto` off to stop new automatic writes.
2. Restore a live trial with `price_auto_apply` `{ action: "restore", trial_id }` only when the live value still equals ours.
3. Redeploy the previous `brain-safe-act` and `brain-ebay-pulse` builds if the floor code itself must come off. Keep each function's JWT setting (`verify_jwt` false). Add `--use-api` on 502.
4. No schema rollback. Plan 65 did not apply SQL.

## Plan 63 conflict

Do not run this plan beside plan 63 while both edit `brain-ebay-pulse` or `brain-safe-act`. Plan 63 already deployed those functions. Plan 65 deploy keeps the live plan 63 writers and adds the floor. Plan 63 later scoped push must keep the plan 65 hunks.

## Checks

- `node scripts/brain/65-true-profit-floor-selftest.mjs`
- `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-true-profit-floor-audit.sql --split`
- Audit rows: `docs/plans/brain/65-true-profit-floor/FLOOR-AUDIT.md`
