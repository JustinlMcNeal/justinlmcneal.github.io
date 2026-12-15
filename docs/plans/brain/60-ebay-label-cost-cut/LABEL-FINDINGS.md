# KK Brain eBay label cost cut - label findings (phase 1)

Written 2026-12-15 by Smojo (plan 60 phase 1). Read-only. No label bought, no listing written, no SQL applied, no spend.

## Preconditions

| Check | Result |
|---|---|
| Plan 37 | Done (2026-12-15) |
| Plans 25 / 47 | Done (2026-12-09) / Done (2026-12-13) |
| fulfillment_shipments, v_ebay_order_profit, products.weight_g | exist |
| supabase/functions/ebay-manage-listing | exists |

## Baseline (re-run 2026-12-15)

| Fact | Today |
|---|---|
| eBay orders in v_ebay_order_profit | 88 |
| Labels paid | 86, $495.85 total, avg $5.77 |
| Net profit on those orders | $132.40 |
| Orders with net profit <= 0 | 17 |
| Avg buyer subtotal | $13.65 |
| Buyer-paid shipping | 12 of 88 orders, $61.01 total (76 orders were free shipping to the buyer) |
| package_weight_g_final recorded | 0 of 86 |
| orders_raw.total_weight_g | unreliable (avg 1 g); tiers below use products.weight_g x qty from line_items_raw |
| Avg label by month | Jul $5.58, Aug $5.90, Sep $6.08, Oct $6.59, Nov $6.69, Dec $5.89 |

Services paid: USPS Ground Advantage 63 (avg $5.93, min $5.24); eBay-label Ground Advantage 5 (avg $5.56); eBay Standard 5 (avg $4.90); USPSParcel 4 (avg $5.34); USPSFirstClass 4 (avg $5.84); eBay Shipping 3 (avg $7.61); **eBay Standard Delivery 2 (KK-0067, $1.07 each)**.

### Labels by order weight tier (product weight x qty)

| Tier | Labels | Spend | Avg label | Orders with a blocked SKU* |
|---|---|---|---|---|
| <= 35 g | 36 | $205.04 | $5.70 | 23 |
| 36-85 g | 16 | $84.26 | $5.27 | 3 |
| 86-113 g | 9 | $50.15 | $5.57 | 2 |
| 114-210 g | 18 | $110.03 | $6.11 | 3 |
| > 210 g | 4 | $29.06 | $7.27 | 3 |
| weight unknown | 3 | $17.31 | $5.77 | 0 |

*Blocked = do-not-list, site_only_backorder, or frozen coin (KK-0067, KK-0069, Lucky Set).

Light (<= 85 g) orders with only listable SKUs: **22 labels, $127.11** (README draft said 26 / $141.09 using a looser join; today's figure is the one to use). Top SKUs: KK_0066 (4), KK-0023 (3), KK-0013 (3), KK-0051 (3), KK-0016 (2), KK-0012 (2).

## Rate check

**Shippo live quotes: not run.** SHIPPO_API_KEY lives only in Supabase function secrets, not in the local .env, and no deployed function returns rates without buying. Phase 1 did not add one (no deploy in this phase). Rate evidence below is the labels already paid (fulfillment_shipments), which are real Shippo/eBay prices for the same parcels.

| Parcel | Cheapest service actually paid | Price paid |
|---|---|---|
| 35 g parcel | USPS Ground Advantage (Shippo) | $5.24-$6.xx (min $5.24) |
| 85 g parcel | USPS Ground Advantage (Shippo) | ~$5.27 avg |
| 113 g parcel | USPS Ground Advantage (Shippo) | ~$5.57 avg |
| 210 g parcel | USPS Ground Advantage (Shippo) | ~$6.11 avg |
| 38 g flat item (KK-0067) | eBay Standard Envelope (eBay label, "eBay Standard Delivery") | $1.07 |

USPS First-Class Package merged into Ground Advantage in 2023, so for a parcel (not flat) there is no cheaper USPS service to switch to; the only real cut is eBay Standard Envelope for flat items. eBay Standard Envelope rules (eBay published): up to 3 oz (85 g), max 1/4 inch thick, max 6 x 11.5 inch, item price up to $20, eBay labels only. Thickness is not stored in the DB for any SKU.

eBay shipping policy: not read through the eBay API in this phase (read-only DB only). From orders: buyers paid shipping on 12 of 88 orders, so the listings are mostly free shipping and the label is pure seller cost. Switching a free-shipping listing to eBay Standard Envelope does not raise what the buyer pays (buyer price stays the same, a README lock).

## Listable eligible light SKUs (active on eBay, <= 85 g, not do-not-list, not backorder, not frozen)

KK-0018 Heart Clasp Hook 5 g, KK-0019 Rounded Heart Clasp 7 g, KK-0059 Yogurt Cup Charm Keychain 10 g, KK-0032 People Pin 12 g, KK-0071 Latte Cup Charm Keychain 13 g, KK-0099 Brass D Ring 14 g, KK-0042 Scrunchie Wristlet Keychain 15 g, KK_0064 Blue Bell Flower Charm Keychain 17 g, KK-0059B Yogurt Cup 2-Pack 20 g, KK-1052 Gloss Cap Pendant Keychain 20 g, KK-0015 Cross Pendant Necklace 20 g, KK-0072 Gummy Bear Charm Keychain 20 g, KK-0028 Brass D Ring x3 25 g, KK_0066 8-Ball Dice Charm Keychain 28 g, KK-0045 Mini Croc Charms 32 g, KK-0051 Constellation Shark Pendant Keychain 34 g, KK-0009 Mini Alien Plushies 38 g, KK-1053 Daisy Bead Wristlet Keychain 40 g, KK-0014 Crocodile Chain Bracelet 50 g, KK-0023 Starry Bear Keychain 50 g, KK-0016 Fuzzy Beanie 55 g, KK-0012 Metal Gear Fidget Chain 55 g, KK-0013 60 g, KK-0039 60 g, KK-0010 64 g, KK-0008 81 g.

Excluded: KK-0067, KK-0069, KK-0067-0069B (frozen coins / Lucky Set), every ebay_do_not_list and site_only_backorder SKU.

## Go / no-go per tier

| Tier | Cheapest eligible service | Est. saving per order | Decision |
|---|---|---|---|
| <= 85 g AND flat (<= 1/4 in) AND price <= $20 | eBay Standard Envelope ($1.07 paid) | ~$4.20 (avg $5.27-$5.70 minus $1.07) | **GO (conditional):** only SKUs confirmed flat. Thickness is unknown in the DB, so phase 2's picker must refuse unless the SKU is on a confirmed-flat list. Likely flat: KK-0018, KK-0019, KK-0032, KK-0015 (pendant necklace). Charm keychains, plush, beanie, D rings, bracelets: assume not flat -> no-go until measured. |
| <= 85 g, not flat | USPS Ground Advantage (already used) | $0 | NO-GO |
| 86-113 g | USPS Ground Advantage (already used) | $0 | NO-GO |
| 114-210 g | USPS Ground Advantage (already used) | $0 | NO-GO |

Upper bound if all 22 light listable labels had been $1.07: $127.11 - $23.54 = ~$103.57 saved vs $132.40 net profit. Realistic (flat-only SKUs): only 1 of those 22 orders (KK-0018, $5.52) is a likely-flat SKU, so the proven saving so far is small; the gain is mainly future orders of flat SKUs.

## Open items for later phases

- Live Shippo quotes need SHIPPO_API_KEY server-side; phase 3's label_cost mode could request rates only (no transaction) if wanted.
- Confirm thickness per light SKU before phase 5 writes anything.
