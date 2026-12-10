# Brain research: ban-risk policy

Plan: [`docs/plans/brain/19-new-item-sourcing`](../plans/brain/19-new-item-sourcing/README.md) · channels: [`CHANNELS.md`](../plans/brain/01-foundation/CHANNELS.md) · do-not-list: [`DO-NOT-LIST.md`](../plans/brain/01-foundation/DO-NOT-LIST.md) · trial sourcing: `brain-trial-sourcing.md` (added by a later phase of plan 19)

## Summary

Account ban is the #1 fear for Karry Kraze (CHANNELS). eBay's User Agreement bans unauthorized scrapers and LLM bots on its services. So Brain research for new items uses only official APIs, first-party data, and quotes Justin pastes in. Anything that scrapes a marketplace page stays off until Justin writes a separate risk accept.

> **This plan does not grant that risk accept.** Nothing in plan 19 (or this doc) approves a scraper, an Apify actor, or an eBay-page crawl. Only a later, written owner decision can, and it must be its own plan or decision row.

## Current Status

- [x] [DONE] Policy written (plan 19 phase 2, 2026-12-09).
- [ ] [DEFERRED] Any scraper or Apify actor stays off until Justin writes a risk accept (see [Revisit](#revisit)).

## Allowed

- [x] **Official APIs** the store already uses under its own credentials (eBay Sell / Inventory / Analytics APIs, Amazon SP-API when it returns), within their published rate limits.
- [x] **First-party data:** Seller Hub, Terapeak as offered inside Seller Hub, our own listing analytics, our own orders / profit (`v_order_summary_plus`), our own stored comps, and the Parcel Planner history.
- [x] **Quotes Justin pastes:** supplier prices, freight, weights, and links he copies by hand from 1688, Alibaba, AliExpress, Baestao, or another agent. The Brain does the landed math and hard-no checks on the paste. It never fetches those pages itself.
- [x] **Apify actors already run** for existing, previously approved jobs keep their current scope. This plan adds none.

## Not allowed (until a later written risk accept)

- [ ] **eBay-page scraping** of any kind: search results, sold / completed listings, item pages, seller pages, whether by script, headless browser, GitHub scraper, or agent browsing.
- [ ] **The eBay sold-listings Apify actor.** Not approved.
- [ ] **The 1688 image-search Apify actor.** Not approved.
- [ ] **Any other new Apify actor** or third-party scraper for marketplace or supplier pages. Not approved by this plan.
- [ ] **Scheduled or open-ended research crawls.** Supplier alternatives are found by Justin, via the button, from pasted quotes. No cron.
- [ ] **A Baestao MCP or login.** Parked (see the plan 19 README Baestao MCP evaluation). No order or pay tools.

## Out of Scope

- **`import-from-1688`** is out of scope for this plan. It takes a client-pasted title and image URLs and rewrites them via OpenAI. It does no search, and plan 19 never calls it.
- Placing a supplier order or paying anyone. Spend is a human act outside the Brain.
- Changing eBay do-not-list rules. `products.ebay_do_not_list` still wins; a flagged SKU never becomes an eBay trial.

## The paste-in rule

1. Justin finds a candidate and copies the quote (unit CNY, seller freight, weight, link) into the Brain sourcing section.
2. The Brain computes landed cost with the Parcel Planner formula and checks hard nos and channel fit.
3. No outbound HTTP happens in trial modes. The Brain never opens the supplier or marketplace link.

## Revisit

A scraper or actor can be considered only when **all** of these are true:

- [ ] Justin writes an explicit risk accept naming the exact tool, target site, and scope.
- [ ] It is scoped read-only, rate-limited, and logged.
- [ ] It runs as its own plan (or a `brain_decisions` row Justin approves), not as a side effect of plan 19.

## Verification Steps

- [x] This file names the allowed sources: official APIs, first-party data, pasted quotes.
- [x] This file bans eBay-page scraping, the eBay sold-listings actor, and the 1688 image-search actor until a later written risk accept.
- [x] This file states plan 19 does not grant that accept.
- [x] This file states `import-from-1688` is out of scope.

## Update Log

### 2026-12-09

- [x] Created by plan 19 phase 2 (research ban-risk policy).
