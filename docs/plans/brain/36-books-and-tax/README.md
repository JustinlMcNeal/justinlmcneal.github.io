# KK Brain — books and tax (read-only profit)

**Goal:** Let the Brain read the expenses book, prompt for drop-off miles on the phone, and export a tax-year file. The gate metric stays Orders-page profit (`v_order_summary_plus.profit_cents`). Tools stay out of that number. The books view is a labelled report, not a second profit figure.

**Done when:** `EXPENSES-CONTRACT.md` states what the later expenses-page rework must keep and says it must not become a profit source of truth; `v_brain_true_pl.report_label` is the constant `not_the_gate` and the view does not recompute fees or subtract landed CPI or eBay fees a second time; the phone screen shows the Orders-page profit beside that labelled total; a tax-year CSV download starts with "Not tax advice"; a mileage bell can record one test miles row and the same visit voids it; Plaid is absent; `pages/admin/expenses.html` is unchanged. Every earlier PHASES row is Done.

**Status:** Done (2026-12-15)

**Auto-chain:** off

**Gated phases:** 5 (apply, deploy, read-only evidence), 6 (runbook, scoped push + close)

**Auto-run-gated:** on

**Owner approval:** Justin approved full run 2026-12-15 (t207u): Auto-chain on, Auto-run-gated on; covers migrations, deploys, scoped pushes and capped live eBay writes for this plan's purpose. Customer email/SMS and spending still need his go.

**Trim:** Trimmed 2026-12-15 (t207u) from 15 to 6 phases (see PHASES.md). Older phase numbers below refer to the 15-phase draft. Read-only P&L/tax/mileage; never files anything. Mileage confirm/void stay dry-run in this plan.

**Batch order (t207u):** Waiting (after 35 Done). Plan 35 phase 6 releases this plan. Plan 34 waits for this plan. UI mounts as a section in the existing Tools tab.

