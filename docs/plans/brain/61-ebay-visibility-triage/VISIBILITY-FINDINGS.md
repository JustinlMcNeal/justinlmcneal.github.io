# Audit: eBay visibility findings (plan 61 phase 1)

## Summary

Read-only triage of the 47 listable active eBay listings (`ebay_status='active'`, listing id set, `ebay_do_not_list=false`), run 2026-12-15 (ET) through `scripts/supabase/brain-exec-sql.mjs` SELECTs only. No eBay call, no listing write, no SQL apply.

- Cohort A (>= 500 impressions): **11 listings**, 10,737 impressions, 37 views (0.34%). Their problem is the click, not search.
- Cohort B (< 50 impressions): **25 listings** (10 with zero), 164 impressions, 9 views. Their problem is search placement and listing state.
- **Verdict on 45230 vs 45237: neither category nor title length explains the gap.** The average gap (622 vs 234) comes from 4 in-stock winter beanies in December. Inside each category the spread is wider than between them (45230 median 325, 45237 median 2). Average name length is about the same (23 vs 25 chars).
- **Data caveat 1:** `brain_ebay_listing_traffic` holds only **2 days** (2026-12-13 and 2026-12-14), all fetched 2026-12-15 01:30 ET. The README "30 days" baseline is really a 2-day window. Its "8 units = 15% of 54 views" ratio mixes a 30-day sales count with 2 days of views, so it is not valid.
- **Data caveat 2:** the DB has no live eBay title. `v_brain_listing_health.title_len` is `length(products.name)`, the site name. Live eBay titles are only in `brain_act_log` for SKUs that plans 49 touched (KK-0013 68 chars, KK-0071 80, KK-0073 69, KK-0069 72). They are much longer than the site names, so the README title-length rows describe site names, not eBay titles.

## Audit Status

- [x] Findings documented (phase 1)
- [ ] Fixes planned (phases 2-3 queue + probe)
- [ ] Fixes completed (phase 5 capped category/aspects)

## Dependency checks (hard-stop gate)

- [x] Plan 37 Status `Done (2026-12-15)`; plan 60 Status `Done (2026-12-15)`
- [x] Plans 33 `Done (2026-12-14)`, 44 `Done (2026-12-15)`, 49 `Done (2026-12-13)`, 51 `Done (2026-12-14)`
- [x] `brain_ebay_listing_traffic` (table), `v_brain_traffic_summary`, `v_ebay_listing_workspace`, `v_brain_listing_coverage` (views) exist in `public`

## Baseline re-run (2026-12-15 ET, traffic import window 2026-12-13..14)

| Fact | README (earlier 2026-12-15) | Today |
|---|---|---|
| Listable active eBay listings | 46 | 47 (KK-1053 created 2026-12-15) |
| Impressions / views | 13,924 / 54 (0.39%) | 13,924 / 54 (0.39%) (raw `brain_ebay_listing_traffic` sum 13,925; 1-impression difference not investigated) |
| eBay units sold 30d (`v_ebay_listing_workspace.sold_qty_30d`) | 8 | 8 |
| Cohort A >= 500 imp | 11 hold 10,737 (77%), 37 views | 11 hold 10,737 (77%), 37 views |
| Cohort B < 50 imp | 24 (9 zero), 9 views | 25 (10 zero), 9 views, 164 imp |
| Mid 50-499 imp | - | 11 |
| Site-name length < 40 chars | 42 of 46 | 43 of 47 |
| Name length buckets (avg imp) | <20: 295 (15); 20-39: 270 (27); 40-59: 641 (3); 60+: 289 (1) | <20: 295 (15); 20-39: 260 (28); 40-59: 641 (3); 60+: 289 (1) |
| Daily totals | - | 2026-12-13: 7,540 imp / 21 views; 2026-12-14: 6,385 imp / 33 views |

## Category 45230 vs 45237

| Category | Listings | Imp | Avg | Median | Views | CTR | In A | In B | Avg name len |
|---|---|---|---|---|---|---|---|---|---|
| 45230 (beanies/hats) | 10 | 6,216 | 622 | 325 | 26 | 0.42% | 4 | 5 | 23 |
| 45237 (keychains/charms) | 21 | 4,913 | 234 | 2 | 18 | 0.37% | 6 | 11 | 25 |

