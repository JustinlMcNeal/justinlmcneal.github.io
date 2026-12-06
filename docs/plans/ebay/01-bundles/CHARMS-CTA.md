# Charms singles CTA (phase 11)

**Applied:** 2026-12-06  
**Scope:** Charms ORDER_DISCOUNT members only. Mix & match not expanded.  
**Script:** `scripts/supabase/apply-charm-buy2-cta.mjs`

## CTA copy

- All five: short **Buy 2+ charms, save 10%** callout (auto at checkout).
- KK-0059 Yogurt also points at live 2-pack listing [`377707624776`](https://www.ebay.com/itm/377707624776).
- Idempotent marker: `<!-- kk-bundles-cta-v1 -->`.

## Results

| Code | Surface | Changed | Notes |
|---|---|---|---|
| KK-0008 | item | yes | inventory item description; listing 377134702047 |
| KK_0066 | offer | yes | offer 170245369011; listing 377194469550 |
| KK-0013 | offer | yes | offer 154356786011; listing 377245723509 |
| KK-0023 | group | yes | KK-0023-GROUP; listing 377590225264 |
| KK-0059 | group | yes | KK-0059-GROUP; listing 377300355552 + 2-pack pointer |

Re-check (same script, dry): all five report **already has CTA**. Mix & match membership untouched.
