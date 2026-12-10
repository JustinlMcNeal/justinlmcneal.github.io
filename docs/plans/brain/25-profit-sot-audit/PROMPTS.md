# KK Brain profit SOT audit — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/profit-sot-audit phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Phase 8 proves the pulse branch with `node scripts/brain/25-profit-sot-audit-p8-selftest.mjs`. Orders JS uses `node --check`. Do not add a self-test for a doc-only phase. The only profit figure is `v_order_summary_plus.profit_cents`.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/profit-sot-audit phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/brain/ENDGAME.md (plan 25); docs/plans/brain/01-foundation/PROFIT-SOT.md; docs/plans/brain/05-decision-log/README.md (status line); supabase/migrations/20260822_update_order_summary_landed_cpi.sql (v_order_summary_plus, v_ebay_order_profit, v_order_financials, the fulfillment_shipments joins); js/admin/lineItemsOrders/api.js (fetchOrderKpis, fetchOrderDetails, applyPlatformFilter); supabase/functions/ebay-sync-finances/index.ts (amount vs totalFeeAmount); supabase/functions/stripe-webhook/index.ts; supabase/functions/_shared/brainLogCore.ts THEME_LEVERS; supabase/functions/_shared/brainPulseUtils.ts PulseItem theme union; supabase/functions/brain-ebay-pulse/index.ts mode union. Confirm _shared/brainLog.ts exists.

Do: If plan 05 Status does not start with Done, or brainLog.ts is missing, stop and leave this plan Not started. Do not create those files. Otherwise mark this plan, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active. Set Auto-chain on and leave Auto-run-gated on. Under "Phase 1 findings" record: order_date as the filter column; the 500-row cap and the `|| 0` null coerce in fetchOrderKpis; fetchOrderDetails overwriting profit_cents with its own formula; the estimated fallthrough (ebay_net_profit_cents is null and COALESCE then takes v_order_financials.profit_cents); grants on v_order_summary_plus; whether fulfillment_shipments can return two rows for one session; that stripe-webhook has no fee column; how SALE amount_cents relates to totalFeeAmount; that theme health is already on PulseItem and THEME_LEVERS.health is "health"; function entry count and config.toml [functions.*] count; that no supabase/migrations/20270212* file exists and no other plan README reserves 20270212 (plan 23 has 20270210, plan 26 has 20270213, 20270211 is unused). Read only.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: change SQL or JS; call an API; print secrets; add a theme; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Defect memo

```text
Do KK brain/profit-sot-audit phase 2.

Read: README Phase 1 findings; PHASES phase 2; PROFIT-SOT.md.

Do: Write DEFECTS.md in this folder. One item per code-proven gap from phase 1: 500-row KPI, null coerced with `|| 0`, estimated fallthrough, modal formula vs view profit_cents, multi-line not prorated, Stripe absent, shipment join only if findings say it can duplicate, ad fee only from NON_SALE_CHARGE. Point each item at phase 4, 5, 6, 9, or 10, or mark it accept. The displayed number in every fix is v_order_summary_plus.profit_cents.

Exit when: DEFECTS.md matches the findings; phase 2 is Done.
Do not: edit api.js; invent a dollar total from live data; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Function-cap decision

```text
Do KK brain/profit-sot-audit phase 3.

Read: README; PHASES phase 3; supabase/functions/brain-ebay-pulse/index.ts (mode union and mode store); scripts/supabase/brain-notifications-cron.sql.

Do: Add a short "Phase 3" note to the README: profit_drift is a mode on brain-ebay-pulse, invoked at the end of mode store, class light, no new cron, no new function, verify_jwt stays false. Name the job brain-notifications-build-7am-et. State that the bell theme stays health and THEME_LEVERS is not edited.

Exit when: that note is in the README; phase 3 is Done.
Do not: add a function block; deploy; schedule a cron; add a theme; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Estimated-status view fix

```text
Do KK brain/profit-sot-audit phase 4.

Read: README findings; DEFECTS.md; PHASES phase 4; 20260822_update_order_summary_landed_cpi.sql.

Do: Add supabase/migrations/20270212_v_order_summary_estimated_null.sql. Recreate v_order_summary_plus. When ep.finance_status is estimated, profit_cents is null and the expression must not fall through to v_order_financials.profit_cents. Use an outer CASE. A COALESCE arm cannot do this, because COALESCE skips null. Leave complete and estimated_no_ad_fee on ebay_net_profit_cents. Leave Amazon complete and partial on amazon_net_profit_cents. Restore the grants phase 1 recorded, including anon if that grant exists today. Do not add security_invoker to this existing view. If findings say fulfillment_shipments can duplicate a session, aggregate label_cost_cents per session in the ebay and amazon profit views in this same file. Do not add a Stripe column. Do not edit 20260822 in place.

Exit when: the file exists and a search shows estimated is excluded from the fee-blind fallback; phase 4 is Done.
Do not: apply it; change complete-order math; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Parts view

```text
Do KK brain/profit-sot-audit phase 5.

