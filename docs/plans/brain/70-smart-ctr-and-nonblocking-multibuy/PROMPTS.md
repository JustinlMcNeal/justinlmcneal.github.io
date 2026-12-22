# KK Brain smart CTR benchmark and non-blocking multi-buy — prompts

One block → one **fresh** implementation chat. Up to three only when PHASES Parallel allows. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Plan upgraded 2026-12-21 (smoothed CTR, search-card-only exhaustion, config table, `priority_score`, hero vs gallery split); phase numbers did not change.

Every chat: read `docs/plans/brain/70-smart-ctr-and-nonblocking-multibuy/README.md` locks first. Do not reopen Locked decisions; **(detail)** items may change with a recorded reason. Mark the phase Done in PHASES only when Exit is true, then stop.

---

## Phase 1 — Promote + findings (solo)

```text
Do KK brain/smart-ctr-and-nonblocking-multibuy phase 1. SOLO chat.

Read: README + PHASES (phase 1) + docs/plans/brain/01-foundation/DO-NOT-LIST.md + docs/plans/roadmap.md + docs/plans/README.md + docs/plans/brain/README.md.

Do: Hard-stop unless Justin promoted this plan in this chat or earlier. Flip this README, the top index, the brain index, and the roadmap row to Active.
Read-only findings (SELECT via node scripts/supabase/brain-exec-sql.mjs, file greps; no eBay calls):
  a) brain_ebay_listing_traffic search coverage per active listing; raw search-CTR distribution (min, median, pooled sum/sum, p75, max); listings under 100 and under 200 search impressions; which prior (pooled / median / p75) is right for smoothing.
  b) Listings per products.ebay_category_id with usable data; compare with plan 64 family_key groups.
  c) Store top-quartile search CTR today and the floor ramp.
  d) brain_settings is the fixed-column singleton (20261222_brain_settings.sql), so thresholds go to the new brain_ctr_benchmark_config table; migration 20270256 applied (priority_score column target).
  e) Closed image/title experiments per listing in 90 days with stored lever, change_text, policy_flags.listing_lever/edit: classify hero photo vs gallery append/reorder vs true title vs description/aspects stored under title. How many rows the search-card-only rule removes; who is exhausted today under the old vs new rule; can plan 67 changeKind tell hero from gallery?
  f) All brain_experiments rows with lever multi_buy and their live promotions; eligible listings with no promo.
  g) Does brainQtyMultiBuyCore unitFloor / pickMultiBuy use the plan 65 hard $2 floor?
  h) Which Edge function runs runQtyMultiBuyAuto; ebay_multibuy_auto and acts_enabled state.
  i) Readers of HELD_WRITE_KINDS, CAUSE_LEVERS multi_buy, gateMultiBuyPackWrites.
  j) Should a hygiene add count as a change in plan 67 comparison pools?
  k) Migration prefix 20270258 free (note the 20270255 gap; plan 71 reserves 20270259, plan 72 20270260).
  l) Readers of rank, expected_profit, reviewed_rank in brain_listing_diagnoses and of rankCatalog.
  m) Live would-be priority_score (low_ctr, low_conversion) next to expected_profit_usd of other causes; the priority_funnel_weight to seed.
Record "Phase 1 findings" in README. Flag any (detail) that the data says should change.

Exit when: findings in README and indexes Active.
Do not: apply SQL; deploy; any eBay call; edit code; chain phase 2.
Stop.
```

## Phase 2 — Config table + search-CTR views + priority column (A)

```text
Do KK brain/smart-ctr-and-nonblocking-multibuy phase 2.

Read: README (locks + Phase 1 findings) + PHASES phase 2 + supabase/migrations/20270257_brain_traffic_search_metrics.sql + supabase/migrations/20270246_v_brain_visibility_triage.sql (read only) + the brain_price_offer_config block in supabase/migrations/20270239_price_ads_offer_optimizer.sql (pattern only).

Do: Write supabase/migrations/20270258_brain_search_ctr_benchmark.sql with header NOT APPLIED:
  1. public.brain_ctr_benchmark_config (one row id 1, CHECK id = 1, set_updated_at trigger, RLS admin SELECT / service ALL, anon revoked) with the columns and defaults in PHASES phase 2 (min_search_days, min_search_impressions 200, bayes_prior_impressions 100, ctr_floor_start, ctr_floor_target, zero_sales_min_views, ctr_exhaust_window_days, ctr_exhaust_max_fails, ctr_floor_ramp, min_category_listings, search_window_days, priority_funnel_weight). Seed ON CONFLICT DO NOTHING. Do NOT use brain_settings.
  2. v_brain_search_ctr_30d (raw search_ctr_30d; usable from the config minimums; variation groups count once).
  3. v_brain_search_ctr_benchmark (basis, group_key, listing_count, p75_search_ctr, pooled_search_ctr).
  4. ALTER TABLE public.brain_listing_diagnoses ADD COLUMN IF NOT EXISTS priority_score numeric(14,4).
Add scripts/supabase/brain-search-ctr-selftest.sql (fixture rows in a rolled-back transaction), brain-search-ctr-check.sql (read-only), brain-search-ctr-rollback.sql (drops views, config table, column).

Exit when: three SQL files + migration exist; migration header says NOT APPLIED; check script has no writes.
Do not: apply SQL; alter v_brain_visibility_triage; edit TypeScript.
Mark done; stop.
```

