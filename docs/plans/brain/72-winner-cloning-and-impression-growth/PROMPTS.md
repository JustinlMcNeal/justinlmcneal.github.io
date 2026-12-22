# KK Brain winner cloning and impression growth — prompts

One block → one **fresh** implementation chat. Up to three only when PHASES Parallel allows. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Every chat: read `docs/plans/brain/72-winner-cloning-and-impression-growth/README.md` locks first and `docs/plans/brain/01-foundation/DO-NOT-LIST.md`. Do not reopen Locked decisions; **(detail)** items may change with a recorded reason. Never touch plan 70 or plan 71 files. State only facts you checked; anything the README marks unverified is a phase 1 check, not an assumption (token-efficiency). Mark the phase Done in PHASES only when Exit is true, then stop.

---

## Phase 1 — Promote + findings (solo)

```text
Do KK brain/winner-cloning-and-impression-growth phase 1. SOLO chat.

Read: README + PHASES (phase 1) + docs/plans/brain/01-foundation/DO-NOT-LIST.md + docs/plans/roadmap.md + docs/plans/README.md + docs/plans/brain/README.md + the final README "Phase 1 findings" / field names of plans 70 and 71 (read only).

Do: Hard-stop unless Justin promoted this plan AND plans 70 and 71 are Done (or Justin says otherwise). Flip this README, the top index, the brain index, and the roadmap row to Active.
Read-only findings (SELECT via node scripts/supabase/brain-exec-sql.mjs, file greps, one read-only ebay-taxonomy get_aspects call; no listing writes):
  a) Final plan 70 / 71 names this plan reads (incl. demand_tier, sell_through_rate, priced_below_market, top10_*, our_photo_count).
  b) Plan 64 live state and how it orders receivers; can it take a ranked list or an extra refusal input? The stale ops-doc status (finding only).
  c) Closed target_keep search-card experiments (90 days) and their weaker siblings by family_key and ebay_category_id.
  d) Does eBay's get_item_aspects_for_category return a usage flag (RECOMMENDED / OPTIONAL)? Docs plus one live read; cached rows lacking it; Recommended aspects missing per active listing; which values product facts or an exact family value could supply.
  e) Proven converters today under the README test, with current ad rate and campaign.
  f) Plan 54 ads: flags, brain_price_offer_config row, exposure baseline, protected campaigns, current ad-raise evidence rules; can a winner input be added without changing limits?
  g) Plan 42: how buildSellerOfferPlan orders and sizes candidates; flag and cap state; 14-day brain_seller_offer_log counts; low_conversion + ctr_ok listings in find_eligible_items (GET only).
  h) Who reads brain_listing_diagnoses evidence flags for KK Listings review (winner_clone, aspect_gap, proven_converter, antipattern_hit, margin_recovery, ad_taper, fresh_relist_candidate).
  i) Can the nightly diagnosis run host growth_scan, or is a cron entry needed?
  j) Migration prefix 20270260 free.
  k) Stock and velocity: real table / column for available quantity (the brief says qty_available) and units sold per day.
  l) Plan 61 organic rank: brainVisibilityMode.ts probe rows in brain_market_comps (source ebay_api_own, raw.kind visibility_rank_probe): exact position / keyword / observed-date columns, whether daily history is kept (needed for 14 consecutive days), how one keyword defines "organic rank", coverage under PROBE_DAILY_CAP 60. Decide whether brain_growth_rank_snapshots is needed.
  m) Plan 54 ad lowering: the lower path; is remove_listing_ad allowed at AD_MIN_PCT; does "boosted" mean only plan 72's applied ad_boost or any ad above baseline?
  n) Plan 64 refusal schema (brain_family_refusals columns / scope / how a reverted transfer and pattern_key are recorded; what "hero-photo style" can be beyond main_image_swap / unused_real_append) and plan 67 experiment fields (is_test, reverted outcome). Decide: extend refusals vs new brain_growth_antipatterns (default new table). Count patterns that closed reverted twice in 90 days by family and by category.
  o) Plan 71 grain (per listing vs per category), exact demand_tier cutoffs, freshness; count priced_below_market proven converters.
  p) Fresh-relist candidates by reason (counts only); what docs/ops/revive-relist.md (plan 50) and plan 58 already do for End & Sell Similar; eBay's documented effect of a new item ID on sales history / watchers (claim no "Newly Listed" boost unless the docs say so).
  q) Scorecard feasibility: categories that have plan 61 rank, plan 70 CTR, and plan 71 teardown together.
Record "Phase 1 findings" in README. Flag any (detail) or proposed default (demand weights, TTL, stalled impressions, rank age) the data says should change.

Exit when: findings in README and indexes Active.
Do not: apply SQL; deploy; any eBay write; edit code; chain phase 2.
Stop.
```

