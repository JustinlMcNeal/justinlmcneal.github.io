# KK Brain — profit SOT audit

**Goal:** Make the Orders-page combined profit the only number fiscal gates and Brain scores trust, by reconciling it to eBay fees, ad fees, Shippo labels, and landed CPI, fixing the defects that are already visible in code, and feeding a trailing-30-day gate tracker to the Brain page and the Advisor.

**Done when:** `v_order_summary_plus.profit_cents` is still the only profit figure; an eBay order whose finance status is `estimated` no longer falls through to a fee-blind fallback; the Orders KPI no longer treats a silent 500-row cap or a null coerced to 0 as a full total; `v_brain_order_profit_parts` and `v_brain_gate_tracker` exist with no anon grant; a light `profit_drift` check inside the existing 7 AM pulse raises one existing `health` bell when the 30-day tie-out breaks; a live sample of real orders is written up in `EVIDENCE.md`; the phone feed shows all / eBay / site distance to $100 / $150 / $200 and says tools are not in the number.

**Status:** Done (2026-12-09)

**Auto-chain:** off

**Gated phases:** 12, 13, 14

**Auto-run-gated:** on

Gated phases apply SQL, deploy `brain-ebay-pulse`, read live orders, or insert one internal bell. They do not write a marketplace, spend, email or push a customer, or push to main. Smojo runs 12-14 under the standing go (2026-12-07) with the CLI in each PROMPTS block.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · runbook [`RUNBOOK.md`](RUNBOOK.md) · feed [`FEED.md`](FEED.md) · evidence [`EVIDENCE.md`](EVIDENCE.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) · [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · Orders KPI [`../../../js/admin/lineItemsOrders/api.js`](../../../js/admin/lineItemsOrders/api.js) · profit views [`../../../supabase/migrations/20260822_update_order_summary_landed_cpi.sql`](../../../supabase/migrations/20260822_update_order_summary_landed_cpi.sql) · finances sync [`../../../supabase/functions/ebay-sync-finances/index.ts`](../../../supabase/functions/ebay-sync-finances/index.ts)

## Why

Gates ($100 / $150 / $200) and every later score read this number. The view, the KPI, and the order modal do not all use it the same way. `fetchOrderKpis` re-sums `profit_cents` from the latest 500 rows and adds `profit_cents || 0` (`api.js`). `v_order_summary_plus` only takes eBay profit for `complete` and `estimated_no_ad_fee`; `estimated` makes `ebay_net_profit_cents` null, and `COALESCE` then falls through to `v_order_financials.profit_cents` (fee-blind). `fetchOrderDetails` overwrites the view total with its own earnings-minus-cost formula. No Stripe fee column exists in the repo. Tools stay outside the number (Amazon planning cost ~$40/mo is a tool, not part of this profit).

## What the 2026-12-08 audit fixed

| Gap | Fix |
|---|---|
| Depends was "plan 05 if brainLog is missing," and locks told the worker to add a theme. | Hard-stop unless plan **05** Status starts with `Done` and `_shared/brainLog.ts` exists. Do not create them. |
| Locks said to add themes on `PulseItem` and `THEME_LEVERS`. Live `health` is already on both (`THEME_LEVERS.health` = `"health"`). `profit_drift` is not a `canonicalLever`. | Reuse theme `health` and lever `health`. Do not edit `brainPulseUtils.ts` or `brainLogCore.ts`. Dedupe key is `YYYY-MM-DD:profit-drift` (ET date) so it does not collide with the heartbeat health bell. |
| Shared files and Execution locks disagreed (locks solo-locked `brain-safe-act`, sensors, `adminNav.js`, and `amazonAuthUtils.ts`). | One list: `brain-ebay-pulse/index.ts`, the three Orders JS files, and new `profitSotFeed.js`. Preserve live pulse modes. Branch `profit_drift` before `runAllSensors`. |
| Gated prompts said "Auto runs…" and pasted Pulse, Cron, RLS, and rollback CLI those phases do not all use. Close used `-Chain`. | Phase 12 applies the three `20270212` files, deploys pulse, and runs `--unauth-check`. Phase 13 runs `TIEOUT.sql` only. Phase 14 invokes `--mode profit_drift` only. Close marks Done without `-Chain`. |
| Site slice was "not ebay and not amazon," which is not the Orders KK filter. Modal profit is a second formula. | eBay slice matches `applyPlatformFilter` (`ebay_%`, which covers live `ebay_api_` ids). Site slice is `cs_live_%` or `cs_test_%`. The displayed total stays `profit_cents`. |
| Smojo slug was `complete plan brain/profit-sot-audit`. | `"complete plan 25-profit-sot-audit"`. |
| Prefix `20270212` was only a reservation. | Free on 2026-12-08: no `supabase/migrations/20270212*` file and no other plan README reserves it. Neighbors: plan 23 `20270210`, plan 26 `20270213`. `20270211` is unused and is not this plan's prefix. |

## Phase 1 findings

Read-only pass on 2026-12-09 (repo files only; no SQL run, no API called). Plan 05 is `Done (2026-12-07 …)` and `supabase/functions/_shared/brainLog.ts` exists. Plans 26 and 27 are `Not started`, so nothing else has `brain-ebay-pulse` open.

| Topic | Finding (file:line) |
|---|---|
| Filter column | `order_date`. `applyListFilters` uses `gte/lte("order_date", …)` (`api.js` 573-574); list and KPI queries order by `order_date` desc. |
| 500-row cap | All-platform `fetchOrderKpis` takes base KPIs from `rpc_order_kpis`, then re-sums profit from `v_order_summary_plus` with `.limit(500)` (`api.js` ~830-834). No count check, so a wider window silently undercounts. The platform-scoped path uses `.limit(10000)`, which the PostgREST max-rows setting may still cap. Phase 1 did not check that setting. |
| Null coerced to 0 | Both KPI paths add `Number(r.profit_cents \|\| 0)` (`api.js` ~844 and ~893), so pending or estimated rows count as $0 rather than as pending. |
| Modal overwrite | `fetchOrderDetails` builds `profit_cents` from its own earnings-minus-CPI-minus-label-minus-refund formula and returns it as `profit_cents` (`api.js` 190-221). It does not use the view value. It does null `estimated` eBay, but its refund and returned branches differ from `v_order_financials`. |
| Estimated fallthrough | `v_order_summary_plus` (`20260822` 339-350) is `COALESCE(CASE ep.finance_status IN ('complete','estimated_no_ad_fee') …, CASE ap … , f.profit_cents)`. For `estimated` (and also `partial` / `pending_finances` / `missing`), the eBay arm is null, so the row falls through to fee-blind `v_order_financials.profit_cents`. Confirmed. |
| Grants on summary view | **The locked README assumption is stale.** `20260822` line 358 grants `anon, authenticated`. Later, `20261103_security_phase3_security_invoker_views.sql` sets `security_invoker = true` on all public views (86-112) and, for `v_order_summary_plus`, `v_order_financials`, `v_ebay_order_profit`, and `v_amazon_order_profit`, runs `REVOKE ALL … FROM anon` + `GRANT SELECT … TO authenticated, service_role` (120-212). Repo state: invoker on, no anon. Phase 4 should restore *that* state (invoker true, authenticated + service_role, no anon), not the 20260822 anon grant. Phase 12/13 should confirm the live catalog. |
| Shipment duplication | `fulfillment_shipments` is upserted `onConflict: "stripe_checkout_session_id"` in `ebay-sync-orders` 340, `ebay-webhook` 241, `shippo-create-label` 336, and `amazonOrderSyncUtils` 571. PostgREST upsert requires a unique or PK constraint on that column, so one session maps to at most one shipment row. **No aggregation is needed in phase 4.** The table DDL is not in repo migrations; phase 13 can confirm the constraint live. |
| Stripe fee | No fee or `balance_transaction` read in `stripe-webhook/index.ts`, and no `stripe_fee` column in any migration. Site profit is gross of Stripe fees. Recorded as a gap only. |
| SALE amount vs fees | `ebay-sync-finances` stores `amount_cents = abs(txn.amount)` and `total_fee_cents = abs(txn.totalFeeAmount)` (329-330). eBay's SALE `amount` is already net of the sale-embedded fees. `v_ebay_order_profit` subtracts only `NON_SALE_CHARGE` ad fees (`ebay_order_earnings_cents`) and never subtracts `sale_fee_cents` again, which is consistent. **No fee-math change.** One SALE row per order is assumed (upsert key `transaction_id`, not session). |
| Theme `health` | Already on the `PulseItem["theme"]` union (`brainPulseUtils.ts` 7-17), and `THEME_LEVERS.health = "health"` (`brainLogCore.ts` 81). No theme to add. |
| Pulse modes | `type Mode = "preview" \| "send" \| "store" \| "score" \| "evaluate" \| "heartbeat" \| "chat" \| "support" \| "restock" \| SiteActMode \| TrialMode` (`brain-ebay-pulse/index.ts` 69). The body mode parse is at ~695-725, and the pre-sensor branches follow it. |
| Function count | 101 function dirs with `index.ts` (excluding `_shared`). `supabase/config.toml` has 18 `[functions.*]` blocks. |
| Prefix `20270212` | No `supabase/migrations/2027021*` file exists. Only this plan reserves `20270212`; plan 26 names it only as a neighbor and owns `20270213`. `20270211` is unused. |

## Phase 3 decision (function cap)

Decided 2026-12-09 (docs only; nothing deployed or scheduled). The repo is at the function cap, so this plan extends `brain-ebay-pulse` and adds nothing new.

| Topic | Decision |
|---|---|
| Mode | `profit_drift` is a new member of the `Mode` union on `brain-ebay-pulse` (`index.ts` line 69). It returns before `runAllSensors`. |
| Trigger | The same helper runs at the end of the existing `mode === "store"` branch (`index.ts` ~1155). No new trigger. |
| Job | Cron job `brain-notifications-build-7am-et` (`scripts/supabase/brain-notifications-cron.sql`, `0 11,12 * * *` UTC, body `{"mode":"store"}`). Its schedule and body stay unchanged. |
| Usage class | `light`. One read-only compare, at most one bell and one `proposed` decision per ET day. No marketplace call. |
| No new cron | No `cron.schedule` is added or changed. |
| No new function | No new function dir and no new `[functions.*]` block in `supabase/config.toml`. |
| `verify_jwt` | Stays `false` on `[functions.brain-ebay-pulse]` (`config.toml` 419-421). The deploy keeps `--no-verify-jwt`. |
| Theme | The bell theme stays `health`, already on `PulseItem["theme"]`. `THEME_LEVERS` is not edited (`THEME_LEVERS.health = "health"`). No theme is added. |

## Phase 8 drift mode

Code only on 2026-12-09 (not deployed). `brain-ebay-pulse` mode `profit_drift` (light, same auth as `store`) branches before `runAllSensors`, and the same helper runs at the end of `mode store` (fails open). Pure compare is `supabase/functions/_shared/brainProfitDriftCore.ts`. It pages both views (no 500 cap) for 30 days on `order_date`. A break is a session off by more than 1 cent, a session in only one view, or totals off by more than 100 cents. A break writes one decision (lever `health`, `proposed`, `light`) then one bell (theme `health`, severity `action`). **Dedupe key:** `YYYY-MM-DD:profit-drift` (America/New_York date). A clean or `dry_run` result writes nothing. Payload is counts and cents only. Self-test: `node scripts/brain/25-profit-sot-audit-p8-selftest.mjs`.

## Phase 12 apply (live)

Applied and deployed 2026-12-09 (ET) under the standing go. No new function: still 101 function dirs and 18 `[functions.*]` blocks in `config.toml`. No TIEOUT run, no eBay or Stripe call, no push to main.

| Step | Result |
|---|---|
| `20270212_v_order_summary_estimated_null.sql` | APPLIED via `brain-exec-sql.mjs --file` |
| `20270212b_v_brain_order_profit_parts.sql` | APPLIED |
| `20270212c_v_brain_gate_tracker.sql` | APPLIED |
| `supabase functions deploy brain-ebay-pulse --no-verify-jwt` | Deployed (CLI v2.72.4) |
| `invoke-brain-pulse.mjs --unauth-check` | PASS: unauthenticated POST -> **401** |
| Grants on `v_brain_order_profit_parts` | anon: none. authenticated: SELECT (plus default table privileges). service_role: SELECT (plus default). postgres: owner. |
| Grants on `v_brain_gate_tracker` | anon: none. authenticated: SELECT (plus default). service_role: SELECT (plus default). postgres: owner. |

Note: Supabase default privileges also give authenticated and service_role INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER on the new views. Both views aggregate or join, so they are not auto-updatable. Left as is (not in phase 12 scope).

## Not this plan

- A second profit formula, a true P&L, or subtracting Grok, Higgsfield, or the Amazon API sub (plan 36 owns the books view).
- A per-SKU profit column. Plan 06 already keeps multi-line orders out of per-SKU profit.
- Turning on Amazon, ads, or price acts.
- A new edge function, a new cron, or a new notification theme. The repo is at the function cap (402 on 2026-12-05).
- Revoking anon SELECT on the existing order views (they are granted today).
- Scraping eBay. Fees come from `ebay_finance_transactions` via `ebay-sync-finances`.
- Pushing Orders JS to main. These files go live on push; this plan does not push.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plan **05** Status starts with `Done` and `_shared/brainLog.ts` exists. Phase 1 stops otherwise. Do not recreate the log. |
| SOT | `v_order_summary_plus.profit_cents` is the only profit figure on the Orders page, the gate tracker, and the phone feed. Date filter column is `order_date`. |
| eBay estimated | `COALESCE` skips null, so an `estimated` arm inside `COALESCE` still falls through. The recreated view uses an outer `CASE`: when `ep.finance_status = 'estimated'`, `profit_cents` is null and `v_order_financials.profit_cents` is not used. `complete` and `estimated_no_ad_fee` still use `ebay_net_profit_cents`. Do not subtract fees a second time. |
| Fees | `v_ebay_order_profit` already stores fee cents and the net. Phase 1 confirms `amount_cents` vs `totalFeeAmount` in `ebay-sync-finances` before any fee math changes. Default is no fee-math change. |
| Label | `fulfillment_shipments.label_cost_cents` (Shippo). The 20260822 views left-join shipments without aggregating. Aggregate per session only if phase 1 shows one session can match two shipment rows. |
| Landed CPI | `order_line_cpi_usd` (variant override, else `unit_cost` plus supplier ship), already inside the view. Do not invent a second cost column. |
| Stripe | No fee column and none in `stripe-webhook`. `stripe_fee_cents` on the parts view is always null. Do not invent 2.9% + $0.30. |
| Slices | Trailing 30 days. **All** sums every `profit_cents`. **eBay** is `stripe_checkout_session_id LIKE 'ebay_%'` (Orders platform filter; live ids are `ebay_api_`). **Site** is `cs_live_%` or `cs_test_%` (Orders `kk` filter). Amazon stays inside **all** only. Null profit is excluded from the sum and counted as pending. Distances to 10000, 15000, and 20000 cents. Tools reminder is text on every row, including Amazon at about $40/mo. Plan 10 and plan 18 read this view. |
| Parts | One row per `stripe_checkout_session_id`. Components explain the tie-out. They are not a second total. Multi-line orders are not prorated. |
| Drift | Mode `profit_drift` on `brain-ebay-pulse`, also called from the end of existing `mode:"store"` (job `brain-notifications-build-7am-et`). Light. One `health` / `action` bell per America/New_York day when any session in the window is off by more than 1 cent or the 30-day totals disagree by more than $1. Decision lever `health` (already in `THEME_LEVERS`). Dedupe `YYYY-MM-DD:profit-drift`. A clean night writes no bell. No marketplace call. |
| Phone | The feed and the bell row are readable one-handed. No hover-only control. No buyer name in the drift payload. |
| Kill switch | A drift bell is not a marketplace act and does not write `acts_enabled`. |
| Orders JS | `fetchOrderDetails` returns the view `profit_cents` and does not overwrite it. `fetchOrderKpis` does not stop at 500 rows and does not coerce null to 0. |

## Constraints

- Workers never apply, deploy, commit, push, print secrets, or call eBay, Amazon, TikTok, Shippo, or Stripe.
- New views: `security_invoker = true`, revoke anon and public, grant SELECT to authenticated and service_role. Do not copy the anon grant that `v_order_summary_plus` has today (`GRANT SELECT ... TO anon, authenticated` in `20260822`).
- Recreating `v_order_summary_plus` restores the grants and security options phase 1 recorded. Do not add `security_invoker` to that existing view. Do not edit `20260822` in place.
- Do not edit `js/shared/adminNav.js`, `brainPulseUtils.ts`, `brainLogCore.ts`, `brainPulseSensors.ts`, `brain-safe-act`, `amazonAuthUtils.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.
- Do not run beside plan 26 or 27 while they edit `brain-ebay-pulse`.
- Preserve pulse modes `preview`, `send`, `store`, `score`, `evaluate`, `heartbeat`, `chat`, `support`, and `restock`.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Subtract a Stripe fee we do not store? | No. Record the gap. Gate math stays `profit_cents`. |
| When does drift raise a bell? | A session off by more than 1 cent, or 30-day totals off by more than $1. One bell per ET day. |
| How big is the live sample? | 15 orders: 5 eBay `complete`, 5 site (`cs_live_` / `cs_test_`), 5 multi-line. |
| Revoke anon on the old profit views? | No. |

## Shared files

Edits `supabase/functions/brain-ebay-pulse/index.ts` (`profit_drift` before `runAllSensors`, and a call at the end of `store`), `js/admin/lineItemsOrders/api.js`, `js/admin/lineItemsOrders/index.js`, and `js/admin/lineItemsOrders/workspaceFinancials.js`. Adds `js/admin/brain/profitSotFeed.js`. Does not edit `brainPulseUtils.ts`, `brainLogCore.ts`, `brainPulseSensors.ts`, `brain-safe-act`, `amazonAuthUtils.ts`, `js/shared/adminNav.js`, `ebay-manage-listing`, or `ebay-manage-ads`. Do not run beside plan 26 or 27 while `brain-ebay-pulse` is open.

## Parallel chats

```text
OK:   phases 2 and 3 (both P, different files); phases 4, 5, and 6 (all D, different migrations) after phase 2
NOT:  solo beside anything; this plan beside 26 or 27 while brain-ebay-pulse is open
```

Up to 3 chats. See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated:** on. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24. Phase 8 runs `node scripts/brain/25-profit-sot-audit-p8-selftest.mjs`. Orders files use `node --check`. Do not require `deno check` or `deno test`. The self-test reads the pulse source and does not import the edge file. No `node:` import anywhere under `supabase/functions/`.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`.
- Deploy is `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root. Unauthenticated check is `node scripts/supabase/invoke-brain-pulse.mjs --unauth-check` (expects 401).
- `insertDecision` only with status `proposed` or `approved`. The drift decision is `proposed`, lever `health`, `usage_class` `light`. Do not transition it. Do not DELETE `brain_decisions`.
- The drift bell uses theme `health`, which is already on `PulseItem["theme"]` and `THEME_LEVERS`. Do not add a theme. Do not edit `BELL_THEME_PAGES` (plan 10 owns `health`). Stamp `decision_id` and dedupe key `YYYY-MM-DD:profit-drift`.
- Mode `profit_drift` is added to the mode union and returns before `runAllSensors`. The same helper runs at the end of `mode:"store"`. A clean compare inserts zero bells and zero decisions.
- Smoke rows are not required for the live sample. Do not mark real orders `is_test`.
- Fail closed unless `ebay_do_not_list === false` stays the act plans' rule. This plan never auto-ends a listing and never calls a marketplace.
- Solo lock for code is `brain-ebay-pulse/index.ts`. Orders JS edits are this plan's UI files. Do not edit pulse beside plan 26 or 27.
- Reserved migration prefix `20270212`. Files: `20270212_v_order_summary_estimated_null.sql`, `20270212b_v_brain_order_profit_parts.sql`, `20270212c_v_brain_gate_tracker.sql`. Phase 1 confirms no file and no other plan already uses `20270212`. Do not take `20270211` or plan 26's `20270213`.
- Settled eBay profit is `finance_status` `complete` or `estimated_no_ad_fee`. `estimated` stays null and must not fall through to `v_order_financials`.
- Do not push Orders JS to main.

## How to execute

1. Wait until plan **05** is `Done` and `_shared/brainLog.ts` exists. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 25-profit-sot-audit"`. Smojo verifies 05 is `Done` and no conflicting `brain-ebay-pulse` plan (26 or 27) is `Active`, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** on`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/profit-sot-audit phase N` (one phase per chat).
4. Gated phases 12-14 run under **Auto-run-gated:** on — owner standing go 2026-12-07. Smojo uses the local CLI in that PROMPTS block. No marketplace write, no spend, no customer email or push, and no push to main.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated. The close mark-phase call has no `-Chain`.

## ENDGAME notes

The map's gate for 25 is "apply + deploy". This README also gates the live sample and the drift bell (live evidence is gated). The phase-count paragraph in ENDGAME still stops at plan 24. This plan does not edit ENDGAME. Plan 24 is not the final close (plan 40 is).

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#25-profit-sot-audit`](../INSPIRATION.md#25-profit-sot-audit). Sources: [`../inspiration/`](../inspiration/).
