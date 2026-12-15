# KK Brain books and tax — runbook

## Summary

Read-only books, tax-year export and a mileage bell. The Brain never files anything and gives no tax advice.

## What is live

- [x] View `v_brain_true_pl` (monthly; `report_label` is always `not_the_gate`). Admin / service role only.
- [x] Function `brain_tax_year(year)` (category lines + mileage + `books_total`). Admin / service role only.
- [x] `brain-ebay-pulse` modes `mileage_prompt`, `mileage_confirm`, `mileage_void` (`_shared/brainMileage.ts`; theme and lever `mileage`).
- [x] Admin: Brain > Tools > Books and tax section (`js/admin/brain/books.js`).

## Gate vs books total

| Number | Source | Use |
|---|---|---|
| Gate profit | `v_order_summary_plus.profit_cents` (Orders page) | The only profit number. Scores and gates use this. |
| Books total | `v_brain_true_pl.books_total_cents` (`not_the_gate`) | Report only. Shown beside the gate, never instead of it. |

- Books total = gate profit minus overhead expenses and mileage. It does not recompute fees or subtract landed CPI or eBay fees a second time.
- Evidence (2026-12-15): trailing window gate 12527 = books 12527 cents. See `EVIDENCE.md`.

## Mileage bell (phone)

1. `mileage_prompt` posts at most one bell per ET day: "Did you drop these?" with that day's outbound labels. No labels means no bell.
2. On the phone, open Brain > Tools > Books and tax. Enter miles (rate defaults to newest Mileage row, 70 cents/mi).
3. Confirm and void are **dry run by default**. A real `expenses` row needs `dry_run: false` and an admin JWT. Void deletes only a row this bell wrote (notes carry the decision id).
4. Test rows carry the `is_test` marker in notes.

## Tax-year CSV

- [x] Pick a year in Books and tax, then Download CSV.
- [x] The first line is always `Not tax advice`. Hand the file to Justin's tax preparer; the Brain never files.

## Expenses contract

- [x] `EXPENSES-CONTRACT.md` lists the columns and rules the later expenses-page rework must keep.
- [x] Expenses never feed `profit_cents`, a score or a fiscal gate. Categories must stay in `CATEGORY-MAP.md`.
- [x] `pages/admin/expenses.html` is unchanged by this plan.

## Commands

| Task | Command |
|---|---|
| Check SQL | `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/36-books-and-tax-check.sql` |
| Mileage bell (no writes) | `node scripts/supabase/invoke-brain-pulse.mjs --mode mileage_prompt --dry-run` |
| Selftest | `node scripts/brain/36-books-and-tax-p3-selftest.mjs` |

## Never

- Never files a return, sends anything to the IRS, or gives tax advice.
- Plaid / bank connectors are **off**: no secret, function or flag. Do not connect one.
- No second profit number: books total stays labelled `not_the_gate`.
- No marketplace writes from this plan.

## Risks / Concerns

- [ ] [SECURITY] Pre-existing: `public.expenses` grants anon SELECT/INSERT/UPDATE/DELETE (see `EVIDENCE.md`). Not changed here; fix in the expenses rework.