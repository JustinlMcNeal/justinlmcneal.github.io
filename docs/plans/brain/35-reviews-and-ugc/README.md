# KK Brain — reviews and UGC

**Goal:** Put site review ratings next to SKU scores, ping Justin on a low rating with a supplier note, and measure the review coupon, without sending SMS or paying for a marketplace review.

**Done when:** `v_brain_review_sentiment` and `v_brain_review_coupons` are live and contain no email or phone; score rows carry `why.review_sentiment` without a weight change; a low rating raises one phone-readable bell item that says stop-restock and find a supplier, and does not end a listing; `send-review-request` honors `delay_days` on the delivery path in code; a gated smoke changes `delay_days` and restores it without a Twilio call; UGC photos are a list for plan 22. Every earlier PHASES row is Done.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 12, 13
**Auto-run-gated:** off

Phase 12 pushes admin files and deploys send-review-request. No phase sends SMS, email, or a customer push.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../01-foundation/SKU-SCORE.md`](../01-foundation/SKU-SCORE.md) · [`../01-foundation/REVIVE-CHECKLIST.md`](../01-foundation/REVIVE-CHECKLIST.md) · [`../06-sku-score/`](../06-sku-score/) · [`../17-site-pod/`](../17-site-pod/) · [`../22-social-creative-pod/`](../22-social-creative-pod/)

## Why

Site reviews already exist. `reviews` stores `rating` 1-5, `product_id` (a product code), `status`, `coupon_code`, and `photo_url` (`20260226_create_reviews.sql`). `review_coupons` stores `discount_value` (seed 5), `used_at`, and `code`. `review_settings` key `coupon` seeds 5% with prefix `THANKS`. Key `sms_request` seeds `enabled: false`, `delay_days: 7`, `mto_delay_days: 14`. `send-review-request` `handleBatch` uses `delay_days` only when `session_id` is absent. `shippo-webhook` calls that function on `DELIVERED` with `batch: true` and `session_id`, which skips the date filter. SKU-SCORE lists `review_sentiment` as a later, light input. REVIVE lever 8 is supplier and quality: stop restock, ping Justin, better supplier before a kill. Ending a listing stays human.

## Not this plan

- Sending SMS or calling Twilio. SMS stays deprioritized (plan 17, FISCAL).
- Raising the review coupon from 5% to 15%. The 15% QR path is plan 34.
- A coupon or gift for an eBay or Amazon review. Marketplace review policy is plan 27's pack. This plan does not solicit marketplace feedback.
- Changing plan 06's coefficients. Sentiment is stored on `why` only.
- Auto-ending a listing, auto-stopping a restock, or editing parcel proposals (plan 13).
- Generating UGC video or calling Higgsfield (plan 22, after the $200 gate).
- A new edge function.

## Decisions / Locked

| Topic | Decision |
|---|---|
| Depends | Plans 06 and 17 Done before promote. |
| Sentiment | View groups `reviews` by `product_id` where `status` is `pending` or `approved`. Rejected rows are out. Output is count, average rating, and count of ratings at or below 2. No `reviewer_email`. |
| Scores | The existing `mode:"score"` on `brain-ebay-pulse` copies that view into `why.review_sentiment`. Numeric weights stay as plan 06 left them. |
| Low rating | `mode:"review_quality"` inserts one bell row per SKU per day, theme `quality`, severity `action`, `proposeOnly` true. Detail says stop restock and look for a better supplier (REVIVE lever 8). No phone, no email, no stock write, no end-listing. Decision lever `supplier`, status `proposed`. |
| Coupon stats | `v_brain_review_coupons` counts issued, used, and the stored `discount_value`. It does not show the reviewer. |
| Timing | Shop-wide row in `brain_review_tests`, one open test, lever `review_timing`, default window 28 days. Outcome words match plan 07: keep, revert, inconclusive. It does not insert into `brain_experiments` (that table is one open row per SKU). |
| Delay code | `send-review-request` gains a check: a `session_id` call does not send when the order is newer than `delay_days` (or `mto_delay_days` when phase 1 finds a real MTO flag). It still does not read `sms_request.enabled`, so a seed value of false cannot silently stop a path that already sends. |
| Timing smoke | Phase 13 writes a new `delay_days` and writes the old value back in the same visit. It does not call `send-review-request`. |
| UGC | `UGC-HANDOFF.md` lists how plan 22 should read approved `photo_url` rows. No generation here. |
| Phone | Bell text and `js/admin/brain/reviews.js` are readable one-handed. Push is not called from this plan. Plan 11 may push `action` items later. |
| PII | Bell payload and both views omit email, name, and phone. `review_requests.phone` is never selected. |

## Constraints

- Phase 1 re-reads `handleBatch` and records the live shape of `sms_request`. Do not assume the seed is what is deployed.
- Do not edit `shippo-webhook` unless phase 1 shows the delay check cannot live in `send-review-request` alone. Prefer the request function, which already owns the delay.
- `brain-ebay-pulse` phases are solo and sequential (score annotation, then the quality mode).
- Views: security invoker, revoke anon and public, grant select to authenticated and service_role. No new table grant for the browser to insert reviews.
- `brain_review_tests` uses act-log RLS (admin select, service role all).
- A settings write that cannot log a decision does not write.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Change the review coupon percent? | No. Leave `review_settings` coupon value as stored (seed is 5). |
| Also honor `sms_request.enabled`? | No. Leave that flag unread so this plan does not turn SMS off. |
| Put sentiment into the numeric score now? | No. `why.review_sentiment` only. Weights stay on plan 06. |
| Start a timing test at a new delay during close? | No. Phase 13 restores the previous `delay_days`. The test row may stay `proposed`. |

## Shared files

Touches `supabase/functions/brain-ebay-pulse/index.ts`, `supabase/functions/send-review-request/index.ts`, and `pages/admin/brain.html`. Adds `supabase/functions/_shared/brainReviewTiming.ts` and `js/admin/brain/reviews.js`. Does not touch `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brain-safe-act`, `submit-review`, `shippo-webhook`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   any 3 of phases 3, 4, 5, 6 after phase 2 (different files)
NOT:  phase 7 beside anything; phase 8 waits until phase 7 is Done (same pulse file)
NOT:  phase 11 beside anything (brain.html)
```

Up to 3 chats.

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/35-reviews-and-ugc-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270222`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- `reviews.product_id` joins `products.code` (TEXT), not `products.id`. Views omit email, name, and phone.
- Do not copy plan 06 weight numbers. Sentiment is `why.review_sentiment` only.
- Theme `quality` goes on `PulseItem["theme"]` and `THEME_LEVERS`. The bell is propose-only. It does not end a listing or stop a restock by itself.
- The delay smoke writes the old `delay_days` back in the same visit and creates zero `sms_sends` rows. Reserved migration prefix `20270222`.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/reviews-and-ugc`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [../INSPIRATION.md#35-reviews-and-ugc](../INSPIRATION.md#35-reviews-and-ugc). Sources: [../inspiration/](../inspiration/).
