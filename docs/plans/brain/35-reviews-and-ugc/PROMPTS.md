# KK Brain reviews and UGC — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/reviews-and-ugc phase N`. Smojo start slug: `"complete plan 35-reviews-and-ugc"`.

Hard rules for every block: no marketplace write, no listing end, no spend, no customer SMS, email, or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Do not invoke `send-review-request` (`verify_jwt` is false and the function has no auth check; `batch: true` can send SMS). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/35-reviews-and-ugc-pN-selftest.mjs`. `reviews.product_id` joins `products.code` (TEXT), not `products.id`.

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/reviews-and-ugc phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/roadmap.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/brain/06-sku-score/README.md (status line); docs/plans/brain/17-site-pod/README.md (status line); supabase/functions/send-review-request/index.ts; supabase/functions/shippo-webhook/index.ts (triggerReviewRequest only); supabase/migrations/20260226_create_reviews.sql; supabase/functions/_shared/brainPulseUtils.ts (PulseItem theme union); supabase/functions/_shared/brainLogCore.ts (THEME_LEVERS); supabase/config.toml ([functions.send-review-request]). Confirm _shared/brainLog.ts and pages/admin/brain.html exist.

Do: If plan 06 or plan 17 Status does not start with Done, or brainLog.ts or brain.html is missing, stop and leave this plan Not started. Do not create those files. Record Phase 1 findings: session_id skips delay_days; verify_jwt is false and there is no auth check; whether sms_request.enabled is read; reviews.product_id is TEXT and equals products.code; quality is absent from PulseItem and THEME_LEVERS; prefix 20270222 is unused (no migration file, plan 34 has 20270221, plan 36 has 20270223). Mark this plan, both indexes, and the roadmap Active. Set Auto-chain on and leave Auto-run-gated off.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: send SMS; change the coupon percent; invoke send-review-request; end a listing.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Site-review policy note

```text
Do KK brain/reviews-and-ugc phase 2.

Read: README findings + PHASES phase 2; docs/plans/brain/01-foundation/REVIVE-CHECKLIST.md; docs/plans/brain/01-foundation/SKU-SCORE.md.

Do: Write POLICY.md. Coupons stay on the KK site path already in review_settings. Do not solicit eBay or Amazon reviews with a reward. Do not raise the percent. Do not end a listing. Point at plan 27's pack when that folder exists. This plan sends no SMS and does not invoke send-review-request.

Exit when: POLICY.md forbids marketplace review rewards and listing ends; phase 2 is Done.
Do not: edit review_settings; send SMS; edit plan 27.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Sentiment view

```text
Do KK brain/reviews-and-ugc phase 3.

Read: README + POLICY.md + PHASES phase 3; supabase/migrations/20260226_create_reviews.sql.

Do: Add supabase/migrations/20270222_v_brain_review_sentiment.sql. security_invoker = true. Columns: product_id (the code), rating_count, avg_rating, low_count for rating at or below 2. Status pending or approved only. Join products only on products.code = reviews.product_id. No email, name, or phone. Revoke anon and public. Grant SELECT to authenticated and service_role. Cite POLICY.md in the header.

Exit when: the file exists, a search shows no reviewer_email, and the join is products.code; phase 3 is Done.
Do not: apply it; select PII; change score weights; join products.id.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Coupon stats view

```text
Do KK brain/reviews-and-ugc phase 4.

Read: README + POLICY.md + PHASES phase 4; the reviews migration's review_coupons section.

Do: Add supabase/migrations/20270222b_v_brain_review_coupons.sql. security_invoker = true. Issued count, used count where used_at is not null, and discount_value. Join review_coupons.review_id to reviews.id. Product key is reviews.product_id, which equals products.code. No reviewer email. Same grants as phase 3. Cite POLICY.md.

Exit when: the file exists, the join is review_id, and there is no email column; phase 4 is Done.
Do not: apply it; create coupons; change the 5 percent seed; join products.id.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Timing rules module

```text
Do KK brain/reviews-and-ugc phase 5.

Read: README + POLICY.md + PHASES phase 5; send-review-request handleBatch (read only).

Do: Add supabase/functions/_shared/brainReviewTiming.ts. Pure function: order date, now, and delay_days return send or wait. Defaults 7 and 14 match the seed. Do not read sms_request.enabled. Add scripts/brain/35-reviews-and-ugc-p5-selftest.mjs that proves delay 7 waits on day 0.

Exit when: `node scripts/brain/35-reviews-and-ugc-p5-selftest.mjs` exits 0; phase 5 is Done.
Do not: call Twilio; edit send-review-request in this phase; invoke the function.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Proof: the self-test imports the pure module only. Zero Deno, zero URL imports, zero node: imports.
```

