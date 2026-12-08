# KK Brain SKU score — prompts

**Every** PHASES row has a paste-ready block. Chat slug: `Do KK brain/sku-score phase N`.

Hard rules across all phases (1–14): never call eBay, Amazon, TikTok, or social APIs; never spend money; never send email/push to customers; never commit or push to `main`; never print secrets; never run `supabase db push` (MCP-applied migration timestamps differ from local filenames); never require `deno` (Node 24 runs `.ts` directly, and never use `node:*` imports under `supabase/functions/`).

Phases 1–9 never apply SQL, deploy functions, or schedule crons. Phases 10–13 are **GATED** with `**Auto-run-gated:** on` (owner standing go 2026-12-07 — internal DB/Edge/cron only; Smojo executes them sequentially via local CLI + `scripts/supabase/brain-exec-sql.mjs` + `scripts/supabase/invoke-brain-pulse.mjs`, and marks the phase `Blocked (<reason>)` via `mark-phase.ps1` without `-Chain` if any check fails). The nightly job is **light**.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/sku-score phase 1. SOLO.

Read: docs/plans/brain/06-sku-score/README.md and PHASES phase 1; docs/plans/brain/05-decision-log/README.md Status and Downstream contract; docs/plans/brain/01-foundation/SKU-SCORE.md, DO-NOT-LIST.md, PROFIT-SOT.md; supabase/migrations/20260512_ebay_product_recent_sales_view.sql; supabase/migrations/20260512_ebay_listing_workspace_view.sql; supabase/migrations/20260822_update_order_summary_landed_cpi.sql (v_ebay_order_profit + orders_raw refund fields); supabase/migrations/20260930_inventory_phase10ac_virtual_bundle_channel_qty.sql; supabase/functions/_shared/brainLogCore.ts; supabase/functions/_shared/brainLog.ts; supabase/functions/brain-ebay-pulse/index.ts; supabase/config.toml.

Do: Confirm 05-decision-log Status starts with Done (if not, leave phase 1 Not started and stop). Confirm migration prefix 20261219 is free. Append "Phase 1 findings" to 06-sku-score/README.md naming exact verified columns (products, product_variants, product_gallery_images, ebay_listing_inventory_cache, v_ebay_product_recent_sales, v_ebay_order_profit, orders_raw refund + session bridge columns, v_inventory_channel_sync_candidates, inventory_bundle_rules), the single-SKU rule (COUNT(DISTINCT product_code) = 1), the NOT is_test + `insertDecision(status:'approved') -> transitionDecision('acted')` contract in brainLogCore.ts/brainLog.ts, CTR unwired status, and config.toml function count. Ensure 06-sku-score/README.md, docs/plans/README.md, docs/plans/brain/README.md, and docs/plans/roadmap.md all have Status `Active` (preserving `**Auto-chain:** on` and `**Auto-run-gated:** on`).

Exit when: Phase 1 findings are in README and indexes are Active iff 05 is Done.
Do not: invent columns or a CTR table; add a function; apply SQL; call eBay.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/06-sku-score -Phase 1 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 2 - Score schema, invariants & heat view

