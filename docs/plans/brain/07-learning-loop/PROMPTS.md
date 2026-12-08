# KK Brain learning loop — prompts

**Every** PHASES row has a paste-ready block. Chat slug: `Do KK brain/learning-loop phase N`.

Hard rules across all phases (1–13): never call eBay, Amazon, TikTok, or social APIs; never spend money; never send email/push to customers; never commit or push to `main`; never print secrets; never run `supabase db push` (MCP-applied migration timestamps differ from local filenames); never require `deno` (Node 24 runs `.ts` directly, and never use `node:*` imports under `supabase/functions/`); never set `auto_revert` true. The evaluator is **light**.

Phases 1–8 never apply SQL, deploy functions, or schedule crons. Phases 9–12 are **GATED** with `**Auto-run-gated:** on` (owner standing go 2026-12-07 — internal DB/Edge/cron only; Smojo executes them sequentially via local CLI + `scripts/supabase/brain-exec-sql.mjs` + `scripts/supabase/invoke-brain-pulse.mjs`, and marks the phase `Blocked (<reason>)` via `mark-phase.ps1` without `-Chain` if any check fails).

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/learning-loop phase 1. SOLO.

Read: docs/plans/brain/07-learning-loop/README.md and PHASES phase 1; Status lines in 05-decision-log and 06-sku-score READMEs; _shared/brainLogCore.ts (`validateDecisionInsert`, `LEGAL_MOVES`, `THEME_LEVERS`), _shared/brainLog.ts, _shared/brainScore.ts (if present), _shared/brainPulseUtils.ts (PulseItem themes); supabase/migrations/20260822_update_order_summary_landed_cpi.sql (`v_ebay_order_profit` `complete` + `estimated_no_ad_fee` and `orders_raw` refund fields); supabase/functions/brain-safe-act/index.ts undo section; supabase/functions/_shared/brainPulseSensors.ts ctr-gap-note; supabase/functions/brain-ebay-pulse/index.ts; supabase/config.toml.

Do: Append "## Phase 1 findings" to README.md: real exports and insert/move constraints of brainLog/brainScore, settled `finance_status` values (`complete` + `estimated_no_ad_fee`), that safe-act undo is ebay_qty_lower only (under 7 days, live qty match), that impressions/CTR are unwired, whether brain_settings exists in migrations, where runAllSensors sits in brain-ebay-pulse/index.ts, current PulseItem themes (confirm `experiment` is not yet present), the config.toml function count, and that migration prefix 20261220 is free. Mark this README, docs/plans/README.md, docs/plans/brain/README.md, and docs/plans/roadmap.md Active ONLY if both 05 and 06 Status start with Done (otherwise leave phase 1 Not started). Preserve `**Auto-chain:** on` and `**Auto-run-gated:** on`.

Exit when: findings are in README.md; phase 1 is Done only if 05 and 06 are Done and all four indexes are Active.
Do not: add a function; edit edge code; apply SQL; call eBay; enable auto_revert.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/07-learning-loop -Phase 1 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 2 - Schema, guard & views migration (solo)

