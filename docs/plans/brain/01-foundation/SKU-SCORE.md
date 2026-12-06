# Product / SKU score (sketch)

**Status:** Design sketch for a later schema plan. No DB migration in foundation.

## Shape

Every SKU gets:

1. **Overall score** (0–100 working scale) — cross-channel health for Smojo / Merch
2. **Per-platform scores** (eBay, Amazon, KK site, …) — so wins can transfer

## Weight order (locked working)

Heaviest → lightest:

1. **Profit contribution** (after fees, ads, ship, landed CPI)
2. **Sell-through / velocity** (30d primary; 90d secondary for seasonal)
3. **Listing health** (CTR, conversion, search/browse mix if available)
4. **Stock-health / hero stockout risk** (incl. inbound ~7d lead)
5. **Cross-channel upside** (pattern works elsewhere; reviews/coupons on site)

## Input sketch (per platform)

| Input | Notes |
|---|---|
| `profit_unit` / trailing contribution | Soft ~$2 bar is context, not a binary score cliff |
| `units_30d` / `units_90d` | Velocity; avoid false “dead” on quiet weeks |
| `ctr`, `conv` | Listing health |
| `ad_spend` vs contribution | Waste flag |
| `days_cover_est` | From stock + formula (not one global DOC) |
| `returns_rate` | Light weight; cases stay out of Pulse notifications |
| `review_sentiment` / coupon use | Site pod / later optimization |
| `do_not_list` | Hard exclude from marketplace scores / relist |

## Cross-learn

If Amazon (later) score ≫ eBay on same SKU → propose eBay title/image/price pattern transfer (propose-first). Reverse also true. Never copy a do-not-list or policy-blocked offer across channels.

## Output uses

| Consumer | Use |
|---|---|
| Pulse | Rank “what to fix today” |
| Revive | Prioritize which SKUs enter checklist |
| Parcel / restock | Prefer high overall + healthy velocity |
| Fire sale | Low overall + site-only economics |

## Non-goals (this sketch)

- Production scoring tables
- Exact formula coefficients (tune in Pulse implementation)
- Auto-kill from score alone
