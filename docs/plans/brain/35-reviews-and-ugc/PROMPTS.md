# KK Brain reviews and UGC — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/reviews-and-ugc phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/35-reviews-and-ugc-pN-selftest.mjs`.

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/reviews-and-ugc phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/roadmap.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/brain/06-sku-score/README.md; docs/plans/brain/17-site-pod/README.md; supabase/functions/send-review-request/index.ts; supabase/functions/shippo-webhook/index.ts (triggerReviewRequest only); supabase/migrations/20260226_create_reviews.sql; supabase/migrations/20260416_create_review_requests.sql.

Do: If plan 06 or plan 17 is not Done, or mode score is missing, stop and leave this plan Not started. Record Phase 1 findings: session_id skips delay_days, whether sms_request.enabled is read, and which review columns are safe. Mark indexes Active.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: send SMS; change the coupon percent; call Twilio.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 - Site-review policy note

```text
Do KK brain/reviews-and-ugc phase 2.

Read: README findings + PHASES phase 2; docs/plans/brain/01-foundation/REVIVE-CHECKLIST.md; docs/plans/brain/01-foundation/SKU-SCORE.md.

Do: Write POLICY.md. Coupons stay on the KK site path already in review_settings. Do not solicit eBay or Amazon reviews with a reward. Do not raise the percent. Point at plan 27's pack when that folder exists. This plan sends no SMS.

Exit when: POLICY.md forbids marketplace review rewards; phase 2 is Done.
Do not: edit review_settings; send SMS; edit plan 27.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Sentiment view

```text
Do KK brain/reviews-and-ugc phase 3.

Read: README + POLICY.md + PHASES phase 3; supabase/migrations/20260226_create_reviews.sql.

Do: Add one migration creating v_brain_review_sentiment. Columns: product_id, rating_count, avg_rating, low_count for rating at or below 2. Status pending or approved only. No email, name, or phone. Revoke anon. Cite POLICY.md in the header.

Exit when: the file exists and a search shows no reviewer_email; phase 3 is Done.
Do not: apply it; select PII; change score weights.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Coupon stats view

```text
Do KK brain/reviews-and-ugc phase 4.

Read: README + POLICY.md + PHASES phase 4; the reviews migration's review_coupons section.

Do: Add one migration creating v_brain_review_coupons. Issued count, used count where used_at is not null, and discount_value, by product code. No reviewer email. Revoke anon. Cite POLICY.md.

Exit when: the file exists with no email column; phase 4 is Done.
Do not: apply it; create coupons; change the 5 percent seed.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Timing rules module

```text
Do KK brain/reviews-and-ugc phase 5.

Read: README + POLICY.md + PHASES phase 5; send-review-request handleBatch.

Do: Add supabase/functions/_shared/brainReviewTiming.ts. Pure function: order date, now, and delay_days return send or wait. Defaults 7 and 14 match the seed. Do not read sms_request.enabled. node self-test and a node self-test that delay 7 waits on day 0.

Exit when: the wait test passes; phase 5 is Done.
Do not: call Twilio; edit send-review-request in this phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Proof: `node scripts/brain/35-reviews-and-ugc-p5-selftest.mjs` exits 0. Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno; a source-scan self-test is enough for that file.
```

## Phase 6 - Review-test table

```text
Do KK brain/reviews-and-ugc phase 6.

Read: README + POLICY.md + PHASES phase 6; supabase/migrations/20261117_brain_act_log.sql.

Do: Add one migration creating brain_review_tests. One open row. Lever review_timing only. window_days default 28. previous_delay_days, hypothesis, status, outcome. RLS matches the act log.

Exit when: the file exists with the partial unique index; phase 6 is Done.
Do not: apply it; insert into brain_experiments.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Score why annotation

```text
Do KK brain/reviews-and-ugc phase 7. SOLO.

Read: README + POLICY.md + PHASES phase 7; brain-ebay-pulse score mode; the phase 3 view file; docs/plans/brain/06-sku-score/README.md weight line.

Do: In the existing score mode, copy the sentiment view into why.review_sentiment. Do not change the weight numbers. Comment that weights are unchanged. node self-test. If the mode is missing, mark Blocked on plan 06.

Exit when: `node scripts/brain/35-reviews-and-ugc-p7-selftest.mjs` exits 0 and the comment is present; phase 7 is Done.
Do not: deploy; change weights; select email.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 - Low-rating bell mode

```text
Do KK brain/reviews-and-ugc phase 8. SOLO.

