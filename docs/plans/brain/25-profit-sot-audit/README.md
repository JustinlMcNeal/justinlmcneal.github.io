# KK Brain — profit SOT audit

**Goal:** Make the Orders-page combined profit the only number fiscal gates and Brain scores trust, by reconciling it to eBay fees, ad fees, Shippo labels, and landed CPI, fixing the defects that are already visible in code, and feeding a trailing-30-day gate tracker to the Brain page and the Advisor.

**Done when:** `v_order_summary_plus.profit_cents` is still the only profit SOT; an eBay order whose finance status is `estimated` no longer falls through to a fee-blind fallback; the Orders KPI no longer treats a silent 500-row cap as a full total; `v_brain_order_profit_parts` and `v_brain_gate_tracker` exist with no anon grant; a light `profit_drift` check inside the existing 7 AM pulse raises one `health` bell item when the 30-day tie-out breaks; a live sample of real orders is written up in `EVIDENCE.md`; the phone feed shows all / eBay / site distance to $100 / $150 / $200 and says tools are not in the number.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 12, 13, 14

Gated phases apply SQL, deploy `brain-ebay-pulse`, read live orders, or insert a bell row. Workers write files only. Auto runs 12-14 with Justin's go.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) · [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · Orders KPI [`../../../js/admin/lineItemsOrders/api.js`](../../../js/admin/lineItemsOrders/api.js) · profit views [`../../../supabase/migrations/20260822_update_order_summary_landed_cpi.sql`](../../../supabase/migrations/20260822_update_order_summary_landed_cpi.sql) · finances sync [`../../../supabase/functions/ebay-sync-finances/index.ts`](../../../supabase/functions/ebay-sync-finances/index.ts)

## Why

Gates ($100 / $150 / $200) and every later score read this number. The view, the KPI, and the order modal do not all use it the same way. `fetchOrderKpis` re-sums `profit_cents` from the latest 500 rows (`api.js`). `v_order_summary_plus` only takes eBay profit for `complete` and `estimated_no_ad_fee`, then falls through to `v_order_financials.profit_cents`, which is `total_paid` minus refunds, landed CPI, and the label, with no eBay fee. The modal sets profit to null when `finance_status` is `estimated`. No Stripe fee column exists in the repo. Tools stay outside the number (Amazon planning cost ~$40/mo is a tool, not part of this profit).

## Not this plan

- A second profit formula, a true P&L, or subtracting Grok, Higgsfield, or the Amazon API sub (plan 36 owns the books view).
- Turning on Amazon, ads, or price acts.
- A new edge function. The repo has on the order of 100 function entry files and ENDGAME records a 402 on 2026-12-05.
- Revoking anon SELECT on the existing order views (they are granted today; changing that is out of scope).
- Scraping eBay. Fees come from `ebay_finance_transactions` via `ebay-sync-finances`.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plan 05 Done (`brain_decisions` and `_shared/brainLog.ts`). This plan does not start without them. |
| SOT | `v_order_summary_plus.profit_cents` only. Date filter column on the list is `order_date`. |
| eBay estimated | Recreate the view so `finance_status = 'estimated'` stores null profit, matching the modal. Do not coerce that null to 0 in the KPI. |
| Fees | `v_ebay_order_profit` already stores `total_fee_cents` and does not subtract it again. `per_order_ad_fee_cents` is `NON_SALE_CHARGE`. Phase 1 confirms `amount_cents` vs `totalFeeAmount` in `ebay-sync-finances` before any fee math changes. |
| Label | `fulfillment_shipments.label_cost_cents` (Shippo). Aggregate per session only if phase 1 finds the join can duplicate rows. |
| Landed CPI | `order_line_cpi_usd` (variant override, else `unit_cost` plus supplier ship). |
| Stripe | No fee column and none in `stripe-webhook`. Do not invent 2.9% + $0.30. |
| Multi-line | Order profit stays per `stripe_checkout_session_id`. The parts view exposes line count and product codes. It does not prorate. Plan 06 already keeps multi-line orders out of per-SKU profit. |
| Gate feed | Trailing 30 days, slices all / eBay (`ebay_%`) / site (not `ebay_%` and not `amazon_%`). Distances to 10000, 15000, and 20000 cents. Tools reminder on every row. Plan 10 and plan 18 read this view. They do not recompute. |
| Drift | Mode `profit_drift` on `brain-ebay-pulse`, also called from existing `mode:"store"` (job `brain-notifications-build-7am-et`). Light. One `health` / `action` bell per America/New_York day when any session in the window is off by more than 1 cent or the 30-day totals disagree by more than $1. A clean night writes no bell. Decision row required. No marketplace call. |
| Phone | The feed and the bell row are readable one-handed. No hover-only control. No buyer name in the drift payload. |
| Kill switch | A drift bell is not a marketplace act and does not flip `acts_enabled`. |

## Constraints

- Workers never apply, deploy, commit, push, print secrets, or call eBay, Amazon, TikTok, Shippo, or Stripe.
- New views: `security_invoker = true`, revoke anon and public, grant SELECT to authenticated and service_role. Do not copy the anon grant that `v_order_summary_plus` has today.
- Replacing `v_order_summary_plus` must restore the grants phase 1 recorded. Use the next free migration prefix. Do not edit `20260822` in place.
- Do not edit `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.
- Do not run beside plan 26 or 27 while they edit `brain-ebay-pulse`.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Subtract a Stripe fee we do not store? | No. Record the gap. Gate math stays `profit_cents`. |
| When does drift raise a bell? | A session off by more than 1 cent, or 30-day totals off by more than $1. One bell per ET day. |
| How big is the live sample? | 15 orders: 5 eBay `complete`, 5 site, 5 multi-line (use Amazon rows if a fifth channel is what exists). |
| Revoke anon on the old profit views? | No. |

## Shared files

Edits `supabase/functions/brain-ebay-pulse/index.ts`, `js/admin/lineItemsOrders/api.js`, `js/admin/lineItemsOrders/index.js`, and `js/admin/lineItemsOrders/workspaceFinancials.js`. Adds `js/admin/brain/profitSotFeed.js`. Does not edit `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   phases 2 and 3 (both P, different files); phases 4, 5, and 6 (all D, different migrations) after phase 2
NOT:  solo beside anything; this plan beside 26 or 27 while brain-ebay-pulse is open
```

Up to 3 chats. See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## How to execute

1. Leave Auto-chain off until Justin promotes the plan.
2. `Do KK brain/profit-sot-audit phase N` — one phase per chat, from [`PROMPTS.md`](PROMPTS.md).
3. Mark a PHASES row Done only when its Exit is true.
4. Phases 12-14 wait for Justin's go and are run by Auto.
5. The close phase sets Status Done (date) here, in `docs/plans/README.md`, in `docs/plans/brain/README.md`, and on the roadmap row.

## ENDGAME notes

The map's gate for 25 is "apply + deploy". This README also gates the live sample and the drift bell, per the corrections section (live evidence is gated). The phase-count paragraph in ENDGAME still stops at plan 24. Plan 24 is not the final close (plan 40 is). This plan does not edit ENDGAME.
