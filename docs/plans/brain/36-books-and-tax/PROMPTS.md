# KK Brain books and tax — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/books-and-tax phase N`. Smojo start slug: `"complete plan 36-books-and-tax"`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no bank connect, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/36-books-and-tax-pN-selftest.mjs`. The only gate number is `v_order_summary_plus.profit_cents`. `v_brain_true_pl` is labelled `not_the_gate` and is not a second profit source of truth.

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/books-and-tax phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/roadmap.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/brain/25-profit-sot-audit/README.md (status line and the tools-are-not-in-the-gate line); docs/plans/brain/01-foundation/PROFIT-SOT.md; js/admin/expenses/api.js; supabase/migrations/20260615_add_mileage_to_expenses.sql; supabase/functions/ebay-sync-finances/index.ts (the expenses insert only); supabase/migrations/20260822_update_order_summary_landed_cpi.sql; supabase/functions/_shared/brainPulseUtils.ts (PulseItem theme union); supabase/functions/_shared/brainLogCore.ts (THEME_LEVERS). Confirm _shared/brainLog.ts and pages/admin/brain.html exist.

Do: If plan 25 Status does not start with Done, or brainLog.ts or brain.html is missing, stop and leave this plan Not started. Do not create those files. Do not edit plan 25. Record Phase 1 findings: order_date, the tools-are-not-in-the-gate line, expenses columns, the fee-note text, label_cost_cents already inside profit, the label table date column, mileage absent from PulseItem and THEME_LEVERS, Plaid and a PDF library absent, prefix 20270223 unused (no migration file, plan 35 has 20270222, plan 37 has 20270224). Mark indexes Active. Set Auto-chain on and leave Auto-run-gated off.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: edit plan 25; edit pages/admin/expenses.html; add Plaid; recreate v_order_summary_plus.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Expenses-page contract

```text
Do KK brain/books-and-tax phase 2.

Read: README findings + PHASES phase 2; docs/plans/roadmap.md Later list; docs/plans/brain/01-foundation/FUTURE.md expenses section.

Do: Write EXPENSES-CONTRACT.md for the later expenses-page rework. Keep the columns phase 1 named. The page must not become a second profit SOT. The gate stays v_order_summary_plus.profit_cents. Receipt photos stay on that plan. Plaid stays off. Recognized categories: Boxes, Tape, Grok, Tools, Supplies, Mileage.

Exit when: the contract says Plaid stays off and the page is not a profit SOT; phase 2 is Done.
Do not: build the expenses page; add a bank SDK; edit js/admin/expenses.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Overhead category map

```text
Do KK brain/books-and-tax phase 3.

Read: README findings + PHASES phase 3; PROFIT-SOT.md.

Do: Write CATEGORY-MAP.md. The labelled total may subtract Boxes, Tape, Grok, Tools, Supplies, Mileage, and an Amazon subscription row (~$40/mo) when one exists. Do not subtract category Fees, rows noted Auto-imported from eBay Finances, landed CPI, or label cost. If phase 1 found postage also stored as an expense, exclude that note text too. State that this subtract is not applied to the Orders-page gate.

Exit when: the map lists the double-count exclusions and says the gate is unchanged; phase 3 is Done.
Do not: add a category check constraint; change live categories; edit plan 25.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Labelled books view

```text
Do KK brain/books-and-tax phase 4.

Read: README findings + CATEGORY-MAP.md + PHASES phase 4; the plan 25 date column named in the findings.

Do: Add supabase/migrations/20270223_v_brain_true_pl.sql. security_invoker = true. Sum v_order_summary_plus.profit_cents with that date filter, not the latest 500. Do not recompute fees. Subtract only the overhead categories in the map. report_label is the constant not_the_gate. Null profit yields null labelled total. Revoke anon and public. Grant SELECT to authenticated and service_role. Do not recreate v_order_summary_plus.

Exit when: the view file contains not_the_gate and does not recreate the Orders view; phase 4 is Done.
Do not: apply it; edit the Orders page; subtract CPI or fees again; feed the view to a score.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Tax-year function

```text
Do KK brain/books-and-tax phase 5.

Read: README + EXPENSES-CONTRACT.md + PHASES phase 5.

