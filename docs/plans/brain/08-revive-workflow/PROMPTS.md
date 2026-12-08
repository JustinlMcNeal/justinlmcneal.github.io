# KK Brain revive workflow — prompts

**Every** PHASES row has a paste-ready block. Chat slug: `Do KK brain/revive-workflow phase N`.

Hard rules across all phases (1–11): never call eBay, Amazon, TikTok, or social APIs; never call `ebay-manage-listing` or any end/withdraw/delete action; never spend money; never send email/push to customers; never commit or push to `main`; never print secrets or select buyer/reviewer PII; never run `supabase db push` (MCP-applied migration timestamps differ from local filenames); never require `deno` (Node 24 runs `.ts` directly, and never use `node:*` imports under `supabase/functions/`). The machine is **light**.

Phases 1–7 never apply SQL, deploy functions, or schedule crons. Phases 8–10 are **GATED** with `**Auto-run-gated:** on` (owner standing go 2026-12-07 — internal DB/Edge only; Smojo executes them sequentially via local CLI + `scripts/supabase/brain-exec-sql.mjs` + `scripts/supabase/invoke-brain-pulse.mjs`, and marks the phase `Blocked (<reason>)` via `mark-phase.ps1` without `-Chain` if any check fails).

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/revive-workflow phase 1. SOLO.

Read: docs/plans/brain/08-revive-workflow/README.md and PHASES phase 1; docs/plans/brain/07-learning-loop/README.md Status; supabase/migrations/20261220_brain_experiments.sql; supabase/migrations/20261209_brain_decisions_triggers.sql; _shared/brainExperimentCore.ts (`windowFor`, `canonicalLever`), _shared/brainExperiment.ts, _shared/brainLogCore.ts; supabase/functions/brain-ebay-pulse/index.ts (mode evaluate); supabase/functions/_shared/brainPulseSensors.ts (sensorRevive — do not edit); supabase/migrations/20260226_create_reviews.sql; inventory_bundle_rules / 20260920_inventory_phase10a_bundle_preview.sql (`rule_type`); 20260906_inventory_phase7d_ebay_cache.sql (`ebay_listing_inventory_cache.created_at`); docs/plans/brain/06-sku-score/README.md (`ebayListingCreatedAt` GREATEST rule).

Do: Append "## Phase 1 findings" to README.md: confirm 07 Status is Done; verify Plan 07 revive columns + experiment-cancel unlock trigger in `20261220_brain_experiments.sql`; note Plan 05 bell→decision dismiss path in `20261209_brain_decisions_triggers.sql` (separate from Plan 07 experiment cancel); verify `windowFor` + `canonicalLever('images') → 'image'`; note `reviews.product_id` is TEXT product code; confirm `inventory_bundle_rules.rule_type = 'virtual_bundle'`; confirm GREATEST listing-age inputs exist; note whether `site_only_backorder` exists; confirm migration prefix `20261221` is unused. Mark this README, docs/plans/README.md, docs/plans/brain/README.md, and docs/plans/roadmap.md Active ONLY if 07 Status starts with Done (otherwise leave phase 1 Not started). Preserve `**Auto-chain:** on` and `**Auto-run-gated:** on`.

Exit when: findings are in README.md; phase 1 is Done only if 07 is Done, columns exist, and all four indexes are Active.
Do not: add a table; edit sensorRevive; apply SQL; deploy; call eBay.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/08-revive-workflow -Phase 1 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 2 - Revive board view migration (solo)

