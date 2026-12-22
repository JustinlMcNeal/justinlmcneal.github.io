# Evidence — plan 72 winner cloning and impression growth

## Phase 8 — selftests + live-DB dry run (2026-12-22)

Phase 8 was `Blocked (54 p5 selftest fails: pulse block lacks activeListings)`. Justin approved reopening it with three picks (2026-12-22): fix the `activeListings` wiring, add `force_refresh` to `ebay-taxonomy`, and run `growth_scan` locally read-only against the live DB (no `brain-ebay-pulse` deploy).

### 1. Plan 54 p5 selftest fix

- Uncommitted WIP (file mtimes 2026-12-21 19:51 ET) in `_shared/priceOfferOptimizeNightly.ts` and `scripts/brain/54-price-ads-offer-optimizer-p5-selftest.mjs`: it moved the plan 54 nightly caps onto the catalog-scaled caps in `_shared/optimizerDailyCap.ts` (committed `3ac90d6`, 2026-12-20). `nightlyGate(...)` gained a 4th argument `activeListings = 0`, and the p5 check `pulse: write cap from the nightly gate` now also requires `activeListings` inside the plan 54 pulse block. Plan 54 itself is Done (2026-12-13); this WIP is the later scaled-cap change, and its pulse side was never wired.
- Fix in `supabase/functions/brain-ebay-pulse/index.ts` `runPriceOfferOptimize` (backup `backups/plan72-phase8-pre/brain-ebay-pulse.index.ts`): added `import { countActiveEbayListings } from "../_shared/optimizerDailyCap.ts";` and, before the gate call,
  `const activeListings = (await countActiveEbayListings(service).catch(() => null)) ?? 0;` then `priceNightlyGate(..., started, activeListings)`. An unreadable count falls back to 0, which gives the floor caps. Not deployed (pulse deploy stays in gated phase 9).
- Result: `node scripts/brain/54-price-ads-offer-optimizer-p5-selftest.mjs` -> `97 passed, 0 failed`, exit 0.

### 2. Taxonomy cache refresh (real RECOMMENDED specifics)

- `ebay-taxonomy` `get_aspects` got an additive option: `force_refresh === true` skips the <30-day cache and re-reads eBay (read-only Taxonomy GET), then upserts the cache row as before (backup `backups/plan72-phase8-pre/ebay-taxonomy.index.ts`).
- Deploy: `supabase functions deploy ebay-taxonomy --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` -> `Deployed Functions ... ebay-taxonomy`. The CLI first failed with `failed to parse config ... '' has invalid keys: local_smtp` because of an unrelated uncommitted `supabase/config.toml` edit (`[inbucket]` -> `[local_smtp]`). Workaround: the header was swapped to `[inbucket]` only for the deploy and then restored (SHA-256 identical: True).
- `supabase functions list`: `ebay-taxonomy` ACTIVE version 55 (updated 2026-12-22 17:03:25 UTC = 12:03 PM ET); `brain-ebay-pulse` ACTIVE version 85 (unchanged, not deployed).
- Refresh: POST `get_aspects` with `force_refresh: true` for the 12 categories of the 48 active listings. All 12 returned HTTP 200 and `fromCache: false`. DB check afterwards: all 12 `ebay_category_cache` rows have `cached_at` 2026-12-22 17:03 UTC and every aspect carries `usage`.

