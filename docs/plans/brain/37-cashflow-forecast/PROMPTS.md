# KK Brain cashflow forecast — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/cashflow-forecast phase N`. Smojo start slug: `"complete plan 37-cashflow-forecast"`.

Hard rules for every block: no marketplace write, no spend, no parcel order, no customer email or push, no Plaid, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main, and no Deno requirement (it is not installed). Do not set `cash_alerts_enabled` true and do not insert a cashflow bell. Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/37-cashflow-forecast-pN-selftest.mjs`. Cash in is `v_order_summary_plus.profit_cents`. Do not read `v_brain_true_pl` as cash in.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/cashflow-forecast phase 1. SOLO.

Read: this plan README + PHASES phase 1; docs/plans/brain/ENDGAME.md (plan 37); docs/plans/brain/25-profit-sot-audit/README.md (status line); docs/plans/brain/13-restock-parcel/README.md (status line); docs/plans/brain/36-books-and-tax/README.md (status line); supabase/migrations/20260822_update_order_summary_landed_cpi.sql (v_order_summary_plus); supabase/migrations/20260510_ebay_finance_transactions.sql; js/admin/expenses/api.js; supabase/migrations/20261115_parcel_plan_items.sql; js/admin/parcelImports/utils/parcelPlanMath.js (FALLBACK_MODEL.fxRate); supabase/functions/brain-ebay-pulse/index.ts (mode union); supabase/functions/_shared/brainPulseUtils.ts (PulseItem theme union); supabase/functions/_shared/brainLogCore.ts (THEME_LEVERS). Confirm _shared/brainLog.ts, brain_settings, and pages/admin/brain.html exist.

Do: If 25, 13, or 36 Status does not start with Done, or brainLog.ts, brain_settings, brain.html, v_order_summary_plus, or parcel_plan_items is missing, stop and leave this plan Not started. Do not create those files. Otherwise mark this plan, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active. Set Auto-chain on and leave Auto-run-gated on. Under "Phase 1 findings" record: order_date, SALE amount_cents as payout-equivalent, expenses columns, parcel_plan_items status planned, fx fallback 7.21, whether a restock bell and a chat home exist (name the file), current brain-ebay-pulse modes, cashflow absent from PulseItem and THEME_LEVERS, function count, and that prefix 20270224 is unused (no migration file, plan 36 has 20270223, plan 38 has 20270225). State this plan adds no function.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: change code; call a marketplace, Stripe, or Plaid; print secrets; turn alerts on.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Cash sources contract

```text
Do KK brain/cashflow-forecast phase 2.

Read: README Phase 1 findings + decisions; PHASES phase 2; docs/plans/brain/01-foundation/FISCAL.md; docs/plans/brain/01-foundation/PROFIT-SOT.md.

Do: Write CASH-SOURCES.md in this folder. Cash in is trailing 30-day v_order_summary_plus.profit_cents (order_date window). Do not sum v_brain_true_pl. SALE amount_cents is a labeled payout proxy, not a bank balance. Cash out is surviving expenses, planned parcel USD, Amazon reserve 4000 cents (forecast only, not a payment), Higgsfield 0. Coverage days are contribution over that cash-out. Safe parcel cap is min($500, half of trailing profit), or $0 if profit is missing or negative. Gate gaps are 10000, 15000, and 20000 cents minus trailing profit. Tools are not in the gate number.

Exit when: the file uses only columns from phase 1 and does not name the books view as cash in; phase 2 is Done.
Do not: invent a balance table; turn on Plaid; place an order.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Double-count rules

```text
Do KK brain/cashflow-forecast phase 3.

Read: README; PHASES phase 3; supabase/migrations/20260510_ebay_finance_transactions.sql (the double-count comment); CASH-SOURCES.md if it exists.

Do: Write DOUBLE-COUNT.md. Do not subtract expenses that repeat eBay fees already in v_ebay_order_profit, and do not subtract fee_ad_cents again. Name the categories that stay in forecast cash-out (supplies, tools, software that is not already inside order profit). Mileage is not cash. personal_expenses is out. Do not edit the Orders-page number.

Exit when: the file names the excluded note text and the kept groups; phase 3 is Done.
Do not: edit profit views or the Orders page; edit plan 25 or plan 36 SQL.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Forecast view SQL

```text
Do KK brain/cashflow-forecast phase 4.

Read: CASH-SOURCES.md; DOUBLE-COUNT.md; PHASES phase 4; 20261117_brain_act_log.sql for grant style.