## Phase 3 — Benchmark + priority cores (A)

```text
Do KK brain/smart-ctr-and-nonblocking-multibuy phase 3.

Read: README (locks + findings) + PHASES phase 3 + supabase/functions/_shared/listingDiagnosisCore.ts lines for TrafficFacts, funnelCause, ListingFacts, expectedProfit, rankCatalog (read only).

Do: Two new pure modules (no I/O, no node:* imports, types only).
  supabase/functions/_shared/listingCtrBenchmarkCore.ts: searchCtrFacts, smoothSearchCtr = (views + priorImpressions x priorCtr) / (impressions + priorImpressions), pickBenchmark (category at >=4 usable listings else store; prior_ctr = that group's pooled CTR), effectiveFloor, ctrThreshold = max(0.7 x benchmark, floor), classifyCtr -> low / ok / strong / no_data on the SMOOTHED CTR, returning raw search_ctr, smoothed_search_ctr, ctr_basis (category:<id> / store / total_fallback). Exported DEFAULT_CTR_CONFIG matching the phase 2 table defaults (min impressions 200, prior 100).
  supabase/functions/_shared/listingPriorityCore.ts: priorityScore (low_ctr = weight x search_impressions_30d x max(0, target_ctr - smoothed_search_ctr), target_ctr = max(benchmark, floor); low_conversion = weight x warm views x unit value, unit value = profit_per_unit_usd if > 0 else thin_margin_usd; other causes = expected_profit_usd; missing input -> 0; 4 dp) and comparePriority (score DESC, expected profit DESC, sku ASC).
Write scripts/brain/70-ctr-benchmark-selftest.mjs and scripts/brain/70-priority-selftest.mjs (cases in PHASES phase 3) and run both with Node 24.

Exit when: both selftests exit 0; modules have no imports beyond types.
Do not: edit listingDiagnosisCore.ts or Mode; deploy.
Mark done; stop.
```

## Phase 4 — Exhaustion core (A)

```text
Do KK brain/smart-ctr-and-nonblocking-multibuy phase 4.

Read: README (locks + findings, especially the Pillar 2 "What counts / What never counts" rows and Phase 1 finding (e)) + PHASES phase 4 + docs/plans/brain/67-data-based-experiment-stops/RULES.md section 1 (lever -> change kind) + changeKind in supabase/functions/_shared/brainExperimentStopCore.ts (read only). Do not use canonicalLever / LEVER_ALIASES for this rule.

Do: New pure module supabase/functions/_shared/listingCtrExhaustionCore.ts: isSearchCardChange(row) and ctrExhaustion(closedExperiments, now, cfg) -> { exhausted, reasons, failed_levers, failed_targets, experiment_ids }. Count only a hero-photo change or a title change (raw stored lever + change_text + policy_flags through changeKind, then an explicit SEARCH_CARD_KINDS check). Never count description, aspects, item specifics, category, gallery appends/reorders, price, ads, Best Offer, or multi-buy. Status reverted or inconclusive, is_test false, window and max_fails from cfg; cancelled and skipped ignored. Exhausted at count >= max_fails or one failed hero plus one failed title. Write scripts/brain/70-ctr-exhaustion-selftest.mjs (cases in PHASES phase 4).

Exit when: selftest exits 0; module has no I/O; description and aspects rows never count.
Do not: edit diagnosis files; deploy.
Mark done; stop.
```

## Phase 5 — Diagnosis wiring (solo)

```text
Do KK brain/smart-ctr-and-nonblocking-multibuy phase 5. SOLO chat.

Read: README (locks + findings) + PHASES phase 5 + supabase/functions/_shared/listingDiagnosisCore.ts (TrafficFacts, funnelCause, diagnoseListing, leverBlocked, pickLever, rankCatalog) + listingDiagnosisMode.ts (buildListingFacts, supabaseDiagnosisIo, RULES_VERSION) + the three new core modules. Edit rule files only if they match (token-efficiency.mdc applies).

Do: Apply 20270258 via brain-exec-sql and run the phase 2 check + selftest SQL. Wire the benchmark, exhaustion, and priority cores into funnelCause, rankCatalog, and the loader as PHASES phase 5 says. low_ctr may name only hero photo (photo_target hero) and title; low_conversion owns gallery photos, description, and item specifics. Keep every non-CTR branch (profit first, visibility, hold rules, plan 67 refused levers) as is. Evidence on each row must show search_ctr (raw), smoothed_search_ctr, ctr_basis, benchmark, floor, exhaustion, photo_target, and evidence.priority; write the priority_score column; rank by it. RULES_VERSION to 2. Update 66-listing-diagnosis-selftest.mjs; add scripts/brain/70-diagnosis-ctr-selftest.mjs (KK-0070 leaves healthy; a 105-impression listing falls back instead of flipping; exhausted listing names low_conversion; two description edits do not exhaust; thin data falls back; KK Listings review cannot re-pick a blocked lever; higher priority_score ranks first). Run listing_diagnose dry_run via node scripts/supabase/invoke-brain-pulse.mjs and compare to the stored 2026-12-21 rows.

Exit when: selftests exit 0; dry run shows the new evidence in priority_score order; zero writes.
Do not: deploy; touch brainQtyMultiBuy* files; edit plan 67 gates.
Mark done; stop.
```