```text
Do KK brain/sku-score phase 2. SOLO.

Read: 06-sku-score/README.md Decisions / Locked + Downstream contract; PHASES phase 2; supabase/migrations/20261117_brain_act_log.sql; supabase/migrations/20261208_brain_decisions.sql.

Do: Write supabase/migrations/20261219_brain_sku_scores.sql (header marked NOT APPLIED, idempotent IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS):
1. brain_sku_scores: id uuid PK, sku text not null, product_id uuid references public.products(id) on delete set null, platform text not null check (platform in ('overall','ebay','site','amazon','tiktok')), state text not null check (state in ('scored','excluded','unscored','insufficient_data')), score numeric(5,2) null check (score is null or (score >= 0 and score <= 100)), confidence text not null default 'none' check (confidence in ('high','medium','low','none')), delta_prev numeric(5,2) null, delta_7d numeric(5,2) null, subscores jsonb not null default '{}'::jsonb, why jsonb not null default '{}'::jsonb, coefficients_version text not null, computed_at timestamptz not null default now(), unique (sku, platform), check ((state = 'scored' and score is not null) or (state <> 'scored' and score is null)), indexes on (platform, score asc nulls last) and (product_id).
2. brain_sku_score_history: id uuid PK, score_date date not null, sku text not null, platform text not null check (platform in ('overall','ebay','site','amazon','tiktok')), state text not null check (state in ('scored','excluded','unscored','insufficient_data')), score numeric(5,2) null check (score is null or (score >= 0 and score <= 100)), confidence text not null default 'none' check (confidence in ('high','medium','low','none')), subscores jsonb not null default '{}'::jsonb, why jsonb not null default '{}'::jsonb, coefficients_version text not null, computed_at timestamptz not null default now(), unique (sku, platform, score_date), check ((state = 'scored' and score is not null) or (state <> 'scored' and score is null)), index on (sku, platform, score_date desc).
3. View public.v_brain_sku_scores_heat WITH (security_invoker = true): one row per sku joining public.products (name AS product_name, ebay_status) and pivoting overall, ebay, site, amazon (score, state, confidence, delta_7d, top_drag from why->>'top_drag', excluded_reason from why->>'excluded', is_virtual_bundle boolean, coefficients_version, computed_at).
4. RLS on both tables copied from 20261117_brain_act_log.sql (admin SELECT via COALESCE(public.is_admin(), false), service_role ALL, REVOKE ALL FROM PUBLIC, anon; authenticated SELECT only; view revokes PUBLIC, anon and grants SELECT to authenticated, service_role).

Exit when: migration file exists with NOT APPLIED header and all checks/grants.
Do not: apply the migration; edit brain-ebay-pulse.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/06-sku-score -Phase 2 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 3 - Pure score + rank core & Node self-test

```text
Do KK brain/sku-score phase 3. (Wave 3 parallel A — edit ONLY core + selftest; never touch cron/SQL files or another PHASES row.)

Read: 06-sku-score/README.md Decisions / Locked; PHASES phase 3; docs/plans/brain/01-foundation/SKU-SCORE.md; supabase/migrations/20261219_brain_sku_scores.sql.

Do: Write supabase/functions/_shared/brainScoreCore.ts (erasable TS only — no enum, no namespace, no parameter properties, zero node:* / Deno / esm.sh / network imports so BOTH Node 24 and Deno Edge bundler execute it cleanly) and scripts/brain/brain-score-selftest.mjs:
- Export COEFFICIENTS_VERSION = "2026-12-v1", weights { profit: 40, velocity: 25, listing: 15, stock: 15, cross: 5 }.
- Missing subscores remain null in subscores (never 0); renormalize over present weights.
- Profit (40): single-SKU (distinct product_code = 1, zero unmapped lines) settled (`finance_status` in `'complete'` or `'estimated_no_ad_fee'`, matching `v_order_summary_plus` and Plan 07 so organic 0%-ad sales count!) non-cancel 90d orders, net of post-ship refund_amount_cents; smooth ~$2 (200c) curve + trailing contribution context, shrunk by n/(n+3) toward 50. Negative-profit bleed cap: >=2 settled single-SKU orders averaging <0c caps channel score at <=35 (why.flags.negative_profit_bleed = true).
- Velocity (25): max(units_30d, units_90d / 3), excluding full cancelled_before_ship orders.
- Listing (15): gallery image count (0 / 1-2 / 3+), title length (<8 / 8-34 / 35+), category+price+offer/listing link readiness, volume promo; why.ctr = "unwired", why.conv = "unwired".
- Stock (15): variant-aggregated sellable vs physical drain (`direct_units + virtual_bundle_pull_units` grouped per `(bundle_variant_id, component_product_id)` first so multi-variant bundles like KK-0016B never multiply component pull; 0 sellable on active listing = 0; ebay_current_qty > sellable oversell penalty; <7d cover risk; 0 90d physical drain + positive stock = neutral 50 idle_stock, never 100; why.is_virtual_bundle + why.bundle_pull_units_30d).
- Guardrails: 90d post-ship return drag (up to -15 pts when >=2 refunded orders); dead-90d ceiling (<=40 when units_90d = 0 and eBay listing age >=14d outside new_listing_grace using `ebayListingCreatedAt`, i.e. `GREATEST(products.created_at, earliest cache created_at)`, so 0-sale dust-collectors never outscore active sellers while older site SKUs newly listed on eBay still receive 14d launch grace).
- Channel states & overall: ebay_do_not_list !== false -> ebay state='excluded', score=null, why.excluded. Inactive/unlisted -> 'insufficient_data', score=null. Unwired site/amazon -> 'unscored', score=null. overall aggregates non-excluded scored channels (mirrors ebay today; cross weight 5 + why.cross_learn_candidate at >=20pt gap activate automatically when >=2 channels are scored). Compute delta_prev, delta_7d, top_drag, top_positive, and reserve why.review_sentiment / why.seasonal_tilt.
- Export rankPulseItemsByScore(items, scoreMap, opts): preserve severity tier (action -> warn -> kept info) first; within tier, protect-hero themes (stock_sync, velocity) sort higher score first, fix themes (revive, listing_health, soft_profit, ads, multi_buy, other) sort lower score ascending, unscored after scored in original order, revive-more pinned right after revive, fallback to original order when staleFallback is true.
- Self-test asserts golden fixtures for every case above and exits 0 under `node scripts/brain/brain-score-selftest.mjs`.

