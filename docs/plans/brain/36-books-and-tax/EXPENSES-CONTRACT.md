# Expenses contract (plan 36)

## Summary

What the later expenses-page rework must keep so Brain books and tax reads keep working. The expenses table is a bookkeeping log. It is **not** a profit source of truth. The only gate number stays `v_order_summary_plus.profit_cents` (plan 25, `../01-foundation/PROFIT-SOT.md`).

## Current Status

- [x] Inventory read 2026-12-15 (phase 1, read-only; see README "Phase 1 findings")
- [ ] Expenses-page rework (Roadmap Later, not this plan)

## Scope

Table `public.expenses` and the readers this plan adds (`v_brain_true_pl`, `brain_tax_year`, mileage bell).

## Out of Scope

- Rebuilding `pages/admin/expenses.html` or `js/admin/expenses/*` (unchanged by plan 36)
- Plaid, DCCU, or any bank connector (off; no secret, function, or flag)
- Receipt photos, tax filing, tax advice

## Columns the rework must keep

| Column | Type | Rule |
|---|---|---|
| `id` | uuid | Stable key; mileage void targets it |
| `expense_date` | date | P&L and tax-year bucket date |
| `category` | text | Must stay a value in `CATEGORY-MAP.md`; renames need a map update in the same change |
| `description` | text | Free text; Brain matches "selling fees" lines here |
| `amount_cents` | integer | Positive cents; Mileage rows store miles x rate |
| `vendor` | text | Optional |
| `notes` | text | Keep the marker `Auto-imported from eBay Finances` on synced rows; mileage rows carry the Brain decision id |
| `miles` | numeric | Required when category = `Mileage` |
| `mileage_rate` | numeric | Cents per mile (live rows all 70) |
| `created_at` / `updated_at` | timestamptz | Audit only |

## Rules

- [ ] Expenses never feed `profit_cents`, a score input, or a fiscal gate
- [ ] Any books total built from expenses carries `report_label = not_the_gate` and is shown beside, never instead of, Orders-page profit
- [ ] Rows already inside profit are never subtracted again: category `Fees`, notes containing `Auto-imported from eBay Finances`, postage/labels, inventory purchases (landed CPI). See `CATEGORY-MAP.md`
- [ ] `ebay-sync-finances` keeps writing its marker so readers can exclude it
- [ ] Category `Mileage` keeps requiring `miles`; rate stays cents per mile
- [ ] No SSN, bank account, or routing number columns
- [ ] Plaid / bank sync stays off until Justin makes the privacy call in a separate plan

## Verification Steps

- [ ] After any rework, rerun `scripts/supabase/36-books-and-tax-check.sql` (added in phase 2)
- [ ] Confirm the column list above still matches `information_schema.columns` for `expenses`

## Risks / Concerns

- [RISK] eBay Starter Store subscription rows are auto-imported under `Software`; they are excluded by the marker rule even though they are overhead, not inside order profit (small, about $5/mo). Revisit in the rework
- [RISK] Manual `Shipping` rows (2025-03 to 2026-05) partly predate Shippo labels in profit (labels from 2026-01-18); excluded to avoid double counting, so pre-2026 postage is understated
