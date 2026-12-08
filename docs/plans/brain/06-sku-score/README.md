# KK Brain — SKU score

**Goal:** Give every SKU a trustworthy, manipulation-proof nightly overall + per-platform score (`0–100`) with subscores, confidence, 7-day trend deltas, and a structured `why` JSON, then rank Pulse items with it without ever risking an oversell miss or marketplace violation.

**Done when:** `brain_sku_scores`, `brain_sku_score_history`, and `v_brain_sku_scores_heat` are live with admin-only read RLS and DB-enforced state/score invariants; `node scripts/brain/brain-score-selftest.mjs` and the rolled-back SQL self-test pass; `mode:"score"` on `brain-ebay-pulse` calibrates cleanly via `dry_run`, writes idempotently per Eastern day, excludes every `ebay_do_not_list` SKU (`state = 'excluded'`, `score IS NULL`), and logs one `acted` light summary decision (`NOT is_test`); Pulse `store`/`preview` ranks `action` before `warn` (protecting hero stockouts first and surfacing worst-scored fixers first) and degrades gracefully if scores are missing or stale; `brain-sku-score-nightly` runs at 02:00 ET (5h before 7 AM Pulse); live proofs sit in `EVIDENCE.md`.

**Status:** Done (2026-12-07)

**Auto-chain:** off

**Auto-run-gated:** on

