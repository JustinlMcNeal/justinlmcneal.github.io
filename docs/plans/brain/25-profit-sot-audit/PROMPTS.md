# KK Brain profit SOT audit — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/profit-sot-audit phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/25-profit-sot-audit-pN-selftest.mjs`.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/profit-sot-audit phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/brain/ENDGAME.md (plan 25); docs/plans/brain/01-foundation/PROFIT-SOT.md; docs/plans/brain/05-decision-log/README.md; supabase/migrations/20260822_update_order_summary_landed_cpi.sql (v_order_summary_plus, v_ebay_order_profit, v_order_financials); js/admin/lineItemsOrders/api.js (fetchOrderKpis, fetchOrderDetails); supabase/functions/ebay-sync-finances/index.ts (amount vs totalFeeAmount); supabase/functions/stripe-webhook/index.ts; confirm _shared/brainLog.ts exists.

Do: If plan 05 is not Done or brainLog.ts is missing, stop and leave this plan Not started. Otherwise mark this plan, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active. Under "Phase 1 findings" record: order_date as the filter column; the 500-row cap in fetchOrderKpis; the estimated fallthrough to v_order_financials.profit_cents; grants on v_order_summary_plus; whether fulfillment_shipments is unique per session; that stripe-webhook has no fee column; how SALE amount_cents relates to totalFeeAmount; function entry count and config.toml [functions.*] count. Read only.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: change SQL or JS; call an API; print secrets; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 - Defect memo

```text
Do KK brain/profit-sot-audit phase 2.

Read: README Phase 1 findings; PHASES phase 2; PROFIT-SOT.md.

Do: Write DEFECTS.md in this folder. One item per code-proven gap from phase 1: 500-row KPI, estimated fallthrough, null coerced with `|| 0`, modal vs view, multi-line not prorated, Stripe absent, shipment join only if findings say it can duplicate, ad fee only from NON_SALE_CHARGE. Point each item at phase 4, 5, 6, 9, or 10, or mark it accept.

Exit when: DEFECTS.md matches the findings; phase 2 is Done.
Do not: edit api.js; invent a dollar total from live data; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Function-cap decision

```text
Do KK brain/profit-sot-audit phase 3.

Read: README; PHASES phase 3; supabase/functions/brain-ebay-pulse/index.ts (mode store); scripts/supabase/brain-notifications-cron.sql.

Do: Add a short "Phase 3" note to the README: profit_drift is a mode on brain-ebay-pulse, invoked at the end of mode store, class light, no new cron, no new function, verify_jwt stays false. Name the job brain-notifications-build-7am-et.

Exit when: that note is in the README; phase 3 is Done.
Do not: add a function block; deploy; schedule a cron; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Estimated-status view fix

```text
Do KK brain/profit-sot-audit phase 4.

Read: README findings; DEFECTS.md; PHASES phase 4; 20260822_update_order_summary_landed_cpi.sql.

Do: Add one migration with the next free prefix. Recreate v_order_summary_plus so an eBay session with finance_status estimated yields null profit_cents and does not fall through to v_order_financials. Leave complete and estimated_no_ad_fee math unchanged. Restore the grants phase 1 recorded, including anon if that grant exists today. If findings say fulfillment_shipments can duplicate a session, aggregate label_cost_cents per session in the ebay and amazon profit views in this same file. Do not add a Stripe column.

Exit when: the file exists and a search shows estimated is excluded from the fee-blind fallback; phase 4 is Done.
Do not: apply it; change complete-order math; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Parts view

```text
Do KK brain/profit-sot-audit phase 5.

Read: README; PHASES phase 5; the phase 4 file if it exists (do not require it applied).

Do: Add one migration creating v_brain_order_profit_parts with security_invoker = true, one row per stripe_checkout_session_id. Columns: channel, finance_status, profit_cents, earnings, sale fee cents, per_order_ad_fee_cents, label cost, landed CPI cents, line count, product codes, stripe_fee_cents (always null). Revoke ALL from anon and public. Grant SELECT to authenticated and service_role. Do not prorate multi-line orders.

Exit when: the file has no anon grant and stripe_fee_cents is null; phase 5 is Done.
Do not: apply it; grant anon; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Gate tracker view

```text
Do KK brain/profit-sot-audit phase 6.

Read: README; PHASES phase 6; FISCAL.md; PROFIT-SOT.md.

Do: Add one migration creating v_brain_gate_tracker, security_invoker. Trailing 30 days using order_date. Sum profit_cents for all, for stripe_checkout_session_id like ebay_%, and for site (not ebay_% and not amazon_%). Exclude null profit from the sums and count those rows as pending. Distances in cents to 10000, 15000, and 20000. tools_reminder text states tools are not in the number, including Amazon at about $40/mo. Same grants as phase 5.

Exit when: the three slices and the reminder are in the file; phase 6 is Done.
Do not: apply it; subtract tool costs; cap the sum at 500 rows; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Tie-out query file

```text
Do KK brain/profit-sot-audit phase 7.

Read: README findings; PHASES phase 7; the phase 4, 5, and 6 SQL files.

Do: Write TIEOUT.sql in this folder. SELECT only. Shape: 5 eBay finance_status complete, 5 site, 5 multi-line (or Amazon if that is what exists). Include a check that parts match profit_cents within 1 cent and that estimated eBay profit is null. No INSERT/UPDATE/DELETE.

Exit when: TIEOUT.sql is SELECT-only; phase 7 is Done.
Do not: run it on live; include a buyer name; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Drift mode

