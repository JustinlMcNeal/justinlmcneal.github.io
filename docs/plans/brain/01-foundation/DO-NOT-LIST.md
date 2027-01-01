# eBay do-not-list (Brain hard rule)

**Rule:** If `products.ebay_do_not_list = true`, Brain **never** creates, relists, or “optimizes live” that SKU onto eBay. Site/Amazon channels follow their own flags later.

## Current rows (DB 2026-12-05)

| Code | Name | Why (ops context) |
|---|---|---|
| KK-0025 | Heads I Get Tail… Silver | Adult / policy risk — blocked from eBay |
| KK-0034 | Heads I Get Tail… Bronze | Same |
| KK-0034B | Coin set 2-pack | Same family — not listable |
| KK-0054 | Heads I Get Tail… Red enamel | Same family |
| KK-0033 | Trader Joe’s Mini Pastel Canvas Bag | Removed / trademark-ish — do not relist — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-0005 | Moto Jacket Crossbody | Branded **MDD Fashion 79** — not authorized reseller; Etsy takedown signal; keep off eBay (site OK) — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-0045 | Mini Croc Charms | eBay IP takedown 2027-01-01 — never list or relist on eBay, Amazon, or any other marketplace; keep on KK site (`products.marketplace_do_not_list = true`) |
| KK_0065 | Demon Slayer Keychain | Demon Slayer IP — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-0007 | Mini Duffel - Hello Kitty Pink | Hello Kitty / Sanrio IP — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-0021 | Atcteryx Beanie | Arc'teryx brand — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-0026 | Cactus Jack Flower Plushie | Cactus Jack brand — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-0030 | Kawaii Labubu Munch Keychain | Labubu / Pop Mart IP — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-0047 | Anime Warrior Hoodie | Dragon Ball and Nike-style branding in product photo — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-0049 | Dino Stitch Plush | Stitch / Disney IP — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-0050 | Burger Slide Sandals Set | SpongeBob branding in product photo — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-0053 | Death Note Shirt | Death Note IP — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-0057 | Halloween Bracelet — Gold | The Nightmare Before Christmas IP in product photo — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-0058 | Halloween Bracelet — Silver | The Nightmare Before Christmas IP in product photo — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-0060 | Hello Kitty Jean Shoulder Bag | Hello Kitty / Sanrio IP — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-0068 | Acne Studios Hat | Acne Studios brand — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-1031 | Fluffy Labubu Bunnies | Labubu / Pop Mart IP — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-1032 | Labubu Galaxy Growlies | Labubu / Pop Mart IP — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-1047 | Labubu Charm Bracelet | Labubu / Pop Mart IP — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-1099 | Gojo Plushy | Gojo / Jujutsu Kaisen IP — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-2099 | Frieren Plush | Frieren IP — blocked on all marketplaces (`marketplace_do_not_list = true`); KK site OK |
| KK-0003 | Be Patient Washed Hoodie | Blocked from eBay; reason not recorded — eBay only, pending Justin |
| KK-0027 | All We Need Is Money Hoodie | Blocked from eBay; reason not recorded — eBay only, pending Justin |
| KK-0038 | Cherry Blossom Zip Hoodie | Blocked from eBay; reason not recorded — eBay only, pending Justin |

Safe novelty coins (elephant KK-0067, koi KK-0069) remain **active** and are OK.

**KK site:** adult “Heads I Get Tail” coins may still sell on karrykraze.com (not an eBay violation surface).  
**Amazon:** not validated yet — do not assume banned; trial only with policy care when Amazon returns.

## Brain behavior

- Pulse / optimize / bundle invent: **skip** these codes
- Sourcing “replacements”: may suggest **compliant** alternatives (no adult wording, no trademark) — never rephrase the banned coins back onto eBay
- Audit: periodically list `ebay_do_not_list=true` in decision log

See also: `docs/ops/ebay-growth-plan.md`, `scripts/supabase/lock-coin-ebay-do-not-list.mjs`.
