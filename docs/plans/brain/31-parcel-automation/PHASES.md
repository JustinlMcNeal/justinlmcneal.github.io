# KK Brain parcel automation — phases

**One phase per job.** Auto-chain is off until this plan is promoted. Gated phases 12, 13, and 14 are run by Auto with Justin's go. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Workers write docs, code, and SQL files only. They never apply, deploy, order, or call a carrier.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Mark this plan Active only if plan 13 is Done. Read parcel_imports columns and status check, inventory_received_at, parcel_import_items quantity and item_weight_grams, receive_parcel_import_inventory, and parcelPlanMath fitShippingModel. Search migrations for a tracking number column. Write Phase 1 findings. Count `[functions.*]`. On promote set Auto-chain on and leave Auto-run-gated unchanged. | Findings state that tracking is absent unless a column was found, and name the receive RPC; indexes Active; phase 1 Done | Add a column; call Baestao or a carrier; apply SQL |
| 2 | Baestao risk note | Not started | 1 | P | Write BAESTAO-RISK.md. Ban risk first: no scrape, no login bot, no order. Quote FUTURE.md that the MCP stays parked until a written approval. List a read-only scope (weights and tracking the owner already has) and say phase 14 builds nothing without the approval sentence. | The file exists and forbids scrape and order; phase 2 Done | Fetch Baestao; create an MCP config; spend |
| 3 | Tracking and receipt tables | Not started | 1 | D | Add one migration: brain_parcel_tracking (parcel_import_id, tracking_number, shipper, shipped_at, arrived_at, status check, source default manual, expected_door_at) and brain_parcel_receipts (parcel_import_id, counts jsonb, damage_note, weight_actual_grams, charged_grams, delta_grams). RLS copied from 20261117_brain_act_log.sql. Authenticated SELECT only. | File exists; RLS matches; status check lists the five values; phase 3 Done | Apply it; add a received status on parcel_imports; call a carrier |
| 4 | Door-time and late views | Not started | 3 | D | Add one migration with v_brain_parcel_door_time (median days by shipper, 7 when fewer than 3), v_brain_parcel_late, v_brain_parcel_receive_gap (delivered and inventory_received_at null), and v_brain_sku_inbound (units not yet received, ETA). Revoke anon/public. Grant authenticated SELECT. | File exists; the late view uses expected door; phase 4 Done | Apply it; edit parcelPlanMath.js |
| 5 | ETA module | Not started | 4 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/brainParcelEta.ts. Pure: median when sample size is at least 3, else 7; late when status is label_created or in_transit and now is past expected door. No network. | File exists; node scripts/brain/31-parcel-automation-p5-selftest.mjs exits 0; phase 5 Done | Call a carrier; edit brain-ebay-pulse |
| 6 | Receive checklist module | Not started | 3 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/brainParcelReceive.ts. Compare counted qty to parcel_import_items quantity, store a damage note, and subtract xls_charged_weight_grams from the weighed grams. Return a receipt payload. Do not call receive_parcel_import_inventory. | File exists; node scripts/brain/31-parcel-automation-p6-selftest.mjs exits 0; phase 6 Done | Receive stock; edit the receive RPC; order anything |
| 7 | Module fixtures | Not started | 5, 6 | F | Pure module or source-scan self-test (no Deno, no node: import). Node self-test (no Deno): fewer than 3 samples returns 7 days, a past expected door is late, a count shortfall is flagged, the module never includes a receive RPC call. | node scripts/brain/31-parcel-automation-p7-selftest.mjs exits 0; phase 7 Done | Call a carrier; deploy |
| 8 | Inbound contract | Not started | 4 | X | Write INBOUND-CONTRACT.md. Plan 13 reads v_brain_sku_inbound for hero-stockout lead. Plan 06 may read the same view for days of cover. Plan 30 reads v_brain_parcel_receive_gap. This plan does not edit those plans' code. Charged-versus-actual delta is on brain_parcel_receipts for Parcel Planner later. | The contract names the three views and the three readers; phase 8 Done | Edit parcelProposal.ts or brainPulseSensors.ts |
| 9 | Pulse late and inbound mode | Not started | 5, 6, 8 | solo | Pure module or source-scan self-test (no Deno, no node: import). Add modes parcel_inbound and parcel_receipt_save on brain-ebay-pulse (admin JWT or x-cron-secret). Inbound is light and inserts theme parcel_late, deduped per parcel per day. Save writes one brain_parcel_receipts row from the checklist module and does not call receive_parcel_import_inventory. Write a decision lever parcel_inbound when brainLog.ts exists. If it does not, stop Blocked on plan 05. | Both modes exist; node scripts/brain/31-parcel-automation-p9-selftest.mjs exits 0; save path has no receive call; phase 9 Done | Deploy; call a carrier; add a function; receive stock |
| 10 | Phone checklist page | Not started | 9 | U | Add pages/admin/parcel-receive.html and js/admin/brainParcelReceive.js. Fields: tracking number, shipper, counted qty, damage note, weighed grams. Save posts mode parcel_receipt_save. Show the existing receive action only as a disabled control until a receipt id is returned. Large fields. Do not call the receive RPC from this script. | node --check passes; the page has count, damage, and weight; it does not call the receive RPC; phase 10 Done | Push to main; receive stock; edit adminNav.js |
| 11 | Bell deep link | Not started | 10 | solo | In adminNav.js only, theme parcel_late links to /pages/admin/parcel-receive.html. Do not change stock_sync. | The theme exists and stock_sync is unchanged; phase 11 Done | Push to main; send push |
| 12 | Apply, deploy, and push (gated) | Not started | 7, 9, 10, 11 | solo | Auto, owner go: confirm no new function, apply both migrations, deploy brain-ebay-pulse, push only the checklist page, its script, and the parcel_late nav link. Record 401 and an unchanged function count. | Applied; deployed; pushed; count unchanged; phase 12 Done | Insert a tracking number yet; call Baestao; receive stock |
| 13 | Live tracking and checklist evidence (gated) | Not started | 12 | solo | Auto, owner go: Justin types one tracking number, or the evidence says he has none. Save one checklist on a parcel he names. Do not call receive_parcel_import_inventory unless his go says receive this parcel. Query the late view and record the row count. Write EVIDENCE.md. | Evidence has the tracking note, one receipt id or a stated skip, and the late-view count; phase 13 Done | Scrape a carrier; place an order; invent a tracking number |
| 14 | Baestao build or park (gated) | Not started | 2, 13 | solo | Auto, owner go: if the README does not contain the exact line Owner approves Baestao read-only MCP, write BAESTAO-EVAL.md as parked and create no config. If that line is present, write a read-only scope list only. No login, no scrape, no order. | BAESTAO-EVAL.md exists and either says parked or lists a read-only scope with no client code; phase 14 Done | Fetch Baestao; store a password; place an order |
| 15 | Ops runbook | Not started | 13, 14 | X | Write RUNBOOK.md: type a tracking number, how late is decided, checklist then the existing receive button, where the inbound view feeds plans 13 and 06, Baestao parked. Link EVIDENCE.md and BAESTAO-EVAL.md. | Runbook exists and links the evidence; phase 15 Done | Deploy; receive stock |
| 16 | Indexes + plan close (solo) | Not started | 15 | solo | Confirm every earlier row is Done. Set Status Done (date) in this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four statuses are Done (date); phase 16 Done | Mark Done with an open gated phase; start another plan |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 5 ETA module | Phase 6 checklist module | (wait) |

Phase 8 is X, so it runs after that pair, not beside it.

**Solo:** 1, 9, 11, 12, 13, 14, 16

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
