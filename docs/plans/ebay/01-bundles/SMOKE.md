# eBay bundles — Phase 13 smoke

**Checked:** 2026-12-05 (UTC `2026-12-06T00:08:38Z`)  
**Method:** Inventory + Marketing API (read-only). Evidence: `tmp/phase13-smoke.json`.  
**Script:** `scripts/supabase/tmp-phase13-smoke-2packs.mjs`

## Verdict

**ALL PASS** — no unexplained fails.

## 2-pack listings

| Code | Listing ID | Price | Qty (live offers) | Photos | Status | Result |
|---|---|---:|---|---:|---|---|
| KK-0017B Cat Ear | [377707625653](https://www.ebay.com/itm/377707625653) | $24.99 | Grey `KK-0017B` qty **1** | 10 | ACTIVE / PUBLISHED | **PASS** |
| KK-0016B Fuzzy | [377707627098](https://www.ebay.com/itm/377707627098) | $24.99 | BLAWHI / BLAGRN / WHIPIN qty **1** each | ≥4 per child (group 6) | PUBLISHED ×3 | **PASS** |
| KK-0059B Yogurt | [377707624776](https://www.ebay.com/itm/377707624776) | $19.99 | PNKYEL **10**, LTBWHI **3** | ≥2 per child | PUBLISHED ×2 | **PASS** |

Checks per listing: DB `ebay_listing_id` + `active`, published offer price, qty ≥ 1 on at least the expected variants, and ≥1 product image.

## ORDER_DISCOUNT promos

| Promo | Promotion ID | Status | Members | 2-packs inside? | Result |
|---|---|---|---:|---|---|
| Beanies - buy 2+ save 10% | `1116287599607@EBAY_US` | **RUNNING** | 5 | no | **PASS** |
| Charms - buy 2+ save 10% | `1116296193607@EBAY_US` | **RUNNING** | 6 (incl. KK_0064) | no | **PASS** |
| Mix & match - buy 2+ save 10% | `1116382710707@EBAY_US` | **RUNNING** | 12 | no | **PASS** |

Mix membership unchanged vs phase 8/9. Dedicated 2-pack listing IDs are not members of any of the three order discounts.