```text
Do KK brain/learning-loop phase 2. SOLO.

Read: plan README Decisions / Locked; PHASES phase 2; supabase/migrations/20261117_brain_act_log.sql; supabase/migrations/20261208_brain_decisions.sql; supabase/migrations/20261209_brain_decisions_triggers.sql.

Do: Write supabase/migrations/20261220_brain_experiments.sql (header: NOT APPLIED). Create public.brain_experiments with id, sku, platform, lever, hypothesis, change_text, change_fingerprint, before_patch, after_patch, status, outcome, status_note, baseline_snapshot_id (FK → public.brain_metric_snapshots(id) ON DELETE SET NULL), after_snapshot_id (FK → public.brain_metric_snapshots(id) ON DELETE SET NULL), decision_id (FK to brain_decisions), act_log_id (FK → brain_act_log(id) ON DELETE SET NULL), started_at, window_days, window_ends_at, closed_at, stretch_days, stretch_reason, settlement_grace_until, metrics_before, metrics_after, harm, harm_reason, contamination_reason, revert_eligible, reverted_on_channel_at, is_test, relaunch_week, package, revive_step, skips, next_action, policy_flags, created_at, updated_at. Status check: proposed, active, kept, reverted, inconclusive, skipped, cancelled (comment: skipped = pre-activate policy skip; cancelled = post-propose withdraw). Outcome check: keep, revert, inconclusive, or null. Partial unique index on (sku) WHERE status IN ('proposed','active') AND NOT is_test; failed-pattern index on (sku, platform, lever, change_fingerprint) WHERE outcome = 'revert' AND NOT is_test; active due index (status, window_ends_at) WHERE status = 'active'. Add BEFORE trigger brain_experiments_guard (normalizes change_fingerprint, enforces legal moves, blocks season/supplier going active, requires started_at/window_ends_at on active, requires relaunch_week + package on lever relaunch, enforces status<->outcome pairing and stamps closed_at). Add exception-safe SECURITY DEFINER trigger on brain_decisions AFTER UPDATE OF status: (i) `dismissed` cancels all linked `proposed` experiments (including `season`/`supplier`), while `expired` cancels linked `proposed` non-`season`/`supplier` experiments; (ii) acted->reverted closes any still-active linked experiment as reverted (`outcome='revert'`, `status_note='owner_manual_undo'`) and stamps `reverted_on_channel_at = now()` on linked reverted rows. Add security_invoker views v_brain_experiments_active, v_brain_experiments_history, v_brain_failed_patterns (all NOT is_test). Copy RLS and grants from 20261117_brain_act_log.sql; revoke anon on table and views; revoke PUBLIC/anon/authenticated execute on trigger functions.

Exit when: migration file exists with NOT APPLIED header, all Plan 08 columns, snapshot FKs naming brain_metric_snapshots, guard + unlock triggers, 3 views, and strict RLS; phase 2 Done.
Do not: apply it; edit brain-ebay-pulse.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/07-learning-loop -Phase 2 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 3 - Pure rules core & Node self-test

```text
Do KK brain/learning-loop phase 3. Parallel group A (own files: supabase/functions/_shared/brainExperimentCore.ts and scripts/brain/brain-experiment-selftest.mjs only).

Read: plan README Decisions / Locked and Decision status map; PHASES phase 3; supabase/functions/_shared/brainLogCore.ts (erasable TS style); docs/plans/brain/01-foundation/REVIVE-CHECKLIST.md; docs/plans/brain/06-sku-score/README.md profit lock.

Do: Add supabase/functions/_shared/brainExperimentCore.ts using erasable TypeScript ONLY (no `enum`, `namespace`, or parameter properties, and ZERO external/Deno URL imports so Node 24 runs it directly): canonicalLever (maps image/images, title/ebay_title/description/ebay_description/aspects/ebay_aspects, price/ebay_price, ads/ebay_ads, bundle/bundle_discount, ship_offer/best_offer, relaunch, season, supplier), windowFor (image 10, title 14, price/ads/bundle/ship_offer 21, relaunch 14, season/supplier null), normalizeChangeFingerprint, canMoveExperiment, isSettledFinanceStatus (`complete` or `estimated_no_ad_fee`, matching `v_order_summary_plus` so organic and 0%-ad sales count!), computeStretch (impressions_unwired + 0d when null; +7d when wired below floor), checkEarlyHarm (>=2 settled single-SKU non-cancelled orders with refund-netted profit < 0 or settled window net profit <= -200c, or ctr < 0.5x baseline over >=200 impressions), checkSettlementGrace (holds up to 48h past window_ends_at if unsettled non-cancelled orders exist in window and no harm), judgeExperiment (excludes `cancelled_before_ship`, excludes orders with any unmapped `line_items_raw.product_id IS NULL` line via orders_raw session bridge — Plan 06 parity, nets post-ship `refund_amount_cents`, per-day rate comparison, min sample >=2 units while CTR unwired, contamination guard turning stockout_in_window or do_not_list into inconclusive rather than revert), and decisionStatusForOutcome (keep->acted, revert->reverted, inconclusive->inconclusive, refused->dismissed). Write scripts/brain/brain-experiment-selftest.mjs covering all functions and edge cases (including `estimated_no_ad_fee`, pre-ship cancels, post-ship refund harm, unmapped-line exclusion, and multi-variant single-SKU orders), and run it with `node`.

