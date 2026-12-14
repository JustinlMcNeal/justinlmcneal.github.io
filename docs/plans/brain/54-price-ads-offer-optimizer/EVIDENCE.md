# KK Brain price, ads, and Best Offer optimizer — evidence

## Phase 6 - apply + deploy + schedule (2026-12-13, ~10:22 PM ET)

Owner approval t179u (Auto-run-gated on). Run by Smojo from DESKTOP-OBNQ0IS. No eBay write, no price change, no cron armed, no secrets printed.

| Check | Result |
|---|---|
| Migration 20270239_price_ads_offer_optimizer.sql | Applied via brain-exec-sql.mjs (exit 0) |
| Ad-exposure baseline (config row id 1) | 215.00 points over 22 advertised active eBay listings, recorded 2026-12-14 03:20 UTC; cap 236.50 (+10%); max ad rate 10; 6 listings currently above 10% (lower-only) |
| Seeds (check.sql) | Four eBay/site flags and amazon_price_optimize_auto false; acts_enabled true; away_mode false; protected campaigns and promotions stored in config |
| SQL selftest (--expect-error brain_price_ads_offer_optimizer_selftest_passed) | First run failed: three RAISE messages had a bare `10%` (plpgsql "too few parameters specified for RAISE"). Fixed to `10%%` (backup `%TEMP%\kk-backup-plan54-selftest-p6.sql`). Rerun PASS (rolled back) |
| RLS audit (champions, trials, config) | RLS_AUDIT_PASSED: RLS on, admin SELECT + service ALL, anon/PUBLIC denied, authenticated SELECT-only, non-admin reads 0 rows, anon REST probes 401 (after NOTIFY pgrst reload schema) |
| Local selftests | core exit 0; p4 68/68; p5 95/95 |
| Function count before / after | 98 / 98 |
| brain-safe-act before / after | v27 (2026-12-14 02:39 UTC) / v28 (2026-12-14 03:21 UTC), --no-verify-jwt (unchanged) |
| brain-ebay-pulse before / after | v24 (2026-12-14 02:39 UTC) / v25 (2026-12-14 03:21 UTC), --no-verify-jwt (unchanged) |
| Unauthenticated POST brain-safe-act price_auto_apply | 401 |
| Unauthenticated POST brain-ebay-pulse price_offer_optimize | 401 |
| Nightly dry_run (invoke-brain-pulse.mjs --mode price_offer_optimize --dry-run) | ok true; considered 94, eligible 12; skipped: open_experiment 17 (coordinated, includes plan 49 title tests), no_stock 24; 8 calls refused no_lever_open / act_type_disabled (all four flags off as designed), 1 inactive; written 0, would_write 0; failures [], health_note null. Protected-promo refusal runs inside price_auto_apply after the lever gate, so none surfaced while flags are off (covered by p4 selftest) |
| Writes during dry run | trials 0/0, champions 0/0, brain_experiments 37/37, brain_decisions 229/229, brain_act_log 45/45, products price/ad fingerprint unchanged (before/after) |
| Cron brain-price-offer-optimize-daily | Not scheduled (phase 7 arms it) |

## Phase 7 - live smoke + arm (2026-12-13, ~10:25-10:35 PM ET)

Owner approval t179u (Auto-run-gated on). Run by Smojo from DESKTOP-OBNQ0IS. No secrets or buyer names printed. Smoke values restored; nothing left live except the armed flags and cron.

