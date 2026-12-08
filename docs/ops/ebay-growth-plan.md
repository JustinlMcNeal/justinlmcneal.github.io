# eBay Growth Plan — $500/month

**Goal:** $500 eBay revenue per month (~36 sales at ~$14 average).
**Started:** Nov 10, 2026

**Active execution (bundles / 2-packs):** [`../plans/ebay/01-bundles/`](../plans/ebay/01-bundles/) — this file stays historical ops context and checklists; new phased work runs under `docs/plans/`. Multi-item follow-up (~2–3 weeks after 2026-12-05 go-live): [`../plans/ebay/01-bundles/FOLLOWUP.md`](../plans/ebay/01-bundles/FOLLOWUP.md) (baseline [`BASELINE.md`](../plans/ebay/01-bundles/BASELINE.md)).

---

## Where we are

| Month | eBay orders | eBay revenue |
|---|---|---|
| May | 10 | $109 |
| Jun | 9 | $153 |
| Jul | 9 | $124 |
| Aug | 17 | $270 |
| Sep | 10 | $162 |
| Oct | 7 | $112 |
| Nov (to the 10th) | 0 | $0 |

### Why sales dropped

1. **Our best sellers are gone.** The "Heads I Get Tail" challenge coins (KK-0034 and KK-0025) made ~$100/month and are now blocked from eBay. The Trader Joe's mini bag (KK-0033) made $102 in August and was removed. The plush bouquet (KK-1050) is out of stock.
2. **Commodity products lose on price.** Near-identical cat ear beanies sell for $7–11 from sellers with 17k–196k feedback. We were at $16.97 with 71 feedback. The Cat Ear Beanie got 25k impressions but only 51 views, a 0.2% click-through rate (normal is about 1% or more).
3. **Weak thumbnails.** The Cat Ear Beanie's main photo is a dark street shot where the hat is hard to see. Several listings have only one photo.
4. **Slow shipping.** Handling was 3 days, so eBay showed 4–8 day delivery.
5. **Little advertising.** Only 7 of 23 listings were promoted, at 2–5%.
6. **Out of stock while selling.** The Black Cat Beanie sold 2 in October and has 0 stock. The Fidget Chain sold 3 in August and has 0.