## Phase 2 — Config + proposals + winners view + scorecard (A)

```text
Do KK brain/winner-cloning-and-impression-growth phase 2.

Read: README (locks + Phase 1 findings) + PHASES phase 2 + the brain_price_offer_config block in supabase/migrations/20270239_price_ads_offer_optimizer.sql (pattern only) + the plan 70 / 71 migrations for the exact column names the views read + Phase 1 findings k, l, n, o.

Do: Write supabase/migrations/20270260_brain_growth.sql with header NOT APPLIED:
  - public.brain_growth_config (one row id 1, CHECK id = 1, set_updated_at trigger, RLS admin SELECT / service ALL, anon revoked; every column and default in README General: guards, demand weights, margin recovery, ad taper, anti-patterns, fresh relist; winner_ad_enabled / margin_recovery_enabled / ad_taper_enabled / fresh_relist_enabled / offer_context_enabled false; winner_ad_max_rate_pct NULL and <= 10 when set; range CHECKs).
  - public.brain_growth_proposals (kind clone / aspect_fill / ad_boost / margin_recovery_price / ad_taper / fresh_relist, family_key, ebay_category_id, payload jsonb, priority_score, growth_rank_score, status, dry_run, decision fields, one open proposal per listing + kind + pattern; fresh_relist cannot leave proposed without decided_by).
  - public.brain_growth_antipatterns (shape per Phase 1 finding n; if Phase 1 chose extending brain_family_refusals, write that change instead and say why in the header).
  - public.brain_growth_rank_snapshots ONLY if Phase 1 finding l says rank history is missing.
  - view public.v_brain_growth_winners (plus qty_available, days_of_stock, latest organic rank and date, demand_tier) and read-only view public.v_brain_category_domination_scorecard (security_invoker; columns and top_structural_gap / sourcing_priority rules in README Pillar 4).
Do NOT use brain_settings. Add scripts/supabase/brain-growth-selftest.sql (rolled-back fixtures: each kind, fresh_relist decision lock, antipattern row, scorecard fixture categories, winners view columns), brain-growth-check.sql (read-only), brain-growth-rollback.sql (drops only the new objects).

Exit when: three SQL files + migration exist; header says NOT APPLIED; check script has no writes; selftest covers every new kind, table, and both views.
Do not: apply SQL; touch plan 64 / 70 / 71 tables; edit TypeScript.
Mark done; stop.
```

## Phase 3 — Clone-proposal + anti-pattern core (A)

```text
Do KK brain/winner-cloning-and-impression-growth phase 3.

Read: README (Pillar 1 incl. demand weighting and anti-patterns + findings b, n, o) + PHASES phase 3 + supabase/functions/_shared/familyListingLearningClose.ts (planFamilyClose, patternKeyFor, changeKind) + familyListingLearningCore.ts (FAMILY_* constants, CLONE_JACCARD) + the plan 70 search-card change rule (read only).

Do: New pure module supabase/functions/_shared/winnerCloneCore.ts (no I/O, no node:* imports): isCloneTeacher, planCloneProposals, planAntipatterns as PHASES phase 3 says. Rank by growth_rank_score (priority_score x demand weight; missing tier = 1.0); category scope is proposal-only. Honour plan 64 refusals, demotions, active anti-patterns, freezes, near-duplicates, one open experiment, 14-day churn, ctr_exhausted, do-not-list. planAntipatterns: reverted >= 2 in the same family_key or ebay_category_id within 90 days, is_test = false only, idempotent. Write scripts/brain/72-winner-clone-selftest.mjs (all cases in PHASES phase 3, including demand weighting and the 90-day window edges) and run it with Node 24.

Exit when: selftest exits 0; module has no imports beyond types.
Do not: edit diagnosis or family files; write anything; deploy.
Mark done; stop.
```

## Phase 4 — Aspect-gap core (A)

```text
Do KK brain/winner-cloning-and-impression-growth phase 4.

Read: README (Pillar 2 + Pillar 4 scorecard row + findings, especially Phase 1 finding d) + PHASES phase 4 + supabase/functions/ebay-taxonomy/index.ts get_aspects (read only) + docs/ops/family-listing-learning.md (specifics row).

Do: New pure module supabase/functions/_shared/aspectGapCore.ts (no I/O): recommendedGaps (unknown usage = not recommended), fillValue (own product fact, else exact same-family value, enumerated values must be allowed, else no proposal), planAspectFills (cap, skip required gaps and protected listings; output carries ebay_category_id and per-category gap counts for the scorecard). Write scripts/brain/72-aspect-gap-selftest.mjs (cases in PHASES phase 4, incl. per-category counts) and run it with Node 24.

Exit when: selftest exits 0; module has no I/O.
Do not: edit ebay-taxonomy; write anything; deploy.
Mark done; stop.
```

