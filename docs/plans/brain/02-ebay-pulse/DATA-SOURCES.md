# eBay Pulse v1 — data sources

Maps each in-scope theme → concrete tables / APIs / scripts / paths. **No competitor scrape.** Gaps are honest blockers for sensors.

**Scope source:** [`../01-foundation/PULSE-V1-SCOPE.md`](../01-foundation/PULSE-V1-SCOPE.md)  
**Wiring (do-not-list / soft bar / bundles):** [`WIRING-NOTE.md`](WIRING-NOTE.md)

---

## Notify (email)

| Piece | Where |
|---|---|
| **Working send API in repo** | **Resend** — `supabase/functions/_shared/returnsRestockDigestUtils.ts` → `sendDigestEmail` (`RESEND_API_KEY`) |
| Twin pattern | `supabase/functions/_shared/amazonDraftVerifyAlertUtils.ts` (also Resend) |
| Edge callers | `inventory-returns-restock-digest`; Amazon draft max-attempt alerts |
| From | `RETURNS_RESTOCK_DIGEST_EMAIL_FROM` / `AMAZON_VERIFY_ALERT_EMAIL_FROM` / default `Karry Kraze Admin <noreply@karrykraze.com>` |
| Pulse To (lock) | `mcneal.justin99@gmail.com` (env `BRAIN_PULSE_EMAIL_TO`; shipped in `brain-ebay-pulse` — see `EMAIL-PATH.md`) |
| Foundation wording | “Gmail path” / “test delivered 2026-12-05” = **destination Gmail inbox**, not a Gmail API |
| Related (not Pulse) | `ebay-manage-listing` `alertEmail` default `justinlmcneal@gmail.com` (different address; listing alert path) |
| **Gap** | No Gmail API / nodemailer code in repo. No Pulse-specific edge yet — **reuse Resend helper**; don’t invent a second provider. Phase 4 wires To + dry-run. |

---

## Stock / qty sync

| Piece | Where |
|---|---|
| Admin SOT | `product_variants.stock` (− reservations); channel available via RPC `get_channel_sync_available_qty(variant_id)` |
| Candidates view | `v_inventory_channel_sync_candidates` (`available_qty`, `ebay_current_qty`, `ebay_sync_action`, …) |
| eBay qty cache table | `ebay_listing_inventory_cache` (`current_qty`, `available_qty`, `listing_status`, `last_synced_at`) — migration `20260906_inventory_phase7d_ebay_cache.sql` |
| Cache refresh | Edge `sync-ebay-listing-inventory-cache` + `_shared/inventoryEbayCacheUtils.ts` |
| Qty push | Edge `sync-ebay-inventory-quantity` + `_shared/inventoryEbaySyncUtils.ts` |
| Admin UI | `js/admin/inventory` — `ebay_stock` / `ebay_qty_cache_missing` (`inventoryApi.js`, `mapWorkspaceRow.js`); push UI `syncEbayQuantityPush.js` |
| Drift audit script | `scripts/supabase/audit-ebay-db-listing-drift.mjs` |
| Ops example | `scripts/supabase/oos-sync-kk0066-kko-460640.mjs` (cache refresh → qty sync) |
| Virtual bundles | `_shared/virtualBundleChannelQty.ts`; migration `20260930_inventory_phase10ac_virtual_bundle_channel_qty.sql` |
| **Gap** | Pulse still needs a **read/propose** diff query (admin/channel avail vs cache/live) — push path exists but v1 must not blind-overwrite without propose. |

---

## Multi-buy / bundles

| Piece | Where |
|---|---|
| Plan + math | `docs/plans/ebay/01-bundles/` (`MATH.md`, `STOCK.md`, `ADS.md`, `BASELINE.md`) |
| Baseline metric | `orders_raw` + `line_items_raw` where `stripe_checkout_session_id LIKE 'ebay_%'`; multi-item = `total_items >= 2` **or** `*B` product code — see `BASELINE.md` SQL |
| Bundle rules | `inventory_bundle_rules` (`rule_type = 'virtual_bundle'`); previews `v_inventory_bundle_summary_preview` |
| Channel qty | `get_channel_sync_available_qty` (virtual floor for live parents) |
| Volume / markdown | `products.ebay_volume_promo_id`, `ebay_markdown_promo_id`, `ebay_markdown_pct`, `ebay_markdown_ends_at` |
| Listing load | `js/admin/ebayListings/api.js` / `index.js` product select includes promo + ad fields |
| **Gap** | No always-on “2-pack rate last 30d” view — re-run / wrap `BASELINE.md` SQL for Pulse. Propose only when math clears + do-not-list allows. |

---

## CTR / title / images

| Piece | Where |
|---|---|
| Title / price / images | `products` eBay fields + `product_gallery_images`; admin `js/admin/ebayListings/*` |
| Listing health (no CTR) | `js/admin/ebayListings/listingHealth.js` + `v_ebay_listing_workspace` flags: `low_image_count`, `missing_category`, `no_sales_30d`, … |
| Workspace metrics | `v_ebay_listing_workspace` → `sold_qty_30d/90d`, `gallery_image_count`, `issue_flags` (`mergeWorkspaceMetrics` in `api.js`) |
| Title/fix scripts | `scripts/supabase/apply-ebay-listing-fixes.mjs`, `fix-ebay-beanie-listings.mjs`, `sync-ebay-photos-from-site.mjs` |
| Ops note | `docs/ops/ebay-growth-plan.md` — traffic reconnect / CTR anecdotes are **manual Seller Hub**, not first-party DB |
| **Gap (big)** | **Impressions / CTR / watchers: no first-party store in repo.** Explicitly excluded in `salesHistory.js`, `priceReference.js`, migration note on `v_ebay_product_recent_sales`. Amazon has `amazon-sales-traffic`; eBay equivalent **not wired**. Sensor v1: use health flags + sales velocity; label CTR as “manual / reconnect Analytics” until Analytics API or Traffic import lands. **Do not scrape competitors.** |

