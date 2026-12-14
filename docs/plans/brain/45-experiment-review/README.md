# KK Brain — experiment review accuracy

**Goal:** Make the daily experiment review (cron 111) judge settled profit accurately and automatically, feed trustworthy keep/revert verdicts to the plan 49 and 54 optimizers, and show the team each verdict and waiting proposal.

**Done when:** Mixed-cart settled eBay profit is split onto each mapped SKU by the share rule while Orders-page profit stays unchanged; a thin window extends once, then closes `inconclusive` with `sample_below_floor`; a zero baseline cannot count as a 15% unit lift; a stockout seen on any nightly check stays contamination; a confirmed change matching a waiting proposal's SKU and lever starts it, while a different lever or an active experiment refuses; the Experiments tab shows waiting proposals and closed results with reasons; a morning note lists real closes and a quiet night writes none; a failed review writes one health decision; live proofs are in `EVIDENCE.md`; every PHASES row is Done.

**Status:** Done (2026-12-14)

**Auto-chain:** off

**Gated phases:** 5, 6

**Auto-run-gated:** on

**Owner approval:** Justin, 2026-12-13 11:21 PM ET (t182u): do the next 5 plans (42, 45, 31, 50, 39) the same way as 47/49/54, using as little usage as possible while still delivering a solid outcome; auto-approve everything including migrations, gated phases, live eBay writes for the plan's purpose and cap raises; ask nothing. It does not lift DO-NOT-LIST, site-only backorder, the frozen coin listings, no customer email or push, or no spend.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · learning loop [`../07-learning-loop/README.md`](../07-learning-loop/README.md) · text optimizer [`../49-listing-text-optimizer/README.md`](../49-listing-text-optimizer/README.md) · price optimizer [`../54-price-ads-offer-optimizer/README.md`](../54-price-ads-offer-optimizer/README.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Audit 2026-12-13 (what changed and why)

Phases went from **16 to 6**.

| Finding | Change |
|---|---|
| 16 phases with separate schema, SQL checks, verdict math, loader, morning note, impressions, matching, tab, runbook and offline proof jobs. | Merged into 6: promote and findings; schema, SQL checks and pure verdict math; loader, evaluator, morning note and health; matching proposal, tab and runbook; apply, deploy and evaluate; push and close. Offline proofs are folded into each phase's exit. |
| Dependency on plan 43 Done. Plan 43 is Not started. | Dropped. The share rule is implemented here directly (line revenue share, equal split when revenue is missing). |
| Impressions phase depended on plan 44 (Not started). | Dropped as a phase; verdicts use units and settled profit. Traffic can be added when plan 44 is Done. |
| "Undo stays manual, `auto_revert` stays false". | Kept for the review itself. Plans 49 and 54 already restore their own pipeline experiments; the review must not double-restore, so it leaves rows whose pipeline already set `auto_revert_executed`. |
| Plan 49/54 experiments are judged by this review. | Verdict reasons (`closed_reason`) are written so the plan 49/54 settle steps can read keep, revert, inconclusive and `sample_below_floor` reliably. |

## Locked decisions (audited 2026-12-13)

| Topic | Decision |
|---|---|
| Mixed carts | Include a settled eBay order containing the experiment SKU when every line is mapped. Split its refund-netted profit across SKUs by line revenue share (equal split if revenue is missing or zero). Single-SKU orders keep full-order profit. Orders-page profit views unchanged. |
| Thin sample | Window ended, no grace hold, no harm, no contamination, settled units below 2: extend once (up to the lever maximum). Still thin after that: close `inconclusive`, `closed_reason = sample_below_floor`. |
| Zero baseline | Baseline units per day 0: no keep through the 15% unit-lift rule. Keep only with no harm, window units >= 2 and profit per unit >= 0; `closed_reason = window_keep_from_zero_baseline`. |
| Stockout memory | Sellable qty <= 0 on any non-dry evaluate while active sets `policy_flags.stockout_seen = true`; restock does not clear it; window treated as contaminated. |
| Undo | Review never undoes; `auto_revert` stays false. Revert raises the existing action bell. Pipeline restores by plans 49/54 are left alone. |
| Matching proposal | A confirmed change proceeds when the SKU has no open real experiment, or its only open real row is `proposed` with the same canonical lever; after the write, activate that proposed row. Different lever or any active experiment refuses. Bundle members and image confirm follow the same rule. |
| Morning note | Non-dry review that closes at least one real experiment writes one note per Eastern date, dedupe `experiment-review:<date>`; updated if a later same-day run closes more. None on quiet nights, dry runs or test-only closes. |
| Health | Failed non-dry evaluate writes one health decision, dedupe `experiment-eval-fail:<date>`. |
| Day counts | `days_in`, `days_left`, `proposal_age_days` computed on Eastern dates in `v_brain_experiments_active` (`security_invoker = true`). |
| Schedule | Keep cron 111 `brain-experiment-eval-daily` (3:00 AM ET). No new cron. |
| Frozen coins | KK-0067, KK-0069 and KK-0067-0069B are never changed by this plan (review is read-and-judge only). |
| Migration | Prefix `20270230`; phase 1 confirms it is free. |
| Function cap | Add no Edge function. |

## Constraints

- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. No `node:*` under `supabase/functions`. Never print secrets or buyer names. Back up before editing uncommitted files; never delete them.
- Do not touch plan 20 files, crons 96, 97, 111 schedule, 113–119, `products.html` or `listingDraft.js`.

## How to execute

Auto-chain and auto-run-gated are on. Slug `Do KK brain/experiment-review phase N`, one phase per job. Phase 6 pushes only named files from a temp worktree off `origin/main`, no force, then closes the plan.

## Phase 1 findings

Run 2026-12-13 (phase 1, read-only): plans 07, 10, 42, 49, 54 Done; plans 43 and 44 Not started (not required). Migration prefix `20270230` free. `brain_experiments`: 11 proposed, 23 cancelled, 5 reverted, none active. Only plan 20 is Active elsewhere and does not list these files. Shared files touched: `brain-ebay-pulse` (evaluate mode) and `brain-safe-act` (matching proposal); `adminNav.js` and `brainPulseSensors.ts` untouched.