Exit when: `node scripts/brain/brain-score-selftest.mjs` exits 0.
Do not: import node:* / Deno / esm.sh in brainScoreCore.ts; deploy; edit PHASES.md manually; call any API.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/06-sku-score -Phase 3 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 4 - Nightly cron SQL & scheduler script

```text
Do KK brain/sku-score phase 4. (Wave 3 parallel A — edit ONLY cron SQL + scheduler; never touch core or another PHASES row.)

Read: scripts/supabase/brain-notifications-cron.sql; scripts/supabase/schedule-brain-notifications-cron.mjs; 06-sku-score/README.md Cron lock; PHASES phase 4.

Do: Write scripts/supabase/brain-sku-score-cron.sql for job brain-sku-score-nightly at 02:00 America/New_York (`0 6,7 * * *` with `WHERE extract(hour FROM (now() AT TIME ZONE 'America/New_York')) = 2`), `timeout_milliseconds := 60000`, body `{"mode":"score"}`::jsonb, header x-cron-secret `__CRON_SECRET__` placeholder only, unschedule-and-recreate idempotently, commented as light class. Write scripts/supabase/schedule-brain-sku-score-cron.mjs matching schedule-brain-notifications-cron.mjs (`--print` redacts secret, `$$` guard, temp file cleanup). Run `node scripts/supabase/schedule-brain-sku-score-cron.mjs --print`.

Exit when: both files exist, contain no real secret, and `--print` exits 0.
Do not: run without `--print`; apply to live; edit PHASES.md manually; print secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/06-sku-score -Phase 4 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 5 - SQL self-test, drift checks & rollback

```text
Do KK brain/sku-score phase 5. (Wave 3 parallel A — edit ONLY the 3 SQL files; never touch core/cron or another PHASES row.)

Read: supabase/migrations/20261219_brain_sku_scores.sql; 06-sku-score/README.md; PHASES phase 5.

Do: Write three files in scripts/supabase/:
1. brain-sku-score-selftest.sql: one DO block inserting synthetic `__selftest__` rows, asserting score <0 and >100 fail check, asserting excluded+numeric score and scored+null score fail state check, asserting same-day (sku, platform, score_date) upsert adds 0 duplicate history rows, asserting v_brain_sku_scores_heat exposes expected columns, asserting anon has no SELECT privilege on tables or view, then ending with `RAISE EXCEPTION 'brain_sku_score_selftest_passed'` so all writes roll back.
2. brain-sku-score-check.sql (SELECT-only): counts by (platform, state, confidence); count of ebay_do_not_list != false products with non-null ebay score; duplicate (sku, platform, score_date) count; max computed_at age hours; non-test brain_decisions rows where actor = 'sku-score'; top 5 and bottom 5 scored SKUs.
3. brain-sku-score-rollback.sql: unschedules brain-sku-score-nightly if present, drops v_brain_sku_scores_heat, brain_sku_score_history, and brain_sku_scores in reverse order.

Exit when: all three files exist, check file is SELECT-only, self-test ends with rollback exception.
Do not: run against live DB; apply migrations; edit PHASES.md manually.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/06-sku-score -Phase 5 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 6 - First-party DB loader & writer