Do: Add supabase/migrations/20270224_v_brain_cashflow_30d.sql. security_invoker = true. Columns: trailing_30d_profit_cents, daily_run_rate_cents, payout_proxy_cents, tools_and_supplies_cents, parcel_planned_usd_cents, fx_rate_used, amazon_reserve_cents (4000), higgsfield_reserve_cents (0), safe_parcel_cap_cents, net_30d_cents, coverage_days, gate_gap_100_cents, gate_gap_150_cents, gate_gap_200_cents. Profit filter uses order_date on profit_cents. Do not select v_brain_true_pl. SALE rows use transaction_type and transaction_date. Parcel USD uses status planned and fx 7.21, labeled fallback. Cap is 0 when profit is null or negative, else least(50000, half of profit). Revoke anon and public. Grant authenticated and service_role SELECT only. Comment a numeric example of the $0 cap.

Exit when: the file matches that, does not grant anon, and does not read the books view; phase 4 is Done.
Do not: apply it; add a function; place an order.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Alert threshold columns

```text
Do KK brain/cashflow-forecast phase 5.

Read: README Phase 1 findings; PHASES phase 5.

Do: Phase 1 already confirmed brain_settings. Add supabase/migrations/20270224b_brain_settings_cash_alerts.sql that alters brain_settings only: cash_alerts_enabled boolean not null default false, alert_runway_days int not null default 30. Do not grant UPDATE to authenticated. Do not seed the flag true. Do not create the table.

Exit when: the migration matches that; phase 5 is Done.
Do not: apply it; seed alerts on; create brain_settings.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Afford math module

```text
Do KK brain/cashflow-forecast phase 6.

Read: CASH-SOURCES.md; DOUBLE-COUNT.md; PHASES phase 6.

Do: Add supabase/functions/_shared/cashflowAfford.ts with pure functions for safe cap, coverage days, afford-parcel, afford-other, and gate what-if ($100, $150, $200). No I/O. A refusal does not describe an order. Add scripts/brain/37-cashflow-forecast-p6-selftest.mjs: missing or negative profit yields cap 0; a parcel over the cap is not affordable. Amazon reserve stays a number in the picture, not a payment.

Exit when: `node scripts/brain/37-cashflow-forecast-p6-selftest.mjs` exits 0; phase 6 is Done.
Do not: edit brain-ebay-pulse; call an API; pay Amazon.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Proof: the self-test imports the pure module only. Zero Deno, zero URL imports, zero node: imports.
```

## Phase 7 - Pulse cashflow mode

```text
Do KK brain/cashflow-forecast phase 7. SOLO.

Read: README findings; PHASES phase 7; brain-ebay-pulse/index.ts; brainPulseUtils.ts; brainLogCore.ts; cashflowAfford.ts.

Do: Add cashflow to PulseItem["theme"] and THEME_LEVERS.cashflow = "cashflow_forecast" in brainLogCore.ts. Add mode cashflow, same auth as store, returning before runAllSensors. Read v_brain_cashflow_30d and return the picture plus an afford example. Accept dry_run. The branch does not call insertDecision and does not insert brain_notifications, whether or not cash_alerts_enabled is true. Do not call windowFor. Do not insert brain_experiments. Keep every mode already on the union. Classify the mode light in a comment. Source-scan self-test must fail if the cashflow branch contains an insert. Write in the README that the branch writes zero rows.

Exit when: `node scripts/brain/37-cashflow-forecast-p7-selftest.mjs` exits 0; the README says the branch writes zero rows; phase 7 is Done.
Do not: deploy; send push; order goods; edit brainPulseSensors.ts; set the flag true; edit adminNav.js.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Do not import the edge file. The self-test reads the source and rejects node: imports.
```

## Phase 8 - Chat afford answer

```text
Do KK brain/cashflow-forecast phase 8. SOLO.

Read: README Phase 1 findings (chat home); PHASES phase 8; cashflowAfford.ts.

Do: If findings name a chat file that is not brain-ebay-pulse/index.ts, add a read-only afford reply there for "can we afford X" (amount and kind parcel or other). If the chat home is the pulse file, add the reply inside mode cashflow only. If no chat home exists, write in the README that the dry mode response is the answer. Do not create a function. Chat does not insert a decision and does not spend.

Exit when: the README shows a sample question and the no-spend rule; phase 8 is Done.
Do not: create brain-chat; call a model vendor; insert a bell.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Cash tab