## Phase 6 - Review-test table

```text
Do KK brain/reviews-and-ugc phase 6.

Read: README + POLICY.md + PHASES phase 6; supabase/migrations/20261117_brain_act_log.sql.

Do: Add supabase/migrations/20270222c_brain_review_tests.sql. One open row. Lever review_timing only. window_days default 28. previous_delay_days, hypothesis, status, outcome. RLS matches the act log. This table is not brain_experiments. Do not call windowFor.

Exit when: the file exists with the partial unique index; phase 6 is Done.
Do not: apply it; insert into brain_experiments.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Score why annotation

```text
Do KK brain/reviews-and-ugc phase 7. SOLO.

Read: README + POLICY.md + PHASES phase 7; brain-ebay-pulse score mode; the phase 3 view file; docs/plans/brain/06-sku-score/README.md weight line.

Do: In the existing score mode, copy the sentiment view into why.review_sentiment. Do not change the weight numbers. Comment that weights are unchanged. Source-scan self-test. If the mode is missing, mark Blocked on plan 06 and do not chain.

Exit when: `node scripts/brain/35-reviews-and-ugc-p7-selftest.mjs` exits 0 and the comment is present; phase 7 is Done.
Do not: deploy; change weights; select email; add a theme.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Do not import the edge file. The self-test reads the source and rejects node: imports.
```

## Phase 8 - Low-rating bell mode

```text
Do KK brain/reviews-and-ugc phase 8. SOLO.

Read: README + POLICY.md + PHASES phase 8; brain-ebay-pulse/index.ts; brainPulseUtils.ts PulseItem theme union; brainLogCore.ts THEME_LEVERS; REVIVE-CHECKLIST lever 8; _shared/brainLog.ts.

Do: Add quality to PulseItem["theme"] and THEME_LEVERS.quality = "supplier" in brainLogCore.ts. Add mode review_quality and return before runAllSensors. One bell per SKU per America/New_York day, theme quality, severity action, proposeOnly true. Stamp decision_id and dedupe YYYY-MM-DD:<sku>:review-quality. Text says stop restock and look for a better supplier before a kill. Decision lever supplier, status proposed, usage_class light. Do not call windowFor. Do not insert brain_experiments. Payload is sku, rating, and count only. Keep existing pulse modes. Source-scan self-test. List payload keys in the README.

Exit when: `node scripts/brain/35-reviews-and-ugc-p8-selftest.mjs` exits 0 and the keys are listed; phase 8 is Done.
Do not: deploy; end a listing; write stock; call send-review-request; edit brainPulseSensors.ts or adminNav.js.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Do not import the edge file. The self-test reads the source and rejects node: imports.
```

## Phase 9 - Honor delay on the delivery path

```text
Do KK brain/reviews-and-ugc phase 9.

Read: README + POLICY.md + PHASES phase 9; send-review-request/index.ts; _shared/brainReviewTiming.ts.

Do: When session_id is set, skip the send if brainReviewTiming says wait. Do not read sms_request.enabled. Do not add a Twilio call. Do not rewrite auth in this phase. Return a skip reason in the JSON response. Comment that delay 7 waits on day 0. Source-scan self-test.

Exit when: `node scripts/brain/35-reviews-and-ugc-p9-selftest.mjs` exits 0 and the comment is present; phase 9 is Done.
Do not: deploy; invoke the function; send SMS; edit shippo-webhook.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Do not import the edge file. The self-test reads the source and rejects node: imports.
```

## Phase 10 - Phone review screen

```text
Do KK brain/reviews-and-ugc phase 10.

Read: README + POLICY.md + PHASES phase 10.

Do: Add js/admin/brain/reviews.js only. Show sentiment, coupon counts, and the open timing test. Large targets. Low-rating rows link to the existing reviews admin page. Render no email. node --check js/admin/brain/reviews.js.

Exit when: node --check passes and a search shows no email field; phase 10 is Done.
Do not: edit brain.html; push; send SMS.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Mount the tab

```text
Do KK brain/reviews-and-ugc phase 11. SOLO.

Read: README + PHASES phase 11; pages/admin/brain.html.

Do: brain.html must already exist. Add one script tag and one tab button for reviews.js in the phone layout. Do not recreate the page.

Exit when: the tag and button exist; phase 11 is Done.
Do not: edit other tab modules; push; edit adminNav.js.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Apply and deploy

```text
Do KK brain/reviews-and-ugc phase 12. SOLO.
Auto-run-gated: off. Wait for Justin's go in this chat before any command. Standing go does not cover this phase.