- 45230: the 4 listings with eBay cached qty > 0 (KK-0017, KK-0001, KK-0016, KK-0070) average 1,460 imp. The 5 in cohort B are KK-0022 and KK-0035 (eBay qty 0), KK-0016B (new 2-pack, no cache row), KK-1012 (near-duplicate of KK-0017), KK-1013 (low images).
- 45237: 6 listings >= 500 imp sit next to 11 under 50. The 11 are mostly low-image listings, items that may be in the wrong category (clasp hooks, D-ring, plushies) and one new listing.
- Click-through is about the same (0.42% vs 0.37%), so the category does not change how many searchers click.
- **Conclusion:** the average gap is seasonal demand for beanies plus listing state (stock, images, duplicates). Category id alone and title length do not explain it. Phase 5 category fixes should target the items that look miscategorised (below), not move whole groups between 45230 and 45237.

## Item specifics (aspects) and policies: what is and is not available read-only

- **Required aspects per category** come from `ebay_category_cache.aspects` (each entry has `required` true/false only; the cache has **no recommended flag**, so recommended vs optional cannot be told apart):
  - 45230: Style, Brand, Color, Size, Department (24 aspects cached)
  - 45237: Brand, Type, Color, Department (22)
  - 169291: Brand, Exterior Material, Style, Exterior Color, Department (42)
  - 155101: Style, Brand, Type (45) · 262003 and 261987: Brand, Style, Type · 3003: Brand, Color, Size · 50677: Type, Brand · 230: Brand · 175662, 3628, 234: none required
  - Category names are not cached (stored as "Category NNN")
- **Aspects present vs missing on each live listing: NOT available read-only.** No DB table stores the listing's aspects. The repo's only read is the `ebay-manage-listing` `get_item` / `list_items` GETs, and there is no existing read-only script that calls them. Phase 1 did not build a new authenticated eBay caller. Phase 3 (or phase 5 before any fix) must read `get_item` per SKU and diff it against the required list above.
- **Shipping / return policy ids per listing: NOT available read-only.** These are not stored in DB (only `get_policies` / offer GET on eBay). The only ids in repo are the two shipping policies hard-coded in `ebay-growth-quick-wins.mjs` (handling-time script). The same `get_offers` read in phase 3 should record `listingPolicies` per offer.
- **Quantity:** `ebay_listing_inventory_cache.available_qty` (cached offer qty) where a cache row exists; 22 of 47 listings have no cache row (`n/c`). Site stock is shown for context.

## Plan 33 reuse for the rank probe

- Stores: `brain_market_imports`, `brain_market_comps` (source, sku, title, `keywords[]`, price, sold/listed qty, views, observed_on), views `v_brain_market_comps_live`, `v_brain_market_price_position`, `v_brain_market_title_gaps` (sku, keyword, comp_hits), `v_brain_market_own_demand`.
- Today: 1 import, 1 comp row (own_sales, test, voided). The comps, price-position and title-gap views are **empty**, and own_demand has 10 rows.
- Allowed sources (plan 33 POLICY): own orders and analytics, official eBay APIs for our own account, and pasted Seller Hub or Terapeak exports.
- **For phase 3:** no stored keyword or rank exists to reuse. The probe should write its Browse-API results as `brain_market_comps` rows (new `source`, `keywords[]` = primary keyword, `raw` = position) or in its own table keyed the same way. That way `v_brain_market_title_gaps` and price position light up from the same data. Primary keyword must come from the live eBay title front (via `get_item`), not `products.name`.

## Findings

### Finding 1: Cohort A loses clicks, not impressions
**Severity:** High
**Status:** Open
**Issue:** 11 listings hold 77% of impressions at 0.34% CTR. KK-0059 has 840 imp and 0 views; KK-0017 has 1,863 imp and 3 views; KK-0016 has 1,359 and 2; KK-0059B has 856 and 1; KK-0072 has 543 and 1.
**Recommended Fix:** title front (plan 49) for KK-0017, KK-0016, KK-0059, KK-0072; photo (plan 51) for KK-0059B and KK_0064; price (plan 54) for KK-0013. Hints only; no change in this plan.
- [ ] Phase 3: write hint rows for owners 49/51/54