| Category | HTTP | fromCache | Aspects | With usage | RECOMMENDED | RECOMMENDED not required | Sample Recommended (not required) |
|---|---|---|---|---|---|---|---|
| 155101 | 200 | false | 45 | 45 | 21 | 18 | Color, Theme, Main Stone Color, Pendant Shape, Metal, Material |
| 169291 | 200 | false | 42 | 42 | 21 | 16 | Product Line, Size, Pattern, Character, Closure, Vintage |
| 175662 | 200 | false | 5 | 5 | 1 | 1 | Fineness |
| 230 | 200 | false | 15 | 15 | 7 | 6 | Animal, Color, Character Family, Occasion, Features, Size |
| 234 | 200 | false | 10 | 10 | 3 | 3 | Brand, Color, Character Family |
| 261987 | 200 | false | 46 | 46 | 16 | 13 | Metal Purity, Color, Item Length, Main Stone, Material, Metal |
| 262003 | 200 | false | 53 | 53 | 24 | 21 | Color, Metal, Material, Main Stone, Metal Purity, Secondary Stone |
| 3003 | 200 | false | 23 | 23 | 12 | 9 | Type, Material, Department, Style, Theme, Pattern |
| 3628 | 200 | false | 8 | 8 | 2 | 2 | Color, Features |
| 45230 | 200 | false | 24 | 24 | 14 | 9 | Material, Fabric Type, Theme, Season, Character, Occasion |
| 45237 | 200 | false | 22 | 22 | 11 | 7 | Theme, Material, Character, Accents, Character Family, Style, Size |
| 50677 | 200 | false | 37 | 37 | 16 | 14 | Material, Color, Theme, Main Stone, Metal, Setting Style |

### 3. Suites and type check

| Suite | Exit | Result |
|---|---|---|
| 72-aspect-gap-selftest.mjs | 0 | 22 passed, 0 failed |
| 72-consumers-selftest.mjs | 0 | 66 passed, 0 failed |
| 72-growth-lifecycle-selftest.mjs | 0 | 37 passed, 0 failed |
| 72-growth-scan-selftest.mjs | 0 | 38 passed, 0 failed |
| 72-growth-winner-selftest.mjs | 0 | 42 passed, 0 failed |
| 72-offer-context-selftest.mjs | 0 | 18 passed, 0 failed |
| 72-winner-clone-selftest.mjs | 0 | 44 passed, 0 failed |
| 42-seller-initiated-offers-selftest.mjs | 0 | 109 passed, 0 failed |
| 52-listing-create-after-receive-selftest.mjs | 0 | 188 passed, 0 failed |
| 54-price-ads-offer-optimizer-p4-selftest.mjs | 0 | 77 passed, 0 failed |
| 54-price-ads-offer-optimizer-p5-selftest.mjs | 0 | 97 passed, 0 failed |
| 54-price-ads-offer-optimizer-selftest.mjs | 0 | 110 passed, 0 failed |
| 65-true-profit-floor-selftest.mjs | 0 | 51 passed, 0 failed |
| 66-listing-diagnosis-writer-selftest.mjs | 0 | 11 passed, 0 failed |
| 66-listing-diagnosis-selftest.mjs | 0 | 70 passed, 0 failed |
| 64-family-cause-gate-selftest.mjs | 0 | 32 passed, 0 failed |
| 67-data-stops-selftest.mjs | 0 | 50 passed, 0 failed |
| 70-diagnosis-ctr-selftest.mjs | 0 | 8 passed, 0 failed |
| 70-multibuy-hygiene-selftest.mjs | 0 | 24 passed, 0 failed |
| 71-diagnosis-market-selftest.mjs | 0 | 18 passed, 0 failed |
| 71-sold-comps-selftest.mjs | 0 | 17 passed, 0 failed |
| scripts/supabase/brain-growth-selftest.sql (`--expect-error brain_growth_selftest_passed`) | 0 | PASS, rolled back with expected message |

**22 / 22 suites exit 0.**

Type check: Node v24.15.0 `node --check` exit 0 on aspectGapCore, brainSellerOffer, brainSellerOfferPolicy, growthConsumerCore, growthLifecycleCore, growthScanMode, growthWinnerCore, listingDiagnosisMode, marketSoldCompsCore, offerContextCore, priceOfferOptimize, priceOfferOptimizeNightly, winnerCloneCore, brain-ebay-pulse/index.ts, ebay-taxonomy/index.ts.

### 4. Local read-only `growth_scan` dry run (live DB)

Local repo code, `runGrowthScan(io, { dryRun: true })` over `supabaseGrowthIo`. `insertProposals` / `insertAntipatterns` were stubbed to capture rows in memory. `fetch` threw on any non-Supabase host and on any non-GET/HEAD Supabase call. The deployed pulse (v85) does not have `growth_scan`, so it was not invoked. Ran 2026-12-22 17:05 UTC (12:05 PM ET).