Exit when: `node scripts/brain/brain-experiment-selftest.mjs` exits 0; erasable TS only with no external imports; phase 3 Done.
Do not: use TS `enum`/`namespace`; require deno; import marketplace/Supabase clients in Core; touch files owned by phases 4 or 5.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/07-learning-loop -Phase 3 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 4 - Nightly cron SQL & scheduler script

```text
Do KK brain/learning-loop phase 4. Parallel group A (own files: scripts/supabase/brain-experiment-eval-cron.sql and scripts/supabase/schedule-brain-experiment-eval-cron.mjs only).

Read: scripts/supabase/brain-notifications-cron.sql; scripts/supabase/schedule-brain-notifications-cron.mjs; PHASES phase 4; plan README.

Do: Write scripts/supabase/brain-experiment-eval-cron.sql (`brain-experiment-eval-daily` at `0 7,8 * * *` UTC with `WHERE extract(hour FROM (now() AT TIME ZONE 'America/New_York')) = 3` DST guard; `timeout_milliseconds := 60000`; POST body `'{"mode":"evaluate","auto_revert":false}'::jsonb`; header `x-cron-secret` with `__CRON_SECRET__` placeholder only; marked **light**) and scripts/supabase/schedule-brain-experiment-eval-cron.mjs matching `schedule-brain-notifications-cron.mjs` (`--print` dry-run with secret redacted + `$$` guard). Run `node scripts/supabase/schedule-brain-experiment-eval-cron.mjs --print`.

Exit when: both files exist, contain `timeout_milliseconds := 60000`, and `--print` exits 0 with redacted secret, ET hour 3 guard, and `"auto_revert":false`; phase 4 Done.
Do not: schedule on live; omit 60s timeout; print or embed real secrets; touch files owned by phases 3 or 5.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/07-learning-loop -Phase 4 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 5 - SQL self-test, check & rollback scripts

```text
Do KK brain/learning-loop phase 5. Parallel group A (own files: scripts/supabase/brain-experiments-selftest.sql, brain-experiments-check.sql, brain-experiments-rollback.sql only).

Read: supabase/migrations/20261220_brain_experiments.sql; supabase/migrations/20260822_update_order_summary_landed_cpi.sql; PHASES phase 5; plan README.

Do: Write three SQL scripts: (1) `brain-experiments-selftest.sql` — one `DO` block testing the partial unique open SKU index, `is_test` isolation, guard rejection of illegal jumps / `season -> active` / `relaunch` without package, auto-cancel of a `proposed` experiment when its linked `brain_decisions` row moves to `dismissed`, auto-close + `reverted_on_channel_at` stamp when a linked `acted` decision moves to `reverted` (owner bell Undo), `v_brain_failed_patterns` fingerprint matching, and anon SELECT denial, ending with `RAISE EXCEPTION 'brain_experiments_selftest_passed'` so everything rolls back; (2) `brain-experiments-check.sql` — SELECT-only queries for 30d settled (`complete` + `estimated_no_ad_fee`) single-SKU (`COUNT(DISTINCT product_code) = 1`, non-cancelled, zero unmapped lines) eBay orders with refund-netted profit < 0, 7d unsettled finance lag, active rows >48h past `window_ends_at`, proposed rows >14d old, open rows on `ebay_do_not_list` SKUs, unlinked decisions, and pending manual reverts; (3) `brain-experiments-rollback.sql` — reverse-order unschedule + drop of views, decision trigger, and `brain_experiments`.

