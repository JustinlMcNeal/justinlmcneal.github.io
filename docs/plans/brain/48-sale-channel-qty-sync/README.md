# KK Brain — sale channel qty sync

**Goal:** Keep every channel's quantity equal to current sellable stock, automatically: a sale lowers the other channels within minutes (oversell protection first), a cancel or restock raises them within caps, drift is found and fixed on a schedule, and nothing waits on a Confirm tap.

**Done when:** Each push reads current sellable quantity at send time and skips a listing that already matches; one variant has at most one processing job and superseded pending jobs collapse; lowers (and zero-stock) run before raises and are never capped; raises obey do-not-list, site-only backorder, the kill switch and a daily raise cap; a failed eBay write retries and a paused Amazon dry run no longer leaves an otherwise successful push `partial`; a processing job stuck 15 minutes returns to pending; a dead job or an old pending job writes one health note per Eastern day; a drift scan enqueues fixes for eBay quantity that disagrees with sellable stock; the worker runs every 2 minutes; live proofs sit in `EVIDENCE.md`; every PHASES row is Done.

**Status:** Done (2026-12-13)

**Auto-chain:** off

**Gated phases:** 6, 7, 8

**Auto-run-gated:** on

**Owner approval:** Justin, 2026-12-13 4:31 PM ET (t176u): "optimize and audit the plan ... prioritize automation, efficiency, longevity, more sales more profit. I give permission to auto approve everything ... auto increase any limits if needed. auto approve migration, approve approve everything." This covers phases 6, 7 and 8 (SQL apply, function deploy, cron changes, live eBay quantity writes, scoped push to `main`) and raising the caps this plan names. It does not lift DO-NOT-LIST, the site-only backorder rule, no customer email or push, or no spend.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · sale sync [`../../../pages/admin/inventory/implementation/061_sale_triggered_channel_sync_plan.md`](../../../pages/admin/inventory/implementation/061_sale_triggered_channel_sync_plan.md) · quantity lower [`../04-safe-acts/README.md`](../04-safe-acts/README.md) · quantity raise [`../30-restock-raise-acts/README.md`](../30-restock-raise-acts/README.md) · order sync [`../47-ebay-order-finance-sync/README.md`](../47-ebay-order-finance-sync/README.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Audit 2026-12-13 (what changed and why)

Phases went from **16 to 8**. Why, against the code and live data after plans 28, 29 and 30:

| Finding | Change |
|---|---|
| Live eBay quantity patch is on (`EBAY_ENABLE_LIVE_QUANTITY_PATCH`); every `partial` job is eBay `success` plus Amazon `dry_run` (`AMAZON_ENABLE_LIVE_PATCH` off). The plan treated `partial` as a mixed failure. | Amazon gate-off dry run counts as skipped, so those jobs become `succeeded`. `partial` is kept only for success plus a manual-review target. |
| Worker pushes the queued `available_qty` from hold time (stale after a receive or a second sale). | Read current sellable at send time (unchanged from the old plan). |
| Worker cron runs every 10 minutes, so an oversell window is up to 10 minutes plus the order import. | Worker every 2 minutes (cheap when empty). Lowers and zero-stock claim first. Superseded pending jobs for a variant collapse into one push. |
| Nothing found drift (31 jobs ended `partial`, 3 eBay rows above sellable and 2 below right now). | New drift scan (SQL function plus pg_cron, no new Edge function) enqueues lowers first, then capped raises. |
| Plan 30 made raises Confirm-only through `brain-safe-act`. Justin now wants raises automated. | Sale sync auto-raises through the same worker, never touches `brain-safe-act`, and obeys do-not-list, site-only backorder, `acts_enabled` and a new `daily_caps.sale_sync_raise` (seeded 50, auto-raised as needed). Plan 30's Confirm raise stays for owner-initiated raises. |
| 16 phases (separate SQL scripts, pure rules, 3 worker edits, 4 cron files, catalog, runbook, offline proof, 4 gated phases, close) mostly touched the same few files in series. | Merged to 8: promote, schema+SQL checks, pure core, worker+targets, cron+catalog+runbook, apply+deploy+schedule, live proof, push+close. Offline proof now lives in each phase's Exit. |
| Retry, idempotency, observability were thin. | Per-job idempotency key kept; a failed target retries with backoff; dead or stale-pending jobs write one health note per Eastern day; admin-only health view; summary counts every status. |

**Plan 47 overlap:** 47 owns `ebay-sync-orders`, `ebay-sync-finances`, `ebay-webhook` and their crons (migration prefixes `20270227`–`20270230`, `20270232`). 48 does not need them. The only coupling is latency: an eBay sale reaches the queue when 47's order import runs, and that cadence stays 47's. Folded into 48 from 47: nothing from its code. 48 adds a 2-minute worker and a drift scan so the other channels still converge without waiting on the 2-hour order import. Phase 1 re-checks that 47 has not added edits to the sale sync files.

**Other Active plans:** plan 20 is Active but waiting on owner and touches none of this plan's files. Plan 28 (phases 15, 16 are docs) edits `brain-safe-act` only. This plan adds no Edge function and does not edit `adminNav.js`, `brain-ebay-pulse`, `brainPulseSensors.ts`, or `brain-safe-act`.

## Why

Sale channel qty sync copies sellable quantity to eBay and Amazon after a sale or a cancel. Today it pushes the quantity saved at hold time, treats a paused Amazon as `partial`, only runs every 10 minutes, and cannot see drift. A restock raise needs plan 30's Confirm. The result is oversell exposure after a sale and lost sales when a listing sits below stock.

## Locked decisions (audited 2026-12-13)

| Topic | Decision |
|---|---|
| Role | Automatic quantity sync, no Confirm. Triggers: sale hold, cancel release, drift scan. Sets eBay (and Amazon when its gate is on) to current sellable stock. Never writes on-hand stock. |
| Current quantity | At push time read `available_qty_nonneg` from `v_inventory_channel_sync_candidates`, else `GREATEST(get_channel_sync_available_qty(variant_id), 0)` (covers virtual bundles). Push that. Keep the queued `available_qty` as the enqueue record; store both, plus `direction` (`lower`, `raise`, `match`), on `last_result`. A failed read fails the job and retries. |
| Product id | Null job `product_id`: read `product_variants.product_id` before the do-not-list check; a failed read fails and retries. |
| Order of work | `claim_inventory_sale_sync_jobs` claims at most one job per variant, skips a variant with a `processing` job, orders by oversell risk first (queued qty 0, then lowest queued qty), then `available_at`, `created_at`. It marks other `pending` jobs for a claimed variant `skipped` with `last_error` `superseded` because the claimed push reads current stock. Keep `FOR UPDATE SKIP LOCKED`, the 1 to 50 clamp, service-role execute only. Inside one worker batch, send lowers and zero-stock jobs before raises. |
| Lower | Never capped, never gated by a flag or `acts_enabled` (oversell protection). Respects do-not-list skip only to the extent the listing is not ours to touch. |
| Raise | Allowed only when the product is not `ebay_do_not_list`, not `site_only_backorder`, the eBay listing is active, `brain_settings.acts_enabled` is true, and today's raise count is under `daily_caps.sale_sync_raise` (seed 50). Over the cap or killed: the job ends `skipped` with hint `raise_deferred`, and the drift scan retries next day. Raise is never above current sellable. Ended listings are never relisted here. |
| Already matched | eBay cache already at target counts as success; a variation-child already-matched skip counts as success; Amazon at target with live patching on skips the write and counts success. |
| Status | Any `failed` target makes the job `failed` (retry, then dead). Amazon `dry_run` with `sale_sync_gate_off`, and Amazon `skipped` with `sale_sync_amazon_auth_paused`, count as skipped. eBay success plus that skip is `succeeded`. `partial` only for one success plus one manual-review target. |
| Retry | Backoff 30, 60, 120, 300, 600 seconds; `dead` at `max_attempts`. Idempotency: the job's `push_idempotency_key` stays the unit; a retried push re-reads stock, so it cannot overwrite a newer number. |
| Stuck jobs | At each worker run, `processing` older than 15 minutes returns to `pending`, lock cleared. |
| Drift scan | SQL function `enqueue_sale_sync_drift_jobs(p_max)`: for variants where the active eBay cache quantity differs from `available_qty_nonneg`, skip variants with a pending or processing job, skip do-not-list and site-only backorder, enqueue lowers first, then raises limited to the remaining raise cap. Source `kk`, order id `drift:<eastern_date>`, line id the variant id, key `drift:<variant>:<eastern_date>:<hour>`. Runs every 15 minutes by pg_cron. |
| Health | One proposed health decision and one `health` action bell per Eastern day, dedupe `sale-channel-sync-dead:<date>` for a dead job and `sale-channel-sync-stale:<date>` when a pending job is older than 30 minutes; a later event updates the count. Through `_shared/brainLog.ts`. No buyer names. A failed note write never changes a job result. Admin-only view `v_sale_channel_sync_health` for counts. |
| Cron | Worker `process-sale-channel-sync-queue` at `*/2 * * * *` as job `process-sale-channel-sync-queue-every-2m` (the old `-every-10m` job is unscheduled), body `{"limit": 25, "preview": false, "workerId": "pg_cron_sale_sync"}`, `timeout_milliseconds` 120000 in the setup SQL, schedule script, `restore-pg-cron-jobs.mjs`, and `recover-after-pool-exhaustion.mjs`. Drift scan job `sale-channel-sync-drift-every-15m` at `*/15 * * * *` calls the SQL function directly. |
| Preview | Worker default stays preview unless the body sets `preview` false. Auth stays cron secret or admin; unauthenticated stays 401. |
| Amazon | Stays dry run (`AMAZON_ENABLE_LIVE_PATCH` off, mapping rows still `manual`). Not turned on here. The runbook documents the one-switch enable for later. |
| Function cap | Add no Edge function. |
| Migration | Prefix `20270233`. Phase 1 confirms no `supabase/migrations/20270233*` file. Do not take `20270227`–`20270230`, `20270232` (plan 47); `20270231` stays free for plan 46. |
| Depends | Plan 04 Done (it is). Plan 30 Done (it is; its Confirm raise stays). Plan 47 not required. |

## Not this plan

- Merging with `brain-safe-act` lower or raise acts (they stay as owner-initiated tools).
- Turning Amazon live quantity patching on.
- Writing on-hand stock; relisting an ended listing; a new Edge function.
- Customer email or push, spend, anything on a DO-NOT-LIST or site-only backorder SKU.

## Constraints

- SQL apply uses `node scripts/supabase/brain-exec-sql.mjs`. Never `supabase db push`.
- Migration file is written with a `NOT APPLIED` header, then applied in phase 6.
- Pure rules stay free of Deno, `node:`, and network imports. No `node:` imports in `supabase/functions`.
- Decision writes go through `_shared/brainLog.ts`. Do not delete `brain_decisions`.
- Views read by the admin page are gated with `is_admin()` or `service_role` (plan 30 RLS lesson).
- Do not print secrets or buyer names. Cron files keep the service-role placeholder.

## How to execute

Auto-chain and auto-run-gated are on. Chat slug `Do KK brain/sale-channel-qty-sync phase N`; one phase per job. Phase 8 pushes only the files named in its block from a temp worktree off `origin/main`, no force, and closes the plan (all four statuses Done, Auto-chain off).

## Phase 1 findings

Recorded 2026-12-13 (phase 1), read-only:

- Plan 04 Done (2026-12-07), plan 30 Done (2026-12-13). Required sale sync files and `brainLog.ts` exist. No uncommitted or recent edits to the sale sync files; plan 47 PHASES do not name them.
- Deployed Edge function count: 98 (this plan adds none). `supabase/migrations/20270233*` is free.
- Cron `process-sale-channel-sync-queue-every-10m` (job 105): `*/10 * * * *`, active, command has no `timeout_milliseconds`.
- Queue counts: pending 0, processing 0, succeeded 21, dry_run 5, skipped 35, partial 33, dead 1 (95 total, 9 in the last 14 days; last job 2026-12-10).
- Secrets present by name: `SALE_CHANNEL_SYNC_ENABLED`, `EBAY_ENABLE_LIVE_QUANTITY_PATCH`, `AMAZON_ENABLE_LIVE_PATCH` (values not read). Live evidence: every recent `partial` is eBay `success` plus Amazon `dry_run` (`sale_sync_gate_off`), so eBay live patch is on and Amazon is off.
- Queued quantity equals pushed quantity in recent jobs (the worker pushes the hold-time number).
- Drift now (`v_inventory_channel_sync_candidates`): 73 rows with an eBay quantity, 3 above sellable (oversell risk) and 2 below.
- Only Active plans besides 48: 20 (waiting on owner; no shared files). Plan 28 phases 15 and 16 edit docs only. No plan touches `adminNav.js`, `brain-ebay-pulse`, `brainPulseSensors.ts` or `brain-safe-act` for this work.