# eBay order and finance sync (runbook)

Plan: [`docs/plans/brain/47-ebay-order-finance-sync`](../plans/brain/47-ebay-order-finance-sync/README.md). Owner: Smojo, Pulse/Analytics (shared shop sync).

## Summary

New eBay orders land within about 5 to 7 minutes (light poll), so plan 48's quantity sync fires fast. The 2-hour run reconciles. Finance (`ebay-sync-finances`) is a separate job that runs after a successful order sync and once a day as a 90-day catch-up. Either job can fail without hurting the other.

## Current Status

- [x] [DONE] Phase 5 source: finance auth, lock, run log, session link, net label cost, follow-on finance, webhook label rule, settings buttons, cron files.
- [ ] [TODO] Phase 6: apply migration `20270232_ebay_order_finance_sync.sql`, deploy the three functions, schedule the poll cron and move cron 97.
- [ ] [TODO] Phase 7: live proof in `EVIDENCE.md`.

## Crons

| Job | Schedule (UTC) | Body | Timeout | File |
|---|---|---|---|---|
| `ebay-sync-orders-poll-every-5m` (new) | `2-57/5 * * * *` | `{"mode":"poll","trigger":"poll"}` (+ `x-cron-secret`) | 120000 ms | `supabase/SETUP_EBAY_ORDER_POLL_CRON.sql`, `scripts/supabase/schedule-ebay-order-poll-cron.mjs` |
| `ebay-sync-orders-every-2h` (96) | `0 */2 * * *` | `{"days_back": 3}` | 120000 ms | `supabase/SETUP_EBAY_SYNC_CRON.sql` |
| `ebay-sync-finances-daily` (97) | `20 6 * * *` | `{"days_back":90,"trigger":"catchup"}` | 120000 ms | `supabase/SETUP_EBAY_FINANCES_CRON.sql` |

- The poll is offset from the `*/2` plan 48 worker; cron 97 is off the 06:00 order-cron minute.
- Cron files keep `<SUPABASE_SERVICE_ROLE_KEY>` / `<CRON_SECRET>` placeholders. Never paste real values into a file or chat.
- Keep in sync: `scripts/supabase/restore-pg-cron-jobs.mjs` and `scripts/supabase/recover-after-pool-exhaustion.mjs` carry crons 96 and 97 with the same schedule, body and timeout.
- `ebay_sync_runs` rows are the proof a run finished (pg_net may stop waiting before the function ends).

## Poll vs full order sync

| | Poll (`mode: "poll"`) | Full (cron 96 / manual) |
|---|---|---|
| Window | Created or modified in the last 6 hours | Created or modified in `days_back` (clamp 1 to 90; `days_back` or `daysBack`) |
| Older open orders | No | Up to 25 `ebay_api_` orders, oldest first, pending / label purchased / shipped without tracking |
| Observation refresh | No | Yes |
| Auth | Cron secret, service role or admin | Service role or admin |
| Follow-on finance | Only when the poll changed at least 1 order and the last successful finance run is older than 30 minutes | Always after success |

Both modes use the same idempotent insert-or-update, sale hold (plan 48 enqueue), cancel and refund path. A full eBay refund before ship also releases the sale hold; on-hand is not increased. Partial refunds, shipped orders, and kept-item refunds leave the hold in place for a case-by-case decision.

## Follow-on finance

- After the order run row is finished and the orders lock released, `ebay-sync-orders` calls `ebay-sync-finances` with the service role, `days_back` 30, trigger `after_orders`, and waits (110 s client timeout).
- Never called when the order sync failed, returned 409, or eBay is disconnected.
- A finance failure never fails the order response. It shows in the order response and order run `counts.follow_on_finance` (`run`, `reason`, `status`, `ok`, `error`), and on the finance job's own run row.

## Finance job rules

