# KK Brain eBay market comps - prompts

One block -> one **fresh** implementation chat. Up to three only when PHASES Parallel allows. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Every chat: read `docs/plans/brain/71-ebay-market-comps/README.md` locks first. Do not reopen Locked decisions; **(detail)** items may change with a recorded reason. Never scrape, never call a provider outside the collector, never print a key. Mark the phase Done in PHASES only when Exit is true, then stop.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/ebay-market-comps phase 1. SOLO chat.

Read: README + PHASES (phase 1) + docs/plans/brain/01-foundation/DO-NOT-LIST.md + docs/plans/brain/33-market-intel/POLICY.md + docs/plans/roadmap.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/brain/70-smart-ctr-and-nonblocking-multibuy/PHASES.md (status column only).

Do: Hard-stop unless Justin promoted this plan in this chat or earlier (promoting approves the plan 33 policy amendment). Flip this README, the top index, the brain index, and the roadmap row to Active.
Read-only findings (SELECT via node scripts/supabase/brain-exec-sql.mjs, file greps, public provider docs/terms pages; no eBay call, no provider API call):
  a) eBay Browse API quota for our app, exact filter syntax (itemLocationCountry, buyingOptions, condition, category_ids), default sort = Best Match and result order = rank, max limit, `total`, result fields incl. the UNVERIFIED teardown fields (image, additionalImages, topRatedBuyingExperience, shippingOptions, any returns / handling-time field): mark each verified / absent / nullable; own-seller exclusion (server vs client side). Do not guess a field shape.
  b) Where the seller username lives (no hard-coded name in code).
  c) CompSniper: how requests are counted, caching terms, Retry-After.
  d) Soldgraph: same, plus the 202 / poll_url flow and whether polling costs a request. For both providers: the sold window_days, and whether one query reused for sibling SKUs is allowed.
  e) Which provider secrets exist in Supabase function secrets (names only; ask Justin if unknown).
  f) Plan 61 probe load, visibility cron time, listing_diagnose cron time; where market_comps fits before it.
  g) Config storage choice (brain_settings is a one-row fixed-column table).
  h) Active eligible listing count and how many would need a sold lookup per month vs the 80 cap.
  i) Does listingReviewMode.ts pass evidence to KK Listings?
  j) Who reads price_not_best_total; should anything else set it?
  k) Migration 20270259 free; plan 70 state and RULES_VERSION value.
  l) Edge functions that bundle the files this plan changes.
  m) Where our condition, eBay category id, photo count, free-shipping flag, family_key (plan 64), and any lot / bundle indicator live.
  n) active_count basis (clean sample vs API total) and the junk term list checked read-only against our own titles.
Record "Phase 1 findings" in README. Flag any (detail) the facts say should change. Drop any provider whose terms forbid caching or automated use.

Exit when: findings in README and indexes Active.
Do not: apply SQL; deploy; any eBay or provider API call; edit code; ask for a key in chat; chain phase 2.
Stop.
```

## Phase 2 - Tables, ledger, context view (A)

```text
Do KK brain/ebay-market-comps phase 2.

Read: README (locks + Phase 1 findings) + PHASES phase 2 + supabase/migrations/20270240_brain_market_intel.sql (pattern only; do not change it) + the config-table pattern phase 1 chose.

Do: Write the NOT APPLIED migration (name from phase 1; 20270259 prefix): brain_market_active_snapshots (incl. top10_n, top10_median_landed_cents, teardown columns exactly as phase 1 locked them, top10_mobile_phrases, raw_count, junk_excluded_count, market_query, family_key, filters), brain_market_sold_cache (keyed by provider + normalized query_key so siblings share a row; family_key recorded), brain_market_provider_calls (with query_key), the config storage with the PHASES defaults plus sell_through_high_pct 50, sell_through_low_pct 20, price_below_pct 15, top10_min_rows 5, top10_phrase_min_titles 3, view v_brain_market_comps_context (incl. top10 fields, our_vs_top10_pct, teardown, sold_window_days, sell_through_rate), and the cap-claim helper. The SQL selftest covers sibling cache sharing, sell_through_rate (and its null cases), and top10 null under 5 rows. RLS: admin SELECT, service ALL, anon revoked. Add scripts/supabase/brain-market-comps-selftest.sql (fixtures in a rolled-back transaction), brain-market-comps-check.sql (read-only), brain-market-comps-rollback.sql.