Read: README; PHASES phase 5; the phase 4 file (do not require it applied).

Do: Add supabase/migrations/20270212b_v_brain_order_profit_parts.sql with security_invoker = true, one row per stripe_checkout_session_id. profit_cents is v_order_summary_plus.profit_cents, not a sum of the component columns. Other columns: channel, finance_status, earnings, sale fee cents, per_order_ad_fee_cents, label cost, landed CPI cents, line count, product codes, stripe_fee_cents (always null). Revoke ALL from anon and public. Grant SELECT to authenticated and service_role. Do not prorate multi-line orders.

Exit when: the file has no anon grant, profit_cents is the SOT column, and stripe_fee_cents is null; phase 5 is Done.
Do not: apply it; grant anon; invent a second total; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Gate tracker view

```text
Do KK brain/profit-sot-audit phase 6.

Read: README; PHASES phase 6; FISCAL.md; PROFIT-SOT.md; applyPlatformFilter in js/admin/lineItemsOrders/api.js.

Do: Add supabase/migrations/20270212c_v_brain_gate_tracker.sql, security_invoker. Trailing 30 days on order_date. Sum profit_cents for all rows, for stripe_checkout_session_id LIKE 'ebay_%', and for site (LIKE 'cs_live_%' OR LIKE 'cs_test_%'). Amazon rows stay in the all sum only. Exclude null profit from the sums and count those rows as pending. Distances in cents to 10000, 15000, and 20000. tools_reminder text states tools are not in the number, including Amazon at about $40/mo. Do not subtract that amount. Same grants as phase 5: no anon, SELECT for authenticated and service_role.

Exit when: the three slices match the Orders filters and the reminder is text; phase 6 is Done.
Do not: apply it; subtract tool costs; cap the sum at 500 rows; define site as "not ebay and not amazon"; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Tie-out query file

```text
Do KK brain/profit-sot-audit phase 7.

Read: README findings; PHASES phase 7; the phase 4, 5, and 6 SQL files.

Do: Write TIEOUT.sql in this folder. SELECT only. Shape: 5 eBay finance_status complete, 5 site (cs_live_ or cs_test_), 5 multi-line. Include a check that parts.profit_cents matches v_order_summary_plus.profit_cents within 1 cent and that estimated eBay profit is null. No INSERT, UPDATE, or DELETE.

Exit when: TIEOUT.sql is SELECT-only; phase 7 is Done.
Do not: run it on live; include a buyer name; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Drift mode

```text
Do KK brain/profit-sot-audit phase 8. SOLO.

Read: README; PHASES phase 8; brain-ebay-pulse/index.ts (mode union: preview, send, store, score, evaluate, heartbeat, chat, support, restock); _shared/brainLog.ts; _shared/brainLogCore.ts THEME_LEVERS (read only).

Do: Add mode profit_drift, authorized like mode store (admin JWT or x-cron-secret). Add it to the mode union and return before runAllSensors. Call the same helper at the end of mode store. Compare v_brain_order_profit_parts.profit_cents to v_order_summary_plus.profit_cents for 30 days. If any session is off by more than 1 cent, or the 30-day totals disagree by more than 100 cents, insert one brain_notifications row (theme health, severity action, dedupe key YYYY-MM-DD:profit-drift for the America/New_York date) and one decision (lever health, status proposed, usage_class light). A clean night inserts nothing. Payload has counts and cents only, no buyer name. Do not edit PulseItem, THEME_LEVERS, or BELL_THEME_PAGES. Do not write acts_enabled. Keep every existing mode.

Exit when: `node scripts/brain/25-profit-sot-audit-p8-selftest.mjs` exits 0; the dedupe key is named in the README; phase 8 is Done.
Do not: deploy; call eBay; add a function; add a theme; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

The self-test reads the function source. It does not import an edge file that uses Deno. The module under any pure helper has zero Deno, zero URL imports, and zero node: imports.
```

## Phase 9 - Orders API SOT fix

```text
Do KK brain/profit-sot-audit phase 9.

Read: README; PHASES phase 9; js/admin/lineItemsOrders/api.js; the phase 4 and 6 SQL files.

Do: In api.js only. fetchOrderKpis sums v_order_summary_plus.profit_cents for the filtered window. Do not use a single .limit(500) as the total. Do not coerce null with `|| 0`; count those rows as pending. When the window is the trailing 30 days and the platform is all, eBay, or KK, take that total from v_brain_gate_tracker (the same profit_cents sums). fetchOrderDetails returns the view profit_cents and does not overwrite it with earnings minus CPI minus label minus refunds, or with the total_paid formula. Do not subtract eBay fees again on top of ebay_net_profit_cents.

Exit when: node --check passes on api.js; a search shows the unfiltered 500-row re-sum is gone and fetchOrderDetails does not assign a second profit; phase 9 is Done.
Do not: edit index.js or workspaceFinancials.js; deploy; push; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Orders display SOT fix

```text
Do KK brain/profit-sot-audit phase 10. SOLO.