```text
Do KK brain/cashflow-forecast phase 9.

Read: CASH-SOURCES.md; PHASES phase 9; an existing file under js/admin/brain/ for the same client pattern.

Do: Add js/admin/brain/cashflow.js only. One column, large type: coverage days, cash in from profit_cents, cash out, safe parcel, payout proxy with the words "not a bank balance", distances to $100 / $150 / $200, a what-if amount, and the sentence that tools are not in the gate number. Empty state names the missing view. No Pay button. node --check js/admin/brain/cashflow.js.

Exit when: node --check passes; phase 9 is Done.
Do not: edit brain.html; add a Pay button.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Wire tab for phone

```text
Do KK brain/cashflow-forecast phase 10. SOLO.

Read: PHASES phase 10; pages/admin/brain.html; js/admin/brain/cashflow.js.

Do: brain.html must already exist. Add the script and a Cash tab. Check the layout at 390px (no horizontal scroll, figures readable). Note the check in the README. Do not push.

Exit when: brain.html includes the script; the 390px note is in the README; phase 10 is Done.
Do not: push to main; edit adminNav.js.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Apply SQL (GATED)

```text
Do KK brain/cashflow-forecast phase 11. SOLO.
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. No marketplace write, no spend, no push to main, no alert write.

Read: the two 20270224 migration files; README findings.

Do:
1. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270224_v_brain_cashflow_30d.sql
2. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270224b_brain_settings_cash_alerts.sql
3. node scripts/supabase/brain-exec-sql.mjs --query "select grantee, table_name, privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name = 'v_brain_cashflow_30d' order by 1"
   Require anon absent. Require authenticated and service_role have SELECT.
4. node scripts/supabase/brain-exec-sql.mjs --query "select cash_alerts_enabled from public.brain_settings where id = 1"
   Require false. Do not update the row.
Confirm no new function folder and no new [functions.*] block.

Exit when: the view and columns are live, the grants match, and the flag is false; phase 11 is Done.
Do not: deploy; insert a bell; turn alerts on; call Plaid; supabase db push.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 11 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 12 - Deploy pulse (GATED)

```text
Do KK brain/cashflow-forecast phase 12. SOLO.
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. Deploy only. Do not invoke cashflow in this phase.

Read: PHASES phase 12; README findings (which files phase 7 and 8 edited).

Do:
1. supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt
2. If phase 8 edited a chat function that already existed, deploy that function with the same project ref and --no-verify-jwt. Do not deploy a new function.
3. node scripts/supabase/invoke-brain-pulse.mjs --unauth-check
   Require PASS 401.
4. Re-count function folders and [functions.*] blocks. The count must match phase 1.

Exit when: deploy is recorded, the 401 is recorded, and the function count did not increase; phase 12 is Done.
Do not: send push; call eBay or Plaid; enable alerts; pass --mode cashflow; push main.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 13 - Dry forecast evidence (GATED)

```text
Do KK brain/cashflow-forecast phase 13. SOLO.
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. Read-only invoke. No spend and no bell.

Read: PHASES phase 13; CASH-SOURCES.md.

Do:
1. node scripts/supabase/brain-exec-sql.mjs --query "select cash_alerts_enabled from public.brain_settings where id = 1"
2. node scripts/supabase/invoke-brain-pulse.mjs --mode cashflow --dry-run
3. Repeat the flag query. It must still be false.
4. Count brain_notifications rows with theme cashflow created in this visit, and brain_decisions with lever cashflow_forecast created in this visit. Both counts must be 0.
Write EVIDENCE.md with the column values, the afford answer for a $500 parcel (allow or refuse, and that no order was placed), no-fire, and the flag still false.

Exit when: EVIDENCE.md quotes the dry result, no-fire, and the flag still false; phase 13 is Done.
Do not: order a parcel; connect a bank; set the flag true; insert a bell; leave a secret in the file.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 13 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 14 - Runbook

```text
Do KK brain/cashflow-forecast phase 14.

Read: README; EVIDENCE.md; CASH-SOURCES.md; DOUBLE-COUNT.md.

Do: Write RUNBOOK.md. How to read coverage versus a bank balance, the $500 and 50% caps, the tools reminder, that cash_alerts_enabled stays false, and that turning it on or inserting a cashflow bell is a write outside this plan. Link it from the README.

Exit when: RUNBOOK.md exists and is linked; phase 14 is Done.
Do not: deploy; change live flags; spend.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 15 - Indexes + plan close (solo)

```text
Do KK brain/cashflow-forecast phase 15. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-14 are Done, including gated 11-13, and that the dry run wrote zero rows. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated on.

Exit when: those four statuses say Done (date); phase 15 is Done.
Do not: mark Done with a gated phase still open; turn alerts on; start another plan's code; pass -Chain.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 15 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
