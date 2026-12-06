# Beanie singles CTA + two-item photos (phase 10)

**Applied:** 2026-12-06
**Scope:** KK-0001 / KK-0016 / KK-0017 singles + KK-0016B / KK-0017B 2-packs. Charms not touched.

## CTA copy

- Singles: **Buy 2+ beanies, save 10%** callout (auto at checkout).
- KK-0017 also points at Grey 2-pack [`377707625653`](https://www.ebay.com/itm/377707625653).
- KK-0016 also points at Fuzzy 2-pack [`377707627098`](https://www.ebay.com/itm/377707627098).
- KK-0001: buy-2 only (no dedicated 2-pack SKU).
- 2-pack pages: dedicated pack callout + free shipping; singles still get buy-2.
- Idempotent marker: `<!-- kk-bundles-beanie-cta-v1 -->`.

## Two-item photos

| Key | Status | URL / reason |
|---|---|---|
| kk-0017b-grey | uploaded | https://yxdzvzscufkvewecvagq.supabase.co/storage/v1/object/public/products/gallery/1796515448970-kk-0017b-grey-2pack.png |
| kk-0016b-blawhi | uploaded | https://yxdzvzscufkvewecvagq.supabase.co/storage/v1/object/public/products/gallery/1796515450754-kk-0016b-blawhi-2pack.png |
| kk-0016b-whipin | uploaded | https://yxdzvzscufkvewecvagq.supabase.co/storage/v1/object/public/products/gallery/1796515452851-kk-0016b-whipin-2pack.png |
| kk-0016b-blagrn | uploaded | https://yxdzvzscufkvewecvagq.supabase.co/storage/v1/object/public/products/gallery/1796515454200-kk-0016b-blagrn-2pack.png |
| kk-0001-black | uploaded | https://yxdzvzscufkvewecvagq.supabase.co/storage/v1/object/public/products/gallery/1796515455708-kk-0001-black-2pack.png |

Promotion rule: on singles, pair shot inserted after hero; on 2-packs, pair shot(s) set as main / variant image.

### Skip / stock notes

- KK-0017 Grey avail ≥ 2 → Grey×2 composite for single + KK-0017B.
- KK-0016 Black/White, White/Pink, Black/Green avail ≥ 2 → same-color composites for KK-0016B (+ one promoted on KK-0016 single).
- KK-0001 Black avail ≥ 2 → Black×2 buy-2 visual on KK-0001; Cream/Pink out so no mixed-color pair photo.
- No compose skips in this run.

## Results

| Code | Surface | CTA changed | Photo changed | Notes |
|---|---|---|---|---|
| KK-0001 | group | yes | yes | inserted before final </div>; inserted pair photo(s) after hero |
| KK-0016 | group | yes | yes | inserted before final </div>; inserted pair photo(s) after hero |
| KK-0017 | group | yes | yes | inserted before final </div>; inserted pair photo(s) after hero |
| KK-0016B | group | yes | yes | appended; set pair photo(s) as main |
| KK-0017B | item | yes | yes | appended; set pair photo(s) as main |

Live eBay inventory descriptions/images updated. Verified `itm.ebaydesc.com` for all five listing IDs shows the CTA marker (2026-12-06). Pair photos are on inventory imageUrls (2-packs as main; singles after hero). KK-0001 Cream/Pink out — no mixed-color pair photo beyond Black×2.
