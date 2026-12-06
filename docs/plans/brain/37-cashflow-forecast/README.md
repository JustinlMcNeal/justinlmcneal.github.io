# KK Brain — cashflow forecast

**Goal:** Give Justin a read-only 30-day cash picture: contribution in, planned cash out, a safe parcel size, gate what-ifs, and a phone-readable "can we afford X" answer. Propose and alert only. Never spend, never connect a bank.

**Done when:** `v_brain_cashflow_30d` is live and a SELECT returns the columns named in phase 4; `cashflowAfford.ts` tests pass for the $0-profit empty cap and a parcel over the soft cap; the cash tab on `pages/admin/brain.html` shows runway coverage, the three gates, and the tools reminder on a phone-width layout; a dry run of `mode:"cashflow"` records fire or no-fire in `EVIDENCE.md`; no Plaid call, no supplier order, and no marketplace write happened.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 11, 12, 13

Gated phases apply SQL, deploy, or write one live bell row. Workers write files only. Auto runs 11-13 with Justin's go.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · fiscal [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · profit [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · parcel math [`../../../js/admin/parcelImports/utils/parcelPlanMath.js`](../../../js/admin/parcelImports/utils/parcelPlanMath.js)

## Why

Gates and parcel caps already use Orders-page profit, but nothing answers "can we afford this parcel, this tool, or Amazon this month" in one place. Profit is contribution, not cash in the bank. This plan forecasts from that contribution plus known cash-out lines, and says so on the screen.

## Not this plan

- The expenses page rework (roadmap Later). Plan 36 owns mileage, tax export, and the true P&L contract. This plan reads those numbers when they exist.
- Plaid or any bank connect. Privacy decision stays off.
- Placing a parcel order, paying Amazon, or turning on Higgsfield.
- A second profit SOT. Trailing profit is `v_order_summary_plus.profit_cents`.
- A new edge function. The project is at the function cap (402 on 2026-12-05).

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 25, 13, and 36 Done. Phase 1 stops if `v_order_summary_plus` or `parcel_plan_items` is missing. |
| Cash in | Trailing 30 days of `profit_cents` where `order_date` is in range (the Orders page already filters `order_date`). eBay `ebay_finance_transactions.amount_cents` for `transaction_type = 'SALE'` is a payout-equivalent proxy, not a deposit date. No payout calendar table was found. |
| Cash out | `expenses` rows that survive the double-count rules, plus planned parcel goods, plus Amazon reserve $40/mo (4000 cents), plus Higgsfield $0 until plan 22 names a price. |
| Not cash out | eBay fee rows already inside per-order profit. Migration `20260510_ebay_finance_transactions.sql` says not to subtract those monthly `expenses` from a P&L that uses `v_ebay_order_profit`. Ad fees in `fee_ad_cents` are the same kind of double count. |
| Parcel dollars | Prefer the latest `brain_notifications` theme `restock` payload total from plan 13. Else sum `parcel_plan_items` with `status = 'planned'` using `parcelPlanMath.js` fallback `fxRate` 7.21. Label that path fallback. |
| Safe parcel | Min of $500 and 50% of trailing 30-day profit. Missing or negative profit => cap $0. Same lock as plan 13 and FISCAL.md. |
| Runway | Coverage of planned cash-out by trailing contribution, in days. Not a bank balance. The tab says that in one sentence. |
| Gates | Distances to $100 / $150 / $200 on the same trailing profit. A what-if adds a hypothetical amount and recomputes distance. Tools are not in the gate number. |
| Alerts | `brain_settings.cash_alerts_enabled` default false, `alert_runway_days` default 30. Bell theme `cashflow`, severity `action`, one row, decision lever `cashflow_forecast`, status `proposed`, `usage_class` `light`. No push unless plan 11's sender is already live; this plan does not send push. |
| Chat | Read-only afford answer on the chat home phase 1 names. No new `brain-chat` function. If chat has not landed, the answer lives on `mode:"cashflow"`. |
| Kill switch | A forecast is not a marketplace act. Still log the bell. Do not flip `acts_enabled`. |
| Phone | Cash tab is one column, large figures, no hover-only control. The bell row opens that tab. |

## Constraints

- Workers never apply, deploy, spend, print secrets, or push to main.
- Do not grant `anon` select on the new view. `v_order_summary_plus` is granted to anon today; this view is not.
- Do not edit `brainPulseSensors.ts`, `js/shared/adminNav.js`, `ebay-manage-listing`, or `ebay-manage-ads`.
- Do not run beside plan 38 or 39 while they edit `pages/admin/brain.html` or `brain-ebay-pulse`.
- `personal_expenses` is a different table. Do not read it into shop cash-out.
- Classify the job light. Higgsfield, Apify, Twilio, and Plaid keep their own budgets and stay out of the Super pool.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Is SALE amount_cents good enough as the payout proxy? | Yes. Label it payout-equivalent, not cash in the bank. |
| Connect Plaid so runway uses a real balance? | No. Stays off. |
| Count Amazon ~$40/mo before the $150 gate? | Yes, as a reserve line. Do not pay it from this plan. |
| What monthly Higgsfield number? | $0 until plan 22 writes a price. |
| When should the bell fire? | Coverage under 30 days, or safe parcel cap $0, or net 30d under 0. Alerts stay off until you say on in phase 13. |

## Shared files

Edits `supabase/functions/brain-ebay-pulse/index.ts` (phase 7), the chat file phase 1 names (phase 8), and `pages/admin/brain.html` (phase 10). Adds `supabase/functions/_shared/cashflowAfford.ts` and `js/admin/brain/cashflow.js`. Does not edit `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   phases 2 and 3 (both P, different docs); phases 4 and 5 (both D, different SQL files) after those docs
NOT:  solo beside anything; this plan beside 38 or 39 while they edit brain.html or brain-ebay-pulse
```

Up to 3 chats. See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## How to execute

1. Leave Auto-chain off until Justin promotes the plan.
2. `Do KK brain/cashflow-forecast phase N` — one phase per chat, from [`PROMPTS.md`](PROMPTS.md).
3. Mark a PHASES row Done only when its Exit is true.
4. Phases 11-13 wait for Justin's go and are run by Auto.
5. The close phase sets Status Done (date) here, in `docs/plans/README.md`, in `docs/plans/brain/README.md`, and on the roadmap row.

## Phase 1 findings

Not filled yet.
