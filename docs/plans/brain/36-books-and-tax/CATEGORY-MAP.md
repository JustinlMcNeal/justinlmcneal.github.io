# Category map (plan 36)

## Summary

Which `expenses.category` values count as overhead in `v_brain_true_pl` and `brain_tax_year`. Overhead is subtracted from summed `profit_cents` for a labelled books total (`not_the_gate`). Anything already inside `profit_cents` is excluded so nothing is counted twice.

## Exclusion rules (applied before the category map)

- [ ] Exclude any row whose `notes` contains `Auto-imported from eBay Finances` (eBay fees, promoted listings, store subscription)
- [ ] Exclude any row whose `description` matches `selling fees` (case-insensitive), in any category

## Map (live categories, DB 2026-12-15)

| Category | Rows | Books treatment | Why |
|---|---|---|---|
| Fees | 19 | Exclude | Marketplace selling fees already inside profit |
| Inventory | 25 | Exclude | COGS already in profit via landed CPI |
| Shipping | 8 | Exclude | Postage / labels already in profit (`label_cost_cents`) |
| Software | 174 | Overhead (non-auto rows only) | OpenAI, Adobe, automation, SMS, cart |
| Platform Fees | 12 | Overhead (except "selling fees" lines) | Etsy listing fees, Amazon subscription, LLC renewal, Supabase |
| Office | 15 | Overhead | |
| Supplies | 11 | Overhead | Tape, boxes, packing |
| Website / Hosting | 7 | Overhead | |
| Bank Fees | 7 | Overhead | |
| Advertising | 4 | Overhead | Manual ads only (eBay promoted fees are auto rows, excluded) |
| Professional Fees | 2 | Overhead | |
| Phone / Internet | 1 | Overhead | |
| Travel / Meals | 1 | Overhead | |
| Other | 2 | Overhead | |
| Mileage | 13 | Overhead + miles | `amount_cents` = miles x `mileage_rate` (70 c/mi); tax year also reports miles |
| Unknown / new | - | Overhead, flagged | New categories must be added here in the same change |

## Verification Steps

- [ ] Phase 2 check SQL asserts every live category appears in this map
- [ ] Phase 5 read-only compare shows gate and books totals side by side
