# KK Brain restock and parcel — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/restock-parcel phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block under `**Auto-run-gated:** on` (owner standing go 2026-12-07). Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Prove behavior with `node scripts/brain/brain-restock-selftest.mjs`.
## Phase 1 — Promote + findings

```text
Do KK brain/restock-parcel phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/roadmap.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/brain/06-sku-score/README.md (Status); js/admin/parcelImports/utils/parcelPlanMath.js; js/admin/ebayListings/profitPreview.js (estimateLabelCost tiers only); supabase/migrations/20261115_parcel_plan_items.sql (parcel_planner_restock_suggestions); get_channel_sync_available_qty migration; inventory_bundle_rules; v_order_summary_plus (order_date, profit_cents); supabase/migrations/20261116_brain_notifications.sql; supabase/functions/_shared/brainPulseUtils.ts (PulseItem + buildNotificationRows); brainPulseSensors.ts (runAllSensors); brainLog.ts + brainLogCore.ts (THEME_LEVERS); js/shared/adminNav.js (BELL_THEME_PAGES, Confirm = stock_sync only); Plan 08 v_brain_revive_board / stop_restocking if present; Plan 11 brain_push_prefs if present; supabase/config.toml function count. Confirm migration prefix 20261225 is free (Plan 12 already claims 20261224).

Do: If 06 Status does not start with Done, or brainLog.ts is missing, leave this plan Not started, write why, and stop. Else mark brain/13-restock-parcel Active on the plan README, both indexes, and the roadmap; set **Auto-chain:** on and leave **Auto-run-gated:** on. Append README section "Phase 1 findings" locking: profit date column = order_date; label-cost tiers; cover default 45 with 1.5× suggest buffer; no invented season/backorder column; old helper joins line_items_raw.product_id to products.code (leave it); extend-not-add (no new Edge Function); usage class light; hybrid home = mode:"restock" early-return + sensorRestockParcel; soft Plan 08/11 fail-open.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.

Exit when: findings are in the README; indexes are Active iff 06 Done; phase 1 is Done.
Do not: change product code; apply SQL; call a marketplace or supplier.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/13-restock-parcel -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 2 — Cover + cash-cap migration

```text
Do KK brain/restock-parcel phase 2. SOLO.

Read: README Phase 1 findings + PHASES phase 2; supabase/migrations/20261115_parcel_plan_items.sql; supabase/migrations/20261117_brain_act_log.sql (revoke/grant style); get_channel_sync_available_qty; inventory_bundle_rules.

Do: Write ONE migration supabase/migrations/20261225_brain_restock_cover.sql with a NOT APPLIED header. Create or replace: (1) public.brain_restock_cover(p_cover_days int default 45) SECURITY INVOKER — product-level rows (same grain as the old helper): 30d units primary, 90d rate only when units_30d = 0, exclude cancelled_before_ship from velocity, sellable = sum of get_channel_sync_available_qty over variants that are not live virtual parents, skip products.ebay_do_not_list = true, return product id/code/name, sellable, units_30d, units_90d, days_of_cover, suggested_qty = max(0, ceil(per_day * p_cover_days * 1.5) - sellable), unit_weight_g (last parcel mapping else products.weight_g), last_unit_price_cny, sell_price_usd; (2) public.brain_restock_cash_cap() returning profit_30d_cents and soft_cap_usd from v_order_summary_plus where order_date is in the last 30 days (soft_cap_usd = min(500, max(0, profit_30d_cents/100.0 * 0.5))); (3) DO block that INSERTs theme restock enabled into brain_push_prefs ON CONFLICT DO NOTHING when that table exists. Revoke from public and anon. Grant execute to authenticated and service_role. Do not alter parcel_planner_restock_suggestions.

Exit when: the migration file exists and the old restock helper's signature/text is unchanged; phase 2 is Done.
Do not: apply the migration; drop a function; invent columns.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/13-restock-parcel -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 — Pure proposal core & Node self-test