Exit when: three SQL files + migration exist; migration header says NOT APPLIED; check script has no writes.
Do not: apply SQL; touch plan 33 tables, constraints, or views; edit TypeScript.
Mark done; stop.
```

## Phase 3 - Active comps core (A)

```text
Do KK brain/ebay-market-comps phase 3.

Read: README (locks + findings) + PHASES phase 3 + supabase/functions/_shared/brainVisibilityMode.ts (buildProbeUrl, primaryKeyword, positionInResults; read only) + supabase/functions/_shared/marketIntelCore.ts (titleKeywords; read only).

Do: New pure module supabase/functions/_shared/marketActiveCompsCore.ts (no I/O, no node:* imports): buildQuery, buildBrowseUrl (only /buy/browse/v1/item_summary/search, with the filters phase 1 verified), parseSummaries (own seller excluded, landed price, Best Match order kept, optional teardown fields nullable), isJunkComp (lot / bundle / wholesale / bulk, broken / for parts, case only / replacement; a term is skipped when our own title has it), summarize (junk filter first, then p25/median/p75, free-ship share, top10_median_landed over the first 10 clean non-own rows with null under 5, Top-10 teardown stats, single-word keywords, top10_mobile_phrases as 2-3 word phrases with titles_seen and in_first_40, junk_excluded_count, thin_market), eligibleForComps. Use only field names phase 1 verified. Write scripts/brain/71-active-comps-selftest.mjs (cases in PHASES phase 3, incl. junk titles, Top-10 slots, teardown nulls, phrase thresholds, the 40-character fold) and run it with Node 24.

Exit when: selftest exits 0 (show output); module has no I/O.
Do not: edit visibility, diagnosis, or pulse files; call eBay; deploy.
Mark done; stop.
```

## Phase 4 - Sold-comps adapter core (A)

```text
Do KK brain/ebay-market-comps phase 4.

Read: README (locks + findings, esp. phase 1 (c) and (d)) + PHASES phase 4.

Do: New pure module supabase/functions/_shared/marketSoldCompsCore.ts: SoldProvider interface, CompSniper and Soldgraph adapters exactly as phase 1 verified, normalizeQueryKey (shared market query for siblings; returns query_key and family_key), decideLookup (claim before call, cap, 30-day TTL, cache zero-sold answers, one call per distinct query_key), error mapping. fetch and keys are injected. Write scripts/brain/71-sold-comps-selftest.mjs with a fake fetch (cases in PHASES phase 4) and run it with Node 24.

Exit when: selftest exits 0 (show output); no real network and no key value anywhere in the file or logs.
Do not: edit diagnosis or pulse files; use a real key; deploy.
Mark done; stop.
```

## Phase 5 - Collector mode (solo)

```text
Do KK brain/ebay-market-comps phase 5. SOLO chat.

Read: README (locks + findings + Sequencing) + PHASES phase 5 + supabase/functions/_shared/brainVisibilityMode.ts (dependency-injection pattern) + the visibility dispatch block in supabase/functions/brain-ebay-pulse/index.ts (grep `mode === "visibility"`, read about 30 lines) + supabase/SETUP_LISTING_DIAGNOSIS_CRON.sql (pattern only). Confirm plan 70 has no open phase editing brain-ebay-pulse; if it does, stop and report.

Do: Apply the phase 2 migration via node scripts/supabase/brain-exec-sql.mjs and run its SQL selftest and check. Write supabase/functions/_shared/marketCompsMode.ts (injected deps; Browse searches use the phase 1 filters; snapshots store the Top-10, teardown, phrase, and junk-count fields; the sold-lookup set is deduped by query_key so siblings share one lookup), register mode market_comps in brain-ebay-pulse/index.ts, write supabase/SETUP_MARKET_COMPS_CRON.sql (NOT APPLIED), and scripts/brain/71-market-comps-mode-selftest.mjs (incl. two siblings = one planned sold lookup). dry_run writes nothing and makes no third-party call.

Exit when: selftest exits 0 and the SQL selftest passes (show both outputs); dry run shows planned searches and lookups with 0 writes; cron file unapplied.
Do not: deploy; schedule cron; call a provider; any eBay write; edit diagnosis files.
Mark done; stop.
```

## Phase 6 - Diagnosis wiring + prove (solo)

```text
Do KK brain/ebay-market-comps phase 6. SOLO chat.

