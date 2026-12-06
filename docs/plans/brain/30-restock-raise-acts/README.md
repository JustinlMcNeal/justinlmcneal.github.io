# KK Brain — restock raise acts

**Goal:** After admin stock rises, propose raising eBay quantity (and virtual-bundle quantity) one listing at a time, with before/after, undo, a cap, and a kill switch. Ended listings get a relist-or-leave proposal. Do-not-list and site-only backorder never move.

**Done when:** A view lists raise candidates; `brain-safe-act` can preview, confirm, and undo act type `ebay_qty_raise` and still refuses raises on the old lower path; `ebay_qty_raise` and `ebay_relist` are false in `brain_settings` after the smoke; one Justin-picked listing was raised and undone on live eBay; a do-not-list preview and an ended-listing preview did not call `relist-ebay-from-product`; `EVIDENCE.md` has the act ids.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 12, 13, 14

Gated phases apply SQL, deploy, push admin JS, write one eBay quantity, or insert a live bell row. Workers write files only. Auto runs 12-14 with Justin's go.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../04-safe-acts/`](../04-safe-acts/) · [`../09-trust-and-seatbelts/`](../09-trust-and-seatbelts/) · [`../13-restock-parcel/`](../13-restock-parcel/) · [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md)

## Why

Plan 04 only lowers. In `brain-safe-act`, `afterQty > cache` returns `raise_not_allowed (restock sync is propose-only)`, and confirm treats live qty already at or below the target as a no-op. The push itself is `sync-ebay-inventory-quantity` (`mode` `update_qty` or `variation_child_update_qty`), which sets the listing to sellable qty and is not lower-only. Undo already uses `processEbayQuantityPatches` with an explicit `targetQty`. This plan adds the raise side on that same pattern. The bell today summarizes raises as `stock-raise-summary` and does not confirm them.

## Not this plan

- Lower-only qty (plan 04). Do not weaken that path.
- Placing a supplier order (plan 13 proposes; this plan does not).
- Carrier tracking. No tracking column exists on `parcel_imports`. "Arrived" here means `status = approved` and `inventory_received_at` is null. Delivered-but-not-received waits for plan 31's view.
- Auto-relist. Ended listings are a proposal. `relist-ebay-from-product` and `relist-ebay-variation-group` stay unused while `ebay_relist` is false.
- Ending a listing, price, ads, or titles.
- A new edge function.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 04, 09, and 13 Done. Phase 1 stops if `brain_settings` or the lower-only act is missing. |
| Stock | Admin sellable qty from `v_inventory_channel_sync_candidates` (`available_qty_nonneg` via `get_channel_sync_available_qty`). Not raw `product_variants.stock`. |
| Raise | New modes only. Target is sellable qty, one variant, `limit: 1`. Never above sellable. Old confirm still refuses a raise. |
| Undo | Same as plan 04: live qty must still equal `after_qty`, then `processEbayQuantityPatches` with `targetQty` = `before_qty`. The sync function cannot undo, because it would push sellable again. |
| Bundles | Virtual available qty comes from `get_channel_sync_available_qty` / `list_live_virtual_bundle_parents_for_component`. Refuse when `is_bundle_live_deduction_enabled` is false, same as the lower path. |
| Ended | Status in `ended`, `out_of_stock`, `withdrawn`, `inactive` (`ENDED_STATUSES` in `inventoryEbaySyncUtils.ts`) is a relist proposal, not a raise. |
| Do-not-list | `ebay_do_not_list = true` refuses raise and relist. The sync helper does not check this flag. This plan must. |
| Backorder | If `products.site_only_backorder` exists (plan 17), true refuses raise and relist. If the column is absent, do not invent it; record that and still refuse nothing extra. |
| Flags | Seed `ebay_qty_raise` false and `ebay_relist` false. Missing settings or `acts_enabled` false: refuse. Fail closed. |
| Cap | Daily act count from `brain_settings` `daily_caps`, not `DAILY_CAP`. One listing per confirm. |
| Mismatch | Bell theme `parcel_not_received` when an approved import has `inventory_received_at` null for 2 days. No carrier call. |
| Phone | Theme `qty_raise` (not `stock_sync`) opens a page with before, after, Confirm, and Undo. Large buttons. |
| Decision log | Every preview, confirm, undo, and relist proposal writes `lever` `ebay_qty_raise` or `ebay_relist`. |
| Live patch | Confirm and undo refuse when `EBAY_ENABLE_LIVE_QUANTITY_PATCH` is not the string `true`, same as plan 04. Do not print the value. |
| Usage | Light. A quantity patch is not a generator. |
| Function cap | No new function. |

## Constraints

- `receive_parcel_import_inventory` sets `inventory_received_at`. Parcel `status` values are draft, needs_review, ready_to_approve, approved, voided, error. There is no `received` status and no tracking column (migration `20260818_create_parcel_imports.sql`).
- Theme `stock_sync` already gets a lower Confirm in `js/shared/adminNav.js`. A raise must use a different theme or the bell will offer the wrong act.
- Admin JS goes live on push. Only phase 12 pushes the raise page and the bell link.
- Do not edit `sync-ebay-inventory-quantity` or `inventoryEbaySyncUtils.ts`. Call them.
- Evidence records qty before and after and act ids. No tokens.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Leave `ebay_qty_raise` on after the one-listing undo? | No. Turn it off. Justin enables the next one. |
| Raise the full gap to sellable in one confirm? | Yes. One listing per confirm. Daily cap counts acts, not units. Never above sellable. |
| Confirm a relist from this plan? | No. Propose only. `ebay_relist` stays false. Smoke does not call the relist functions. |
| When is an approved parcel "not received"? | 2 days after `approved_at` with `inventory_received_at` null. Carrier door time is plan 31. |

## Shared files

Edits `supabase/functions/brain-safe-act/index.ts` (phase 6, solo), `js/shared/adminNav.js` (phase 8, solo), and `supabase/functions/brain-ebay-pulse/index.ts` (phase 9, solo). Does not edit `brainPulseSensors.ts`, `sync-ebay-inventory-quantity`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   phases 2 and 3 (both D, different SQL files); phases 4 and 5 (both F, different modules)
NOT:  solo beside anything; this plan beside another editor of brain-safe-act, brain-ebay-pulse, or adminNav.js
```

Up to 3 chats. Not beside plan 13 if that plan is still editing `brain-ebay-pulse` (this plan's phase 9 edits the pulse index, not the sensor file).

## How to execute

1. Leave Auto-chain off until Justin promotes the plan.
2. `Do KK brain/restock-raise-acts phase N` — one phase per chat.
3. Mark a PHASES row Done only when its Exit is true.
4. Phases 12, 13, and 14 wait for Justin's go and are run by Auto.
5. Phase 1 writes "Phase 1 findings" here. Later phases stop if `brain_settings` or `brainLog.ts` is missing. Do not create plan 09's table in this plan.
6. The close phase sets Status Done (date) here, in `docs/plans/README.md`, in `docs/plans/brain/README.md`, and on the roadmap row.

## Phase 1 findings

Filled by phase 1. Empty until then.
