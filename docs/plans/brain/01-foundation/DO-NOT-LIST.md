# eBay do-not-list (Brain hard rule)

**Rule:** If `products.ebay_do_not_list = true`, Brain **never** creates, relists, or “optimizes live” that SKU onto eBay. Site/Amazon channels follow their own flags later.

## Current rows (DB 2026-12-05)

| Code | Name | Why (ops context) |
|---|---|---|
| KK-0025 | Heads I Get Tail… Silver | Adult / policy risk — blocked from eBay |
| KK-0034 | Heads I Get Tail… Bronze | Same |
| KK-0034B | Coin set 2-pack | Same family — not listable |
| KK-0054 | Heads I Get Tail… Red enamel | Same family |
| KK-0033 | Trader Joe’s Mini Pastel Canvas Bag | Removed / trademark-ish — do not relist |
| KK-0005 | Moto Jacket Crossbody | Branded **MDD Fashion 79** — not authorized reseller; Etsy takedown signal; keep off eBay (site OK) |
| KK-0045 | Mini Croc Charms | eBay IP takedown 2027-01-01 — never list or relist on eBay, Amazon, or any other marketplace; keep on KK site (`products.marketplace_do_not_list = true`) |

Safe novelty coins (elephant KK-0067, koi KK-0069) remain **active** and are OK.

**KK site:** adult “Heads I Get Tail” coins may still sell on karrykraze.com (not an eBay violation surface).  
**Amazon:** not validated yet — do not assume banned; trial only with policy care when Amazon returns.

## Brain behavior

- Pulse / optimize / bundle invent: **skip** these codes
- Sourcing “replacements”: may suggest **compliant** alternatives (no adult wording, no trademark) — never rephrase the banned coins back onto eBay
- Audit: periodically list `ebay_do_not_list=true` in decision log

See also: `docs/ops/ebay-growth-plan.md`, `scripts/supabase/lock-coin-ebay-do-not-list.mjs`.
