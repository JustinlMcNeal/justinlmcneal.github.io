# KK Brain — safe acts from the bell

**Goal:** Let Justin approve one-click, lower-only eBay quantity fixes from the admin bell (stock-zero-while-active items), with an audit log, undo, and a daily cap.

**Done when:** A `stock_sync` bell item can be confirmed (with before/after preview), writes the lower quantity to eBay through the existing qty sync path, logs before/after, can be undone, respects the 10/day cap and do-not-list, and `SAFE-ACTS.md` is flipped to Unlocked (qty-lower only) with date + owner note. Verified on one real listing.

**Status:** Active (phase 1 done 2026-12-05; phases 2-8 open)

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

None for v1. Technical findings from phase 1 are below.

## Phase 1 findings (2026-12-05)

Read-only pass over `sync-ebay-inventory-quantity`, `_shared/inventoryEbaySyncUtils.ts`, `_shared/inventoryEbayVariationSyncUtils.ts`, `_shared/virtualBundleChannelQty.ts`, `_shared/ebayDoNotList.ts`, `_shared/inventoryAmazonSyncUtils.ts` (run/result loggers), migration `20260930_inventory_phase10ac_virtual_bundle_channel_qty.sql`, and the Pulse sensor `_shared/brainPulseSensors.ts`. No code changed, no eBay calls.

### How preview and run logging work

- **Two modes in one function.** `sync-ebay-inventory-quantity` (admin JWT via `requireAdminJson`) has `mode:"update_qty"` (default, single-SKU listings) and `mode:"variation_child_update_qty"` (one child of a multi-variation listing).
- **update_qty:** loads rows from `v_inventory_channel_sync_candidates` where `ebay_sync_action='update_qty'` (filter by `variantIds`/`productIds`, limit 25, max 50), drops do-not-list products, fills missing offer ids from `ebay_listing_inventory_cache`, then keeps only eligible rows (offer id + listing id + known `ebay_current_qty`, status not ended, not a multi-variant item group). Target = `available_qty_nonneg` (never below 0).
- **update_qty preview is not eBay-free.** `preview:true` skips the write but still gets an eBay token and does a live offer GET per item (checks active, SKU match, live qty). Rows whose cache qty already equals target are skipped with no GET. Preview reports `previousQty` from the **cache**, except when live already matches target.
- **Live write** = `bulk_update_price_quantity` (offer + location qty; retries location-only on the sale-price lock 25019), then updates the cache row. It only runs when the env flag `EBAY_ENABLE_LIVE_QUANTITY_PATCH=true`; otherwise non-preview calls return 403 `live_patch_disabled`.
- **variation_child_update_qty:** caller supplies `productId`, one `variantId` and `quantity`. Candidate comes from `ebayVariationChildCandidateLoaders.ts`; only `candidate_state='variation_update_qty'` that passes validation proceeds; mapping-missing/ambiguous/offer-missing/parent-inactive/qty-cache-missing return `manual`. Preview here is **DB-only** (no eBay GET). If the env flag is off it silently returns `dry_run` instead of an error. Live path reuses the same `processEbayQuantityPatches` (offer GET + bulk update).
- **Run logging:** every non-empty call writes `inventory_channel_sync_runs` (channel `ebay`, mode `dry_run`/`push`, `requested_by`, trigger_source/reference/orchestration fields from `syncContext`) and one `inventory_channel_sync_results` row per item (seller SKU, offer/listing ids, `previous_qty`, `target_qty`, status success/failed/skipped, action, error, response ref), then finalizes counts.

### What audit already exists

- Runs + results above already record **before (`previous_qty`) and after (`target_qty`)** per SKU and who asked.
- Gaps for safe acts: `previous_qty` is usually the **cache** value, not a verified live eBay value; no link back to a bell notification (unless we pass `syncContext`); no undo linkage; no per-day act count. So `brain_act_log` (phase 2) is still needed. Phase 3 should pass `syncContext` = `{ triggerSource:"brain_safe_act", triggerReferenceType:"brain_notification", triggerReferenceId:<notification id> }` and store the returned `runId` as `sync_run_id`.

### Virtual bundles (2-packs) and variation listings

- **Virtual bundles:** with 10AC, `get_channel_sync_available_qty(variant)` returns `virtual_bundle_available` (from the parent/component stock via `v_inventory_bundle_summary_preview`) when the bundle variant has an active `virtual_bundle` rule **and** `is_bundle_live_deduction_enabled`; otherwise `stock − reserved`. The candidates view uses that for `available_qty`, so the qty sync pushes the derived 2-pack qty. `virtualBundleChannelQty.ts` is only a thin RPC wrapper (lookup errors return `null`/`[]`); the parent fan-out lives elsewhere.
- **Caveat:** the 10AC migration and helper are **uncommitted local work**; this read could not confirm they are applied on live. Until confirmed, a bundle act must not run.
- **Pulse false-positive risk:** `sensorStockSync` flags "admin stock 0" by summing raw `product_variants.stock`. A virtual 2-pack's own stock is not its sellable qty, so the three 2-packs may be flagged even when the parent has stock. The act must recompute with `get_channel_sync_available_qty`, never raw stock. (Sensor fix = propose-only follow-up, not this plan.)
- **Variation listings:** `update_qty` refuses multi-variant item groups; the view marks them `unsupported_variation` when there is no per-variant cache SKU. The variation child path is one child, one offer, no sibling or group rebuild, and it re-reads the live offer before writing, so a lower-only write through it is acceptable **when** the candidate is `variation_update_qty`. It does **not** check `ebay_do_not_list` itself.
- **Do-not-list helper fails open:** `loadEbayDoNotListProductIds` returns an empty set on a DB error. The safe act must check the flag itself and refuse on lookup error.