- Result: HTTP 200, `ok: true`, `dry_run: true`. `kinds_written`: all 6 kinds (dry run ignores the `*_enabled` flags). `kinds_flag_off`: none.
- Sources loaded: products 48, variants 124, diagnoses 144, family_members 48, family_patterns 0, family_refusals 0, experiments 98, market (rank rows) 40 / ranks 328, taxonomy 26, antipatterns 0, growth_proposals 0, `listing_aspects` 0.
- Row counts before / after: `brain_growth_proposals` 0 / 0, `brain_growth_antipatterns` 0 / 0, `brain_experiments` 98 / 98, `brain_act_log` 172 / 172, `ebay_category_cache` 26 / 26, `brain_growth_config` 1 / 1. Blocked fetches: `[]`. **0 DB writes, 0 eBay calls, 0 eBay writes.**

| Kind | Proposals | Why none |
|---|---|---|
| clone | 0 | No clone teacher: 0 title/image experiments closed with `closed_reason = target_keep` (23 title/image still active; the rest cancelled or reverted). `brain_family_patterns` 0. No clone skips recorded. |
| aspect_fill | 0 | `aspects_unknown` = 45 unprotected listings: current item specifics are not stored in any table (phase 1 finding d), and reading them live is an eBay call. So Recommended gaps per listing cannot be computed yet; the category-level Recommended lists are in section 2. |
| ad_boost | 0 | 48 / 48 boost evaluations `not_proven_converter`; 48 / 48 `ceiling_null` (`winner_ad_max_rate_pct` NULL). `v_brain_growth_winners` returns 0 rows. |
| margin_recovery_price | 0 | 45 unprotected skipped, all `not_proven_converter`. |
| ad_taper | 0 | No applied plan 72 `ad_boost` exists, so no taper candidates ("history too short" / no boost to taper). |
| fresh_relist | 0 | 45 unprotected skipped, all `not_high_demand`: `demand_tier` is NULL on all 40 `v_brain_market_comps_context` rows (only `KK-0009` has sold data, `sell_through_rate` 0.9091, and it is `thin_market`, which forces NULL). |

**Proven converters:** 0 (`v_brain_growth_winners` 0 rows). Boost-evaluation reason counts (n = 48): not_proven_converter 48, ceiling_null 48, winner:ctr_missing 43, winner:ctr_not_usable 43, winner:sales_below_min 43, winner:profit_below_floor 28, winner:open_experiment 13, winner:not_in_stock 7, winner:ctr_below_p75 4, winner:frozen 3, winner:missing_cost 1.

**Stock guard skips** (boost evaluations): `stock_guard:stock_low` 17.
**Organic-rank guard skips:** `rank_guard:organic_top3` 24, `rank_guard:rank_absent` 9 (no fresh rank), `rank_guard:rank_beyond_max` 5.
**Sample-ceiling ad boosts:** none. No proven converter exists, so no listing would get a boost under any sample ceiling.

**Margin recovery skips** (45): not_proven_converter 45, winner:sales_below_min 41, not_priced_below_market 29, price_churn 23, winner:profit_below_floor 21, median_missing 17, winner:open_experiment 13, comps_thin 12, open_price_experiment 11, no_step_within_limits 11, floor_breach:below_floor 7, winner:not_in_stock 6, comps_missing 5.

**Fresh-relist skips** (45): not_high_demand 45, sold_within_window_or_unknown 44, open_experiment 36, not_exhausted_or_stalled 31, stock_low 16.

**Anti-patterns:** 0 new, 0 stored. Reverted title/image experiments in the window are all `is_test = true`.

**Offer candidates (plan 42 today vs with context):** not measured. Plan 42 builds its candidate list from eBay `find_eligible_items`, an eBay call outside Taxonomy, and phase 8 allows Taxonomy GETs only. `offer_context_enabled` is false, so plan 42 runs today's order. Recent sends in `brain_seller_offer_log`: `KK-0067` 10% (2026-12-22 00:35 UTC), `KK-0017B` 15% (2026-12-14 04:41 UTC). This comparison is left for the gated phase 9 offer pass (d).