```text
Do KK brain/sku-score phase 6. SOLO.

Read: 06-sku-score/README.md; PHASES phase 6; supabase/migrations/20261219_brain_sku_scores.sql; supabase/functions/_shared/brainScoreCore.ts; supabase/functions/_shared/brainLog.ts; supabase/functions/_shared/brainPulseUtils.ts (easternDateKey).

Do: Write supabase/functions/_shared/brainScore.ts importing `./brainScoreCore.ts`, `./brainLog.ts`, and `import type { SupabaseClient }` only (explicit `.ts` extensions; zero `node:*` or runtime `esm.sh` imports anywhere under supabase/functions/ so Node 24 imports it cleanly too; do not modify `brainLog.ts`):
- Load first-party tables/views only: products, product_variants (`id, product_id, sku, option_value, is_active`), product_gallery_images, ebay_listing_inventory_cache (`product_id, created_at` for `GREATEST(products.created_at, MIN(cache.created_at))` 14d launch grace), v_inventory_channel_sync_candidates, inventory_bundle_rules (for virtual parent flags + component demand pull-through, aggregated per `(bundle_variant_id, component_product_id)` first — matching `variant_title` to `product_variants.option_value`/`sku` when possible, else averaging across distinct `bundle_variant_id`s — never summing raw variant rows across a multi-variant bundle), deterministically ordered paginated `.range()` reads on 90d v_ebay_product_recent_sales (`sold_at DESC, kk_order_id ASC, product_code ASC, variant_title ASC`) so >1k rows never truncate or drift across pages, and 150-ID chunked `.in()` reads on v_ebay_order_profit (settled = `'complete'` or `'estimated_no_ad_fee'`, deduped by kk_order_id), orders_raw (`stripe_checkout_session_id, kk_order_id, refund_status, refund_reason, refund_amount_cents` — bridging `kk_order_id -> stripe_checkout_session_id`), and line_items_raw (`product_id IS NULL` check via resolved `stripe_checkout_session_id` so orders with a hidden unmapped 2nd item never count as single-SKU), plus current brain_sku_scores and <=7d brain_sku_score_history for delta_prev / delta_7d.
- Single-SKU order check uses COUNT(DISTINCT product_code) = 1 per kk_order_id.
- Fail-safe abort guard: if any required source query errors or products returns 0 rows, return `{ ok: false, error: ... }` and write nothing.
- dry_run: write nothing; return summary counts by (platform, state), distribution (min, p25, median, p75, max), top 5, bottom 5, and excluded SKUs.
- Real run: upsert brain_sku_scores on (sku, platform); upsert brain_sku_score_history on (sku, platform, score_date) for overall + ebay ONLY when `state IN ('scored', 'excluded')` (skipping unscored placeholders and `insufficient_data` unlisted/inactive rows); delete orphan brain_sku_scores rows for deleted product codes; log one summary decision via `insertDecision` (`actor: 'sku-score'`, `lever: 'score'`, `status: 'approved'`, `usage_class: 'light'`, `dedupe_key: 'sku-score:' + scoreDate`, `is_test: false`) then `transitionDecision` to `'acted'` when newly created or still `'approved'` (no-op if already `'acted'`), failing open (`decision_error` in JSON) if decision logging fails.
- Export `loadSkuScoresForPulse(service, now)` reading overall rows, computing age hours (`>48h` staleWarn, `>168h` staleFallback), failing open to empty map on error.

Exit when: brainScore.ts exists with product_variants mapping, cache grace, per-variant bundle rollup, 2-hop line_items_raw check, `import type`-only esm.sh, abort guard, `approved -> acted` summary log, fail-open Pulse loader, zero `node:*` imports, and `node scripts/brain/brain-score-selftest.mjs` exits 0 (and verify `brainScore.ts` parses cleanly in Node 24 via `node --input-type=module -e "import('./supabase/functions/_shared/brainScore.ts')"`).
Do not: edit brainLog.ts; pass `status: 'acted'` to `insertDecision`; import `node:*` or runtime `esm.sh`; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/06-sku-score -Phase 6 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 7 - Wire `mode:"score"` on Pulse (solo)

```text
Do KK brain/sku-score phase 7. SOLO.

Read: 06-sku-score/README.md; PHASES phase 7; supabase/functions/brain-ebay-pulse/index.ts; supabase/functions/_shared/brainScore.ts.

