# KK Brain — books and tax (read-only)

**Goal:** Let the Brain read the expenses book, prompt for drop-off miles on the phone, and export a tax-year file, while the gate metric stays the Orders-page profit with tools left out.

**Done when:** `EXPENSES-CONTRACT.md` states what the later expenses-page rework must keep; `v_brain_true_pl` is labelled not-the-gate and does not subtract landed CPI or eBay fees a second time; a tax-year CSV download starts with "Not tax advice"; a mileage bell can record miles and the smoke deletes that test row; Plaid is absent; `pages/admin/expenses.html` is unchanged. Every earlier PHASES row is Done.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 10, 11, 12
**Auto-run-gated:** off

Phase 10 pushes the admin mount to main. The mileage smoke voids its own test row.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) · [`../01-foundation/FUTURE.md`](../01-foundation/FUTURE.md) · [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md)

## Why

PROFIT-SOT is order contribution. It includes landed CPI, Shippo labels (`fulfillment_shipments.label_cost_cents` in `20260822_update_order_summary_landed_cpi.sql`), and marketplace fees when finance is complete. It does not include Grok, tape, boxes, or the Amazon subscription. The expenses page already stores `expense_date`, `category`, `description`, `amount_cents`, `vendor`, `notes`, `miles`, and `mileage_rate` (`js/admin/expenses/api.js`, migration `20260615_add_mileage_to_expenses.sql`). Category `Mileage` requires `miles`. The rate column is cents per mile. `ebay-sync-finances` also inserts eBay fees into `expenses` (category `Fees` or `Software`, notes containing `Auto-imported from eBay Finances`), so a naive subtract double-counts. Roadmap Later owns the expenses-page rework. This plan writes the contract and reads the table.

## Not this plan

- Rebuilding `pages/admin/expenses.html` or `js/admin/expenses/*`. Receipt photos stay on that later plan.
- Plaid, DCCU, or any bank connector. Privacy decision is still pending. No secret, no function, no flag that turns it on.
- A second profit formula. The gate stays `v_order_summary_plus.profit_cents` as plan 25 publishes it. This view is a different label.
- Filing a return, giving tax advice, or picking an IRS mileage rate from the web.
- Geo-fence drop-off tracking (FUTURE: optional, not required).
- Editing plan 25's gate tracker to subtract tools.
- A new edge function, or a PDF library. Export is CSV. The phone browser can print that page.

## Decisions / Locked

| Topic | Decision |
|---|---|
| Depends | Plan 25 Done before promote. Phase 1 reads that README for the date column and the "tools are not in this number" line, and refuses to promote if Status is not Done. |
| Reads | Service role through a pulse mode, and admin SELECT on the new views. The browser does not gain a new insert policy on `expenses`. |
| True P&L | `v_brain_true_pl`: trailing sum of Orders profit minus `expenses.amount_cents` for categories phase 3 marks as overhead. Column `report_label` is the constant `not_the_gate`. Overhead examples: Boxes, Tape, Grok, Tools, Supplies, Mileage, and the Amazon plan cost (~$40/mo) when a row exists. Excluded from the subtract: category `Fees`, and any row whose notes contain `Auto-imported from eBay Finances`. Landed CPI and `label_cost_cents` stay inside the profit figure only. |
| Missing profit | If the profit sum is null, the view returns null true-P&L and a reason. It does not invent zero. |
| Mileage | Bell theme `mileage`, severity `action`, copy "Did you drop these?". Justin types miles on the phone. `mode:"mileage_confirm"` inserts one `expenses` row, category `Mileage`, rate copied from the newest Mileage row, or from the number he types when none exists. `mode:"mileage_void"` deletes only a row this mode inserted (notes contain the decision id). |
| When to ask | A light mode looks for recent outbound labels (table and date column named in phase 1, expected `fulfillment_shipments`) that have no Mileage expense that day. It does not hook the label-purchase function. |
| Tax file | View of the tax year he picks. CSV first line: `Not tax advice`. Columns are the contract columns plus miles. No SSN, no bank id. |
| Plaid | `EXPENSES-CONTRACT.md` says the connector stays off. Do not add `plaid_enabled`. |
| Decision log | Mileage confirm and void use lever `mileage`, `usage_class` light. A confirm that cannot log does not insert. |
| Phone | One screen: miles field, rate field, confirm, void, and the two labelled totals (gate vs true P&L). |
| Usage | The mode is light. No model call. |

## Constraints

- `personal_expenses` is a different table (personal budget, admin-only after `20261104`). Do not read it into shop P&L.
- Do not add a check constraint on `expenses.category`. The expenses page owns the words. The contract lists the words the Brain recognizes.
- Phase 1 confirms whether label postage is also stored as an expense. If it is, phase 3 excludes those rows too, by the note text it finds, so postage is not subtracted twice.
- Plan 25 may be written by another chat. Do not edit that folder.
- `brain-ebay-pulse` and `brain.html` phases are solo.
- Evidence files store cent totals and row counts, never bank tokens or the service-role key.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Which mileage rate? | The newest `expenses.mileage_rate`. If none, you type cents per mile. No IRS lookup. |
| Connect Plaid? | No. Leave it off. |
| PDF instead of CSV? | CSV, plus the phone print dialog. No new library. |
| Subtract eBay fee rows from true P&L? | No. Those fees are already inside Orders profit when finance is complete. |
| Geo-fence the post office? | No. The bell asks. You answer. |

## Shared files

Touches `supabase/functions/brain-ebay-pulse/index.ts` and `pages/admin/brain.html`. Adds `supabase/functions/_shared/brainMileage.ts` and `js/admin/brain/books.js`. Does not touch `js/shared/adminNav.js`, `js/admin/expenses/*`, `pages/admin/expenses.html`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, `ebay-manage-ads`, or `ebay-sync-finances`.

## Parallel chats

```text
OK:   phases 2 and 3 after phase 1 (contract doc and category map)
OK:   phases 4, 5, and 6 after phase 3 (two views and the mileage module; phase 6 may start after phase 1)
NOT:  phase 7 or 9 beside anything
```

Up to 3 chats. Phase 6's module does not import the views, so it may run beside phases 4 and 5.

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/36-books-and-tax-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270223`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- True P&L is not the gate. Do not subtract eBay fee rows that already sit inside `v_ebay_order_profit` (migration `20260510`). Label the figure `not_the_gate`.
- Settled order profit stays `complete` and `estimated_no_ad_fee` from plan 25. Tools stay outside the gate.
- The mileage smoke confirms one row and voids it in the same visit. No Plaid call. Reserved migration prefix `20270223`.
- Theme for the mileage bell goes on `PulseItem["theme"]` and `THEME_LEVERS`. This plan's admin mount is plan 10's page; do not rewrite `pages/admin/brain.html` beyond the mount the phase names.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/books-and-tax`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [../INSPIRATION.md#36-books-and-tax](../INSPIRATION.md#36-books-and-tax). Sources: [../inspiration/](../inspiration/).