**What works for us:** novelty items nobody else carries (coins, the Trader Joe's bag, the plush bouquet, the 8-Ball). **What doesn't:** plain commodity items where big sellers win on price.

### What eBay's listing quality report says (Nov 9)

The report uses data from before the Nov 10 fixes, so it still shows 3-day handling, 1-photo listings and the old prices.

- **Buyers see our listings but don't click.** Hats get about 491 search impressions a day (rank 498 of 89,251 sellers), but click-through is 0.25% versus 4.9% for the top listings. Keychains: 0.18% versus 7.1%. The fixes are the thumbnail, price and title.
- **Once buyers click, we sell fine.** Conversion is 6% on keychains and 3.5% on hats.
- **Already fixed:** handling time (eBay recommends 2 days; we're now at 1), photo counts (eBay recommends 5–6), and free shipping on the 8-Ball (it was our only keychain without it).
- **Fixed after the report (Nov 10):** short titles, missing item specifics and the holiday ad rate (see "Done").

---

## Done (Nov 10)

- [x] Listed 6 new novelty items: elephant coin, koi coin, balaclava, latte charm, gummy bear charm, heart carabiner.
- [x] Promoted Listings at **8%** on every listing that has stock (20 listings; only charged when an item sells).
- [x] Handling time **3 days → 1 day** on both shipping policies.
- [x] Cat Ear Beanie (KK-0017) price **$16.97 → $13.99** (test: compare clicks and sales over 2 weeks).
- [x] New "Mix & match — buy 2+ save 10%" discount on 13 listings: bags, jewelry, coins, the new charms and the balaclava. Beanies and the older charms already had their own "buy 2+ save 10%".

- [x] 8-Ball keychain (KK_0066): $7.99 + $4.99 shipping → **$12.99 with free shipping**, Best Offer auto-accept at $10.99 (`reprice-kk0066-ebay-free-ship.mjs`).
- [x] Copied all website photos to eBay. Before → after:
  - KK_0066 8-Ball: 1 → 9
  - KK-0023 Starry Bear: 1 → 13, plus 2 per color
  - KK-0059 Yogurt Cup: 1 → 21
  - KK-0017 Cat Ear Beanie: 1 → 19
  - KK-0001 Bunny Earflap: 2 → 14
  - Also KK-0002, KK-0006, KK-0008, KK-0013 and KK-0028
- [x] KK-0016 Fuzzy Cat Ear Beanie: 5 new color photos plus an "all 5 colors" main photo, on the website and eBay.
- [x] KK-0017 Cat Ear Beanie: new white-background main photo on the website and as eBay's first photo.
- [x] Settings page eBay connection fix is live on the website.
- [x] Parcel planner tab on Admin → Parcels: plan the next order and see when it's big enough that shipping stops eating the profit.
- [x] **New titles** (eBay's top listings use 10–11 words):

  | Listing | Before | After |
  |---|---|---|
  | KK-0032 | People Pin | Funny People 1 Star Review Enamel Pin Would Not Recommend Introvert Lapel Pin |
  | KK-0028 | Brass D Ring x3 | 3 Pack Brass Screw Lock Key Ring Oval Carabiner Keychain Clip EDC Key Holder |
  | KK-0023 | Starry Bear Keychain Resin Bear Keyring Bag Charm | Starry Bear Keychain Cute Galaxy Resin Bear Keyring Kawaii Bag Charm Purse Charm |
  | KK-0039 | Red Cherry Pendant Necklace Gold-tone Rhinestone Kawaii Charm | Red Cherry Pendant Necklace Gold Tone Rhinestone Kawaii Fruit Charm Y2K Women |
  | KK-0010 | Vintage Celtic Chain Bracelet - Men's Silver-Tone Byzantine Box Clasp | Mens Celtic Chain Bracelet Stainless Steel Antique Silver Dragon Clasp Biker |

- [x] **Item specifics filled in** from the website descriptions: People Pin (type, material, color, theme), Brass key rings (color, material, carabiner clip, 3 items), Celtic bracelet (stainless steel, no stone, length per size), heart mini tote (strap material, 8 × 6 × 3 in), Starry Bear (resin and faux leather, one size), Cherry Pendant (18 in).
- [x] **Holiday ad rates** (only charged when a promoted click sells):
  - **12%:** hats (KK-0001, KK-0016) and the balaclava (KK-0070)
  - **10%:** Cat Ear Beanie (KK-0017; thin margin at $13.99) and the keychains/charms (KK_0066, KK-0008, KK-0013, KK-0023, KK-0059, KK-0071, KK-0072, KK-0073)
  - Everything else stays at 8%.
- [x] **KK-0039 Cherry Pendant was showing out of stock on eBay** even though 3 red ones are in stock. The website lists it in 3 colors but the eBay listing only sells Red, and the Blue and Green stock (0) kept overwriting the eBay quantity. Restored eBay to 3 and tied the listing to the Red variant. The eBay cache refresh now keeps that link (deployed and tested), so it can't happen again.

Scripts: `ebay-growth-quick-wins.mjs` (ads, handling, price, discount), `sync-ebay-photos-from-site.mjs`, `set-main-photo.mjs`, `apply-ebay-listing-fixes.mjs` (titles, item specifics), `ebay-holiday-ad-rates.mjs` (all in `scripts/supabase/`).

## Sales push with what we have (Nov 10)

No buying until the KK account covers the next parcel (about $187; it has about $50). The parcel stays planned in Admin → Parcels.

**What the numbers showed.** In 30 days the 20 live listings got about 220 views in total, and 7 listings got 4 or fewer. Our prices are at or under what sells on eBay, so the problem is being seen, not price. About 115 buyers are watching our items, most of them on the beanies (KK-0001 27, KK-0017 19), the 8-ball (22) and the yogurt charm (14).

- [x] **Black Friday / Cyber Monday sale, now until Dec 1** (strikethrough price; eBay alerts watchers to price drops). Every listing gets the biggest of 20/15/10% off that still leaves at least $2.50 profit after fees, ads, the free-shipping label and landed cost. Listings with only 1–2 units left get at most 10%.

  | Off | Listings |
  |---|---|
  | 20% | KK-0002 tote $15.98, KK-0010 Celtic bracelet $15.19, KK-0016 fuzzy beanie $11.99, KK-0023 starry bear $11.19, KK-0069 koi coin $11.19, KK-0070 balaclava $15.99 |
  | 15% | KK_0066 8-ball $11.04, KK-0067 elephant coin $11.04 |
  | 10% | KK-0001 earflap beanie $17.99 (2 left), KK-0006 celestial bag $22.47 (1 left), KK-0013 cherry charm $11.69 |
  | none (too little profit) | KK-0008, KK-0017, KK-0028, KK-0032, KK-0039, KK-0059, KK-0071, KK-0072, KK-0073 |

  Check: `node scripts/supabase/ebay-holiday-sale.mjs --status`. It ends by itself on Dec 1; `--end --apply` ends it early.
- [x] **Ad rates raised to eBay's suggested rate** where the sale price still leaves room: tote, celestial bag and Celtic bracelet 8% → 12%, balaclava 12% → 13%. The Dec 15 revert puts them back to 8% too.
- [x] Checked "buy 2+ save 10%": every listing is already in one of the three order discounts (beanies, charms, mix & match).
- [ ] **Offers to watchers don't work for us.** We sent 36 this year (8-ball 19, pear charm 11, others) and none were accepted. eBay doesn't count the variation listings (the beanies, which have most of the watchers) as eligible for offers. The sale reaches those watchers instead. `send-ebay-watcher-offers.mjs` checks eligibility and sends 15% offers if new watchers become eligible.
- [ ] **KK-0022 Leopard Beanie** shows "Out of stock" on eBay but has 1 Khaki in the admin. Push it to eBay only if that Khaki isn't also listed on Amazon, so it can't sell twice.
- [x] **KK_0064 Blue Bell charm relisted** as a single listing ([377636426744](https://www.ebay.com/itm/377636426744)): "Lily of the Valley Keychain Pink Purple Flower Bag Charm…", $10.99 free shipping, 4 in stock, Best Offer (auto-accept $9.49), 10% ad. It uses only the purple photo, because the other site photos show the sold-out white and silver ones. Stock sync is tied to the Purple/Gold variant (`relist-kk0064-single.mjs`).
- **KK-0058 Halloween bracelet** (6 left) stays ended; it's out of season.
- [ ] **Nov 24:** compare views and sales against these numbers. If the 20% items still have no views, the problem is search placement (titles and categories), not price.

---

## Your to-do list

### This week

- [ ] **Ship within 1 business day.** Handling is now 1 day. Late shipments hurt your seller rating, so if you can't keep up, tell me and I'll set it to 2 days.
- [ ] **Reconnect eBay so I can see traffic per listing.** The fix is live: open Admin → Settings, click **Connect eBay** again, and approve the permissions. The status should show "Connected" in green. After that I can pull impressions, click-through and conversion for every listing.

### Follow-ups

- [ ] **Dec 15: put ad rates back to 8%.** Run `node scripts/supabase/ebay-holiday-ad-rates.mjs --revert --apply`, or ask me.
- [ ] **KK-0022 Leopard Beanie: the eBay listing has ended**, even though the admin still shows it as active, so it can't be promoted. Relist it when it's restocked (it's on the restock list; only 1 Khaki left).
- [ ] **Check in 2 weeks** (with the Cat Ear Beanie price test): did click-through rise on the retitled listings and the 10–12% listings?

### Listing review: keep, fix or remove

Once analytics works, score every listing on its last 30 days:

| Signal | Means | Fix |
|---|---|---|
| Few impressions | eBay isn't showing it | Title keywords, category, item specifics |
| Impressions but click-through under 0.5% | The thumbnail or price loses in search | Main photo, price |
| Views but no sales | The listing doesn't convince | Price, photos, description, shipping speed |
| Still nothing 30 days after fixing | The product doesn't work for us | End it; sell off the stock on the website or in bundles; give the slot to a researched new item |

Candidates to look at first: KK-0028 Brass D Ring and KK-0032 People Pin (no clicks in 31 days before their Nov 10 title and item-specifics fixes) and KK-0010 men's bracelet (doesn't fit the store).
- [ ] **New photos in ChatGPT** (prompts below). Save them to `tmp/new-listings-images/<CODE>/` like last time and tell me; I'll upload them and update the listings.
  - [ ] KK-0001 Earflap Beanie (Black): the generated photo shows pointed cat ears, but the real hat has small round ears. Regenerate it with "keep the small round knob ears exactly as in the reference" before using it (saved in `tmp/new-listings-images/KK-0001/_hold-ears-dont-match/`).

To copy website photos onto eBay again later: `node scripts/supabase/sync-ebay-photos-from-site.mjs <codes> --apply`. It only adds photos, never removes them. Out-of-stock listings pick up the new photos once they're restocked.

### Restock (next parcel)

| Product | Stock now | Why | Supplier link |
|---|---|---|---|
| KK-0035 Black Cat Beanie | 0 | Sold 2 in Oct; peak hat season | [1688](https://detail.1688.com/offer/999101394164.html) |
| KK-0012 Fidget Chain | 0 (all colors) | Sold 3 in Aug | [1688](https://detail.1688.com/offer/905513419612.html) |
| KK-0022 Leopard Cat Beanie | Khaki 1, Brown 0, White 0 | Sold 2 in Oct | [1688](https://detail.1688.com/offer/967433277777.html) |
| KK-0001 Bunny Earflap Beanie | Black 2, Cream 0, Pink 0 | Sold 4 since Jun | [1688](https://detail.1688.com/offer/819604691378.html) |
| KK-0017 Cat Ear Beanie | Several colors at 0–1 | Only if the price test works | [1688](https://detail.1688.com/offer/819604691378.html) |

### Grow the catalog (the biggest lever)

- [ ] Get to **60+ active listings**. We have 23. More listings means more chances to show up in search.
- [ ] Add **10–15 new items per parcel**. Start with the Terapeak shortlist below. Charms and keychains turned out to be brand-dominated or priced under $5.
- [ ] Look for compliant replacements for the coins and the Trader Joe's bag. Same buyers, but no trademarks or adult wording.
- [ ] Before buying, check eBay **sold** listings (Seller Hub → Research / Terapeak): we want items that sell several times a week at $10+ where US sellers don't dominate.

### Terapeak research (Nov 10): what to buy next

Source: eBay sold listings, last 90 days, new condition, about 90 searches. "Sales/week" counts only **unbranded** listings that sold for **$10+ including shipping** (the slice we can actually compete in), across the top 50 listings for that search.

**What doesn't work:**
- Bag charms, food keychains, Y2K keychains, and boba or matcha charms are mostly Jellycat, Coach, Sanrio or Dior.
- Unbranded charms, funny pins, bow clips and fidget clickers sell at $0.20–$5 with free shipping from China sellers, which is below our label cost.
- Lucky coins are already blocked.

**Shortlist (ranked):**

| # | Item | Sales/week | Price that sells | Competition | Fits with |
|---|---|---|---|---|---|
| 1 | Touchscreen thermal waterproof winter gloves | ~18 | $14–16 | One seller has 40% of sales | New category |
| 2 | Crystal or copper energy bead bracelets (citrine, tiger eye, evil eye triple protection) | ~17 | $10–12 | Spread out (top listing 12%) | KK-0010 bracelets |
| 3 | Cable knit beanie (cuffless or braided) | ~12 | $11 | Spread out | Beanie line |
| 4 | Faux fur earflap trapper hat (aviator or ushanka style) | ~11 | $12–14 | Very spread out (top listing 9%) | KK-0001 earflap beanie |
| 5 | Fuzzy socks multipack (3 pairs, knee high or striped) | ~10 | $14–18 | Spread out | Gift bundles |
| 6 | Fleece-lined tights (translucent "fake skin" style) | ~8 | $12–13 | Top listing 27% | New category |
| 7 | 3-in-1 balaclava hat and neck warmer (women's knit version) | ~8 | $12–23 | Women's knit version has only 5 sellers | Beanie line |
| 8 | Satin-lined or fleece-lined slouchy beanie | ~7 | $12–17 | Very spread out | Beanie line |
| 9 | Rhinestone hair claw clip (butterfly or Christmas) | ~6 | $10–15 | Spread out | Hair accessories |
| 10 | Rhinestone Christmas brooch (Santa, wreath, sleigh) | ~6, rising into Dec | $11–12 | One seller has 28% of sales | Pins (KK-0032) |
| 11 | Faux fur headband ear warmer | ~5 | $10–22 | Very spread out | Winter accessories |
| 12 | Mood ring (stainless band or adjustable heart) | ~3.5 | $11–14 | Spread out | Novelty jewelry |
| 13 | Red cherry earrings | ~3 | $10–12 | Spread out | KK-0039 cherry necklace (bundle) |

**Optional, but batteries:** rechargeable hand warmers 2-pack (~8/week at $11–15) and heated gloves (~27/week, many around $11.50). Both sell well, but lithium batteries may not be allowed in our China parcel. Ask the forwarder first.

**Rough profit check:**
- Gloves at $14.99 with free shipping: about $3 profit per sale. That assumes eBay fees of about $2.40 (13.25% + $0.40), an 8% ad of $1.20, a label of about $5.30, and about $3 for the item plus its share of freight.
- Bracelets at $11.99: also about $3 per sale, because they ship at the $4.85 label rate.
- Rule of thumb: don't list anything that has to sell below $10.

**In the parcel planner (Nov 10):**
- Suppliers were picked without a 1688 login. Web search finds 1688 product pages, and product pages open without logging in (only 1688 search requires one).
- "Sold" is the 1688 lifetime count. Profit per sale comes from the planner math and our shipping history.

| Item | 1688 offer | ¥/unit | Weight | Sold | eBay price | Profit per sale |
|---|---|---|---|---|---|---|
| Touchscreen waterproof ski gloves | [991437413653](https://detail.1688.com/offer/991437413653.html) | 4.50 | 100 g | 17,487 | $14.99 | $4.87 |
| Cute women's touchscreen gloves | [814067890974](https://detail.1688.com/offer/814067890974.html) | 10.50 | 85 g | 23,340 | $14.99 | $4.20 |
| Tiger eye / citrine bead bracelet | [940121203853](https://detail.1688.com/offer/940121203853.html) | 2.60 | 18 g | 1,475 | $11.99 | $3.64 |
| Coral fleece socks, 3-pack | [735088595991](https://detail.1688.com/offer/735088595991.html) | 3.75 | 300 g | 273,452 | $15.99 | $2.74 |
| Faux fur trapper hat | [842937911177](https://detail.1688.com/offer/842937911177.html) | 10.43 | 210 g | 978 | $14.99 | $2.43 |
| Bear ear knit hood with scarf | [683320388334](https://detail.1688.com/offer/683320388334.html) | 18.00 | 195 g | 9,614 | $15.99 | $2.33 |
| Foldable plush earmuffs (replaces the fur headband) | [737989669390](https://detail.1688.com/offer/737989669390.html) | 3.90 | 120 g | 44,267 | $11.99 | $1.93 |

- Removed the cable knit and satin-lined beanies. There was no good 1688 source: the satin one needs a 1,000-unit order, and the cable ones cost ¥13+. Restocking our existing beanies instead.
- Restocks added:

| Product | Qty | Colors |
|---|---|---|
| KK-0001 | 8 | Cream 3, Pink 3, Black 2 |
| KK-0035 | 4 | Black 4 |
| KK-0022 | 4 | Brown 2, White 2 (relist on eBay when it arrives) |
| KK-0012 | 8 | Black 3, Gold 2, Silver 3 (¥6 is an estimate; check the 1688 page) |

- Raised quantities on the best performers: ski gloves 16, bracelets 20, cute gloves 8.
- **The whole parcel:** about 92 units, 13 kg, about $187 including shipping. If everything sells, about $373 profit.
- **Planner readiness:** it shows "getting close" because shipping is about 56% of the cost. These items are cheap, so ordering more barely lowers that share (138 units only gets it to 52%). Judge this parcel on profit per dollar instead.

- Fleece-lined tights were removed. They weigh about 250 g, so profit is about $0.04 at the $13.99 price that sells.

**Timing:** a parcel ordered now lands in early December. Winter items (1–8, 11) keep selling through February. Christmas-only items (10, and the Christmas claw clips) only pay off if they arrive by about Dec 5. Otherwise skip them until next year.

---

## ChatGPT photo prompts

Upload the current listing photo (or the 1688 supplier photo) as the reference.

**Main photo (white background):**

```text
Create a clean marketplace main product image using the attached photo as the exact reference. Show only the product on a pure white background (#FFFFFF), full item visible with no cropping, centered and filling about 85% of the frame, at a natural slight diagonal angle like a professional e-commerce flat lay. Bright, soft, even lighting with minimal natural shadow. Preserve the product's real shape, colors, materials, proportions and details exactly. Remove any watermarks, Chinese text, logos or seller marks. No text, props, hands, packaging, borders or extra objects. Square 1:1, high resolution, photorealistic.
```

**Cat Ear Beanie only:** add this line to the main prompt:

```text
Show three of the beanies side by side (black, grey and pink) so the cat ears are clearly visible from the front.
```

**One photo per color:** use the main prompt and add `Show only the [COLOR] version.`

---

## Weekly check-in

| Week of | eBay orders | eBay revenue | Notes |
|---|---|---|---|
| Nov 10 | | | Quick wins applied, 6 new listings |
| Nov 17 | | | |
| Nov 24 | | | Black Friday week |
| Dec 1 | | | |

**After 2 weeks:** check the Cat Ear Beanie. If clicks and sales are up, keep $13.99; if not, go back to $15.99 and focus on photos. Lower ad rates on anything that sells well without them.