Do: In supabase/functions/brain-ebay-pulse/index.ts, add `"score"` to Mode (same CRON_SECRET or admin JWT auth; comment as light class). Handle `if (mode === "score")` BEFORE `runAllSensors` so nightly scoring never runs sensors or fails on sensor errors. Pass `dry_run` through and return HTTP 500 if `runSkuScoreJob` aborted on a read error, else 200 JSON. Do not modify store, preview, or send paths yet.

Exit when: mode:"score" runs before runAllSensors, honors dry_run, zero `node:*` imports, and `node scripts/brain/brain-score-selftest.mjs` exits 0.
Do not: deploy; send email; edit store/preview ranking yet (phase 8).

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/06-sku-score -Phase 7 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 8 - Wire Pulse ranking & bell score metadata

```text
Do KK brain/sku-score phase 8. (Wave 6 parallel B — edit ONLY brainPulseUtils.ts + brain-ebay-pulse/index.ts; never touch README.md or another PHASES row.)

Read: 06-sku-score/README.md Pulse ranking lock; PHASES phase 8; supabase/functions/brain-ebay-pulse/index.ts; supabase/functions/_shared/brainPulseUtils.ts; supabase/functions/_shared/brainScoreCore.ts; supabase/functions/_shared/brainScore.ts.

Do: Load `loadSkuScoresForPulse(service)` (fail-open) in brain-ebay-pulse/index.ts for store/preview/send, rank items with `rankPulseItemsByScore` before building PulsePackage / bell rows, pass optional score context into `buildNotificationRows` (keeping 2-arg calls valid) so SKU bell rows include `{ sku_score, score_state, score_top_drag, score_stale, coefficients_version }` inside `payload` while preserving `payload.item_id`, and include `score_ranking` (`status`, `scored_items`, `stale`, `age_hours`) in store and preview JSON responses. Preserve every Plan 03 and Plan 05 behavior (`decision_id`, `ignoreDuplicates`, `brain_expire_open_decisions`).

Exit when: unscored items are never dropped, missing/stale score table degrades cleanly, `brainPulseSensors.ts` is untouched, zero `node:*` imports, and `node scripts/brain/brain-score-selftest.mjs` exits 0.
Do not: edit brainPulseSensors.ts, js/shared/adminNav.js, or 06-sku-score/README.md; edit PHASES.md manually; deploy; send email.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/06-sku-score -Phase 8 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 9 - Ops runbook

```text
Do KK brain/sku-score phase 9. (Wave 6 parallel B — edit ONLY docs/ops/brain-sku-score.md and add the link in 06-sku-score/README.md; never touch Edge code or another PHASES row.)

Read: 06-sku-score/README.md and PHASES phase 9; supabase/functions/_shared/brainScoreCore.ts; scripts/supabase/brain-sku-score-cron.sql; scripts/supabase/brain-sku-score-check.sql.

Do: Write docs/ops/brain-sku-score.md and add its link to 06-sku-score/README.md. Cover: subscore weights & COEFFICIENTS_VERSION governance, settled `complete` + `estimated_no_ad_fee` rule, shrinkage + negative-profit bleed (<=35) + dead-90d (<=40) + 14d grace + returns drag, state/score DB invariants, do-not-list & future site-coin behavior, theme-aware Pulse ranking + 48h/7d staleness rules, light usage class (keeps running past 70% weekly pool), how to run Node/SQL self-tests (`brain-score-selftest.mjs`, `brain-exec-sql.mjs`), drift check, and rollback SQL, and extension hooks for Plans 10, 13, 17, 21, 23, 26, 32, 35.

Exit when: docs/ops/brain-sku-score.md exists and is linked from 06-sku-score/README.md.
Do not: change weights; apply SQL; deploy; edit PHASES.md manually.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/06-sku-score -Phase 9 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 10 - Apply schema + SQL self-test (GATED — Auto-run-gated: on)

