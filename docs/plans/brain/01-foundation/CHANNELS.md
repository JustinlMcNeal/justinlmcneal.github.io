# Channel rules (Brain)

**Default:** every sellable SKU → **KK site + eBay + Amazon** (when Amazon live).

## Exceptions

| Case | KK site | eBay | Amazon | Notes |
|---|---|---|---|---|
| Normal in-stock | Yes | Yes | Yes (when API on) | |
| `ebay_do_not_list` / policy (adult coins, TJ bag) | Often **yes** (coins) | **Never** | Case-by-case; coins untested | See DO-NOT-LIST.md |
| IP / trademark risk | Careful | No | No | |
| **Backorder / hack-order** (sell without stock; parcel when ordered; **4–6 wk** wait) | **Yes** | **Never** | **Never** | Marketplace buyers won’t wait |
| Etsy | — | — | — | Account **banned** — non-goal |
| In-person / markets | — | — | — | **Never** |
| TikTok Shop | Later | — | — | After eBay + Amazon; ignore for now |
| Fire-sale / clear stock | Yes (campaign) | Prefer not as primary | Prefer not | Marketing pod + SMS/ads/social collab OK |

## Research / scrape posture (tension)

Owner wants **every free tool** that helps, including gray-area scrapers (e.g. public GitHub eBay scrapers).  
Also ranked **account ban #1 fear**, and eBay User Agreement bans unauthorized scrapers/LLM bots on their services.

**Working Brain rule until revisited:** prefer Seller Hub, Terapeak, your own listing analytics, Apify actors you already run, and comps you store. Any eBay-page scrape automation needs an explicit **risk accept** decision — don’t enable by default just because a repo exists.

## Seasonality (parcel + merch)

- Weight catalog/ads by season (beanies cold months, etc.)
- Ahead of holidays (Christmas, Valentine’s, July 4th, …): parcel trials may be **~25–50% themed** (owner floated ~5 weeks lead for Valentine-style)
- Rest stays evergreen / restock

## Social campaigns

Default creative goal: **KK site traffic**. Time-boxed plans may pivot focus (e.g. 6 weeks brand/followers) with matching content mix.