Exit when: all three files exist, check.sql is strictly SELECT-only, and selftest.sql ends with the rollback exception; phase 5 Done.
Do not: run them on live (phases 9 and 11 do); touch files owned by phases 3 or 4.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/07-learning-loop -Phase 5 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 6 - Experiment DB helper (`brainExperiment.ts`)

```text
Do KK brain/learning-loop phase 6. Parallel group B (own file: supabase/functions/_shared/brainExperiment.ts only).

Read: plan README; PHASES phase 6; supabase/migrations/20261220_brain_experiments.sql; _shared/brainExperimentCore.ts; _shared/brainLogCore.ts; _shared/brainLog.ts; docs/plans/brain/06-sku-score/README.md Scale & Abort / profit locks.

Do: Add supabase/functions/_shared/brainExperiment.ts (explicit `.ts` imports; re-export `windowFor` and core helpers so Plan 08 imports `windowFor` from here; `import type` only for any esm.sh types). Honor `brainLogCore.ts` constraints (`insertDecision` only accepts `proposed` or `approved`; `transitionDecision` forbids self-moves): (a) `proposeExperiment` — resolve `products.id` + `ebay_do_not_list` by `products.code = sku` (fail-closed `=== false`), sum `v_inventory_channel_sync_candidates.available_qty_nonneg` **by `product_id`** (the view has no `products.code` column!) requiring `> 0` for marketplace sales levers, single open SKU check on `NOT is_test`, normalized `change_fingerprint` refusal on prior non-test `outcome = 'revert'`; log refusals via `insertDecision(..., { status: 'proposed', policy_flags: { refused } })` followed by `transitionDecision(sb, id, 'dismissed', 'refused:' + reason)` and insert zero experiments; (b) `activateExperiment` — captures `metrics_before` + `experiment_before` snapshot, links `act_log_id` + `before_patch`/`after_patch`, sets `revert_eligible` only if `act_log_id` is an `applied` `ebay_qty_lower` within 7d with `undo_of` null, flips `proposed -> active`; (c) `cancelStaleProposals` (>14d unactivated non-season/supplier rows, `NOT is_test`); (d) `autoRevertAllowed` (false unless `brain_settings.acts_enabled === true`; zero HTTP/marketplace calls); (e) `evaluateActiveExperiments` — reads `products` (`code -> id`), `v_inventory_channel_sync_candidates` (by `product_id`), paginated/chunked `v_ebay_product_recent_sales`, `v_ebay_order_profit` (`complete` + `estimated_no_ad_fee` settled), `orders_raw` (`stripe_checkout_session_id, kk_order_id, refund_status, refund_reason, refund_amount_cents`), `line_items_raw` (`product_id IS NULL` check via resolved `stripe_checkout_session_id` — Plan 06 parity), and `brain_sku_scores`; closes `brain_experiments` row first, then updates `brain_decisions` safely (if already in target status or `keep` on `acted`, update `status_note` and `metrics_after` directly without calling `transitionDecision`; else transition legally via `transitionDecision`) and on non-test `revert` upserts 1 `action` bell row (`theme = 'experiment'`, `decision_id` stamped to the experiment decision, `dedupe_key = 'experiment-revert:' + decisionId`, ignoreDuplicates); writes zero rows when quiet.

Exit when: file exists, re-exports `windowFor`, unmapped-line guard + linked idempotent revert bell present, obeys `brainLogCore.ts` without editing `brainLog.ts`, never calls eBay or `brain-safe-act`, and quiet runs write nothing; phase 6 Done.
Do not: deploy; edit `brainLog.ts`, `brain-ebay-pulse/index.ts`, `brainPulseUtils.ts`, or `docs/ops/brain-learning-loop.md`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/07-learning-loop -Phase 6 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 7 - Ops runbook

```text
Do KK brain/learning-loop phase 7. Parallel group B (own file: docs/ops/brain-learning-loop.md only).

