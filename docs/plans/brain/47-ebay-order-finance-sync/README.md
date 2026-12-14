# KK Brain — eBay order and finance sync

> **Reconstructed 2026-12-13 (phase 8).** The original README was accidentally deleted during the phase 8 push (it was untracked, so git had no copy). This version is rebuilt from PHASES, PROMPTS, EVIDENCE and the lines read earlier that run. The phase 1 findings section (function count, cron schedules, import lag, finance link and label counts) was lost; the measured before/after numbers that matter are in [`EVIDENCE.md`](EVIDENCE.md) (phase 7 check SQL compares against phase 1).

**Goal:** Keep eBay order and finance sync separate, run finance after orders, and settle labels and later order changes. New eBay sales import within about 5–7 minutes (5-minute poll) instead of up to 2 hours, so plan 48's quantity sync sees them fast.

**Done when:** Orders poll every 5 minutes with a lock and a run row; the 2-hour run reconciles 3 days plus older open orders; finance runs after a successful order sync and daily as a 90-day catch-up; existing shipments keep `label_cost_cents`; tracking refreshes; finance sessions relink; live proof in `EVIDENCE.md`; every PHASES row is Done.

**Status:** Done (2026-12-13)

**Auto-chain:** off

**Gated phases:** 6, 7, 8

**Auto-run-gated:** on

**Owner approval:** Justin, 2026-12-13 8:02 PM ET (t179u): "Do plan 47 the same way." Same as plans 48 and 52: audit and optimize for automation, efficiency, longevity, sales and profit; auto-approve everything including migrations, gated phases and raising caps or limits as needed; ask nothing. It does not lift DO-NOT-LIST, site-only backorder, no customer email or push, or no spend.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`EVIDENCE.md`](EVIDENCE.md) · runbook [`../../../ops/ebay-order-finance-sync.md`](../../../ops/ebay-order-finance-sync.md) · qty sync [`../48-sale-channel-qty-sync/README.md`](../48-sale-channel-qty-sync/README.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Locked decisions

| Topic | Decision |
|---|---|
| Poll | `mode: "poll"`: orders created or modified in the last 6 hours, merged by orderId, cron secret auth, cron `ebay-sync-orders-poll-every-5m` at `2-57/5 * * * *`, timeout 120000. |
| Full run | Cron 96 `0 */2 * * *`, `days_back` 3, plus up to 25 older open or untracked orders; manual button runs 30 days. |
| Locks and runs | `ebay_sync_locks` (10-minute stale takeover; 409 when held) and `ebay_sync_runs` (admin SELECT, service role ALL, anon revoked). |
| Finance | `ebay-sync-finances` runs after a successful order sync (trigger `after_orders`, 30 days), after a poll that changed an order when finance is older than 30 minutes, and daily at `20 6 * * *` (90-day catch-up). A finance failure never fails the order response. |
| Existing orders | Refresh fulfillment status, tracking, carrier, service, `shipped_at` when eBay returns them. Never write `label_cost_cents` on an existing shipment. Insert a missing line only if absent. Keep cancel, refund, sale-hold release and variant repair. Cancels and refunds release holds so plan 48 and the drift scan restore quantity. |
| Label known | Label is known when cost > 0, or cost is 0/null and `label_status` is not `shipped` or `label_purchased`. Shipped or label-purchased with cost 0/null is unknown and `finance_status` is `partial` when a SALE exists. Settled profit stays SALE minus per-order ad charges minus CPI minus label cost. |
| Webhook | `ebay-webhook` inserts a shipment only when absent, so an existing shipment keeps its label cost. |
| Auth | Plan 09 strict service-key check kept; full and poll order runs and finance also accept the cron secret (phase 7 fix). |
| Depends | Plans 05, 09, 25 Done; plan 48 Done. |

Auto-chain was on during the run and is now off. Slug `Do KK brain/ebay-order-finance-sync phase N`, one phase per job. Phase 8 pushed only named files from a temp worktree off `origin/main`, no force, then closed the plan.