**Gated phases:** 10, 11, 12, 13

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · weights [`../01-foundation/SKU-SCORE.md`](../01-foundation/SKU-SCORE.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · profit SOT [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) · decision log [`../05-decision-log/README.md`](../05-decision-log/README.md) · ops runbook [`docs/ops/brain-sku-score.md`](../../../ops/brain-sku-score.md)

## Why

Pulse flags stock drift, ad waste, and 30-day silence, but cannot answer "what matters most right now?" Downstream plans — Learning Loop (`07`), Revive (`08`), Brain Page (`10`), Restock Parcel (`13`), Bundles (`15`), Site Pod (`17`), Advisor (`18`), Amazon (`21`), TikTok (`23`), Analytics Views (`26`), Seasonal (`32`), and Reviews (`35`) — all depend on one honest SKU score contract. If the math rewards dead dust-collectors, ignores refunds, misranks overselling bestsellers behind minor warnings, or breaks Smojo workers on missing tooling, every downstream plan inherits that flaw.

## What the 2026-12-07 audit changed

| Gap in the first draft | Fix in this version |
|---|---|
| Exit checks required `deno check` (Deno is not installed here; Plan 05 confirmed Node 24 runs `.ts` directly) and put a live-DB read at Phase 4, stalling Smojo workers mid-chain. | Split pure `_shared/brainScoreCore.ts` (zero Deno imports) + `node scripts/brain/brain-score-selftest.mjs` from DB loader `_shared/brainScore.ts`. Live calibration moves to Gated Phase 11 (`mode:"score", dry_run:true` on real deployed code). |
| Dropping `profit` (weight 40) when `n = 0` and renormalizing inflated `listing + stock` to 55% of the score — making a **0-sale dead SKU outscore a real selling SKU** with thin margins, while a high-velocity **money-loser** could still score ~52. | Add Bayesian sample shrinkage (`n/(n+3)` toward `50`), a **dead-90d ceiling (`<= 40`)** outside a 14-day `new_listing_grace` window, idle-stock neutral cap (`50`, never `100` when 90d sales = 0), and a **negative-profit bleed cap (`<= 35`)** when `>= 2` complete single-SKU orders average `< 0¢`. |
| `v_ebay_product_recent_sales` and `v_ebay_order_profit` ignore `orders_raw` refunds/cancellations, drop organic 0%-ad sales (`estimated_no_ad_fee`) if filtering `'complete'` alone, hide unmapped lines (`product_id IS NULL`), and drop multi-variant 2-pack orders on naive line counts. | Count settled `finance_status IN ('complete', 'estimated_no_ad_fee')` (matching `v_order_summary_plus` & Plan 07 so organic sales count!), join `orders_raw` refund fields (`cancelled_before_ship` excluded, post-ship refunds netted + 90d return drag), exclude orders with any `line_items_raw.product_id IS NULL` line, and define single-SKU orders as `COUNT(DISTINCT product_code) = 1`! |
| Blindly sorting Pulse items `score ASC` put `warn` revive items above `action` oversells, and ranked slow-mover stockouts ahead of **hero bestseller** oversells. | Rank by `severity` tier (`action` → `warn` → kept `info`) FIRST; within tier, protect-hero themes (`stock_sync`, `velocity`) sort **high score first**, while fix themes (`revive`, `listing_health`, `soft_profit`, `ads`, `multi_buy`) sort **low score ascending**. `revive-more` stays pinned after `revive`. |
| Schema allowed invalid state/score combos, omitted `tiktok` (Plan 23), lacked 7d deltas & heat-list view, duplicated history on same-day re-runs, and blocked future Site scores on `ebay_do_not_list` coins (`DO-NOT-LIST.md`). | Add `state` (`scored / excluded / unscored / insufficient_data`) with DB `CHECK` tying numeric `score` (`0..100`) strictly to `state = 'scored'`, `platform` includes `tiktok`, `confidence`, `delta_prev`/`delta_7d`, `subscores`, `UNIQUE (sku, platform, score_date)` history, `v_brain_sku_scores_heat`, and channel-scoped exclusions so legal site coins work automatically in Plan 17. |
| Cron was scheduled *before* live `mode:"score"` was ever tested, Pulse ran sensors during `mode:"score"`, and stale/empty reads had no guards. | Abort `mode:"score"` on source error or empty catalog; skip sensors when `mode === "score"`; Pulse ranking fails open with `>48h` `score_stale` warning and `>7d` fallback; arm cron in Phase 13 *after* Phase 12 live idempotency proof; ship SQL self-test, drift-check, and rollback scripts. |

## Not this plan

- Scoring KK site, Amazon, or TikTok before their pods ship (`site` and `amazon` rows sit as `state = 'unscored'`, `score = null` until Plans 17, 21, 23).
- A second fiscal profit SOT. Orders-page profit (`v_order_summary_plus`) stays the gate SOT; this plan reads `v_ebay_order_profit` + `orders_raw` refund status for single-SKU complete orders only.
- First-party CTR, impressions, or per-SKU ad-spend dollars on multi-SKU orders (`why.ctr = "unwired"`, `why.conv = "unwired"`).
- Revenue-prorated profit across multi-SKU orders.
- Auto-ending listings, repricing, scraping, or any marketplace API call.
- A new Edge Function (`config.toml` stays at 17 entries; project is at the ~100-function cap).
- The Admin Brain page UI (Plan 10 reads `v_brain_sku_scores_heat` later).

## Decisions / Locked

| Topic | Decision |
|---|---|
| Promote | `05-decision-log` Status must start with `Done` before Phase 1 marks this plan `Active`. |
| Weights | Locked order from `SKU-SCORE.md`: `profit 40`, `velocity 25`, `listing 15`, `stock 15`, `cross 5`, stamped with `COEFFICIENTS_VERSION` (starts at `"2026-12-v1"`). Missing subscores stay `null` in `subscores` (never `0`), and present weights renormalize subject to the guardrails below. |
| Profit (40) | Reads `v_ebay_order_profit.ebay_net_profit_cents` minus post-ship `orders_raw.refund_amount_cents` over trailing 90d **only** when `finance_status IN ('complete', 'estimated_no_ad_fee')` (matching `v_order_summary_plus` and Plan 07 — organic / 0%-ad eBay sales never have a `NON_SALE_CHARGE` row and settle as `estimated_no_ad_fee` after 1h!), order is not `cancelled_before_ship`, `COUNT(DISTINCT product_code) = 1` on that `kk_order_id` (multi-variant / multi-qty of one SKU counts), and the order has zero unmapped lines (`line_items_raw.product_id IS NULL`). Smooth `~$2.00` (`200¢`) curve + trailing contribution context, shrunk by `n / (n + 3)` toward `50`. Catalog margin (`ebay_price_cents` vs landed CPI) may sit in `why.estimated_unit_margin_cents` for context only, never as realized SOT. |
| Guardrails | **Negative-profit bleed cap:** if `>= 2` settled single-SKU orders average `< 0¢` net profit/unit, channel score is capped at `<= 35` (`why.flags.negative_profit_bleed = true`). **Dead-90d ceiling:** if `units_90d = 0` and eBay listing age `>= 14d` (`GREATEST(products.created_at, MIN(ebay_listing_inventory_cache.created_at))`, falling back to `products.created_at` when uncached — so older KK-site SKUs newly listed on eBay still get 14-day launch grace), channel score is capped at `<= 40` (`why.flags.dead_90d_cap = true`) so renormalization never ranks a 0-sale SKU above an active profitable seller. **Returns drag:** post-ship 90d return rate (`>= 2` refunded orders) applies up to `-15` pts (`why.returns_90d`). |
| Velocity (25) | `max(units_30d, units_90d / 3)` from `v_ebay_product_recent_sales` (90d read), excluding orders where `refund_status = 'full'` and `COALESCE(refund_reason, 'cancelled_before_ship') = 'cancelled_before_ship'`. |
| Listing (15) | First-party `products` + `product_gallery_images`: active gallery count (`0`, `1–2`, `3+`), title seed length (`<8`, `8–34`, `35+`), `ebay_category_id` + `ebay_price_cents` + offer/listing link readiness, and `ebay_volume_promo_id` presence. `why.ctr = "unwired"`, `why.conv = "unwired"`. |
| Stock (15) | Aggregated per `products.code` from `v_inventory_channel_sync_candidates.available_qty_nonneg` (`get_channel_sync_available_qty`, honoring reservations & live virtual bundles): active listing with `0` total sellable = `0` (`stockout`); `ebay_current_qty > sellable` on any variant applies oversell drift penalty; `<7d` `days_of_cover` flags hero stockout risk using physical drain (`direct_units + virtual_bundle_pull_units` from active `inventory_bundle_rules` + `product_variants` mapped per `(bundle_variant_id, component_product_id)` first — matching `variant_title` when possible or averaging across distinct `bundle_variant_id`s so multi-variant bundles like `KK-0016B` never multiply component pull — so hot 2-packs never hide component depletion on `KK-0016`); `0` 90d physical drain + positive stock = neutral `50` (`idle_stock`, never `100`). Live virtual parents set `why.is_virtual_bundle = true`. |
| Cross & `overall` (5) | `overall` aggregates non-excluded `scored` platforms. When only `ebay` is wired, `cross` is `null` and `overall` mirrors `ebay` (`why.overall_equals_ebay = true`). When `>= 2` pods are `scored` (Plans 17/21/23), `cross` (weight 5) activates and flags `why.cross_learn_candidate = true` when `max - min >= 20` pts (never across `excluded` channels). |
| States & Do-not-list | `state` is `scored / excluded / unscored / insufficient_data`, enforced by DB `CHECK`: numeric `score` (`0..100`) iff `state = 'scored'`. If `products.ebay_do_not_list !== false` (`true` or `null` — fail closed), `ebay` gets `state = 'excluded'`, `score = null`, `why.excluded = 'ebay_do_not_list'` (or `'do_not_list_unconfirmed'`). While `site`/`amazon` are `unscored`, `overall` for those SKUs is also `excluded`; once Plan 17 scores `site`, legal site-only SKUs (`KK-0025`, etc.) automatically get a `site`-backed `overall` while `ebay` stays permanently `excluded`. Unlisted/ended eBay products get `state = 'insufficient_data'`. |
| History & Deltas | `brain_sku_score_history` keys on `UNIQUE (sku, platform, score_date)` (`America/New_York` date) and stores `overall` + `ebay` **only when `state IN ('scored', 'excluded')`**, skipping `unscored` placeholders and `insufficient_data` unlisted/inactive rows to prevent useless nightly bloat (`brain_sku_scores` still carries current state rows for Plan 10). Same-day re-runs upsert cleanly. Scores carry `delta_prev` and `delta_7d`. |
| Decision log | One summary row per ET score date via `_shared/brainLog.ts` without modifying its contract: `insertDecision` starts at `status = 'approved'` (`actor = 'sku-score'`, `lever = 'score'`, `usage_class = 'light'`, `dedupe_key = 'sku-score:<score_date>'`, `is_test = false` — because `validateDecisionInsert` rejects starting directly at `'acted'`), then `transitionDecision` moves `'approved' → 'acted'` when newly created or still `'approved'` (leaving already-`'acted'` rows untouched on same-day re-runs, so it never sits in `v_brain_decisions_open`). Fails open on log error so nightly scores still land. Readers always filter `NOT is_test`. |
| Scale & Abort | Paginate 90d `v_ebay_product_recent_sales` via `.range()` with deterministic 4-column tie-breaker (`sold_at DESC, kk_order_id ASC, product_code ASC, variant_title ASC`) and chunk `.in()` queries in batches of `150` on `v_ebay_order_profit` (deduped by `kk_order_id`), `orders_raw` (mapping `kk_order_id -> stripe_checkout_session_id` + refund fields), and `line_items_raw` (via resolved `stripe_checkout_session_id` for `product_id IS NULL` check). `mode:"score"` aborts with zero writes if any source query errors or `products` is empty, and skips `runAllSensors`. Pulse reads `brain_sku_scores` fail-open: marks `score_stale = true` after `48h` and falls back to original sensor order after `7d` (`168h`). |
| Pulse ranking | Preserve `severity` (`action` → `warn` → kept `info`) first; within tier, protect-hero themes (`stock_sync`, `velocity`) sort higher score first, fix themes (`revive`, `listing_health`, `soft_profit`, `ads`, `multi_buy`, other) sort lower score ascending, unscored after scored in original order, `revive-more` pinned right after `revive`. Bell `payload` gains `{ sku_score, score_state, score_top_drag, score_stale, coefficients_version }`. |
| Cron & Job class | `brain-sku-score-nightly`, **light** (runs past 70% weekly pool), `02:00 America/New_York` (`0 6,7 * * *` with ET hour = 2 DST guard), `timeout_milliseconds := 60000`, body `{"mode":"score"}`, `__CRON_SECRET__` placeholder only. Armed in Phase 13 only after Phase 12 live proof. |

## Downstream contract (other plans read these)

- **Table & view:** `public.brain_sku_scores` (`sku`, `product_id`, `platform`, `state`, `score`, `confidence`, `delta_prev`, `delta_7d`, `subscores`, `why`, `coefficients_version`, `computed_at`) and `public.v_brain_sku_scores_heat` (`security_invoker = true`, joining `products.name` and `products.ebay_status` for one-query rendering on Plan 10's Scores tab, Plan 13's restock tie-break, and Plan 18's Advisor).
- **Platforms:** `'overall' | 'ebay' | 'site' | 'amazon' | 'tiktok'`. Plans 17, 21, and 23 extend `_shared/brainScore.ts` to pass platform inputs into `computeSkuScores()` in `_shared/brainScoreCore.ts` — no schema migration needed.
- **Extension slots in `why`:** `why.is_virtual_bundle` (Plan 13 skips virtual parents), `why.review_sentiment` (Plan 35 populates without weight change), `why.seasonal_tilt` (Plan 32), `why.cross_learn_candidate` (Plan 21).
- **Safety:** Any act or experiment reader must treat `state = 'excluded'` as a hard block for that channel.

## Grounded now (phase 1 re-checks)

- No `brain_sku_scores` table in `supabase/migrations`; prefix `20261219` is unused (latest are `20261208`–`20261210` from Plan 05).
- `products` has `id, code, name, price, weight_g, unit_cost, is_active, created_at, updated_at, primary_image_url, catalog_image_url, ebay_sku, ebay_offer_id, ebay_listing_id, ebay_status, ebay_category_id, ebay_price_cents, ebay_volume_promo_id, ebay_ad_rate_pct, ebay_do_not_list`. Known `ebay_do_not_list = true` codes: `KK-0025`, `KK-0034`, `KK-0034B`, `KK-0054`, `KK-0033`.
- `v_ebay_product_recent_sales` exposes `product_code, sold_at, kk_order_id, quantity, unit_price_cents, sold_price_cents, line_total_cents, variant_title` (no refund columns and no `stripe_checkout_session_id`). `v_ebay_order_profit` exposes `stripe_checkout_session_id, kk_order_id, ebay_net_profit_cents, finance_status`. `orders_raw` carries `stripe_checkout_session_id, kk_order_id, refund_status, refund_reason, refund_amount_cents` (bridging `kk_order_id -> line_items_raw.stripe_checkout_session_id`).
- `v_inventory_channel_sync_candidates` exposes per-variant `available_qty_nonneg` via `get_channel_sync_available_qty` (honoring `inventory_bundle_rules` virtual bundles and `inventory_reservations`) plus `ebay_current_qty` and `ebay_listing_status`. `inventory_bundle_rules` maps `bundle_variant_id` and `component_variant_id` via `product_variants (id, product_id, sku, option_value, is_active)`, and `ebay_listing_inventory_cache (product_id, created_at)` provides eBay listing cache timestamps for `new_listing_grace`.
- Node 24 runs `.ts` directly (`node scripts/brain/brain-score-selftest.mjs`); Deno CLI is not installed locally. `config.toml` has 17 `[functions.*]` entries (~100 deployed functions cap).

## Constraints & Security callouts

- **Shared files touched:** `supabase/functions/brain-ebay-pulse/index.ts`, `supabase/functions/_shared/brainPulseUtils.ts`, plus new `_shared/brainScoreCore.ts`, `_shared/brainScore.ts`, `20261219_brain_sku_scores.sql`, `scripts/brain/brain-score-selftest.mjs`, `scripts/supabase/*sku-score*`, and `docs/ops/brain-sku-score.md`. Does **not** touch `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.
- **RLS:** Both tables enable RLS, revoke `PUBLIC` and `anon`, grant `authenticated` `SELECT` only behind `COALESCE(public.is_admin(), false)`, and `service_role` `ALL`. `v_brain_sku_scores_heat` sets `security_invoker = true` and revokes `PUBLIC` and `anon`.
- **Rollout order (gated, `Auto-run-gated: on`):** schema + rolled-back SQL self-test + RLS/anon audit (10) → deploy + live `dry_run` calibration (11) → live write ×2 idempotency + Pulse rank proof (12) → schedule nightly cron (13). Workers run Phases 1–9 first, then Smojo executes Phases 10–13 strictly sequentially (`solo`) under owner standing go (2026-12-07: internal DB/Edge/cron only; zero marketplace writes, zero spend, zero email/push, zero push to `main`).

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Score KK site or Amazon before Plans 17 / 21? | No. Store `state = 'unscored'`, `score = null` until those pods ship. |
| Prorate multi-SKU order profit onto individual SKUs? | No. Single-SKU (`COUNT(DISTINCT product_code) = 1`) finance-complete orders only. |
| Allow a 0-sale dead SKU or negative-profit bleeder to score high via weight renormalization? | No. Dead-90d ceiling (`<= 40` after 14d grace) and negative-profit bleed cap (`<= 35`). |

## Parallel chats

```text
OK:   Wave 3 (A): phases 3 + 4 + 5 dispatched together by next.ps1 (core+Node test, cron files, SQL test/check/rollback)
OK:   Wave 6 (B): phases 8 + 9 dispatched together by next.ps1 (Pulse rank wire + ops runbook)
NOT:  beside plan 05 or any plan editing brain-ebay-pulse or brainPulseUtils.ts
```

## How to execute

1. Wait until `05-decision-log` Status starts with `Done` (done 2026-12-07).
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 06-skuscore"`. Smojo verifies `05` is `Done` and no shared-file plan is `Active`, sets `**Status:** Active`, `**Auto-chain:** on`, and `**Auto-run-gated:** on` across this README and indexes (`docs/plans/README.md`, `docs/plans/brain/README.md`, `docs/plans/roadmap.md`), and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/sku-score phase N` (one phase per chat; parallel Waves 3 & 6 run in separate concurrent Smojo chats and update `PHASES.md` atomically via `mark-phase.ps1`).
4. Phases 1–9 write docs, SQL, shared code, and offline Node self-tests; Phases 10–13 run sequentially (`solo`) using `scripts/supabase/brain-exec-sql.mjs`, `scripts/supabase/invoke-brain-pulse.mjs`, `supabase functions deploy`, and `schedule-brain-sku-score-cron.mjs`, recording live proofs in `EVIDENCE.md`.
5. Phase 14 sets Status `Done (YYYY-MM-DD)` and `**Auto-chain:** on` here, plus `Done (YYYY-MM-DD)` in `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`.

## Decision log note

Plan 05 is Done (2026-12-07). Any read of `brain_decisions` must filter `NOT is_test` (the views `v_brain_decisions_recent` and `v_brain_decisions_open` already do). Status values are proposed, approved, acted, reverted, inconclusive, dismissed, failed, expired. Write decisions through `_shared/brainLog.ts` (`insertDecision`), never directly.


## Phase 1 findings (2026-12-07)

- **Gate:** `05-decision-log` Status = `Done (2026-12-07 ...)`. This README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md` all show 06 `Active`; `**Auto-chain:** on` and `**Auto-run-gated:** on` preserved.
- **Migration prefix:** `20261219` is free (no `supabase/migrations/20261219*`; latest brain files are `20261208`-`20261210`). No `brain_sku_scores` table exists.
- **Function count:** `supabase/config.toml` has **17** `[functions.*]` entries. This plan adds none.
- **products** (README "Grounded now" list re-used): `id, code, name, price, weight_g, unit_cost, is_active, created_at, updated_at, primary_image_url, catalog_image_url, ebay_sku, ebay_offer_id, ebay_listing_id, ebay_status, ebay_category_id, ebay_price_cents, ebay_volume_promo_id, ebay_ad_rate_pct, ebay_do_not_list` (`ebay_do_not_list` from `20260913_ebay_do_not_list.sql`; fail closed on `true`/`null`).
- **product_variants** (seen in `20260930_...virtual_bundle_channel_qty.sql` + `20260718_product_variants_phase1_schema.sql`): `id, product_id, sku, option_value, stock, is_active`.
- **product_gallery_images:** `id, product_id, url, position, is_active`. Count active rows the same way as `v_ebay_listing_workspace`: `COUNT(*) FILTER (WHERE is_active)` (relist view uses `COALESCE(is_active, true)`).
- **ebay_listing_inventory_cache** (`20260906_inventory_phase7d_ebay_cache.sql`): `id, product_id (NOT NULL FK products), variant_id, ebay_item_id, ebay_sku, listing_status, current_qty, quantity_sold, available_qty, listing_url, last_synced_at, raw_status, raw_payload_json, created_at, updated_at`; unique `(product_id, ebay_sku)`. `new_listing_grace` age = `GREATEST(products.created_at, MIN(cache.created_at))`, falling back to `products.created_at`.
- **inventory_bundle_rules** (`20260920_inventory_phase10a_bundle_preview.sql`): `id, bundle_variant_id, component_variant_id, component_qty numeric(12,4) > 0, rule_type ('virtual_bundle' | 'separate_stocked'), is_active, notes, created_by, created_at, updated_at`; unique `(bundle_variant_id, component_variant_id)`. Live virtual parents gated by `is_bundle_live_deduction_enabled(bundle_variant_id)`.
- **v_ebay_product_recent_sales** (`20260512`): `product_code (= line_items_raw.product_id), sold_at (orders_raw.order_date), kk_order_id, quantity, unit_price_cents, sold_price_cents, line_total_cents, variant_title, source`. Filters `li.product_id IS NOT NULL` (so unmapped lines are hidden; detect them via `line_items_raw`), and has **no** refund columns and no `stripe_checkout_session_id`.
- **v_ebay_order_profit** (`20260822_update_order_summary_landed_cpi.sql`): `stripe_checkout_session_id, kk_order_id, ..., ebay_net_profit_cents, finance_status`. `finance_status` values: `complete`, `estimated` (<1h), `estimated_no_ad_fee` (>=1h, no ad charge = organic), `partial`, `pending_finances`, `missing`. **Settled = `complete` + `estimated_no_ad_fee`.**
- **orders_raw** refund + bridge: `stripe_checkout_session_id, kk_order_id, order_date, refund_status, refund_reason, refund_amount_cents`. Cancel rule (as in `v_order_financials`): `refund_status = 'full' AND COALESCE(refund_reason, 'cancelled_before_ship') = 'cancelled_before_ship'` = cancelled before ship (exclude). Post-ship refunds (`returned`, `refunded_kept_item`, other) net `refund_amount_cents`. Bridge `kk_order_id -> stripe_checkout_session_id -> line_items_raw`.
- **v_inventory_channel_sync_candidates** (`20260930`): per variant `variant_id, product_id, product_label, internal_sku, on_hand_qty, reserved_qty, available_qty_nonneg (GREATEST(get_channel_sync_available_qty(pv.id),0)), available_qty, kk_current_qty, kk_target_qty, ebay_local_status, ebay_cache_item_id, ebay_cache_sku, ebay_current_qty, ebay_available_qty, ebay_cache_status, ebay_cache_synced_at, ebay_listing_status, amazon_*, product_active_variant_count, is_active, kk_sync_action, ebay_sync_action, amazon_sync_action`.
- **Single-SKU rule:** an order counts for profit only when `COUNT(DISTINCT product_code) = 1` per `kk_order_id` (multi-qty / multi-variant of one SKU OK) **and** it has zero `line_items_raw.product_id IS NULL` lines, settled status, not cancelled before ship.
- **Decision log contract:** `brainLogCore.validateDecisionInsert` only accepts new rows at `proposed` or `approved`; `LEGAL_MOVES.approved = [acted, failed, inconclusive]`. So sku-score uses `insertDecision(status:'approved', is_test:false)` (returns `{ id, created }`) then `transitionDecision(... 'acted')` only while still `approved`. `brain_decisions.is_test boolean NOT NULL DEFAULT false`; `v_brain_decisions_recent` / `_open` filter `NOT is_test`, and every reader must too.
- **Pulse wiring today:** `brain-ebay-pulse/index.ts` `Mode = "preview" | "send" | "store"`, `dry_run` flag, and always calls `runAllSensors` before the mode branch. Phase 7 must add `mode:"score"` as an early exit **before** `runAllSensors`.
- **CTR / conversion:** unwired. No eBay CTR/impressions table exists (`impressions` in `20260111_add_engagement_tracking.sql` is social-post engagement, not eBay listings). Keep `why.ctr = "unwired"`, `why.conv = "unwired"`.
