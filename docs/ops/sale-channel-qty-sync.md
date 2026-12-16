# Sale channel qty sync (runbook)

Plan: [`docs/plans/brain/48-sale-channel-qty-sync`](../plans/brain/48-sale-channel-qty-sync/README.md). Owner: Smojo, Inventory/Parcel.

## What it does

Keeps eBay (and Amazon, when its gate is on) quantity equal to current sellable stock, with no Confirm tap. It never writes on-hand stock and never relists an ended listing.

| Trigger | Enqueued by |
|---|---|
| Sale hold | Order import (KK site, eBay via plan 47's `ebay-sync-orders`) |
| Cancel release | Order cancel or refund path |
| Drift | `enqueue_sale_sync_drift_jobs(50)` every 15 minutes |

## Flow

1. A job lands in `inventory_sale_channel_sync_jobs` (`pending`).
2. Worker `process-sale-channel-sync-queue` runs every 2 minutes (pg_cron `process-sale-channel-sync-queue-every-2m`, body `{"limit": 25, "preview": false, "workerId": "pg_cron_sale_sync"}`, timeout 120000 ms).
3. Each run first returns `processing` jobs older than 15 minutes to `pending` (`reclaim_stale_inventory_sale_sync_jobs`).
4. `claim_inventory_sale_sync_jobs` claims at most one job per variant, oversell risk first (queued qty 0, then lowest), and marks other pending jobs for that variant `skipped` / `superseded`.
5. At send time the worker reads current sellable (`v_inventory_channel_sync_candidates.available_qty_nonneg`, else `get_channel_sync_available_qty`). It skips a listing already at target and records queued qty, pushed qty and `direction` (`lower`, `raise`, `match`) on `last_result`.
6. Lowers and zero-stock jobs send before raises within a batch.
7. After the batch, a live run pauses Promoted Listings when listing-level channel sellable sums to 0 (`remove_listing_ad`). This is hygiene, not a 21-day ads experiment: it does not restore the old rate after restock, does not start `brain_experiments`, and does not consume optimizer ads caps. Skip when kill switch is off, away mode is on, sellable is unknown, the SKU is do-not-list, or the listing is a protected coin ad. Cap 5 pauses per run. Preview runs report candidates and write nothing.

## Lower first

Lowers are never capped and never gated by `acts_enabled`: they are oversell protection.

## Raise caps

A raise runs only when all are true:

- Product is not `ebay_do_not_list` (see `docs/plans/brain/01-foundation/DO-NOT-LIST.md`).
- Product is not `site_only_backorder` (backorder / hack-order SKUs stay KK site only).
- The eBay listing is active.
- `brain_settings.acts_enabled` is true (kill switch).
- `sale_sync_raises_today()` is under `brain_settings.daily_caps.sale_sync_raise` (seeded 50).

Otherwise the job ends `skipped` with `raise_deferred`; the drift scan retries it later. A raise never goes above current sellable. Owner-initiated Confirm raises stay in plan 30 (`brain-safe-act`).

Raise the cap:

```sql
UPDATE brain_settings
   SET daily_caps = COALESCE(daily_caps, '{}'::jsonb) || jsonb_build_object('sale_sync_raise', 100);
```

Run through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`.

## Drift scan

pg_cron `sale-channel-sync-drift-every-15m` runs `SELECT public.enqueue_sale_sync_drift_jobs(50)`. For each variant where the active eBay cache quantity differs from sellable, it skips do-not-list, site-only backorder, ended listings, and variants with a pending or processing job, then enqueues lowers first and raises within the remaining raise cap. Key `drift:<variant>:<eastern_date>:<hour>`, so a variant gets at most one drift job per hour.

## Status and retry

| Status | Meaning |
|---|---|
| `succeeded` | Every target succeeded, matched, or was gate-skipped (Amazon `sale_sync_gate_off` / `sale_sync_amazon_auth_paused`) |
| `partial` | One success plus one manual-review target |
| `failed` | A target failed; retries at 30, 60, 120, 300, 600 seconds |
| `dead` | Hit `max_attempts` |
| `skipped` | Superseded, do-not-list, backorder, or `raise_deferred` |

## Health notes

One proposed health decision and one `health` bell per Eastern day: `sale-channel-sync-dead:<date>` for a dead job and `sale-channel-sync-stale:<date>` when a pending job is older than 30 minutes. Written through `_shared/brainLog.ts`; a failed note never changes a job result. Counts: `SELECT * FROM v_sale_channel_sync_health;` (admin or service role).

## Amazon enable switch (later)

Amazon stays dry run. To turn it on later: set edge secret `AMAZON_ENABLE_LIVE_PATCH=true` and move the Amazon mapping rows off `manual`. Needs Justin's go (live marketplace write).

## Cron files (keep in sync)

- `supabase/SETUP_SALE_CHANNEL_SYNC_CRON.sql` (placeholders)
- `scripts/supabase/schedule-sale-channel-sync-cron.mjs`
- `scripts/supabase/restore-pg-cron-jobs.mjs`
- `scripts/supabase/recover-after-pool-exhaustion.mjs`

Schedule: `node scripts/supabase/schedule-sale-channel-sync-cron.mjs`.

## Rollback

1. Pause pushes fast: set edge secret `SALE_CHANNEL_SYNC_ENABLED=false` (worker goes dry run) or `EBAY_ENABLE_LIVE_QUANTITY_PATCH=false`.
2. Stop auto raises only: set `brain_settings.acts_enabled = false` or `daily_caps.sale_sync_raise = 0`. Lowers keep running.
3. Stop the drift scan: `SELECT cron.unschedule('sale-channel-sync-drift-every-15m');`
4. Back to the old cadence: unschedule `process-sale-channel-sync-queue-every-2m` and re-run the pre-plan-48 `SETUP_SALE_CHANNEL_SYNC_CRON.sql` from git history (`*/10`).
5. Revert the worker: redeploy the previous `process-sale-channel-sync-queue` from git with `supabase functions deploy process-sale-channel-sync-queue --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`.