```text
Do KK brain/sku-score phase 10. SOLO (Auto-run-gated: on — owner standing go 2026-12-07).

Read: docs/plans/brain/06-sku-score/PHASES.md phase 10; supabase/migrations/20261219_brain_sku_scores.sql; scripts/supabase/brain-sku-score-selftest.sql.

Do:
1. Verify PHASES rows 8 and 9 are Done.
2. Apply the migration via:
   `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20261219_brain_sku_scores.sql`
   (NEVER run `supabase db push`.)
3. Run the rolled-back SQL self-test:
   `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sku-score-selftest.sql --expect-error brain_sku_score_selftest_passed`
   Require `PASS: ... brain_sku_score_selftest_passed`.
4. Run full RLS, `security_invoker`, non-admin zero-row JWT test, and live HTTP `anon` probe:
   `node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_sku_scores,brain_sku_score_history --views v_brain_sku_scores_heat`
   Require `RLS_AUDIT_PASSED`.
5. Create/update `docs/plans/brain/06-sku-score/EVIDENCE.md` recording the exact commands and verified outputs for Phase 10.

Exit when: migration applied, self-test rolled back with `brain_sku_score_selftest_passed`, `RLS_AUDIT_PASSED`, and Phase 10 section written to EVIDENCE.md.
Do not: run `supabase db push`; deploy functions; schedule cron; call marketplaces; print secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/06-sku-score -Phase 10 -Status Done -Chain` from the repo root (or if any step fails, mark `-Status "Blocked (<reason>)"` without `-Chain` and stop). Then stop.
```

## Phase 11 - Deploy Pulse + live `dry_run` calibration (GATED — Auto-run-gated: on)

```text
Do KK brain/sku-score phase 11. SOLO (Auto-run-gated: on — owner standing go 2026-12-07).

Read: docs/plans/brain/06-sku-score/PHASES.md phase 11; docs/plans/brain/06-sku-score/EVIDENCE.md; supabase/config.toml.

Do:
1. Verify PHASES row 10 is Done.
2. Record pre-deploy `brain-ebay-pulse` active version via `supabase functions list --project-ref yxdzvzscufkvewecvagq` (and `git rev-parse HEAD`) for 1-step rollback reference in EVIDENCE.md. NEVER run `supabase functions download` inside the repo root (it can overwrite local edits).
3. Verify `supabase/config.toml` still has the exact same `[functions.*]` count (no new function added).
4. Deploy `brain-ebay-pulse`:
   `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`
   Confirm new active version via `supabase functions list --project-ref yxdzvzscufkvewecvagq`.
5. Verify unauthenticated POST returns HTTP 401:
   `node scripts/supabase/invoke-brain-pulse.mjs --unauth-check`
6. Invoke live calibration `dry_run`:
   `node scripts/supabase/invoke-brain-pulse.mjs --mode score --dry-run`
7. Confirm 0 live rows written:
   `node scripts/supabase/brain-exec-sql.mjs --query "SELECT (SELECT count(*)::int FROM public.brain_sku_scores) AS scores_n, (SELECT count(*)::int FROM public.brain_sku_score_history) AS history_n, (SELECT count(*)::int FROM public.brain_decisions WHERE actor = 'sku-score') AS decisions_n"`
8. Record distribution (`min/p25/median/p75/max`), top 5, bottom 5, virtual bundles, refunded orders, and excluded `ebay_do_not_list` SKUs in `EVIDENCE.md`. Only if live output exposes a real coefficient distortion (e.g. dead 0-sale SKU outscoring active sellers or excluded SKU scored), fix `brainScoreCore.ts`, bump `COEFFICIENTS_VERSION`, re-run `node scripts/brain/brain-score-selftest.mjs`, redeploy `brain-ebay-pulse`, re-run `--mode score --dry-run`, and record before/after table in `README.md`, `EVIDENCE.md`, and `docs/ops/brain-sku-score.md`.

Exit when: 401 holds, function count unchanged, dry_run wrote 0 rows, and live calibration table is recorded in EVIDENCE.md.
Do not: run `supabase functions download` in repo root; schedule cron before Phase 12; invent numbers; call eBay; print secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/06-sku-score -Phase 11 -Status Done -Chain` from the repo root (or if any step fails, mark `-Status "Blocked (<reason>)"` without `-Chain` and stop). Then stop.
```

## Phase 12 - Live score write ×2 & Pulse rank proof (GATED — Auto-run-gated: on)