Read: plan README; PHASES phase 7; supabase/migrations/20261220_brain_experiments.sql; _shared/brainExperimentCore.ts; scripts/supabase/brain-experiments-check.sql; scripts/supabase/schedule-brain-experiment-eval-cron.mjs.

Do: Write docs/ops/brain-learning-loop.md covering: one open experiment per SKU, canonical levers and windows, relaunch single-row package, rate-normalized keep/revert/inconclusive rules (including `complete` + `estimated_no_ad_fee` settlement, refund netting, unmapped-line exclusion, and single-SKU `COUNT(DISTINCT product_code) = 1` parity with Plan 06), mid-window early-harm stop, 48h finance settlement grace, stockout/do-not-list contamination protection, normalized change_fingerprint failed-pattern refusal, stale-proposal unlock (decision dismiss/expire trigger + 14d sweep), linked `experiment` bell alert on revert (`decision_id` + `experiment-revert:<decision_id>` dedupe), why auto_revert stays false until Plan 09+, and how to run the Node self-test, SQL self-test, drift check SQL, `brain-exec-sql.mjs` RLS audit, scheduler `--print`, and rollback SQL.

Exit when: docs/ops/brain-learning-loop.md exists and is complete; phase 7 Done.
Do not: edit README.md (phase 8 links it) or edge function files; claim marketplace auto-undo is live.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/07-learning-loop -Phase 7 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 8 - Wire `mode:"evaluate"` + experiment theme (solo)

```text
Do KK brain/learning-loop phase 8. SOLO.

Read: plan README; PHASES phase 8; supabase/functions/brain-ebay-pulse/index.ts; _shared/brainExperiment.ts; _shared/brainPulseUtils.ts; _shared/brainLogCore.ts; docs/ops/brain-learning-loop.md.

Do: Edit supabase/functions/brain-ebay-pulse/index.ts: add `"evaluate"` to Mode and dispatch `mode === "evaluate"` BEFORE `runAllSensors(service)` so sensor queries do not run at 3 AM ET and sensor errors cannot block evaluation. Keep cron-secret / admin-JWT auth identical to `store` and `score`. Clamp `autoRevert` to `false` unless `body?.auto_revert === true && await autoRevertAllowed(service)` and still perform zero marketplace or `brain-safe-act` calls in this plan (`auto_revert_executed: false`). Support `dry_run: true` (zero writes) and `include_test: true`. Run `cancelStaleProposals` (when not dry_run and not include_test-only) and `evaluateActiveExperiments`. Leave an explicit post-evaluate hook comment for Plan 08's `runRevivePass`. Also add `experiment` to `PulseItem["theme"]` in `_shared/brainPulseUtils.ts` and `THEME_LEVERS.experiment = "learning"` in `_shared/brainLogCore.ts`. Add the `docs/ops/brain-learning-loop.md` link to `07-learning-loop/README.md`. Re-run `node scripts/brain/brain-experiment-selftest.mjs` (and `node scripts/brain/brain-log-selftest.mjs` if present).

Exit when: `evaluate` runs before `runAllSensors`, existing modes (`preview`, `send`, `store`, `score`) are intact, `experiment` theme is typed + mapped, Plan 08 hook comment present, Node self-test exits 0, and README links the runbook; phase 8 Done.
Do not: deploy; add a config.toml function; call eBay or `brain-safe-act`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/07-learning-loop -Phase 8 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 9 - Apply migration, SQL self-test & calibration (GATED — Auto-run-gated: on)

```text
Do KK brain/learning-loop phase 9. SOLO (Auto-run-gated: on — owner standing go 2026-12-07).

