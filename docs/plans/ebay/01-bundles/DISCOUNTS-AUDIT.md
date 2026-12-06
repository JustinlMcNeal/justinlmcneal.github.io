# eBay ORDER_DISCOUNT audit (Beanies / Charms / Mix & match)

**Audited:** 2026-12-05 (API pull via Marketing `GET /promotion` + `GET /item_promotion/{id}`)  
**Scope:** RUNNING `ORDER_DISCOUNT` only. No membership changes applied (phase 9). Mix & match not expanded.

## Summary

| Promo | Promotion ID | Status | Rule | Listing count |
|---|---|---|---|---|
| Beanies - buy 2+ save 10% | `1116287599607@EBAY_US` | RUNNING | min qty 2 → 10% off order | 5 |
| Charms - buy 2+ save 10% | `1116296193607@EBAY_US` | RUNNING | min qty 2 → 10% off order | 5 |
| Mix & match - buy 2+ save 10% | `1116382710707@EBAY_US` | RUNNING | min qty 2 → 10% off order | 12 |

Active eBay listings in DB at audit time: **24**. Covered by at least one of the three RUNNING order discounts: **22**. Uncovered active gaps: **2** (`KK_0064`, `KK-0012`).

No other ORDER_DISCOUNT promotions were RUNNING / SCHEDULED / PAUSED / DRAFT / ENDED beyond these three.

## Beanies - buy 2+ save 10%

| Code | Listing ID | DB status | Price | Name |
|---|---|---|---|---|
| KK-0001 | 377129618512 | active | $19.99 | Ribbed Knit Earflap Beanie |
| KK-0016 | 377143627739 | active | $14.99 | Fuzzy Beanie |
| KK-0017 | 377143665432 | active | $13.99 | Cat Ear Beanie |
| KK-0022 | 377146294377 | active | $13.99 | Leaopard Print Beanie |
| KK-0035 | 377146255310 | active | $12.99 | Claire Black Cat Beanie |

**vs catalog:** Matches the intended beanie set from `setup-beanie-ebay-discounts.mjs`. All five member listing IDs resolve to active products. Ops note: growth plan previously flagged KK-0022 as ended on eBay while DB still says active — verify live offer before phase 9 if relying on it in the group.

## Charms - buy 2+ save 10%

| Code | Listing ID | DB status | Price | Name |
|---|---|---|---|---|
| KK-0008 | 377134702047 | active | $12.99 | Pear Drop Glitter Charm |
| KK_0066 | 377194469550 | active | $12.99 | 8-Ball Dice Charm Keychain |
| KK-0013 | 377245723509 | active | $12.99 | Cherry Bag Charm |
| KK-0059 | 377300355552 | active | $12.99 | Yogurt Cup Charm Keychain |
| KK-0023 | 377590225264 | active | $13.99 | Starry Bear Keychain |

**vs catalog:** Older charm/keychain core is covered. Newer charm-like singles live in Mix & match instead (see below). **Gap:** `KK_0064` Blue Bell Flower Charm is active on eBay and not in this promo (or any order discount).

## Mix & match - buy 2+ save 10%

| Code | Listing ID | DB status | Price | Name |
|---|---|---|---|---|
| KK-0002 | 377131571269 | active | $19.97 | Mini Tote - Heart Embossed |
| KK-0006 | 377194487652 | active | $24.97 | Celestial Round Bag |
| KK-0010 | 377143510077 | active | $18.99 | Vintage Celtic Chain Bracelet |
| KK-0028 | 377326095496 | active | $8.49 | Brass D Ring x3 |
| KK-0032 | 377326080162 | active | $8.99 | People Pin |
| KK-0039 | 377127470760 | active | $9.99 | Cherry Necklace |
| KK-0067 | 377636106571 | active | $12.99 | Elephant Four-Leaf Clover Good Luck Coin |
| KK-0069 | 377636107901 | active | $13.99 | Koi Fish Good Luck Coin |
| KK-0070 | 377636114709 | active | $19.99 | Women's Hooded Knit Balaclava with Pom Pom |
| KK-0071 | 377636104023 | active | $10.99 | Latte Cup Charm Keychain |
| KK-0072 | 377636116160 | active | $9.99 | Gummy Bear Charm Keychain |
| KK-0073 | 377636110049 | active | $13.99 | Heart Carabiner Keychain |

**vs catalog:** 12 members, all active in DB. Charm-adjacent members here (KK-0071 / KK-0072 / KK-0073) are **not** in the Charms promo. Per locked decisions, **do not expand** this promo’s membership in this plan.

## Gaps (active catalog not in any of the three)

| Code | Listing ID | Price | Notes |
|---|---|---|---|
| **KK_0064** | 377636426744 | $10.99 | Blue Bell Flower Charm Keychain. Relisted single (ops). Natural Charms-group candidate for phase 9 — not Mix expansion. |
| **KK-0012** | 377143531211 | $15.99 | Metal Gear Fidget Chain. Not in Beanies/Charms/Mix. Leaving out of Mix & match per lock; phase 9 decides whether any action is needed. |

## 2-pack / bundle SKUs (context for phase 9)

| Code | ebay_status | listing | Note |
|---|---|---|---|
| KK-0059B | not_listed | — | Yogurt 2-pack product exists; not on eBay yet at audit time |
| KK-0034B | not_listed | — | Coin set; do not list (plan lock) |
| KK-0016B / KK-0017B | — | — | No product rows yet at audit time |

When 2-packs go live, phase 9 should avoid stacking them confusingly into Beanies/Charms buy-2 (dedicated 2-pack price is the intended path).

## Phase 9 handoff (no apply yet)

1. Keep Beanies + Charms buy-2 RUNNING as the strong groups.
2. Leave Mix & match membership as-is (no expansion).
3. Decide whether to add **KK_0064** to Charms only.
4. Decide whether **KK-0012** stays uncovered (preferred vs expanding Mix).
5. When 2-pack SKUs exist: confirm they are not double-stacked on these order discounts; adjust volume tiers on singles only if they conflict.

## Phase 9 decision + apply (2026-12-06)

**Verified via** Marketing `GET /item_promotion/{id}` after `PUT` on Charms (HTTP 204). Evidence: `tmp/phase9-align-verify.json`.

| Decision | Action | Result |
|---|---|---|
| Beanies buy-2 | Keep RUNNING; membership unchanged | RUNNING; 5 listings (KK-0001 / 0016 / 0017 / 0022 / 0035) |
| Charms buy-2 | Keep RUNNING; **add KK_0064 only** | RUNNING; 6 listings incl. `KK_0064` `377636426744` |
| Mix & match | Do **not** expand | RUNNING; same 12 listing IDs as phase 8 |
| 2-pack SKUs | Do **not** add to Beanies / Charms / Mix | `KK-0016B` `377707627098`, `KK-0017B` `377707625653`, `KK-0059B` `377707624776` stay outside all three ORDER_DISCOUNT promos |
| KK-0012 | Leave uncovered | Still not in Beanies / Charms / Mix (avoids Mix expansion) |
| Volume tiers on singles | No change | KK-0001 / KK-0016 / KK-0017 still buy-2 @ 10%. Same-SKU volume still costs more than the dedicated 2-pack ($25.18 / $26.98 vs $24.99), so no undercut / no tier edit |

No new storewide markdown. Mix & match membership not expanded.
