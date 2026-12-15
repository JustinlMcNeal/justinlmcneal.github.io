# Double-count rules (plan 37)

## Summary

`profit_cents` already nets marketplace fees, COGS, and labels. The forecast must not subtract them again.

## Rules

- [ ] Do **not** subtract `expenses` rows in categories **Fees**, **Inventory**, or **Shipping** (already inside `profit_cents`; plan 36 CATEGORY-MAP)
- [ ] Do **not** subtract rows whose `notes` contain `Auto-imported from eBay Finances` or whose `description` matches `selling fees` (eBay fees, promoted listings / `fee_ad_cents`, store subscription)
- [ ] Do **not** subtract `fee_ad_cents` or any eBay fee column separately
- [ ] **Exclude `personal_expenses`** entirely (personal, not business cash)
- [ ] Do not add `v_brain_true_pl` / `brain_tax_year` totals to cash in; they are books context derived from the same `profit_cents`
- [ ] Do not sum the restock bell `cash_usd` on top of `parcel_plan_items` planned totals for the same parcel; planned items win
- [ ] Planned parcel uses `status = 'planned'` only; `removed` rows are ignored

## Verification Steps

- [ ] Phase 2 view SQL reads only `profit_cents` for cash in and overhead categories for tools
- [ ] Phase 5 evidence shows no fee category in cash out
