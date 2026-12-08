# KK Brain cashflow forecast — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/cashflow-forecast phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/37-cashflow-forecast-pN-selftest.mjs`.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/cashflow-forecast phase 1. SOLO.

Read: this plan README + PHASES phase 1; docs/plans/brain/ENDGAME.md (plan 37); docs/plans/brain/25-profit-sot-audit/README.md; docs/plans/brain/13-restock-parcel/README.md; docs/plans/brain/36-books-and-tax/README.md; supabase/migrations/20260822_update_order_summary_landed_cpi.sql (v_order_summary_plus); supabase/migrations/20260510_ebay_finance_transactions.sql; js/admin/expenses/api.js; supabase/migrations/20261115_parcel_plan_items.sql; js/admin/parcelImports/utils/parcelPlanMath.js (FALLBACK_MODEL.fxRate); supabase/functions/brain-ebay-pulse/index.ts.

Do: If 25, 13, or 36 is not Done, stop and leave this plan Not started. Otherwise mark this plan, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active. Under "Phase 1 findings" record: order_date on the summary view, SALE amount_cents as payout-equivalent, expenses columns (expense_date, category, amount_cents, vendor, notes, miles), parcel_plan_items status planned, fx fallback 7.21, whether brain_settings and brainLog.ts exist, whether a restock bell and a chat home exist (name the file), current brain-ebay-pulse modes, and the function count. State this plan adds no function. Read only.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: change code; call a marketplace, Stripe, or Plaid; print secrets; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 - Cash sources contract

```text
Do KK brain/cashflow-forecast phase 2.

Read: README Phase 1 findings + decisions; PHASES phase 2; docs/plans/brain/01-foundation/FISCAL.md; docs/plans/brain/01-foundation/PROFIT-SOT.md.

Do: Write CASH-SOURCES.md in this folder. Cash in is trailing 30-day v_order_summary_plus.profit_cents (order_date window) plus SALE amount_cents as a labeled payout proxy. Cash out is surviving expenses, planned parcel USD, Amazon reserve 4000 cents, Higgsfield 0. Coverage days are contribution over that cash-out, not a bank balance. Safe parcel cap is min($500, half of trailing profit), or $0 if profit is missing or negative. Gate gaps are 10000, 15000, and 20000 cents minus trailing profit. Tools are not in the gate number.

Exit when: the file uses only columns from phase 1; phase 2 is Done.
Do not: invent a balance table; turn on Plaid; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Double-count rules

```text
Do KK brain/cashflow-forecast phase 3.

Read: README; PHASES phase 3; supabase/migrations/20260510_ebay_finance_transactions.sql (the double-count comment); CASH-SOURCES.md if it exists.

Do: Write DOUBLE-COUNT.md. Do not subtract expenses that repeat eBay fees already in v_ebay_order_profit, and do not subtract fee_ad_cents again. Name the categories that stay in cash-out (supplies, tools, software that is not already inside order profit). Mileage is not cash. personal_expenses is out. If phase 1 could not list categories, write the rule and mark the category list "confirm at apply".

Exit when: the file names the excluded vendor path and the kept groups; phase 3 is Done.
Do not: edit profit views or the Orders page; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Forecast view SQL

```text
Do KK brain/cashflow-forecast phase 4.

Read: CASH-SOURCES.md; DOUBLE-COUNT.md; PHASES phase 4; 20261117_brain_act_log.sql for grant style.

Do: Add one migration with the next free prefix. Create view v_brain_cashflow_30d with security_invoker. Columns: trailing_30d_profit_cents, daily_run_rate_cents, payout_proxy_cents, tools_and_supplies_cents, parcel_planned_usd_cents, fx_rate_used, amazon_reserve_cents (4000), higgsfield_reserve_cents (0), safe_parcel_cap_cents, net_30d_cents, coverage_days, gate_gap_100_cents, gate_gap_150_cents, gate_gap_200_cents. Profit filter uses order_date. SALE rows use transaction_type and transaction_date. Parcel USD uses status planned and fx 7.21, labeled fallback. Cap is 0 when profit is null or negative, else least(50000, half of profit). Revoke anon and public. Grant authenticated SELECT only. Comment a numeric example of the $0 cap.

Exit when: the file matches that and does not grant anon; phase 4 is Done.
Do not: apply it; add a function; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Alert threshold columns

```text
Do KK brain/cashflow-forecast phase 5.

Read: README Phase 1 findings; PHASES phase 5.

Do: If brain_settings was not found, mark this row Blocked on plan 09 and stop. Otherwise add a second migration that alters brain_settings only: cash_alerts_enabled boolean not null default false, alert_runway_days int not null default 30. Do not grant UPDATE to authenticated.

Exit when: the migration matches that, or the row is Blocked with the reason in the README; phase 5 is Done only when the file exists.
Do not: apply it; seed alerts on; create brain_settings; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Afford math module

```text
Do KK brain/cashflow-forecast phase 6.

Read: CASH-SOURCES.md; DOUBLE-COUNT.md; PHASES phase 6.

Do: Add supabase/functions/_shared/cashflowAfford.ts with pure functions for safe cap, coverage days, afford-parcel, afford-other, and gate what-if ($100, $150, $200). No I/O. Add a node self-test: missing or negative profit yields cap 0; a parcel over the cap is not affordable. Amazon reserve stays a number in the picture, not a payment.

Exit when: node self-test and the test pass; phase 6 is Done.
Do not: edit brain-ebay-pulse; call an API; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Proof: `node scripts/brain/37-cashflow-forecast-p6-selftest.mjs` exits 0. Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno; a source-scan self-test is enough for that file.
```

