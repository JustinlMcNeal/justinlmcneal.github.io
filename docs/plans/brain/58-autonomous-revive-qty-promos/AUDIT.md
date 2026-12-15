# Plan 58 promo audit (phase 4, read-only)

Recorded 2026-12-14 ~10:35 PM ET. Nothing changed: no promo rows, pages or functions touched.

## Answer in one line

There is **one store** (`public.promotions`) with **two writers** (the manual admin page and the Brain plan 17 fire sale). The real problem is not two systems. It is that Brain fire-sale rows are written as **hidden coupons** (`requires_code = true` + a `FIRE-` code), so shoppers never see them as a price drop.

## Writers

| Writer | Code | What it writes |
|---|---|---|
| Manual page | `pages/admin/promotions.html` -> `js/admin/promotions/{index,api,modalEditor,renderTable}.js` | Any scope (`all` / `category` / `product`), types percentage / fixed / bogo / free-shipping, optional code, coupon landing page (`coupon_slug`, QR), coupon upgrade (VIP). |
| Brain fire sale (plan 17) | `supabase/functions/_shared/brainSiteActCore.ts` `site_fire_sale_preview/confirm/undo` (called from `brain-ebay-pulse`), `buildFireSalePromotion` | One product-scoped percentage row, default 20% / 14 days, code `FIRE-<SKU>-<date>-…`, `is_public = true`. It never sets `requires_code`, so the column default (true) applies. Undo sets `is_active = false` and reverts the decision. Undo refuses non-`FIRE-` rows. |
| Other writers of coupon-type rows | `coupon-upgrade`, `share-coupon`, `sms-*` functions, `submit-review` (`review_coupons`) | Per-person codes (SMS ~2,700 `scope_type = all` code rows, VIP upgrades, THANKS- review coupons in `review_coupons`). |

## Tables and views

- `promotions`: source of truth. Live counts: `all` percentage code rows 1,816 active + 887 inactive, `all` fixed code 136 active, `all` free-shipping code 1 active, `product` code 1 active (manual) + 2 inactive `FIRE-` (KK-0099), `category` auto 1 (`20% Off All Hats!!`, `is_active = true` but ended 2026-02-01, so date-filtered out everywhere; stale but harmless).
- `v_home_active_promo`: home banner. Only rows with `requires_code = false` **and** `code is null`, public, in window, newest end date, limit 1.
- `review_coupons` (THANKS-), `coupon_attempt_logs`, `coupon_upgrades`, `sms_v_coupon_cohorts`: coupon side tables, not touched by the Brain.
- No DB functions read `promotions`; all logic is in JS / edge functions.

## Readers

- **Product grid / product price:** `js/shared/promotions/promoFetch.js` (active + public, date window) -> `promoScope.js` -> `getBestProductDiscount` picks the **single best auto promo** per product. Auto = no code required.
- **Home:** `js/home/api.js`, `js/home/index.js`, `js/home/99cent.js` (auto promos only), plus `v_home_active_promo` banner and `js/admin/banners`.
- **Cart:** `js/shared/cart/cartTotals.js`: total = subtotal - autoDiscount - couponAmount. `cartRecommendations.js` (BOGO hints).
- **Coupon entry:** `promoCoupons.js` (client) and `create-checkout-session` (server): code must exist, be active, `requires_code` true, in window, under usage limit, min order met.
- **Brain sensor:** `brainSiteSensors.ts` `site_coupon` (usage, missing `direct15`).

## Overlap and conflicts

1. **Fire sales are invisible.** Because `requires_code` is true and a code is set, a fire sale is excluded from auto pricing, the grid, the home banner and `v_home_active_promo`. It only applies if a shopper types `FIRE-KK-…`, which nobody is told. The 2 past KK-0099 fire sales could not have moved sales.
2. **Stacking.** Auto promos never stack with each other (best one wins per product), but **one auto promo + one coupon do stack** in the cart (`subtotal - autoDiscount - couponAmount`). A fire-sale product could also get an SMS 15% / VIP code on top.
3. **Writer can only be told apart by the `FIRE-` code prefix** (`created_by` null on almost all rows). No campaign field exists yet for plan 59.
4. **The manual page shows Brain rows as ordinary editable rows**; nothing stops a manual edit of a live fire sale.
5. Server checkout trusts the client `discounted_price` for auto discounts (it re-validates coupons only). Not changed by this plan; noted as a risk for a later security pass.

## Recommendation (matches Justin's 2026-12-14 decisions, t197u)

**Source of truth:** keep `promotions` as the one store; `promotions.html` stays the manual page; delete nothing.

Phase 5 changes:

1. **Make fire sales automatic, not coupons:** `buildFireSalePromotion` sets `requires_code = false` and `code = null` so the grid, cart and banner apply it. Keep the `FIRE-` marker in `name` (e.g. `FIRE-KK-0099 20% off`) and in the new tag below, and change undo / caps / sensors to match on the tag instead of `code like 'FIRE-%'`.
2. **Tag:** add nullable `campaign_tag text` (and nullable `campaign_id uuid` for plan 59) to `promotions` (migration prefix `20270243`). Brain fire sales write `campaign_tag = 'brain_fire_sale'`.
3. **Read-only on the page:** `renderTable.js` / `modalEditor.js` show a "Brain fire sale" badge and disable edit/delete for `campaign_tag = 'brain_fire_sale'` (undo stays in Brain).
4. **Triggers and caps (automatic, logged with undo):**
   - At most **2** active Brain fire sales at once.
   - **20% for 14 days**, product scope only, site only (never eBay/Amazon, never Stripe objects).
   - Product: active, **0 site sales in last 30 days**, plenty of stock (sellable >= 5 and >= 60 days cover; tune in phase 5 from data), profit at 20% off still clears the plan 54 / plan 17 soft bar.
   - **Never stacked:** skip if any other active auto promo already covers the product (product, category or `all` scope). Coupon stacking at checkout stays as today (existing behavior; changing it would affect SMS/VIP codes).
   - Skip frozen coins (KK-0067, KK-0069, Lucky Set), DO-NOT-LIST is eBay-only so not a blocker for site, backorder SKUs allowed only if site stock rule passes.
   - One fire sale per product per 60 days; one active change per SKU (no overlap with revive / price levers).
5. **Activity:** `activityCopy.js` plain-English line for `site_fire_sale` ("20% off X on the site for 14 days: no site sales in 30 days, N in stock").
6. No customer email, SMS or push (plan 59).