**Category domination scorecard** (`v_brain_category_domination_scorecard`, 12 rows; `sourcing_priority` NULL on every row, so there is no top-10 order yet):

| Category | Active | Top-10 organic | Median smoothed CTR | p75 | Sell-through | Demand tier | Recommended gaps | Top structural gap | Short-stock winners | Sourcing priority |
|---|---|---|---|---|---|---|---|---|---|---|
| 155101 | 2 | 0 | — | 0.0144 | — | — | 0 | photo_count | 0 | — |
| 169291 | 3 | 3 | — | 0.0144 | — | — | 0 | photo_count | 0 | — |
| 175662 | 1 | 1 | — | 0.0144 | — | — | 0 | none | 0 | — |
| 230 | 1 | 1 | — | 0.0144 | — | — | 0 | photo_count | 0 | — |
| 234 | 1 | 0 | — | 0.0144 | — | — | 0 | photo_count | 0 | — |
| 261987 | 1 | 1 | — | 0.0144 | — | — | 0 | photo_count | 0 | — |
| 262003 | 1 | 0 | — | 0.0144 | — | — | 0 | photo_count | 0 | — |
| 3003 | 2 | 2 | — | 0.0144 | — | — | 0 | none | 0 | — |
| 3628 | 1 | 0 | — | 0.0144 | — | — | 0 | none | 0 | — |
| 45230 | 8 | 2 | 0.0145 | 0.0144 | — | — | 0 | none | 0 | — |
| 45237 | 20 | 16 | — | 0.0144 | — | — | 0 | photo_count | 0 | — |
| 50677 | 1 | 0 | — | 0.0144 | — | — | 0 | none | 0 | — |

`recommended_gap_count` is 0 everywhere because no `aspect_fill` proposals exist (listing specifics unknown, see above).

**Protected listings:** 0 proposals of any kind, so no do-not-list, frozen, backorder, or protected-campaign listing appears. Active listings with `ebay_do_not_list` or `site_only_backorder`: 0. Frozen coins active on eBay: `KK-0067`, `KK-0069`, `KK-0067-0069B`; all 3 show `winner:frozen` in boost evaluations and none is proposed. `brain_price_offer_config.protected_campaign_ids` = `[]`. No proposal needs missing data because there are no proposals.

### Findings for phase 9 / later

- With today's data the growth scan proposes nothing: no `target_keep` teachers, no proven converters, `demand_tier` NULL everywhere, and listing specifics not stored. Phase 9 live proofs (b)–(f) will likely have no candidates until those inputs exist.
- Per-listing Recommended-gap audit needs a source of current item specifics (a stored copy or an approved read-only eBay listing GET).
## Phase 9 — GATED ceilings + deploy + live proof (2026-12-22)

Justin approved phase 9 with the recommended picks ("go phase 9 with your picks").

### Config (`brain_growth_config` id = 1)

Applied with `node scripts/supabase/brain-exec-sql.mjs` (`update ... returning`). Saved row read back:

| Column | Before | After |
|---|---|---|
| winner_ad_max_rate_pct | NULL | **8.00** |
| winner_ad_enabled | false | **true** |
| offer_context_enabled | false | **true** |
| ad_taper_enabled | false | **true** |
| margin_recovery_enabled | false | false |
| fresh_relist_enabled | false | false |
| aspect_fill_daily_cap | 3 | 3 |
| min_ad_boost_stock / min_ad_boost_days_of_stock | 3 / 14 | 3 / 14 |
| ad_boost_organic_skip_top / ad_boost_rank_max | 3 / 25 | 3 / 25 |
| ad_taper_top_rank / hold_days / step_points | 3 / 14 / 2.00 | 3 / 14 / 2.00 |
| demand_weight_high / balanced / crowded | 1.500 / 1.000 / 0.500 | 1.500 / 1.000 / 0.500 |

`updated_at` 2026-12-22 17:11:20 UTC (12:11 PM ET).

