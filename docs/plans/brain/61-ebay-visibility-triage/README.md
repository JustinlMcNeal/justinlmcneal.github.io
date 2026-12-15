# KK Brain — eBay visibility triage

**Goal:** Find out why most eBay listings are not seen or clicked and fix the causes plans 49, 51 and 54 do not own. Rank listings by clicks lost, name the cause (category, item specifics, title front, price, policy), probe our search position through the official API, hand title, photo and price causes to the existing optimizers as priority hints, and (capped, with undo) fix category and item specifics.

**Done when:** `v_brain_visibility_triage` is live and a SELECT returns the ranked queue; the Tools section shows the funnel, queue, cause and owner per listing on a phone-width layout; `VISIBILITY-FINDINGS.md` records cohort A and B causes; a dry `mode:"visibility"` run writes no listing; any live category or specifics fix is within the cap, logged with undo and tracked as a plan 45 experiment (or 0 changes with a reason); no scraping, no spend, and no do-not-list, backorder or frozen-coin SKU was touched. Every earlier PHASES row is Done.

**Status:** Done (2026-12-15)

**Auto-chain:** off

**Gated phases:** 5 (apply, deploy, cron, evidence, capped live category/specifics fix), 6 (runbook, scoped push + close)

**Auto-run-gated:** on

**Owner approval:** Approved by Justin 2026-12-15 (t208u/t209u): full run incl. gated phases and capped live eBay writes for this plan's purpose. Auto-chain on, Auto-run-gated on. Customer email/SMS/push and spending still need his go.

**Depends:** brain/37 Done and brain/60 Done (hard-stop in phase 1). Plans 33, 44, 49 and 51 Done.

**Batch order (t209u):** Waiting (after 37 Done, then plan 60 Done). Plan 60 phase 6 releases this plan because both touch brain-ebay-pulse and the Tools tab. UI mounts as a section in the existing Tools tab.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · traffic [`../44-traffic-impressions/`](../44-traffic-impressions/) · market intel [`../33-market-intel/`](../33-market-intel/) · text [`../49-listing-text-optimizer/`](../49-listing-text-optimizer/) · photo [`../51-listing-photo-optimizer/`](../51-listing-photo-optimizer/) · price [`../54-price-ads-offer-optimizer/`](../54-price-ads-offer-optimizer/)

## Why (data, read-only query 2026-12-15, last 30 days, plan 44 traffic import latest 2026-12-14)

| Fact | Number |
|---|---|
| Listable active eBay listings (not do-not-list) | 46 |
| Impressions to views | 13,924 impressions, 54 views (0.39% click-through) |
| eBay units sold, last 30 days | 8 (about 15% of the 54 views, so visibility, not checkout, is the bottleneck) |
| Concentration | 11 listings with >= 500 impressions hold 10,737 impressions (77%) and 37 views (0.34%) |
| Invisible tail | 24 of 46 listings have < 50 impressions (9 have zero) and produced 9 views |
| Biggest misses | KK-0017 1,863 impressions, 3 views; KK-0016 1,359, 2; KK-0059B 856, 1; KK-0059 840, 0; KK-0023 453, 0 |
| Title length | 42 of 46 titles are under 40 characters (eBay allows 80); avg impressions 295 (<20 chars, 15 listings), 270 (20-39, 27 listings), 641 (40-59, 3 listings), 289 (60+, 1 listing) |
| Category spread (all 47 active) | category 45230: 10 listings, avg 622 impressions; 45237: 21 listings, avg 234; 175662: 3, avg 533; 169291: 3, avg 135 |
| Optimizer output so far | text trials 3 live / 2 restored / 1 failed; photo 3 restored / 3 refused; price 5 live / 4 restored / 3 failed |

The title-length and category rows are small samples. Phase 1 tests them before any listing change; nothing here asserts a cause until the findings doc does.

## Phase 1 findings

Run 2026-12-15 (ET), read-only. Full detail in [`VISIBILITY-FINDINGS.md`](VISIBILITY-FINDINGS.md).

- 47 listable active listings (KK-1053 was added today). Cohort A (>= 500 imp): 11 listings, 10,737 imp, 37 views (0.34%), so the problem is clicks. Cohort B (< 50 imp): 25 listings (10 at zero), 164 imp, 9 views.
- 45230 vs 45237: **neither category nor title length explains the gap.** Medians are 325 vs 2, CTR is about the same (0.42% vs 0.37%), and name length is about the same (23 vs 25). The average gap comes from 4 in-stock winter beanies.
- Cohort A causes: title front 4 (plan 49), photo 2 (plan 51), price 1 (plan 54), no signal or frozen 4. Cohort B causes: photo 9, category 5 and aspects 4 (phase 5), title front 1, stock, new or duplicate 6.
- Caveats: traffic covers only 2 days (2026-12-13..14), not 30. The DB has no live eBay title (`title_len` is the site name), no listing aspects and no policy ids. Phase 3 must read `get_item` / `get_offers` before scoring title front or aspects.
- Plan 33 tables and views exist but hold no comps or keywords yet (1 voided test row). The rank probe should write into `brain_market_comps` so the title-gap and price-position views fill from it.

## Not covered by Done plans

Plan 44 measures impressions and views. Plans 49, 51 and 54 change one listing at a time on a profit window and do not choose where to start or look at category and item specifics. Plan 33 stores comps and keyword gaps as proposals. None ranks listings by clicks lost, assigns a cause and owner, probes our search position, or fixes category and item specifics.

## Locks

- Read through official APIs only; no scraping of eBay pages; probe capped at one call per listing per day.
- No listing change for do-not-list SKUs, backorder or hack-order SKUs, or frozen coins KK-0067, KK-0069 and the Lucky Set. No Apple or car logos, military coins or licensed characters in any text it touches.
- Live writes: category and item specifics only, max 2 per day and 6 total, undo kept, plan 45 experiment per change. No title, photo or price write; plans 49, 51 and 54 keep those and their churn limits.
- New view and table: security_invoker view, revoke PUBLIC/anon, GRANT SELECT admin/service_role. Migrations `20270246*` (free on 2026-12-15; plan 60 uses `20270245*`).
- New cron uses `x-cron-secret` auth.
- UI is a section in the existing Tools tab; no new tab.