```text
Do KK brain/revive-workflow phase 2. SOLO.

Read: plan README Decisions / Locked; PHASES phase 2; supabase/migrations/20261220_brain_experiments.sql; supabase/migrations/20261208_brain_decisions.sql (security_invoker view grants pattern).

Do: Write supabase/migrations/20261221_brain_revive_board.sql (header: NOT APPLIED; view only — zero CREATE TABLE or ALTER TABLE). Create `public.v_brain_revive_board` WITH (`security_invoker = true`) over non-test `brain_experiments` rows (`NOT is_test AND (revive_step IS NOT NULL OR relaunch_week IS NOT NULL OR next_action IN ('propose_end','ping_justin','keep_watching','continue'))`) joined to `products` (`name, ebay_status, ebay_do_not_list`), using `DISTINCT ON (sku, platform)` ordered by `COALESCE(policy_flags->>'revive_cycle_key', '0000-00-00') DESC, COALESCE(revive_step, 0) DESC, created_at DESC` plus cycle aggregates (`tried_count` = steps in `active`/`kept`/`reverted`/`inconclusive` within that cycle; `skipped_count` = `jsonb_array_length(COALESCE(skips, '[]'::jsonb))`), exposing `sku, product_name, platform, ebay_status, ebay_do_not_list, revive_cycle_key, current_step, current_lever, current_status, current_outcome, next_action, tried_count, skipped_count, skips, package, relaunch_week, decision_id, started_at, window_ends_at, updated_at`. Revoke ALL on `v_brain_revive_board` from PUBLIC and anon; grant SELECT to authenticated and service_role.

Exit when: file exists with NOT APPLIED header, security_invoker = true, anon/PUBLIC revoked, and zero table DDL; phase 2 Done.
Do not: apply migration; alter `brain_experiments` or `products`; edit `brain-ebay-pulse`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/08-revive-workflow -Phase 2 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 3 - Pure state machine & Node self-test

```text
Do KK brain/revive-workflow phase 3. Parallel group A (own files: supabase/functions/_shared/brainReviveCore.ts and scripts/brain/brain-revive-selftest.mjs only).

Read: plan README Decisions / Locked; PHASES phase 3; docs/plans/brain/01-foundation/REVIVE-CHECKLIST.md; supabase/migrations/20260822_update_order_summary_landed_cpi.sql (landed CPI math); supabase/functions/_shared/brainExperimentCore.ts; docs/plans/brain/06-sku-score/README.md (`ebayListingCreatedAt` GREATEST rule).

Do: Write supabase/functions/_shared/brainReviveCore.ts using erasable TypeScript ONLY (no `enum`, `namespace`, or parameter properties; import ONLY `./brainExperimentCore.ts` (`windowFor`, `canonicalLever`) with zero URL/Deno/Supabase imports so Node 24 runs it directly) and scripts/brain/brain-revive-selftest.mjs. Implement: (a) ordered checklist (`price`, `bundle`, `images`, `title`, `ads`, `ship_offer`, `season`, `supplier`) using `canonicalLever` then `windowFor` (step 3: `images` → `image`) + landed-CPI helper mirroring `order_line_cpi_usd` (`variant_override_cents` else `(unit_cost_usd + supplierShipUsd(weight_g)) * 100`; missing/zero cost => `cost_unknown` fail-safe); (b) `evaluateReviveEligibility`: `ebay_status === 'active'`, fail-closed `ebay_do_not_list === false`, `site_only_backorder !== true`, `listing_age_days >= 90` from Plan 06 GREATEST age (`products.created_at` vs `MIN(ebay_listing_inventory_cache.created_at)`, fallback products.created_at), `sellable_qty > 0`, `0` non-cancelled sales in 30d and 90d, and no open experiment (incl. `relaunch_week`); (c) `resolveNextReviveAction`: graduate (`continue`) immediately on any non-cancelled 30d sale or `status === 'kept'`; pause on mid-cycle `sellable_qty <= 0` (`out_of_stock`), open step (`proposed`/`active`, incl. `relaunch_week`), off-season `season` (`keep_watching`), or `supplier` (`ping_justin`); on `cancelled`, `decision_dismissed`/`owner_dismiss` appends `owner_dismissed` to `skips` and advances, while `decision_expired`/`proposal_expired`/`aged_out` holds 7d cooldown and retries the same step up to 2x (on a 3rd expiry, logs `expired_unacted_max_retries` in `skips` and advances without counting toward `tried_count` or `owner_dismissed_count`); (d) smart per-lever skip rules (`locked_2pack_price` on KK-0016B/KK-0017B/KK-0059B, `below_cost_floor` on price, `already_virtual_bundle` when `rule_type = 'virtual_bundle'`, `no_margin_for_min_2pct_ad` on 0% ads only when min 2% bid pushes landed-CPI margin <0c, `not_seasonal_sku` / `in_season_still_quiet` vs off-season `keep_watching` hold on season, `no_quality_complaints` vs `rating <= 2` `ping_justin` hold on supplier with reviews keyed by product code); (e) `buildProposeEndPackage` requiring `tried_count >= 1 || owner_dismissed_count >= 1` (`blocked_no_trials` otherwise), with `steps_log`, `sellable_qty`, `restock_recommendation: 'stop_restocking'`, `site_fire_sale_option` (`products.price` USD -> cents at 20% off minus landed CPI & Stripe fee vs ~$2 soft bar; `eligible: false` when `cost_unknown`), and explicit human-end notice, plus 30d dismiss cooldown check. Run `node scripts/brain/brain-revive-selftest.mjs`.

