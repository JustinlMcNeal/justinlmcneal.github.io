# KK Brain — analytics views

**Goal:** Give sensors, scores and the Brain page one cheap SQL layer for per-SKU velocity, profit per unit, listing-health inputs, stock and days of cover, and ad spend versus contribution, then point the sensors at it behind a flag that stays off until a live compare matches.

**Done when:** Five `security_invoker` views exist, anon cannot select them, and authenticated has SELECT only; `brainPulseSensors.ts` reads them only when `act_type_enabled.analytics_views` is exactly true and otherwise keeps today's queries; a live EXPLAIN and an old-vs-new compare are in `EVIDENCE.md`; the flag is on only after the compare diff is zero; existing sensors and scores keep working; no new Edge function was added.

**Status:** Done (2026-12-14)

**Auto-chain:** off

**Gated phases:** 5, 6

**Auto-run-gated:** on

**Owner approval:** Justin, 2026-12-14 (t183u): next batch of 5 brain plans, done the same way as 42/45/31/50/39; auto-approve everything, ask nothing, use as little usage as possible. It does not lift DO-NOT-LIST, the frozen coin listings, no customer email or push, or no spend.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · scores [`../06-sku-score/README.md`](../06-sku-score/README.md) · market intel [`../33-market-intel/README.md`](../33-market-intel/README.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Audit 2026-12-14 (what changed and why)

Phases went from **16 to 6**.

| Finding | Change |
|---|---|
| 16 phases with separate baseline, five view, compare, sensor, mode, index and runbook jobs. | Merged into 6: promote and findings; view migrations and SQL checks; compare helper, sensor flag branch and modes; runbook; apply, deploy, EXPLAIN, compare and flag; push and close. Offline proofs are folded into each phase's exit. |
| Migration prefix `20270213` predates later plans. | Use `20270241` (free on 2026-12-14). |
| Plan 33 phase 5 lesson: new views kept default authenticated INSERT/UPDATE/DELETE grants. | Every view does `REVOKE ALL ... FROM PUBLIC, anon, authenticated` before `GRANT SELECT`, uses `security_invoker = true`, and the RLS audit must show no write grants. |
| Sensors and scores already read current views (`v_brain_sku_scores_heat`, plan 33 market views, plan 43 score views). | New views are additive. Do not drop or replace existing views, and keep the flag off until the compare diff is zero. |

## Locked decisions (audited 2026-12-14)

| Topic | Decision |
|---|---|
| Depends | Plans 05, 06, 09 Done; `brainLog.ts`, `brain_sku_scores`, `brain_settings` exist. |
| Views | `v_brain_sku_velocity`, `v_brain_sku_profit_unit`, `v_brain_listing_health`, `v_brain_sku_cover`, `v_brain_sku_ads`. All `security_invoker = true`. |
| Grants | `REVOKE ALL` from PUBLIC, anon, authenticated; `GRANT SELECT` to authenticated and service_role. |
| DO-NOT-LIST | Marketplace-facing views keep a row only when `ebay_do_not_list` is exactly false. A read error never becomes "none flagged". |
| Profit | Settled profit only (`complete` or `estimated_no_ad_fee`), single-SKU orders, consistent with plans 43 and 47. |
| Flag | `act_type_enabled.analytics_views` default false; sensors use old queries unless exactly true. Turn on only after a zero-diff compare. |
| Existing readers | Do not change existing view definitions or score reads. |
| Migration | Prefix `20270241`. |

## Constraints

- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. No `node:*` under `supabase/functions`. Never print secrets or buyer names. Back up before editing uncommitted files; never delete them.
- Do not touch plan 20 files, `products.html` or `listingDraft.js`. No marketplace writes.

## How to execute

Auto-chain and auto-run-gated are on. Slug `Do KK brain/analytics-views phase N`, one phase per job. Phase 6 pushes only named files from a temp worktree off `origin/main`, no force, then closes the plan.

## Phase 1 findings

Run 2026-12-14 (phase 1, read-only): plans 05, 06, 09 Done. `brainLog.ts`, `brain_sku_scores` and `brain_settings` exist. None of the five planned views exists yet. Migration prefix `20270241` free; no `20270213*` files exist. `analytics_views` flag not set. Only plan 20 is Active elsewhere and it does not edit `brain-ebay-pulse` or `brainPulseSensors.ts`. Plan 26 docs had earlier uncommitted edits; backed up to `%TEMP%\kk-backup-plan26-*` before rewrite.