Read: README + POLICY.md + PHASES phase 12; the three 20270222 migration files; supabase/config.toml.

Do:
1. Confirm supabase/config.toml gained no new function block and no new folder under supabase/functions/.
2. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270222_v_brain_review_sentiment.sql
3. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270222b_v_brain_review_coupons.sql
4. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270222c_brain_review_tests.sql
5. node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_review_tests
   Require the output to contain RLS_AUDIT_PASSED.
6. node scripts/supabase/brain-exec-sql.mjs --query "select grantee, table_name, privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name in ('v_brain_review_sentiment','v_brain_review_coupons') order by 2, 1"
   Require anon absent. Require authenticated and service_role have SELECT.
7. supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt
8. node scripts/supabase/invoke-brain-pulse.mjs --unauth-check
   Require PASS 401. Do not pass --mode review_quality.
9. supabase functions deploy send-review-request --project-ref yxdzvzscufkvewecvagq --no-verify-jwt
   Do not invoke it. Do not pass --fn send-review-request. A batch body can send SMS.
10. Only after a second yes in this chat: commit and push only js/admin/brain/reviews.js and pages/admin/brain.html. Do not add other dirty files.
Record the 401 and the grant rows in the README.

Exit when: the three files are applied; pulse returned 401; send-review-request was deployed and not invoked; phase 12 is Done.
Do not: call Twilio; change the coupon percent; end a listing; supabase db push; functions download.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 13 - Evidence and delay restore

```text
Do KK brain/reviews-and-ugc phase 13. SOLO.
Auto-run-gated: off. Wait for Justin's go in this chat before any command. Standing go does not cover the delay write or a bell insert.

Read: README + POLICY.md + PHASES phase 13. Use the review_settings key phase 1 named (expected sms_request).

Do:
1. node scripts/supabase/brain-exec-sql.mjs --query "select product_id, rating_count, avg_rating, low_count from public.v_brain_review_sentiment"
2. node scripts/supabase/brain-exec-sql.mjs --query "select * from public.v_brain_review_coupons"
   Write counts only to EVIDENCE.md. No email, name, or phone.
3. Count public.sms_sends. Record the count.
4. Read the live JSON, set delay_days to 99, then write the old number back before Done. 99 is longer than the seed, so a concurrent delivery waits. Use the key phase 1 named (expected sms_request). Substitute OLD with the number from the select:
   node scripts/supabase/brain-exec-sql.mjs --query "select value->>'delay_days' as delay_days from public.review_settings where key = 'sms_request'"
   node scripts/supabase/brain-exec-sql.mjs --query "update public.review_settings set value = jsonb_set(value, '{delay_days}', '99'::jsonb) where key = 'sms_request'"
   node scripts/supabase/brain-exec-sql.mjs --query "update public.review_settings set value = jsonb_set(value, '{delay_days}', to_jsonb(OLD::int)) where key = 'sms_request'"
   Select delay_days again and require OLD. Do not leave 99 in place. If the key name differs, use the key phase 1 recorded.
5. Count public.sms_sends again. It must match step 3.
6. If every low_count is 0, do not invoke pulse and write "none". If any low_count is greater than 0:
   node scripts/supabase/invoke-brain-pulse.mjs --mode review_quality
   That mode inserts one propose-only bell per low SKU per America/New_York day. It does not end a listing. Record the ids. Do not call ebay-manage-listing.
Do not call send-review-request.

Exit when: evidence shows the counts, the restored delay, and an unchanged sms_sends count; phase 13 is Done.
Do not: leave delay changed; send SMS; print a phone number; invoke send-review-request.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 13 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 14 - UGC handoff and runbook

```text
Do KK brain/reviews-and-ugc phase 14.

Read: README + POLICY.md + EVIDENCE.md + PHASES phase 14; docs/plans/brain/22-social-creative-pod/README.md.

Do: Write UGC-HANDOFF.md. Plan 22 may read approved photo_url rows. No video generation and no Higgsfield here. Write RUNBOOK.md: how to read a quality bell on a phone, what stop-restock means, that the bell does not end a listing or write stock, and where delay_days lives.

Exit when: both files exist, the handoff forbids Higgsfield, and the runbook forbids an end-listing; phase 14 is Done.
Do not: generate a video; call a creative API; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 15 - Indexes + plan close

```text
Do KK brain/reviews-and-ugc phase 15. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-14 are Done, delay_days was restored, and this plan created no sms_sends row. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated off.

Exit when: those four statuses say Done (date); phase 15 is Done.
Do not: mark Done if delay was left changed or an SMS was sent; start another plan's code; pass -Chain.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/35-reviews-and-ugc -Phase 15 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