```text
Do KK brain/profit-sot-audit phase 8. SOLO.

Read: README; PHASES phase 8; brain-ebay-pulse/index.ts; 20261116_brain_notifications.sql; _shared/brainLog.ts.

Do: Add mode profit_drift, authorized like mode store. Compare v_brain_order_profit_parts to profit_cents for 30 days. If any session is off by more than 1 cent, or the 30-day totals disagree by more than 100 cents, insert one brain_notifications row (theme health, severity action, dedupe key for the America/New_York date) and one decision (lever profit_drift, status proposed, usage_class light). Call this at the end of mode store. A clean night inserts nothing. Payload has counts and cents only, no buyer name. Do not read or set acts_enabled.

Exit when: `node scripts/brain/25-profit-sot-audit-p8-selftest.mjs` exits 0; the dedupe key is named in the README; phase 8 is Done.
Do not: deploy; call eBay; add a function; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 9 - Orders API SOT fix

```text
Do KK brain/profit-sot-audit phase 9.

Read: README; PHASES phase 9; js/admin/lineItemsOrders/api.js; the phase 4 and 6 SQL files.

Do: In api.js only. When the KPI window is the trailing 30 days, take the total from v_brain_gate_tracker instead of the latest 500 profit_cents rows. Do not coerce null profit to 0. Return a pending count. In fetchOrderDetails, keep the view profit_cents as the number you return. Do not subtract eBay fees again on top of ebay_net_profit_cents.

Exit when: node --check passes on api.js; a search shows the unfiltered 500-row re-sum is not used for the 30-day total; phase 9 is Done.
Do not: edit index.js or workspaceFinancials.js; deploy; push; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Orders display SOT fix

```text
Do KK brain/profit-sot-audit phase 10. SOLO.

Read: README; PHASES phase 10; js/admin/lineItemsOrders/index.js; js/admin/lineItemsOrders/workspaceFinancials.js.

Do: Next to kpiProfit, show that tools are not in the number and show the pending count from phase 9. In the workspace, label earnings, CPI, and label lines as components. If their arithmetic does not equal profit_cents, say the breakdown does not tie. The big number stays profit_cents. The KPI line must wrap under 400px.

Exit when: node --check passes on both files; phase 10 is Done.
Do not: edit api.js; push to main; invent a second total; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Phone gate feed

```text
Do KK brain/profit-sot-audit phase 11.

Read: README; PHASES phase 11; FISCAL.md; the phase 6 SQL file.

Do: Add js/admin/brain/profitSotFeed.js. Read v_brain_gate_tracker. Render all, eBay, and site totals, distances to $100, $150, and $200, the pending count, and the tools reminder. Stack the blocks, use at least 16px body text, no hover-only control. Write FEED.md saying plan 10's gate.js and plan 18 import this module and do not recompute profit.

Exit when: node --check passes; FEED.md names plans 10 and 18; phase 11 is Done.
Do not: edit pages/admin/brain.html; subtract tools; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Apply and deploy (GATED: owner go)

```text
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. SOLO.

Do KK brain/profit-sot-audit phase 12. SOLO.

Read: README; PHASES phase 12; the three migration files; brain-ebay-pulse/index.ts.

Do: This phase is gated. Auto runs it with Justin's go. Workers do not run it. Confirm no new function. Apply the phase 4, 5, and 6 migrations. Deploy brain-ebay-pulse only. Record an unauthenticated 401 and that anon cannot select the two new views. Do not push the Orders JS or any other file to main.

Exit when: migrations are applied; the function is deployed; the 401 is recorded in the README; phase 12 is Done.
Do not: run TIEOUT.sql; call eBay or Stripe; add a function.
Stop.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 13 - Live sample evidence (GATED: owner go)

```text
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. SOLO.

Do KK brain/profit-sot-audit phase 13. SOLO.

Read: TIEOUT.sql; PHASES phase 13; DEFECTS.md.

Do: This phase is gated. Auto runs it with Justin's go. Workers do not run it. Run TIEOUT.sql read-only. Write EVIDENCE.md with session id, channel, finance_status, component cents, and pass or fail. No buyer name and no keys. If any row fails the 1-cent check, leave the phase Not started and name the column.

Exit when: EVIDENCE.md quotes the sample and a pass; phase 13 is Done.
Do not: update an order; invent a Stripe fee; print secrets.
Stop.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 13 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 14 - Drift bell evidence (GATED: owner go)

```text
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. SOLO.

Do KK brain/profit-sot-audit phase 14. SOLO.

Read: README drift rules; PHASES phase 14; EVIDENCE.md.

Do: This phase is gated. Auto runs it with Justin's go. Workers do not run it. Call profit_drift once as an admin. Append the JSON to EVIDENCE.md. If a bell row was inserted, record its id and confirm acts_enabled did not change. A clean result with zero new bells is a pass.

Exit when: the response and the bell rule are in EVIDENCE.md; phase 14 is Done.
Do not: edit orders to force a mismatch; call a marketplace.
Stop.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 14 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 15 - Ops runbook

```text
Do KK brain/profit-sot-audit phase 15.

Read: README; EVIDENCE.md; FEED.md; DEFECTS.md.

Do: Write RUNBOOK.md: how to read the gate feed on a phone, what a health drift bell means, where the sample lives, and that tools (including Amazon at about $40/mo) are outside the number. Link RUNBOOK.md, FEED.md, and EVIDENCE.md from the README.

Exit when: the runbook exists and is linked; phase 15 is Done.
Do not: deploy; change live profit rows; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 15 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 16 - Indexes + plan close (solo)

```text
Do KK brain/profit-sot-audit phase 16. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-15 are Done, including gated 12, 13, and 14. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four statuses say Done (date); phase 16 is Done.
Do not: mark Done with a gated phase still open; start another plan's code.
Stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 16 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
