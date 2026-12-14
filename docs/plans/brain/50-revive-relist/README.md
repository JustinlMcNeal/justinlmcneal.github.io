# KK Brain — revive and relist proposals

**Goal:** For a quiet SKU, start the next applicable listing fix automatically through the existing optimizers (plans 49 and 54), count a try only after the change ran, and propose an end only after applied tries fail. Revive never ends a listing.

**Done when:** A quiet eligible SKU starts the next applicable lever; the title step starts the plan 49 optimizer; price, ads and Best Offer steps start the plan 54 optimizer when its auto flag is on; a waiting proposal is not counted as a try; a seasonal item is held before the first price step; propose-end stays a proposal and needs at least one applied try; frozen coins, do-not-list and backorder SKUs are never touched; live proof is in `EVIDENCE.md`; every PHASES row is Done.

**Status:** Done (2026-12-14)

**Auto-chain:** off

**Gated phases:** 5, 6

**Auto-run-gated:** on

**Owner approval:** Justin, 2026-12-13 11:21 PM ET (t182u): do the next 5 plans (42, 45, 31, 50, 39) the same way as 47/49/54, using as little usage as possible while still delivering a solid outcome; auto-approve everything including migrations, gated phases, live eBay writes for the plan's purpose and cap raises; ask nothing. It does not lift DO-NOT-LIST, site-only backorder, the frozen coin listings, the profit floor, no customer email or push, or no spend.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · revive [`../08-revive-workflow/README.md`](../08-revive-workflow/README.md) · text optimizer [`../49-listing-text-optimizer/README.md`](../49-listing-text-optimizer/README.md) · price optimizer [`../54-price-ads-offer-optimizer/README.md`](../54-price-ads-offer-optimizer/README.md) · experiment review [`../45-experiment-review/README.md`](../45-experiment-review/README.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Audit 2026-12-14 (what changed and why)

Phases went from **16 to 6**.

| Finding | Change |
|---|---|
| 16 phases with separate schema, SQL checks, rules, season/traffic, applied tries, graduation, nightly pass, catalog, runbook and offline proof jobs. | Merged into 6: promote and findings; board view and SQL checks; pure revive rules; revive pass, catalog and runbook; apply, deploy and dry run; push and close. Offline proofs are folded into each phase's exit. |
| Plans 49 and 54 are now Done and apply changes automatically; plan 45 judges them. | Revive hands the title step to plan 49 and price, ads and Best Offer steps to plan 54, which keep their own floors, caps, churn limits and restores. Revive itself writes no listing. |
| Traffic order depended on plan 44 (Not started). | Keep the current checklist order; traffic labels are used only when plan 44 stores them. |
| Revive could collide with optimizer experiments. | A SKU with any open real experiment is skipped unless it is the matching proposed row the step will activate (plan 45 match rule). |
| Frozen coins. | KK-0067, KK-0069 and KK-0067-0069B are never selected. |

## Locked decisions (audited 2026-12-14)

| Topic | Decision |
|---|---|
| Start gates | Active eBay status, do-not-list fail closed, backorder skip, not a frozen coin, listing age at least 90 days, sellable quantity above 0, zero non-cancelled eBay sales in 30 and 90 days, no blocking open experiment. |
| Rank and cap | Worst eBay score first, SKU ascending tie-break, at most 5 new actions per nightly pass. |
| Season first | Before step 1, hold a seasonal quiet or out-of-season SKU with `keep_watching`; no price step while held. |
| Title step | Plan 49 optimizer for that SKU when `ebay_listing_text_auto` is true; it may activate the matching proposed title row. |
| Other levers | Price, ads, Best Offer through plan 54 only when that family's auto flag is on; otherwise keep the proposal. Bundle and image stay proposals. An image proposal with no apply path ages out as `image_apply_unavailable`, not a try. |
| Tried | Counted only when status is `active`, `kept`, `reverted` or `inconclusive` and the change was applied. Proposed, cancelled, expired or skipped is not a try. |
| Graduation | On a non-cancelled eBay sale. A keep with no sale waits 14 days, then continues to the next lever. |
| Propose end | Only when no open step remains and at least one applied try exists. Package: tried steps, sellable quantity, `stop_restocking`, site fire-sale option. 30-day dismiss cooldown. Never withdraw, delete or end. |
| Judge | Verdicts come from plan 45's review on settled profit. |
| Schedule | Revive pass stays inside `mode:"evaluate"` (cron 111). No new cron. |
| Health | Failed revive pass writes one health decision per Eastern day, dedupe `revive-fail:<date>`. |
| Idempotency | One revive action per SKU per lever per pass; re-running a pass does not duplicate proposals. |
| Board | `v_brain_revive_board` (`security_invoker = true`) gains `current_applied`. |
| Migration | Prefix `20270235`; phase 1 confirms it is free. |

## Constraints

- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. No `node:*` under `supabase/functions`. Never print secrets or buyer names. Back up before editing uncommitted files; never delete them.
- Do not touch plan 20 files, crons 96, 97, 111 schedule, 113–120, `products.html` or `listingDraft.js`. Never end a listing.

## How to execute

Auto-chain and auto-run-gated are on. Slug `Do KK brain/revive-relist phase N`, one phase per job. Phase 6 pushes only named files from a temp worktree off `origin/main`, no force, then closes the plan.

## Phase 1 findings

Run 2026-12-14 (phase 1, read-only): plans 07, 08, 45, 49, 54 Done; plan 44 Not started (traffic order stays checklist order). Migration prefix `20270235` free. `brainReviveCore.ts` and `brainRevive.ts` exist. 13 proposed experiment rows exist; 34 revive decisions exist. Only plan 20 is Active elsewhere and does not list these files. Crons 111–120 present; this plan adds none. Untracked plan docs backed up to `%TEMP%\kk-backup-plan50-*` before rewrite.