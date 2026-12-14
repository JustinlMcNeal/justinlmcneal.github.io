# KK Brain — price, ads, and Best Offer optimizer

**Goal:** Automatically tune eBay price, ad rate and Best Offer settings (and, separately, the KK site price) from that channel's own sales and true profit, never below a hard profit floor, with capped ad rates and limited churn, keep a change only when settled profit improves, and restore losers.

**Done when:** A nightly job picks eligible listings, chooses one lever, computes a target that clears the hard floor, writes at most the nightly cap without Confirm, starts one experiment, restores the previous value when settled profit falls, keeps winners as champions and challenges them after 14 days; no listing has a text test (plan 49) and a price, ad or offer test at the same time; the eBay change never touches the KK site price; do-not-list and backorder SKUs and the protected coin promos and ads are never touched; live proofs are in `EVIDENCE.md`; every PHASES row is Done.

**Status:** Done (2026-12-13)

**Auto-chain:** off

**Gated phases:** 6, 7, 8

**Auto-run-gated:** on

**Owner approval:** Justin, 2026-12-13 8:02 PM ET (t179u): do plan 54 the same way as plans 47, 48, 49 and 52: audit and optimize for automation, efficiency, longevity, sales and profit; auto-approve everything including migrations, gated phases, live eBay price, ad-rate and Best Offer changes, and cap raises; ask nothing. It does not lift DO-NOT-LIST, site-only backorder, the profit floor, no customer email or push, or no spend.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · pricing acts [`../16-pricing-ads-acts/README.md`](../16-pricing-ads-acts/README.md) · true profit [`../47-ebay-order-finance-sync/README.md`](../47-ebay-order-finance-sync/README.md) · text optimizer [`../49-listing-text-optimizer/README.md`](../49-listing-text-optimizer/README.md) · experiment review [`../45-experiment-review/README.md`](../45-experiment-review/README.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Audit 2026-12-13 (what changed and why)

Phases went from **20 to 8**.

| Finding | Change |
|---|---|
| 20 phases with separate jobs for SQL checks, brief, lever choice, restore, site judge, champion, nightly job, catalog, runbook and offline proof. | Merged into 8: schema plus SQL checks; pure rules; auto write, restore and judge; nightly mode, cron, catalog and runbook; apply, deploy and schedule; live smoke and arm; push and close. |
| The live smoke and cron arm required plans 43, 44 and 45 Done. All are Not started. | Gate removed. Comps and traffic are marked absent. Judging uses the existing `brain_experiments` levers and the nightly evaluate job (cron 111), plus a minimal site-order profit read. |
| "No nightly listing-count cap and no dollar-movement cap" on the automatic path. | Replaced with caps: at most 3 writes per night and per lever daily caps (price 3, ads 2, Best Offer 2, site price 2), each price move at most 10% of the current price, and one change per lever per listing per 14 days. |
| Floor was "negative profit refused" with a $2 soft bar. | Hard floor: landed cost + eBay final value fee (13.25% + $0.40) + ad fee at the listing's ad rate + outbound label (actual or weight estimate) ; the price must leave at least the minimum margin of $1.00 or 10% of landed cost, whichever is larger. Missing landed cost or label refuses. Best Offer auto-accept and auto-decline stay at or above the floor. Never price at a loss. |
| No ad-rate ceiling or spend limit. | Max ad rate 10% for any raise (raises +2 points at most, never above 10%). Live today the highest stored `ebay_ad_rate_pct` is 13%, so an existing rate above 10% is never raised and is lowered only by the ads-lower rule; protected coin ads are never changed. Total ad exposure is capped: the sum of ad rates over advertised active listings may not rise above the baseline recorded at go-live plus 10%. No new campaigns. |
| No coordination with plan 49 text experiments. | A SKU with any open real experiment (including a plan 49 title test) is skipped; a SKU whose text changed in the last 7 days is skipped, and plan 49 already skips SKUs with an open experiment. |
| Existing live coin promos and ads. | Protected: campaigns 4743005716017, 4742943564017, 4813202156017 and promotions 1616568917307, 1616568972607, and the listings in them, are never changed by the ads or price lever. |
| Cron auth placeholder mentioned the service key. | New cron uses the `x-cron-secret` header with a placeholder (plan 47 lesson). |

## Why

Price, ad rate and Best Offer decide margin and conversion. Plan 16 only writes a requested target after Confirm. Using each channel's own settled profit (plan 47 true profit) and a hard floor lets the brain raise profit without selling at a loss.

## Locked decisions (audited 2026-12-13)

| Topic | Decision |
|---|---|
| Levers | eBay price, eBay ad rate, eBay Best Offer settings, and the KK site price. One lever on one SKU per write. Amazon stays off. |
| Channel separation | eBay decisions read eBay data only; site decisions read site data only. An eBay change never writes `products.price`; a site change never writes `ebay_price_cents`. No required gap between site and eBay price. |
| Eligible (eBay) | Flag on, `ebay_do_not_list` false (fail closed), active listing or offer id, sellable quantity above 0, not site-only backorder, no open real experiment on the SKU (any lever, including plan 49 title), no text change in the last 7 days, no change of the same lever in the last 14 days, not protected (coin promos and ads listed above). |
| Eligible (site) | `site_price_optimize_auto` on, active, price above 0, stock above 0, not backorder, same experiment and churn rules. |
| Rank | Lowest channel score first, then lowest trailing 90-day settled profit per unit for that channel. Then champions whose `next_challenge_at` passed. |
| Hard floor | `floor = landed + FVF (13.25% of price + $0.40) + ad fee (ad rate x price) + label`. Require `price - floor >= max($1.00, 10% of landed)`. Use `brainPriceFloor.ts` (`evaluatePriceFloor`, `minPriceForProfit`). Refuse missing landed cost or label. |
| Price target | Lower when 90-day units are low or profit per unit is under $2, toward own recent sold price (comps when stored); raise when units > 0, profit per unit >= $2 and recent sold prices sit above. Step = min(10% of price, distance to target), at least 1 cent; 5% when no target. Clamp to the floor. |
| Ads | Rate 0 calls `remove_listing_ad`. Positive rate 2.0 to 10.0 calls `set_listing_ad`. Lower the ad when profit per unit is under $2 or ad cost exceeds the profit of advertised sales. Raise by 2 points only with traffic evidence and floor cleared. Never a 0 bid. Never create or edit campaigns. Total ad exposure cap as in the audit. |
| Best Offer | Settings only: offers on, auto-accept, auto-decline. Auto-accept at or above the floor and below list price; auto-decline at the floor and below auto-accept. No inbound replies, no seller offers. |
| Away mode | Away mode skips automatic price, ad and site price writes, including restores; Best Offer setting changes still run. |
| Auto write | `brain-safe-act` mode `price_auto_apply`, cron secret or service role only (401 otherwise). Guards, read live value first, write one lever, read back, log before and after, start one experiment (`price`, `ads`, `ship_offer`; site price uses platform `site`). Idempotent: same SKU, lever and value never written twice; a retry re-reads the live value first. Retry 429/5xx up to 2 more times with backoff. Manual preview, Confirm and Undo stay, with the $25 and 5-listing manual caps. |
| Judge | Settled profit per unit over the window (plan 47 true profit, label-known). Keep only when above baseline and not negative. Restore the previous value on `revert`, profit fall or early harm, only if the live value still equals the written value. The 7-day manual undo window does not block restores. |
| Champion and challenger | Same rules as plan 49: keep stores champion and rests 14 days; a challenger that loses on profit restores the champion and is recorded lost; lost values are not retried. |
| Variations | Same price on all variant offers: apply to each. Differing prices: change only the picked offer. Unresolvable: skip. Ads are listing-level. |
| Flags and caps | Seed `ebay_price_optimize_auto`, `ebay_ads_optimize_auto`, `ebay_best_offer_optimize_auto`, `site_price_optimize_auto`, `amazon_price_optimize_auto` false; daily caps as above. Missing flag fails closed. |
| Tables | `brain_price_offer_champions`, `brain_price_offer_trials`, and a one-row `brain_price_offer_config` holding the ad-exposure baseline; RLS admin SELECT, service role ALL, anon revoked. |
| Cron | `brain-price-offer-optimize-daily`, 6:15 AM ET: `15 10,11 * * *` with the ET hour check, body `{"mode":"price_offer_optimize"}`, `x-cron-secret` placeholder, timeout 300000. Runs after plan 49 (4 AM ET) and experiment evaluation. |
| Host | `brain-ebay-pulse` mode `price_offer_optimize`, calls `price_auto_apply`. Leave `price_auto` refusing. Add no Edge function. |
| Health | Run failure, or a failed read-back after a write: one health decision and bell, dedupe `price-optimize-fail:<eastern_date>`. A failed note insert never changes a listing result. No buyer names. |
| Migration | Prefix `20270239`; phase 1 confirms it is free. |
| Model | None. Deterministic math. |

## Not this plan

- Copying prices across channels; Amazon prices; inbound Best Offer replies (plan 46); seller offers (plan 42); ending listings; new ad campaigns; scraping; title, description, image or quantity changes; customer email or push; spend.

## Constraints

- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. Migration written with `NOT APPLIED`, applied in phase 6.
- No `node:*` imports under `supabase/functions`. Never print secrets or buyer names. Never delete uncommitted files; back up before cleanup.
- Do not touch plan 20 files, crons 96, 97, 111, 113–117, `products.html` or `listingDraft.js`, or `ebay-manage-listing` / `ebay-manage-ads` code.

## How to execute

Auto-chain and auto-run-gated are on. Slug `Do KK brain/price-ads-offer-optimizer phase N`, one phase per job. Phase 8 pushes only named files from a temp worktree off `origin/main`, no force, then closes the plan.

## Phase 1 findings

Run 2026-12-13 (phase 1, read-only):

- Dependencies: plans 07, 09, 16, 17, 47, 49 Done. Plans 43, 44, 45 Not started (not required).
- Migration prefix `20270239`: free (no file). Existing `2027023x` files: `20270232`, `20270233`, `20270234`, `20270237`.
- Deployed Edge functions: 98 ACTIVE. This plan adds none.
- Required files exist: `brain-safe-act`, `brain-ebay-pulse`, `brainPriceAct.ts`, `brainPriceFloor.ts` (FVF 13.25% + $0.40, label estimate, `minPriceForProfit`), `brainPriceAuto.ts`, `brainAdsOfferDraft.ts`, `brainExperiment.ts`, `brainLog.ts`.
- Active eBay products: 30, none do-not-list, none site-only backorder. 25 have an ad rate above 0; sum of ad rates 246.0 points; highest 13%.
- Experiments: proposed rows exist for bundle (3), image (2), price (6); no active title experiment yet. Plan 49 cron 117 runs at 4 AM ET and may open title experiments tonight, so the open-experiment skip covers them.
- Plan 49 text trials table exists (`brain_listing_text_trials`), used for the 7-day recent-text-change skip.
- Crons: 96 `0 */2`, 97 `20 6`, 111 experiment eval `0 7,8`, 113 `*/2`, 114 `*/15`, 115 `*/10`, 116 `2-57/5`, 117 `0 8,9`; this plan adds one daily cron at 6:15 AM ET and changes none of them.
- Protected coin campaigns 4743005716017, 4742943564017, 4813202156017 and promotions 1616568917307, 1616568972607: not read or changed in phase 1; phase 7 reads them before and after the smoke.
- Active plans elsewhere: only plan 20 (waiting on owner); it does not list these files.
- Backups of the plan 54 docs and indexes before rewrite: `%TEMP%\kk-backup-plan54-*`.
- Secrets: checked by presence only, never printed.