# KK Brain profit SOT audit — phases

**One phase per job.** Auto-chain is off until this plan is promoted. Gated phases 12, 13, 14 are run by Auto with Justin's go. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Workers write docs, code, and SQL files only. They never apply, deploy, schedule, spend, or call a marketplace.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Require plan 05 Done (brain_decisions and _shared/brainLog.ts). Mark this plan, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active. Read v_order_summary_plus, v_ebay_order_profit, v_order_financials, fetchOrderKpis, fetchOrderDetails, ebay-sync-finances amount vs totalFeeAmount, fulfillment_shipments join, and stripe-webhook. Record grants, the order_date column, the 500 cap, the estimated fallthrough, whether a shipment can duplicate a session, and that no Stripe fee column exists. Count function entry files and [functions.*] in config.toml. On promote set Auto-chain on and leave Auto-run-gated unchanged. | README Phase 1 findings cover those facts; indexes Active; phase 1 Done | Promote if 05 is not Done; change SQL; call an API; print secrets |
| 2 | Defect memo | Not started | 1 | P | Write DEFECTS.md in this folder. One row per code-proven gap: 500-row KPI, estimated fallthrough to fee-blind profit, null coerced to 0, modal vs view, multi-line not prorated, Stripe absent, shipment join if phase 1 says it can duplicate, ad fee only from NON_SALE_CHARGE. Each row names the phase that fixes it or says accept. | DEFECTS.md exists and matches the README findings; phase 2 Done | Treat a hypothesis as a live dollar figure; edit the Orders page |
| 3 | Function-cap decision | Not started | 1 | P | Write the extend-not-add note in the README: profit_drift is a mode on brain-ebay-pulse, called from mode store, class light, no new cron, no new function, verify_jwt stays false. | README states that mode, the 7 AM job name, and usage class light; phase 3 Done | Add a function block; deploy; schedule a cron |
| 4 | Estimated-status view fix | Not started | 2 | D | Add one migration with the next free prefix that recreates v_order_summary_plus so an eBay session with finance_status estimated yields null profit_cents and does not fall through to v_order_financials. Leave complete and estimated_no_ad_fee math unchanged. Restore the grants phase 1 recorded. If phase 1 says fulfillment_shipments can duplicate a session, aggregate label cost in the ebay and amazon profit views in this same file. | Migration file exists; estimated is null; anon grant on the old view is unchanged from findings; phase 4 Done | Apply it; invent a Stripe column; change complete-order math |
| 5 | Parts view | Not started | 2 | D | Add one migration creating v_brain_order_profit_parts, security_invoker, one row per stripe_checkout_session_id: channel, finance_status, profit_cents, earnings, sale fees, per_order_ad_fee_cents, label cost, landed CPI cents, line count, product codes, stripe_fee_cents null. Revoke anon and public. Grant SELECT to authenticated and service_role. | File exists; no anon grant; stripe_fee_cents is null; phase 5 Done | Apply it; prorate multi-line profit; grant anon |
| 6 | Gate tracker view | Not started | 2 | D | Add one migration creating v_brain_gate_tracker, security_invoker. Trailing 30 days on order_date. Sum profit_cents for all, eBay (ebay_%), and site (not ebay_% and not amazon_%). Exclude null profit from the sum and count those rows as pending. Distances to 10000, 15000, and 20000 cents. A tools_reminder column states tools are not in the number, including Amazon at about $40/mo. Same grants as phase 5. | File exists; the three slices and the reminder are in the view; phase 6 Done | Apply it; subtract tool costs; use a 500-row limit |
| 7 | Tie-out query file | Not started | 4, 5, 6 | P | Write TIEOUT.sql in this folder. Read-only. It selects the phase 1 sample shape (5 eBay complete, 5 site, 5 multi-line) plus a check that parts sum to profit_cents within 1 cent and that estimated eBay rows are null. | TIEOUT.sql exists and is SELECT-only; phase 7 Done | Run it against live; print order PII beyond session id and SKU |
| 8 | Drift mode | Not started | 5, 6 | solo | Pure module or source-scan self-test (no Deno, no node: import). On brain-ebay-pulse add mode profit_drift (admin JWT or x-cron-secret, same as store). Compare parts to profit_cents for 30 days. On a break, insert one brain_notifications row theme health, severity action, dedupe key for that ET date, and a decision via brainLog.ts (lever profit_drift, usage_class light). Call it at the end of mode store. A clean result inserts nothing. No buyer name in the payload. | node scripts/brain/25-profit-sot-audit-p8-selftest.mjs exits 0 on that function; the README names the dedupe key; phase 8 Done | Deploy; call eBay; add a function; flip acts_enabled |
| 9 | Orders API SOT fix | Not started | 4, 6 | U | In api.js only: fetchOrderKpis for a dated window sums profit_cents without a silent 500 cap (use v_brain_gate_tracker when the window is the trailing 30 days). Do not coerce null profit to 0. Return a pending count. fetchOrderDetails keeps the view profit_cents as the SOT and does not subtract eBay fees a second time. | node --check passes on api.js; the 500 cap is gone for the dated profit total; phase 9 Done | Edit index.js or workspaceFinancials.js; deploy; change the formula |
| 10 | Orders display SOT fix | Not started | 9 | solo | In index.js show the tools-not-included line next to kpiProfit and the pending count. In workspaceFinancials.js label the earnings / CPI / label lines as components, and if they do not equal profit_cents show that the breakdown does not tie. The displayed total stays profit_cents. Phone: the KPI line wraps and stays readable under 400px. | node --check passes on both files; phase 10 Done | Edit api.js; invent a second total; push to main (this JS is live on push) |
| 11 | Phone gate feed | Not started | 6 | U | Add js/admin/brain/profitSotFeed.js and FEED.md. The module reads v_brain_gate_tracker and renders all / eBay / site, distances to $100 / $150 / $200, the pending count, and the tools reminder. Large type, stacked, no hover-only control. FEED.md says plan 10 gate.js and plan 18 import this module and do not recompute. | The module and FEED.md exist; node --check passes; phase 11 Done | Edit pages/admin/brain.html; subtract tools; call an API |
| 12 | Apply and deploy (GATED: owner go) | Not started | 4, 5, 6, 8, 9, 10, 11 | solo | Auto, owner go: confirm no new function, apply the phase 4-6 migrations, deploy brain-ebay-pulse only. Record an unauthenticated 401 and that anon cannot select the new views. Do not push the Orders JS or any other file to main in this phase. | Migrations applied; function deployed; 401 recorded; phase 12 Done | Run the sample; call eBay or Stripe; add a function |
| 13 | Live sample evidence (GATED: owner go) | Not started | 7, 12 | solo | Auto runs TIEOUT.sql read-only. Write EVIDENCE.md: session ids, channel, finance_status, component cents, tie-out pass or fail. No buyer name, no keys. If a row fails, leave this phase Not started and name the column. | EVIDENCE.md quotes 15 rows and a pass, or the phase stays Not started; phase 13 Done | Update a listing; invent a Stripe fee; print secrets |
| 14 | Drift bell evidence (GATED: owner go) | Not started | 8, 12 | solo | Auto calls profit_drift once. Record the JSON in EVIDENCE.md. If it inserts a bell, record that row id and confirm acts_enabled did not change. A clean result with zero new bells is a pass. | Evidence shows the response and the bell rule; phase 14 Done | Force a fake mismatch by editing orders; call a marketplace |
| 15 | Ops runbook | Not started | 13, 14 | X | Write RUNBOOK.md: how to read the gate feed on a phone, what a health drift bell means, where the sample lives, and that tools are outside the number. Link FEED.md and EVIDENCE.md from the README. | RUNBOOK.md exists and is linked; phase 15 Done | Deploy; change live profit rows |
| 16 | Indexes + plan close (solo) | Not started | 15 | solo | Confirm phases 1-15 are Done. Set Status Done (date) in this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four statuses are Done (date); phase 16 Done | Mark Done with a gated phase open; start another plan |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 2 defect memo | Phase 3 cap decision | (wait) |
| Phase 4 view fix | Phase 5 parts view | Phase 6 gate view |

**Solo:** 1, 8, 10, 12, 13, 14, 16. Phase 9 (U) and phase 11 (U) may run together only when phase 10 is not running.

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
