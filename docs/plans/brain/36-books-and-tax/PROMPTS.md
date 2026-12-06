# KK Brain books and tax — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/books-and-tax phase N`.

Hard rules for every block: never call eBay, Amazon, TikTok, or social APIs; never apply migrations or deploy; never spend money; never commit or push to main; never print secrets; never connect Plaid or any bank; never edit the expenses page. Phases 10, 11, and 12 are gated. Workers do not run them.

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/books-and-tax phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/roadmap.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/brain/25-profit-sot-audit/README.md; docs/plans/brain/01-foundation/PROFIT-SOT.md; js/admin/expenses/api.js; supabase/migrations/20260615_add_mileage_to_expenses.sql; supabase/functions/ebay-sync-finances/index.ts (the expenses insert only); supabase/migrations/20260822_update_order_summary_landed_cpi.sql.

Do: If plan 25 Status does not start with Done, stop and leave this plan Not started. Record Phase 1 findings: the profit date column, the tools-are-not-in-the-gate line, expenses columns, the fee-note text, label_cost_cents, the label table date column, and that Plaid and a PDF library are absent. Mark indexes Active.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: edit plan 25; edit pages/admin/expenses.html; add Plaid.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Expenses-page contract

```text
Do KK brain/books-and-tax phase 2.

Read: README findings + PHASES phase 2; docs/plans/roadmap.md Later list; docs/plans/brain/01-foundation/FUTURE.md expenses section.

Do: Write EXPENSES-CONTRACT.md for the later expenses-page rework. Keep the columns phase 1 named. The page must not become a second profit SOT. Receipt photos stay on that plan. Plaid stays off. Recognized categories: Boxes, Tape, Grok, Tools, Supplies, Mileage.

Exit when: the contract says Plaid stays off; phase 2 is Done.
Do not: build the expenses page; add a bank SDK; edit js/admin/expenses.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Overhead category map

```text
Do KK brain/books-and-tax phase 3.

Read: README findings + PHASES phase 3; PROFIT-SOT.md.

Do: Write CATEGORY-MAP.md. Subtract Boxes, Tape, Grok, Tools, Supplies, Mileage, and an Amazon subscription row (~$40/mo) when one exists. Do not subtract category Fees, rows noted Auto-imported from eBay Finances, landed CPI, or label cost. If phase 1 found postage also stored as an expense, exclude that note text too.

Exit when: the map lists the double-count exclusions; phase 3 is Done.
Do not: add a category check constraint; change live categories.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - True P&L view

```text
Do KK brain/books-and-tax phase 4.

Read: README findings + CATEGORY-MAP.md + PHASES phase 4; the plan 25 date column named in the findings.

Do: Add one migration creating v_brain_true_pl. Sum v_order_summary_plus.profit_cents with that date filter, not the latest 500. Subtract only the overhead categories in the map. report_label is the constant not_the_gate. Null profit yields null true P&L. Revoke anon.

Exit when: the view file contains not_the_gate; phase 4 is Done.
Do not: apply it; edit the Orders page; subtract CPI again.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Tax-year view

```text
Do KK brain/books-and-tax phase 5.

Read: README + EXPENSES-CONTRACT.md + PHASES phase 5.

Do: Add one migration creating security-invoker function brain_tax_year(year int). Return the contract columns for that calendar year, including miles, plus disclaimer text Not tax advice. Grant execute to authenticated and service_role. Revoke anon and public.

Exit when: the file has the disclaimer column; phase 5 is Done.
Do not: apply it; file a return; add a PDF dependency.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Mileage payload module

```text
Do KK brain/books-and-tax phase 6.

Read: README findings + PHASES phase 6; js/admin/expenses/api.js mileage branch.

Do: Add supabase/functions/_shared/brainMileage.ts. Pure function builds a Mileage row from miles and a rate in cents per mile. Refuse miles at or below 0. Notes include a decision id placeholder. No GPS and no network. deno check and a deno test for the refusal.

Exit when: the refusal test passes; phase 6 is Done.
Do not: call a geo API; edit the pulse index; read personal_expenses.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Mileage bell modes

```text
Do KK brain/books-and-tax phase 7. SOLO.

Read: README + CATEGORY-MAP.md + PHASES phase 7; brain-ebay-pulse/index.ts; _shared/brainMileage.ts; _shared/brainLog.ts.