```text
Do KK brain/restock-parcel phase 3. Parallel A.

Read: README decisions + PHASES phase 3; js/admin/parcelImports/utils/parcelPlanMath.js (fit and fallbacks only); Phase 1 label tiers.

Do: Add supabase/functions/_shared/parcelProposalCore.ts using erasable TypeScript ONLY (no enum, namespace, or parameter properties; zero node:*, Deno, HTTP, or DB imports so Node 24 runs it directly) and scripts/brain/brain-restock-selftest.mjs. Implement pure functions: charged grams = raw grams * volumeFactor (fallback 1.25); shipping CNY = fixedCny + perKgCny * max(chargedKg, 0.5) (fallbacks fixed 300, perKg 55, fxRate 7.21); hard cap — if physical or charged grams would exceed 8500, drop the lowest expected-profit-per-charged-gram line and record why; soft cap USD = min(500, 0.5 * last30dProfitUsd) — if profit missing or <= 0, return empty lines + reason soft_cap_zero; reserve about $50 of the cap as 2–4 empty trial slots (no product ids); holiday windows from the README — themed share 25% when open, beanie codes for Nov–Feb, otherwise empty themed slots; skip any line with unit_weight_g <= 0 or non-positive unit_price_cny; fill remaining cap by expected profit per charged gram while expected profit > 0; exclude any single unit whose physical or charged grams alone exceed 8500. Expected profit uses Phase 1 label tiers + FVF 13.25% + fixed fee $0.40 + ad 8% unless the caller passes other rates. No network, no database.

Exit when: node scripts/brain/brain-restock-selftest.mjs exits 0 and covers (a) over-cap refusal, (b) soft-cap-zero empty, (c) missing-weight skip, (d) trial reserve present on a healthy fill, (e) single-unit overweight excluded; phase 3 is Done.
Do not: import browser parcelPlanMath.js into the Edge bundle; call an API; edit brain-ebay-pulse; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/13-restock-parcel -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 — SQL self-test / check / rollback

```text
Do KK brain/restock-parcel phase 4. Parallel A.

Read: README + PHASES phase 4; the phase 2 migration; scripts/supabase/brain-push-selftest.sql or brain-sku-score-selftest.sql for style.

Do: Write scripts/supabase/brain-restock-selftest.sql (transactional DO block: cover function column shape, cash_cap non-null soft_cap shape, anon execute denial, ending RAISE EXCEPTION 'brain_restock_selftest_passed' so the transaction rolls back), brain-restock-check.sql (SELECT-only drift: candidate counts, soft_cap_usd, do-not-list leakage count, virtual-parent leakage count), brain-restock-rollback.sql (DROP FUNCTION IF EXISTS for brain_restock_cover and brain_restock_cash_cap; comment that a prefs seed row may remain).

Exit when: three SQL files exist; selftest ends with the rollback exception; check file has zero writes/DDL; phase 4 is Done.
Do not: run against live DB; edit Core.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/13-restock-parcel -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 — Loader (parcelProposal.ts)

```text
Do KK brain/restock-parcel phase 5. SOLO.

Read: README payload notes + PHASES phase 5; parcelProposalCore.ts; phase 2 migration; brainLog.ts insertDecision contract (do not rewrite it).

Do: Write supabase/functions/_shared/parcelProposal.ts importing ./parcelProposalCore.ts (explicit .ts extensions; import type only for SupabaseClient; zero node:* / runtime esm.sh). Load brain_restock_cover + brain_restock_cash_cap. Optional: fit fixedCny/perKgCny/volumeFactor/fxRate from recent parcel_imports (fail-open to Core fallbacks). Fail-open: brain_sku_scores overall (prefer higher score on ties; skip state excluded); v_brain_revive_board exclude next_action = propose_end OR package stop_restocking true. COMPUTE ONLY — never insertDecision, never upsert brain_notifications. Return { item, meta }. Quiet (item null) when zero cover candidates after filters. Soft-cap zero → one warn PulseItem, reason soft_cap_zero. Candidates but nothing fillable → warn empty_after_filters. Otherwise one action item theme restock, id restock-parcel, proposeOnly true, payload = { lines, physical_g, charged_g, cash_usd, soft_cap_usd, trial_slots, themed_slots, url: "/pages/admin/parcelImports.html#parcelPlanner", reason? }. Export one builder used by both mode and sensor. Zero marketplace / supplier imports. Document payload keys in the README if missing.

Exit when: file exists; no decision/notification writes; quiet / stop_restocking / score tie-break / fit fail-open coded; phase 5 is Done.
Do not: deploy; edit brain-ebay-pulse yet; invent a stop_restocking column on products; call insertDecision.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/13-restock-parcel -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 — Pulse mode + sensor + payload + levers

```text
Do KK brain/restock-parcel phase 6. SOLO.

