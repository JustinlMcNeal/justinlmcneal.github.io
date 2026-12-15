# Cash sources (plan 37)

## Summary

What the 30-day cashflow forecast counts as cash in and cash out. The forecast is a contribution-based picture, **not a bank balance**. It never spends, orders, connects a bank, or turns alerts on.

## Cash in

- **Trailing 30d contribution** = `sum(v_order_summary_plus.profit_cents)` where `order_date >= now() - 30 days` (refunds already netted in profit). Rows with null `profit_cents` are counted and reported, not guessed.
- **Run rate** = trailing 30d contribution / 30 per day.
- Label on screen: "Contribution, not cash in the bank."

## Books context (labelled, not cash in)

- `v_brain_true_pl` (`books_total_cents`, `overhead_cents`) and `brain_tax_year(int)` (plan 36 function) may be shown only as "books context". They are never added to cash in and never used as the gate.

## Cash out lines (next 30 days)

| Line | Source | Notes |
|---|---|---|
| Planned parcel | `parcel_plan_items` where `status = 'planned'`: `sum(unit_price_cny * qty + coalesce(seller_freight_cny, 0))` converted to USD | Goods + seller freight only; intl shipping estimate comes from parcel math, not invented here |
| Recurring tools / overhead | `expenses` overhead categories (plan 36 CATEGORY-MAP, non-auto rows), trailing 30d as next-30d estimate | Tools reminder only; **tools are not in the gate** |
| Restock bell | `brain_notifications` theme `restock`, `payload.cash_usd` | Shown as "suggested", never summed with planned parcel when the same lines are already planned |

## Derived figures

- **Coverage days** = (trailing 30d contribution - cash out lines) / run rate per day, floored at 0; null when run rate <= 0.
- **Safe parcel cap** = `min($500, 50% of trailing 30d contribution)`. **$0** when contribution is missing, null, zero, or negative.
- **Gate distances** = trailing 30d contribution vs **$100 / $150 / $200** monthly gates (amount still needed for each, 0 when reached).
- **Afford answer** = allow when amount <= safe cap, otherwise refuse with the shortfall. Read-only; never places an order.

## Alerts

- `brain_settings.cash_alerts_enabled` (default false) and `alert_runway_days` (default 30) do not exist yet (checked 2026-12-15); phase 2 adds them via `20270224b`. Turning alerts on or inserting a cashflow bell is a write, not a phase.

## Verification Steps

- [ ] Phase 2 view columns match the lines above
- [ ] Phase 2 selftest covers $0-profit empty cap and parcel over cap
