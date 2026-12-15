# KK Brain — reviews and UGC

**Goal:** Put site review ratings next to SKU scores, ping Justin on a low rating with a supplier note, and measure the review coupon, without sending SMS or paying for a marketplace review.

**Done when:** `v_brain_review_sentiment` and `v_brain_review_coupons` are live and contain no email or phone; score rows carry `why.review_sentiment` without a weight change; a low rating raises one phone-readable bell (theme `quality`, propose-only) that says stop-restock and find a supplier, and does not end a listing or write stock; `send-review-request` honors `delay_days` on the delivery path in code and is not invoked by this plan; a gated smoke changes `delay_days` and restores it in the same visit with zero new `sms_sends` rows; UGC photos are a list for plan 22. Every earlier PHASES row is Done.

**Status:** Done (2026-12-15)

**Auto-chain:** off

**Gated phases:** 6 (apply, deploy, evidence, runbook, scoped push + close)

**Auto-run-gated:** on

**Owner approval:** Justin approved full run 2026-12-15 (t207u): Auto-chain on, Auto-run-gated on; covers migrations, deploys, scoped pushes and capped live eBay writes for this plan's purpose. Customer email/SMS and spending still need his go.

**Trim:** Trimmed 2026-12-15 (t207u) from 15 to 6 phases (see PHASES.md). Older phase numbers below refer to the 15-phase draft.

**Batch order (t207u):** 35 runs first. Plans 36 and 34 wait (shared brain-ebay-pulse, brainScore*, brainLogCore.ts, brain.html). UI mounts as a section in the existing Tools tab (no new tab, no tabs.js/index.js edit).

Phase 12 applies SQL and deploys `brain-ebay-pulse` and `send-review-request`. It does not invoke `send-review-request` (`verify_jwt` is false and the function has no auth check; a `batch: true` body can send SMS). Pushing `reviews.js` and `brain.html` to main needs a second yes in that chat. Phase 13 sets `delay_days` to 99 and writes the old value back in the same visit. If any low rating exists it invokes `review_quality` once (one propose-only bell per low SKU per day, no listing end). Standing go does not cover the push, the settings write, or that invoke.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../01-foundation/SKU-SCORE.md`](../01-foundation/SKU-SCORE.md) · [`../01-foundation/REVIVE-CHECKLIST.md`](../01-foundation/REVIVE-CHECKLIST.md) · [`../06-sku-score/`](../06-sku-score/) · [`../17-site-pod/`](../17-site-pod/) · [`../22-social-creative-pod/`](../22-social-creative-pod/)

## Why

Site reviews already exist. `reviews.product_id` is TEXT and stores a product code (`20260226_create_reviews.sql` comment: product code `KK-XXXX`). It joins `products.code`, not `products.id`. `reviews` also stores `rating` 1-5, `status`, `coupon_code`, and `photo_url`. `review_coupons` joins `reviews` on `review_id`, and stores `discount_value` (seed 5), `used_at`, and `code`. `review_settings` key `coupon` seeds 5% with prefix `THANKS`. Key `sms_request` is what `send-review-request` reads for `delay_days` (seed path: `enabled: false`, `delay_days: 7`, `mto_delay_days: 14`). `handleBatch` uses `delay_days` only when `session_id` is absent. `shippo-webhook` calls that function on `DELIVERED` with `batch: true` and `session_id`, which skips the date filter. SKU-SCORE lists `review_sentiment` as a later, light input. REVIVE lever 8 is supplier and quality: stop restock, ping Justin, better supplier before a kill. Ending a listing stays human. This plan never calls `ebay-manage-listing`.

## What the 2026-12-09 audit fixed

| Gap | Fix |
|---|---|
| Depends was "06 and 17 before promote," and phase 11 discovered a missing `brain.html`. | Hard-stop unless plans **06** and **17** Status start with `Done` and `_shared/brainLog.ts` and `pages/admin/brain.html` exist. Do not create them. |
| Locks told the worker to add themes on `THEME_LEVERS` inside `brainPulseUtils.ts`. Live map is `brainLogCore.ts`. `quality` is not on `PulseItem`. | Add `quality` to `PulseItem["theme"]` and `THEME_LEVERS.quality` → `supplier` in `brainLogCore.ts`. `canonicalLever("supplier")` is `supplier` and `windowFor("supplier")` is null. Do not call `windowFor`. Do not insert `brain_experiments`. Do not add an alias. |
| Shared files omitted the theme files. Execution locks solo-locked `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `adminNav.js`, which this plan does not edit. | Solo locks are `brain-ebay-pulse`, `brainPulseUtils.ts`, `brainLogCore.ts`, `send-review-request`, and `pages/admin/brain.html`. Do not edit the unused files. |
| Gated prompts said "Auto runs…" and asked for an unauthenticated 401 on `send-review-request`. That invoke is not a safe probe. Close used `-Chain`. | Exact CLI: apply the three `20270222` files, `--audit-rls` on `brain_review_tests`, deploy pulse, `--unauth-check` on pulse only. Do not invoke `send-review-request`. Admin push is a second yes. Close marks Done without `-Chain`. |
| The coupon view was "joined to reviews on product code." | `review_coupons.review_id` = `reviews.id`. The product key is `reviews.product_id` = `products.code` (TEXT). Never join `products.id`. |
| Smojo slug was `complete plan brain/reviews-and-ugc`. | `"complete plan 35-reviews-and-ugc"`. |
| Prefix `20270222` was repeated as a reservation only. | Checked 2026-12-09: no `supabase/migrations/20270222*` file, and no other plan README reserves it. Neighbors: plan 34 `20270221`, plan 36 `20270223`. |