## Phase 5 — Winner, guards, lifecycle + offer-context cores (A)

```text
Do KK brain/winner-cloning-and-impression-growth phase 5.

Read: README (Pillars 2, 3, 4 + findings e, f, g, k, l, m, o, p) + PHASES phase 5 + supabase/functions/_shared/priceOfferOptimizeCore.ts (AD_* constants incl. AD_MIN_PCT, hardFloorCents, checkFloor; read only) + brainSellerOfferPolicy.ts (DISCOUNT_STEPS and floor rules; read only) + the 10% move cap (PRICE_MOVE_CAP, maxMoveCents; read only).

Do: New pure modules, no I/O, no node:* imports:
  - supabase/functions/_shared/growthWinnerCore.ts: isProvenConverter, stockGuard, rankGuard, planAdBoost. planAdBoost refuses when winner_ad_enabled is false, the ceiling is NULL, the listing is not a proven converter, qty_available < min_ad_boost_stock or days of stock < min_ad_boost_days_of_stock (unknown quantity refuses), organic rank <= 3 (organic_top3) or outside 4-25 or missing / older than rank_max_age_days, profit after the proposed ad fee is under the plan 65 floor, or plan 54 limits would be exceeded; ranks by growth_rank_score.
  - supabase/functions/_shared/growthLifecycleCore.ts: planAdTaper (rank <= 3 on every observed day for 14 consecutive days, -2 points, never below AD_MIN_PCT, removal only if Phase 1 finding m allows, protected campaigns excluded), planMarginRecovery (priced_below_market proven converter, +5% to +10% step, <= 10% move cap, <= top10_median_landed, >= plan 65 floor, no open price experiment, fresh not-thin comps), planFreshRelist (high_demand, stock >= 3, 0 sales 60+ days, ctr_exhausted or stalled, never DNL / backorder / frozen). All three are proposal builders only.
  - supabase/functions/_shared/offerContextCore.ts: orderOfferCandidates and chooseOfferStep (thin / stale / missing comps or flag off = plan 42's current choice unchanged).
Write scripts/brain/72-growth-winner-selftest.mjs, 72-growth-lifecycle-selftest.mjs, and 72-offer-context-selftest.mjs (cases in PHASES phase 5, incl. stock and rank guard edges, taper run breaks, 16% under market margin step, 59 vs 60 days) and run all three with Node 24.

Exit when: all three selftests exit 0; modules have no I/O.
Do not: edit plan 42 / 54 files; write anything; deploy.
Mark done; stop.
```

## Phase 6 — Scan wiring, proposals only (solo)

```text
Do KK brain/winner-cloning-and-impression-growth phase 6. SOLO chat.

Read: README (locks + findings) + PHASES phase 6 + ebay-taxonomy/index.ts get_aspects + brain-ebay-pulse/index.ts (how modes are registered; plan 71's market_comps mode as the pattern, if present) + listingDiagnosisMode.ts evidence flags. Back up every already-modified file before editing. Edit rule files only if they match (token-efficiency.mdc applies).

Do: Apply 20270260 via brain-exec-sql and run the phase 2 check + selftest SQL. ebay-taxonomy get_aspects: keep eBay's usage flag per cached aspect (additive; old cache rows = unknown). New brain-ebay-pulse mode growth_scan (dry_run default; dry run evaluates every proposal kind regardless of *_enabled flags and writes dry_run rows only; real rows only for kinds whose flag is on) running the phase 3-5 cores and writing only brain_growth_proposals, brain_growth_antipatterns (and rank snapshots if phase 2 added them). Add diagnosis evidence flags winner_clone / aspect_gap / proven_converter / antipattern_hit / margin_recovery / ad_taper / fresh_relist_candidate (flags only; no new cause or lever). Add scripts/brain/72-growth-scan-selftest.mjs (one fixture per proposal kind, an anti-pattern after two reverts, low-stock and organic-top-3 boost skips, DNL / backorder / frozen never present).

Exit when: selftests exit 0; fixture scan lists all six proposal kinds and the anti-pattern; scorecard view returns fixture rows; zero eBay calls.
Do not: deploy; touch plan 42 / 54 files; start any experiment; write any listing.
Mark done; stop.
```

## Phase 7 — Consumers, flagged off (solo)