Phase 10 applies SQL and deploys `brain-ebay-pulse`. Pushing `books.js` and `brain.html` to main needs a second yes in that chat. Phase 11 is a read-only compare of the gate and the labelled total. Phase 12 inserts one test mileage row and voids it. Standing go does not cover the push or the mileage write. No phase connects a bank or edits the expenses page.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) · [`../01-foundation/FUTURE.md`](../01-foundation/FUTURE.md) · [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · [`../25-profit-sot-audit/`](../25-profit-sot-audit/)

## Why

PROFIT-SOT is order contribution: `v_order_summary_plus.profit_cents`. It already includes landed CPI and Shippo labels (`fulfillment_shipments.label_cost_cents` in `20260822_update_order_summary_landed_cpi.sql`) and marketplace fees when finance is `complete` or `estimated_no_ad_fee`. It does not include Grok, tape, boxes, or the Amazon subscription. The expenses page already stores `expense_date`, `category`, `description`, `amount_cents`, `vendor`, `notes`, `miles`, and `mileage_rate` (`js/admin/expenses/api.js`, migration `20260615_add_mileage_to_expenses.sql`). Category `Mileage` requires `miles`. The rate column is cents per mile. `ebay-sync-finances` also inserts eBay fees into `expenses` (category `Fees` or `Software`, notes containing `Auto-imported from eBay Finances`), so a naive subtract double-counts. Roadmap Later owns the expenses-page rework. This plan writes the contract and reads the table. It does not replace the Orders-page number.

## What the 2026-12-09 audit fixed

| Gap | Fix |
|---|---|
| Depends was "plan 25 before promote," and phase 9 discovered a missing `brain.html`. | Hard-stop unless plan **25** Status starts with `Done` and `_shared/brainLog.ts` and `pages/admin/brain.html` exist. Do not create them. Do not edit plan 25. |
| Locks told the worker to add themes on `THEME_LEVERS` inside `brainPulseUtils.ts`. Live map is `brainLogCore.ts`. `mileage` is not on `PulseItem`. | Add `mileage` to `PulseItem["theme"]` and `THEME_LEVERS.mileage` → `mileage` in `brainLogCore.ts`. `canonicalLever("mileage")` is null. Do not call `windowFor`. Do not insert `brain_experiments`. Do not add an alias. |
| Shared files omitted the theme files. Execution locks solo-locked `brain-safe-act`, sensors, `amazonAuthUtils.ts`, and `adminNav.js`, which this plan does not edit. | Solo locks are `brain-ebay-pulse`, `brainPulseUtils.ts`, `brainLogCore.ts`, and `pages/admin/brain.html`. |
| Gated prompts said "Auto runs…" and pasted no exact CLI. Close used `-Chain`. Phase 10 pushes main and phase 12 writes an expense row, so standing go does not apply. | **Auto-run-gated:** off. Exact CLI for the two `20270223` files, pulse deploy, `--unauth-check`, a read-only compare, then confirm-and-void. Admin push is a second yes. Close marks Done without `-Chain`. |
| `v_brain_true_pl` could be built as a second profit source of truth, or tools could be subtracted from the gate. | The only gate number is `v_order_summary_plus.profit_cents` as plan 25 publishes it. This view's `report_label` is `not_the_gate`. Do not recreate plan 25's views. Do not subtract landed CPI, `label_cost_cents`, category `Fees`, or `Auto-imported from eBay Finances` again. Tools stay outside the gate. |
| Smojo slug was `complete plan brain/books-and-tax`. | `"complete plan 36-books-and-tax"`. |
| Prefix `20270223` was repeated as a reservation only. | Checked 2026-12-09: no `supabase/migrations/20270223*` file, and no other plan README reserves it. Neighbors: plan 35 `20270222`, plan 37 `20270224`. |

## Not this plan

- Rebuilding `pages/admin/expenses.html` or `js/admin/expenses/*`. Receipt photos stay on that later plan.
- Plaid, DCCU, or any bank connector. Privacy decision is still pending. No secret, no function, no flag that turns it on.
- A second profit formula, a score input, or a fiscal gate. Plan 25 owns `v_order_summary_plus.profit_cents`. This view is a different label.
- Filing a return, giving tax advice, or picking an IRS mileage rate from the web.
- Geo-fence drop-off tracking (FUTURE: optional, not required).
- Editing plan 25's gate tracker to subtract tools.
- A new edge function, or a PDF library. Export is CSV. The phone browser can print that page.
- `BELL_THEME_PAGES` (plan 10 owns `adminNav.js`).

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plan **25** Status starts with `Done`, and `_shared/brainLog.ts` and `pages/admin/brain.html` exist. Phase 1 stops otherwise. Do not edit that plan's folder. |
| Profit SOT | Orders-page `v_order_summary_plus.profit_cents` is the only profit figure for gates and scores. Date column is `order_date`. Settled rows are already inside that column (`complete` and `estimated_no_ad_fee`; `estimated` stays null). This plan sums that column. It does not recompute it. |
| Reads | Service role through a pulse mode, and admin SELECT on the new views. The browser does not gain a new insert policy on `expenses`. The mileage modes insert and delete only the one test row, under owner go. |
| True P&L | `v_brain_true_pl` is a labelled report: trailing sum of `profit_cents` minus `expenses.amount_cents` for categories phase 3 marks as overhead. Column `report_label` is the constant `not_the_gate`. Overhead examples: Boxes, Tape, Grok, Tools, Supplies, Mileage, and the Amazon plan cost (~$40/mo) when a row exists. Excluded from the subtract: category `Fees`, and any row whose notes contain `Auto-imported from eBay Finances`. Landed CPI and `label_cost_cents` stay inside `profit_cents` only. Scores, plan 25's tracker, and fiscal gates do not read this view. |
| Missing profit | If the profit sum is null, the view returns null for the labelled total and a reason. It does not invent zero. |
| Mileage | Bell theme `mileage`, severity `action`, copy "Did you drop these?". Justin types miles on the phone. `mode:"mileage_confirm"` inserts one `expenses` row, category `Mileage`, rate copied from the newest Mileage row, or from the number he types when none exists. `mode:"mileage_void"` deletes only a row this mode inserted (`payload.is_test` true and notes contain the decision id). It does not delete `brain_decisions`. |
| When to ask | `mode:"mileage_prompt"` looks for recent outbound labels (table and date column named in phase 1, expected `fulfillment_shipments`) that have no Mileage expense that day. It does not hook the label-purchase function. It branches before `runAllSensors`. |
| Tax file | `brain_tax_year(year int)` returns the contract columns for the calendar year he picks, plus miles, plus `disclaimer` text `Not tax advice`. CSV first line is that sentence. No SSN, no bank id. |
| Plaid | `EXPENSES-CONTRACT.md` says the connector stays off. Do not add `plaid_enabled`. |
| Decision log | Mileage confirm uses lever `mileage`, status `proposed`, `usage_class` light. A confirm that cannot log does not insert. Void does not transition or delete the decision. |
| Phone | One screen: miles field, rate field, confirm, void, and two labelled totals. The gate label is Orders-page profit, tools not included. The other label is the books total, not the gate. |
| Usage | The mode is light. No model call. |

## Constraints

- `personal_expenses` is a different table (personal budget, admin-only after `20261104`). Do not read it into shop P&L.
- Do not add a check constraint on `expenses.category`. The expenses page owns the words. The contract lists the words the Brain recognizes.
- Phase 1 confirms whether label postage is also stored as an expense. If it is, phase 3 excludes those rows too, by the note text it finds, so postage is not subtracted twice.
- Plan 25 may be written by another chat. Do not edit that folder. Do not recreate `v_order_summary_plus`.
- `brain-ebay-pulse`, `brainPulseUtils.ts`, `brainLogCore.ts`, and `brain.html` phases are solo.
- Evidence files store cent totals and row counts, never bank tokens or the service-role key.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Which mileage rate? | The newest `expenses.mileage_rate`. If none, you type cents per mile. No IRS lookup. |
| Connect Plaid? | No. Leave it off. |
| PDF instead of CSV? | CSV, plus the phone print dialog. No new library. |
| Subtract eBay fee rows from the labelled total? | No. Those fees are already inside Orders profit when finance is settled. |
| Subtract tools from the Orders-page gate? | No. Tools stay outside `profit_cents`. |
| Geo-fence the post office? | No. The bell asks. You answer. |

## Shared files

Edits `supabase/functions/brain-ebay-pulse/index.ts` (`mileage_prompt`, `mileage_confirm`, `mileage_void` before `runAllSensors`), `supabase/functions/_shared/brainPulseUtils.ts` (`PulseItem` theme `mileage`), `supabase/functions/_shared/brainLogCore.ts` (`THEME_LEVERS.mileage` → `mileage`), and `pages/admin/brain.html` (one tab). Adds `supabase/functions/_shared/brainMileage.ts` and `js/admin/brain/books.js`.

Does not edit `js/shared/adminNav.js`, `js/admin/expenses/*`, `pages/admin/expenses.html`, `brainPulseSensors.ts`, `brain-safe-act`, `amazonAuthUtils.ts`, `ebay-manage-listing`, `ebay-manage-ads`, or `ebay-sync-finances`. Do not run beside another Active editor of `brain-ebay-pulse`, `brainPulseUtils.ts`, or `brainLogCore.ts`.

## Parallel chats

```text
OK:   phases 2 and 3 after phase 1 (contract doc and category map)
OK:   phases 4, 5, and 6 after phase 3 (two SQL files and the mileage module; phase 6 may start after phase 1)
NOT:  phase 7 or 9 beside anything
NOT:  this plan beside an Active editor of brain-ebay-pulse, brainPulseUtils.ts, or brainLogCore.ts
```

Up to 3 chats. Phase 6's module does not import the views, so it may run beside phases 4 and 5.

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated:** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/36-books-and-tax-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. The new view revokes anon. The tax function revokes execute from anon and public.
- Deploy is `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root. Unauthenticated check is `node scripts/supabase/invoke-brain-pulse.mjs --unauth-check` (expects 401).
- `insertDecision` only with status `proposed`. Lever `mileage`, `usage_class` `light`. Do not transition it. Do not DELETE `brain_decisions`. Do not insert `brain_experiments`. Do not call `windowFor`.
- The mileage bell uses theme `mileage` on `PulseItem["theme"]` and `THEME_LEVERS.mileage` → `mileage`. Stamp `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. Do not edit `BELL_THEME_PAGES`.
- Keep every mode already on the pulse union. Add the three mileage modes only, and return before `runAllSensors`. A prompt that finds nothing writes zero rows.
- The mileage smoke sets `payload.is_test` true, confirms one row, and voids that row in the same visit. Void deletes the expense row only. No Plaid call.
- This plan never auto-ends a listing and never calls a marketplace. Fail closed unless `ebay_do_not_list === false` stays the act plans' rule.
- Solo locks: `brain-ebay-pulse/index.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `pages/admin/brain.html`. Do not edit `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, or `js/shared/adminNav.js`.
- Reserved migration prefix `20270223`. Files: `20270223_v_brain_true_pl.sql`, `20270223b_brain_tax_year.sql`. Checked 2026-12-09: no migration file uses `20270223`, and no other plan reserves it. Do not take plan 35's `20270222` or plan 37's `20270224`.
- Do not subtract eBay fee rows that already sit inside `profit_cents`. Do not feed `v_brain_true_pl` to a score or a gate.

## How to execute

1. Wait until plan **25** is `Done` and `_shared/brainLog.ts` and `pages/admin/brain.html` exist. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 36-books-and-tax"`. Smojo verifies plan 25 is `Done` and no conflicting pulse / utils / log-core plan is `Active`, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/books-and-tax phase N` (one phase per chat).
4. **Auto-run-gated:** off. Smojo stops at gated phases 10, 11, and 12 for Justin's go in that chat. Standing go does not cover the admin push or the mileage insert. After the go, run the local CLI in the PROMPTS block. Never `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated. The close mark-phase call has no `-Chain`.

## ENDGAME notes

ENDGAME calls this plan read-only and its gate column says "none". The labelled P&L and the tax export stay read-only. The mileage confirm is a write, gated, and voided in the same visit. The gate number stays Orders-page profit. This plan does not edit ENDGAME.

## Phase 1 findings

Read-only inventory, 2026-12-15. No SQL applied, no filing, no bank connector.

- [x] Plan 25 Status is `Done (2026-12-09)`; `supabase/functions/_shared/brainLog.ts` and `pages/admin/brain.html` exist
- [x] `v_order_summary_plus`: `kk_order_id`, `order_date` (timestamptz), `profit_cents` (int). 267 orders, all with profit, 2025-03-13 to 2026-12-10
- [x] `expenses`: id, expense_date, category, description, amount_cents, vendor, notes, created_at, updated_at, miles, mileage_rate. 15 live categories; 116 rows carry `Auto-imported from eBay Finances` (105 Software, 11 Fees)
- [x] Mileage: 13 rows, all with miles, rate 70 c/mi, 2025-12-31 to 2026-06-03
- [x] Labels: `fulfillment_shipments` (267 rows, 261 with `label_cost_cents`); date columns `label_purchased_at` (from 2026-01-18), `shipped_at`, `printed_at`, `label_status`. Mileage prompt should key on `label_purchased_at` / `shipped_at` day
- [x] Plan 26 views (`20270241_brain_analytics_views.sql`: sku_velocity, sku_profit_unit, listing_health, sku_cover, sku_ads) are SKU-level; none is a reusable P&L. `v_brain_order_profit_parts` / `v_brain_gate_tracker` (plan 25) are the gate readers
- [x] Plan 47 (`20270232_ebay_order_finance_sync.sql`) adds `v_ebay_order_profit` and sync locks; fees reach profit through it, so expense Fees rows are excluded
- [x] Wrote `EXPENSES-CONTRACT.md` and `CATEGORY-MAP.md`
- [ ] [RISK] eBay store subscription is auto-imported and so excluded (small understatement); manual Shipping rows before Shippo excluded (see contract)

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [../INSPIRATION.md#36-books-and-tax](../INSPIRATION.md#36-books-and-tax). Sources: [../inspiration/](../inspiration/).
