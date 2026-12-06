# KK Brain — pricing and ads acts

**Goal:** Propose price, ad-rate, and Best Offer changes inside a profit floor, confirm each one, and allow bounded automatic price changes only after Justin's trust milestone.

**Done when:** One live act on one listing (price, ad rate, or Best Offer) is confirmed, verified, and undone, with a decision row and an experiment. A negative-profit sale is refused. Bounded auto stays off. No listing is ended. Every earlier PHASES row is Done.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 11, 12

Gated = owner go, run by Auto. Phases 1-10 write docs, SQL, and code only. Phase 11 deploys. Phase 12 is the single-listing smoke.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · [`../01-foundation/AUTONOMY.md`](../01-foundation/AUTONOMY.md) · [`../14-listing-acts/`](../14-listing-acts/) · [`../09-trust-and-seatbelts/`](../09-trust-and-seatbelts/) · [`../07-learning-loop/`](../07-learning-loop/)

## Why

Ads and price move profit directly. The shop can already set an ad bid and an offer price. This plan puts a floor under those writes, asks every time until the milestone, and keeps undo.

## Not this plan

- Ending a listing (`withdraw`, `delete_item`, `delete_offer`).
- Title or description edits (plan 14). Do not break those modes.
- Bundle creates (plan 15).
- Changing `normalizeBidPct`. Its minimum is 2%. Zero percent is `remove_listing_ad`, not a 0 bid.
- A new edge function, or a cron that reprices overnight.
- Scraping competitors. Ban risk stays first. "Compete context" means bundle and margin context from our own orders, not an eBay page scrape.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 07, 09, and 14 Done. Decision log from plan 05. |
| Floor | Soft ~$2 profit per sale after landed CPI, fees, ads, and outbound shipping, with bundle context: do not force $2 if the 2-pack clears and the single would never sell. Never allow a negative-profit sale. |
| Price path | `ebay-manage-listing` action `update_offer` with `priceCents`. No preview flag. Sale-price lock errors already exist in that file. Preview must not call `update_offer`. |
| Ads path | `ebay-manage-ads` actions `set_listing_ad` and `remove_listing_ad`. `normalizeBidPct` clamps to 2.0–100.0, so 0% means remove the ad. |
| Ads read | `get_listing_ad` and `sync_listing_ad` write `products` ad fields. Preview must not call them. Read the stored rate (phase 1 names the column; the function writes `ebay_ad_rate_pct`). |
| Best Offer | `update_offer` `bestOfferTerms` (`bestOfferEnabled`, `autoAcceptPrice`, `autoDeclinePrice`). Auto-accept must sit on or above the floor. |
| Confirm | Every price, ad, and offer change is propose, then confirm. One lever per SKU. Experiment window 14-21 days. |
| Bounded auto | Code only, default off. It may run only after 20 confirmed `ebay_price` acts with none reverted, and only if plan 09's settings flag for that auto path is on. If 09 has no such flag, auto stays refused. Do not add columns to `brain_settings`. |
| Seatbelts | Kill switch and per-act flags from plan 09, fail closed. Also stop when today's absolute price movement would pass $25 or today's changed listings would pass 5 (shrug defaults). |
| Undo | Price, ad, and Best Offer each restore the previous value. Ad undo recreates the previous bid (minimum 2%) or removes the ad if it was off. |
| Audit | Decision row and `brain_act_log` row on every act. |
| Usage | Deterministic floor math is **light**. No new cron. No model reprice. |
| Function cap | Extend `brain-safe-act`. Do not add a function. |

## Constraints

- `brain_settings`, `brain_experiments`, and `brainLog.ts` were not in the tree on 2026-12-05. Wiring phases stop Blocked if they are still missing. They do not create plan 09's table.
- Plan 14 adds `before_text`, `after_text`, and `lever` on `brain_act_log`. This plan adds numeric snapshot columns with `IF NOT EXISTS` so a price is not parsed out of a title.
- First live act matches plan 04 phase 7: one listing, both directions, then stop.
- Do-not-list SKUs are refused, fail closed.
- Backorder SKUs are not marketplace-priced. Phase 1 records the flag if it finds one. Do not invent it.
- Do not edit `brainPulseSensors.ts`, `brain-ebay-pulse`, `ebay-manage-ads`, or `ebay-manage-listing`.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| What is the trust milestone for bounded auto-price? | First 20 confirmed price acts with no revert. Auto still stays off until the settings flag is on. |
| Max dollars moved per day, and max listings changed per day? | $25 absolute price delta per day, and 5 listings per day. |
| May auto also change ads or Best Offer? | No. Auto is price only. Ads and offers stay confirm-each. |

## Shared files

Touches `supabase/functions/brain-safe-act/index.ts` (phases 6, 7, and 8, solo) and `js/shared/adminNav.js` (phase 9, solo). Calls `ebay-manage-ads` and `ebay-manage-listing` and does not edit them. Does not edit the pulse files. Do not run beside plan 15. Run only after plan 14 is Done.

## Parallel chats

```text
OK:   after phase 2, phase 3 (SQL) beside phase 4 (floor math)
NOT:  phases 6-9 beside anything; this plan beside 14 or 15
```

## How to execute

1. `Do KK brain/pricing-ads-acts phase N`.
2. Workers never call eBay. Phase 12 is the only live write, on one listing Justin picks.
3. Close updates this README, both indexes, and the roadmap.