```text
Do KK brain/winner-cloning-and-impression-growth phase 7. SOLO chat.

Read: README (Pillars 2, 3 + findings b, f, g, m) + PHASES phase 7 + brainSellerOffer.ts (buildSellerOfferPlan) + brainSellerOfferPolicy.ts + the plan 54 ad-raise and ad-lower paths named in Phase 1 findings f and m + the plan 64 receiver ordering named in finding b. Back up every already-modified file first.

Do: Add the consumer hooks as PHASES phase 7 says, each behind a config flag that ships off (offer_context_enabled, winner_ad_enabled incl. stock and organic-rank guards, ad_taper_enabled via plan 54's existing lower path, and plan 64 ranked receivers / anti-patterns only if finding b says it can take them). margin_recovery_price and fresh_relist get NO consumer. With flags off the output must equal today's on recorded fixtures. Update the plan 42 / 54 / 64 selftests that touch changed functions; add scripts/brain/72-consumers-selftest.mjs (incl. proof that nothing consumes margin_recovery_price or fresh_relist).

Exit when: selftests exit 0; flags-off fixtures identical to before; no eBay call; nothing writes a price or ends a listing.
Do not: deploy; turn any default on; change plan 54 limits or caps; write live.
Mark done; stop.
```

## Phase 8 — Selftests + live-DB dry run (solo)

```text
Do KK brain/winner-cloning-and-impression-growth phase 8. SOLO chat.

Read: README + PHASES phase 8.

Do: Run all suites and the type check listed in PHASES phase 8. Deploy ebay-taxonomy alone (additive, read-only; standing permission; verify ACTIVE) and refresh cached aspects with read-only Taxonomy GETs. Dry-run growth_scan on the live DB (invoke-brain-pulse.mjs dry_run) and write EVIDENCE.md with the tables in PHASES phase 8 (incl. stock-guard and organic-rank-guard skip counts, taper candidates or "history too short", margin-recovery and fresh-relist candidates, scorecard top categories, anti-patterns). Confirm no do-not-list, frozen, backorder, or protected-campaign listing appears in any kind. If a suite fails, mark Blocked without -Chain and stop.

Exit when: EVIDENCE.md complete; all suites exit 0; no write beyond dry_run rows and the taxonomy cache.
Do not: apply data writes; deploy anything else; any eBay write.
Mark done; stop.
```

## Phase 9 — GATED — Ceilings + deploy + live proof (solo)

```text
Do KK brain/winner-cloning-and-impression-growth phase 9. SOLO chat. GATED.

Read: README + PHASES phase 9 + EVIDENCE.md.

Hard stop: unless Justin gave his go in this chat, report WAITING ON OWNER and stop. Deploys and the migration are internal infra; live eBay specifics writes, ad rate changes (spend), and offers need his go and his ceilings.

Do (after go): record Justin's ceilings and flags in brain_growth_config (winner_ad_max_rate_pct <= 10; winner_ad_enabled, offer_context_enabled, ad_taper_enabled, margin_recovery_enabled, fresh_relist_enabled, aspect_fill_daily_cap, guard thresholds, taper rule, demand weights as he decides). Deploy the functions phase 1 and 6 named; verify ACTIVE and unauth 401. Live proof in the smallest batches (PHASES phase 9 a-g), reading each change back from eBay. Margin recovery and fresh relist stay proposals: confirm no price changed and no listing ended or relisted. Add rows and read-backs to EVIDENCE.md. Scoped push of this plan's files to main only (git add the named files; never git add -A; leave unrelated dirty files).

Exit when: live proofs in EVIDENCE.md; deploys ACTIVE; nothing above Justin's ceilings; no price / end / relist write; push done.
Do not: boost a non-winner or a guard-failing listing; exceed a ceiling or cap; apply a margin-recovery step or a fresh relist; touch protected campaigns or promotions; push unrelated files.
Mark done; stop.
```

## Phase 10 — Docs + amendments + close

```text
Do KK brain/winner-cloning-and-impression-growth phase 10.

Read: README + PHASES phase 10 + EVIDENCE.md + docs/ops/family-listing-learning.md + docs/ops/seller-initiated-offers.md + docs/ops/price-ads-offer-optimizer.md.

Do: Write docs/ops/winner-cloning-impression-growth.md (clones with demand weighting, anti-patterns, Recommended specifics, proven converter + stock / organic-rank guards, ad boost and taper, margin recovery and fresh relist as proposal-only, scorecard columns, offer context, config columns, how to turn each piece off); add the short notes to the plan 42, 54, 61, and 64 docs; correct the stale plan 64 ops status if phase 1 confirmed it. Close: set this README, docs/plans/README.md, docs/plans/brain/README.md, and docs/plans/roadmap.md to Done (date).

Exit when: docs and amendments exist; three indexes + README say Done.
Do not: change a lock; touch unrelated files.
Mark done; stop.
```
