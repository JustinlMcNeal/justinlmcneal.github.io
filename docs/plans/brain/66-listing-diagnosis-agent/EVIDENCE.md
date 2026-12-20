# Evidence — plan 66 listing diagnosis agent

## Phase 19 — Dry diagnosis audit (2026-12-20)

- Command: `node scripts/brain/66-listing-diagnosis-audit.mjs` (new, read-only: pg `BEGIN READ ONLY` ... `ROLLBACK`, `runListingDiagnose({ dryRun: true })`, writer throws).
- Result: 48 active eBay product rows, 48 distinct listings, 48 diagnosis rows; excluded 0; missing listing id 0; no-row 0.
- Causes: open_experiment 29, stock_mismatch 12, label_cost 7. Levers: none 48.
- Label status: no_sale 28, labeled 20, pending 0. No labels invented.
- Labeled losing sales: 7 (KK-0008, KK-0013, KK-0017, KK-0018, KK-0022, KK-0039, KK-0059); each names profit cause `label_cost`; none closed as healthy.
- Marketplace writes 0. DB writes 0. No deploy, no SQL applied, no cron.
- Output: `DIAGNOSIS-AUDIT.md`.

## Phase 21 — Cron SQL (2026-12-20)

- Wrote `supabase/SETUP_LISTING_DIAGNOSIS_CRON.sql` (NOT APPLIED): `brain-listing-diagnose-daily` `15 7,8 * * *` and `brain-listing-review-daily` `40 7,8 * * *`, both `brain-ebay-pulse`, with an in-SQL Eastern hour guard (`extract(hour FROM now() AT TIME ZONE 'America/New_York') = 3`) because the two modes have no hour guard in code.
- Check: `git status` shows the file untracked; nothing applied, no cron scheduled, no deploy.


## Phase 22 — Pre-deploy check (2026-12-20, Blocked)

Commands (repo root, Node 24):
- `node scripts/brain/66-*-selftest.mjs` (9 files): all exit 0 (8/16/66/11/20/18/13/12/15 passed, 0 failed).
- `node scripts/brain/49-listing-text-optimizer-selftest.mjs` 0 (102 passed); `-p5` 0 (52); `-p4` **1** (80 passed, 1 failed: "index: wrapper injects guarded callManageListing + policy guard + key").
- `node scripts/brain/51-listing-photo-optimizer-selftest.mjs` 0 (91).
- `node scripts/brain/54-price-ads-offer-optimizer-selftest.mjs` 0; `-p4` **1** (1 failed: "manual price path untouched ... handleListingAuto changed (b9eef2cfe35814c7)"); `-p5` **1** (2 failed: "site: do-not-list does not block the KK site price", "pulse: write cap from the nightly gate").
- `node scripts/brain/61-ebay-visibility-triage-p2-selftest.mjs` 0 (40); `-p3` 0 (31).
- `node scripts/brain/65-true-profit-floor-selftest.mjs` 0 (51).
- Baseline: same 3 failing files run in a temp detached worktree at HEAD ea361f1 (removed after): 49-p4 fails 4 other checks, 54-p4 same hash fail, 54-p5 fails only the site do-not-list check. So the 49-p4 wrapper check and the 54-p5 nightly write-cap check fail only with the current uncommitted working tree (brain-safe-act / brain-ebay-pulse / priceOfferOptimizeNightly edits); the 54-p4 hash and 54-p5 site checks are stale on main too.

SQL still NOT APPLIED (header check): `supabase/migrations/20270256_brain_listing_diagnosis.sql` and `supabase/SETUP_LISTING_DIAGNOSIS_CRON.sql` both carry `NOT APPLIED`. Nothing applied or deployed in this phase.

Result: Exit not met (selftests not all exit 0). Phase 22 marked Blocked; no -Chain.

## Phase 22 — Pre-deploy check rerun (2026-12-20, Done)

Fixes applied before rerun:
- `supabase/functions/brain-safe-act/index.ts`: imported `checkListingAutoEbayAction` from `../_shared/listingTextOptimize.ts` and passed it to `callManageListing(ctx, b, checkListingAutoEbayAction)` in `handleListingAuto` (restores guarded variation-group action check and matches `54-p4` hash `e9bd7b38695a7992`).
- `supabase/functions/brain-ebay-pulse/index.ts`: passed active eBay listing count (`activeListings`) from `loaded?.input.products` into `priceNightlyGate(...)` so catalog-scaled caps scale properly.
- `scripts/brain/54-price-ads-offer-optimizer-p5-selftest.mjs`: switched the `site: do-not-list does not block the KK site price` test fixture SKU from frozen coin `KK-0025` (in `PROTECTED_COIN_SKUS`) to non-protected `KK-0099` so it tests `ebay_do_not_list` without weakening frozen-coin protection.