---

## Ads vs stock

| Piece | Where |
|---|---|
| DB rate | `products.ebay_ad_rate_pct`, `ebay_ad_id`, `ebay_ad_synced_at` (migration `20261113_ebay_promoted_listings_mvp.sql`) |
| Edge | `supabase/functions/ebay-manage-ads` — `get_listing_ad` / `set_listing_ad` / `sync_listing_ad` |
| Scripts | `ebay-holiday-ad-rates.mjs`, `ebay-growth-quick-wins.mjs`, `tmp/phase12-promote-2packs.mjs` |
| Profit-aware rate math | Holiday sale / watcher scripts use FVF + `ebay_ad_rate_pct` + label + landed |
| Stock gate (ops) | Growth plan: promote when stock; Pulse should flag **ads on OOS / 0% when stocked** |
| **Gap** | Live **ad spend / ROAS** not a clean per-SKU Pulse table. Per-order ad fee lives in eBay finance (`per_order_ad_fee_cents` via `ebay-sync-finances` → Orders UI). Rate ≠ spend. Auto rate changes stay **propose-only** in v1. |

---

## Soft profit / floors

| Piece | Where |
|---|---|
| Order contribution SOT | [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) — `v_order_summary_plus.profit_cents`; eBay via finance earnings − CPI − Shippo − refunds |
| Admin KPI | `js/admin/lineItemsOrders/api.js` (`fetchOrderKpis`, ebay finance join / `finance_status: estimated` when ad fee missing) |
| Finance sync | Edge `ebay-sync-finances` → views used by Orders |
| Listing estimate (pre-sale) | `js/admin/ebayListings/profitPreview.js` → `buildEstimate` (FVF ~13.25% + $0.30, ad %, unit_cost + inbound, label tiers) |
| Closest coded floor | `scripts/supabase/ebay-holiday-sale.mjs` — `MIN_PROFIT_USD = 2.5` (sale step guard; **not** the Brain soft ~$2 lock) |
| Soft bar lock | Docs only (~$2 with bundle context) — see WIRING-NOTE |
| **Gap** | No `soft_profit_bar` column. Per-sale flag = derive from order profit + listing estimate; always attach bundle context. |

---

## Revive / propose-end

| Piece | Where |
|---|---|
| Checklist design | [`../01-foundation/REVIVE-CHECKLIST.md`](../01-foundation/REVIVE-CHECKLIST.md) |
| Listing status | `products.ebay_status` (`active` / `ended` / `not_listed` / draft) + `ebay_listing_id` |
| Dead signal proxy | `v_ebay_listing_workspace.no_sales_30d` / `sold_qty_30d = 0`; secondary `sold_qty_90d` |
| Relist plumbing (act later) | `_shared/ebayRelistFromProduct.ts`, `relist-ebay-from-product`, variation relist candidates |
| End tooling (manual/ops) | `scripts/supabase/end-policy-risk-ebay-listings.mjs` — **not** Pulse auto-end |
| **Gap** | No `revive_log` / lever history table. v1 can track checklist progress in a note/JSON under this plan folder until a schema plan. End = **candidates only**. |

---

## Velocity spike / restock

| Piece | Where |
|---|---|
| Units sold | `v_ebay_listing_workspace.sold_qty_30d` / `sold_qty_90d`; recent rows `v_ebay_product_recent_sales` |
| Stock | `product_variants.stock` / `get_channel_sync_available_qty` |
| Parcel restock hints | Parcel planner RPC / docs (sales velocity vs on-hand) — `20261115_parcel_plan_items.sql` comments |
| Lead time lock | ~7d inbound (foundation); no Baestao MCP yet |
| **Gap** | No single “restock now” function Pulse owns. Spike = delta / short-window units vs prior; may propose earlier than formula “order now.” |

---

## Gate progress ($100 / $150 / $200)

| Piece | Where |
|---|---|
| Definition | [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) + PROFIT-SOT |
| Number | Trailing Orders-page combined `profit_cents` (contribution; tools not subtracted) |
| KPI quirks | Unfiltered path re-sums latest ~500 orders — long months can understate |
| **Gap** | No automated gate email yet; Pulse can include distance-to-gate when useful. |

---

## Support drafts (buyer messages)

| Piece | Where |
|---|---|
| Policy | Every buyer message → draft + notify Justin; **never auto-send** (AUTONOMY / PULSE scope) |
| Docs only | `docs/todo.md` / `docs/ebayAPI/ebayAPI_001.md` mention `AskSellerQuestion` webhook idea |
| **Gap (big)** | **No buyer-message inbox integration** (no Messages API client, no alerts table for AskSellerQuestion). Phase 14 documents stub: detect → draft → email approve. |

---

## Do-not-list

See [`WIRING-NOTE.md`](WIRING-NOTE.md). Column `products.ebay_do_not_list`; shared guard `ebayDoNotList.ts`.

---

## Explicit non-sources (v1)

| Temptation | Why out |
|---|---|
| Competitor scrape / Browse comps for reprice | Ban/#1 + ToS — foundation lock |
| Social impressions tables | Wrong channel (Instagram growth) |
| Amazon Sales & Traffic | Wrong marketplace for eBay Pulse |
| Empty morning cron digests | Cadence = actionable only |
