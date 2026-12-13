# Plan 28 evidence (listing-creation-pipeline)


## Phase 13 - Draft smoke and undo (2026-12-13, owner go "go 28 phase 13", away off 3:19 PM ET) - PASS

SKU KK-0031 Noir Bloom Belt (product 715f2d72-b85a-477e-92bf-394c047be84a, variant 6a2d5fe9-b902-4d99-a0d4-174f3a078ea7). Re-verified before each run: ebay_do_not_list false, not site_only_backorder, ebay_status not_listed, stock 4, landed $1.99 (variant override 199c), not on DO-NOT-LIST. No other listing touched. `publish` was never called.

First attempt (3:0x PM): preview passed, confirm REFUSED `away_mode_price_refused` (away mode was on). Nothing was sent to eBay. Flag turned off. Justin then turned away mode off ("away off"); the run below reused the same preview bell.

| Step | Result |
|---|---|
| Away mode off (`settings_update`) | `away_mode` false (read back) |
| `settings_update` | `act_type_enabled.listing_create` true and `daily_caps.listing_create` 1 (read back) |
| `listing_create_preview` (price 1499c) | notification 0e98b6ac-2067-4629-9e0a-b077dcafdebd, decision **9b805739-9c97-4965-9ea4-b901371f0022** (proposed). Policy allowed (no blocks or warns), backorder guard clear (`not_site_only_backorder`), floor ok: price $14.99, profit $5.31, landed $1.99, 11 images, single SKU, ebay_call false |
| `listing_create_confirm` (price 1499c, category_id 3003 Belts) | ok, `published` false, steps `create_item`, `create_offer`. SKU KK-0031, qty 4, **offer id 411105491011**, listing id null, **act log id 138826ec-bcdc-49ed-bf3c-5e4bc028cd03**, decision acted. Cap used 1 of 1 |
| Flag off | `listing_create` false right after confirm (read back) |
| eBay read-back after create | inventory item KK-0031 exists (qty 4, title "Noir Bloom Belt"); one offer 411105491011 status **UNPUBLISHED**, no listing id, price 14.99, available qty 4, category 3003, FIXED_PRICE. DB: ebay_status `draft`, offer id set, listing id null |
| `listing_create_undo` (discard_draft only; needs kill switch only, not the flag) | ok. undo act log **c272c123-e10d-421c-ba1e-7f66abb8fddc** (applied), original act 138826ec marked `undone`, undo decision 934bd7f0-7d84-4f25-838a-1c193a07daa1 (acted), original decision 9b805739 `reverted` |
| eBay read-back after undo | get_item KK-0031 -> 404 (inventory item gone, errorId 25710); get_offers -> `OFFER_NOT_AVAILABLE` (offer gone). DB: ebay_status `not_listed`, offer id null, listing id null, ebay_sku null |
| Final settings | `listing_create` false, cap 1, `away_mode` false (left off as Justin asked), `ebay_qty_raise` and `ebay_relist` untouched |

Phase 14 notes: confirm and publish each count against `daily_caps.listing_create` (cap 1), so a same-day confirm plus publish needs the cap at 2. Today's cap is already used by this smoke, so phase 14 needs the cap raised or must wait until the next Eastern day. Away mode must be off (it is) for confirm and publish.