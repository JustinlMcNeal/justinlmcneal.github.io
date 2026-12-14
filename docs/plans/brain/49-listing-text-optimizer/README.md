# KK Brain — title and listing text optimizer

**Goal:** Automatically improve eBay titles and descriptions for settled profit: draft from sales, profit, scores and past results, check the text for IP/VeRO, policy and accuracy, write one change per listing without Confirm, judge it on true profit, revert losers, and limit churn so eBay does not penalize frequent revisions.

**Done when:** A nightly job picks eligible single-SKU eBay listings, drafts one title or one description, refuses unsafe, stuffed, inaccurate or repeated text, writes at most the daily cap, starts one experiment, restores the previous text when profit clearly falls, keeps a winning text as champion, and after a 14-day rest tries one new version against the champion; a lost fingerprint is not retried; a listing gets at most one forward text revision per 14 days; live proofs are in `EVIDENCE.md`; every PHASES row is Done.

**Status:** Done (2026-12-13)

**Auto-chain:** off

**Gated phases:** 6, 7, 8

**Auto-run-gated:** on

**Owner approval:** Justin, 2026-12-13 8:02 PM ET (t179u): do plan 49 the same way as plans 47, 48 and 52: audit and optimize for automation, efficiency, longevity, sales and profit; auto-approve everything including migrations, gated phases, live eBay title and description revisions, and raising caps as needed; ask nothing. It does not lift DO-NOT-LIST, site-only backorder, real-item accuracy, IP/VeRO rules, no customer email or push, or no spend.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · listing acts [`../14-listing-acts/README.md`](../14-listing-acts/README.md) · listing creation [`../28-listing-creation-pipeline/README.md`](../28-listing-creation-pipeline/README.md) · orders and true profit [`../47-ebay-order-finance-sync/README.md`](../47-ebay-order-finance-sync/README.md) · learning loop [`../07-learning-loop/README.md`](../07-learning-loop/README.md) · experiment review [`../45-experiment-review/README.md`](../45-experiment-review/README.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Audit 2026-12-13 (what changed and why)

Phases went from **19 to 8**.

| Finding | Change |
|---|---|
| 19 phases, with separate jobs for SQL checks, data brief, model draft, restore, champion update, catalog, runbook and offline proof. | Merged into 8: schema plus SQL checks; pure rules; draft, guards, auto write and restore; nightly mode, cron, catalog and runbook; apply, deploy and schedule; live smoke and arm; push and close. |
| The live smoke required plans 43, 44 and 45 Done. All three are Not started. | Removed that gate. The brief marks comps (plan 33) and traffic (plan 44) absent. Judging uses the existing `brain_experiments` title lever and the nightly `evaluate` job (cron 111); only the minimal profit comparison is folded in, not plan 45. |
| No IP/VeRO, keyword-stuffing or accuracy checks beyond the deny-list phrases. | Draft validation adds: IP/VeRO matcher (brands and licensed characters, "genuine Apple"/Apple logo, car brands, military terms, replica coins), reuse of plan 52 `matchIpRisk`; no repeated word more than twice, no ALL CAPS words, no promotional claims ("best", "cheap", "free shipping" unless true, "L@@K"), no URLs, phone numbers or emails, no HTML in titles; every material, size, color or count word in the draft must appear in the product data or live text (accuracy); title 80 characters or fewer on a word boundary. |
| No churn limit beyond the nightly cap. | At most one forward text revision per listing per 14 days (restores do not count), at most 3 writes per night, `daily_caps.ebay_listing_text_auto` 3 (auto-raised only if needed and never above 5). |
| Cron auth via service key. | New cron uses the `x-cron-secret` header (plan 47 lesson: the service key went stale). The repo files `SETUP_EBAY_SYNC_CRON.sql` and `SETUP_EBAY_FINANCES_CRON.sql` are updated to the same header with placeholders and pushed with this plan. |
| Variation groups: 15 of 30 active eBay products are groups. | Still skipped (group text edits are riskier); recorded as a follow-on. |

## Why

Titles and descriptions decide search visibility and conversion, and plan 14 only drafts a template from the product name. Judging on settled profit (plan 47 true profit, label-known) keeps changes that earn and reverts those that lose.

## Locked decisions (audited 2026-12-13)

| Topic | Decision |
|---|---|
| Channel | eBay only. Do not change the site product name. |
| Eligible | Active eBay listing, `ebay_do_not_list` false (fail closed, also by `brainListingGuard` deny codes), not site-only backorder, no `ebay_item_group_key`, sellable quantity above 0, no open real experiment on the SKU, no forward text revision in the last 14 days, and not changed by a person on eBay since our last write (live text must equal our recorded text, else skip `edited_elsewhere`). |
| Rank | Lowest eBay score first, then lowest trailing 90-day settled profit per unit. Then champions whose `next_challenge_at` passed. At most 3 writes per night. |
| Lever | One field per write: `ebay_title` or `ebay_description`. Title first; description when the title champion is set or the title draft is refused. Never price, ads, images, aspects or quantity in the same write; quantity sent is the live quantity read by `get_item` only if the update requires it, never changed. |
| Brief | Live text from `get_item`, product name, variant options, item specifics (plan 28), SKU, eBay score and why, trailing 90-day units and settled profit (`v_ebay_order_profit`, plan 47 label-known rule), kept and lost fingerprints, own recent sold prices. Comps and traffic marked absent when no table exists. Never invent counts. No scraping. |
| Draft | Existing OpenAI chat path (as `ebay-ai-autofill`), one field. Model failure skips the SKU; no template fallback. Skip new drafts when `usage_week_pct` is null or at least 70; restores still run. |
| Validation | Title 80 characters or fewer; strip URLs; refuse empty, unchanged, deny-list phrases, IP/VeRO terms, keyword stuffing, promotional claims, contact info, inaccurate attributes, and a fingerprint that reverted or lost to the champion. |
| Guards | Kill switch `acts_enabled`, `act_type_enabled.ebay_listing_text_auto`, daily cap, `get_item` before write, do-not-list fail closed, no end or delete actions. |
| Auto write | `brain-safe-act` mode `listing_auto`, cron secret or service role only (401 otherwise). Logs before and after, writes one field, reads back, proposes and activates one title-lever experiment with `windowFor('title')`. Idempotent: the same SKU, lever and fingerprint is never written twice; a retry after a write re-reads `get_item` before writing again. Retries on 429/5xx up to 2 more times with backoff. The manual preview, Confirm and Undo path stays. |
| Judge | On settled profit per unit over the experiment window using the existing evaluate job. `revert` or early harm restores `before_text` only if live text still equals `after_text`, and marks `auto_revert_executed`. |
| Champion | After `keep`, store the text as champion with profit per unit and set `next_challenge_at` 14 days later. After `inconclusive`, keep live text and rest 14 days. |
| Challenger | One new fingerprint against the champion. Loses (restore champion, record lost) when it closes `revert`, or `keep`/`inconclusive` with lower profit per unit than the champion. Otherwise it becomes champion or rests. |
| Tables | `brain_listing_text_champions` and `brain_listing_text_trials`; RLS admin SELECT, service role ALL, anon revoked. |
| Flag and cap | Seed `ebay_listing_text_auto` false, `daily_caps.ebay_listing_text_auto` 3; set true after the live smoke. |
| Cron | `brain-listing-text-optimize-daily`, 4:00 AM ET: `0 8,9 * * *` with the ET hour check, body `{"mode":"listing_text_optimize"}`, `x-cron-secret` header with placeholder, timeout 120000. |
| Host | `brain-ebay-pulse` mode `listing_text_optimize`, cron secret, calls `listing_auto`. Add no Edge function. |
| Health | Run failure, or three model or validation failures in one run: one health decision and bell, dedupe `listing-text-optimize-fail:<eastern_date>`. A failed read-back after write also writes it. A failed note insert never changes a listing result. No buyer names. |
| Migration | Prefix `20270234`; phase 1 confirms it is free. |

## Not this plan

- Variation-group text edits; price, ads, images, aspects or quantity changes; site product names; Amazon; scraping; plan 45 review UI; customer email or push; spend.

## Constraints

- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. Migration written with `NOT APPLIED`, applied in phase 6.
- No `node:*` imports under `supabase/functions`. Never print secrets or buyer names. Never delete uncommitted files; back up before cleanup.
- Do not touch plan 20 files, crons 96, 97, 113–116, `products.html` or `listingDraft.js`.

## How to execute

Auto-chain and auto-run-gated are on. Slug `Do KK brain/listing-text-optimizer phase N`, one phase per job. Phase 8 pushes only named files from a temp worktree off `origin/main`, no force, then closes the plan.

## Phase 1 findings

Run 2026-12-13 (phase 1, read-only):

- Dependencies: plans 07, 09, 14, 28, 47, 48, 52 Done. Plans 33, 43, 44, 45 Not started (not required; comps and traffic are marked absent).
- Migration prefix `20270234`: free (no file). Existing `2027023x` files: `20270232` (47), `20270233` (48), `20270237` (52).
- Deployed Edge functions: 98 ACTIVE. This plan adds none.
- Required files exist: `brain-safe-act`, `brain-ebay-pulse`, `brainListingDraft.ts` (`EBAY_TITLE_MAX` 80), `brainListingAct.ts`, `brainExperiment.ts`, `brainLog.ts`, `listingCreateAfterReceiveCore.ts` (`matchIpRisk`).
- Flags: `act_type_enabled.ebay_listing_text` exists (manual path); `ebay_listing_text_auto` does not exist yet. `daily_caps.ebay_listing_text` is 10000. `acts_enabled` true, `away_mode` false, `usage_week_pct` 26.2.
- Active eBay products: 30, of which 15 are variation groups (skipped) and 15 are single-SKU, none site-only backorder, none do-not-list.
- `brain_experiments` has a `title` lever (1 cancelled, 1 reverted); the nightly evaluate job is cron 111.
- Comps and traffic tables: none found (`brain_market_comps` absent), so the brief marks them absent.
- Model path: existing OpenAI calls in `ebay-ai-autofill` and similar functions.
- Crons: 96 `0 */2`, 97 `20 6`, 113 `*/2`, 114 `*/15`, 115 `*/10`, 116 `2-57/5`, all active; 96, 97 and 116 send `x-cron-secret`. This plan adds one daily cron and changes none of them.
- Setup files: `SETUP_EBAY_SYNC_CRON.sql` and `SETUP_EBAY_FINANCES_CRON.sql` now show the `x-cron-secret` header with `<CRON_SECRET>` and a `<SUPABASE_ANON_KEY>` bearer placeholder (uncommitted working-tree edits from plan 47 were backed up to `%TEMP%\kk-backup-plan49-*` first and kept).
- Active plans elsewhere: only plan 20 (waiting on owner); it does not list these files.
- Secrets: checked by presence only, never printed.