Exit when: `node scripts/brain/brain-revive-selftest.mjs` exits 0 covering all start gates (incl. GREATEST age), graduation, OOS pause, landed-CPI cents/USD math & `cost_unknown` guard, `images`→`image` window, skips/holds, expiry retry + 3rd-expiry advance + `blocked_no_trials`, `propose_end` package, and 30d cooldown, and grep shows zero end-listing identifiers; phase 3 Done.
Do not: use TS `enum`/`namespace`; require deno; treat `unit_cost` or `products.price` as cents; age only on `products.created_at`; duplicate window numbers; touch files owned by phase 4.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/08-revive-workflow -Phase 3 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 4 - Candidate, self-test, check & rollback SQL

```text
Do KK brain/revive-workflow phase 4. Parallel group A (own files: scripts/supabase/brain-revive-candidates.sql, brain-revive-selftest.sql, brain-revive-check.sql, brain-revive-rollback.sql only).

Read: supabase/migrations/20261221_brain_revive_board.sql; supabase/migrations/20261220_brain_experiments.sql; PHASES phase 4; plan README; docs/plans/brain/06-sku-score/README.md GREATEST age rule.

Do: Write four SQL scripts under `scripts/supabase/`: (1) `brain-revive-candidates.sql` — SELECT-only: `ebay_status = 'active'`, `ebay_do_not_list = false`, listing age `>= 90d` via `GREATEST(products.created_at, MIN(ebay_listing_inventory_cache.created_at))` fallback `products.created_at`, `v_inventory_channel_sync_candidates.available_qty_nonneg` summed **by `product_id`** > 0, zero non-cancelled `v_ebay_product_recent_sales` in 30d and 90d (exclude `cancelled_before_ship` via `orders_raw`), ordered by `brain_sku_scores` `ebay` score ASC NULLS LAST; (2) `brain-revive-selftest.sql` — one `DO` block testing `v_brain_revive_board` latest-cycle aggregation, `is_test` exclusion, bell-dismiss -> decision-dismissed -> experiment-cancelled unlock, and anon SELECT denial, ending with `RAISE EXCEPTION 'brain_revive_selftest_passed'` so all writes roll back; (3) `brain-revive-check.sql` — SELECT-only drift checks (`ebay_do_not_list` leaks, 0-trial/0-dismiss `propose_end` rows, duplicate `propose_end` keys per cycle, open revive proposals on OOS SKUs, board summary); (4) `brain-revive-rollback.sql` — `DROP VIEW IF EXISTS public.v_brain_revive_board`.

Exit when: all four files exist, `candidates.sql` and `check.sql` have zero writes/DDL, candidates use GREATEST age + product_id qty sum, and `selftest.sql` ends with the rollback exception; phase 4 Done.
Do not: run them on live (phases 8 and 10 do); query `code` on `v_inventory_channel_sync_candidates`; age only on `products.created_at`; touch files owned by phase 3.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/08-revive-workflow -Phase 4 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 5 - Supabase revive orchestrator (`brainRevive.ts`)

```text
Do KK brain/revive-workflow phase 5. Parallel group B (own file: supabase/functions/_shared/brainRevive.ts only).

Read: plan README; PHASES phase 5; _shared/brainReviveCore.ts; _shared/brainExperiment.ts; _shared/brainLogCore.ts; _shared/brainLog.ts; _shared/brainPulseUtils.ts (`easternDateKey`).