### Finding 2: Cohort B is mostly listing state, not title
**Severity:** High
**Status:** Open
**Issue:** of the 25 listings: 9 have the `low_image_count` flag (photo) and 5 look miscategorised (KK-0018, KK-0019, KK-0009 in 45237; D-ring split across 3628 KK-0028 and 45237 KK-0099). 4 need an aspects check (KK-0031, KK-0029 belts with required Size; KK-0020; KK-0051). 3 are stock problems (KK-0035 and KK-0012 out of stock, KK-0022 eBay qty 0 vs site 1). 3 are new or duplicates (KK-1053, KK-0016B, KK-1012). 1 is title front (KK-0032).
- [ ] Phase 5: verify category/aspects with `get_item` before any capped fix
- [ ] Route KK-0022 qty mismatch to qty sync (plan 48), not a listing edit

### Finding 3: Baseline window and title data are not what the README assumed
**Severity:** Medium
**Status:** Open
**Issue:** only 2 traffic days are stored, and title length is the site name.
- [ ] Phase 2 view: label the window by the actual traffic day count; wait for >= 7 days before acting on lost clicks
- [ ] Phase 3: store the live eBay title (from `get_item`) for title-front scoring

## Per-listing table (all 47; cause and owner for cohorts A and B)

Cause values: category, aspects, title front, price, photo, policy, other. Owner: 49 text, 51 photo, 54 price, `61 phase 5` category/aspects, `none` = no optimizer lever (stock, new, frozen, duplicate). Title data = site name (`products.name`), not the live eBay title. Aspects present/missing and policy ids: not available read-only (see above). Frozen coins KK-0067, KK-0069 and KK-0067-0069B are read-only. Do-not-list SKUs are excluded.
| Code | Cohort | Cat | Name len | Name (first 40) | Price | Imp | Views | CTR | eBay qty (cache) | Site stock | Low img | Cause | Owner | Evidence |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| KK-0017 | A | 45230 | 14 | Cat Ear Beanie | 13.99 | 1863 | 3 | 0.16% | 5 | 6 |  | title front | 49 (2nd: 51) | CTR 0.16% on 1,863 imp; site name 14 chars, live eBay title not in DB |
| KK-0001 | A | 45230 | 26 | Ribbed Knit Earflap Beanie | 19.99 | 1625 | 9 | 0.55% | 2 | 2 |  | other | none | CTR 0.55% (top of beanies); eBay qty 2 = stock watch |
| KK-0016 | A | 45230 | 12 | Fuzzy Beanie | 14.99 | 1359 | 2 | 0.15% | 9 | 10 |  | title front | 49 (2nd: 51) | CTR 0.15% on 1,359 imp; site name 12 chars |
| KK-0070 | A | 45230 | 42 | Women's Hooded Knit Balaclava with Pom P | 19.99 | 994 | 5 | 0.50% | 11 | 11 |  | other | none | CTR 0.50%, 42-char name; no fix signal |
| KK-0067 | A | 175662 | 40 | Elephant Four-Leaf Clover Good Luck Coin | 12.99 | 929 | 4 | 0.43% | 6 | 8 |  | other (frozen coin) | none | CTR 0.43%; frozen, read-only |
| KK-0059B | A | 45237 | 32 | Yogurt Cup Charm Keychain 2-Pack | 19.99 | 856 | 1 | 0.12% | 12 | 0 | yes | photo | 51 (2nd: 54) | CTR 0.12%; low_image_count flag; 2-pack at 1999 |
| KK-0059 | A | 45237 | 25 | Yogurt Cup Charm Keychain | 12.99 | 840 | 0 | 0.00% | 25 | 27 |  | title front | 49 (2nd: 51) | 840 imp, 0 views |
| KK_0066 | A | 45237 | 26 | 8-Ball Dice Charm Keychain | 12.99 | 634 | 4 | 0.63% | 10 | 10 |  | other | none | CTR 0.63%; no fix signal |
| KK_0064 | A | 45237 | 31 | Blue Bell Flower Charm Keychain | 10.99 | 558 | 6 | 1.08% | 3 | 3 | yes | photo | 51 | CTR 1.07% (best in A) but low_image_count flag |
| KK-0072 | A | 45237 | 25 | Gummy Bear Charm Keychain | 9.99 | 543 | 1 | 0.18% | 11 | 11 |  | title front | 49 (2nd: 51) | CTR 0.18% on 543 imp |
| KK-0013 | A | 45237 | 16 | Cherry Bag Charm | 12.99 | 536 | 2 | 0.37% | 6 | 6 |  | price | 54 | CTR 0.37%; live title already 68 chars (plan 49 applied 2026-12-09) |
| KK-0023 | mid | 45237 | 20 | Starry Bear Keychain | 13.99 | 453 | 0 | 0.00% | 5 | 5 |  | - | - | mid cohort, not triaged in phase 1 |
| KK-0069 | mid | 175662 | 23 | Koi Fish Good Luck Coin | 12.99 | 380 | 0 | 0.00% | 10 | 10 |  | - | - | mid cohort, not triaged in phase 1 |
| KK-0039 | mid | 155101 | 15 | Cherry Necklace | 9.99 | 371 | 0 | 0.00% | 1 | 1 | yes | - | - | mid cohort, not triaged in phase 1 |
| KK-0017B | mid | 45230 | 26 | Cat Ear Beanie 2-Pack Grey | 23.75 | 325 | 5 | 1.54% | n/c | 0 |  | - | - | mid cohort, not triaged in phase 1 |
| KK-0010 | mid | 262003 | 29 | Vintage Celtic Chain Bracelet | 18.99 | 316 | 0 | 0.00% | 3 | 3 |  | - | - | mid cohort, not triaged in phase 1 |
| KK-0067-0069B | mid | 175662 | 67 | Lucky Coin Set Elephant Four-Leaf Clover | 22.99 | 289 | 0 | 0.00% | n/c | 0 |  | - | - | mid cohort, not triaged in phase 1 |
| KK-0006 | mid | 169291 | 19 | Celestial Round Bag | 24.97 | 214 | 2 | 0.93% | 1 | 1 |  | - | - | mid cohort, not triaged in phase 1 |
| KK-0008 | mid | 45237 | 23 | Pear Drop Glitter Charm | 12.99 | 204 | 1 | 0.49% | 3 | 3 |  | - | - | mid cohort, not triaged in phase 1 |
| KK-0002 | mid | 169291 | 26 | Mini Tote - Heart Embossed | 19.97 | 189 | 0 | 0.00% | 7 | 7 |  | - | - | mid cohort, not triaged in phase 1 |
| KK-0073 | mid | 45237 | 24 | Heart Carabiner Keychain | 13.99 | 158 | 0 | 0.00% | 5 | 5 |  | - | - | mid cohort, not triaged in phase 1 |
| KK-0071 | mid | 45237 | 24 | Latte Cup Charm Keychain | 10.99 | 124 | 0 | 0.00% | 10 | 10 |  | - | - | mid cohort, not triaged in phase 1 |
| KK-0028 | B | 3628 | 15 | Brass D Ring x3 | 8.49 | 33 | 0 | 0.00% | 2 | 2 |  | category | 61 phase 5 | same item as KK-0099 but in 3628; 33 imp; name 15 chars |
| KK-0014 | B | 261987 | 39 | Titanium Steel Crocodile Chain Bracelet | 19.99 | 27 | 0 | 0.00% | n/c | 6 | yes | photo | 51 | low_image_count; no eBay qty cache row |
| KK-0016B | B | 45230 | 27 | Fuzzy Cat Ear Beanie 2-Pack | 24.99 | 25 | 0 | 0.00% | n/c | 0 |  | other (new bundle) | none | 2-pack bundle created 2026-12-06; no eBay qty cache row |
| KK-0032 | B | 50677 | 10 | People Pin | 8.99 | 25 | 0 | 0.00% | 2 | 2 |  | title front | 49 | site name 10 chars (People Pin); check required Type |
| KK-0031 | B | 3003 | 15 | Noir Bloom Belt | 14.99 | 20 | 2 | 10.00% | n/c | 2 |  | aspects | 61 phase 5 | 2 views on 20 imp (search gap, not click gap); 3003 requires Size |
| KK-0022 | B | 45230 | 21 | Leaopard Print Beanie | 13.99 | 14 | 2 | 14.29% | 0 | 1 |  | other (qty) | none (qty sync) | eBay cached qty 0 vs site stock 1 |
| KK-0035 | B | 45230 | 23 | Claire Black Cat Beanie | 12.99 | 7 | 0 | 0.00% | 0 | 0 |  | other (out of stock) | none | eBay qty 0, site stock 0 |
| KK-1013 | B | 45230 | 19 | Bunny Chunky Beanie | 24.99 | 2 | 0 | 0.00% | n/c | 1 | yes | photo | 51 | low_image_count |
| KK-0043 | B | 45237 | 24 | Floral Wristlet Keychain | 7.99 | 2 | 1 | 50.00% | n/c | 7 | yes | photo | 51 | low_image_count |
| KK-0020 | B | 169291 | 24 | Velvet Cherry Puff Purse | 11.97 | 2 | 1 | 50.00% | n/c | 5 |  | aspects | 61 phase 5 | 169291 requires 5 aspects (incl. Exterior Material/Color); presence unknown |
| KK-0045 | B | 45237 | 16 | Mini Croc Charms | 9.99 | 2 | 0 | 0.00% | n/c | 7 | yes | photo | 51 | low_image_count |
| KK-1012 | B | 45230 | 20 | Cat Ear Fuzzy Beanie | 11.99 | 2 | 0 | 0.00% | n/c | 6 |  | other (duplicate) | none | near-duplicate of KK-0017 Cat Ear Beanie (1,863 imp) |
| KK-0018 | B | 45237 | 16 | Heart Clasp Hook | 6.99 | 1 | 0 | 0.00% | n/c | 20 |  | category | 61 phase 5 | clasp hook listed in keychain category 45237 |
| KK-0019 | B | 45237 | 19 | Rounded Heart Clasp | 6.99 | 1 | 0 | 0.00% | n/c | 10 |  | category | 61 phase 5 | clasp hook listed in keychain category 45237 |
| KK-0009 | B | 45237 | 19 | Mini Alien Plushies | 9.48 | 1 | 0 | 0.00% | n/c | 3 |  | category | 61 phase 5 | plushies listed in keychain category 45237 |
| KK-0012 | B | 234 | 23 | Metal Gear Fidget Chain | 15.99 | 0 | 0 | - | 0 | 0 | yes | other (out of stock) | none | eBay qty 0, site stock 0; no traffic rows; low_image_count |
| KK-0042 | B | 45237 | 37 | Patterned Scrunchie Wristlet Keychain | 7.99 | 0 | 2 | - | n/c | 5 | yes | photo | 51 | low_image_count |
| KK-0041 | B | 45237 | 33 | Satin Scrunchie Wristlet Keychain | 8.99 | 0 | 0 | - | n/c | 3 | yes | photo | 51 | low_image_count |
| KK-0029 | B | 3003 | 19 | Obsidian Heart Belt | 14.99 | 0 | 0 | - | n/c | 2 |  | aspects | 61 phase 5 | 3003 requires Size; presence unknown |
| KK-1053 | B | 45237 | 42 | Black & White Daisy Bead Wristlet Keycha | 8.99 | 0 | 0 | - | n/c | 2 |  | other (new) | none | created 2026-12-15, after the traffic window |
| KK-0015 | B | 155101 | 38 | Stainless Steel Cross Pendant Necklace | 14.99 | 0 | 0 | - | n/c | 1 | yes | photo | 51 | low_image_count |
| KK-0099 | B | 45237 | 12 | Brass D Ring | 8.99 | 0 | 0 | - | n/c | 5 |  | category | 61 phase 5 | same D-ring as KK-0028 but in 45237 (keychains) |
| KK-1052 | B | 45237 | 26 | Gloss Cap Pendant Keychain | 7.99 | 0 | 0 | - | n/c | 3 | yes | photo | 51 | low_image_count |
| KK-0046 | B | 230 | 35 | Positive Poo – Tiny Motivator Plush | 9.99 | 0 | 1 | - | n/c | 5 | yes | photo | 51 | low_image_count |
| KK-0051 | B | 45237 | 36 | Constellation Shark Pendant Keychain | 9.99 | 0 | 0 | - | n/c | 4 |  | aspects | 61 phase 5 | has images, 36-char name; aspects unverified |

### Cause counts

| Cohort | title front | photo | price | category | aspects | policy | other |
|---|---|---|---|---|---|---|---|
| A (11) | 4 | 2 | 1 | 0 | 0 | 0 | 4 (3 no signal, 1 frozen coin) |
| B (25) | 1 | 9 | 0 | 5 | 4 | 0 | 6 (2 out of stock, 1 qty mismatch, 1 new, 1 new bundle, 1 duplicate) |

No policy cause was assigned because policy ids are not readable from the DB.

## Verification Checklist

- [x] Only SELECT queries via `brain-exec-sql.mjs --query`
- [x] No eBay API call, no listing write, no migration, no deploy
- [x] Do-not-list SKUs excluded (`ebay_do_not_list=false` filter)
- [x] All figures come from query output on 2026-12-15 (ET)

## Final Notes

Phase 1 findings are written. Causes are labelled from DB evidence. Category and aspects must be confirmed against the live `get_item` read before phase 5 writes anything.