Read: README + POLICY.md + PHASES phase 8; brain-ebay-pulse/index.ts; REVIVE-CHECKLIST lever 8; _shared/brainLog.ts.

Do: Add mode review_quality. One bell row per SKU per America/New_York day, theme quality, severity action, proposeOnly true. Text says stop restock and look for a better supplier before a kill. Decision lever supplier, status proposed. Payload is sku, rating, and count only. node self-test. List payload keys in the README.

Exit when: `node scripts/brain/35-reviews-and-ugc-p8-selftest.mjs` exits 0 and the keys are listed; phase 8 is Done.
Do not: deploy; end a listing; write stock; call send-review-request; edit brainPulseSensors.ts.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 9 - Honor delay on the delivery path

```text
Do KK brain/reviews-and-ugc phase 9.

Read: README + POLICY.md + PHASES phase 9; send-review-request/index.ts; _shared/brainReviewTiming.ts.

Do: When session_id is set, skip the send if brainReviewTiming says wait. Do not read sms_request.enabled. Do not add a Twilio call. Return a skip reason in the JSON response. node self-test. Comment that delay 7 waits on day 0.

Exit when: `node scripts/brain/35-reviews-and-ugc-p9-selftest.mjs` exits 0 and the comment is present; phase 9 is Done.
Do not: deploy; send SMS; edit shippo-webhook.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 10 - Phone review screen

```text
Do KK brain/reviews-and-ugc phase 10.

Read: README + POLICY.md + PHASES phase 10.

Do: Add js/admin/brain/reviews.js only. Show sentiment, coupon counts, and the open timing test. Large targets. Low-rating rows link to the existing reviews admin page. Render no email. node --check.

Exit when: node --check passes and a search shows no email field; phase 10 is Done.
Do not: edit brain.html; push; send SMS.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Mount the tab

```text
Do KK brain/reviews-and-ugc phase 11. SOLO.

Read: README + PHASES phase 11; pages/admin/brain.html.

Do: If brain.html is missing, mark this phase Blocked on plan 10 and stop. Otherwise add one script tag and one tab button for reviews.js in the phone layout.

Exit when: the tag and button exist; phase 11 is Done.
Do not: edit other tab modules; push.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Apply, deploy, push

```text
Do KK brain/reviews-and-ugc phase 12. SOLO.
This phase is gated. Auto runs it with Justin's go. Workers do not run it.

Read: README + POLICY.md + PHASES phase 12.

Do: Apply the view and table migrations. Deploy brain-ebay-pulse and send-review-request. Confirm the function count did not grow. Push only this plan's files. Record an unauthenticated 401 on both functions. Do not invoke a send.

Exit when: the objects are live and both functions are deployed; phase 12 is Done.
Do not: call Twilio; change the coupon percent; end a listing.
Stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 13 - Evidence and delay restore

```text
Do KK brain/reviews-and-ugc phase 13. SOLO.
This phase is gated. Auto runs it with Justin's go. Workers do not run it.

Read: README + POLICY.md + PHASES phase 13.

Do: Query the sentiment and coupon views and write counts only to EVIDENCE.md. Insert one quality bell only if a real rating at or below 2 exists; otherwise record none. Set delay_days to a test number, log a decision, then write the previous number back. Confirm this phase created no sms_sends row. Do not print a phone number.

Exit when: evidence shows the counts, the restored delay, and zero SMS from this phase; phase 13 is Done.
Do not: leave delay changed; send SMS.
Stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 14 - UGC handoff and runbook

```text
Do KK brain/reviews-and-ugc phase 14.

Read: README + POLICY.md + EVIDENCE.md + PHASES phase 14; docs/plans/brain/22-social-creative-pod/README.md.

Do: Write UGC-HANDOFF.md. Plan 22 may read approved photo_url rows. No video generation and no Higgsfield here. Write RUNBOOK.md: how to read a quality bell on a phone, what stop-restock means, and where delay_days lives.

Exit when: both files exist and the handoff forbids Higgsfield; phase 14 is Done.
Do not: generate a video; call a creative API; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 15 - Indexes + plan close

```text
Do KK brain/reviews-and-ugc phase 15. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-14 are Done and delay_days was restored. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four statuses say Done (date); phase 15 is Done.
Do not: mark Done if delay was left changed or an SMS was sent; start another plan's code.
Stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 15 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
