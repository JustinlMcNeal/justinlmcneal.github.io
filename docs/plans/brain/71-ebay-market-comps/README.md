# KK Brain - eBay market comps (active competition + cached sold prices)

**Goal:** Give the brain and KK Listings real market context for each eBay listing - what comparable listings cost right now (official eBay Browse API) and what similar items actually sold for (a cached, quota-guarded free-tier sold-comps API) - at $0 per month, with no scraping and no risk to the eBay seller account.

**Done when:** A daily collector stores one active-market snapshot per eligible listing (clean active count, landed-price p25 / median / p75, `top10_median_landed` for the first 10 Best Match comps, free-shipping share, a Top-10 winner teardown, top competitor keywords and Top-10 mobile-first phrases) from the official Browse API using the application token, limited to US-located fixed-price comps and excluding our own seller and junk lots / parts listings; a swappable sold-comps adapter (CompSniper first, Soldgraph second) stores 30-day-cached sold summaries only for market queries that need them (sibling listings that share a normalized market query share one cache row and one call), under a hard monthly cap per provider, and fails closed to "no sold data" when no key is set or the cap is reached; the listing diagnosis carries the market context in its evidence, sets the existing `price_not_best_total` fact from it (against the Top-10 median when there are enough clean rows), exposes `sell_through_rate` and a demand tier, and adds flags only (`priced_above_market`, `priced_below_market`, `title_keyword_gap`, teardown gaps; no new cause, no new lever, no price write); a live proof shows $0 spent, call counts under the caps, and no scraping; selftests, a live-DB dry run, docs, and indexes are done; every PHASES row is Done.

**Status:** Active — promoted 2026-12-21

**Auto-chain:** on

**Gated phases:** 7 (provider signup keys and secrets, cron, deploy, first live third-party calls, live proof, scoped push)

**Auto-run-gated:** on

**Depends:** Plans **33** (market intel, Done 2026-12-14; its POLICY.md is amended by this plan), **61** (visibility triage, Done 2026-12-15; owns the existing Browse API rank probe), **65**, **66** Done. Plan **70** (draft, not promoted) edits the same diagnosis files; see Sequencing.

**Links:** [`PHASES.md`](PHASES.md) - [`PROMPTS.md`](PROMPTS.md) - market intel [`../33-market-intel/`](../33-market-intel/) ([`POLICY.md`](../33-market-intel/POLICY.md)) - visibility triage [`../61-ebay-visibility-triage/`](../61-ebay-visibility-triage/) - diagnosis [`../66-listing-diagnosis-agent/`](../66-listing-diagnosis-agent/) ([`CAUSES.md`](../66-listing-diagnosis-agent/CAUSES.md)) - sibling draft [`../70-smart-ctr-and-nonblocking-multibuy/`](../70-smart-ctr-and-nonblocking-multibuy/) - authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why (owner 2026-12-21)

Justin wants the brain to judge price, title, and effort against the real market, not only against our own numbers, and does not want to pay for a data service or risk the eBay account. Checked on 2026-12-21 (this chat, repo reads and the sources Justin pasted):