```text
Do KK brain/sku-score phase 12. SOLO (Auto-run-gated: on — owner standing go 2026-12-07).

Read: docs/plans/brain/06-sku-score/PHASES.md phase 12; docs/plans/brain/06-sku-score/EVIDENCE.md; scripts/supabase/brain-sku-score-check.sql.

Do:
1. Verify PHASES row 11 is Done.
2. Run live score write TWICE on the same ET date:
   `node scripts/supabase/invoke-brain-pulse.mjs --mode score`
   `node scripts/supabase/invoke-brain-pulse.mjs --mode score`
3. Run drift checks:
   `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sku-score-check.sql --split`
   `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-decisions-check.sql --split`
4. Run live Pulse ranking dry-run:
   `node scripts/supabase/invoke-brain-pulse.mjs --mode store --dry-run`
5. Record all 5 proofs in `docs/plans/brain/06-sku-score/EVIDENCE.md`:
   (1) `brain_sku_scores` & `brain_sku_score_history` counts;
   (2) second run added 0 duplicate history rows and 0 duplicate `brain_decisions` rows (`actor = 'sku-score'`, `status = 'acted'`, `NOT is_test`);
   (3) all `ebay_do_not_list` SKUs (`KK-0025`, `KK-0034`, `KK-0034B`, `KK-0054`, `KK-0033`) have `state = 'excluded'` and `score IS NULL`;
   (4) `brain-sku-score-check.sql` and `brain-decisions-check.sql` returned 0 drift violations;
   (5) `mode:"store", dry_run:true` keeps `action` above `warn`, populates `payload.sku_score`, drops 0 unscored items, and writes 0 bell rows.

Exit when: all 5 live proofs sit in EVIDENCE.md with zero drift violations.
Do not: write one decision per SKU; write to marketplaces; send email; schedule cron before Phase 13; print secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/06-sku-score -Phase 12 -Status Done -Chain` from the repo root (or if any step fails, mark `-Status "Blocked (<reason>)"` without `-Chain` and stop). Then stop.
```

## Phase 13 - Schedule nightly cron (GATED — Auto-run-gated: on)

```text
Do KK brain/sku-score phase 13. SOLO (Auto-run-gated: on — owner standing go 2026-12-07).

Read: docs/plans/brain/06-sku-score/PHASES.md phase 13; docs/plans/brain/06-sku-score/EVIDENCE.md; scripts/supabase/schedule-brain-sku-score-cron.mjs.

Do:
1. Verify PHASES row 12 is Done.
2. Print redacted cron SQL first:
   `node scripts/supabase/schedule-brain-sku-score-cron.mjs --print`
   Confirm secret is redacted (`<CRON_SECRET>` / `__CRON_SECRET__`).
3. Apply nightly cron:
   `node scripts/supabase/schedule-brain-sku-score-cron.mjs`
4. Verify `cron.job` row exists and is active:
   `node scripts/supabase/brain-exec-sql.mjs --query "SELECT jobid, jobname, schedule, active FROM cron.job WHERE jobname = 'brain-sku-score-nightly'"`
5. Append verified `cron.job` output (`jobid`, `jobname`, `schedule`, `active: true`) to `docs/plans/brain/06-sku-score/EVIDENCE.md`.

Exit when: cron.job row exists and is active, recorded in EVIDENCE.md, no secret printed.
Do not: print CRON_SECRET; invoke marketplaces.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/06-sku-score -Phase 13 -Status Done -Chain` from the repo root (or if any step fails, mark `-Status "Blocked (<reason>)"` without `-Chain` and stop). Then stop.
```

## Phase 14 - Indexes + plan close (solo)

```text
Do KK brain/sku-score phase 14. SOLO.

Read: 06-sku-score/README.md, PHASES.md, EVIDENCE.md, docs/ops/brain-sku-score.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1–13 are Done, EVIDENCE.md has all gated proofs (10–13), and docs/ops/brain-sku-score.md matches live COEFFICIENTS_VERSION. Set Status `Done (YYYY-MM-DD)` and `**Auto-chain:** off` on 06-sku-score/README.md, and set Status `Done (YYYY-MM-DD)` on docs/plans/README.md, docs/plans/brain/README.md, and docs/plans/roadmap.md.

Exit when: all four Status fields are Done (date), Auto-chain is off, and EVIDENCE.md is complete.
Do not: close with any open gated proof or missing cron row; start plan 07 code; push to main.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/06-sku-score -Phase 14 -Status Done -Chain` from the repo root (next.ps1 should report `[brain/sku-score] all phases Done.`) and summarize the completed plan for Justin. Then stop.
```
