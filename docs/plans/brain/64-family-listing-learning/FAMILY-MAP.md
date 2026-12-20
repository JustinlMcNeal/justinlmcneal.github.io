# KK Brain family listing learning — family map

Plan: [brain/64-family-listing-learning](README.md) · Phase 2 · Written 2026-12-20

## Summary

Tight product-type families for family listing learning. One row per eBay listing; a variation group counts as **one** listing. Packs are their own family. Source: README "Phase 1 findings" (live 2026-12-16), re-checked read-only against `products` on 2026-12-20. The same rows are seeded into `brain_family_members` by the NOT APPLIED migration `supabase/migrations/20270252_brain_family_listing_learning.sql`.

## Rules reflected

- Family key is the product type. eBay category id is a hint only.
- Packs are their own tight family (a beanie 2-pack is not a single beanie).
- Variation groups are in, as one listing each.
- Frozen coins KK-0067, KK-0069, Lucky Set KK-0067-0069B: **teach only** (observational priors). They never receive a transfer write and cannot teach a `target_keep`.
- Do-not-list SKUs are fully out, including as teachers (see [DO-NOT-LIST.md](../01-foundation/DO-NOT-LIST.md)). None of the mapped listings is do-not-list.
- 0-stock SKUs never receive a write.
- Amendment 2026-12-20: a plan 67 `target_keep` teaches, with no 200-impression floor. `inconclusive`, `neutral_keep`, `neutral_revert`, and `not_enough_traffic` never teach. A family-watch harm demotes the pattern. Photo priors cover main-image swap and unused-real append only. Levers: titles, descriptions, photos, category, specifics. No price, ads, or Best Offer.

## Family map

| Family key | Pack | Members (G = variation group, counted as one listing) | Role |
|---|---|---|---|
| beanie | no | KK-0016 (G), KK-0017 (G), KK-0022 (G), KK-0035, KK-1012 (G), KK-1013 | eligible |
| earflap_beanie | no | KK-0001 (G) | eligible |
| balaclava | no | KK-0070 (G) | eligible |
| beanie_pack | yes | KK-0016B (G), KK-0017B | eligible |
| charm_keychain | no | KK_0064, KK_0066, KK-0008, KK-0013, KK-0023 (G), KK-0045 (G), KK-0051 (G), KK-0059 (G), KK-0071, KK-0072 (G), KK-1052 | eligible |
| charm_pack | yes | KK-0059B (G) | eligible |
| wristlet_keychain | no | KK-0041 (G), KK-0042 (G), KK-0043 (G), KK-1053 | eligible |
| carabiner_keychain | no | KK-0073 | eligible |
| coin | no | KK-0067, KK-0069 | teach only (frozen) |
| coin_pack | yes | KK-0067-0069B | teach only (frozen) |
| coin_pack | yes | KK-0067B | held out (see note) |
| bag | no | KK-0002 (G), KK-0006 (G), KK-0020 | eligible |
| bracelet | no | KK-0010 (G), KK-0014 (G) | eligible |
| necklace | no | KK-0015, KK-0039 | eligible |
| belt | no | KK-0029, KK-0031 | eligible |
| pin | no | KK-0032 | eligible |
| plush | no | KK-0009, KK-0046 | eligible |
| hardware | no | KK-0018 (G), KK-0019, KK-0028, KK-0099 | eligible |
| fidget | no | KK-0012 (G) | eligible |

Totals (2026-12-20): 48 active eBay listings with a listing id, 22 variation groups. Phase 1 counted 47; KK-0067B ("2-Pack Elephant Four-Leaf Clover Good Luck Coin") was listed after phase 1 (products updated 2026-12-17).

## Holds and notes

- Near-duplicates, held until the owner marks the canonical listing: KK-1012 vs KK-0017 (beanie); KK-0028 vs KK-0099 (hardware).
- `site_stock` 0 on 2026-12-20 (never receive a write): KK-0001, KK-0012, KK-0016B, KK-0017B, KK-0035, KK-0059B, KK-0067-0069B, KK-0067B.
- [NEEDS REVIEW] KK-0067B is a coin 2-pack that is not named in the frozen-coin lock. It is seeded as `excluded` (held out of transfers and teaching) until the owner says whether it is frozen or eligible. It is 0 stock today, so it cannot receive a write either way.
- Thin families (one listing) cannot transfer inside the family: earflap_beanie, balaclava, charm_pack, carabiner_keychain, pin, fidget.

## Verification

- [x] Every phase 1 family member is present (checked against README "Phase 1 findings").
- [x] Live check 2026-12-20: 48 active listings with a listing id, 22 with `ebay_item_group_key`.
- [ ] Owner call on KK-0067B.