- Auth: admin or service role (401 missing auth, 403 non-admin).
- Token: shared `getAccessToken`; the token row is re-read before any refresh and reused if more than 5 minutes remain.
- Session link: finance row goes on the order session when exactly one order matches `ebay_api_<orderId>` (preferred) or `ebay_<orderId>`; otherwise `ebay_api_<orderId>` (moved later by `relink_ebay_finance_sessions()`).
- Label cost: label order id is `orderId`, else `references` `ORDER_ID`. Net = `SHIPPING_LABEL` debits minus credits (not below 0). Written only when the shipment exists, has no `shippo_transaction_id`, and the value differs. Every label row is stored in `ebay_finance_transactions`.
- Monthly fee row (`expenses`, `Ref: ebay_api_selling_fees_<YYYY-MM>`): updated only when the recomputed total differs; never replaced by a smaller partial-window total.
- Upsert or API failure returns 500 `success: false`; written rows stay; the next run upserts again.
- `ebay-webhook` inserts a shipment only when absent, so an existing shipment keeps its `label_cost_cents`.

## Lock

- Table `ebay_sync_locks`, one row per job (`orders`, `finances`) via `acquire_ebay_sync_lock(job, owner)` / `release_ebay_sync_lock(job, owner)`.
- A second call returns 409 `sync_in_progress`. A lock older than 10 minutes may be taken over. Released in `finally`, including on failure.
- Poll and full order sync share `orders`, so they never overlap.

## Retries

eBay 429 or 5xx (and network errors): up to 3 tries total. Wait = `Retry-After` capped at 20 s, else 2 s then 5 s. Then the run fails and is logged.

## Run log

`ebay_sync_runs`: `job` (`orders` / `finances`), `trigger` (`cron`, `poll`, `manual`, `after_orders`, `catchup`), `started_at`, `finished_at`, `ok`, `days_back`, `counts`, `error` (max 300 chars, bearer redacted). No token, header or buyer data. RLS: admin read, service role all.

## Health keys

One decision and bell per key per Eastern day. A failed note insert never changes the sync result.

| Key | Written by | When |
|---|---|---|
| `ebay-order-sync-fail:<eastern_date>` | `ebay-sync-orders` | Order run failed |
| `ebay-finance-sync-fail:<eastern_date>` | `ebay-sync-finances` | Finance run failed |
| `ebay-finance-sync-stale:<eastern_date>` | `ebay-sync-orders` (full runs) | No successful finance run in 6 hours |
| `ebay-order-poll-stale:<eastern_date>` | `ebay-sync-orders` (full runs) | No successful poll in 30 minutes while the poll is active (a poll run started in the last 24 hours) |
| `ebay-unmatched-lines:<eastern_date>` (info) | `ebay-sync-orders` | eBay lines in the last 7 days without a product match |

## Manual buttons

`pages/admin/settings.html` (eBay panel), signed-in admin session token:

- Sync Orders: full sync, `days_back` 30, trigger `manual`; finance follows automatically.
- Sync Finances: `days_back` 90, trigger `manual`.
- 409 means another sync is running; wait a few minutes.

`js/admin/lineItemsOrders/ebayOrderSync.js` (orders page button) runs the same manual full sync.

## Recovery

- [ ] Read `scripts/supabase/brain-ebay-order-finance-sync-check.sql` via `node scripts/supabase/brain-exec-sql.mjs` (unmatched finance sessions, shipped label cost 0, missing tracking, poll lag, failed or stale runs, health keys).
- [ ] Stuck lock: wait 10 minutes (stale takeover) rather than deleting the row.
- [ ] Finance behind: press Sync Finances (90 days) or wait for the 06:20 UTC catch-up.
- [ ] Orders behind: press Sync Orders, or check the poll cron is active in `cron.job`.
- [ ] eBay disconnected: reconnect on the settings page; both jobs fail with `eBay not connected` until then.
- [ ] Cron jobs lost after pool exhaustion: `scripts/supabase/restore-pg-cron-jobs.mjs` (poll cron: `scripts/supabase/schedule-ebay-order-poll-cron.mjs`).

## Rollback

`scripts/supabase/brain-ebay-order-finance-sync-rollback.sql` (tables, lock helpers, view), then unschedule `ebay-sync-orders-poll-every-5m` and redeploy the previous function versions recorded in the plan's `EVIDENCE.md`.

## Out of Scope

Listing, price, quantity or ad changes (plan 48 owns quantity); eBay notification subscriptions; Amazon order sync; customer email or push.