## Phase 7 - Pulse cashflow mode

```text
Do KK brain/cashflow-forecast phase 7. SOLO.

Read: README findings; PHASES phase 7; brain-ebay-pulse/index.ts; cashflowAfford.ts; brainLog.ts if phase 1 found it.

Do: Add mode cashflow, same auth as the existing cron or admin path. Read v_brain_cashflow_30d and return the picture plus an afford example. A dry flag writes nothing. If cash_alerts_enabled is true and (coverage_days is under alert_runway_days or the cap is 0 or net_30d_cents is negative), insert one brain_notifications row (theme cashflow, severity action) and one decision through brainLog.ts (lever cashflow_forecast, status proposed, usage_class light). If brainLog.ts is missing, mark Blocked on plan 05 and do not invent it. Classify the mode light in a comment.

Exit when: `node scripts/brain/37-cashflow-forecast-p7-selftest.mjs` exits 0; dry vs write is described in the README; phase 7 is Done.
Do not: deploy; send push; order goods; edit brainPulseSensors.ts; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 - Chat afford answer

```text
Do KK brain/cashflow-forecast phase 8. SOLO.

Read: README Phase 1 findings (chat home); PHASES phase 8; cashflowAfford.ts.

Do: If findings name a chat file that is not brain-ebay-pulse/index.ts, add a read-only afford reply there for "can we afford X" (amount and kind parcel or other). If the chat home is the pulse file, add the reply inside mode cashflow only (phase 7 already owns that file; you are solo after it). If no chat home exists, write in the README that the dry mode response is the answer. Do not create a function. Chat does not insert a decision and does not spend.

Exit when: the README shows a sample question and the no-spend rule; phase 8 is Done.
Do not: create brain-chat; call a model vendor; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Cash tab

```text
Do KK brain/cashflow-forecast phase 9.

Read: CASH-SOURCES.md; PHASES phase 9; an existing file under js/admin/brain/ if plan 10 added one, for the same client pattern.

Do: Add js/admin/brain/cashflow.js only. One column, large type: coverage days, cash in, cash out, safe parcel, payout proxy with the words "not a bank balance", distances to $100 / $150 / $200, a what-if amount, and the sentence that tools are not in the gate number. Empty state names the missing view. No Pay button.

Exit when: node syntax check passes; phase 9 is Done.
Do not: edit brain.html; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Wire tab for phone

```text
Do KK brain/cashflow-forecast phase 10. SOLO.

Read: PHASES phase 10; pages/admin/brain.html; js/admin/brain/cashflow.js.

Do: Add the script and a Cash tab. A cashflow bell target is that tab. Check the layout at 390px (no horizontal scroll, figures readable). Note the check in the README. Do not push.

Exit when: brain.html includes the script; the 390px note is in the README; phase 10 is Done.
Do not: push to main; edit adminNav.js; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Apply SQL (GATED: owner go)

```text
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. SOLO.

Do KK brain/cashflow-forecast phase 11. SOLO.
Auto runs this with Justin's go.

Read: the phase 4 and phase 5 migration files; README findings.

Do: Apply those migrations. Confirm the view exists, anon has no grant, and cash_alerts_enabled is false. Confirm no new function was added.

Exit when: the view and columns are live and the grants match; phase 11 is Done.
Do not: deploy; insert a bell row; turn alerts on; call Plaid.
Stop.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 11 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 12 - Deploy pulse (GATED: owner go)

```text
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. SOLO.

Do KK brain/cashflow-forecast phase 12. SOLO.
Auto runs this with Justin's go.

Read: PHASES phase 12; README findings (which files phase 7 and 8 edited).

Do: Deploy brain-ebay-pulse. Deploy a chat function only if phase 8 edited one that already existed. Re-check the function count. An unauthenticated call still fails closed.

Exit when: deploy is recorded and the function count did not increase; phase 12 is Done.
Do not: send push; call eBay or Plaid; enable alerts.
Stop.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 13 - Live forecast evidence (GATED: owner go)

```text
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. SOLO.

Do KK brain/cashflow-forecast phase 13. SOLO.
Auto runs this with Justin's go.

Read: PHASES phase 13; CASH-SOURCES.md.

Do: Run mode cashflow with the dry flag. Write EVIDENCE.md with the column values, the afford answer for a $500 parcel, and fire or no-fire. Insert a bell only if Justin says alerts on in this chat. If he shrugs, leave cash_alerts_enabled false and write that in the evidence.

Exit when: EVIDENCE.md quotes the dry result and the alert flag; no spend; phase 13 is Done.
Do not: order a parcel; connect a bank; leave a secret in the file.
Stop.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 13 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 14 - Runbook

```text
Do KK brain/cashflow-forecast phase 14.

Read: README; EVIDENCE.md; CASH-SOURCES.md; DOUBLE-COUNT.md.

Do: Write RUNBOOK.md. How to read coverage versus a bank balance, the $500 and 50% caps, the tools reminder, how to turn alerts on, and where evidence lives. Link it from the README.

Exit when: RUNBOOK.md exists and is linked; phase 14 is Done.
Do not: deploy; change live flags; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 15 - Indexes + plan close (solo)

```text
Do KK brain/cashflow-forecast phase 15. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-14 are Done, including gated 11-13. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four statuses say Done (date); phase 15 is Done.
Do not: mark Done with a gated phase still open; start another plan's code.
Stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 15 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
