# KK Brain — cashflow forecast

**Goal:** Give Justin a read-only 30-day cash picture: contribution in, planned cash out, a safe parcel size, gate what-ifs, and a phone-readable "can we afford X" answer. The picture is a forecast. It does not spend, place an order, connect a bank, or replace Orders-page profit.

**Done when:** `v_brain_cashflow_30d` is live and a SELECT returns the columns named in phase 4; `cashflowAfford.ts` tests pass for the $0-profit empty cap and a parcel over the soft cap; the cash tab on `pages/admin/brain.html` shows runway coverage, the three gates, and the tools reminder on a phone-width layout, and says the figure is not a bank balance; a dry run of `mode:"cashflow"` (`dry_run: true`) writes zero bells and zero decisions and `EVIDENCE.md` records no-fire with `cash_alerts_enabled` still false; no Plaid call, no supplier order, no alert-flag write, and no marketplace write happened.

**Status:** Done (2026-12-15)

**Auto-chain:** off

**Gated phases:** 5 (apply, deploy, dry forecast evidence), 6 (runbook, scoped push + close)

**Auto-run-gated:** on

**Owner approval:** Justin approved full run 2026-12-15 (t208u): Auto-chain on, Auto-run-gated on; covers migrations, deploys, scoped pushes and capped live eBay writes for this plan's purpose. Customer email/SMS and spending still need his go.

**Trim:** Trimmed 2026-12-15 (t208u) from 15 to 6 phases (see PHASES.md). Older phase numbers below refer to the 15-phase draft. Propose and read-only; "can we afford X" answers only; never spends.

**Batch order (t208u):** Plan 34 closed (4e729a1 + 447b38f) before its close phase could release this plan, so phase 1 was set to Not started and dispatched directly. UI mounts as a section in the existing Tools tab.

