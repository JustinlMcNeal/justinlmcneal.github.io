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
## Phase 14 - Publish one SKU (2026-12-13, owner go "go 28 phase 14") - BLOCKED at confirm (nothing sent to eBay)

SKU KK-0031 Noir Bloom Belt. Re-verified: ebay_do_not_list false, not site_only_backorder, ebay_status not_listed, stock 4, away_mode false, nothing on eBay for KK-0031 (get_item 404, offer not available).

- `settings_update`: `listing_create` true and `daily_caps.listing_create` 2 (read back).
- Fresh `listing_create_preview`: returned `bell_created: false`. Its dedupe key is per Eastern day and product/variant, so it reused the bell from the phase 13 smoke (0e98b6ac-2067-4629-9e0a-b077dcafdebd, decision 9b805739... already `reverted`, bell already acted).
- `listing_create_confirm` (price 1499c, category 3003): REFUSED `bell_not_listing_create` ("not an open listing_create preview that can be confirmed"), rows_written 0, ebay_call false. `listing_create_publish` was NOT called.
- Flag set back to false (read back). Cap put back to 1. Away mode false (unchanged). No eBay write of any kind.
- Why: one confirmed preview bell per product/variant per Eastern day. The phase 13 draft smoke used today's bell. The bell was not reopened by hand (that would bypass the code path).
- Next: tomorrow (next Eastern day) a fresh `listing_create_preview` creates a new bell; with cap 1 (confirm 1 + publish... see README: confirm and publish both count, so the cap must be 2 for that day) run confirm then publish. Or Justin approves another way to reopen the bell.
### Phase 14 retry (2026-12-13 ~3:40 PM ET, owner "go 28 phase 14", "do them all, bypass the rule or increase it to 100", "just those 2") - BLOCKED at publish (nothing live)

- Bell bypass (owner-authorized, "bypass the rule", 12/13 3:30 PM): `brain_decisions` forbids `reverted -> proposed` (guard trigger), so the old rows were NOT status-reset. Instead the consumed phase-13 bell 0e98b6ac... and decision 9b805739... had their `dedupe_key` suffixed `-phase13-consumed` (status/acted_at untouched), and a normal code-path `listing_create_preview` then made a fresh bell **2f5a8037-9abb-44ad-b87b-1cc86be612f0** / decision 990c660e-0b54-4e77-875f-9e8f9b787362. No dedupe code changed.
- KK-0031 Noir Bloom Belt: `settings_update` listing_create true, cap 4 (read back); `listing_create_confirm` (1499c, cat 3003) ok: steps create_item + create_offer, qty 4, **offer 411135757011**, act log be6ee10f-9bb6-419d-90db-2f2cadbe2235, floor ok profit $5.31, backorder clear. `listing_create_publish` REFUSED by eBay: `publish_failed` errorId 25016 "A description is required" (decision defc73f1... failed, publish log 39336760-3bf4-4590-876f-876b11cafb60). Offer stays UNPUBLISHED (DB ebay_status draft, listing id null). Root cause: `products` has no description column, so the plan 28 draft builder sends no description (`brainListingCreateDraft.ts` line ~220, `brain-safe-act` line ~3188 only sets it when non-empty) and the offer has no listingDescription. The phase 13 smoke never published so it did not catch this.
- KK-0014 Titanium Steel Crocodile Chain Bracelet: NOT attempted. Plan 28 confirm is single-variant only (`variant_required` when the product has more than one active variant; it creates one SKU, qty of that one variant). No variation-group path exists, so per instructions it was stopped, not hacked.
- Final state: `listing_create` false, cap 1, away_mode false. No withdraw, ads, promos, or price changes. Draft offer 411135757011 left on eBay (unpublished) pending a decision.
### Phase 14 - PASS (2026-12-13 ~4:10 PM ET, owner "fix it and auto push ... add multi color support aka varients", 3:42 PM ET)

Fixes deployed to brain-safe-act (same day):
- **Description**: `products` has no description column, so `buildListingDescription` (in `_shared/brainListingCreateDraft.ts`) builds escaped HTML from `product_section_items` (description / sizing / care), plus condition New and a shipping note. It is capped at 4000 chars and makes no brand or IP claims. Single-SKU publish now runs `update_item` (description + specifics) on the stored SKU before `publish`.
- **Item specifics**: `buildListingAspects` sets Brand Unbranded, Color (option value, Noir -> Black), Size One Size, Material, and Type/Style, all from product data. This fixed eBay 25002 "Color is missing" for belts (3003 needs Color + Size).
- **Variation listings**: `listing_create_preview { group: true }` (dedupe per product `-group`). Confirm makes one inventory item per variant with stock: SKU `<code>-<COLOR6>`, aspect Color, the variant's own photo(s). It then makes `create_item_group` (`<code>-GROUP`, variesBy Color, aspectsImageVariesBy Color, description, product photos) and `create_group_offer`. Variants at qty 0 are left out, at least 2 are needed, and the floor is checked on the highest-cost variant. Publish uses `publish_group` (publishByInventoryItemGroup) with the per-variant qty re-read. Undo uses `discard_draft` with the group key. The selftest is `scripts/brain/28-listing-creation-pipeline-p14-selftest.mjs` (30 pass); p6/p7/p8/p9 pass (p8/p9 allowlist asserts updated for the new actions).

Live results (flags: `listing_create` true + cap 5 only for this run, then false + cap 1; away_mode false; no withdraw, ads, promos, or price changes elsewhere):

| SKU | eBay item | Price | Qty | Category | Photos | Policies (fulfillment / return / payment) |
|---|---|---|---|---|---|---|
| KK-0031 Noir Bloom Belt (offer 411135757011, act be6ee10f) | **377730091138** https://www.ebay.com/itm/377730091138 ACTIVE | $14.99 | 4 | 3003 Belts | 11 | 266551432012 / 266551433012 / 266551437012 |
| KK-0014 Titanium Steel Crocodile Chain Bracelet (group KK-0014-GROUP, act 1a0e727a) | **377730092189** https://www.ebay.com/itm/377730092189 ACTIVE | $19.99 | Gold 2 (KK-0014-GOLD, offer 411170698011), Black 2 (KK-0014-BLACK, offer 411170713011); Silver left out (qty 0) | 261987 Fashion Jewelry > Bracelets & Charms (taxonomy suggestion + KK precedent) | group 2 + 1 per color | same |

Titles are the product names. Specifics read back: belt Brand Unbranded / Type Belt / Department Unisex Adults / Size One Size / Color Black / Material Faux Leather; bracelet Brand / Type Bracelet / Style Chain / Material Titanium Steel / Color per variant. DB: both `ebay_status` active with listing ids set (set by ebay-manage-listing publish/publish_group). Bracelet preview bell e59b8157..., decision 143faffb...; belt publish decision 005edb5a..., bracelet publish decision e3027e24.... Earlier failed publish attempts (decisions defc73f1..., de078343...) are logged as failed and left as-is.