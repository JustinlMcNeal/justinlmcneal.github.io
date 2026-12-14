# Listing create after receive (plan 52)

Automatic eBay listing for received SKUs that have no eBay listing. Plan: `docs/plans/brain/52-listing-create-after-receive/README.md`.

## Flow

1. Receive Inventory (any path) sets `parcel_imports.inventory_received_at` (NULL to not NULL). The DB trigger `trg_parcel_imports_listing_create_queue` queues one `brain_listing_create_queue` row per received product (from `stock_ledger` reason `parcel_receive`). Import and approve never queue.
2. Every 10 minutes the cron `listing-create-after-receive-every-10m` calls `brain-ebay-pulse` mode `listing_create_after_receive`:
   - runs `enqueue_listing_create_ready(25)` (self-healing scan for a missed trigger),
   - claims up to 5 rows (`claim_listing_create_queue`, one per product, skip locked, 30-minute stale reclaim),
   - calls `brain-safe-act` mode `listing_create_auto` for each row.
3. `listing_create_auto` runs the guards, then plan 28's preview, confirm and publish (single SKU, or a Color variation group when 2 or more variants have stock). Package weight comes from `weight_g`. Price is the site price unless the price floor lifts it.
4. The row ends `published`, `held` (with a reason), `skipped` (existing listing), or retries with backoff 30, 60, 120, 300, 600 s and goes `dead` after 5 attempts.

After publish, quantity stays on plan 48 qty sync. Plan 52 never edits title, photos, price or ads and never withdraws.

## Go-live (no backfill)

`brain_listing_create_config.go_live_at` (single row) is stamped to `now()` once when the migration is applied. Only parcels received on or after `go_live_at` are ever queued, by the trigger or the scan. A null `go_live_at` means nothing is eligible. A guard trigger refuses moving it earlier. The existing not_listed catalog is never backfilled.

## Existing listing ladder

| eBay status | Result |
|---|---|
| `active` | `skipped`, qty sync owns it |
| `draft` with an applied plan 28 confirm act | resume publish |
| `draft` without one | `held` |
| `ended` | `skipped`, left to the relist path |

## Holds

A held row keeps the first failing reason, in this order: `product_not_ready` (name, `weight_g` > 0, a real photo; never staged or generated images), `missing_landed_cost`, `do_not_list`, `backorder`, `ip_risk`, `no_category`, `missing_specifics`, `floor_refused`, `no_stock`, `variation_manual`.

- One bell per held product per Eastern day (theme `listing_create`, reason in the detail, decision id set).
- A held row is re-checked only after the product or its variants change (or new stock is received).
- Fix the product (cost, weight, photo, category, item specifics) and the next run picks it up.

## IP list

Names matching any of these hold as `ip_risk` and never reach eBay: Apple or iPhone logo or "genuine Apple", car brand logos, military coins, unmarked replica US coins, licensed characters and anime (Labubu, Pokemon, Disney, Sanrio, Marvel, Hello Kitty, Demon Slayer, Naruto, Jujutsu, One Piece, Dragon Ball, Ghibli). The list lives in `supabase/functions/_shared/listingCreateAfterReceiveCore.ts` (`matchIpRisk`).

DO-NOT-LIST (`products.ebay_do_not_list`) and site-only backorder SKUs are never queued.

## Caps and flags

| Setting | Meaning |
|---|---|
| `brain_settings.acts_enabled` | Kill switch. Off stops auto mode (rows are released, no attempt spent). |
| `act_type_enabled.listing_create_auto` | Seeded false; turned on after the live proof (phase 7). |
| `daily_caps.listing_create_auto` | Seed 10 per ET day; confirm and publish each count. |
| Away mode | Refuses auto mode like `listing_create_confirm` and `listing_create_publish`. |

Plan 28's manual `listing_create` flag, cap and Confirm path are unchanged.

## Health

- `v_listing_create_after_receive_health`: pending, due, stuck, held by reason, dead, published and skipped today, enqueue sources, auto flag and cap, `go_live_at`.
- A dead row or a failed run (scan, claim, or a 401/403 from `brain-safe-act`) writes one health decision and bell per ET day (dedupe `listing-create-after-receive-fail:<date>`).
- Read-only checks: `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-create-after-receive-check.sql`

## Manual runs

- Dry run (no scan, no claim, no write): POST `brain-ebay-pulse` with `{"mode":"listing_create_after_receive","dry_run":true}` using the cron secret or an admin session.
- Retry a dead row: set its `status` to `pending`, `attempt_count` to 0 and `available_at` to `now()`.

## Rollback

1. Turn `act_type_enabled.listing_create_auto` off (settings_update) to stop new listings at once.
2. Redeploy `brain-safe-act` and `brain-ebay-pulse` without the plan 52 modes if needed.
3. `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-create-after-receive-rollback.sql` (unschedules the cron, drops the trigger, functions, view, queue and config tables, removes the flag and cap).

Listings already published stay on eBay under qty sync. Ending one stays a human decision.