### Deploys

The CLI config parse error from the uncommitted `[local_smtp]` header in `supabase/config.toml` was worked around the same way as phase 8: the header was swapped only for the deploy, then restored. SHA-256 identical afterwards: True.

| Function | Before | After | Status | Unauthenticated POST |
|---|---|---|---|---|
| brain-ebay-pulse | v85 | **v86** (17:11:29 UTC) | ACTIVE | **401** `{"ok":false,"error":"unauthorized"}` |
| brain-safe-act | v70 | **v71** (17:11:34 UTC) | ACTIVE | **401** `{"ok":false,"error":"unauthorized",...}` |
| ebay-taxonomy | v55 | v55 (17:03:25 UTC, same bundle as phase 8) | ACTIVE | **500** `categoryId is required`: ebay-taxonomy has no caller auth check (public category lookup, `--no-verify-jwt`), so it does not return 401 |

Hosts: `priceOfferOptimize.ts` and `brainSellerOffer.ts` are bundled by `brain-ebay-pulse` and `brain-safe-act`; `listingDiagnosisMode.ts` by `brain-ebay-pulse`. `ebay-manage-listing` and `ebay-manage-ads` were not changed by plan 72 and were not deployed.

### Live proof

**(a) Taxonomy refresh + real `growth_scan`.** `get_aspects` with `force_refresh: true` on the 12 categories of active listings: 12 / 12 HTTP 200, `fromCache: false`, every aspect carries `usage`; cache `cached_at` 17:12:51–17:13:11 UTC. Real scan: POST `brain-ebay-pulse` `{mode: "growth_scan", dry_run: false}` with the cron secret -> HTTP 200, `ok: true`, `dry_run: false`, `proposals_planned: 0`, `written: 0`, `antipatterns_written: 0`, `aspects_unknown: 45`, `marketplace_writes: 0`, `listing_writes: 0`, `ebay_calls: 0`. `kinds_written`: clone, aspect_fill, ad_boost, ad_taper. `kinds_flag_off`: margin_recovery_price, fresh_relist. `brain_growth_proposals` rows after: **0**. `brain_growth_antipatterns` rows: **0**.

| Step | Result |
|---|---|
| (b) Recommended specifics, at most `aspect_fill_daily_cap` 3 | **0 applied.** No `aspect_fill` proposal exists (listing specifics are not stored, so 45 listings are `aspects_unknown`), and no code path applies `aspect_fill` proposals through `ebay-manage-listing`. No listing write. |
| (c) At most one ad boost through plan 54 | **0 boosts.** `v_brain_growth_winners` has 0 rows and there is no `ad_boost` proposal. No ad rate changed. |
| (d) One offer pass through plan 42 with context on | Ran `seller_offer_auto` with `dry_run: true` on `brain-safe-act` (HTTP 200): `run_mode: auto`, `cap: 5`, `sent_today: 0`, `eligible_on_ebay: 2`, `planned: []`, `skipped: []`, `would_send: 0`. Nothing to send, so no live pass was run. `brain_seller_offer_log` unchanged: 2 rows, latest 2026-12-22 00:35 UTC (before this phase). |
| (e) Clone proposal in KK Listings review, not applied | **0 clone proposals** (no `target_keep` teacher). No admin UI reads `brain_growth_proposals` (git grep `brain_growth_proposals` in `js/`: no match). |
| (f) At most one ad taper | **0 tapers.** No `ad_taper` proposal (no applied plan 72 ad boost). No rate lowered. |
| (g) Margin recovery / fresh relist proposals only; scorecard rows | Both flags are off, so the real scan did not evaluate them (`kinds_flag_off`). 0 proposals of either kind. `products` fingerprint of ad rate + price + status over 89 rows: `0e12d8587292504603ee415f40ec4af2`, latest `updated_at` 2026-12-22 02:00:20 UTC, before this phase, so no price, status, or ad-rate change. `v_brain_category_domination_scorecard` returns **12** rows. |

No do-not-list, backorder, frozen, or protected-campaign listing was touched: no eBay write happened in phase 9.