# Safe acts unlock (phase 15)

**Status: Unlocked, qty-lower only (2026-12-05)** — owner (Justin) approved in brain/04-safe-acts: "whatever we have to do lets do it ... lets complete 04 safe acts".

## What is unlocked

One act: lower eBay quantity to match admin sellable stock, from the admin bell, for `stock_sync` items only.

- Runs only in the `brain-safe-act` edge function, admin sign-in required (no cron, no service-key callers).
- Lower-only: never raises eBay qty. An undo may restore a logged `before_qty` within 7 days, and only if eBay qty is still the value the act wrote.
- Confirm each act by hand. Preview (before/after) comes first.
- Cap: 10 act writes per day (applied + undone), counted from `brain_act_log`.
- Skips do-not-list items, fails closed on any lookup error, and uses the existing `sync-ebay-inventory-quantity` path (virtual-bundle and variation-group rules apply).
- Every attempt is logged in `public.brain_act_log` (admin read only).
- Live writes also need the Supabase secret `EBAY_ENABLE_LIVE_QUANTITY_PATCH` (set).

## Still propose-only

Price changes, ending listings, ad changes, title writes. `brain-ebay-pulse` itself never writes to eBay.

## Verification

Live smoke on a real listing is brain/04-safe-acts phase 7. See `docs/plans/brain/04-safe-acts/EVIDENCE.md`.