Do: Add mode mileage_prompt, mileage_confirm, and mileage_void. Prompt inserts one bell row, theme mileage, severity action, text Did you drop these?, with no map. Confirm inserts one expenses row only after a decision row with lever mileage. Void deletes only a row whose notes contain that decision id. deno check. List the three modes in the README.

Exit when: deno check passes; phase 7 is Done.
Do not: deploy; connect Plaid; edit ebay-sync-finances; geo-fence.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Phone books screen

```text
Do KK brain/books-and-tax phase 8.

Read: README + EXPENSES-CONTRACT.md + CATEGORY-MAP.md + PHASES phase 8.

Do: Add js/admin/brain/books.js only. Show gate profit (tools not included) and true P&L (not the gate) as two labels. Miles field, rate field, confirm, void. CSV download whose first line is Not tax advice. 16px inputs, 44px targets. node --check.

Exit when: node --check passes and the CSV header string is in the file; phase 8 is Done.
Do not: edit brain.html or the expenses page; push; insert a live row.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Mount the tab

```text
Do KK brain/books-and-tax phase 9. SOLO.

Read: README + PHASES phase 9; pages/admin/brain.html.

Do: If brain.html is missing, mark this phase Blocked on plan 10 and stop. Otherwise add one script tag and one tab button for books.js in the phone layout.

Exit when: the tag and button exist; phase 9 is Done.
Do not: edit expenses.html; push.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Apply, deploy, push

```text
Do KK brain/books-and-tax phase 10. SOLO.
This phase is gated. Auto runs it with Justin's go. Workers do not run it.

Read: README + CATEGORY-MAP.md + PHASES phase 10.

Do: Apply the view and function migrations. Deploy brain-ebay-pulse. Confirm the function count did not grow. Push only this plan's files and the brain.html mount. Record admin-only select and an unauthenticated 401. Do not insert an expense.

Exit when: the objects are live and the function is deployed; phase 10 is Done.
Do not: connect a bank; edit the expenses page; subtract tools from plan 25's gate.
Stop.
```

## Phase 11 - True P&L versus gate

```text
Do KK brain/books-and-tax phase 11. SOLO.
This phase is gated. Auto runs it with Justin's go. Workers do not run it.

Read: README + CATEGORY-MAP.md + PHASES phase 11.

Do: Read-only query of gate profit and v_brain_true_pl for the same trailing window. Write both cent totals and the label not_the_gate to EVIDENCE.md. If they match, name which overhead categories were empty. No Plaid call.

Exit when: evidence shows both numbers and the label; phase 11 is Done.
Do not: change the gate formula; print bank details; edit plan 25.
Stop.
```

## Phase 12 - Mileage confirm and void

```text
Do KK brain/books-and-tax phase 12. SOLO.
This phase is gated. Auto runs it with Justin's go. Workers do not run it.

Read: README + PHASES phase 12.

Do: On a phone-width check, confirm one test mileage row with miles Justin names, then void it. Record both decision ids and that the row is gone. Show the bell copy Did you drop these?

Exit when: evidence shows the insert, the void, and a gone row; phase 12 is Done.
Do not: leave the test row; geo-fence; connect Plaid.
Stop.
```

## Phase 13 - CSV disclaimer check

```text
Do KK brain/books-and-tax phase 13.

Read: js/admin/brain/books.js + PHASES phase 13.

Do: Write EXPORT.md. Quote the CSV first line from books.js and list the columns. State there is no PDF library and the phone print dialog is the paper path.

Exit when: EXPORT.md quotes Not tax advice; phase 13 is Done.
Do not: add a PDF package; file a return.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 14 - Runbook

```text
Do KK brain/books-and-tax phase 14.

Read: README + EXPENSES-CONTRACT.md + CATEGORY-MAP.md + EVIDENCE.md + EXPORT.md + PHASES phase 14.

Do: Write RUNBOOK.md. How to answer the mileage bell on a phone, how to read gate versus true P&L, where the expenses-page contract lives, and that Plaid is off.

Exit when: the runbook links the contract, the map, and the evidence; phase 14 is Done.
Do not: build the expenses page; deploy.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 15 - Indexes + plan close

```text
Do KK brain/books-and-tax phase 15. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-14 are Done and the test mileage row is gone. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four statuses say Done (date); phase 15 is Done.
Do not: mark Done if Plaid was added or the expenses page was edited; start another plan's code.
Stop.
```