Read: README + PHASES phase 6; brain-ebay-pulse/index.ts Mode union + early-return patterns (score/heartbeat/chat if present); brainPulseSensors.ts; brainPulseUtils.ts; parcelProposal.ts; brainLogCore.ts THEME_LEVERS; brainScoreCore.ts HERO_THEMES if present.

Do: (1) brain-ebay-pulse/index.ts — add "restock" to Mode; after auth, if mode === "restock", run the loader and return JSON BEFORE runAllSensors (compute-only — write zero notifications/decisions here). (2) brainPulseSensors.ts — add sensorRestockParcel calling the same loader; register in runAllSensors; return 0–1 items; never emit theme stock_sync. (3) brainPulseUtils.ts — add "restock" to PulseItem theme union; optional payload?: Record<string, unknown> on PulseItem; in buildNotificationRows keep the Plan 06 scoreCtx argument and build payload as { source, item_id, propose_only, generated_at, ...(item.payload || {}), ...scorePayload(item.sku, scoreCtx) } so restock lines land and sku_score keys are not wiped. (4) brainLogCore.ts — THEME_LEVERS.restock = "restock_parcel" so store buildProposalRow stamps the lever. (5) If HERO_THEMES exists, add "restock". Re-run node scripts/brain/brain-restock-selftest.mjs.

Exit when: mode early-returns compute-only; sensor wired; payload lines survive buildNotificationRows AND score meta still stamps when scoreCtx is passed; lever mapped for store proposals; selftest exits 0; phase 6 is Done.
Do not: deploy; write decisions from mode/sensor; drop scoreCtx / wipe scorePayload; send email or push; edit adminNav.js or parcelPlanner.js here; add a new Edge Function.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/13-restock-parcel -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 7 — Bell deep-link

```text
Do KK brain/restock-parcel phase 7. Parallel B.

Read: README + PHASES phase 7; js/shared/adminNav.js (BELL_THEME_PAGES and Confirm = stock_sync only).

Do: Add restock: '/pages/admin/parcelImports.html#parcelPlanner' to BELL_THEME_PAGES only. Do not add Confirm / safe-act UI for restock. Run node --check on the touched file.

Exit when: deep-link present; Confirm still stock_sync-only; node --check passes; phase 7 is Done.
Do not: edit pulse files; call brain-safe-act; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/13-restock-parcel -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 8 — Parcel Planner read-only panel

```text
Do KK brain/restock-parcel phase 8. Parallel B.

Read: README payload notes + PHASES phase 8; js/admin/parcelImports/ui/parcelPlanner.js; parcel planner API select patterns for brain_notifications if any.

Do: Render the latest brain_notifications row with theme restock (admin SELECT already allowed). Show each line's product, variant, qty, landed cost, expected profit, plus physical/charged weight, cash vs soft cap, trial slots, themed slots, and refusal reason when empty. If the row is missing, show a quiet empty state. Keep the existing 90-day suggestion list working. No button that places an order or checks out. State clearly that Brain does not order. node --check on touched JS.

Exit when: node --check passes; old suggestion list still renders; phase 8 is Done.
Do not: edit pulse files or adminNav.js; call a supplier; add Order.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/13-restock-parcel -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 — Ops runbook

