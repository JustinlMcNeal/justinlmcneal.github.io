# KK Brain books and tax — phases

**One phase per job.** Auto-chain is off until this plan is promoted. Gated phases 10, 11, and 12 are run by Auto with Justin's go. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Workers write docs, code, and SQL files only. They never apply SQL, deploy, connect a bank, or edit the expenses page.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Require plan 25 README Status to start with Done. Copy its profit date column and the tools-are-not-in-the-gate line into this README. Record `expenses` columns from `js/admin/expenses/api.js` (expense_date, category, description, amount_cents, vendor, notes, miles, mileage_rate). Record that `ebay-sync-finances` inserts fee rows whose notes contain `Auto-imported from eBay Finances`, and that profit already subtracts `fulfillment_shipments.label_cost_cents`. Name the label table's date column. Record that no Plaid client and no PDF library exist. Mark indexes Active On promote set Auto-chain on and leave Auto-run-gated unchanged. | README has Phase 1 findings; indexes Active; phase 1 Done | Promote if 25 is not Done; edit plan 25; edit `pages/admin/expenses.html`; add Plaid |
| 2 | Expenses-page contract | Not started | 1 | P | Write `EXPENSES-CONTRACT.md` for the roadmap Later expenses rework. It must keep those columns, must not become a second profit SOT, must leave receipt photos and the page rebuild to that plan, and must leave Plaid off. Categories the Brain recognizes: Boxes, Tape, Grok, Tools, Supplies, Mileage | Contract file exists and says Plaid stays off; phase 2 Done | Build the expenses page; add a bank SDK; edit `js/admin/expenses` |
| 3 | Overhead category map | Not started | 1 | P | Write `CATEGORY-MAP.md`. Subtract Boxes, Tape, Grok, Tools, Supplies, Mileage, and an Amazon subscription row (~$40/mo) when one exists. Do not subtract category Fees, rows noted `Auto-imported from eBay Finances`, landed CPI, or label cost. If phase 1 found postage also stored as an expense, exclude that note text too | Map file exists and lists the double-count exclusions; phase 3 Done | Add a category check constraint; change live categories |
| 4 | True P&L view | Not started | 3 | D | One migration. `v_brain_true_pl`: profit sum using the phase 1 date column on `v_order_summary_plus.profit_cents` (a date filter, not the latest 500), minus overhead from the map, `report_label` constant `not_the_gate`. Null profit yields null true P&L. Revoke anon | View file exists; the constant label is in the select; phase 4 Done | Apply it; edit the Orders page; subtract CPI again |
| 5 | Tax-year view | Not started | 3 | D | One migration. A security-invoker function `brain_tax_year(year int)` returning the contract columns for that calendar year, including miles. Comment and a text column `disclaimer` set to `Not tax advice`. Grant execute to authenticated and service_role. Revoke anon and public | Function file exists; disclaimer column is present; phase 5 Done | Apply it; file a return; add a PDF dependency |
| 6 | Mileage payload module | Not started | 1 | F | Add `_shared/brainMileage.ts`. Pure: build a Mileage expense row from miles and a rate in cents per mile. Refuse miles at or below 0. Notes must include a decision id placeholder. No GPS, no network. node self-test for the refusal | the node self-test exits 0, including the refusal; phase 6 Done | Call a geo API; edit the pulse index; read `personal_expenses` |
| 7 | Mileage bell modes | Not started | 6 | solo | Pure module or source-scan self-test (no Deno, no node: import). On `brain-ebay-pulse` only, add `mode:"mileage_prompt"`, `mode:"mileage_confirm"`, and `mode:"mileage_void"`. Prompt inserts one bell row, theme `mileage`, severity `action`, text `Did you drop these?`, with no map. Confirm inserts one expenses row through the module and a decision lever `mileage`. If the decision log write fails, do not insert. Void deletes only a row whose notes contain that decision id | node scripts/brain/36-books-and-tax-p7-selftest.mjs exits 0; README lists the three modes; phase 7 Done | Deploy; connect Plaid; edit `ebay-sync-finances`; geo-fence |
| 8 | Phone books screen | Not started | 4, 5, 6 | U | Add `js/admin/brain/books.js` only. Two labelled totals: gate profit (plan 25, tools not included) and true P&L (tools included, not the gate). Miles field, rate field, confirm, void. CSV download whose first line is `Not tax advice`. 16px inputs, large targets | node --check passes; the CSV header string is in the file; phase 8 Done | Edit `brain.html` or the expenses page; push; insert a live row |
| 9 | Mount the tab | Not started | 8 | solo | Add one script tag and one tab on `pages/admin/brain.html`. If the file is missing, Blocked on plan 10 | Tag and button exist for a phone width; phase 9 Done | Edit `expenses.html`; push |
| 10 | Apply, deploy, push (GATED: owner go) | Not started | 7, 9 | solo | Auto applies the view and function migrations, deploys `brain-ebay-pulse` with no new function, and pushes only this plan's files plus the `brain.html` mount. Record admin-only select and an unauthenticated 401. Do not insert an expense yet | Objects live; function deployed; phase 10 Done | Connect a bank; edit the expenses page; subtract tools from plan 25's gate |
| 11 | True P&L versus gate (GATED: owner go) | Not started | 10 | solo | Auto, read-only: query gate profit and `v_brain_true_pl` for the same trailing window. Write both cent totals and the label `not_the_gate` to `EVIDENCE.md`. If they match, say which overhead categories were empty. No Plaid call | Evidence shows both numbers and the label; phase 11 Done | Change the gate formula; print bank details; edit plan 25 |
| 12 | Mileage confirm and void (GATED: owner go) | Not started | 11 | solo | Auto, owner go, on a phone-width check: confirm one test mileage row (miles he names), then void it. Record the decision ids and that the row is gone. Show the bell copy `Did you drop these?` | Evidence shows insert, void, and a gone row; phase 12 Done | Leave the test row; geo-fence; connect Plaid |
| 13 | CSV disclaimer check | Not started | 8 | X | From `books.js`, quote the CSV first line in `EXPORT.md` and list the columns. State there is no PDF library and the phone print dialog is the paper path | EXPORT.md exists and starts from the words Not tax advice; phase 13 Done | Add a PDF package; file a return |
| 14 | Runbook | Not started | 12, 13 | X | Write `RUNBOOK.md`: how to answer the mileage bell on a phone, how to read gate versus true P&L, where the contract for the expenses page lives, and that Plaid is off | Runbook exists and links the contract, the map, and the evidence; phase 14 Done | Build the expenses page; deploy |
| 15 | Indexes + plan close | Not started | 14 | solo | Confirm every earlier row is Done and the test mileage row is gone. Set Status Done (date) in this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four statuses are Done (date); phase 15 Done | Mark Done if Plaid was added or the expenses page was edited; start another plan |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 2 contract | Phase 3 category map | (wait) |
| Phase 4 true P&L view | Phase 5 tax-year view | (wait) |

**Solo:** 1, 7, 9, 10, 11, 12, 15

Phase 13 may run after phase 8 and beside other non-solo work. It does not edit `brain.html`.
