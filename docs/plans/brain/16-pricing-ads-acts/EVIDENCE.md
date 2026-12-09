# KK Brain pricing and ads — evidence

## Phase 11 — Apply and deploy (2026-12-09)

Owner go: Justin, 2026-12-09 (relayed via cursor-auto dispatch, "Go phas 11"). Phase 11 only; no price, ad, or offer write.

- **Function count:** `supabase/config.toml` has 18 `[functions.*]` blocks (unchanged; no new function).
- **Migration:** `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270203_brain_act_log_price.sql` → `APPLIED (rows=0)`. Columns now live on `public.brain_act_log`: `before_price_cents` integer, `after_price_cents` integer, `before_ad_pct` numeric, `after_ad_pct` numeric.
- **RLS audit:** `--audit-rls brain_act_log` → `RLS_AUDIT_PASSED` (RLS on; policies brain_act_log_admin_select, brain_act_log_service_role_all; anon/PUBLIC denied, authenticated SELECT-only; non-admin SELECT 0 rows; REST anon probe 401).
- **Deploy:** `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` → Deployed. brain-ebay-pulse not deployed.
- **401 probes** (POST `{"mode":"price_preview"}` to /functions/v1/brain-safe-act):
  - Unauthenticated → **401** `{"ok":false,"error":"unauthorized","reason":"Sign in as admin first."}`
  - Forged unsigned (`alg: none`) `service_role` JWT → **401** same body.
- Not done: no live act, `price_auto` not enabled, no `supabase db push`.



## Phase 12 — Live smoke on one listing (2026-12-09, in progress)

Owner go: Justin, 2026-12-09 (relayed via cursor-auto dispatch). Target **KK-0001** (Ribbed Knit Earflap Beanie), eBay listing 377129618512, lever `ebay_price`, $19.99 -> $20.99 (+$1; "by $1" read as a raise). Justin clicks Confirm and later Undo himself; Smojo does not call `price_confirm` / `price_undo` / `price_auto`.

### Step 1 — price_preview (DB-only), 2026-12-09 ~5:20 PM ET

- Script: `node scripts/brain/16-pricing-ads-acts-p12-preview.mjs` (admin JWT minted + signed out; no tokens printed).
- Settings at run: `acts_enabled` true, `act_type_enabled.ebay_price_act` true, `daily_caps.ebay_price_act` 10000. Do-not-list: `ebay_do_not_list = false`.
- Result: HTTP 200 ok, `marketplace_calls: 0`, `is_test: true`. Stored `products.ebay_price_cents` still 1999 after preview.
  - notification_id (bell): `25cb52a9-384a-4595-8e6b-bccf7b38b263`
  - decision_id: `8294f35a-d2e6-4daa-98bb-253b25be0da9`
  - dedupe_key: `2026-12-09-smoke:price_draft:ebay_price:1d76d383-c172-4879-a29c-fecb267c9998:2099`
  - before 1999 -> after 2099; ad 12% unchanged; floor profit $5.70 at $20.99 (break-even $13.37), reason ok, no flags; canonical lever `price`, window 21 days; call `ebay-manage-listing update_offer` on offer `154369851011`.
- Variant caveat: KK-0001 is a 3-variant group (`KK-0001-GROUP`). `products.ebay_offer_id` = 154369851011 (CREAM per dispatch). Dispatch lists BLACK = 154369849011, PINK = 154369854011. `v_inventory_channel_sync_candidates` shows all three variants (BLACK / CREAM / PINK) with offer 154369851011, so that view's per-variant offer ids don't match the dispatch. Confirm is expected to move only offer 154369851011.

### Pending (owner)

- Justin: Confirm in the bell -> read back the live price of each variant (BLACK / CREAM / PINK) -> Undo -> second read-back. Record the act id(s) and per-variant prices here. Phase 12 is Done only after both directions are verified.

### Step 2 — first Confirm failed (2026-12-09 5:30 PM ET)