Read: README (locks + findings) + PHASES phase 6 + supabase/functions/_shared/listingDiagnosisCore.ts (ListingFacts, funnelCause, pickLever area around the price_not_best_total check) + the buildListingFacts and supabaseDiagnosisIo parts of listingDiagnosisMode.ts + docs/plans/brain/66-listing-diagnosis-agent/CAUSES.md (low_ctr and low_conversion rows only). Confirm plan 70 is Done through phase 9 (RULES_VERSION now); if not, stop and report.

Do: Add the market facts, the price_not_best_total derivation (reference = top10_median_landed when top10_n >= 5, else the clean active median; record price_reference), the flags incl. evidence-only priced_below_market (>= 15% below top10_median_landed and below the sold median when present; fresh, non-thin, not low_conversion, recent sales; no price write, no new cause or lever), the evidence-only demand_tier from sell_through_rate, teardown_gaps and mobile_fold_gaps, title_keyword_gap from top10_mobile_phrases (single-word fallback), and the low_ctr title-before-photos tweak in the core; read v_brain_market_comps_context and write evidence.market in the mode (Top-10, teardown, phrases, sell_through_rate, demand_tier, price_reference included); bump RULES_VERSION by one; pass evidence.market to the review packet only if phase 1 (i) says it is missing. Update 66-listing-diagnosis-selftest.mjs, add scripts/brain/71-diagnosis-market-selftest.mjs (cases in PHASES phase 6), extend 66-listing-diagnosis-audit.mjs output. Run every touched suite and the Node 24 type check, then the read-only live-DB dry run and write docs/plans/brain/71-ebay-market-comps/EVIDENCE.md (KK-0070 and KK-0064 as examples; include the Top-10 vs overall median gap, demand_tier and priced_below_market counts, and which teardown fields were populated live).

Exit when: all suites exit 0 (show output); EVIDENCE.md has the tables; no new cause or lever; dry run writes nothing.
Do not: deploy; data writes; third-party call; change plan 65 floor, plan 67 gates, or caps.
Mark done; stop.
```

## Phase 7 - GATED Keys, deploy, live proof (solo)

```text
Do KK brain/ebay-market-comps phase 7. SOLO chat. GATED: waits for Justin's go in this chat.

Read: README + PHASES phase 7 + docs/plans/brain/71-ebay-market-comps/EVIDENCE.md.

Do: After Justin's go and only after he confirms he set COMPSNIPER_API_KEY (and optionally SOLDGRAPH_API_KEY) as Supabase function secrets himself: deploy brain-ebay-pulse (and any function phase 1 (l) names) with supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt; verify ACTIVE and unauth 401. Run market_comps live on a handful of listings and record in EVIDENCE.md: snapshots written, Browse calls vs cap, one sold lookup per provider with its ledger row, the next call served from cache, a cap-reached fail-closed test, provider dashboards still on the free plan at $0. Apply the cron file. Run one nightly diagnosis and confirm evidence.market lands and the KK Listings review still works. Scoped push of this plan's files to main.

Exit when: live proof rows in EVIDENCE.md; deploys ACTIVE; ledger under cap; no price / title / listing write caused; push done.
Do not: print or store a key; exceed a cap; buy credits or add a card; call a provider outside the collector; push unrelated files.
Mark done; stop.
```

## Phase 8 - Docs + amendments + close (D)

```text
Do KK brain/ebay-market-comps phase 8.

Read: README + PHASES phase 8 + docs/plans/brain/71-ebay-market-comps/EVIDENCE.md + docs/plans/brain/33-market-intel/POLICY.md + docs/plans/brain/66-listing-diagnosis-agent/CAUSES.md (headings only, then the rows you amend) + docs/ops/listing-diagnosis-agent.md.

Do: Write docs/ops/market-comps.md; add the dated amendments to plan 33 POLICY.md, plan 66 CAUSES.md, and docs/ops/listing-diagnosis-agent.md; set this README, docs/plans/README.md, docs/plans/brain/README.md, and docs/plans/roadmap.md to Done (date).

Exit when: docs exist; amendments recorded; all three indexes Done.
Do not: change a lock; reopen Done plans beyond the recorded amendments.
Mark done; stop.
```


