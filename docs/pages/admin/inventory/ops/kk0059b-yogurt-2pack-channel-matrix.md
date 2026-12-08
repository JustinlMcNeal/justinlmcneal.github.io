# Ops: KK-0059B Yogurt Cup Charm 2-Pack — Channel Matrix

## Summary

Marketplace-only fixed color **2-packs** for Yogurt Cup Charm Keychains. Website sells singles (`KK-0059`) only. Bundle product is hidden (`is_active=false`).

Amazon family is a separate **KEYCHAIN** variation parent (not under `KK-0059-PARENT`).

## Locked catalog

| SKU | Role | Website | eBay | Amazon | Price | Stock model |
|-----|------|---------|------|--------|-------|-------------|
| KK-0059 | Color singles (Pink / Yellow / Light Blue / White) | Yes | Existing listing | Variation children under `KK-0059-PARENT` | $10.99 | Own stock |
| KK-0059B | 2-pack product shell | **No** (`is_active=false`) | Variation group `KK-0059B-GROUP` · listing `377707624776` @ **$19.99** free ship | Parent shell + combo children | Site $17.99 / eBay $19.99 | Virtual BOM |
| KK-0059B-PNKYEL | Pink & Yellow combo | — | Child (qty = virtual avail) | Variation child | eBay $19.99 | 1× Pink + 1× Yellow |
| KK-0059B-LTBWHI | Light Blue & White combo | — | Child (qty = virtual avail) | Variation child | eBay $19.99 | 1× Light Blue + 1× White |

## Inventory

- Virtual rules per combo variant; parent on-hand stays **0**
- Available packs: `min(component available qty)` via live virtual bundle
- Live deduction enabled for both combo variants (global virtual mode = live)
- Returns: restock **components**, never invent parent stock

## Amazon seller SKUs

Product type: **`KEYCHAIN`** · theme: **`COLOR_NAME`** · item type: **`key-chains`**

| Role | Seller SKU | Color | FBM qty target (approx) |
|------|------------|-------|-------------------------|
| Parent shell | `KK-0059B-PARENT` | — | — |
| Child | `KK-0059B-PNKYEL` | Pink & Yellow | ~10 |
| Child | `KK-0059B-LTBWHI` | Light Blue & White | ~3–4 (reserved may lower available) |

## Scripts

- Create SKU/BOM: `node scripts/supabase/setup-kk0059b-yogurt-2pack.mjs`
- Compose/upload pair images: `node scripts/supabase/compose-upload-kk0059b-images.mjs`
- Enable live: `node scripts/supabase/enable-kk0059b-bundle-live.mjs`
- Seed/submit Amazon + map/qty: `node scripts/supabase/seed-submit-kk0059b-amazon.mjs`
- Push eBay variation group: `node scripts/supabase/push-kk0059b-ebay-listing.mjs`

## Launch status (2026-08-05)

- Product + BOM + live deduction: **done**
- Pair images composed/uploaded: **done**
- Amazon drafts preview VALID → live submit **ACCEPTED** (parent + both children)
- FBM qty pushed: PNKYEL **10**, LTBWHI **3** (channel available; Light Blue reserved lowers pack floor vs on-hand 4)
- ASINs / BUYABLE: pending Amazon catalog indexing (local sync shows SKUs present, empty status, no ASIN yet — normal right after ACCEPTED)

## Follow-ups

- [ ] Re-sync after indexing; confirm ASINs / buyable in Seller Central
- [x] eBay push for 2-packs (2026-12-05 — `377707624776`, PNKYEL 10 + LTBWHI 3 @ $19.99 free ship)
- [ ] Optional website enable later (`is_active=true`) if desired
- Verify: `node scripts/supabase/verify-kk0059b-yogurt-2pack.mjs`
