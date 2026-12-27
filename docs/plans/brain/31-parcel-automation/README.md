# KK Brain — parcel automation

**Goal:** After a parcel import is ordered and approved, store inbound tracking, estimate door time from history (7-day baseline), flag late and delivered-but-not-received parcels automatically, and give a phone receive checklist before the existing receive-stock action. Never places a supplier order and never changes stock or channel quantities.

**Done when:** `brain_parcel_tracking` and `brain_parcel_receipts` exist with admin-only read; views expose door time, late parcels, receive gap and inbound units; pulse modes save tracking and receipts and run a daily late scan; the phone checklist page saves tracking and counts and keeps Receive disabled until a receipt exists; late and not-received bells are written once per parcel per day; no stock, channel quantity or supplier order changed; live proof is in `EVIDENCE.md`; every PHASES row is Done.

**Status:** Done (2026-12-14)

**Auto-chain:** off

**Gated phases:** 5, 6

**Auto-run-gated:** on

**Owner approval:** Justin, 2026-12-13 11:21 PM ET (t182u): do the next 5 plans (42, 45, 31, 50, 39) the same way as 47/49/54, using as little usage as possible while still delivering a solid outcome; auto-approve everything including migrations, gated phases and cap raises; ask nothing. Receiving stock into inventory is not done by this plan; the existing admin Receive action stays a person's tap. It does not lift DO-NOT-LIST, site-only backorder, the frozen coin listings, no customer email or push, or no spend.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · restock [`../13-restock-parcel/README.md`](../13-restock-parcel/README.md) · listing after receive [`../52-listing-create-after-receive/README.md`](../52-listing-create-after-receive/README.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Audit 2026-12-14 (what changed and why)

Phases went from **16 to 6**. The uncommitted 2026-12-13 edits to this plan's docs were backed up first and kept as the base.

| Finding | Change |
|---|---|
| 16 phases, with separate jobs for the Baestao note, tables, views, ETA module, checklist module, fixtures, contract, pulse modes, page, bell link, runbook and close. | Merged into 6: promote and findings; schema, views and SQL checks; pure ETA and checklist rules; pulse modes, phone page, bell link and runbook; apply, deploy and live evidence; push and close. Offline proofs are folded into each phase's exit. |
| Late scan was on-demand only, so late parcels were never flagged unless someone ran it. | Add one daily cron `brain-parcel-inbound-daily` (7:30 AM ET) with `x-cron-secret`. It only writes bells. |
| Receive gap and listing after receive. | Plan 52 already queues listing creation from the DB trigger on `inventory_received_at`; this plan does not touch it. |
| Baestao phases. | Baestao stays parked; the risk note is one paragraph in the runbook, not a phase. |
| Receive on the phone page. | Kept as a person's tap, enabled only after a checklist receipt exists. No worker calls `receive_parcel_import_inventory`. |

## Locked decisions (audited 2026-12-14)

| Topic | Decision |
|---|---|
| Depends | Plan 13 Done. `_shared/brainLog.ts` exists. |
| Tracking | Manual only, one row per `parcel_import_id`. Tracking number, shipper, `shipped_at`, `arrived_at`, status (`label_created`, `in_transit`, `delivered`, `exception`, `unknown`). Writes only through pulse mode `parcel_tracking_save`. |
| Door time | `shipped_at` + median door days per shipper when at least 3 delivered rows exist, else + 7 days. |
| Late | Status `label_created` or `in_transit` and now past `expected_door_at`. Theme `parcel_late`, one bell per parcel per Eastern day. Query error writes zero bells. |
| Arrived, not received | `v_brain_parcel_receive_gap`: delivered and `inventory_received_at` null; columns `parcel_import_id`, `parcel_id`, `approved_at`, `delivered_at`, `inventory_received_at` (plan 30 contract). Theme `parcel_not_received` stays plan 30's. |
| Inbound units | `v_brain_sku_inbound`: unreceived units on approved imports with ETA. Read only. |
| Checklist | `brain_parcel_receipts`: counts by `parcel_import_items.id`, damage note, actual weight, charged grams `COALESCE(actual_charged_weight_grams, xls_charged_weight_grams)`, delta. Saved through `parcel_receipt_save`. Never changes stock. |
| Receive | Existing admin RPC only, by a person's tap, after a receipt exists. This plan never receives. |
| Cron | `brain-parcel-inbound-daily`, `30 11,12 * * *` with the ET 7:30 hour check, body `{"mode":"parcel_inbound"}`, `x-cron-secret` placeholder, timeout 60000. |
| Health | Failed scan writes one health decision per Eastern day, dedupe `parcel-inbound-fail:<date>`. |
| Idempotency | Tracking upsert by import id; receipts append with a dedupe per import per day; bells deduped per parcel per day. |
| Migration | Prefix `20270218` (`20270218` and `20270218b`); phase 1 confirms free. |
| Function cap | Add no Edge function. Modes live on `brain-ebay-pulse`. Avoid `adminNav.js` and `brainPulseSensors.ts` unless unavoidable. |

## Constraints

- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. No `node:*` under `supabase/functions`. Never print secrets. Back up before editing uncommitted files; never delete them.
- No stock, channel quantity or supplier order writes. Do not touch plan 20 files, plan 52 trigger, crons 96, 97, 111, 113–119, `products.html` or `listingDraft.js`.

## How to execute

Auto-chain and auto-run-gated are on. Slug `Do KK brain/parcel-automation phase N`, one phase per job. Phase 6 pushes only named files from a temp worktree off `origin/main`, no force, then closes the plan.

## Phase 1 findings

Run 2026-12-14 (phase 1, read-only): plan 13 Done; plan 52 Done. Migration prefix `20270218*` free. No `brain_parcel_*` tables exist yet. `parcel_imports`: 6 approved, 4 of them received. Only plan 20 is Active elsewhere and does not list these files. Uncommitted edits to this plan's README, PHASES and PROMPTS existed and were backed up to `%TEMP%\kk-backup-plan31-*` before rewrite.
## Amendment, plan 73 (2026-12-27)

Incoming parcels store tracking on `brain_incoming_parcels`. When an import is linked, tracking is mirrored to plan 31 `brain_parcel_tracking` through `parcel_tracking_save`. See [`73-crew-parcel-draft-and-incoming`](../73-crew-parcel-draft-and-incoming/README.md) and [`docs/ops/parcel-incoming.md`](../../../ops/parcel-incoming.md).
