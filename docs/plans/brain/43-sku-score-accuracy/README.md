# KK Brain — SKU score accuracy

**Goal:** Make nightly SKU scores count the profit that actually happened (plan 47 true profit, plan 45 mixed-cart share rule), score the site as its own channel, and show why each score landed where it did, so ranking and listing choices by plans 49, 50 and 54 follow realized profit.

**Done when:** Multi-SKU settled orders allocate profit onto each mapped SKU without changing Orders-page profit; site rows can be scored from site orders and stay low confidence while volume is thin; Amazon stays unscored; overall weights scored platforms by trailing contribution; platform gaps of 20 or more write one proposed decision per SKU per Eastern day; the Scores tab shows confidence, profit-order count, units, subscores and the gap; a second same-day score run adds no duplicates; live proofs are in `EVIDENCE.md`; every PHASES row is Done.

**Status:** Done (2026-12-14)

**Auto-chain:** off

**Gated phases:** 5, 6

**Auto-run-gated:** on

**Owner approval:** Justin, 2026-12-14 (t183u): next batch of 5 brain plans, done the same way as 42/45/31/50/39; auto-approve everything, ask nothing, use as little usage as possible. It does not lift DO-NOT-LIST, site-only backorder, the frozen coin listings, no customer email or push, or no spend.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · prior scores [`../06-sku-score/README.md`](../06-sku-score/README.md) · true profit [`../47-ebay-order-finance-sync/README.md`](../47-ebay-order-finance-sync/README.md) · experiment review [`../45-experiment-review/README.md`](../45-experiment-review/README.md) · traffic follow-on [`../44-traffic-impressions/README.md`](../44-traffic-impressions/README.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Audit 2026-12-14 (what changed and why)

Phases went from **15 to 6**.

| Finding | Change |
|---|---|
| 15 phases with separate schema, SQL checks, math, loader, gaps, ranking, tab, runbook and offline proof jobs. | Merged into 6: promote and findings; schema and SQL checks; pure score math; loader, writer, gaps, ranking, tab and runbook; apply, deploy, dry run and live write; push and close. Offline proofs are folded into each phase's exit. |
| Plan 45 already implemented the mixed-cart share rule for experiments. | Reuse the same rule (line revenue share, quantity share when all revenue is 0) so scores and experiment verdicts agree. |
| Plan 47 made label-known settled profit available. | Profit subscores read settled profit from the plan 47 views; unknown-label orders are not treated as fully settled. |
| Scores feed plans 49, 50 and 54 ranking. | Keep weights 40/25/15/15/5 and `COEFFICIENTS_VERSION` `2026-12-v2`; impressions stay unwired until plan 44. |

## Locked decisions (audited 2026-12-14)

| Topic | Decision |
|---|---|
| Depends | Plans 06, 10, 17 Done. |
| Multi-SKU profit | Split a settled order's net profit across its mapped SKUs by line revenue (`quantity * COALESCE(post_discount_unit_price_cents, unit_price_cents)`); if all line revenue is 0, share by quantity. Same as plan 45. |
| Site | Score the site from site orders, separately; low confidence while thin. |
| Amazon | Unscored. |
| Overall | Weight scored platforms by trailing contribution. |
| Seasonal | `products.seasonal_quiet boolean NOT NULL DEFAULT false` plus admin setter; used by plan 50 season hold. |
| Gaps | Platform gap of 20 or more: one proposed decision per SKU per Eastern day, deduped. |
| Ranking | Ranking inputs expose confidence, units_90d and days_of_cover; severity order first. |
| Idempotency | One score row per SKU, platform and Eastern date; re-running the same day updates, never duplicates. |
| Health | Failed score run writes one health decision per Eastern day, dedupe `sku-score-fail:<date>`. |
| Schedule | Existing nightly score cron 110. No new cron. |
| Migration | Prefix `20270228`; phase 1 confirms it is free. |
| Frozen coins | Scores are read-only for listings; coins are scored but never changed by this plan. |

## Constraints

- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. No `node:*` under `supabase/functions`. Never print secrets or buyer names. Back up before editing uncommitted files; never delete them.
- Do not touch plan 20 files, crons 96, 97, 110 schedule, 111, 113–120, `products.html` or `listingDraft.js`. No marketplace writes.

## How to execute

Auto-chain and auto-run-gated are on. Slug `Do KK brain/sku-score-accuracy phase N`, one phase per job. Phase 6 pushes only named files from a temp worktree off `origin/main`, no force, then closes the plan.

## Phase 1 findings

Run 2026-12-14 (phase 1, read-only): plans 06, 10, 17, 45, 47 Done. Migration prefix `20270228` free. `products.seasonal_quiet` does not exist yet. Only plan 20 is Active elsewhere and does not list these files. Untracked plan docs backed up to `%TEMP%\kk-backup-plan43-*` before rewrite.