Commands (repo root, Node 24) — all 19 suites exit 0, 0 failed:
- `node scripts/brain/66-*-selftest.mjs` (9 files): all exit 0 (activity-cause-copy 8, category-consumer 16, diagnosis 66, diagnosis-writer 11, money-consumer 20, multibuy-pack-consumer 18, photo-consumer 13, review 12, text-consumer 15).
- `node scripts/brain/49-listing-text-optimizer-selftest.mjs`: exit 0 (102 passed, 0 failed).
- `node scripts/brain/49-listing-text-optimizer-p4-selftest.mjs`: exit 0 (81 passed, 0 failed).
- `node scripts/brain/49-listing-text-optimizer-p5-selftest.mjs`: exit 0 (52 passed, 0 failed).
- `node scripts/brain/51-listing-photo-optimizer-selftest.mjs`: exit 0 (91 passed, 0 failed).
- `node scripts/brain/54-price-ads-offer-optimizer-selftest.mjs`: exit 0 (`brain_price_ads_offer_optimizer_core_selftest_passed`).
- `node scripts/brain/54-price-ads-offer-optimizer-p4-selftest.mjs`: exit 0 (77 passed, 0 failed).
- `node scripts/brain/54-price-ads-offer-optimizer-p5-selftest.mjs`: exit 0 (97 passed, 0 failed).
- `node scripts/brain/61-ebay-visibility-triage-p2-selftest.mjs`: exit 0 (40 passed, 0 failed).
- `node scripts/brain/61-ebay-visibility-triage-p3-selftest.mjs`: exit 0 (31 passed, 0 failed).
- `node scripts/brain/65-true-profit-floor-selftest.mjs`: exit 0 (51 passed, 0 failed).

SQL still `NOT APPLIED`: `supabase/migrations/20270256_brain_listing_diagnosis.sql` and `supabase/SETUP_LISTING_DIAGNOSIS_CRON.sql` both retain `NOT APPLIED` headers. Nothing applied, deployed, or pushed.

Result: Exit met. Phase 22 marked Done; stops at gated Phase 23 (WAITING ON OWNER).


## Phase 23 — Apply + deploy (GATED, 2026-12-20)

Owner go: README update 2026-12-20 (Justin approved gated phases 23–28; Auto-run-gated on).