| Check | Result |
|---|---|
| Smoke SKU | KK-0031 (Noir Bloom Belt, listing 377730091138): eBay active, single offer, ebay_do_not_list false, not backorder, no open experiment, no plan 49 text change in 7 days, no plan 54 trials, not in any protected campaign or promotion, ad rate 0. eBay hard floor 1280 cents; site floor 1133 cents |
| eBay price smoke (is_test) | Before 1499 (live offer + DB). price_auto_apply write 1500 -> written, read_back true, other_channel_untouched true (trial 1ef9b995, experiment 3e1bcc51, 10:27 PM ET). DB ebay_price_cents 1500, products.price 14.99 |
| eBay restore | price_auto_apply restore -> restored true, read_back true (restore trial 70a11670, 10:27 PM ET). Independent live offer GET 14.99 PUBLISHED; DB ebay_price_cents 1499; products.price 14.99 (unchanged throughout). Experiment cancelled |
| Site price smoke (is_test) | Same product. site_price write 1500 -> written, read_back true, other_channel_untouched true (trial 42ed6ce1, experiment 24958cf2). products.price 15.00 while live eBay offer stayed 14.99 / ebay_price_cents 1499 |
| Site restore | restore -> restored true, read_back true (restore trial 9ba44856). products.price 14.99, eBay 14.99 (live) / 1499 (DB). Experiment cancelled |
| Protected-promo guard finding | eBay `GET item_promotion/{id}` returns 404 for the bare ids 1616568917307 / 1616568972607; it needs the `@EBAY_US` key. `readProtected` treats 404 as "not there", so before the fix a dry run on KK-0067 (in promotion 1616568917307) was NOT refused. Fixed in data (no deploy): `brain_price_offer_config.protected_promotion_ids` now also holds `1616568917307@EBAY_US` and `1616568972607@EBAY_US`. After: dry runs on KK-0067 (price) and KK-0069 (ads) refuse `protected_promo`; KK-0031 still passes. Follow-up for code: use the `@EBAY_US` key and treat a 404 promotion read as unknown |
| Protected campaigns | 4743005716017, 4742943564017, 4813202156017 return 404 (do not exist; the only campaign is 168415840017 "KK Promoted General", RUNNING). Coin ads there: 377636106571 (KK-0067) 8.0, 377636107901 (KK-0069) 8.0, 377722042996 (KK-0067-0069B) 5.0 |
| Protected snapshot before / after | Campaigns (3x 404 + general campaign coin ads) and promotions 1616568917307@EBAY_US (RUNNING, VOLUME_DISCOUNT, listing 377636106571) and 1616568972607@EBAY_US (RUNNING, VOLUME_DISCOUNT, listing 377636107901): identical (sha256 906042d53a6f88ac both) |
| Auto flags (brain_settings.act_type_enabled, 10:28 PM ET) | ebay_price_optimize_auto true, ebay_ads_optimize_auto true, ebay_best_offer_optimize_auto true, site_price_optimize_auto true, amazon_price_optimize_auto false. acts_enabled true, away_mode false |
| Cron | `node scripts/supabase/schedule-price-offer-optimize-cron.mjs` exit 0. cron.job jobid 118 `brain-price-offer-optimize-daily` `15 10,11 * * *` active; command has x-cron-secret header, brain-ebay-pulse URL, body price_offer_optimize, timeout 300000 (checked by pattern, command not printed) |
| Crons 96, 97, 111, 113-117 | jobname, schedule, active and md5(command) identical before and after |
| Armed dry run (price_offer_optimize, dry_run) | ok true; considered 94, eligible 12; skipped open_experiment 17, no_stock 24; would_write 3 (KK-0071 price, KK-0073 price, KK-0013 ads); KK-0069 refused (inactive, protected_promo); failures none; written 0 |
| Temp scripts | Read-only snapshot / offer-read helpers under scripts/supabase/.tmp-kk54p7-*.mjs, deleted after use |

## Phase 8 - Push + close (2026-12-13)

Owner approval t179u (Auto-run-gated on). Run by Smojo from DESKTOP-OBNQ0IS. Scoped push from a temp worktree off origin/main (e25b52b), no force. No marketplace write, no spend, no secrets printed.