Read: README; PHASES phase 10; js/admin/lineItemsOrders/index.js; js/admin/lineItemsOrders/workspaceFinancials.js.

Do: Next to kpiProfit, show that tools are not in the number and show the pending count from phase 9. In the workspace, label earnings, CPI, and label lines as components. If their arithmetic does not equal profit_cents, say the breakdown does not tie. The big number stays profit_cents. There is no second total on the page. The KPI line must wrap under 400px.

Exit when: node --check passes on both files; phase 10 is Done.
Do not: edit api.js; push to main; invent a second total; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Phone gate feed

```text
Do KK brain/profit-sot-audit phase 11.

Read: README; PHASES phase 11; FISCAL.md; the phase 6 SQL file.

Do: Add js/admin/brain/profitSotFeed.js. Read v_brain_gate_tracker only. Render all, eBay, and site totals, distances to $100, $150, and $200, the pending count, and the tools reminder. Stack the blocks, use at least 16px body text, no hover-only control. Write FEED.md saying plan 10's gate.js and plan 18 import this module and do not recompute profit.

Exit when: node --check passes; FEED.md names plans 10 and 18; phase 11 is Done.
Do not: edit pages/admin/brain.html; subtract tools; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Apply and deploy

```text
Do KK brain/profit-sot-audit phase 12. SOLO.
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. No marketplace write, no spend, no customer email or push, no push to main.

Read: README; PHASES phase 12; the three migration files; brain-ebay-pulse/index.ts.

Do:
1. Confirm supabase/config.toml gained no new function block and no new folder under supabase/functions/.
2. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270212_v_order_summary_estimated_null.sql
3. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270212b_v_brain_order_profit_parts.sql
4. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270212c_v_brain_gate_tracker.sql
5. supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt
6. node scripts/supabase/invoke-brain-pulse.mjs --unauth-check
7. node scripts/supabase/brain-exec-sql.mjs --query "select grantee, table_name, privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name in ('v_brain_order_profit_parts','v_brain_gate_tracker') order by 2, 1"
   Require anon absent. Require authenticated and service_role have SELECT.
Record the 401 and the grant rows in the README. Do not push Orders JS.

Exit when: the three files are applied; pulse is deployed; the 401 is recorded; phase 12 is Done.
Do not: run TIEOUT.sql; call eBay or Stripe; add a function; supabase db push; functions download.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 13 - Live sample evidence

```text
Do KK brain/profit-sot-audit phase 13. SOLO.
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. Read-only SQL. No marketplace write.

Read: TIEOUT.sql; PHASES phase 13; DEFECTS.md.

Do: Run `node scripts/supabase/brain-exec-sql.mjs --file docs/plans/brain/25-profit-sot-audit/TIEOUT.sql --split`. Write EVIDENCE.md with session id, channel, finance_status, component cents, and pass or fail. No buyer name and no keys. If any row fails the 1-cent check, or an estimated eBay profit is not null, mark Blocked and name the column. Do not mark Done on a failed tie-out.

Exit when: EVIDENCE.md quotes the 15-row sample and a pass; phase 13 is Done.
Do not: update an order; invent a Stripe fee; print secrets; deploy.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 13 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 14 - Drift bell evidence

```text
Do KK brain/profit-sot-audit phase 14. SOLO.
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. Internal bell only. No marketplace write.

Read: README drift rules; PHASES phase 14.

Do:
1. node scripts/supabase/brain-exec-sql.mjs --query "select acts_enabled from public.brain_settings where id = 1"
2. node scripts/supabase/invoke-brain-pulse.mjs --mode profit_drift
3. Repeat the acts_enabled query. It must match step 1.
Append the JSON to EVIDENCE.md. A clean result with zero new bells is a pass. If a bell row was inserted, record its id and dedupe key YYYY-MM-DD:profit-drift. Do not edit orders to force a mismatch.

Exit when: the response and the bell rule are in EVIDENCE.md and acts_enabled is unchanged; phase 14 is Done.
Do not: call a marketplace; deploy; schedule a cron.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 14 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 15 - Ops runbook

```text
Do KK brain/profit-sot-audit phase 15.

Read: README; EVIDENCE.md; FEED.md; DEFECTS.md.

Do: Write RUNBOOK.md: how to read the gate feed on a phone, what a health drift bell (dedupe YYYY-MM-DD:profit-drift) means, where the sample lives, and that tools (including Amazon at about $40/mo) are outside the number. The number on the page is v_order_summary_plus.profit_cents. Link RUNBOOK.md, FEED.md, and EVIDENCE.md from the README.

Exit when: the runbook exists and is linked; phase 15 is Done.
Do not: deploy; change live profit rows; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 15 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 16 - Indexes + plan close (solo)

```text
Do KK brain/profit-sot-audit phase 16. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-15 are Done, including gated 12, 13, and 14. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated on.

Exit when: those four statuses say Done (date); phase 16 is Done.
Do not: mark Done with a gated phase still open; start another plan's code; push to main.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/25-profit-sot-audit -Phase 16 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