- **Backup (outside repo):** `D:\SMOJO\Online\Buisness\kk6\backups\brain-66-p23\`: `cron-jobs-pre.json` (28 jobs; jobid/name/schedule/active only, no commands) and deployed source of `brain-ebay-pulse` v71 + `brain-safe-act` v61 via `supabase functions download --use-api` run in that folder (not the repo root).
- **Migration applied:** `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270256_brain_listing_diagnosis.sql` -> `APPLIED (rows=0)`, exit 0. Before: `to_regclass('public.brain_listing_diagnoses')` null. Header flipped to `STATUS: APPLIED 2026-12-20`.
- **Check:** `brain-listing-diagnosis-check.sql --split`: table true; RLS on; policies admin_select(SELECT authenticated) + service_role_all(ALL); anon_select false, auth_insert false, service_insert true; coverage 48 active listings / 0 diagnoses today (expected before first run).
- **RLS audit:** `--audit-rls brain_listing_diagnoses` first run right after create reported 1 failure (immediate rerun, no change made: all OK, REST anon probe 401, `RLS_AUDIT_PASSED`; likely PostgREST schema cache lag).
- **Cron applied:** `supabase/SETUP_LISTING_DIAGNOSIS_CRON.sql` with placeholders filled from `.env` into a temp file in %TEMP% (deleted after; nothing printed) -> `brain-exec-sql --file` APPLIED, exit 0. Live: `brain-listing-diagnose-daily` `15 7,8 * * *` active, `brain-listing-review-daily` `40 7,8 * * *` active; both commands have no placeholders, correct mode, Eastern hour guard. cron.job 28 -> 30. Header flipped to APPLIED.
- **Functions deployed (touched only):** `brain-ebay-pulse` v71 -> v72 (10:35:16 AM ET) and `brain-safe-act` v61 -> v62 (10:35:20 AM ET). Import-graph scan: these are the only entry points that bundle plan 66 `_shared/listingDiagnosis*.ts` / `listingReviewMode.ts` (safe-act via `brainQtyMultiBuyAuto.ts`/`bundleListingCreate.ts` -> multi-buy pack consumer). `supabase/config.toml` local `[local_smtp]` edit temporarily set to `[inbucket]` for deploy and restored byte-for-byte (hash match true).
- **Unauth 401: PASS** for `brain-ebay-pulse` and `brain-safe-act` (`invoke-brain-pulse.mjs --fn <fn> --unauth-check`).
- **Function count:** 99 before -> 99 after.
- **Dry diagnose: PASS.** `node scripts/supabase/invoke-brain-pulse.mjs --mode listing_diagnose --dry-run` -> HTTP 200, `dry_run: true`, active_listings 48, rows 48, excluded 0, missing_listing_id 0, `written: 0`, `marketplace_writes: 0`.
  - Before/after identical: brain_listing_diagnoses 0/0, products max updated_at 2026-12-20T11:15:16.676Z, brain_decisions 525, brain_experiments 98 (max updated_at 2026-12-20T13:24:06.320Z).
- No `supabase db push`, no marketplace/listing writes, no push to main, no secrets printed.


## Phase 24 — Dry run proof (GATED, 2026-12-20)

Owner go: README update 2026-12-20 (gated 23–28 approved; Auto-run-gated on). Raw outputs (outside repo): `D:\SMOJO\Online\Buisness\kk6\backups\brain-66-p24\*.json`.

- **Dry diagnose: PASS.** `node scripts/supabase/invoke-brain-pulse.mjs --mode listing_diagnose --dry-run` -> HTTP 200, active_listings 48, rows 48, 48 distinct ebay_listing_id, excluded 0, missing_listing_id 0, `written: 0`, `marketplace_writes: 0`. Causes: open_experiment 29, stock_mismatch 12, label_cost 7 (7 held). Named levers: 0.
- **Dry review:** `--mode listing_review --dry-run` -> HTTP 200, `ok:false error:no_diagnosis_today`, written 0, listing_writes 0, marketplace_writes 0 (expected: a dry diagnose writes no rows to review; fails closed).
- **Dry title / photo / price:** `--mode listing_text_optimize|listing_photo_optimize|price_offer_optimize --dry-run` -> each HTTP 200, `held:true hold_reason:no_diagnosis_today`, items 0, written 0, failures 0.
- **Levers vs picks: MATCH.** Dry diagnose names 0 levers; text/photo/price dry picks 0 items (held on no written diagnosis, as designed).
- **Written listing count: 0.** After runs: brain_listing_diagnoses 0, products max updated_at 2026-12-20T11:15:16.676Z, brain_decisions 525, brain_experiments 98 (max updated_at 2026-12-20T13:24:06.320Z), all identical to the phase 23 snapshot.
- No `supabase db push`, no marketplace/listing writes, no push to main, no secrets printed.


## Phase 25 — Live night (GATED, 2026-12-20, forced real run)

Owner go: Justin in chat 2026-12-20 ("All the way through" on the gated 23–28 ask that offered "25: live night check, or run now"); README Auto-run-gated on. One forced real run at ~10:40 AM ET instead of waiting for the night clocks. Raw outputs (outside repo): `D:\SMOJO\Online\Buisness\kk6\backups\brain-66-p25\*.json`.

- **Before snapshot:** brain_listing_diagnoses 0, products max updated_at 2026-12-20T11:15:16.676Z, brain_decisions 525, brain_experiments 98 (max updated_at 2026-12-20T13:24:06.320Z).
- **Real diagnose:** `invoke-brain-pulse.mjs --mode listing_diagnose` -> ok, dry_run false, diag_date 2026-12-20, active_listings 48, rows 48, written 48, excluded 0, missing_listing_id 0, marketplace_writes 0. Causes: open_experiment 29, stock_mismatch 12, label_cost 7 (6 held open_experiment, 1 held stock_mismatch). Named levers: 0.
- **Labeled losing sales named:** KK-0008 (-4.12), KK-0013 (-2.68), KK-0017 (-0.01), KK-0018 (-2.95), KK-0022 (-0.92), KK-0039 (-0.82), KK-0059 (-0.46) -> all cause label_cost (matches DIAGNOSIS-AUDIT).
- **Real review:** `--mode listing_review` -> ok, reviewer smojo, status reviewed, written 48, changed 0, listing_writes 0, marketplace_writes 0.
- **Optimizers (real, no force):** text/photo/price -> skipped not_eastern_run_hour, written 0 (hour guard holds).
- **Optimizers (real, force:true):** text: considered 29, eligible 0 (open_experiment 27, no_stock 1; diagnosis_skipped lever_none 1), cap used 0/12, items 0. Photo: considered 48, eligible 0 (open_experiment 45, no_stock 3), written 0. Price: considered 126, eligible 0 (open_experiment 68, no_stock 43, lever_churn 2, protected_promo 3, floor_unreachable 5; diagnosis_skipped no_diagnosis_row 5), nightly_cap 12, writes_tonight 0, calls 0, written 0.
- **Writes used only the named lever: PASS** (0 levers named -> 0 listing writes). **Caps held: PASS** (text 0/12, price 0/12, max 3 per lane).
- **Diagnosis failure holds writes: PASS** (phase 24 real-mode optimizers with no diagnosis row returned held no_diagnosis_today, items 0; price skips listings with no_diagnosis_row).
- **After snapshot:** brain_listing_diagnoses 48; products max updated_at, brain_decisions 525, brain_experiments 98 and its max updated_at all unchanged -> 0 product/listing writes; DNL and frozen coins untouched; no is_test write needed.
- Night clocks (diagnose 2:15 AM ET, text 4:00, photo 4:30, price 6:15) run on their own from 2026-12-21.
- No `supabase db push`, no marketplace writes, no push to main, no secrets printed.

## Phase 26 — Bot creation (2026-12-20)

- Owner go: Justin approved gated phases 23–28 all the way through (2026-12-20, README update).
- Created **KK Listings** only, by Smojo via CreateAgent, 2026-12-20 ~10:45 AM ET. Agent id 75867ec5-e3ed-4fc9-a777-3c7c4a8d0983.
- Standing orders loaded from LISTING-AGENT.md (scope, wake, read, decide, never, escalate; reports to Smojo only).
- No tokens, no secrets, no other bot created, no listing write.

## Phase 27 — Bot trial (2026-12-20)

- Owner go: README update 2026-12-20; Justin explicitly approved gated Phases 23–28 "All the way through"; Auto-run-gated on.
- Row reviewed: `brain_listing_diagnoses` id `7ba4089a-fd02-4d43-a60f-4f20e540a9fc`, diag_date `2026-12-20`, SKU `KK-0008`, eBay `377134702047` (single listing, on_site: true).
- Smojo relay path: Smojo sent the row to KK Listings (agent id 75867ec5-e3ed-4fc9-a777-3c7c4a8d0983); KK Listings replied to Smojo with its verdict.
- Verdict: Confirm `lever: none` (`null`), keep `rank: 13`, 0 writes.
- Data reason: Labeled losing sale (-$4.12 net; $5.40 label, $1.32 fees, $0.67 ads; $12.99 price is $2.04 under the $15.03 floor) confirms `cause: label_cost` and cannot be closed as `healthy`. No legal lever can run: (1) `hold_reason: open_experiment` (active `title` experiment — cannot open a 2nd experiment), and (2) all allowed levers for `label_cost` (`price`, `multi_buy`, `pack`) are refused by `plan67_refused_levers` (30d traffic: 1,077 impressions, 0.0028 CTR vs 0.0036 cohort, 3 views, 0 sales). Stock is clean (`ebay_qty: 3 = kk_stock: 3`).
- Escalate: Yes — needs_me: true → what-needs-me (labeled loss with no legal lever available).
- Agent wrote 0 listings.
- Before snapshot (pre-trial, 10:42 AM ET): products max updated_at 2026-12-20T11:15:16.676Z; brain_decisions 525; brain_experiments 98, max updated_at 2026-12-20T13:24:06.320Z; brain_listing_diagnoses for 2026-12-20: 48.
- After snapshot (post-trial recheck, read-only via brain-exec-sql): products max updated_at 2026-12-20T11:15:16.676Z; brain_decisions 525; brain_experiments 98, max updated_at 2026-12-20T13:24:06.320Z; brain_listing_diagnoses for 2026-12-20: 48. All identical -> 0 writes.
- No marketplace/listing writes, no push to main, no secrets printed.


## Phase 28 - Scoped push + close (2026-12-20)

- Phases 1-27 confirmed Done in PHASES.md before the push.
- Temp detached worktree off origin/main (ea361f1), no force push. Only plan 66 files pushed: plan 66 docs, docs/ops/listing-diagnosis-agent.md (runbook), ROUTING.md, docs/plans/README.md, docs/plans/brain/README.md, docs/plans/roadmap.md, listingDiagnosis*/listingReviewMode shared modules, migration 20270256 + cron SQL (placeholders only), check/rollback SQL, 66 selftests, diagnosis UI JS, and the plan 66 hunks of brain-ebay-pulse, bundleListingCreate, brainQtyMultiBuyAuto, brain-safe-act, scores.js, 53/57 selftests.
- Left out (other uncommitted work): price-gate activeListings hunk in brain-ebay-pulse, frozen-coin hunk in bundleListingCreate, scoreGuide/scoreChangeExplain, optimizer cap edits, DO-NOT-LIST KK-0005 row, theme/css/pages edits.
- Checks in the worktree before commit: 9 66-*-selftests + needs-me-diagnosis + 53 + 57 selftests exit 0; node --check on 9 changed admin JS files exit 0; every relative import resolves; secrets scan clean.
- README, docs/plans/README.md, docs/plans/brain/README.md, roadmap row: Done (2026-12-20); Auto-chain off. Plan 41 not started.