- Act `dfdf5707-7491-4fd2-a34a-d9a5ed4d8fc0` status failed: `price_write_failed: STALE_OFFER_RELINK_REQUIRED: This eBay offer no longer matches the local SKU linkage...`. Our own guard in ebay-manage-listing refused it; no eBay write. Cause: `products.ebay_sku` is null so the draft sent the product code `KK-0001` as the expected SKU (live offer SKU is `KK-0001-CREAM`), and only the cream offer was targeted. Live read-back then: cream / black / pink all $19.99.
- Fix (not committed): brain-safe-act + `_shared/brainPriceAct.ts` now resolve every active variant offer of the listing from `ebay_listing_inventory_cache` and call `update_offer` once per offer with `expectedSku` = that variant's SKU. Undo does the same. A mid-way failure rolls back the variants already changed; unresolved variants refuse before any decision change. New selftest `scripts/brain/16-pricing-ads-acts-variants-selftest.mjs` 15/15; plan 16 p4-p8, plan 14 p7/p8, plan 15 p6 pass. Deployed brain-safe-act v13 (`--no-verify-jwt`); ebay-manage-listing unchanged (v118).

### Step 3 — second Confirm applied + read-back (2026-12-09 5:38 PM ET)

- Act `899de2c7-6f6d-4b77-8a75-61b368165856`: status **applied**, before 1999 -> after 2099, error none. Variant offers on the act row: cream 154369851011, black 154369849011, pink 154369854011.
- Decision `8294f35a-d2e6-4daa-98bb-253b25be0da9` = acted; bell `25cb52a9-384a-4595-8e6b-bccf7b38b263` acted_at 5:38 PM ET.
- Experiment `e6051d9b-eac3-4255-b538-8ef587d700f8` active, lever price, linked to act 899de2c7.
- Live read-back (read-only `get_offers` per variant SKU): cream 154369851011 **$20.99**, black 154369849011 **$20.99**, pink 154369854011 **$20.99** (all PUBLISHED, listing 377129618512). Stored `products.ebay_price_cents` = 2099.
- Kill switch: newest act is applied, so the consecutive real-write-failure streak is 0 of 3; `acts_enabled` true.
- Still pending: Justin runs Undo, then a second read-back of all 3 variants (expect $19.99 each). Phase 12 stays in progress until both directions are verified.

### Step 4 — Undo + second read-back (2026-12-09 5:40 PM ET)

- Undo act `39260914-f208-4f68-a90c-2fa4213a4e85` (undo_of `899de2c7-6f6d-4b77-8a75-61b368165856`): status **applied**, before 2099 -> after 1999, error none. Variant offers on the row: cream 154369851011, black 154369849011, pink 154369854011.
- Original act `899de2c7` is marked **undone**. Decision `8294f35a` = reverted. Experiment `e6051d9b` = reverted (outcome revert, closed_reason price_undo).
- Live read-back (read-only `get_offers`): cream 154369851011 **$19.99**, black 154369849011 **$19.99**, pink 154369854011 **$19.99**. Stored `products.ebay_price_cents` = 1999.
- Kill switch: no failed act newer than the applied undo; consecutive real-write-failure streak 0 of 3; `acts_enabled` true.
- Display check: bell Recent acts renders the undo row as "ebay_price: $20.99 → $19.99" (correct). The Brain page **Acts tab** (`js/admin/brain/acts.js`) has no price-act label: the row shows only "undo · ebay_price_act · KK-0001" with no before/after; its Undo confirm prompt says "restores the previous quantity" and its result line would read "KK-0001 ? → ?". Display-only, no live effect. Fixed afterwards in js/admin/brain/acts.js (price / ad rate / Best Offer labels, lever-aware Undo prompt, real before and after in the result line); owner ok 2026-12-09 5:45 PM ET.
- Both directions verified on KK-0001 (confirm $19.99 -> $20.99 on 3 variants; undo back to $19.99 on 3 variants).
