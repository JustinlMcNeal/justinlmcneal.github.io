# KK Brain reviews and UGC — phases

**One phase per job.** Auto-chain is off until this plan is promoted. Gated phases 12 and 13 are run by Auto with Justin's go. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Workers write docs, code, and SQL files only. They never send SMS, apply SQL, deploy, or end a listing.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Require plans 06 and 17 Done and `mode:"score"` present on `brain-ebay-pulse`. Re-read `send-review-request` `handleBatch` and `shippo-webhook` `triggerReviewRequest`. Record that a `session_id` call skips `delay_days`, and whether `sms_request.enabled` is read. Record `reviews` columns used (rating, product_id, status, photo_url) and that email and phone must stay out of Brain payloads. Mark indexes Active On promote set Auto-chain on and leave Auto-run-gated unchanged. | README has Phase 1 findings; indexes Active; phase 1 Done | Promote if 06 or 17 is not Done; send SMS; change the coupon percent; call Twilio |
| 2 | Site-review policy note | Not started | 1 | P | Write `POLICY.md`. Coupons are for KK site reviews already stored in `review_settings`. Do not solicit eBay or Amazon reviews with a reward. Do not raise the percent. When plan 27's pack exists, this file points at it. SMS stays unsent by this plan | POLICY.md exists and forbids marketplace review rewards; phase 2 Done | Edit `review_settings`; edit plan 27's folder if it appears; send SMS |
| 3 | Sentiment view | Not started | 2 | D | One migration. `v_brain_review_sentiment`: product_id, rating_count, avg_rating, low_count (rating at or below 2). Status pending or approved only. Select list has no email, name, or phone. Revoke anon | View file exists; a grep of the file shows no reviewer_email; phase 3 Done | Apply it; select PII; change score weights |
| 4 | Coupon stats view | Not started | 2 | D | One migration. `v_brain_review_coupons`: issued count, used count (`used_at` not null), and discount_value from `review_coupons` joined to `reviews` on product code. No reviewer email | View file exists; no email column; phase 4 Done | Apply it; create coupons; change the 5 percent seed |
| 5 | Timing rules module | Not started | 2 | F | Add `_shared/brainReviewTiming.ts`. Pure: given order date, now, and delay_days, say send or wait. Default delay 7 and MTO 14 match the seed. node self-test: a delivery-day order with delay 7 returns wait | the node self-test exits 0, including the wait case; phase 5 Done | Call Twilio; edit `send-review-request` in this phase; read `enabled` |
| 6 | Review-test table | Not started | 2 | D | One migration. `brain_review_tests`: one open row, lever `review_timing` only, window_days default 28, hypothesis, previous_delay_days, status, outcome. RLS copied from `20261117_brain_act_log.sql` | File exists; partial unique index on open status; phase 6 Done | Apply it; insert a fake SKU into `brain_experiments` |
| 7 | Score why annotation | Not started | 3 | solo | Pure module or source-scan self-test (no Deno, no node: import). In the existing score mode only, copy the sentiment view into `why.review_sentiment`. Leave plan 06 weights unchanged. If the mode is missing, Blocked on plan 06 | node scripts/brain/35-reviews-and-ugc-p7-selftest.mjs exits 0; a comment in the mode says weights are unchanged; phase 7 Done | Deploy; change the weight numbers; select email |
| 8 | Low-rating bell mode | Not started | 7 | solo | Pure module or source-scan self-test (no Deno, no node: import). Add `mode:"review_quality"` on `brain-ebay-pulse`. One bell row per SKU per America/New_York day, theme `quality`, severity `action`, proposeOnly true. Text: stop restock, ping Justin, better supplier before a kill (REVIVE lever 8). Decision lever `supplier`, status `proposed`. Payload has sku, rating, count. No phone or email | node scripts/brain/35-reviews-and-ugc-p8-selftest.mjs exits 0; payload keys are listed in the README; phase 8 Done | Deploy; end a listing; write stock; call `send-review-request`; edit `brainPulseSensors.ts` |
| 9 | Honor delay on the delivery path | Not started | 5, 8 | F | Pure module or source-scan self-test (no Deno, no node: import). In `send-review-request` only: when `session_id` is set, skip the send if `brainReviewTiming` says wait. Do not read `sms_request.enabled`. Do not add a Twilio call. Log a skip reason in the function response, not an SMS | node scripts/brain/35-reviews-and-ugc-p9-selftest.mjs exits 0; a unit-level comment shows delay 7 waits on day 0; phase 9 Done | Deploy; send SMS; edit `shippo-webhook`; honor `enabled` |
| 10 | Phone review screen | Not started | 3, 4, 6 | U | Add `js/admin/brain/reviews.js` only. Show sentiment, coupon counts, and the open timing test. Large targets. Low-rating rows link to the existing reviews admin page. No email rendered | node --check passes; grep shows no email field; phase 10 Done | Edit `brain.html`; push; send SMS |
| 11 | Mount the tab | Not started | 10 | solo | Add one script tag and one tab on `pages/admin/brain.html`. If the file is missing, Blocked on plan 10 | Tag and button exist for a phone width; phase 11 Done | Edit other tab modules; push |
| 12 | Apply, deploy, push (GATED: owner go) | Not started | 8, 9, 11 | solo | Auto applies the view and table migrations, deploys `brain-ebay-pulse` and `send-review-request` with no new function, and pushes only this plan's files. Record 401 unauthenticated on both functions. Do not invoke a send | Objects live; both functions deployed; phase 12 Done | Call Twilio; change coupon percent; end a listing |
| 13 | Evidence and delay restore (GATED: owner go) | Not started | 12 | solo | Auto, owner go: query sentiment and coupon views (counts only) into `EVIDENCE.md`. Insert one quality bell only if a real rating at or below 2 exists; otherwise record none. Set `delay_days` to a test number, log a decision, then write the previous number back. Confirm no `sms_sends` row was created during this phase | Evidence shows counts, the restored delay, and zero SMS from this phase; phase 13 Done | Leave delay changed; send SMS; print a phone number in the evidence |
| 14 | UGC handoff and runbook | Not started | 13 | X | Write `UGC-HANDOFF.md` (plan 22 reads approved `photo_url` only, no generation here) and `RUNBOOK.md` (how to read a quality bell on a phone, what stop-restock means, where the delay lives) | Both files exist; the handoff forbids Higgsfield; phase 14 Done | Generate a video; call a creative API; deploy |
| 15 | Indexes + plan close | Not started | 14 | solo | Confirm every earlier row is Done, including the restored delay. Set Status Done (date) in this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four statuses are Done (date); phase 15 Done | Mark Done if delay was left changed or an SMS was sent; start another plan |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 3 sentiment view | Phase 4 coupon view | Phase 6 test table |

**Solo:** 1, 7, 8, 11, 12, 13, 15

Phase 9 depends on phase 8, so it does not edit `send-review-request` while a pulse solo phase is open. It still does not edit the pulse file.