Do: Add supabase/migrations/20270223b_brain_tax_year.sql. Security-invoker function brain_tax_year(year int). Return the contract columns for that calendar year, including miles, plus disclaimer text Not tax advice. Grant execute to authenticated and service_role. Revoke execute from anon and public.

Exit when: the file has the disclaimer column; phase 5 is Done.
Do not: apply it; file a return; add a PDF dependency.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Mileage payload module

```text
Do KK brain/books-and-tax phase 6.

Read: README findings + PHASES phase 6; js/admin/expenses/api.js mileage branch.

Do: Add supabase/functions/_shared/brainMileage.ts. Pure function builds a Mileage row from miles and a rate in cents per mile. Refuse miles at or below 0. Notes include a decision id placeholder. The caller marks the row as a test. No GPS and no network. Add scripts/brain/36-books-and-tax-p6-selftest.mjs for the refusal.

Exit when: `node scripts/brain/36-books-and-tax-p6-selftest.mjs` exits 0; phase 6 is Done.
Do not: call a geo API; edit the pulse index; read personal_expenses.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Proof: the self-test imports the pure module only. Zero Deno, zero URL imports, zero node: imports.
```

## Phase 7 - Mileage bell modes

```text
Do KK brain/books-and-tax phase 7. SOLO.

Read: README + CATEGORY-MAP.md + PHASES phase 7; brain-ebay-pulse/index.ts; brainPulseUtils.ts; brainLogCore.ts; _shared/brainMileage.ts; _shared/brainLog.ts.

Do: Add mileage to PulseItem["theme"] and THEME_LEVERS.mileage = "mileage" in brainLogCore.ts. Add mode mileage_prompt, mileage_confirm, and mileage_void, each returning before runAllSensors. Prompt inserts one bell, theme mileage, severity action, text Did you drop these?, with decision_id and a dedupe key, and no map. Confirm inserts one expenses row only after a proposed decision with lever mileage and usage_class light. If the log write fails, do not insert. Void deletes only a row whose notes contain that decision id. Do not delete brain_decisions. Do not call windowFor. Do not insert brain_experiments. Keep existing pulse modes. Source-scan self-test. List the three modes in the README.

Exit when: `node scripts/brain/36-books-and-tax-p7-selftest.mjs` exits 0; phase 7 is Done.
Do not: deploy; connect Plaid; edit ebay-sync-finances; geo-fence; edit adminNav.js.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Do not import the edge file. The self-test reads the source and rejects node: imports.
```

## Phase 8 - Phone books screen

```text
Do KK brain/books-and-tax phase 8.

Read: README + EXPENSES-CONTRACT.md + CATEGORY-MAP.md + PHASES phase 8.

Do: Add js/admin/brain/books.js only. Show gate profit (v_order_summary_plus.profit_cents, tools not included) and the books total (not_the_gate) as two labels. Miles field, rate field, confirm, void. CSV download whose first line is Not tax advice. 16px inputs, 44px targets. node --check js/admin/brain/books.js.

Exit when: node --check passes and the CSV header string and not_the_gate are in the file; phase 8 is Done.
Do not: edit brain.html or the expenses page; push; insert a live row.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Mount the tab

```text
Do KK brain/books-and-tax phase 9. SOLO.

Read: README + PHASES phase 9; pages/admin/brain.html.

Do: brain.html must already exist. Add one script tag and one tab button for books.js in the phone layout. Do not recreate the page.

Exit when: the tag and button exist; phase 9 is Done.
Do not: edit expenses.html; push; edit adminNav.js.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Apply and deploy

