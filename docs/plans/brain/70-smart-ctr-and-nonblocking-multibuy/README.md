# KK Brain — smart CTR benchmark and non-blocking multi-buy

**Goal:** Make listing diagnosis judge click-through on the right number (eBay search-results CTR, smoothed so a few clicks on a thin listing cannot flip its cause) against a fair benchmark (our own category, else the whole store, never below a floor); aim `low_ctr` only at the levers a buyer sees on the search card (hero photo and title); stop repeating CTR experiments that are not working; work the listings with the most missed upside first; and make "Buy 2 save 10%" a standing store habit that never uses up a listing's one experiment slot.

**Done when:** A listing's CTR is judged on `smoothed_search_ctr` = `(search_views_30d + bayes_prior_impressions × prior_ctr) ÷ (search_impressions_30d + bayes_prior_impressions)` (raw `search_ctr` = `search_views ÷ search_impressions` is stored beside it), against `max(0.7 × benchmark, floor)`, where the benchmark is the top-quartile search CTR of our own category when it has at least 4 listings with usable data and the store's top-quartile search CTR otherwise; the floor starts at 1.5% and rises toward 2.0%; a listing needs at least 200 search impressions and 7 search days to be judged, and listings below that fall back to the old total-CTR rule and say so; every threshold lives in the new `public.brain_ctr_benchmark_config` table (migration `20270258`), not in `brain_settings`; `low_ctr` names only search-card levers (hero photo #1 and title), and gallery photos #2–#12, description, and item specifics belong only to `low_conversion`; a listing at or above its benchmark with views and no sales is named `low_conversion`, not `healthy`; a listing with 2 failed search-card experiments (hero photo or title, never description or item specifics) in 90 days is marked CTR-exhausted and diagnosis moves it to conversion levers instead of naming `low_ctr` again; every diagnosis row carries a deterministic `priority_score` (missed upside) and the catalog rank and KK Listings queue sort by it; multi-buy is written as hygiene on every eligible listing without a `brain_experiments` row, without a diagnosis lever, and without waiting on an unrelated open experiment; open `multi_buy` experiments are cancelled while the live eBay promotions stay; selftests, a live-DB dry run, one live night proof, docs, and indexes are done; every PHASES row is Done.

**Status:** Active — promoted 2026-12-21

**Auto-chain:** on
**Gated phases:** 8 (deploy, first live eBay multi-buy hygiene write, retire open multi-buy experiments, live night proof, scoped push)

**Auto-run-gated:** on

**Depends:** Plans **64**, **65**, **66**, **67**, **68** Done (all are, 2026-12-20). Migration `20270257_brain_traffic_search_metrics.sql` applied (`search_impressions`, `search_views` on `brain_ebay_listing_traffic`; applied 2026-12-21, backfilled Dec 13–20). Plan **58** (multi-buy auto, `brainQtyMultiBuyAuto.ts`) is the code this plan changes.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · diagnosis [`../66-listing-diagnosis-agent/`](../66-listing-diagnosis-agent/) ([`CAUSES.md`](../66-listing-diagnosis-agent/CAUSES.md)) · data stops [`../67-data-based-experiment-stops/`](../67-data-based-experiment-stops/) ([`RULES.md`](../67-data-based-experiment-stops/RULES.md)) · profit floor [`../65-true-profit-floor/`](../65-true-profit-floor/) · family learning [`../64-family-listing-learning/`](../64-family-listing-learning/) · photo coverage [`../68-listing-photo-coverage/`](../68-listing-photo-coverage/) · ops [`../../../ops/listing-diagnosis-agent.md`](../../../ops/listing-diagnosis-agent.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

**Follow-on:** plan **72** (winner cloning and impression growth) and plan **71** (market comps) both build on this plan's diagnosis files; see their READMEs for sequencing.

**Number note:** Justin asked for "plan 69" in chat on 2026-12-21, but `69-post-sale-label-marketing` was already drafted on 2026-12-20, so this plan is **70**.

## Why (owner 2026-12-21)

Three things came out of the `KK-0070` and `KK_0064` reviews on 2026-12-21:

1. Plan 66's `low_ctr` test compares a listing's **total** CTR (`views ÷ all impressions`) with the store's top-quartile **total** CTR (`v_brain_visibility_triage.best_quartile_ctr`, 0.31% today). Total impressions are mostly low-intent browse, related, and promoted slots. `KK-0070`'s search CTR is `8 ÷ 311 = 2.57%` while its total CTR is 0.38%, so the test says "healthy" and never asks whether it sells.
2. Nothing stops a listing with stubborn low CTR from getting photo and title experiments again every 14 days.
3. `multi_buy` is an experiment today (plan 58 writes a `brain_experiments` row, 21-day window), so it holds the listing's one open-experiment slot for weeks. `KK-0070` was in that state when diagnosis went live. Justin wants "Buy 2 save 10%" everywhere it fits, and wants KK Listings free to test photos, titles, and conversion levers.

eBay does not expose category or competitor CTR, so the benchmark is our own listings only.

## Upgrades folded in (owner 2026-12-21, "make it work")

Justin approved five upgrades on 2026-12-21. Each is locked below and carried through PHASES and PROMPTS:

1. **Small-sample protection.** `smoothed_search_ctr` (Empirical Bayes) replaces raw CTR in the low / strong / ok tests; the minimum rises from 100 to 200 search impressions. Raw and smoothed are both stored in evidence. Smoothing damps a one-click swing; it cannot remove every threshold crossing, so the impressions floor stays.
2. **Exhaustion counts only search-card changes.** Hero photo and title. Never description or item specifics, even though `LEVER_ALIASES` in `brainExperimentCore.ts` folds `description`, `aspects` and their `ebay_*` forms into `title`.
3. **Config table.** `public.brain_ctr_benchmark_config` (one row, same pattern as `brain_price_offer_config`). `brain_settings` is a fixed-column singleton (`acts_enabled`, `act_type_enabled`, `daily_caps`, …; `20261222_brain_settings.sql`), so there is no key/value row to put thresholds in.
4. **Upside-first queue.** `priority_score` (missed upside) on every diagnosis; the catalog rank sorts by it.
5. **Search-card vs listing-page levers.** `low_ctr` → hero photo (#1) and title only; `low_conversion` → gallery photos (#2–#12), description, item specifics, Best Offer, price.

Checked in this chat (2026-12-21, file reads): `CAUSE_LEVERS.low_ctr` is already `["photos", "title"]` and `CAUSE_LEVERS.low_conversion` already starts with `description`, `photos`, `item_specifics` (`listingDiagnosisCore.ts` lines 38–39); plan 66 `CAUSES.md` already says `low_ctr` → "`photos` (main image) or `title`"; `rankCatalog` (line 353) sorts by `expected_profit_usd` then sku today; `changeKind()` in `brainExperimentStopCore.ts` already returns `description` / `specifics` for those levers (it does not use `LEVER_ALIASES`), but it returns `image` for any non-retired image edit, including `unused_real_append` (read from its regex; **unverified on live rows**, phase 1 (e)).

## Not this plan

- Pulling any other seller's or eBay-wide category CTR (not available from the Analytics API).
- Changing the `$2` true-profit floor, daily caps, the 14-day lever churn rule, or the one-open-experiment rule for every other lever.
- Changing plan 67's keep bar (+30%), comparison group, or click targets (it already uses search views).
- New eBay levers, new Edge functions, or new cron jobs.
- Winner cloning across siblings, Recommended item specifics, winner-only ad boosts, and watcher-offer closers: that is plan **72**.
- Pulling competitor or sold prices: plan **71**.
- Amazon, Walmart, TikTok, or site-only products.
- Changing the total-impression visibility cohorts (A / B / M) in `v_brain_visibility_triage`. Search CTR gets its own views.

## Locked decisions (owner 2026-12-21)

Pillar 1 — hybrid search-CTR benchmark, smoothed for small samples

| Topic | Decision |
|---|---|
| Raw metric | `search_ctr` = `sum(search_views) ÷ sum(search_impressions)` over the last 30 ET days from `brain_ebay_listing_traffic` (`search_window_days`). Variation groups count as one listing (existing plan 66 grouping). |
| Smoothed metric | `smoothed_search_ctr` = `(search_views_30d + bayes_prior_impressions × prior_ctr) ÷ (search_impressions_30d + bayes_prior_impressions)`. `prior_ctr` = the pooled search CTR (`sum views ÷ sum impressions`) of the benchmark group the listing is judged against (own category when it has 4+ usable listings, else the whole store). It is the typical listing, not the top quartile, so thin listings are not pulled up toward the leaders. `bayes_prior_impressions` default 100. **(detail: phase 1 (a) compares pooled, median, and p75 as the prior; the owner asked for "benchmark / store search CTR")** |
| Enough data | At least `min_search_days` (default 7) imported days with non-null search data **and** `search_impressions_30d ≥ min_search_impressions` (default **200**, was 100). Below that the listing uses the old total-CTR rule and evidence says `ctr_basis: total_fallback` with `ctr_thin: true`. Example: a listing with 105 search impressions is never judged on search CTR, so one click cannot flip it. |
| Audit trail | Diagnosis evidence stores `search_ctr` (raw), `smoothed_search_ctr`, `prior_ctr`, `bayes_prior_impressions`, `search_impressions_30d`, `search_days`, `ctr_benchmark`, `ctr_floor`, `ctr_basis`. Decisions use the smoothed number; audits can recompute either. |
| Benchmark | Top quartile (75th percentile) of **raw** search CTR across our own active, listable eBay listings **in the same category** when at least `min_category_listings` (default 4) of them are usable (the impressions gate already protects each raw value); otherwise the same figure across the **whole store**. Evidence records `ctr_basis: category:<id>` or `store`. **(detail: category = `products.ebay_category_id`; phase 1 checks whether plan 64 `family_key` groups are a better fit)** |
| Floor | Effective floor = `ctr_floor_start` (1.5%), rising toward `ctr_floor_target` (2.0%) as the store's own top-quartile search CTR improves: `clamp(ctr_floor_ramp × store top-quartile search CTR, ctr_floor_start, ctr_floor_target)` with `ctr_floor_ramp` 0.6. All values are columns in `brain_ctr_benchmark_config` (see General), with code defaults if the row is missing. |
| Low CTR | `low_ctr` when `smoothed_search_ctr < max(0.7 × benchmark, floor)`. The old `0.7 ×` factor is kept. |
| Strong CTR | The "low impressions but strong CTR" path (plan 66 `strongCtr`) uses `smoothed_search_ctr ≥ 1.5 × benchmark`. |
| Not stuck healthy | At or above the threshold, `sales_30d = 0`, at least 14 imported days, and `views_30d ≥ zero_sales_min_views` (default 10) → `low_conversion` with flag `ctr_ok`. The existing 200-view rule stays. |
| Plan 66 version | `RULES_VERSION` in `listingDiagnosisMode.ts` goes from 1 to 2. `CAUSES.md` gets the new thresholds, the smoothing, the lever split, and `priority_score`. |
| Views | New views for search CTR and its benchmark (`pooled_search_ctr` and `p75_search_ctr`). `v_brain_visibility_triage` stays as is. |

Pillar 2 — per-listing CTR exhaustion cap (search-card changes only)

| Topic | Decision |
|---|---|
| What counts | Closed experiments on the listing in the last `ctr_exhaust_window_days` (default 90) that are a **search-card change**: a **hero photo** change (plan 67 `changeKind` = `image` whose hint or text is a main-image swap / crop / hero edit) or a **title** change (`changeKind` = `title`). Status `reverted` or `inconclusive`, `is_test = false`. `cancelled` and `skipped` never count. |
| What never counts | `description`, `specifics` / `aspects` / `item_specifics`, `category`, `retired_photo` (brighten / reorder / append), gallery photo adds (`unused_real_append`, photos #2–#12), price, ads, Best Offer, multi-buy. The core classifies from the **raw stored** `lever`, `change_text`, `policy_flags.listing_lever` / `edit` through `changeKind()` and then checks an explicit `SEARCH_CARD_KINDS` set; it never uses `canonicalLever()` or `LEVER_ALIASES` (which fold `description` and `aspects` into `title`) and never accepts a bare "`changeKind === 'title'`" without the raw-lever check. **(detail: phase 1 (e) lists every closed image / title row by raw lever and text so any description or aspects edit stored under `title`, and any gallery append stored under `image`, is caught before the core is written)** |
| Exhausted when | `ctr_exhaust_max_fails` (default 2) or more such experiments, or at least one failed hero photo and one failed title. **(detail: an `inconclusive` close for `not_enough_traffic` counts; phase 1 reports how many rows that is so Justin can exclude them)** |
| Effect | `funnelCause` does not name `low_ctr` for an exhausted listing. It names `low_conversion` with flag `ctr_exhausted` and conversion levers in plan 66 order, skipping any lever that already failed in the window **on the same target** (a failed title blocks `title`; a failed hero swap blocks hero edits only; gallery photo coverage, a different target, stays open). If no conversion lever is open, lever `none` with the flag. KK Listings' review cannot re-pick a lever blocked this way. **(detail)** |
| Re-arm | Rolls off on its own as experiments age past the window. Justin can clear it per listing (phase 1 decides the field; no new UI in this plan). |
| Churn | The 14-day churn rule is unchanged and still applies between experiments. |

Pillar 3 — non-blocking multi-buy

| Topic | Decision |
|---|---|
| Hygiene, not experiment | "Buy 2 save 10%" (tier and percent from `pickMultiBuy`, 5–10%) is written as store hygiene on every eligible multi-qty listing. No `brain_experiments` row is created, so it never holds the open-experiment slot. The write is logged in `brain_act_log` (`ebay_bundle_discount`, lever `multi_buy`, flag `hygiene: true`, source `multi_buy_hygiene`) with the existing undo. |
| Floor and eligibility | Unchanged: per-unit price after discount must clear the plan 65 hard `$2` profit floor (conservative costs). Skips stay for coins, do-not-list, frozen coins, backorder, multi-variation, already has a volume promo, and no qty. Phase 1 confirms `unitFloor` uses the plan 65 floor path and fixes it if it does not. |
| No diagnosis lever | `multi_buy` moves from `HELD_WRITE_KINDS` to `UNHELD_WRITE_KINDS` in `listingDiagnosisCore.ts`; `gateMultiBuyPackWrites` gates `pack` only. A missing diagnosis no longer holds multi-buy. `pack` is unchanged. Diagnosis stops naming `multi_buy` as a lever for `label_cost` and `thin_profit_hold`. |
| Open experiments | An open experiment on `price`, `best_offer`, or `ads` makes hygiene wait (the discount math and the test would collide). Any other open experiment does not block it. **(detail)** |
| Holdback | The 20% control holdback (`isHoldback`) is dropped for hygiene, since nothing judges it. **(detail: Justin may keep it if he still wants multi-buy lift measured)** |
| Existing experiments | Every open `multi_buy` experiment (`proposed` / `active`) is cancelled in the gated phase with a closed reason naming this plan. The live eBay promotions are never touched or ended. Read-back proves the promotions still exist. |
| Plan 67 | Phase 1 records whether a hygiene add counts as a "change" in plan 67's unchanged-comparison pools. Default: it counts for conversion-step comparisons only, not click-step. **(detail)** |
| Flag | Existing `ebay_multibuy_auto` flag, `acts_enabled` kill switch, and daily cap still apply. No new flag unless phase 1 finds the old one cannot express hygiene. |

Pillar 4 — search-card levers vs listing-page levers

| Surface | What the buyer sees | Levers | Cause that may name them |
|---|---|---|---|
| **Search card** (results grid) | Hero photo (#1), title, landed price, promo badge | **Hero photo** (`photos` with `photo_target: hero`), **title** | `low_ctr` only (plus the exhaustion cap). Price stays with `under_floor` / `fees` / `low_conversion`; this plan does not make price a CTR lever. |
| **Listing page** (after the click) | Gallery photos #2–#12, description, item specifics, Best Offer, multi-buy, price | **Gallery photos** (`photos` with `photo_target: gallery`, plan 68 coverage), description, item specifics, Best Offer, price | `low_conversion` only (and plan 72 for impression growth). **Never `low_ctr`.** |

- Diagnosis evidence adds `photo_target` (`hero` for `low_ctr`, `gallery` for `low_conversion`) so KK Listings and plan 67's start gate know which photo edit is meant. `CAUSE_LEVERS` keeps `low_ctr: [photos, title]` and `low_conversion: [description, photos, item_specifics, best_offer, price]` (read 2026-12-21); phase 5 adds the target, not new lever names.
- A hero-photo failure does not block gallery coverage and a failed title does not block description, because they are different targets. **(detail: phase 1 (e) confirms plan 67 `changeKind` can tell hero from gallery edits; if it cannot, phase 5 uses `policy_flags` / `change_text` and records the rule.)**
- `low_impressions` (`title`, `ads`) and `visibility_first` / `category_or_specifics` keep their levers; impression growth beyond that is plan 72.

Pillar 5 — upside-first queue (`priority_score`)

| Topic | Decision |
|---|---|
| Field | `priority_score` on every diagnosis (`Diagnosis` / `RankedDiagnosis` in `listingDiagnosisCore.ts`), a new nullable column `priority_score numeric(14,4)` on `brain_listing_diagnoses` (migration `20270258`), and the components in `evidence.priority`. |
| `low_ctr` | `priority_score = priority_funnel_weight × search_impressions_30d × max(0, target_ctr − smoothed_search_ctr)` (missed clicks: high impressions with a big gap first). `target_ctr` = `max(ctr_benchmark, ctr_floor)`. |
| `low_conversion` | `priority_score = priority_funnel_weight × warm_views × unit_value` where `warm_views` = `search_views_30d` (else `views_30d`) and `unit_value` = `profit_per_unit_usd` when known and above 0, else `thin_margin_usd` (the plan 65 $2 bar). High warm traffic with no sales first. |
| Every other cause | `priority_score = expected_profit_usd` (today's dollar number, unchanged). **(detail: the funnel formulas are not dollars; phase 1 (m) compares live ranges and sets `priority_funnel_weight` so profit and funnel work interleave sensibly; default 1 keeps the literal formulas)** |
| Order | `rankCatalog` sorts `priority_score DESC`, then `expected_profit_usd DESC`, then `sku ASC` (deterministic; no nulls, missing inputs score 0). Excluded or lever-`none` rows stay unranked as today. KK Listings' review packets and nightly queues read the same order (phase 1 (l) names the readers of `rank`). |
| Agent review | `applyAgentReview` may still re-rank within its existing rules; the stored `priority_score` is the diagnosis' own number and is not rewritten by review. **(detail)** |

General

| Topic | Decision |
|---|---|
| Config table | New `public.brain_ctr_benchmark_config` in migration `20270258`, one row (`id = 1`, `CHECK (id = 1)`, `set_updated_at` trigger, admin SELECT, service ALL, anon revoked), same pattern as `brain_price_offer_config` (`20270239`) and `brain_listing_create_config` (`20270237`). Columns (defaults): `min_search_days` 7, `min_search_impressions` 200, `bayes_prior_impressions` 100, `ctr_floor_start` 0.015, `ctr_floor_target` 0.020, `zero_sales_min_views` 10, `ctr_exhaust_window_days` 90, `ctr_exhaust_max_fails` 2, plus `ctr_floor_ramp` 0.6, `min_category_listings` 4, `search_window_days` 30, `priority_funnel_weight` 1. Read at run time with code defaults if the row is missing; no threshold change needs a deploy. Not `brain_settings`. |
| Plan amendments | Phase 9 records amendments in plans 58, 66, and 67 (multi-buy is hygiene; search-CTR basis, smoothing, lever split, `priority_score`; exhaustion counts search-card changes only). |
| Do-not-list | `ebay_do_not_list`, frozen coins (KK-0025, KK-0034, KK-0034B, KK-0054, KK-0067, KK-0069, KK-0067-0069B), and backorder SKUs are never written. |
| Parallel | Up to 3 chats when PHASES Parallel allows. Edits to `listingDiagnosisCore.ts`, `listingDiagnosisMode.ts`, `brainQtyMultiBuyAuto.ts`, `brain-ebay-pulse`, and `brain-safe-act` are `solo`. |

## Parallel chats

```text
OK:   phases 2, 3, 4 together (new files only: migration + selftests, two pure cores, exhaustion core), Depends met
NOT:  solo beside anything; phases 5 and 6 together (both edit listingDiagnosisCore.ts)
```

See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## Constraints

- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. No `node:*` imports under `supabase/functions`. Never print secrets or buyer names. Back up before editing uncommitted files; never delete them.
- Do not touch plan 20 files, `products.html`, or `listingDraft.js`, or any file already modified in the working tree that this plan does not own.
- Phase 1 is read-only. The first eBay write is the gated phase 8 hygiene write. Deploys and migrations are internal infra (standing permission); live eBay writes need Justin's go in the phase 8 chat.

## How to execute

1. Leave Status Draft until Justin promotes it. Phase 1 flips this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `roadmap.md` to Active and records findings.
2. One phase per chat: `Do KK brain/smart-ctr-and-nonblocking-multibuy phase N`.
3. Gated phase 8 waits for Justin's go in that chat.
4. Close (phase 9) marks this README, both indexes, and the roadmap Done.


## Phase 1 findings

Checked 2026-12-21 (read-only SELECTs via `node scripts/supabase/brain-exec-sql.mjs`, plus `git grep` file reads). No SQL applied, no deploy, no eBay call, no code edit. Indexes: this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `roadmap.md` all already said **Active**, so nothing was flipped.

Search data covers **8 days only** (metric_date Dec 13–20; 47 rows per day carry `search_impressions`), so every "30d" figure below is really an 8-day sum.

- **(a) Coverage and distribution.** 48 active eBay products; 47 have search data on 8 days each (≥ 7). `KK-0012` has no traffic rows. Store totals: 3,676 search impressions, 42 search views. Raw search CTR over the 47: min 0%, median **0%**, pooled **1.143%**, p75 **0.851%**, max 8.654% (`KK-0001`, 9/104). Under 100 search impressions: **38**; under 200: **43**. Usable at ≥ 200 and ≥ 7 days: **5** (`KK-0070` 370/8, `KK-0017` 367/3, `KK-0016` 328/5, `KK-0067` 242/0, `KK-0017B` 200/2). Usable at ≥ 100: 10. Over the 5 usable: median 1.000%, pooled 1.194%, p75 1.524%. **Prior:** the store-wide median is 0%, so a median prior would pull thin listings to zero; p75 is the benchmark itself and would pull thin listings up toward the leaders. **Pooled is the right prior**, as locked. Pooled over the usable listings of the group is steadier than pooled over all listings (group usable pooled: category 45230 1.423%, store 1.194%; all-listings pooled: 1.746% and 1.143%).
- **(b) Category vs family.** By `products.ebay_category_id` (usable ≥ 200): 45230 has 10 listings, **4 usable**; 175662 has 4 listings, 1 usable; 45237 has 21 listings, **0 usable** (3 at ≥ 100); the other 9 categories have 1–3 listings and 0 usable. So only category 45230 gets its own benchmark (p75 of its 4 usable = 1.684%); everyone else falls back to the store. By plan 64 `family_key`: **no family has 4 usable** (largest usable count is 2, `beanie`), so family groups fit worse than category. Keep `ebay_category_id`.
- **(c) Store benchmark and floor.** Store top-quartile raw search CTR over the 5 usable listings = **1.524%**. Floor = clamp(0.6 × 1.524%, 1.5%, 2.0%) = **1.5%** (the ramp only lifts the floor once the store p75 passes 2.5%). Low-CTR threshold = max(0.7 × benchmark, floor) = **1.5%** for both the category (0.7 × 1.684% = 1.179%) and the store (0.7 × 1.524% = 1.067%), so the floor decides today.
- **Would-be search-CTR verdicts (5 judgeable listings).** Smoothed with prior impressions 100 and the group usable pooled prior: `KK-0070` 2.005% ok (sales 0, views 12 → would be `low_conversion` with `ctr_ok` once its open experiment ends); `KK-0016` 1.501% ok (borderline, 0.001 points above 1.5%); `KK-0017` 0.947% **low_ctr**; `KK-0017B` 1.141% **low_ctr**; `KK-0067` 0.349% **low_ctr**. The other 43 listings use the old total-CTR fallback.
- **(d) Config home and diagnosis table.** `brain_settings` columns are `id, acts_enabled, act_type_enabled, daily_caps, fail_streak_limit, streak_reset_at, usage_week_pct, usage_entered_at, updated_at, updated_by, email_fallback, away_mode, cash_alerts_enabled, alert_runway_days`: a fixed-column singleton with no key/value row, so thresholds belong in `brain_ctr_benchmark_config` (does not exist yet). `brain_listing_diagnoses` exists (created only by `20270256`) and has **no** `priority_score` column yet. `supabase_migrations.schema_migrations` tops out at version `20261207180740`, so applied state was checked from the live objects, not that table.
- **(e) Exhaustion.** `brain_experiments` has 98 rows. **No non-test image or title experiment has closed as `reverted` or `inconclusive`**; the only reverted image/title rows are test rows (`KK-0013` title `listing_undo`, `KK-0069` image `image_undo`). 0 rows carry `not_enough_traffic`, and only 1 row of any lever is `inconclusive` (a price row). So **nobody is exhausted today under the old or the new rule**, and the search-card-only rule removes 0 counting rows today. Closed non-test image/title rows are all `cancelled` (never counted): `KK-0008` image, `KK-1053` image ×2 (`policy_flags.edit = reorder`, gallery), `KK-0067` and `KK-0069` title (`owner_stop_v1`). Stored-lever trap confirmed on live rows: 2 **active** rows stored as lever `title` are descriptions (`KK-0023`, `KK-0043`, `policy_flags.listing_lever = ebay_description`, `change_text` starts `description:`). Image rows carry `policy_flags.edit` = `reorder` / `brighten` / `crop`, or nothing (revive rows). **Hero vs gallery:** plan 67 `changeKind` (`brainExperimentStopCore.ts` line 113) returns `retired_photo` for image edits whose hint/text has brighten/reorder/append and not crop/hero/swap, else `image`. It never reads `policy_flags.edit` (its inputs are lever, change_text, change_kind, platform), so a reorder whose text lacks those words counts as `image`. It cannot reliably tell a hero swap from a gallery edit. The separate plan 64 `changeKind` in `familyListingLearningClose.ts` reads `policy_flags.listing_lever` / `edit`.
- **(f) Multi-buy experiments.** 3 rows, all non-test: `KK-0070` active (buy 2 save 10%, promo `1616584814407@EBAY_US`), `KK-0029` active (buy 2 save 8%, promo `1616585532307@EBAY_US`), `KK-0067-0069B` cancelled `owner_stop_v1` (promo `1616592617107@EBAY_US`). `products.ebay_volume_promo_id` still holds each of those promo ids (DB read only; no eBay call). 12 active listings have a volume promo id. Of the 36 active without one: 16 are variation groups (`ebay_item_group_key` set, skipped by `isVar`), 5 have sellable < 2, 1 is the coin pack `KK-0067B`, leaving **14 candidates** before the floor and profit checks (not evaluated here): `KK_0066`, `KK-0008`, `KK-0009`, `KK-0019`, `KK-0020`, `KK-0028`, `KK-0031`, `KK-0032`, `KK-0046`, `KK-0071`, `KK-0073`, `KK-0099`, `KK-1052`, `KK-1053`. 3 of them have an open price experiment (`KK_0066`, `KK-0020`, `KK-0031`) and would wait; 12 of the 14 have some open experiment today, which is why hygiene must ignore unrelated open experiments.
- **(g) Floor.** Yes. `unitFloor` (`brainQtyMultiBuyCore.ts` line 78) requires `evaluatePriceFloor(...).ok` **and** discounted cents ≥ `minPriceForHardFloor(...)`, the plan 65 hard floor (max($2, 10% of landed); `HARD_PROFIT_BAR_USD = 2`). `pickMultiBuy` steps the percent down through `unitFloor`. The comments still say "plan 54 floor"; the code uses the plan 65 path. No fix needed.
- **(h) Runner and flags.** `runQtyMultiBuyAuto` is imported and called only by `brain-ebay-pulse` (`index.ts` lines 128 and 4166). `brain-safe-act` handles the `ebay_bundle_discount` volume-discount acts through `brainBundleAct.ts`. `brain_settings`: `acts_enabled = true`, `act_type_enabled.ebay_multibuy_auto = true`, `ebay_bundle_discount = true`, `daily_caps.ebay_bundle_discount = 10000`.
- **(i) Readers.** `HELD_WRITE_KINDS` is read only by `writeKindHeld` in `listingDiagnosisCore.ts` (and the plan 66 selftest); `writeKindHeld` has no caller in `supabase/` or `js/`. `CAUSE_LEVERS` names `multi_buy` for `label_cost` and `thin_profit_hold` (lines 33 and 35) and is read at line 165 and line 395 (review lever check). `gateMultiBuyPackWrites` is called by `brainQtyMultiBuyAuto.ts` (line 231) and `bundleListingCreate.ts` (line 795, pack), plus plan 66 selftests/proofs. Today it lets a multi-buy write through only when the reviewed lever is `multi_buy`, and skips `open_experiment`.
- **(j) Plan 67 pools.** `brainExperimentStopLoad.ts` marks a comparison candidate as written when it has a `brain_experiments` row or a `brain_act_log` row with status `applied`/`undone` in the period, with no lever filter. A hygiene add logged in `brain_act_log` would therefore drop that listing from **every** comparison pool, click-step included. Keeping the default (counts for conversion-step pools only) needs a lever/flag filter in that loader.
- **(k) Migration prefix.** No `20270258*`, `20270259*`, or `20270260*` file exists in `supabase/migrations`; `20270255` is a gap; `brain_ctr_benchmark_config` does not exist. `20270258` is free.
- **(l) Rank readers.** `rankCatalog` (`listingDiagnosisCore.ts` line 353) is called by `listingDiagnosisMode.ts` (line 258), which also orders unranked rows by `expected_profit_usd` (lines 261–265) before storing `rank`. `rank` / `reviewed_rank` are read by `listingReviewMode.ts` (packet ordered by rank, writes `reviewed_rank`), `listingDiagnosisTextConsumer.ts` (reviewed rank order), `listingDiagnosisMultiBuyPackConsumer.ts`, `brain-ebay-pulse` selects at lines 2123 and 2712, and admin `js/admin/brain/scores.js` (`.order("rank")`), `performanceRows.js`, `performanceRender.js`, `diagnosisActivityCopy.js`. `applyAgentReview` rewrites `rank` itself (lines 400–410). No DB view or function reads `brain_listing_diagnoses`. Sorting by `priority_score` inside `rankCatalog` flows to all of these through the stored `rank`.
- **(m) priority_score.** Latest diagnosis (2026-12-21): 48 rows, causes `open_experiment` 29, `stock_mismatch` 12, `label_cost` 7; **no `low_ctr` or `low_conversion` row today**, and `reviewed_rank` is null on all. `expected_profit` is above 0 on 7 rows: 13.98, 8.77, 4.93, 3.90, 3.16, 1.35, 0.28; the other 41 are 0. Would-be scores at weight 1: `low_ctr` `KK-0067` 2.84, `KK-0017` 2.70, `KK-0017B` 1.09 (missed clicks); `low_conversion` `KK-0070` 8 × $4.93 = **39.44**. So at weight 1 a `low_conversion` row tops the whole queue, and `low_ctr` rows sit between the $3.16 and $1.35 profit rows.

### Detail flags

1. **200-impression floor:** only 5 of 48 listings can be judged on search CTR with 8 days of data, and only 1 category reaches 4 usable. Keep 200 for safety, but expect almost everything to show `ctr_basis: total_fallback` until about 30 days of search data exist. Recheck then.
2. **Prior:** keep pooled; use the pooled CTR of the **usable** listings in the benchmark group (state this in phase 2/3). Never median (0%).
3. **Benchmark group:** keep `ebay_category_id`; `family_key` never reaches 4 usable.
4. **Hero vs gallery:** `changeKind` cannot reliably separate them and ignores `policy_flags.edit`; phase 5 should classify from `policy_flags.edit` plus `change_text`.
5. **Plan 67 pools:** the default (conversion-step only) needs a loader change, because today any applied `brain_act_log` row counts as a write.
6. **priority_funnel_weight:** one weight cannot balance both funnel formulas. Seed **1** as locked, but note `low_conversion` at 39.44 outranks every profit row; if Justin wants interleaving, the `low_conversion` formula needs its own smaller weight (about 0.25 puts 39.44 near the top profit row 13.98). Owner call.
7. **Exhaustion re-arm field:** no per-listing clear field exists; nothing in the data forces a choice (0 exhausted).
