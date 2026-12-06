# Pulse wiring — do-not-list, soft bar, bundles

Paths only. **No live price writes** from this note. Pulse **reads** these surfaces when judging / proposing.

---

## `ebay_do_not_list`

| Surface | Path |
|---|---|
| Column | `public.products.ebay_do_not_list` — migration `supabase/migrations/20260913_ebay_do_not_list.sql` |
| Policy doc | `docs/plans/brain/01-foundation/DO-NOT-LIST.md` |
| Shared guard | `supabase/functions/_shared/ebayDoNotList.ts` (`loadEbayDoNotListProductIds`, `isEbayDoNotListProduct`, `isEbayDoNotListProductCode`) |
| Relist block | `supabase/functions/_shared/ebayRelistFromProduct.ts` — errors `["ebay_do_not_list"]` |
| Migrate listings | `supabase/functions/ebay-migrate-listings/index.ts` |
| Cache sync skip | `supabase/functions/sync-ebay-listing-inventory-cache/index.ts` — `.eq("ebay_do_not_list", false)` |
| Cache utils | `supabase/functions/_shared/inventoryEbayCacheUtils.ts` — early return if `product.ebay_do_not_list` |
| Sale / channel sync | `supabase/functions/_shared/saleChannelSyncEbayTarget.ts` (path `ebay_do_not_list`) |
| Admin adjust branch | `js/admin/inventory/services/adjustChannelEbayBranch.js` — selects `ebay_do_not_list` before eBay acts |
| Lock script | `scripts/supabase/lock-coin-ebay-do-not-list.mjs` |
| Ops end + flag | `scripts/supabase/end-policy-risk-ebay-listings.mjs` |
| Drift audit | `scripts/supabase/audit-ebay-db-listing-drift.mjs` (flags do-not-list still published) |
| Ad/sale scripts filter | `scripts/supabase/ebay-holiday-ad-rates.mjs`, `ebay-holiday-sale.mjs` — `NOT COALESCE(p.ebay_do_not_list, false)` |

**Pulse rule:** any propose that would create, relist, or “optimize live” onto eBay must **skip** `ebay_do_not_list = true`. Bundle invent must not invent those codes onto eBay. Sourcing may suggest compliant alternatives only.

Known locked codes (ops): KK-0025, KK-0034, KK-0034B, KK-0054, KK-0033 — see DO-NOT-LIST.md.

---

## Soft ~$2 profit bar (+ context)

| Surface | Path |
|---|---|
| Lock | `docs/plans/brain/01-foundation/README.md` — soft profit bar decision |
| Autonomy / posture | `docs/plans/brain/01-foundation/AUTONOMY.md` (§ Soft profit posture) |
| Fiscal note | `docs/plans/brain/01-foundation/FISCAL.md` |
| Order contribution number | `docs/plans/brain/01-foundation/PROFIT-SOT.md` + `js/admin/lineItemsOrders/api.js` (`v_order_summary_plus.profit_cents`, eBay finance join) |
| Listing estimate helper | `js/admin/ebayListings/profitPreview.js` → `buildEstimate`; wired from `modalPreviews.js`, `renderHelpers.js` |
| Closest script constant | `scripts/supabase/ebay-holiday-sale.mjs` — `MIN_PROFIT_USD = 2.5` (markdown step floor; **stricter than** Brain soft ~$2; not a Pulse schema) |
| Fee math siblings | `scripts/supabase/send-ebay-watcher-offers.mjs`, holiday ad/sale scripts (FVF + `ebay_ad_rate_pct` + label + landed) |

**Not a DB column.** Pulse derives low-profit flags from order contribution and/or listing estimates after fees, ads, ship, landed CPI.

**Context required (do not hard-kill on $2 alone):**

- Don’t force $2 if that price never sells vs market (judgment; no scrape-to-reprice).
- Don’t kill a thin single if its 2-pack / multi-buy path clears healthy profit — see bundle section.
- Ads must not push a sale into negative contribution.

---

## Bundle / multi-buy context

| Surface | Path |
|---|---|
| Bundles plan | `docs/plans/ebay/01-bundles/` (`README.md`, `MATH.md`, `STOCK.md`, `BASELINE.md`, `ADS.md`) |
| Multi-item baseline SQL | `docs/plans/ebay/01-bundles/BASELINE.md` — `orders_raw` / `line_items_raw` eBay filter |
| Virtual bundle rules | `public.inventory_bundle_rules` (`rule_type = 'virtual_bundle'`) |
| Bundle qty preview | `v_inventory_bundle_summary_preview` / `get_channel_sync_available_qty` |
| Fan-out helpers | `supabase/functions/_shared/virtualBundleChannelQty.ts` |
| Volume promo | `products.ebay_volume_promo_id` |
| Markdown fields | `products.ebay_markdown_promo_id`, `ebay_markdown_pct`, `ebay_markdown_ends_at` |
| Revive lever | `docs/plans/brain/01-foundation/REVIVE-CHECKLIST.md` step 2 (bundle / multi-buy) |

**Pulse rule:** soft-bar and ads sensors must join single ↔ `*B` / buy-2 path when judging a SKU. Propose bundles only when math clears and `ebay_do_not_list` allows (e.g. never invent KK-0034B onto eBay).
