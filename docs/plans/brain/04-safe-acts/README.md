# KK Brain — safe acts from the bell

**Goal:** Let Justin approve one-click, lower-only eBay quantity fixes from the admin bell (stock-zero-while-active items), with an audit log, undo, and a daily cap.

**Done when:** A `stock_sync` bell item can be confirmed (with before/after preview), writes the lower quantity to eBay through the existing qty sync path, logs before/after, can be undone, respects the 10/day cap and do-not-list, and `SAFE-ACTS.md` is flipped to Unlocked (qty-lower only) with date + owner note. Verified on one real listing.

**Status:** Active (planning done; phases not started)

**Auto-chain:** on
**Gated phases:** 6, 7

Gated = owner must say go before dispatch (enables live eBay writes). Phases 1-5 write docs, code and SQL files only. Auto-chain: `scripts/kk-crew-dispatch/next.ps1`. Phases 6-7 are run by Auto (Cursor) with Justin's go.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · parent plan [`../03-notifications/`](../03-notifications/) · safe-acts lock [`../02-ebay-pulse/SAFE-ACTS.md`](../02-ebay-pulse/SAFE-ACTS.md) · autonomy [`../01-foundation/AUTONOMY.md`](../01-foundation/AUTONOMY.md)

## Why

Pulse on 2026-12-05 found 5 listings with 0 admin stock still active on eBay (KK-0059B, KK-0012, KK-0017B, KK-0016B, KK-0035). The bell's Act button only opens a page. This plan lets Justin fix that with one confirmed click.

## Not this plan

- Price changes, ending listings, ad-rate changes: stay propose-only.
- Raising eBay quantity (restock sync): propose-only.
- Draft title writes: not in v1.
- Amazon writes (Amazon pause stands).
- Auto-run at 7 AM without a click.

## Decisions (2026-12-05, interview)

| Topic | Decision |
|---|---|
| Acts in v1 | **Qty sync to admin stock only**, including OOS to 0. |
| Direction | **Lower only.** The act may set eBay qty at or below its current value, never above. |
| Approval | **Justin clicks Confirm on each item** in the bell, with a before/after preview. No bulk or auto. |
| Audit + undo | **Audit log with before and after values, and an Undo button** where possible. |
| Daily cap | **Max 10 act writes per day** (counts logged writes; Undo counts too). |
| Write path | **Reuse `sync-ebay-inventory-quantity`** (admin-only, has `preview`, run logging) rather than a new eBay write path. |

## Constraints

- `products.ebay_do_not_list = true` SKUs never get an act (coins KK-0025/0034/0034B/0054, TJ bag KK-0033).
- Admin stock is the source of truth (see `../01-foundation/PROFIT-SOT.md` and Inventory docs). Recompute at confirm time, never trust the stored notification payload.
- **Virtual bundles (2-packs)** derive channel qty from the parent via `supabase/functions/_shared/virtualBundleChannelQty.ts`. Phase 1 must confirm how that helper behaves before any bundle act is allowed. That helper is currently uncommitted work; do not change it from this plan.
- Variation (multi-variant) listings: propose-only unless phase 1 proves the existing variation-child path is safe for a lower-only write.
- Propose-first stays the default everywhere else.

## Open questions

None for v1. Phase 1 may add technical findings below.