```text
Do KK brain/books-and-tax phase 10. SOLO.
Auto-run-gated: off. Wait for Justin's go in this chat before any command. Standing go does not cover this phase.

Read: README + CATEGORY-MAP.md + PHASES phase 10; the two 20270223 migration files.

Do:
1. Confirm supabase/config.toml gained no new function block.
2. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270223_v_brain_true_pl.sql
3. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270223b_brain_tax_year.sql
4. node scripts/supabase/brain-exec-sql.mjs --query "select grantee, table_name, privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name = 'v_brain_true_pl' order by 1"
   Require anon absent. Require authenticated and service_role have SELECT.
5. supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt
6. node scripts/supabase/invoke-brain-pulse.mjs --unauth-check
   Require PASS 401. Do not pass a mileage mode.
7. Only after a second yes in this chat: commit and push only js/admin/brain/books.js and pages/admin/brain.html. Do not add other dirty files.
Do not insert an expense. Record the 401 and the grant rows in the README.

Exit when: the objects are live and the function is deployed; phase 10 is Done.
Do not: connect a bank; edit the expenses page; subtract tools from plan 25's gate; supabase db push.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 10 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 11 - Books total versus gate

```text
Do KK brain/books-and-tax phase 11. SOLO.
Auto-run-gated: off. Wait for Justin's go in this chat. This phase is read-only.

Read: README + CATEGORY-MAP.md + PHASES phase 11.

Do:
1. node scripts/supabase/brain-exec-sql.mjs --query "select coalesce(sum(profit_cents),0) as gate_cents from public.v_order_summary_plus where order_date >= (current_date - 30)"
   Use the date column phase 1 recorded if it is not order_date.
2. node scripts/supabase/brain-exec-sql.mjs --query "select * from public.v_brain_true_pl"
Write both cent totals and the label not_the_gate to EVIDENCE.md. If they match, name which overhead categories were empty. No update. No Plaid call.

Exit when: evidence shows both numbers and the label; phase 11 is Done.
Do not: change the gate formula; print bank details; edit plan 25; insert a row.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 11 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 12 - Mileage confirm and void

```text
Do KK brain/books-and-tax phase 12. SOLO.
Auto-run-gated: off. Wait for Justin's go in this chat. This phase writes one expense row and must void it before Done. Standing go does not cover the write.

Read: README + PHASES phase 12. Use the body shape phase 7 documented.

Do:
1. Ask Justin for the test miles. Then:
   node scripts/supabase/invoke-brain-pulse.mjs --body "{\"mode\":\"mileage_confirm\",\"miles\":MILES,\"is_test\":true}"
   Replace MILES with the number he names. Do not print secrets.
2. Record the decision id. Confirm one expenses row exists whose notes contain that id.
3. node scripts/supabase/invoke-brain-pulse.mjs --body "{\"mode\":\"mileage_void\",\"decision_id\":\"ID\",\"is_test\":true}"
   Replace ID with the id from step 2.
4. Select that expense row again. It must be gone. The brain_decisions row must still exist. Do not DELETE brain_decisions.
Write the ids and the gone-row proof in EVIDENCE.md. Show the bell copy Did you drop these?

Exit when: evidence shows the insert, the void, and a gone expense row; phase 12 is Done.
Do not: leave the test row; delete brain_decisions; geo-fence; connect Plaid.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop. If step 2 inserted a row and step 3 failed, say so in the Blocked reason and do not mark Done.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 13 - CSV disclaimer check

```text
Do KK brain/books-and-tax phase 13.

Read: js/admin/brain/books.js + PHASES phase 13.

Do: Write EXPORT.md. Quote the CSV first line from books.js and list the columns. State there is no PDF library and the phone print dialog is the paper path. State the gate column is Orders-page profit.

Exit when: EXPORT.md quotes Not tax advice; phase 13 is Done.
Do not: add a PDF package; file a return.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 14 - Runbook

```text
Do KK brain/books-and-tax phase 14.

Read: README + EXPENSES-CONTRACT.md + CATEGORY-MAP.md + EVIDENCE.md + EXPORT.md + PHASES phase 14.

Do: Write RUNBOOK.md. How to answer the mileage bell on a phone, how to read gate profit versus the labelled books total, where the expenses-page contract lives, and that Plaid is off and v_brain_true_pl is not the gate.

Exit when: the runbook links the contract, the map, and the evidence; phase 14 is Done.
Do not: build the expenses page; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 15 - Indexes + plan close

```text
Do KK brain/books-and-tax phase 15. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-14 are Done and the test mileage row is gone. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated off.

Exit when: those four statuses say Done (date); phase 15 is Done.
Do not: mark Done if Plaid was added, the expenses page was edited, or the test row remains; start another plan's code; pass -Chain.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 15 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