Read: docs/plans/brain/07-learning-loop/PHASES.md phase 9; supabase/migrations/20261220_brain_experiments.sql; scripts/supabase/brain-experiments-selftest.sql.

Do:
1. Verify PHASES row 8 is Done.
2. Apply the migration via:
   `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20261220_brain_experiments.sql`
   (NEVER run `supabase db push`.)
3. Run the rolled-back SQL self-test:
   `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-experiments-selftest.sql --expect-error brain_experiments_selftest_passed`
   Require `PASS: ... brain_experiments_selftest_passed`.
4. Run full RLS, `security_invoker`, non-admin zero-row JWT test, and live HTTP `anon` probe:
   `node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_experiments --views v_brain_experiments_active,v_brain_experiments_history,v_brain_failed_patterns`
   Require `RLS_AUDIT_PASSED`.
5. Run calibration check:
   `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-experiments-check.sql --split`
6. Create/update `docs/plans/brain/07-learning-loop/EVIDENCE.md` and append the 30d negative-profit settled single-SKU count + 7d unsettled finance lag into README.md.

Exit when: migration applied, self-test rolled back with `brain_experiments_selftest_passed`, `RLS_AUDIT_PASSED`, calibration numbers recorded, and Phase 9 section written to EVIDENCE.md.
Do not: run `supabase db push`; deploy functions; schedule cron; call marketplaces; print secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/07-learning-loop -Phase 9 -Status Done -Chain` from the repo root (or if any step fails, mark `-Status "Blocked (<reason>)"` without `-Chain` and stop). Then stop.
```

## Phase 10 - Deploy `brain-ebay-pulse` (GATED — Auto-run-gated: on)

```text
Do KK brain/learning-loop phase 10. SOLO (Auto-run-gated: on — owner standing go 2026-12-07).

Read: docs/plans/brain/07-learning-loop/PHASES.md phase 10; docs/plans/brain/07-learning-loop/EVIDENCE.md; supabase/config.toml.

Do:
1. Verify PHASES row 9 is Done.
2. Record pre-deploy `brain-ebay-pulse` active version via `supabase functions list --project-ref yxdzvzscufkvewecvagq` (and `git rev-parse HEAD`) for 1-step rollback reference in EVIDENCE.md. NEVER run `supabase functions download` inside the repo root.
3. Verify `supabase/config.toml` still has the exact same `[functions.*]` count (no new function added).
4. Deploy `brain-ebay-pulse`:
   `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`
5. Verify unauthenticated POST returns HTTP 401:
   `node scripts/supabase/invoke-brain-pulse.mjs --unauth-check`
6. Append deploy version + 401 proof to EVIDENCE.md.

Exit when: deploy succeeded, 401 holds, function count unchanged, recorded in EVIDENCE.md.
Do not: run `functions download` in repo root; schedule cron yet; call eBay; enable `auto_revert`; print secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/07-learning-loop -Phase 10 -Status Done -Chain` from the repo root (or if any step fails, mark `-Status "Blocked (<reason>)"` without `-Chain` and stop). Then stop.
```

## Phase 11 - Live evaluate & `is_test` smoke evidence (GATED — Auto-run-gated: on)

```text
Do KK brain/learning-loop phase 11. SOLO (Auto-run-gated: on — owner standing go 2026-12-07).

Read: docs/plans/brain/07-learning-loop/PHASES.md phase 11; docs/plans/brain/07-learning-loop/EVIDENCE.md; scripts/supabase/brain-experiments-check.sql.

