# KK Brain — market intel

**Goal:** Store comps and demand from approved sources and official APIs only, and flag price-position and title-keyword gaps as proposals Justin can use, without scraping eBay and without moving a price or changing a listing.

**Done when:** `POLICY.md` names every allowed source and leaves both Apify actors unaccepted; `brain_market_comps` and `brain_market_imports` are live with admin-read RLS; price position, title-keyword gap and own-demand views exist; gap proposals are written as proposed decisions only; the phone paste screen works; live proofs are in `EVIDENCE.md`; every PHASES row is Done.

**Status:** Done (2026-12-14)

**Auto-chain:** off

**Gated phases:** 5, 6

**Auto-run-gated:** on

**Owner approval:** Justin, 2026-12-14 (t183u): next batch of 5 brain plans, done the same way as 42/45/31/50/39; auto-approve everything, ask nothing, use as little usage as possible. It does not lift DO-NOT-LIST, the frozen coin listings, no customer email or push, or no spend.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · learning loop [`../07-learning-loop/`](../07-learning-loop/) · sourcing [`../19-new-item-sourcing/`](../19-new-item-sourcing/) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Audit 2026-12-14 (what changed and why)

Phases went from **14 to 6**.

| Finding | Change |
|---|---|
| 14 phases with separate policy, table, three view, ingest, screen, mount, feeds, runbook and close jobs. | Merged into 6: promote and findings; policy, schema and SQL checks; views, ingest/void modes and gap proposals; phone screen, mount and runbook; apply, deploy and live paste proof; push and close. Offline proofs are folded into each phase's exit. |
| Migration prefix `20270220` predates later plans. | Use `20270240` (free on 2026-12-14). |
| Gap outputs could be read as instructions to reprice. | Gaps are written only as proposed decisions (propose-only). No price, title, ad or listing change is made by this plan. |

## Locked decisions (audited 2026-12-14)

| Topic | Decision |
|---|---|
| Depends | Plan 07 Done and `_shared/brainLog.ts` exists. |
| Allowed sources | Own orders and analytics (`v_ebay_product_recent_sales`, `analytics_daily`); official eBay APIs already authorized for our own account; a paste of a Seller Hub or Terapeak export Justin already downloaded. |
| Forbidden | Scraping eBay pages, Seller Hub HTML or Terapeak HTML; competitor crawls; both Apify actors; any HTTP fetch of eBay pages. |
| Output | Price position, title-keyword gaps and demand as views, plus propose-only decisions deduped per SKU per Eastern day. |
| No auto changes | No automatic price or listing changes. Plans 14, 16 and 19 may read the views as context only. |
| Frozen coins | Coins may be shown in views but no proposal targets KK-0067, KK-0069 or KK-0067-0069B. |
| DO-NOT-LIST | No proposal suggests listing a DO-NOT-LIST or backorder SKU on eBay. |
| RLS | Admin read, service write. Anon denied. |
| Host | Modes `comps_ingest` and `comps_void` on `brain-ebay-pulse`, admin or service only. No new Edge function. |
| Migration | Prefix `20270240`. |

## Constraints

- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. No `node:*` under `supabase/functions`. Never print secrets or buyer names. Back up before editing uncommitted files; never delete them.
- Do not touch plan 20 files, `products.html` or `listingDraft.js`. No marketplace writes.

## How to execute

Auto-chain and auto-run-gated are on. Slug `Do KK brain/market-intel phase N`, one phase per job. Phase 6 pushes only named files from a temp worktree off `origin/main`, no force, then closes the plan.

## Phase 1 findings

Run 2026-12-14 (phase 1, read-only): plan 07 Done; `_shared/brainLog.ts` exists. No market comps tables exist yet. Migration prefix `20270240` free. Only plan 20 is Active elsewhere and it does not edit `brain-ebay-pulse` or `pages/admin/brain.html`. Plan 33 docs had earlier uncommitted edits; backed up to `%TEMP%\kk-backup-plan33-*` before rewrite.