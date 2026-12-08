# KK Brain cashflow forecast — phases

**One phase per job.** Auto-chain stays off until this plan is promoted. Gated phases **11, 12, 13** (apply, deploy, one live evidence run). Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Workers write docs, code, and SQL files only. They never apply, deploy, spend, or call a marketplace.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Confirm plans 25, 13, and 36 are Done. Read v_order_summary_plus, order_date on v_order_summary, ebay_finance_transactions, expenses columns used by js/admin/expenses/api.js, parcel_plan_items, parcelPlanMath.js fx fallback 7.21, and brain-ebay-pulse modes. Record whether brain_settings, brainLog.ts, a restock bell theme, and a chat home exist. Count functions. Mark indexes Active. On promote set Auto-chain on and leave Auto-run-gated unchanged. | README Phase 1 findings name those objects and the function count; indexes Active; phase 1 Done | Apply SQL; deploy; call eBay, Stripe, Plaid, or a supplier |
| 2 | Cash sources contract | Not started | 1 | P | Write CASH-SOURCES.md in this folder. Cash in, cash out, coverage days, safe parcel cap, gate distances, and the tools-not-in-this-number line. State there is no bank balance and no payout calendar. | File exists and uses only columns named in phase 1; phase 2 Done | Invent a balance table; turn on Plaid |
| 3 | Double-count rules | Not started | 1 | P | Write DOUBLE-COUNT.md. Cite 20260510_ebay_finance_transactions.sql: do not subtract eBay fee expenses or fee_ad_cents again. List which expenses categories stay in cash-out (supplies, tools, software that is not already in profit). Mileage is not cash. personal_expenses is out. | File exists and names the excluded vendors and categories; phase 3 Done | Change the Orders page; edit profit views |
| 4 | Forecast view SQL | Not started | 2,3 | D | Add one migration, next free prefix, creating v_brain_cashflow_30d as a security invoker view. Columns: trailing_30d_profit_cents, daily_run_rate_cents, payout_proxy_cents, tools_and_supplies_cents, parcel_planned_usd_cents, fx_rate_used, amazon_reserve_cents (4000), higgsfield_reserve_cents (0), safe_parcel_cap_cents, net_30d_cents, coverage_days, gate_gap_100_cents, gate_gap_150_cents, gate_gap_200_cents. Revoke anon and public. Grant authenticated SELECT only. | File exists; anon is not granted; negative profit yields cap 0 in a SQL comment example; phase 4 Done | Apply it; grant anon; add a function |
| 5 | Alert threshold columns | Not started | 2 | D | Add a second migration that alters brain_settings only if phase 1 found it: cash_alerts_enabled boolean not null default false, alert_runway_days int not null default 30. If the table is missing, stop Blocked on plan 09 and do not create it. | Migration file matches that, or the row is Blocked with the reason in the README; phase 5 Done | Apply it; grant authenticated UPDATE; seed alerts on |
| 6 | Afford math module | Not started | 2,3 | F | Add supabase/functions/_shared/cashflowAfford.ts. Pure functions: safe cap, coverage days, afford-parcel, afford-other, gate what-if for $100 / $150 / $200. No I/O. The node self-test covers cap $0 when profit is missing or negative, and refuse when a parcel is over the cap. | File and test exist; the node self-test exits 0; phase 6 Done | Call an API; edit brain-ebay-pulse |
| 7 | Pulse cashflow mode | Not started | 4,5,6 | solo | Pure module or source-scan self-test (no Deno, no node: import). In brain-ebay-pulse only, add mode cashflow (admin JWT or x-cron-secret). Read the view, run the afford helpers, return the picture. If cash_alerts_enabled is true and coverage_days is under alert_runway_days or the cap is 0 or net is negative, insert one brain_notifications row theme cashflow and one decision via brainLog.ts (lever cashflow_forecast, proposed, light). Dry flag writes nothing. If brainLog.ts is missing, stop Blocked on plan 05. | node scripts/brain/37-cashflow-forecast-p7-selftest.mjs exits 0; dry vs write behavior is in the README; phase 7 Done | Deploy; send push; order goods; edit sensors |
| 8 | Chat afford answer | Not started | 7 | solo | On the chat home named in phase 1, add a read-only afford reply for "can we afford X" using cashflowAfford.ts. If no chat home exists, document that the dry mode cashflow response is the answer and do not create a function. No decision row from chat. | The named file or the README note exists; a sample question and the refusal to spend are written in the README; phase 8 Done | Create brain-chat; call a model vendor; write a marketplace |
| 9 | Cash tab | Not started | 4,6 | U | Add js/admin/brain/cashflow.js only. One column: coverage days, cash in, cash out, safe parcel, payout proxy labeled not-a-bank-balance, distances to $100 / $150 / $200, a what-if amount, and the tools reminder. Large type. Empty state names the missing view. | node syntax check passes; phase 9 Done | Edit brain.html; call Supabase from a new host; add a Pay button |
| 10 | Wire tab for phone | Not started | 9 | solo | Add the script and a Cash tab on pages/admin/brain.html. Bell theme cashflow links to that tab. Layout holds at 390px without horizontal scroll. Record the check in the README. | brain.html includes the script; README notes the 390px check; phase 10 Done | Push to main; edit adminNav.js |
| 11 | Apply SQL (GATED: owner go) | Not started | 4,5,10 | solo | Auto applies the phase 4 and phase 5 migrations. Confirm no new function. Confirm anon has no grant on the view. | View and columns are live; grants match the file; phase 11 Done | Deploy; insert a bell row; turn alerts on |
| 12 | Deploy pulse (GATED: owner go) | Not started | 7,8,11 | solo | Auto deploys brain-ebay-pulse only, and the chat function only if phase 8 edited one that already exists. Re-check the function count. Unauthenticated call still fails closed. | Deploy recorded; function count not increased; phase 12 Done | Send push; call eBay or Plaid; enable alerts |
| 13 | Live forecast evidence (GATED: owner go) | Not started | 12 | solo | Auto runs mode cashflow dry. Write EVIDENCE.md with the column values, the afford answer for a $500 parcel, and fire or no-fire. Insert a bell only if Justin says alerts on in this chat. Leave the default off if he shrugs. | EVIDENCE.md quotes the dry result and the alert flag; no spend; phase 13 Done | Order a parcel; connect a bank; leave a secret in the file |
| 14 | Runbook | Not started | 13 | X | Write RUNBOOK.md: how to read coverage vs a bank balance, the soft caps, the tools reminder, how to turn alerts on, and where evidence lives. | RUNBOOK.md exists and links from the README; phase 14 Done | Deploy; change live flags |
| 15 | Indexes + plan close (solo) | Not started | 14 | solo | Confirm phases 1-14 are Done. Set Status Done (date) in this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four statuses say Done (date); phase 15 Done | Mark Done with a gated phase open; start another plan |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 2 cash sources | Phase 3 double-count | (wait) |
| Phase 4 forecast view | Phase 5 threshold columns | Phase 6 afford module waits if it would be a fourth; run 6 after 2 and 3 with whichever slot is free |

**Solo:** 1, 7, 8, 10, 11, 12, 13, 15. Phases 11-13 are owner-go and are not auto-chained.
