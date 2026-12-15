# Cashflow forecast — RUNBOOK

**Plan:** brain/37-cashflow-forecast. **Written:** 2026-12-15 (phase 6).

The Brain shows a read-only 30-day cash picture and answers "can we afford X". It never spends, never places a supplier order, never connects a bank, and never writes a bell or decision from the forecast.

## Where to look

- Admin → Brain → **Tools** tab → **Cash forecast (30d)** section (`js/admin/brain/cashflow.js`).
- Data: `v_brain_cashflow_30d` (admin / service_role only; anon has no SELECT).
- Rules: [`CASH-SOURCES.md`](CASH-SOURCES.md), [`DOUBLE-COUNT.md`](DOUBLE-COUNT.md). Proof: [`EVIDENCE.md`](EVIDENCE.md).

## Coverage is not a bank balance

- **Cash in** = trailing 30-day Orders-page `profit_cents` (contribution after fees, ads, COGS, labels). It is **not** money in the bank and not a payout.
- **Cash out** = planned parcel (`parcel_plan_items`, CNY → USD) + tools/software in the window + restock suggestion.
- **Coverage days** = how many days of run rate cover cash out. 0 means planned cash out is bigger than 30 days of contribution.
- `v_brain_true_pl` / `brain_tax_year` are books context only, never the gate. eBay fee expenses and `fee_ad_cents` are already inside profit; do not subtract them again. `personal_expenses` are excluded.

## Soft caps and gates

- **Safe parcel cap** = min($500, 50% of trailing 30d profit). $0 when profit is missing or negative.
- Afford answer **refuses** anything over the cap and says by how much. It is advice only; nothing is ordered.
- Gate distances show how far trailing profit is from $100 / $150 / $200.

## Tools reminder

- Tools and software (Grok Bot plan, Supabase, Shippo, etc.) are **not** in the gate math. They show as a reminder line under cash out. Check them before saying yes to a parcel.

## Ask "can we afford X"

- UI: type an amount in the what-if box in the Cash section.
- CLI (read-only): `node scripts/supabase/invoke-brain-pulse.mjs --mode cashflow --dry-run`. Body fields `amount_cents` and `kind` (`parcel` | `tool` | `other`) give the afford answer. `written` is always 0.

## Alerts stay off

- `brain_settings.cash_alerts_enabled` stays **false** (`alert_runway_days` default 30). Turning alerts on or inserting a cashflow bell is a write and needs Justin's go; it is not part of this plan.

## Needs you (Justin's OK required)

- Any real spend: placing a parcel/supplier order, buying a tool, paying anything.
- Flipping `cash_alerts_enabled` to true or adding a cashflow bell.
- Connecting a bank (Plaid or similar).
