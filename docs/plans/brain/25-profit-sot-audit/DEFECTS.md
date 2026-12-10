# Audit: Profit SOT defects (plan 25)

## Summary

Code-proven gaps from the phase 1 findings (README "Phase 1 findings", 2026-12-09). Each row comes from reading repo files only. No SQL was run, no API was called, and no dollar figure here comes from live data.

The displayed number in every fix is `v_order_summary_plus.profit_cents`. No fix adds a second profit formula.

## Audit Status

- [x] Findings documented (phase 2, from phase 1 file:line reads)
- [ ] Fixes planned in phases 4, 5, 6, 9, 10
- [ ] Verified live (phases 12-14)

## Defects

| # | Gap | Evidence (phase 1) | Severity | Owner phase | Fix |
|---|---|---|---|---|---|
| D1 | 500-row KPI re-sum | All-platform `fetchOrderKpis` re-sums `profit_cents` from `v_order_summary_plus` with `.limit(500)` and no count check (`api.js` ~830-834). Platform path uses `.limit(10000)`, which PostgREST max-rows may still cap. | High | 9 (reads 6 for trailing 30 days) | Sum `profit_cents` for the full filtered window with no silent cap. Trailing-30-day all / eBay / KK reads `v_brain_gate_tracker`. |
| D2 | Null coerced to 0 | Both KPI paths add `Number(r.profit_cents || 0)` (`api.js` ~844, ~893). Pending or estimated rows count as $0. | Medium | 9, display in 10 | Exclude null from the sum and return a pending count. Phase 10 shows the pending count next to `kpiProfit`. |
| D3 | eBay `estimated` falls through to fee-blind profit | `v_order_summary_plus` (`20260822` 339-350) is `COALESCE(ebay arm, amazon arm, f.profit_cents)`. For `estimated` (also `partial`, `pending_finances`, `missing`) the eBay arm is null, so `v_order_financials.profit_cents` is used. | High | 4 | New migration `20270212_v_order_summary_estimated_null.sql` with an outer CASE: `finance_status = 'estimated'` yields null. `complete` and `estimated_no_ad_fee` math unchanged. |
| D4 | Modal formula overwrites view `profit_cents` | `fetchOrderDetails` builds its own earnings - CPI - label - refund value and returns it as `profit_cents` (`api.js` 190-221). Refund and returned branches differ from `v_order_financials`. | Medium | 9, labels in 10 | Return the view `profit_cents`. Phase 10 labels earnings, CPI, and label as components and says when they do not tie. |
| D5 | Multi-line orders not prorated | Per-order profit only; plan 06 keeps multi-line orders out of per-SKU profit. | Low | Accept | No proration. Phase 5 parts view lists line count and product codes as context, not a second total. |
| D6 | Stripe fee absent | No fee or `balance_transaction` read in `stripe-webhook/index.ts`; no `stripe_fee` column in any migration. Site profit is gross of Stripe fees. | Low (known gap) | Accept (column in 5) | Record the gap. Phase 5 exposes `stripe_fee_cents` as null. Do not invent 2.9% + $0.30. |
| D7 | Shipment join duplication | `fulfillment_shipments` is upserted `onConflict: "stripe_checkout_session_id"` in four writers, so one session maps to at most one row. | None found | Accept | No aggregation in phase 4. Phase 13 confirms the unique constraint live. |
| D8 | Ad fee only from `NON_SALE_CHARGE` | `ebay-sync-finances` stores `amount_cents = abs(txn.amount)` (329-330); eBay SALE amount is already net of sale-embedded fees. `v_ebay_order_profit` subtracts only `NON_SALE_CHARGE` ad fees. | None found | Accept (exposed in 5) | No fee-math change. Phase 5 shows `per_order_ad_fee_cents` and sale fees as components. Assumes one SALE row per order. |

## Related notes (not defects)

- [ ] [DATABASE] Phase 4 restores the summary view's current repo grants: `security_invoker = true` (set by `20261103_security_phase3_security_invoker_views.sql`), SELECT to authenticated and service_role, no anon. The README's "anon granted today" line is stale; phase 12/13 confirms the live catalog.
- [ ] [DATABASE] Phases 5 and 6 create new views with `security_invoker = true`, revoke anon and public, and grant SELECT to authenticated and service_role.
- [ ] Phase 6 gate tracker has no row limit, which removes D1 for the 30-day gate.

## Out of Scope

- Live dollar totals (phase 13 evidence only).
- Subtracting tools (Grok, Higgsfield, Amazon ~$40/mo). Tools stay outside the number.
- Editing `api.js` in this phase.

## Verification Checklist

- [x] Every row matches a README Phase 1 finding.
- [x] Every row names phase 4, 5, 6, 9, or 10, or says accept.
- [x] No live data and no dollar total used.

## Final Status

Phase 2 memo written 2026-12-09. Fixes ship in phases 4, 5, 6, 9, and 10.