1. **eBay does not give other sellers' impressions or CTR.** Only market price, titles, and (from third parties) sold prices are reachable.
2. **A Browse API probe already exists.** `supabase/functions/_shared/brainVisibilityMode.ts` (plan 61) calls `/buy/browse/v1/item_summary/search` with `getAppToken()` (client credentials, scope `https://api.ebay.com/oauth/api_scope`, in `_shared/ebayUtils.ts`) to find our own rank, capped at 60 probes a day (`PROBE_DAILY_CAP`). It stores no competitor prices. This plan reuses that token path and adds a price-and-title summary of the same kind of search.
3. **Plan 33 already has comp tables, and its policy blocks this.** `brain_market_comps` / `brain_market_imports` accept only five source keys by CHECK constraint, and `POLICY.md` forbids "competitor crawls of any site" and any eBay network call except our own account's APIs. Existing consumers read `v_brain_market_price_position` (`brain-ebay-pulse`, `brainQtyMultiBuyAuto.ts`). Adding competitor rows there would silently change multi-buy and the gap proposals, so this plan uses its own tables and records a policy amendment instead.
4. **Diagnosis has a price-lever input nobody feeds.** `price_not_best_total` is read in `listingDiagnosisCore.ts` (line 167: a `price` lever for `low_conversion` is skipped unless it is true). A repo grep of `supabase`, `scripts` and the plan 66 / 67 docs finds it set only in `66-listing-diagnosis-selftest.mjs`, never from live data. Market comps are the missing source.
5. **Sold data is only available from hosted third parties.** The CompSniper and Soldgraph repos Justin sent contain docs and an MCP wrapper, not scraper code. Their free tier is 100 requests a month each (as stated in the README Justin pasted; phase 1 re-checks both providers' current terms). `bintangtimurlangit/ebay-terapeak-mcp` drives a patched browser against private Seller Hub endpoints and is **rejected**.

## Not this plan

- Any scraping, any fetch of an eBay web page, any browser automation, Terapeak or Seller Hub private endpoints, CloakBrowser, Apify.
- Writing a price, title, ad, offer, or listing from comps (including from `priced_below_market`, `demand_tier`, or the teardown). Comps are read-only context; every existing gate (plan 65 floor, 10% move cap, plan 67 start gate, plan 66 lever order, daily caps) stays.
- A paid plan with any provider, buying credits, or a card on file. If a cap is hit the system degrades to "no sold data".
- New causes or new levers (the plan 66 cause list changes only by a locked owner decision).
- Changing plan 33's tables, constraints, views, or its paste flow. Changing `v_brain_market_price_position`.
- Amazon, Walmart, TikTok, site-only products, other eBay sites.
- Adding sold or active comps to the phone UI (later plan).

## Locked decisions (owner 2026-12-21)

Layer 1 - active comps (official eBay Browse API)

| Topic | Decision |
|---|---|
| Source | `GET {EBAY_API}/buy/browse/v1/item_summary/search` with the application token from `getAppToken()`. Never the seller user token, never a seller scope. Same path plan 61 already uses. |
| Own listings | Our own seller is excluded from every stat (match on `seller.username` in the result). Justin names the seller as `karrykrazee`; a repo grep of `supabase/functions` found no hard-coded seller name, so phase 1 confirms where to read it (config, not code) and the selftest proves the exclusion. **(detail)** |
| Query | Built from our product name by a pure function, one search per eligible listing per ET day at most, reusing the keyword idea in plan 61 (`primaryKeyword`) without importing the visibility module. For listings with a `family_key`, color / size / variant tokens are stripped so same-family siblings produce the same normalized market query (see Sold cache sharing). **(detail)** |
| Comp filters | Server-side filters on the Browse search, **candidate syntax, unverified until phase 1**: `itemLocationCountry:US`, `buyingOptions:{FIXED_PRICE}`, our condition (for example `conditions:{NEW}`), and our eBay category via the search `category_ids` parameter. Phase 1 confirms the exact filter names and values `item_summary/search` accepts and where our condition and category id are stored. A filter phase 1 cannot confirm is dropped server-side and enforced client-side from the result fields instead (and recorded in the snapshot `filters` column). Order is the API default (Best Match); phase 1 verifies that the default sort is Best Match and that result order is the rank. **(detail)** |
| Junk filter | A deterministic client-side filter in the pure core runs **before** any price stat: it drops titles that look like bulk lots, bundles, wholesale or bulk sales (`lot`, `bundle`, `wholesale`, `bulk`), broken / for-parts listings (`for parts`, `parts only`, `not working`, `broken`, `as is`), and case-only or replacement-part listings (`case only`, `cover only`, `replacement`). A term is **not** applied when our own title contains it, or when our own listing is a known lot / bundle (phase 1 names the field), so a bundle is compared with bundles. The regex list is final in the phase 3 code and selftest. Counts are stored: `raw_count`, `junk_excluded_count`, clean count. Own seller is removed first. **(detail: term list)** |
| Stats | Per snapshot: **clean** active count, p25 / median / p75 of **landed price** (item price + shipping, cents) over all clean non-own rows, **`top10_median_landed`** over the first 10 clean non-own rows in Best Match order (`top10_n` rows used; null when `top10_n` is under 5), free-shipping share, top title keywords (`titleKeywords` idea from `marketIntelCore.ts`), `top10_mobile_phrases`, the Top-10 teardown, sample size, query, ET date. Fewer than 5 clean competitor listings = `thin_market` (low confidence; never drives a lever). The existing statistical outlier trim stays and runs after the junk filter. Page size is 50 by default; phase 1 confirms the maximum `limit`. **(detail: the 5, the 50)** |
| Top-10 winner teardown | Taken from the same Browse payload (no extra call): `top10_free_shipping_pct`, `top10_avg_photo_count`, `top10_top_rated_pct`, plus returns or shipping-speed signals if phase 1 finds them populated. **None of these field names is verified yet.** Candidate `item_summary` fields to check in phase 1: `image`, `additionalImages` (photo count = 1 + additional images when present), `topRatedBuyingExperience`, `shippingOptions` (free = lowest cost 0), and any return or handling-time field. Phase 1 locks which are populated and which are nullable; a missing field gives a null stat, never a guessed zero. Phase 2 columns follow what phase 1 locks; unlocked optional signals go in a `teardown` jsonb column. Evidence-only teardown gaps compare our side (`our_photo_count`, `our_free_shipping`; sources named by phase 1) with the Top-10 stats, for example `photo_count_below_top10` and `shipping_paid_vs_top10_free`. **(detail: gap thresholds)** |
| Mobile-first phrases | `top10_mobile_phrases`: 2 and 3 word buyer phrases (bigrams and trigrams, stop words and punctuation dropped) mined from the **Top-10 clean titles only**, each with `titles_seen` (how many of the 10 titles contain it) and `in_first_40` (how many contain it fully inside the first 40 characters of the title, the mobile search fold). Kept when seen in at least 3 of the 10 titles; the top 8 are stored. `top_competitor_keywords` (single words over all clean titles) stays for continuity. **(detail: 3 of 10, 8, 40)** |
| Budget | Daily call cap lives in config, default 40 searches a day, separate from the plan 61 probe cap. Teardown, Top-10 stats and phrases come from the same response, so they add no calls. Phase 1 reads the app's real Browse quota from the eBay developer account docs or portal and records it; if the quota is smaller than assumed the cap shrinks. Quota is an assumption until phase 1 checks it. |

Layer 2 - sold comps (cached, capped, swappable)

| Topic | Decision |
|---|---|
| Providers | Adapter interface `fetchSoldComps(query, opts)`. Primary **CompSniper** (`https://api.compsniper.com/v1/scrape?keyword=&sold=true&ebaySite=ebay.com`, Bearer key, response `summary.median / p25 / p75`, `totalItems`, error codes include `quota_exceeded` and `rate_limited`, per the API docs Justin pasted). Optional second **Soldgraph** (async `202` with a `poll_url`). Phase 1 verifies both against the providers' own docs and terms before any code. |
| Keys | Env secrets `COMPSNIPER_API_KEY` and `SOLDGRAPH_API_KEY` on the Edge function. Never in the repo, chat, or logs. Missing key = provider disabled, not an error. |
| Cost | $0. Free tier only. Hard monthly cap per provider, default **80** (below the 100 free). Each attempted call is claimed in a ledger **before** the request, so a crash cannot undercount. Phase 1 confirms how a request is counted (whether `count=240` or a bulk call costs more than 1). Cap reached = stop and mark `sold_source = none`. **(detail: 80)** |
| Cache | 30 days per normalized market query key (`query_key`). A fresh cache row is reused; nothing is re-requested inside 30 days, including when the answer was "zero sold". **Sibling sharing:** the cache is keyed by `query_key` (and provider), not by SKU, so color / size variants and same-family siblings that normalize to the same market query reuse one row and one ledger claim; the row records `family_key` when known and the first requesting SKU. Phase 1 checks that the providers' terms allow storing summaries for 30 days; if not, the TTL shrinks to what the terms allow. |
| What is stored | Summary only: window, sold count, landed median / p25 / p75 (cents), Best Offer share when given, provider, fetched time. No buyer names, no raw item dump by default. |
| Who gets a sold lookup | Not every listing, and one lookup per **distinct `query_key`**, not per listing. Priority order until the cap (a key takes the best priority of its listings): (1) listings the diagnosis calls `low_conversion` or whose price is above the Top-10 median (active p75 when Top-10 is null); (2) listings with the `price` or `best_offer` lever named; (3) keys with no sold cache. At about 48 active listings, a 30-day refresh of the priority set fits under 80 a month, and sibling sharing makes it smaller. **(detail)** |
| Sold window | Each cache row stores the provider's `window_days` and `sold_count` as returned. Phase 1 records what window each provider uses (an assumption until then). |
| Degrade | No key, cap hit, provider error, or timeout: diagnosis keeps working on Layer 1 alone with `sold_source: none` in its evidence. Nothing throws. |
| Never | Retry a `quota_exceeded` or `429` in a loop (one bounded retry after `Retry-After` for `rate_limited` only), call a provider from the diagnosis run itself, or call anything for a do-not-list, backorder, or frozen-coin listing. |

Integration with listing diagnosis (plan 66)

| Topic | Decision |
|---|---|
| Where | A new view `v_brain_market_comps_context` (latest snapshot + unexpired sold cache + our landed price) feeds `supabaseDiagnosisIo` in `listingDiagnosisMode.ts`. Diagnosis never makes a network call. |
| Fields | `active_count`, `active_median_landed`, `top10_median_landed`, `top10_n`, `our_vs_active_pct`, `our_vs_top10_pct`, `price_reference` (`top10` or `active`), `sold_count`, `sold_median_landed`, `sold_window_days`, `sell_through_rate`, `demand_tier`, `top_competitor_keywords`, `top10_mobile_phrases`, `top10_free_shipping_pct`, `top10_avg_photo_count`, `top10_top_rated_pct`, `our_photo_count`, `our_free_shipping`, `teardown_gaps`, `junk_excluded_count`, `comps_age_days`, `sold_source`, `thin_market` in `evidence.market` (teardown fields null where phase 1 finds the API does not supply them). |
| Price signal | `price_not_best_total` is set true only when: not `thin_market`, comps age is 7 days or less, and our landed price is at least 10% above the **reference median** (and, when sold data exists, above the sold median). The reference median is `top10_median_landed` when `top10_n` is 5 or more, else the overall clean active median; `price_reference` records which. Flag `priced_above_market`. The `price` lever then goes through plan 65 / 67 gates unchanged. **(detail: 10%, 7 days, 5)** |
| Margin recovery | Flag `priced_below_market` (evidence only) when: not `thin_market`, comps age is 7 days or less, `top10_n` is 5 or more, the listing is not `low_conversion` and has recent sales (the existing sales-in-window fact in `ListingFacts`; phase 6 names it), and our landed price is at least 15% below `top10_median_landed` (and below `sold_median_landed` when sold data exists). It is mutually exclusive with `priced_above_market`. It is a read-only signal for KK Listings and Justin: **no price write, no new cause, no new lever**, and any later price test goes through the existing plan 65 / 67 gates. **(detail: 15%)** |
| Demand | `sell_through_rate = sold_count / (active_count + sold_count)`, computed in `v_brain_market_comps_context` only when unexpired sold data exists and the denominator is above 0. `active_count` is the clean active count and `sold_count` is the provider's count over its own window (both from the query window), so it is a **relative demand-vs-competition ratio**, not a true category sell-through. Phase 1 locks the `active_count` basis (clean sample vs the API `total`). Evidence-only `demand_tier` (not on `thin_market`): `high_demand` at or above `sell_through_high_pct` (default 50), `crowded` below `sell_through_low_pct` (default 20), else `balanced`. Defaults are untested starting guesses; phase 6 `EVIDENCE.md` shows the live distribution and may recalibrate them with a recorded reason. Plan 72 may read the tier to choose where to spend effort; plan 71 never acts on it. **(detail: 50, 20)** |
| Title signal | Flag `title_keyword_gap` when 3 or more of the `top10_mobile_phrases` kept (seen in at least 3 of the Top-10 titles) are missing from our title (a phrase counts as present when all its words appear in our normalized title). When `top10_n` is under 5, fall back to the older rule on `top_competitor_keywords` (3 or more keywords seen in at least 3 competitor titles are missing). Missing phrases that sit in the first 40 characters of at least 3 competitor titles are listed as `mobile_fold_gaps` in evidence. In `low_ctr` the flag moves `title` ahead of `photos` in the lever order the cause already allows; it never adds a lever. **(detail)** |
| Priority | `thin_market`, `saturated` (active count at or above the 90th percentile of our own listings' active counts), `demand_tier`, and `teardown_gaps` are evidence only. |
| Rules version | Evidence-only fields and flags (`priced_below_market`, `demand_tier`, teardown) do not change rules. The lever-order tweak and the price signal change behavior, so `RULES_VERSION` goes up by one from whatever it is when this phase runs (2 if plan 70 shipped, else 2 from 1). **(detail)** |
| Review | Phase 1 checks whether KK Listings' review packet (`listingReviewMode.ts`) already carries `evidence`; phase 6 adds `evidence.market` to it if not. KK Listings may use comps as its data reason; it still cannot change a lever the gates block. |

General

| Topic | Decision |
|---|---|
| Tables | New: `brain_market_active_snapshots`, `brain_market_sold_cache`, `brain_market_provider_calls` (ledger, with `query_key`), and a small config table or row (phase 1 decides; `brain_settings` is a one-row table with fixed columns - `id = 1` check, no key/value - so it is **not** where thresholds go; `brain_listing_create_config` and `brain_price_offer_config` are the existing patterns). A grep on 2026-12-21 found no existing object with these names, or with `compsniper` / `soldgraph` (searched `supabase`, `scripts`, `docs`). Snapshot and sold-cache columns for the Top-10 stats, teardown, phrases, `family_key`, and `query_key` are listed in PHASES phase 2. RLS: admin SELECT, service role ALL, anon denied. |
| Collector | New pulse mode `market_comps` on `brain-ebay-pulse` (same auth as `visibility`, `dry_run` writes nothing) with logic in a new `_shared/marketCompsMode.ts` taking injected deps like `brainVisibilityMode.ts`. No new Edge function. One new cron entry (file only; applied in the gated phase), scheduled before the 3:15 AM ET diagnosis. Phase 1 confirms current cron times. |
| Policy | `POLICY.md` in plan 33 gets a dated amendment: official Browse API and two named hosted sold-comps providers are allowed for **market context only**; the forbidden list (scraping, Apify, page fetches, Terapeak / Seller Hub automation) is unchanged. Justin promoting this plan is the approval; phase 8 writes it. |
| Do-not-list | `ebay_do_not_list`, backorder / hack-order SKUs, and frozen coins (KK-0025, KK-0034, KK-0034B, KK-0054, KK-0067, KK-0069, KK-0067-0069B) are never queried. Nothing here suggests listing a blocked SKU. |
| Parallel | Phases 2, 3, 4 together (new files only). Edits to `brain-ebay-pulse`, `listingDiagnosisCore.ts`, `listingDiagnosisMode.ts`, `brain-safe-act` are `solo`. |

## Browse API facts to verify in phase 1 (unverified; do not code against them before then)

Nothing below has been checked against a live Browse API response or the current eBay docs. Phase 1 reads the docs (and records the exact names), and records a "verified / not present / nullable" result for each in Phase 1 findings:

1. `filter` syntax and value names for US location (`itemLocationCountry`), fixed price (`buyingOptions`), condition, and the `category_ids` parameter.
2. Default sort is Best Match and result order is the rank; maximum `limit`; whether `total` is present and what it counts.
3. `item_summary` fields for price, shipping (`shippingOptions`), seller username, `image`, `additionalImages`, `topRatedBuyingExperience`, and any returns or handling-time field. Anything absent from search results is recorded as null-only, and the teardown stat that needs it is dropped or left nullable (the full item call is not used: it would multiply calls).
4. Where our own condition, eBay category id, photo count, free-shipping flag, `family_key`, and any lot / bundle indicator live.
5. The sold window (`window_days`) each provider uses.

## Revision 2026-12-21

Seven market-intelligence upgrades approved by Justin were folded in: (1) US / fixed-price / condition / category filters plus a deterministic junk-comp filter, (2) `top10_median_landed` and a Top-10 reference for the price signal, (3) sold-cache sharing across sibling SKUs by normalized market query, (4) the Top-10 winner teardown, (5) `sell_through_rate` and a demand tier, (6) Top-10 mobile-first bigram / trigram phrases, (7) the evidence-only `priced_below_market` flag. Phase numbers 1 to 8 and migration prefix `20270259` are unchanged; plan 72 field references (`evidence.market`, price position) stay valid.

## Sequencing with plan 70 (shared files)

Verified by reading plan 70's README and PHASES on 2026-12-21:

- Plan 70 phases 5 and 6 edit `listingDiagnosisCore.ts` and `listingDiagnosisMode.ts`, bump `RULES_VERSION` 1 to 2, and update `66-listing-diagnosis-selftest.mjs` and `CAUSES.md`. Plan 70 phase 8 deploys `brain-ebay-pulse` and `brain-safe-act`. Plan 70 migration is `20270258`; this plan uses `20270259`.
- This plan's phase 5 adds a mode to `brain-ebay-pulse/index.ts` and phase 6 edits the same two diagnosis files.
- **Run plan 70 first.** Phases 1 to 4 of this plan only add new files and can run beside plan 70. Do **not** start phase 5 while a plan 70 phase that edits `brain-ebay-pulse` is open, and do **not** start phase 6 until plan 70 phase 9 is Done (or Justin says otherwise). Phase 7 deploys `brain-ebay-pulse` once, after plan 70 phase 8, so the collector and plan 70's changes ship from one tree.
- Working tree note: on 2026-12-21 `git status` already shows many modified files (including the three plan indexes from plan 70's draft). Phases touch only files this plan owns and back up before editing any file that is already modified.

## Parallel chats

```text
OK:   phases 2, 3, 4 together (new files only), Depends met
OK:   phases 1 to 4 beside plan 70 (this plan adds new files only)
NOT:  phase 5 or 6 beside any plan 70 phase that edits the shared files
NOT:  solo beside anything
```

See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## Constraints

- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. No `node:*` imports under `supabase/functions`. Never print secrets, keys, or buyer names. Back up before editing uncommitted files; never delete them.
- No scraping and no eBay web-page fetch, ever. The only eBay network call this plan adds is the official Browse API with the application token.
- Third-party calls happen only from the collector mode, only under the caps, and only after phase 7 (Justin supplies keys). Phases 1 to 6 make no third-party sold-comps call.
- Do not touch plan 20 files, `products.html`, `listingDraft.js`, or any already-modified file this plan does not own.
- Phase 1 is read-only (public web reads of provider docs and terms are allowed). Migrations and deploys are internal infra (standing permission); provider signup, secrets, and live third-party calls need Justin's go in the phase 7 chat.

## Phase 1 findings (2026-12-21, read-only)

Verified indexes: `docs/plans/brain/71-ebay-market-comps/README.md`, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md` are all **Active**.

- **(a) eBay Browse API (`GET /buy/browse/v1/item_summary/search`)** *(checked eBay OAS3 `buy_browse_v1_oas3.json`, Buy API Field Filters `ref-buy-browse-filters.html`, API Call Limits docs)*:
  - **Quota:** Default **5,000 calls/day** for Browse API (higher via Application Growth Check). Plan 61 (`PROBE_DAILY_CAP = 60`) + plan 71 (~45 eligible active listings) = ~105 calls/day (~2.1% of default).
  - **Verified filters & params:** `filter=itemLocationCountry:US`, `filter=buyingOptions:{FIXED_PRICE}` (defined at leaf category level; pair with leaf `category_ids`), `filter=conditions:{NEW}` (or `conditionIds:{1000}`; `conditions:{NEW}` is safer across categories), `filter=price:[min..max],priceCurrency:USD`, and top-level query param `category_ids=<leafId>`.
  - **Default sort, limit, total:** Omitting `sort` returns **Best Match** order (array order = rank). `limit` min `1`, max `200`, default `50`. `SearchPagedCollection.total` is returned, but eBay warns it is only an approximate indicator (varies with variations; not for pagination).
  - **Result & teardown fields on `ItemSummary`:**
    - `price` (`ConvertedAmount`), `seller.username`: **verified**.
    - `image`, `additionalImages`, `topRatedBuyingExperience` (boolean; Top Rated Plus implies >=30d returns & <=1d handling), `shippingOptions` (with `shippingCost`, `shippingCostType`, `min/maxEstimatedDeliveryDate`, `guaranteedDelivery`): **verified (nullable/optional)**.
    - **Returns / handling-time (`returnTerms`, `handlingTime`):** **ABSENT** on `ItemSummary` (only on `getItem`).
  - **Own-seller exclusion:** **`filter=excludeSellers:{<username>}` is supported server-side** (verified in `ref-buy-browse-filters.html`). Keep client-side `seller.username` check as defense-in-depth.
  - **Flagged `(detail)` changes:** (1) Drop returns/handling-time from Top-10 teardown (use `topRatedBuyingExperience` as the only TRP proxy; never call `getItem` per comp). (2) Pass `excludeSellers:{<seller>}` server-side in addition to client-side filtering.

- **(b) Seller username storage** *(checked repo greps + `supabase secrets list`)*:
  - No `EBAY_SELLER_USERNAME` secret exists and no code hard-codes `karrykrazee` (`brainSupport.ts` takes `sellerUsername` as a param).
  - Store `ebay_seller_username` in plan 71's new singleton config table `brain_market_comps_config` (with optional env override) so code never hard-codes the name.

- **(c) CompSniper** *(checked `compsniper.com/terms` [updated 2026-11-09], `/docs`, `/docs/rate-limits`, `/docs/api-reference`, `/docs/bulk-search`)*:
  - **Keep (terms allow automation, commercial/internal use, and caching):** Section 6 explicitly permits commercial & internal business tools on every plan including free (*"what you build on top of the data is yours"*); no prohibition on 30-day summary caching or reusing one normalized `query_key` across sibling SKUs inside one business. Forbidden: reselling raw API access, sharing one key across separate businesses, or creating multiple free accounts.
  - **Request counting:** Free tier = **100 req/month**. `GET /v1/scrape?sold=true` with `count=240` = **1 request** (billed per search, not per result). `POST /v1/bulk-search` (up to 20 keywords) charges **1 request per successfully allocated keyword** (failed keywords not charged; quota-skipped return `429 quota_exceeded`).
  - **Rate limit & `Retry-After`:** 30 req/min on Basic (20/min extra cap on `/v1/research/sold`). `429` (`rate_limited`) returns `Retry-After` / `retry_after` — do at most 1 bounded retry with jitter; never retry `quota_exceeded`.
  - **Sold `window_days`:** Public eBay sold via `/v1/scrape?sold=true` covers **~90 days** (`soldAfter`/`soldBefore` supported); `/v1/research/sold` covers up to 3 years (50 rows/page).

- **(d) Soldgraph** *(checked `soldgraph.com/terms`, `/docs`, `/docs/api/sold`, `/llms.txt`)*:
  - **Keep (terms allow automation, internal analysis, and caching):** Terms permit using API output *"in your own products and analysis"*; no prohibition on 30-day summary caching or sibling `query_key` reuse inside one business. Forbidden: multiple free accounts, sharing/reselling keys or raw API access.
  - **Request counting & `202` / `poll_url`:** Free tier = **100 req/month**. `GET /v1/ebay/sold` with `count=200` (options 40/60/120/200, default 40) = **1 request at any size**. First call typically returns HTTP `202` (`status: "pending"`, `poll_url`); poll `GET https://api.soldgraph.com{poll_url}?wait=20` until `complete` or `failed`. **Polling costs 0 extra requests** (*"Each completed search costs one request, and failed searches are free"*; zero-result searches cost 1 request; server caches 15 min).
  - **`Retry-After` & sold `window_days`:** Specific `429` `Retry-After` header text was not detailed in fetched pages (treat as standard `Retry-After` + bounded single retry, never retry quota exhaustion). Sold window = **~90 days** (*"eBay shows sold listings for about the last 90 days"*).

- **(e) Supabase function secrets** *(checked `supabase secrets list --project-ref yxdzvzscufkvewecvagq`, names only)*:
  - `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET`, `EBAY_FULFILLMENT_POLICY_ID` exist.
  - **No CompSniper or Soldgraph key exists today** (no `COMPSNIPER_*` or `SOLDGRAPH_*` secret). Phase 7 (gated) needs Justin to add `COMPSNIPER_API_KEY` (and optionally `SOLDGRAPH_API_KEY`).

- **(f) Plan 61 probe load & cron schedule** *(checked `brainVisibilityMode.ts`, `SETUP_LISTING_DIAGNOSIS_CRON.sql`, live `cron.job`)*:
  - Plan 61 `PROBE_DAILY_CAP = 60`/day.
  - Live ET crons (dual-hour EDT/EST): `brain-visibility-probe-nightly` `15 6,7 * * *` (2:15 AM ET), `brain-experiment-eval-daily` `0 7,8 * * *` (3:00 AM ET), `brain-listing-diagnose-daily` `15 7,8 * * *` (3:15 AM ET), `brain-listing-review-daily` `40 7,8 * * *` (3:40 AM ET).
  - **Schedule `market_comps` at `35 6,7 * * *` (2:35 AM ET)** with a 2 AM ET hour guard (20 min after visibility, 40 min before `listing_diagnose`).

- **(g) Config storage choice** *(checked `brain_settings` and existing config tables)*:
  - `brain_settings` is a 14-column fixed singleton (`id = 1`, no KV store).
  - Use a new singleton config table **`public.brain_market_comps_config`** (`id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1)`, `set_updated_at`, admin SELECT, service ALL, anon revoked), matching `brain_price_offer_config` / `brain_ctr_benchmark_config`.

- **(h) Eligible listing count & 80/month sold cap proof** *(checked live `products`, `brain_family_members`, `brain_listing_diagnoses` on 2026-12-21)*:
  - `products` with `ebay_status = 'active'`: **48** total (44 `is_active = true`, 4 `is_active = false`). Excluding `ebay_do_not_list` (0 active; 6 ended), `site_only_backorder` (0), and frozen coins `KK-0067` / `KK-0069` / `KK-0067-0069B` (3) leaves **45 eligible active eBay listings** (42 if `is_active = true`).
  - All 45 belong to `brain_family_members` and collapse into **17 distinct `family_key` groups** (including 4 `is_pack` rows).
  - **Cap holds easily:** worst-case 100% monthly refresh = **17 calls/month** with sibling sharing (45 even without sharing) — well under the **80/month** cap per provider. (2026-12-21 diagnoses had 0 `low_conversion` and 0 `price`/`best_offer` levers.)

- **(i) `listingReviewMode.ts` & `evidence`** *(checked `supabase/functions/_shared/listingReviewMode.ts`)*:
  - `supabaseReviewIo.loadDiagnoses` SELECTs `evidence` and `leverChangeRefused()` reads `row.evidence`, but `runListingReview` does **not** return `evidence` in its JSON response or call KK Listings directly. KK Listings reads `brain_listing_diagnoses` (including `evidence` jsonb) directly, so writing market context into `brain_listing_diagnoses.evidence` exposes it without modifying `listingReviewMode.ts`.

- **(j) `price_not_best_total` readers/writers** *(checked repo-wide grep)*:
  - **Only reader:** `supabase/functions/_shared/listingDiagnosisCore.ts:152` (`if (lv === "price" && cause === "low_conversion" && !l.price_not_best_total) continue;`) + selftest `66-listing-diagnosis-selftest.mjs:59`.
  - **Nothing sets it today**, and **nothing else should set it** besides plan 71's market-comps context.

- **(k) Migration `20270259`, plan 70 state, `RULES_VERSION`** *(checked `supabase/migrations/2027025*.sql`, `70-.../PHASES.md`, `listingDiagnosisMode.ts:26`)*:
  - Latest migration is `20270258_brain_search_ctr_benchmark.sql` — **`20270259` is free**.
  - Plan 70 is **100% Done** (phases 1–9 all `Done (2026-12-21)`).
  - `listingDiagnosisMode.ts:26` has **`export const RULES_VERSION = 2;`** (plan 71 bumps to `3`).

- **(l) Edge functions bundling changed files** *(checked imports across `supabase/functions/*/`)*:
  - **Only `brain-ebay-pulse`** imports diagnosis, review, visibility, and market-intel shared modules. Only `brain-ebay-pulse` deploys for this plan.

- **(m) Source of truth for our product/listing attributes** *(checked DB schema + `_shared/*.ts`)*:
  - **Condition:** Not on `products`; publishers default to `"NEW"` -> store `default_condition = 'NEW'` in `brain_market_comps_config`.
  - **eBay category ID:** `products.ebay_category_id` (100% populated on all 45 eligible active listings).
  - **Photo count:** `brain_photo_coverage.live_count` (latest `checked_on = 2026-12-21`, covers all 48 active eBay products).
  - **Free-shipping flag:** Not a column on `products` (`shipping_status` is `null`/`'mto'`; publish uses `EBAY_FULFILLMENT_POLICY_ID`) -> store `our_free_shipping` (boolean/policy map) in `brain_market_comps_config`, not hard-coded. *(Flagged `(detail)`: verify default `our_free_shipping` value in phase 2/7.)*
  - **`family_key` (plan 64):** `brain_family_members.family_key` (joined on `sku = products.code`; covers all 45 eligible listings).
  - **Lot / bundle indicator:** `brain_family_members.is_pack` (`CHECK (is_pack = (family_key LIKE '%\\_pack'))`; 4 eligible pack rows: `KK-0016B`, `KK-0017B`, `KK-0059B`, `KK-0067B`), plus `brain_bundle_pack_marks` / `inventory_bundle_rules` (0 rows today). Exempt lot/bundle junk terms when `is_pack = true` or our title matches `/\b(\d+-?pack|lot|bundle|set)\b/i`.

- **(n) `active_count` basis & junk-term check** *(checked against all 45 eligible `products.name` values)*:
  - **`active_count` basis:** Use the **clean non-own sample count** from the fetched page (after own-seller and junk removal), **not** eBay's approximate `total` (optionally store `api_total` separately for reference). *(Flagged `(detail)`: clarify `active_count` = clean sample count vs `api_total` in phase 2/3.)*
  - **Junk-term check:** All 12 README terms (`lot`, `bundle`, `wholesale`, `bulk`, `for parts`, `parts only`, `not working`, `broken`, `as is`, `case only`, `cover only`, `replacement`) produced **0 false positives** across all 45 eligible titles; our 4 `2-Pack` listings are cleanly covered by `brain_family_members.is_pack = true`.


## How to execute

1. Leave Status Draft until Justin promotes it. Phase 1 flips this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `roadmap.md` to Active and records findings.
2. One phase per chat: `Do KK brain/ebay-market-comps phase N`.
3. Gated phase 7 waits for Justin's go in that chat.
4. Close (phase 8) marks this README, both indexes, and the roadmap Done.