| Check | Result |
|---|---|
| Shared-file audit vs origin/main | brain-safe-act/index.ts and brain-ebay-pulse/index.ts: only plan 54 hunks (price_auto_apply / price_offer_optimize, mode lists extended); crewAutomations.js: only the plan 54 entry (status set to running). Imported _shared files (brainPriceFloor, brainPriceAct, brainExperiment, brainLog, brainGovernor, brainListingGuard) equal origin/main |
| Files pushed (23) | supabase/migrations/20270239_price_ads_offer_optimizer.sql; scripts/supabase/brain-price-ads-offer-optimizer-selftest.sql, -check.sql, -rollback.sql; scripts/supabase/schedule-price-offer-optimize-cron.mjs; supabase/SETUP_PRICE_OFFER_OPTIMIZE_CRON.sql; supabase/functions/_shared/priceOfferOptimize.ts, priceOfferOptimizeCore.ts, priceOfferOptimizeNightly.ts; supabase/functions/brain-safe-act/index.ts; supabase/functions/brain-ebay-pulse/index.ts; scripts/brain/54-price-ads-offer-optimizer-selftest.mjs, -p4-selftest.mjs, -p5-selftest.mjs; js/admin/brain/crewAutomations.js; docs/ops/price-ads-offer-optimizer.md; docs/plans/brain/54-price-ads-offer-optimizer/README.md, PHASES.md, PROMPTS.md, EVIDENCE.md; docs/plans/README.md, docs/plans/brain/README.md, docs/plans/roadmap.md (origin/main copies plus only the plan 54 row) |
| Code commit | 4ac023a (e25b52b..4ac023a on main), 23 files, fast-forward, no force. Selftests core 91/91, p4 68/68, p5 95/95 exit 0 in the worktree; node --check crewAutomations.js passes |
| Not pushed | products.html, listingDraft.js, .vscode/settings.json, docs/todoPersonal.md, other plans uncommitted edits |
| Status | README Done (2026-12-13), Auto-chain off; three index rows Done (2026-12-13) |
| Docs commit | this hash row and PHASES phase 8 Done, pushed as a follow-up docs commit (plan 54 EVIDENCE.md and PHASES.md only) |

## Post-close hardening addendum (2026-12-13, ~10:45 PM ET)

Requested after plan 54 closed, before the 6:15 AM ET run of cron 118.

**Cause.** The protected-promo read called eBay with bare promotion ids; eBay answers 404 without the `@EBAY_US` suffix, and the reader treated 404 as "not there", so KK-0067/KK-0069 looked unprotected. The three "protected campaign" ids (4743005716017, 4742943564017, 4813202156017) do not exist on eBay; the coin ads live in shared campaign 168415840017 "KK Promoted General".

**Changes.**
1. Fail closed: in `brain-safe-act` `readProtected`, a 404 on a protected campaign or promotion now returns an error instead of being skipped. Any error or ambiguous read makes `price_auto_apply` refuse the change (`protected_unknown`) and write one health note per Eastern day (dedupe `price-optimize-fail:<date>`; not written on dry runs). Promotion ids are normalized to include `@EBAY_US` before the read and before comparison.
2. Coin listings protected by listing id and SKU, independent of any promo or campaign read: KK-0067 elephant (377636106571), KK-0069 koi (377636107901), Lucky Set KK-0067-0069B (377722042996). Any price, ad-rate or Best Offer change, forward or restore, is refused with `protected_promo`. Shared campaign 168415840017 is not blanket-protected, so its other listings stay changeable within the existing caps; the campaign's own settings are never written by this plan.
3. `brain_price_offer_config` row 1: `protected_campaign_ids` set to empty (the three nonexistent ids removed), `protected_promotion_ids` set to `1616568917307@EBAY_US` and `1616568972607@EBAY_US`, note records that 168415840017 is a shared campaign where only the coin listings are frozen. The code also ignores the three nonexistent campaign ids if they reappear.
4. Selftests: core 102/0 (11 new: coin listing ids and SKUs, shared campaign not blanket, old ids protect nothing, promotion normalization), p4 70/0 (2 new: coin listings refused on all three levers with no eBay write; source fails closed on 404 and normalizes ids), p5 95/0.

**Verification (deployed `brain-safe-act` and `brain-ebay-pulse`).**
- Nightly dry run `price_offer_optimize`: ok true, considered 94, eligible 12, skipped open_experiment 17, no_stock 24, protected_promo 5; would_write 3 (KK-0071 price, KK-0073 price, KK-0013 ads), written 0, failures none, no health note.
- Per-coin dry runs of `price_auto_apply` on all three levers: KK-0067 and KK-0067-0069B refused `protected_promo`; KK-0069 refused `inactive` with `protected_promo` also in its reasons.