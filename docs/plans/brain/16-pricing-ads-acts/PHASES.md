# KK Brain pricing and ads — phases

**One phase per job.** Auto-chain off until promoted. Gated phases **11, 12**. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs |
| `solo` | Shared files, live steps, close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings | Not started | - | solo | Mark indexes Active. Read ebay-manage-ads set_listing_ad, remove_listing_ad, get_listing_ad, and normalizeBidPct. Read ebay-manage-listing update_offer priceCents and bestOfferTerms. Record that get_listing_ad writes product ad fields, that bids clamp to 2-100, and that update_offer has no preview flag. Record whether brain_settings, brain_experiments, and brainLog.ts exist, and the real settings key names. Count [functions.*]. On promote set Auto-chain on and leave Auto-run-gated unchanged. | README findings include the 2% clamp, the writing read, and the function count; indexes Active; phase 1 Done | Call eBay; change normalizeBidPct; deploy |
| 2 | Function-cap decision | Not started | 1 | P | Record extend brain-safe-act, no new function, no new cron, usage class light. | README has that note; phase 2 Done | Add a function block; deploy |
| 3 | Price and ad snapshot columns | Not started | 2 | D | One migration. ADD COLUMN IF NOT EXISTS before_price_cents, after_price_cents, before_ad_pct, after_ad_pct on brain_act_log. Do not change RLS, grants, or the status check. Do not alter brain_settings. | Migration file exists; brain_settings is untouched; phase 3 Done | Apply it; invent a settings column |
| 4 | Floor math module | Not started | 2 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/brainPriceFloor.ts. Pure function. Profit after landed CPI, FVF 13.25% + $0.40, ad percent, and one label. Refuse a negative result. Soft $2 is a flag, not a force, when the caller passes a bundle profit that already clears. No I/O. | node scripts/brain/16-pricing-ads-acts-p4-selftest.mjs exits 0; the node self-test refuses a negative sale and allows a thin single whose bundle profit was passed in; phase 4 Done | Call eBay; scrape a listing page |
| 5 | Ads and offer draft module | Not started | 4 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/brainAdsOfferDraft.ts. One lever per call: ebay_price, ebay_ad_rate, or ebay_best_offer. Ad rate 0 becomes a remove, not a 0 bid. Auto-accept price is on or above the floor. No eBay client. | node scripts/brain/16-pricing-ads-acts-p5-selftest.mjs exits 0; phase 5 Done | Call get_listing_ad or update_offer; edit normalizeBidPct |
| 6 | Preview and confirm | Not started | 3,5 | solo | Pure module or source-scan self-test (no Deno, no node: import). Add brain-safe-act modes price_preview and price_confirm. Preview is DB-only (stored ad rate, no get_listing_ad). Confirm re-checks floor, do-not-list, settings fail-closed, $25 and 5-listing caps, one experiment, then calls set_listing_ad, remove_listing_ad, or update_offer for the one lever. Log decision and experiment via `windowFor` for that lever. If settings or brainLog.ts is missing, stop Blocked. | node scripts/brain/16-pricing-ads-acts-p6-selftest.mjs exits 0; negative profit is a refusal; phase 6 Done | Deploy; invoke the function; call withdraw; call get_listing_ad |
| 7 | Undo | Not started | 6 | solo | Pure module or source-scan self-test (no Deno, no node: import). Add price_undo. Restore before_price_cents, the previous ad (set or remove), or the previous Best Offer terms. Refuse if the live value no longer matches after_*. Refuse do-not-list and a dead kill switch. | node scripts/brain/16-pricing-ads-acts-p7-selftest.mjs exits 0; phase 7 Done | Deploy; invoke it; undo by ending the listing |
| 8 | Bounded auto, default off | Not started | 7 | solo | Pure module or source-scan self-test (no Deno, no node: import). Add mode price_auto that always refuses unless brain_act_log shows 20 applied ebay_price acts with no undo and the plan 09 flag named in phase 1 is on. If that flag does not exist, the mode returns auto_not_configured. No cron. Ads and Best Offer are not in this mode. | node scripts/brain/16-pricing-ads-acts-p8-selftest.mjs exits 0; README says auto ships off; phase 8 Done | Turn the flag on; deploy; add a schedule |
| 9 | Bell confirm | Not started | 8 | solo | In adminNav.js, theme price_draft shows the floor, the before/after, and Confirm. Undo on applied rows. No Auto button. Leave stock_sync, listing_draft, and bundle_draft behavior in place. | node syntax check passes; phase 9 Done | Call eBay from the browser; add an auto toggle that writes settings |
| 10 | Runbook | Not started | 9 | X | Write RUNBOOK.md: floor, 0% means remove, confirm-each, auto off until 20 clean price acts plus the settings flag, caps $25 and 5, never end a listing. Link it from the README. | RUNBOOK.md linked; phase 10 Done | Deploy |
| 11 | Apply and deploy (GATED: owner go) | Not started | 10 | solo | Auto applies the snapshot migration and deploys brain-safe-act only. Re-check function count. No live price or ad write. | Migration applied; function deployed; phase 11 Done | Run a live act; enable auto |
| 12 | Live smoke on one listing (GATED: owner picks it) | Not started | 11 | solo | Justin picks one listing and one lever. Preview, confirm, live read-back, undo, second read-back. Record both act ids in EVIDENCE.md. Do not run price_auto. | Both directions verified on that one listing; phase 12 Done | Touch a second listing; end a listing; turn auto on |
| 13 | Indexes + plan close | Not started | 12 | solo | Confirm phases 1-12 Done. Set Status Done (date) on this README, both plan indexes, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four say Done (date); phase 13 Done | Mark Done if the smoke or the undo was skipped |

## Suggested three-chat set

After phase 2: chat 1 phase 3, chat 2 phase 4. Phase 5 waits on phase 4.

**Solo:** 1, 6, 7, 8, 9, 11, 12, 13