## Phase 6 — Non-blocking multi-buy (solo)

```text
Do KK brain/smart-ctr-and-nonblocking-multibuy phase 6. SOLO chat.

Read: README (locks + findings) + PHASES phase 6 + brainQtyMultiBuyAuto.ts + brainQtyMultiBuyCore.ts + listingDiagnosisMultiBuyPackConsumer.ts + HELD_WRITE_KINDS / UNHELD_WRITE_KINDS / CAUSE_LEVERS in listingDiagnosisCore.ts.

Do: Make multi-buy hygiene as PHASES phase 6 says: no brain_experiments row, no diagnosis lever needed, waits only for open price / best_offer / ads experiments, no holdback, brain_act_log row with hygiene true and source multi_buy_hygiene, same floor (plan 65 $2), undo, flag, kill switch, cap. pack stays gated. Update 66-listing-multibuy-pack-consumer-selftest.mjs; add scripts/brain/70-multibuy-hygiene-selftest.mjs (open title experiment does not block; open price experiment blocks; no experiment row; floor fail skips; do-not-list and frozen coins skip; existing promo skips).

Exit when: selftests exit 0; fixture dry run matches PHASES phase 6 Exit; no eBay call.
Do not: deploy; write live eBay; end any promotion; edit funnelCause (phase 5 owns it).
Mark done; stop.
```

## Phase 7 — Selftests + live-DB dry run (solo)

```text
Do KK brain/smart-ctr-and-nonblocking-multibuy phase 7. SOLO chat.

Read: README + PHASES phase 7.

Do: Run all suites and the type check listed in PHASES phase 7 (including 70-ctr-benchmark, 70-priority, 70-ctr-exhaustion, 70-diagnosis-ctr). Dry-run listing_diagnose and the multi-buy scan on the live DB (read-only; invoke-brain-pulse.mjs dry_run). Write EVIDENCE.md with the tables in PHASES phase 7, including raw vs smoothed CTR near each threshold, the top 20 priority_score queue vs the old expected-profit order, the list of open multi_buy experiments to cancel in phase 8, any listing whose cause flips on thin search data, and a check that no low_ctr row names a gallery, description, or item-specifics lever. If a suite fails, mark Blocked without -Chain and stop.

Exit when: EVIDENCE.md complete; all suites exit 0; no write.
Do not: apply data writes; deploy; any eBay call.
Mark done; stop.
```

## Phase 8 — GATED — Deploy + retire + live proof (solo)

```text
Do KK brain/smart-ctr-and-nonblocking-multibuy phase 8. SOLO chat. GATED.

Read: README + PHASES phase 8 + EVIDENCE.md.

Hard stop: unless Justin gave his go in this chat, report WAITING ON OWNER and stop. Deploys and the migration are internal infra; the live eBay multi-buy writes and the experiment cancellations need his go.

Do (after go): deploy the functions that phase 1 (h) named; verify ACTIVE and unauth 401. Cancel every open multi_buy experiment with closed reason plan70_hygiene; read back that each live promotion still exists. Run one live multi-buy hygiene pass; prove no experiment row was created and one undo on one SKU. Run one nightly diagnosis and confirm rules_version 2 rows with priority_score set (ordered by it) and a KK Listings review. Add the live proof to EVIDENCE.md. Scoped push of this plan's files to main only (git add the named files; never git add -A; leave unrelated dirty files).

Exit when: EVIDENCE.md live proofs recorded; deploys ACTIVE; promotions intact; push done.
Do not: end or edit any promotion; write any listing field other than the planned multi-buy promotion; push unrelated files.
Mark done; stop.
```

## Phase 9 — Docs + amendments + close

```text
Do KK brain/smart-ctr-and-nonblocking-multibuy phase 9.

Read: README + PHASES phase 9 + EVIDENCE.md + docs/ops/listing-diagnosis-agent.md + CAUSES.md (plan 66) + RULES.md (plan 67).

Do: Write docs/ops/listing-ctr-benchmark.md (config table columns, raw vs smoothed CTR, ctr_basis, clearing exhaustion, priority_score order, multi-buy hygiene and undo). Record the plan 66 amendment (low_ctr = search-card levers only: hero photo #1 and title; gallery photos #2-#12, description, item specifics = low_conversion only; smoothing and thresholds; priority_score and rank order), the plan 67 amendment (multi-buy outside experiments), and the plan 58 note; update docs/ops/listing-diagnosis-agent.md. Close: set this README, docs/plans/README.md, docs/plans/brain/README.md, and docs/plans/roadmap.md to Done (date).

Exit when: docs and amendments exist; three indexes + README say Done.
Do not: change a lock; touch unrelated files.
Mark done; stop.
```