### Eligibility rules for a lower-only act (phase 3/4 must enforce all)

1. Notification theme `stock_sync` and id `stock-oos-live-<code>` only. `stock-missing-ids-*` items are never actable.
2. Resolve the product by code; `products.ebay_do_not_list` must be `false`. Refuse if the lookup errors (fail closed).
3. Recompute target at confirm time: `GREATEST(get_channel_sync_available_qty(variant), 0)` (the view's `available_qty_nonneg`). Never trust the notification payload or raw `stock`.
4. Current eBay qty must be known (cache `ebay_current_qty` / `ebay_child_qty` not null), and **target < current**. Equal → refuse "already matched"; higher → refuse "raise not allowed".
5. Route: single-SKU listing → `update_qty` with exactly one `variantIds` entry and limit 1 (never `productIds`, which can push sibling variants). Multi-variant listing → `variation_child_update_qty` only when candidate state is `variation_update_qty`; any `manual`/`unsupported_variation`/`missing_mapping`/`ended_needs_relist` state → refuse.
6. Virtual bundle parent → allowed only when `get_channel_sync_available_qty` exists on live and live deduction is enabled for that bundle; if a `virtual_bundle` rule exists but live deduction is off, refuse (raw stock is meaningless). One act touches only the bundle's own listing, never component or sibling listings.
7. If the result comes back `dry_run`, `live_patch_disabled` or failed, log `failed` and tell Justin; never log `applied`.
8. If the live offer GET reports a qty that is already at or below the target, log it as a no-op, not a write.
9. Cap: fewer than 10 `brain_act_log` rows with status `applied`/`undone` today (America/New_York).

### Today's five OOS items (2026-12-05 Pulse)

Stock and listing numbers were not re-read in this phase, so this is the rule outcome; the confirm-time checks decide.

| Code | Likely shape | Eligible? | Why |
|---|---|---|---|
| KK-0012 | Regular product | **Likely yes** | Single-SKU → `update_qty`; eligible if recomputed available is 0 and eBay qty > 0. If it is a multi-variant group, only via the variation child path. |
| KK-0035 | Regular product | **Likely yes** | Same as KK-0012. |
| KK-0059B | Virtual 2-pack | **Not until verified** | Qty derives from the parent. Pulse used raw stock, so the flag may be false. Allowed only after 10AC is confirmed live and the recomputed virtual qty is below eBay qty. |
| KK-0017B | Virtual 2-pack | **Not until verified** | Same as KK-0059B. |
| KK-0016B | Virtual 2-pack | **Not until verified** | Same as KK-0059B. |

None are on the do-not-list (KK-0025/0034/0034B/0054/0033 are).

### Live checks by Auto (2026-12-05)

- Live DB has `get_channel_sync_available_qty`, `v_inventory_channel_sync_candidates`, `v_inventory_bundle_summary_preview`, `inventory_channel_sync_runs` and `inventory_channel_sync_results`. So the 10AC virtual-bundle objects **are applied live** (this clears the phase 1 caveat for the DB side; bundle acts still need the confirm-time recompute).
- Edge secret `EBAY_ENABLE_LIVE_QUANTITY_PATCH` exists on the project (value not readable; phase 7 will show whether live writes are enabled).
- Phase 3 must pass `syncContext` = `{ triggerSource:"brain_safe_act", triggerReferenceType:"brain_notification", triggerReferenceId:<notification id> }` and store the returned `runId` as `sync_run_id`.

### Phase 2 — act log migration (2026-12-05)

- File: `supabase/migrations/20261117_brain_act_log.sql` creates `public.brain_act_log` (`create table if not exists`), status check `previewed|applied|failed|undone`, index on `created_at`, table comment.
- RLS matches `20261116_brain_notifications.sql`: RLS on; anon/public revoked; authenticated gets SELECT only, limited to admins via `COALESCE(public.is_admin(), false)`; service role all.
- **Not applied.** Applying it to live is Auto's job in phase 6 (owner go).

### Reality check by Auto (2026-12-05, read-only on live)

Pulse's stock sensor used raw variant stock and the stale `products.ebay_status`, so today's bell items were wrong:

| Flagged by Pulse | Live truth |
|---|---|
| KK-0012, KK-0035 | eBay listing already **ended**, qty 0. Nothing to fix. |
| KK-0059B | Virtual 2-pack, sellable 3 and 10, eBay matches. False positive. |
| KK-0017B | Virtual 2-pack, sellable 1. False positive. |
| KK-0016B | Variation listing, sellable 1 per variant. False positive. |

Real lower-only candidates (active listing, eBay qty above sellable): **KK-0002** (2 SKUs, sellable 0, eBay 1), **KK-0006** (0 vs 1), **KK-0010** (0 vs 1), **KK-0059** (3 vs 4). These are real oversell risks. Phase 9 fixes the sensors to use `v_inventory_channel_sync_candidates`; phase 7 (live smoke) uses one of these real items.