Do: Write supabase/functions/_shared/brainRevive.ts (explicit `.ts` imports; re-export core helpers). Load first-party tables safely: `products` via `select("*")` on active non-do-not-list rows (`<= 500` rows, checking `row.site_only_backorder === true` dynamically so pre-Plan-17 schema never throws `42703`, and reading `ebay_price_cents` [cents], `price` [USD], `unit_cost` [USD], `weight_g`, `created_at`), `product_variants` (`product_id, unit_cost_override_cents, stock`), `ebay_listing_inventory_cache` (`product_id, created_at` for Plan 06 GREATEST age), `v_inventory_channel_sync_candidates` summed by `product_id`, 90d `v_ebay_product_recent_sales` + `orders_raw` refund fields (excluding `cancelled_before_ship`), `inventory_bundle_rules` (`rule_type = 'virtual_bundle'`), `reviews` (`product_id, rating, status` ONLY — never email/name/phone; join `reviews.product_id = products.code`), `brain_sku_scores` (fail-open, rank eligible SKUs `ebay` score ASC NULLS LAST, `sku ASC`), `v_brain_sku_in_season` (fail-open if Plan 32 view is absent), `brain_experiments`, and `brain_decisions` (`lever = 'propose_end'` for idempotency + 30d dismiss cooldown). Cap at 5 new actions per pass. For a step proposal: `insertDecision` (`actor = 'revive'`, `status = 'proposed'`, `usage_class = 'light'`, `dedupe_key = 'revive-step:<sku>:<cycle>:<step>:<lever>:<attempt>'` with canonical lever), insert `proposed` `brain_experiments` row (`revive_step`, carried `skips`, `next_action`, `relaunch_week: null`, `policy_flags.revive_cycle_key`, lever = `canonicalLever(...)`), and upsert 1 `brain_notifications` bell row (`theme = 'revive'`, `decision_id` linked; for `is_test` rows use `smoke-` `dedupe_key` and `created_for_date = '2000-01-01'` so synthetic rows never show in Justin's live admin bell!). For `propose_end`: stamp `{ next_action: 'propose_end', skips: finalCycleSkips, package }` on the cycle's latest `brain_experiments` row (preserving trailing Steps 7–8 skips!), `insertDecision` (`dedupe_key = 'revive-propose-end:<sku>:<cycle>'`, `lever = 'propose_end'`, `status = 'proposed'`), and upsert 1 `action` bell row (`theme = 'revive'`, `proposeOnly = true`). Honor `dryRun` (0 writes) and `includeTest` (`is_test = true` smoke isolation). Quiet pass writes 0 rows.

Exit when: file exists, dynamic `site_only_backorder` + fail-open `v_brain_sku_in_season`/`brain_sku_scores` cannot throw on missing optional views/columns, GREATEST listing age + reviews-on-code join present, `is_test` bell rows use `2000-01-01` date, zero PII selected, and grep of `brainRevive*.ts` shows zero `ebay-manage-listing`, `withdraw`, `delete_item`, or `delete_offer`; phase 5 Done.
Do not: call eBay; join reviews on UUID `products.id`; flip an experiment to `active`; edit `brain-ebay-pulse/index.ts` or `docs/ops/brain-revive-workflow.md`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/08-revive-workflow -Phase 5 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 6 - Ops runbook

```text
Do KK brain/revive-workflow phase 6. Parallel group B (own file: docs/ops/brain-revive-workflow.md only).

Read: plan README; REVIVE-CHECKLIST.md; PHASES phase 6; _shared/brainReviveCore.ts; supabase/migrations/20261221_brain_revive_board.sql.

Do: Write docs/ops/brain-revive-workflow.md covering: the 8-lever order and windows (`images`→`image` via `canonicalLever`), 90d GREATEST listing age + 90d non-cancelled silence + `sellable_qty > 0` start gates, graduation (`continue`) on sale or `kept`, OOS mid-cycle pause, bell Dismiss (`owner_dismissed` -> next lever; Plan 05 decision dismiss + Plan 07 experiment cancel) vs 14d Expiry (7d cooldown retry), smart skip/hold rules (locked 2-packs, `rule_type = 'virtual_bundle'`, 2% min ad margin, seasonal off-season `keep_watching` hold, bad-review `ping_justin` hold via `reviews.product_id = products.code`), "tried nothing" guard, `propose_end` package + idempotency + 30d dismiss cooldown, never-auto-end rule, `v_brain_revive_board` contract for Plan 10 & Plan 13, Plan 10 bell deep-link retarget note (`BELL_THEME_PAGES.revive` → `brain.html#revive`), and how to run Node/SQL self-tests, candidate SQL, `brain-exec-sql.mjs` RLS audit, and drift check SQL.

Exit when: `docs/ops/brain-revive-workflow.md` exists, is complete, and states plainly that humans end listings; phase 6 Done.
Do not: edit `README.md` (phase 7 links it) or edge function files.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/08-revive-workflow -Phase 6 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 7 - Wire `runRevivePass` in `brain-ebay-pulse` (solo)

```text
Do KK brain/revive-workflow phase 7. SOLO.

Read: plan README; PHASES phase 7; supabase/functions/brain-ebay-pulse/index.ts (`mode:"evaluate"`); _shared/brainRevive.ts; docs/ops/brain-revive-workflow.md.

Do: In `supabase/functions/brain-ebay-pulse/index.ts` inside `mode === "evaluate"` (still before `runAllSensors`), call `runRevivePass(service, { dryRun, includeTest, cap: 5 })` AFTER `cancelStaleProposals` and `evaluateActiveExperiments` (unless `body?.skip_revive === true`). Wrap `runRevivePass` in `try/catch` (fail-open relative to Plan 07 closures: log and return `revive_error` in JSON instead of failing closed experiments). Link `docs/ops/brain-revive-workflow.md` in `08-revive-workflow/README.md`. Run `node scripts/brain/brain-revive-selftest.mjs` and `node scripts/brain/brain-experiment-selftest.mjs`.

Exit when: both Node self-tests exit 0, `runRevivePass` runs after `evaluateActiveExperiments` and fails open, `sensorRevive` is untouched, and `README.md` links the runbook; phase 7 Done.
Do not: edit `brainPulseSensors.ts`; deploy; add a `config.toml` entry; call eBay.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/08-revive-workflow -Phase 7 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 8 - Apply board view, SQL self-test & candidates read (GATED — Auto-run-gated: on)

```text
Do KK brain/revive-workflow phase 8. SOLO (Auto-run-gated: on — owner standing go 2026-12-07).

Read: docs/plans/brain/08-revive-workflow/PHASES.md phase 8; supabase/migrations/20261221_brain_revive_board.sql; scripts/supabase/brain-revive-selftest.sql; scripts/supabase/brain-revive-candidates.sql.

Do:
1. Verify PHASES row 7 is Done.
2. Apply the migration via:
   `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20261221_brain_revive_board.sql`
   (NEVER run `supabase db push`.)
3. Run the rolled-back SQL self-test:
   `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-revive-selftest.sql --expect-error brain_revive_selftest_passed`
   Require `PASS: ... brain_revive_selftest_passed`.
4. Run RLS / security_invoker / anon denial audit:
   `node scripts/supabase/brain-exec-sql.mjs --audit-rls --views v_brain_revive_board`
   Require `RLS_AUDIT_PASSED`.
5. Run live candidates:
   `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-revive-candidates.sql --split`
6. Create/update `docs/plans/brain/08-revive-workflow/EVIDENCE.md` and append the live 90d-quiet in-stock candidate count + sample codes (confirm 0 ebay_do_not_list, 0 OOS, 0 <90d-new by GREATEST age) into README.md.

Exit when: view applied, self-test rolled back with `brain_revive_selftest_passed`, `RLS_AUDIT_PASSED`, calibration numbers recorded, and Phase 8 section written to EVIDENCE.md.
Do not: run `supabase db push`; deploy functions; call marketplaces; print secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/08-revive-workflow -Phase 8 -Status Done -Chain` from the repo root (or if any step fails, mark `-Status "Blocked (<reason>)"` without `-Chain` and stop). Then stop.
```

## Phase 9 - Deploy `brain-ebay-pulse` (GATED — Auto-run-gated: on)

```text
Do KK brain/revive-workflow phase 9. SOLO (Auto-run-gated: on — owner standing go 2026-12-07).

Read: docs/plans/brain/08-revive-workflow/PHASES.md phase 9; docs/plans/brain/08-revive-workflow/EVIDENCE.md; supabase/config.toml.

Do:
1. Verify PHASES row 8 is Done.
2. Record pre-deploy `brain-ebay-pulse` active version via `supabase functions list --project-ref yxdzvzscufkvewecvagq` (and `git rev-parse HEAD`) for 1-step rollback reference in EVIDENCE.md. NEVER run `supabase functions download` inside the repo root.
3. Verify `supabase/config.toml` still has the exact same `[functions.*]` count (no new function added).
4. Deploy `brain-ebay-pulse`:
   `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`
5. Verify unauthenticated POST returns HTTP 401:
   `node scripts/supabase/invoke-brain-pulse.mjs --unauth-check`
6. Verify Plan 07 cron still has auto_revert false:
   `node scripts/supabase/brain-exec-sql.mjs --query "SELECT jobid, jobname, schedule, active, command FROM cron.job WHERE jobname = 'brain-experiment-eval-daily'"`
   Confirm `"auto_revert":false` is present.
7. Append deploy version + 401 proof + cron check to EVIDENCE.md.

Exit when: deploy succeeded, 401 holds, function count unchanged, cron `"auto_revert":false` intact, recorded in EVIDENCE.md.
Do not: run `functions download` in repo root; enable `auto_revert`; add a cron or function; call eBay; print secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/08-revive-workflow -Phase 9 -Status Done -Chain` from the repo root (or if any step fails, mark `-Status "Blocked (<reason>)"` without `-Chain` and stop). Then stop.
```

## Phase 10 - Live `dry_run` & `is_test` revive smoke (GATED — Auto-run-gated: on)

```text
Do KK brain/revive-workflow phase 10. SOLO (Auto-run-gated: on — owner standing go 2026-12-07).

Read: docs/plans/brain/08-revive-workflow/PHASES.md phase 10; docs/plans/brain/08-revive-workflow/EVIDENCE.md; scripts/supabase/brain-revive-check.sql.

Do: Prove the deployed handler and record in `EVIDENCE.md`:
1. `node scripts/supabase/invoke-brain-pulse.mjs --mode evaluate --dry-run` -> inspect revive preview (`<= 5` cap, worst score first, 0 rows written to brain_experiments / brain_decisions / brain_notifications).
2. Synthetic `is_test = true` lifecycle smoke (create `is_test = true` revive cycle rows, invoke evaluate with `include_test:true` / `auto_revert:false`, walk Step 1 proposal -> bell dismiss unlock / tried step -> next step & idempotent `propose_end`; verify trailing skips stamped, 2nd invoke writes 0 duplicate propose_end rows, `v_brain_revive_board` and production views exclude `is_test`, smoke bells use `created_for_date = '2000-01-01'`, and closed `is_test` rows stay intact per Plan 05's no-delete FK rule on `brain_decision_events`).
3. `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-revive-check.sql --split` and verify all drift counts equal `0`.

Exit when: all 3 proofs and zero-drift results are in `EVIDENCE.md` with zero eBay calls and zero live bell pollution; phase 10 Done.
Do not: touch real listings; DELETE `brain_decisions` rows (violates events FK); call eBay or `ebay-manage-listing`; leave open today-dated smoke bell rows or `is_test = false` test rows; print secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/08-revive-workflow -Phase 10 -Status Done -Chain` from the repo root (or if any step fails, mark `-Status "Blocked (<reason>)"` without `-Chain` and stop). Then stop.
```

## Phase 11 - Indexes + plan close (solo)

```text
Do KK brain/revive-workflow phase 11. SOLO.

Read: this plan README, PHASES, and EVIDENCE.md; docs/ops/brain-revive-workflow.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1–10 are Done, `EVIDENCE.md` and `docs/ops/brain-revive-workflow.md` exist, `node scripts/brain/brain-revive-selftest.mjs` exits 0, and grep of `_shared/brainRevive*.ts` shows zero end-listing calls. Set Status `Done (YYYY-MM-DD)` and `**Auto-chain:** off` on this README, and set Status `Done (YYYY-MM-DD)` on docs/plans/README.md, docs/plans/brain/README.md, and docs/plans/roadmap.md.

Exit when: all four Status values say `Done (date)`, Auto-chain is off, and EVIDENCE.md is complete; phase 11 Done.
Do not: close with undeployed pulse edits, open gated phases, or drift > 0; push to main.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/08-revive-workflow -Phase 11 -Status Done -Chain` from the repo root (next.ps1 should report `[brain/revive-workflow] all phases Done.`) and summarize the completed plan for Justin. Then stop.
```