Gated phases apply the two `20270224` files, deploy `brain-ebay-pulse`, and invoke `mode cashflow` with `dry_run: true`. They do not write a marketplace, spend, email or push a customer, push to main, flip `cash_alerts_enabled`, or insert a bell. Smojo runs 11-13 under the standing go (2026-12-07) with the CLI in each PROMPTS block. Turning alerts on or inserting a cashflow bell is a write. It is not a phase. Standing go does not cover it.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · fiscal [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · profit [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · parcel math [`../../../js/admin/parcelImports/utils/parcelPlanMath.js`](../../../js/admin/parcelImports/utils/parcelPlanMath.js) · [`../25-profit-sot-audit/`](../25-profit-sot-audit/) · [`../36-books-and-tax/`](../36-books-and-tax/)

## Why

Gates and parcel caps already use Orders-page profit, but nothing answers "can we afford this parcel, this tool, or Amazon this month" in one place. Profit is contribution, not cash in the bank. This plan forecasts from that contribution plus known cash-out lines, and says so on the screen. It does not invent a second profit figure and it does not read `v_brain_true_pl` as the gate.

## What the 2026-12-09 audit fixed

| Gap | Fix |
|---|---|
| Depends named plans 25, 13, and 36, but phase 5 could Block on a missing `brain_settings` and phase 7 on a missing log. | Hard-stop unless **25**, **13**, and **36** Status start with `Done` and `_shared/brainLog.ts`, `brain_settings`, `pages/admin/brain.html`, `v_order_summary_plus`, and `parcel_plan_items` exist. Do not create them. |
| Locks told the worker to add themes on `THEME_LEVERS` inside `brainPulseUtils.ts`, and to keep only `preview` / `send` / `store`. Live map is `brainLogCore.ts`. | Add `cashflow` to `PulseItem["theme"]` and `THEME_LEVERS.cashflow` → `cashflow_forecast` in `brainLogCore.ts`. Keep every mode already on the union. `canonicalLever("cashflow_forecast")` is null. Do not call `windowFor`. Do not insert `brain_experiments`. |
| Shared files omitted the theme files. Execution locks solo-locked `brain-safe-act`, sensors, `amazonAuthUtils.ts`, and `adminNav.js`, which this plan does not edit. | Solo locks are `brain-ebay-pulse`, `brainPulseUtils.ts`, `brainLogCore.ts`, `pages/admin/brain.html`, and the chat file phase 1 names when that file is not the pulse file. |
| Phase 13 could insert a bell when the owner said "alerts on," inside a standing-go phase. PHASES also said 11-13 are not auto-chained. | The forecast path is read-only. `dry_run: true` writes zero bells and zero decisions and does not flip the flag. Enabling alerts is a write and is not a phase. Phases 11-13 chain under **Auto-run-gated:** on. Close marks Done without `-Chain`. |
| Gated prompts said "Auto runs…" and pasted cron, rollback, and RLS commands those phases do not all use. | Phase 11 applies the two `20270224` files and checks grants. Phase 12 deploys pulse and runs `--unauth-check`. Phase 13 invokes `--mode cashflow --dry-run` only. No push to main. |
| Cash in could be read from plan 36's labelled total. | Cash in is trailing `v_order_summary_plus.profit_cents`. `v_brain_true_pl` is not an input. The screen says this is not a bank balance and tools are not in the gate number. A $500 afford answer does not place an order. |
| Smojo slug was `complete plan brain/cashflow-forecast`. | `"complete plan 37-cashflow-forecast"`. |
| Prefix `20270224` was "the next free prefix." | Checked 2026-12-09: no `supabase/migrations/20270224*` file, and no other plan README reserves it. Neighbors: plan 36 `20270223`, plan 38 `20270225`. |

## Not this plan

- The expenses page rework (roadmap Later). Plan 36 owns mileage, tax export, and the labelled books total. This plan does not read `v_brain_true_pl` as cash in.
- Plaid or any bank connect. Privacy decision stays off.
- Placing a parcel order, paying Amazon, paying Higgsfield, or flipping `cash_alerts_enabled`.
- A second profit SOT. Trailing contribution is `v_order_summary_plus.profit_cents`.
- A new edge function. The project is at the function cap (402 on 2026-12-05).
- A cashflow bell in this plan's gated path. The theme is wired so a later owner write can use it. This plan's dry run does not insert one.
- `BELL_THEME_PAGES` (plan 10 owns `adminNav.js`).

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans **25**, **13**, and **36** Status start with `Done`. `_shared/brainLog.ts`, `brain_settings`, and `pages/admin/brain.html` exist. `v_order_summary_plus` and `parcel_plan_items` exist. Phase 1 stops otherwise. |
| Cash in | Trailing 30 days of `profit_cents` where `order_date` is in range. That column is already the Orders-page figure (settled `complete` and `estimated_no_ad_fee`; null `estimated` drops out of the sum). Do not sum `v_brain_true_pl`. eBay `ebay_finance_transactions.amount_cents` for `transaction_type = 'SALE'` is a payout-equivalent proxy, not a deposit date. No payout calendar table was found. |
| Cash out | `expenses` rows that survive the double-count rules, plus planned parcel goods, plus Amazon reserve $40/mo (4000 cents), plus Higgsfield $0 until plan 22 names a price. These lines are forecast subtracts. They are not payments. |
| Not cash out | eBay fee rows already inside per-order profit. Migration `20260510_ebay_finance_transactions.sql` says not to subtract those monthly `expenses` from a P&L that uses `v_ebay_order_profit`. Ad fees in `fee_ad_cents` are the same kind of double count. Mileage is not cash. `personal_expenses` is out. |
| Parcel dollars | Prefer the latest `brain_notifications` theme `restock` payload total from plan 13. Else sum `parcel_plan_items` with `status = 'planned'` using `parcelPlanMath.js` fallback `fxRate` 7.21. Label that path fallback. |
| Safe parcel | Min of $500 and 50% of trailing 30-day profit. Missing or negative profit => cap $0. Same lock as plan 13 and FISCAL.md. An afford answer over the cap is a refusal. It does not place an order. |
| Runway | Coverage of planned cash-out by trailing contribution, in days. Not a bank balance. The tab says that in one sentence. |
| Gates | Distances to $100 / $150 / $200 on the same trailing `profit_cents`. A what-if adds a hypothetical amount and recomputes distance. Tools are not in the gate number. |
| Alerts | `brain_settings.cash_alerts_enabled` default false, `alert_runway_days` default 30. The column exists so a later write can use it. This plan does not set the flag true and does not grant authenticated UPDATE. Theme `cashflow` is wired for that later write. The dry run does not insert a bell. |
| Write gate | Flipping `cash_alerts_enabled` or inserting a `cashflow` bell is a write. It is not among phases 11-13. Standing go does not cover it. The runbook says the flag stays false. |
| Chat | Read-only afford answer on the chat home phase 1 names. No new `brain-chat` function. If chat has not landed, the answer lives on the dry `mode:"cashflow"` response. Chat inserts no decision and spends nothing. |
| Kill switch | A forecast is not a marketplace act. Do not flip `acts_enabled`. Do not read it as permission to spend. |
| Phone | Cash tab is one column, large figures, no hover-only control. There is no Pay button. |

## Constraints

- Workers never apply, deploy, spend, print secrets, or push to main.
- Do not grant `anon` select on the new view. `v_order_summary_plus` is granted to anon today; this view is not.
- Do not edit `brainPulseSensors.ts`, `js/shared/adminNav.js`, `brain-safe-act`, `amazonAuthUtils.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.
- Do not run beside another Active editor of `brain-ebay-pulse`, `brainPulseUtils.ts`, `brainLogCore.ts`, or `pages/admin/brain.html` (plans 38 and 39 also touch the page and the pulse file).
- `personal_expenses` is a different table. Do not read it into shop cash-out.
- Classify the job light. Higgsfield, Apify, Twilio, and Plaid keep their own budgets and stay out of the Super pool.
- The cashflow branch writes zero rows even if `cash_alerts_enabled` is already true. This plan does not turn that flag on. `dry_run: true` is the invoke shape phase 13 uses.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Is SALE amount_cents good enough as the payout proxy? | Yes. Label it payout-equivalent, not cash in the bank. |
| Connect Plaid so runway uses a real balance? | No. Stays off. |
| Count Amazon ~$40/mo before the $150 gate? | Yes, as a reserve line on the forecast only. Do not pay it from this plan. Do not subtract it from `profit_cents`. |
| What monthly Higgsfield number? | $0 until plan 22 writes a price. |
| Turn the bell on during this plan? | No. Flag stays false. Dry run records no-fire. A later write is outside these phases. |

## Shared files

Edits `supabase/functions/brain-ebay-pulse/index.ts` (`cashflow` before `runAllSensors`), `supabase/functions/_shared/brainPulseUtils.ts` (`PulseItem` theme `cashflow`), `supabase/functions/_shared/brainLogCore.ts` (`THEME_LEVERS.cashflow` → `cashflow_forecast`), the chat file phase 1 names when it is not the pulse file, and `pages/admin/brain.html` (one tab). Adds `supabase/functions/_shared/cashflowAfford.ts` and `js/admin/brain/cashflow.js`.

Does not edit `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brain-safe-act`, `amazonAuthUtils.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   phases 2 and 3 (both P, different docs); phases 4 and 5 (both D, different SQL files) after those docs
NOT:  solo beside anything
NOT:  this plan beside an Active editor of brain-ebay-pulse, brainPulseUtils.ts, brainLogCore.ts, or brain.html
```

Up to 3 chats. See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## Execution locks

- Promote sets Status Active and **Auto-chain:** off. It leaves **Auto-run-gated:** on. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/37-cashflow-forecast-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. The new view revokes anon and public. Do not grant authenticated UPDATE on `brain_settings`.
- Deploy is `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root. Unauthenticated check is `node scripts/supabase/invoke-brain-pulse.mjs --unauth-check` (expects 401). Deploy a chat function only if phase 8 edited one that already exists.
- The `cashflow` branch does not call `insertDecision` and does not insert `brain_notifications`. Do not DELETE `brain_decisions`. Do not insert `brain_experiments`. Do not call `windowFor`. `canonicalLever("cashflow_forecast")` is null.
- Theme `cashflow` goes on `PulseItem["theme"]` and `THEME_LEVERS.cashflow` → `cashflow_forecast` so a later write can stamp `decision_id` and a dedupe key. This plan does not insert that bell. Do not edit `BELL_THEME_PAGES`.
- Mode `cashflow` is added to the mode union and returns before `runAllSensors`. Keep every mode already on the union (`preview`, `send`, `store`, `score`, `evaluate`, `heartbeat`, `chat`, `support`, `restock`, and any later mode phase 1 finds). `dry_run: true` is accepted. The branch writes zero rows with or without that flag.
- Do not push `brain.html` to main from this plan.
- This plan never auto-ends a listing, never places a parcel, and never calls a marketplace. Fail closed unless `ebay_do_not_list === false` stays the act plans' rule.
- Solo locks: `brain-ebay-pulse/index.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `pages/admin/brain.html`, and the chat file phase 1 names when it is not the pulse file. Do not edit `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, or `js/shared/adminNav.js`.
- Reserved migration prefix `20270224`. Files: `20270224_v_brain_cashflow_30d.sql`, `20270224b_brain_settings_cash_alerts.sql`. Checked 2026-12-09: no migration file uses `20270224`, and no other plan reserves it. Do not take plan 36's `20270223` or plan 38's `20270225`.
- Do not subtract eBay fees already inside per-order profit. A parcel afford answer does not place an order. Amazon reserve cents are not a payment.

## How to execute

1. Wait until plans **25**, **13**, and **36** are `Done` and `brainLog.ts`, `brain_settings`, and `pages/admin/brain.html` exist. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 37-cashflow-forecast"`. Smojo verifies those depends and that no conflicting pulse / utils / log-core / `brain.html` plan is `Active`, sets `**Status:** Done (2026-12-15)` and `**Auto-chain:** off` (leaves `**Auto-run-gated:** on`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/cashflow-forecast phase N` (one phase per chat).
4. Gated phases 11-13 run under **Auto-run-gated:** on — owner standing go 2026-12-07. Smojo uses the local CLI in that PROMPTS block. No marketplace write, no spend, no customer email or push, no alert-flag write, and no push to main.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated. The close mark-phase call has no `-Chain`.

## ENDGAME notes

ENDGAME's gate column for 37 says "none". This README gates apply, deploy, and one dry invoke because those touch live SQL and the pulse function. They stay internal-only, so **Auto-run-gated:** stays on. Spend and the alert write stay outside the phases. This plan does not edit ENDGAME.

## Phase 1 findings

Not filled yet.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#37-cashflow-forecast`](../INSPIRATION.md#37-cashflow-forecast). Sources: [`../inspiration/`](../inspiration/).


## Phase 1 findings (2026-12-15)

- Depends: plans 25 (Done 2026-12-09), 13 (Done 2026-12-08), 36 (Done 2026-12-15).
- Present: `_shared/brainLog.ts`, `brain_settings`, `pages/admin/brain.html`, `v_order_summary_plus`, `v_brain_true_pl`, `parcel_plan_items`. `brain_tax_year` is a **function** `brain_tax_year(int)`, not a table.
- Trailing 30d: 9 orders, `profit_cents` sum 3121 ($31.21), 0 null-profit rows. Safe parcel cap today = min($500, $15.60) = **$15.60**; all three gates ($100/$150/$200) unmet.
- `expenses` last 90d: Fees 3 rows / 4203c (excluded, inside profit), Software 21 rows / 3713c (overhead tools).
- `parcel_plan_items`: 14 planned (qty 149, 1033.94 CNY goods + seller freight); 3 removed ignored.
- `brain_notifications` restock: 7 rows, 6 open, latest payload `cash_usd: 0` (empty_after_filters); 1 open `parcel_not_received`.
- `personal_expenses`: 796 rows, excluded.
- `brain_settings` has no `cash_alerts_enabled` / `alert_runway_days` → phase 2 must add `20270224b`.
- No cashflow theme wired; chat home is `js/admin/brain/chat.js`. `v_brain_cashflow_30d` not present yet.
- Docs: [`CASH-SOURCES.md`](CASH-SOURCES.md), [`DOUBLE-COUNT.md`](DOUBLE-COUNT.md).