```text
Do KK brain/restock-parcel phase 9. SOLO.

Read: README + PHASES phase 9; EVIDENCE.md template style from sibling plans if useful.

Do: Write docs/ops/brain-restock-parcel.md and link it from this plan README. Cover: cover formula (45d + 1.5×), hard 8.5 kg, soft $500 / 50% 30d profit, trial ~$50, quiet vs soft_cap_zero vs empty_after_filters, stop_restocking / propose_end exclusion, how to read the bell item and planner panel, mode:"restock" compute-only vs daily sensor + mode:"store" (decisions from store buildProposalRow), Node + SQL self-tests, check + rollback, that Justin places the supplier order himself outside Brain, that Plan 11 push is action-only so restock warns do not push.

Exit when: runbook exists and the README links it; phase 9 is Done.
Do not: change product caps in code; deploy; apply SQL.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/13-restock-parcel -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 — Apply SQL + self-test (GATED)

```text
Do KK brain/restock-parcel phase 10. SOLO.
**Auto-run-gated:** on — owner standing go 2026-12-07. Smojo uses the local CLI below.

Read: PHASES phase 10; migration 20261225; scripts/supabase/brain-restock-*.sql.

Do:
1. `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20261225_brain_restock_cover.sql` (never `supabase db push`).
2. `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-restock-selftest.sql --expect-error brain_restock_selftest_passed`.
3. Confirm anon cannot execute the new functions; record proofs in EVIDENCE.md.
Do not: deploy yet; post a bell item; call a supplier or marketplace.

Exit when: functions live; self-test rolled back; phase 10 Done.
On hard failure: `mark-phase.ps1 -Plan brain/13-restock-parcel -Phase 10 -Status "Blocked (<reason>)"` without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/13-restock-parcel -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 11 — Deploy + calibrate (GATED)

```text
Do KK brain/restock-parcel phase 11. SOLO.
**Auto-run-gated:** on — owner standing go 2026-12-07.

Read: PHASES phase 11; supabase/config.toml; invoke-brain-pulse.mjs.

Do:
1. Re-check function count (must not add a function).
2. `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` (never `functions download` in repo root).
3. Confirm unauthenticated POST fails closed.
4. `node scripts/supabase/invoke-brain-pulse.mjs --mode restock` (compute-only) and confirm 0 notification/decision writes; record calibration JSON in EVIDENCE.md.
Do not: run a live store yet; send email; order goods.

Exit when: deploy + calibrate recorded; phase 11 Done.
On hard failure: Blocked without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/13-restock-parcel -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 12 — Live store smoke (GATED)

```text
Do KK brain/restock-parcel phase 12. SOLO.
**Auto-run-gated:** on — owner standing go 2026-12-07 (zero marketplace writes, zero spend, zero customer email/push, zero push to main).

Read: PHASES phase 12; README Done-when.

Do: One non-dry `mode:"store"` (sensor must emit the restock item) via `invoke-brain-pulse.mjs --mode store`. Write EVIDENCE.md with bell id, theme `restock`, payload line count, `physical_g` and `charged_g` <= 8500, `cash_usd` <= both soft caps, trial reserve present (or explicit `soft_cap_zero` / `empty_after_filters` warn), decision id from the store proposal path (`lever` `restock_parcel`), and a note that no supplier or marketplace API was called. Run a second `mode:"store"` the same ET date and confirm the decision does not duplicate. Do not treat `mode:"restock"` alone as live proof.

Exit when: evidence complete; phase 12 Done.
On hard failure: Blocked without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/13-restock-parcel -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 13 — Indexes + plan close

```text
Do KK brain/restock-parcel phase 13. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/ops/brain-restock-parcel.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1–12 are Done and EVIDENCE has live smoke proof. Set Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README; Done (date) on both plan indexes and the roadmap row. Leave **Auto-run-gated** unchanged.

Exit when: those four say Done (date); phase 13 is Done.
Do not: mark Done if phase 12 has no evidence; start another plan.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/13-restock-parcel -Phase 13 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