Do: Prove the deployed handler BEFORE arming the cron and record in `EVIDENCE.md`:
1. `node scripts/supabase/invoke-brain-pulse.mjs --mode evaluate --dry-run` -> 0 writes.
2. `node scripts/supabase/invoke-brain-pulse.mjs --mode evaluate` (`auto_revert` false) on empty queue -> 0 decisions, 0 snapshots, 0 bell rows written.
3. Synthetic `is_test = true` lifecycle smoke (create `is_test = true` `proposed -> approved -> acted` decision + `active` experiment past `window_ends_at`, invoke evaluate with `include_test:true` / `auto_revert:false`, verify closure + `experiment_after` snapshot + guard-valid `brain_decisions` update + linked `experiment` bell carrying `decision_id` and `dedupe_key = experiment-revert:<decision_id>`; keep closed `is_test = true` audit rows per Plan 05's no-delete FK rule on `brain_decision_events`, and verify all 3 experiment views + `v_brain_decisions_*` + unique open SKU index completely ignore `is_test` rows).
4. `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-experiments-check.sql --split` and verify all drift counts equal `0`.

Exit when: all 4 proofs and zero-drift results are in `EVIDENCE.md` with zero eBay calls; phase 11 Done.
Do not: arm cron before smoke passes; touch real listings; DELETE `brain_decisions` rows (violates events FK); call eBay or `brain-safe-act`; leave any `is_test = false` row; print secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/07-learning-loop -Phase 11 -Status Done -Chain` from the repo root (or if any step fails, mark `-Status "Blocked (<reason>)"` without `-Chain` and stop). Then stop.
```

## Phase 12 - Schedule evaluator cron (GATED — Auto-run-gated: on)

```text
Do KK brain/learning-loop phase 12. SOLO (Auto-run-gated: on — owner standing go 2026-12-07).

Read: docs/plans/brain/07-learning-loop/PHASES.md phase 12; docs/plans/brain/07-learning-loop/EVIDENCE.md; scripts/supabase/schedule-brain-experiment-eval-cron.mjs.

Do:
1. Verify PHASES row 11 is Done.
2. Print redacted cron SQL first:
   `node scripts/supabase/schedule-brain-experiment-eval-cron.mjs --print`
   Confirm secret is redacted and `"auto_revert":false` + `timeout_milliseconds := 60000` are present.
3. Apply nightly cron:
   `node scripts/supabase/schedule-brain-experiment-eval-cron.mjs`
4. Verify `cron.job` row exists and is active:
   `node scripts/supabase/brain-exec-sql.mjs --query "SELECT jobid, jobname, schedule, active FROM cron.job WHERE jobname = 'brain-experiment-eval-daily'"`
5. Append verified `cron.job` output to `docs/plans/brain/07-learning-loop/EVIDENCE.md`.

Exit when: cron.job row exists and is active, recorded in EVIDENCE.md, no secret printed.
Do not: schedule before Phase 11 passes; print CRON_SECRET; set `auto_revert` true.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/07-learning-loop -Phase 12 -Status Done -Chain` from the repo root (or if any step fails, mark `-Status "Blocked (<reason>)"` without `-Chain` and stop). Then stop.
```

## Phase 13 - Indexes + plan close (solo)

```text
Do KK brain/learning-loop phase 13. SOLO.

Read: this plan README, PHASES, and EVIDENCE.md; docs/ops/brain-learning-loop.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1–12 are Done, `EVIDENCE.md` and `docs/ops/brain-learning-loop.md` exist, `cron.job` still has `"auto_revert":false`, and Plan 08's columns + `windowFor` export are in place. Set Status `Done (YYYY-MM-DD)` and `**Auto-chain:** off` on this README, and set Status `Done (YYYY-MM-DD)` on docs/plans/README.md, docs/plans/brain/README.md, and docs/plans/roadmap.md.

Exit when: all four Status values say `Done (date)`, Auto-chain is off, and EVIDENCE.md is complete; phase 13 Done.
Do not: close if any gated phase is open, drift > 0, or `auto_revert` was enabled; push to main.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/07-learning-loop -Phase 13 -Status Done -Chain` from the repo root (next.ps1 should report `[brain/learning-loop] all phases Done.`) and summarize the completed plan for Justin. Then stop.
```