## Not this plan

- Sending SMS or calling Twilio. SMS stays deprioritized (plan 17, FISCAL). Do not invoke `send-review-request`.
- Raising the review coupon from 5% to 15%. The 15% QR path is plan 34.
- A coupon or gift for an eBay or Amazon review. Marketplace review policy is plan 27's pack. This plan does not solicit marketplace feedback and does not end a listing.
- Changing plan 06's coefficients. Sentiment is stored on `why` only.
- Auto-ending a listing, auto-stopping a restock, writing stock, or editing parcel proposals (plan 13).
- Generating UGC video or calling Higgsfield (plan 22, after the $200 gate).
- A new edge function.
- `BELL_THEME_PAGES` (`adminNav.js` stays plan 10's file).

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans **06** and **17** Status start with `Done`, and `_shared/brainLog.ts` and `pages/admin/brain.html` exist. Phase 1 stops otherwise. Do not create them. |
| Sentiment | `v_brain_review_sentiment` groups `reviews` by `product_id` where `status` is `pending` or `approved`. Rejected rows are out. Output is the code, count, average rating, and count of ratings at or below 2. Join `products` only on `products.code = reviews.product_id`. No `reviewer_email`, name, or phone. |
| Scores | The existing `mode:"score"` on `brain-ebay-pulse` copies that view into `why.review_sentiment`. Numeric weights stay as plan 06 left them. |
| Low rating | `mode:"review_quality"` branches before `runAllSensors`. One bell per SKU per America/New_York day, theme `quality`, severity `action`, `proposeOnly` true. Detail says stop restock and look for a better supplier (REVIVE lever 8). No phone, no email, no stock write, no call to `ebay-manage-listing`, no end-listing. Decision lever `supplier`, status `proposed`. `windowFor("supplier")` is null, so this plan does not open `brain_experiments`. |
| Coupon stats | `v_brain_review_coupons` counts issued, used (`used_at` not null), and `discount_value`, by `reviews.product_id` via `review_coupons.review_id`. It does not show the reviewer. |
| Timing | Shop-wide row in `brain_review_tests`, one open test, lever `review_timing`, default window 28 days. Outcome words on that table match plan 07: keep, revert, inconclusive. That table is not `brain_experiments`. Do not insert `brain_experiments`. Do not call `windowFor`. |
| Delay code | `send-review-request` gains a check: a `session_id` call does not send when the order is newer than `delay_days` (or `mto_delay_days` when phase 1 finds a real MTO flag). It still does not read `sms_request.enabled`, so a seed value of false cannot silently stop a path that already sends. Workers do not deploy or invoke the function. |
| Timing smoke | Phase 13 writes a new `delay_days` and writes the old value back in the same visit, through SQL on `review_settings`. It does not call `send-review-request`. `sms_sends` count is unchanged. |
| UGC | `UGC-HANDOFF.md` lists how plan 22 should read approved `photo_url` rows. No generation here. |
| Phone | Bell text and `js/admin/brain/reviews.js` are readable one-handed. Push is not called from this plan. Plan 11 may push `action` items later. |
| PII | Bell payload and both views omit email, name, and phone. `review_requests.phone` is never selected. |

## Constraints

- Phase 1 re-reads `handleBatch` and records the live shape of `sms_request`. Do not assume the seed is what is deployed.
- Do not edit `shippo-webhook` unless phase 1 shows the delay check cannot live in `send-review-request` alone. Prefer the request function, which already owns the delay. Do not invoke it.
- `brain-ebay-pulse`, `brainPulseUtils.ts`, and `brainLogCore.ts` phases are solo and sequential (score annotation, then the quality mode plus theme wire).
- Views: `security_invoker = true`, revoke anon and public, grant select to authenticated and service_role. No new table grant for the browser to insert reviews.
- `brain_review_tests` uses act-log RLS (admin select, service role all). Gated apply requires `RLS_AUDIT_PASSED`.
- A settings write that cannot log a decision does not write.
- Fail closed unless `ebay_do_not_list === false` stays the act plans' rule. This plan never auto-ends a listing.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Change the review coupon percent? | No. Leave `review_settings` coupon value as stored (seed is 5). |
| Also honor `sms_request.enabled`? | No. Leave that flag unread so this plan does not turn SMS off. |
| Put sentiment into the numeric score now? | No. `why.review_sentiment` only. Weights stay on plan 06. |
| Start a timing test at a new delay during close? | No. Phase 13 restores the previous `delay_days`. The test row may stay `proposed`. |

## Shared files

Edits `supabase/functions/brain-ebay-pulse/index.ts` (score annotation, then `review_quality` before `runAllSensors`), `supabase/functions/_shared/brainPulseUtils.ts` (`PulseItem` theme `quality`), `supabase/functions/_shared/brainLogCore.ts` (`THEME_LEVERS.quality` → `supplier`), `supabase/functions/send-review-request/index.ts` (delay check only), and `pages/admin/brain.html` (one tab). Adds `supabase/functions/_shared/brainReviewTiming.ts` and `js/admin/brain/reviews.js`.

Does not edit `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brain-safe-act`, `amazonAuthUtils.ts`, `submit-review`, `shippo-webhook`, `ebay-manage-listing`, or `ebay-manage-ads`. Do not run beside another Active editor of `brain-ebay-pulse`, `brainPulseUtils.ts`, or `brainLogCore.ts` (plans 36 and 37 also touch pulse).

## Parallel chats

```text
OK:   any 3 of phases 3, 4, 5, 6 after phase 2 (different files)
NOT:  phase 7 or 8 beside anything (same pulse file; phase 8 also edits utils and log core)
NOT:  phase 11 beside anything (brain.html)
NOT:  this plan beside an Active editor of brain-ebay-pulse, brainPulseUtils.ts, or brainLogCore.ts
```

Up to 3 chats.

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated:** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/35-reviews-and-ugc-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit on `brain_review_tests` must print `RLS_AUDIT_PASSED`.
- Deploy is `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`, and the same command for `send-review-request` after the delay check is in the file. Never `supabase functions download` in the repo root. Unauthenticated check is `node scripts/supabase/invoke-brain-pulse.mjs --unauth-check` on pulse only (expects 401). Do not pass `--fn send-review-request`. Do not POST that function.
- `insertDecision` only with status `proposed`. Lever `supplier`, `usage_class` `light`. Do not transition it. Do not DELETE `brain_decisions`. Do not insert `brain_experiments`. Do not call `windowFor`.
- The quality bell uses theme `quality` on `PulseItem["theme"]` and `THEME_LEVERS.quality` → `supplier`. Stamp `decision_id` and an idempotent `dedupe_key` (`YYYY-MM-DD:<sku>:review-quality`, America/New_York date). No bell with a null `decision_id`. Do not edit `BELL_THEME_PAGES`.
- Keep every mode already on the pulse union. Add `review_quality` only, and return before `runAllSensors`. A scan that finds no rating at or below 2 writes zero rows.
- Smoke rows set `payload.is_test` true. Score and profit queries skip them. The delay smoke creates zero `sms_sends` rows.
- This plan never auto-ends a listing, never writes stock, and never calls a marketplace.
- Solo locks: `brain-ebay-pulse/index.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `send-review-request/index.ts`, `pages/admin/brain.html`. Do not edit `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, or `js/shared/adminNav.js`.
- Reserved migration prefix `20270222`. Files: `20270222_v_brain_review_sentiment.sql`, `20270222b_v_brain_review_coupons.sql`, `20270222c_brain_review_tests.sql`. Checked 2026-12-09: no migration file uses `20270222`, and no other plan reserves it. Do not take plan 34's `20270221` or plan 36's `20270223`.
- `reviews.product_id` joins `products.code` (TEXT), not `products.id`. Views omit email, name, and phone.

## How to execute

1. Wait until plans **06** and **17** are `Done` and `_shared/brainLog.ts` and `pages/admin/brain.html` exist. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 35-reviews-and-ugc"`. Smojo verifies those depends and that no conflicting pulse / `brainPulseUtils.ts` / `brainLogCore.ts` plan is `Active`, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/reviews-and-ugc phase N` (one phase per chat).
4. **Auto-run-gated:** off. Smojo stops at gated phases 12 and 13 for Justin's go in that chat. Standing go does not cover the admin push or the `delay_days` write. After the go, run the local CLI in the PROMPTS block. Never `supabase db push`. Never invoke `send-review-request`.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated. The close mark-phase call has no `-Chain`.

## ENDGAME notes

ENDGAME's gate column for 35 says "deploy". This README also gates the admin push and the delay restore. Sentiment stays on `why` and does not change plan 06 weights. This plan does not edit ENDGAME.

## Phase 1 findings

Read-only inventory, 2026-12-15 (phase 1). No SQL applied, nothing deployed, `send-review-request` not invoked.

- **Depends:** plans 06 (Done 2026-12-07), 17 (Done 2026-12-09), 43 (Done 2026-12-14). `supabase/functions/_shared/brainLog.ts` and `pages/admin/brain.html` exist. Gate passes.
- **`reviews`** (`20260226_create_reviews.sql`): `product_id` TEXT = product code `KK-XXXX` (join `products.code`), `rating` SMALLINT 1-5, `status` TEXT default `pending`, `photo_url`, `coupon_code`, `coupon_sent_at`, `order_session_id`, `created_at`. PII columns `reviewer_email`, `reviewer_name` must never appear in brain views.
- **`review_coupons`:** `review_id` FK -> `reviews.id`, `code` unique, `discount_type` (percentage/fixed), `discount_value` default 5, `used_at`, `used_order_id`, `expires_at`, `created_at`. Redemption = `used_at is not null`.
- **`review_settings` `sms_request`** (`20260416_create_review_requests.sql`): `{"enabled": false, "delay_days": 7, "mto_delay_days": 14, "max_products_per_order": 3}`, insert on conflict do nothing.
- **`send-review-request` `handleBatch`** (index.ts ~246): `normalDelay = sms_request.delay_days ?? days_ago ?? 7`, `mtoDelay = mto_delay_days ?? 14`. With `session_id` it filters `orders_raw` by session only and skips the date cutoff, so delay is ignored on the delivery path. Phase 4 fixes that branch only.
- **`shippo-webhook` `triggerReviewRequest`** (~331) POSTs `{ batch: true, session_id }` on DELIVERED. Do not edit.
- **Score loader:** `_shared/brainScore.ts` `loadSkuScoreSources` (~480) plus `enrichStorageWhy` (~311) set `why.*`; `brainScoreCore.ts` holds weights / `COEFFICIENTS_VERSION`. Pulse `mode === "score"` at brain-ebay-pulse index.ts ~3609; `runAllSensors` ~3748 (new `review_quality` mode goes before it).
- **Bell themes:** `THEME_LEVERS` in `_shared/brainLogCore.ts` (~70); no `quality` key yet. `PulseItem` type is in `brain-ebay-pulse/brainPulseUtils.ts` (~5). Note plan 17 already has `site_review` -> `support` (review backlog / low ratings); phase 3 must not double-bell the same SKU and day.
- **Tools tab mounts** (brain.html): `#tools` panel line ~166 with Seasons section ~173 (`data-seasons-mount`); scripts at ~188-193 all use `?v=20261215fix`. Phase 5 adds one section + one script tag with that same version.
- **Reusable views:** plan 26 `v_brain_sku_velocity`, `v_brain_sku_profit_unit`, `v_brain_sku_scores_heat`, `v_brain_listing_health`; plan 45 `v_brain_experiments_active` / `v_brain_experiments_history`. None cover reviews, so phase 2 views stay new.
- **Policy:** see [`POLICY.md`](POLICY.md).

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [../INSPIRATION.md#35-reviews-and-ugc](../INSPIRATION.md#35-reviews-and-ugc). Sources: [../inspiration/](../inspiration/).
