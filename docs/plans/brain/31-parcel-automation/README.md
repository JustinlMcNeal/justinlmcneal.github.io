# KK Brain — parcel automation

**Goal:** Store inbound tracking Justin types in, estimate door time from history (7-day baseline), flag late parcels, and give him a phone checklist before the existing receive-stock action. Baestao automation stays parked unless he writes an approval.

**Done when:** `brain_parcel_tracking` and `brain_parcel_receipts` exist with admin-only read; views expose door time, late parcels, and inbound units; one manual tracking row or an explicit "no number yet" note is in `EVIDENCE.md`; one checklist row is saved without calling `receive_parcel_import_inventory` unless Justin says to receive; `BAESTAO-EVAL.md` says parked unless the README contains the approval sentence; no supplier order was placed.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 12, 13, 14
**Auto-run-gated:** off

Phase 12 pushes the checklist page to main. Receiving stock and Baestao stay owner go.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../13-restock-parcel/`](../13-restock-parcel/) · [`../01-foundation/FUTURE.md`](../01-foundation/FUTURE.md) · [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md)

## Why

`parcel_imports` already stores Baestao XLS weights and fees (`xls_parcel_weight_grams`, `xls_charged_weight_grams`, and the actual overrides) and a status of draft, needs_review, ready_to_approve, approved, voided, or error. `receive_parcel_import_inventory` stamps `inventory_received_at`. Nothing stores a tracking number or a shipper. `parcelPlanMath.js` fits freight from past parcels (`fitShippingModel`, fallback ¥300 + ¥55/kg and 1.25x). FUTURE.md parks a Baestao MCP until the parcel generator exists and says door time is about 7 days. Plan 13 is that generator. This plan adds the inbound clock and the receive checklist. It still does not order.

## Not this plan

- Building the order-list proposal (plan 13). This plan only publishes a view plan 13 can read.
- Raising eBay qty (plan 30).
- Scraping a carrier site or logging into Baestao.
- A new edge function. A mode on `brain-ebay-pulse` inserts the late bell.
- Editing `parcelPlanMath.js`. Receipt deltas sit in a table the planner can read later.
- Calling `receive_parcel_import_inventory` from a worker. The existing admin RPC stays the stock write. The checklist is a gate in front of that button.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plan 13 Done. Phase 1 stops if it is not Done. |
| Tracking | Manual only. Columns: tracking number, shipper, shipped_at, status (`label_created`, `in_transit`, `delivered`, `exception`, `unknown`), source `manual`. |
| Door time | Median of `arrived_at - shipped_at` per shipper when that shipper has at least 3 delivered rows. Otherwise 7 days. |
| Late | Status is `label_created` or `in_transit`, and now is after `expected_door_at`. Bell theme `parcel_late`. Light. |
| Arrived, not received | View `v_brain_parcel_receive_gap`: tracking status `delivered` and the import's `inventory_received_at` is null. Plan 30 reads this when it exists. |
| Inbound lead | View `v_brain_sku_inbound`: units on approved imports not yet received, ETA from tracking or `approved_at` plus 7 days. Plan 13 and plan 06 read it. This plan does not edit their code. |
| Checklist | Count versus `parcel_import_items` quantity, a damage note, and actual weight versus `xls_charged_weight_grams`. Saving a `brain_parcel_receipts` row does not change stock. |
| Receive | The phone page shows the existing receive action only after a receipt row exists. Smoke does not tap it unless Justin writes "receive this parcel" in the go. |
| Baestao | Phase 2 writes the ban note. Phase 14 builds nothing unless this README contains the exact line `Owner approves Baestao read-only MCP`. Read-only means no order and no login automation. No scrape. |
| Phone | Checklist and late list on `pages/admin/parcel-receive.html`. Large count and damage fields. Bell theme `parcel_late`. |
| Decision log | A late bell and a saved checklist write a decision `lever` `parcel_inbound`, status `proposed`. |
| RLS | New tables copy `20261117_brain_act_log.sql`. Authenticated SELECT only. |
| Usage | Late scan is light. Baestao, if ever approved, is its own budget, not the Super pool. |
| Function cap | No new function. |

## Constraints

- Do not add a `received` value to `parcel_imports.status`. Receipt is `inventory_received_at` plus the new checklist table.
- `raw_footer` may contain PII. Do not copy it into bell payloads.
- Admin JS goes live on push. Only phase 12 pushes the checklist page and the bell link.
- Evidence records parcel ids and day counts, never a Baestao password or a service key.
- Weight math for proposals stays in plan 13. This plan stores the charged-versus-actual delta so Parcel Planner can use it later.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Who types tracking numbers? | Justin, on the phone page. No carrier API and no scrape. |
| What is "late"? | Past expected door. Expected door is the shipper median, else shipped_at plus 7 days. |
| Build a Baestao MCP? | No. Park it. Build only after the README contains `Owner approves Baestao read-only MCP`, and then read-only with no order. |
| May the smoke receive stock? | No. Save the checklist only, unless the go message says `receive this parcel`. |

## Shared files

Edits `supabase/functions/brain-ebay-pulse/index.ts` (phase 9, solo) and `js/shared/adminNav.js` (phase 11, solo). Does not edit `brainPulseSensors.ts`, `parcelPlanMath.js`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   phases 5 and 6 (both F, different modules) after the views and tables they need
NOT:  solo beside anything; this plan beside another editor of brain-ebay-pulse or adminNav.js
```

Up to 3 chats.

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/31-parcel-automation-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270218`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- Do not call `receive_parcel_import_inventory` unless the owner says receive this parcel in that chat.
- Baestao stays parked unless the README contains the exact line `Owner approves Baestao read-only MCP`. Even then, write a scope list only. No client, no login, no order.
- Theme `parcel_late` goes on `PulseItem["theme"]` and `THEME_LEVERS` and on `BELL_THEME_PAGES` in the same adminNav edit.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/parcel-automation`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## Phase 1 findings

Filled by phase 1. Empty until then.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#31-parcel-automation`](../INSPIRATION.md#31-parcel-automation). Sources: [`../inspiration/`](../inspiration/).
