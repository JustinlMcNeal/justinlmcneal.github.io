# KK Brain — parcel automation

**Goal:** Store inbound tracking Justin types in, estimate door time from history (7-day baseline), flag late parcels, and give him a phone checklist before the existing receive-stock action. Baestao automation stays parked unless he writes an approval.

**Done when:** `brain_parcel_tracking` and `brain_parcel_receipts` exist with admin-only read; views expose door time, late parcels, and inbound units; one manual tracking row or an explicit "no number yet" note is in `EVIDENCE.md`; one checklist row is saved without calling `receive_parcel_import_inventory` unless Justin says to receive; `BAESTAO-EVAL.md` says parked unless the README contains the approval sentence; no supplier order was placed.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 12, 13, 14

Gated phases apply SQL, deploy, push admin JS, write a live tracking or checklist row, or touch Baestao. Workers write files only. Auto runs 12-14 with Justin's go.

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

## How to execute

1. Leave Auto-chain off until Justin promotes the plan.
2. `Do KK brain/parcel-automation phase N` — one phase per chat.
3. Mark a PHASES row Done only when its Exit is true.
4. Phases 12, 13, and 14 wait for Justin's go and are run by Auto.
5. Phase 1 writes "Phase 1 findings" here, including whether any tracking-like key already hides in `raw_footer`. Do not promote that key into a column without naming it.
6. The close phase sets Status Done (date) here, in `docs/plans/README.md`, in `docs/plans/brain/README.md`, and on the roadmap row.

## Phase 1 findings

Filled by phase 1. Empty until then.
