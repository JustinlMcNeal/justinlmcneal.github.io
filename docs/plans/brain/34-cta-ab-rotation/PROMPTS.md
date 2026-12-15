# KK Brain CTA and insert experiments — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/34-cta-ab-rotation phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/34-cta-ab-rotation-pN-selftest.mjs`.

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/34-cta-ab-rotation phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/roadmap.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/brain/17-site-pod/README.md; docs/plans/brain/07-learning-loop/README.md; docs/plans/brain/01-foundation/MARKETING-CONTEXT.md; js/admin/lineItemsOrders/labelPrint.js; supabase/migrations/20260517_b_cta_label_links_scans.sql; supabase/migrations/20251221_create_promotions.sql.

Do: If plan 17 or plan 07 Status does not start with Done, or brainLog.ts is missing, stop and leave this plan Not started. Do not create those files. Otherwise mark this plan, both indexes, and the roadmap Active. Set Auto-chain on and leave Auto-run-gated off. Record Phase 1 findings: the label_type check, the hardcoded direct15 URL, coupon_code_used, no scan-to-order foreign key, whether repo SQL seeds code direct15 and if so its type and value (do not change them), that canonicalLever("cta_offer") is null, the function count, and that no supabase/migrations/20270221* file exists. Do not take 20270220 or 20270222.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: edit labelPrint.js; create a promotion; change promotions.value; call an API.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Attribution contract

```text
Do KK brain/34-cta-ab-rotation phase 2.

Read: README findings + PHASES phase 2; MARKETING-CONTEXT.md.

Do: Write ATTRIBUTION.md. Scans are counts by label_type and week. Purchases are coupon_code_used in that window. A token is not a purchase. channel_cta means direct15 until a test row names another code. promotions.usage_count is an aggregate. State that this plan does not change promotions.value on direct15.

Exit when: ATTRIBUTION.md exists and forbids a fake join; phase 2 is Done.
Do not: invent a foreign key; change print files.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Weekly funnel view

```text
Do KK brain/34-cta-ab-rotation phase 3.

Read: README + ATTRIBUTION.md + PHASES phase 3; supabase/migrations/20260517_cta_label_prints.sql; supabase/migrations/20260517_b_cta_label_links_scans.sql.

Do: Add supabase/migrations/20270221_v_brain_cta_weekly.sql creating v_brain_cta_weekly. Count prints, links, and scans by week and label_type. security_invoker = true. Do not add a label type or store IP. Revoke anon and public. Grant select to authenticated and service_role.

Exit when: the view file exists and the check constraint is untouched; phase 3 is Done.
Do not: apply it; alter label_type.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Purchase cohort view

```text
Do KK brain/34-cta-ab-rotation phase 4.

Read: README + ATTRIBUTION.md + PHASES phase 4.

Do: Add supabase/migrations/20270221b_v_brain_cta_purchases.sql creating v_brain_cta_purchases. Count orders by coupon_code_used and week. Comment that this is a cohort, not a per-scan identity. security_invoker = true. Revoke anon and public. Grant authenticated SELECT. Do not write promotions.

Exit when: the view file exists with that comment; phase 4 is Done.
Do not: apply it; join scans to orders by guessing; write orders.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - CTA test table

```text
Do KK brain/34-cta-ab-rotation phase 5.

Read: README + ATTRIBUTION.md + PHASES phase 5; supabase/migrations/20261117_brain_act_log.sql.

Do: Add supabase/migrations/20270221c_brain_cta_tests.sql creating brain_cta_tests. One open row where status is proposed or active. Lever check: offer, insert_copy, qr_placement. window_days default 28 (CTA column only; windowFor of these levers is null). is_test default false. RLS matches the act log (admin select only, service role all, revoke anon and public, grant authenticated SELECT).

Exit when: the file exists with the partial unique index; phase 5 is Done.
Do not: apply it; insert into brain_experiments; invent a product SKU.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Proposal module

```text
Do KK brain/34-cta-ab-rotation phase 6.

Read: README decisions + ATTRIBUTION.md + PHASES phase 6.

Do: Add supabase/functions/_shared/brainCtaProposal.ts. Pure functions. Refuse a second lever while one test is open. Refuse a payload that names labelPrint.js, a promotion insert, or a change to promotions.value. Default lever offer, control direct15, window_days 28. Do not call windowFor. node self-test, and a node self-test that the second lever and a percent change are refused. Do not invoke the live function.

Exit when: node self-test and the refusal test pass; phase 6 is Done.
Do not: import the browser print file; call a network; edit the pulse index.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Proof: `node scripts/brain/34-cta-ab-rotation-p6-selftest.mjs` exits 0. Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno; a source-scan self-test is enough for that file.
```

## Phase 7 - Propose and close modes

```text
Do KK brain/34-cta-ab-rotation phase 7. SOLO.

Read: README + ATTRIBUTION.md + PHASES phase 7; brain-ebay-pulse/index.ts; _shared/brainLog.ts; _shared/brainCtaProposal.ts.

Do: Add mode cta_propose and mode cta_close to the mode union and return before runAllSensors. Keep preview, send, and store. Do not edit PulseItem or THEME_LEVERS. Admin JWT. Propose writes one decision, lever cta_offer, sku shop, platform site, usage_class light, stores is_test on the test row, and writes zero promotions rows. It does not change promotions.value. Close sets keep, revert, or inconclusive from the views and does not change print files. node self-test. Do not invoke the live function.

Exit when: `node scripts/brain/34-cta-ab-rotation-p7-selftest.mjs` exits 0 and the README says revert is a note for the next hand print; phase 7 is Done.
Do not: deploy; create a promotion; edit labelPrint.js; send SMS.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 - Phone results screen

```text
Do KK brain/34-cta-ab-rotation phase 8.

Read: README + ATTRIBUTION.md + PHASES phase 8.

Do: Add js/admin/brain/cta.js only. Show weekly prints, scans, and coupon counts, plus the open test. One propose button per lever, disabled when a test is open. 16px inputs, 44px targets. Empty state if the views are not applied. node --check.

Exit when: node --check passes; phase 8 is Done.
Do not: edit brain.html; push; print a label; write promotions.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Mount the tab

```text
Do KK brain/34-cta-ab-rotation phase 9. SOLO.

Read: README + PHASES phase 9; pages/admin/brain.html.

Do: If brain.html is missing, mark this phase Blocked on plan 10 and stop. Otherwise add one script tag and one tab button for cta.js in the phone layout.

Exit when: the tag and button exist; phase 9 is Done.
Do not: edit labelPrint.js or other tab modules; push.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Apply, deploy, push

```text
Do KK brain/34-cta-ab-rotation phase 10. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover this phase (it pushes to main).

Read: README + ATTRIBUTION.md + PHASES phase 10; the three 20270221 migration files; supabase/config.toml.

Do:
1. Confirm supabase/config.toml gained no new function block and no new folder under supabase/functions/.
2. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270221_v_brain_cta_weekly.sql
3. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270221b_v_brain_cta_purchases.sql
4. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270221c_brain_cta_tests.sql
5. node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_cta_tests --views v_brain_cta_weekly,v_brain_cta_purchases
   Require the output to contain RLS_AUDIT_PASSED.
6. supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt
7. node scripts/supabase/invoke-brain-pulse.mjs --unauth-check
8. With the same owner go, commit and push only these paths: the three migration files above, supabase/functions/brain-ebay-pulse/index.ts, supabase/functions/_shared/brainCtaProposal.ts, js/admin/brain/cta.js, pages/admin/brain.html. Do not bundle unrelated dirty files.
Record the 401. Never supabase db push. Never supabase functions download. Do not write promotions. Do not call cta_propose in this phase.

Exit when: the three files are applied; pulse is deployed; the 401 is recorded; only those paths are pushed; phase 10 is Done.
Do not: create a promotion; change promotions.value; change a print asset; call eBay; schedule a cron.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 10 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 11 - Live count evidence

```text
Do KK brain/34-cta-ab-rotation phase 11. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover this phase. Read-only.

Read: README + ATTRIBUTION.md + PHASES phase 11.

Do:
1. node scripts/supabase/brain-exec-sql.mjs --query "select * from public.v_brain_cta_weekly"
2. node scripts/supabase/brain-exec-sql.mjs --query "select * from public.v_brain_cta_purchases"
3. node scripts/supabase/brain-exec-sql.mjs --query "select code, type, value from public.promotions where code = 'direct15'"
Write the counts to EVIDENCE.md. Zero rows is valid. Record that labelPrint.js still contains direct15 and that promotions.value was not updated. Do not call cta_propose.

Exit when: EVIDENCE.md has the counts and the direct15 line; phase 11 is Done.
Do not: print a label; insert or update a promotion; send a message; deploy.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 11 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 12 - Preview does not print

```text
Do KK brain/34-cta-ab-rotation phase 12. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover this phase. One propose only. Do not change the 15% offer.

Read: README + PHASES phase 12.

Do:
1. node scripts/supabase/brain-exec-sql.mjs --query "select code, type, value from public.promotions where code = 'direct15'"
2. node scripts/supabase/brain-exec-sql.mjs --query "select count(*) as n from public.promotions"
3. On the phone, press propose once: lever offer, control direct15, is_test true, status proposed. Do not mark it active. The mode is admin JWT. Do not schedule it.
4. Repeat steps 1 and 2. code, type, value, and the count must match. A missing direct15 row must stay missing.
5. node scripts/supabase/brain-exec-sql.mjs --query "select id, lever, status from public.brain_decisions where lever = 'cta_offer' order by ts desc limit 1"
6. node scripts/supabase/brain-exec-sql.mjs --query "select count(*) as n from public.brain_cta_tests where status = 'proposed' and is_test = true and lever = 'offer'"
Confirm labelPrint.js and imgs/packing-label.png are unchanged. Append the before/after snapshots to EVIDENCE.md. Do not DELETE brain_decisions.

Exit when: evidence shows one proposed test, an unchanged direct15 value, and unchanged print files; phase 12 is Done.
Do not: mark the test active; change insert art; UPDATE promotions; start a second lever; deploy.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 13 - Runbook

```text
Do KK brain/34-cta-ab-rotation phase 13.

Read: README + ATTRIBUTION.md + EVIDENCE.md + PHASES phase 13.

Do: Write RUNBOOK.md. How Justin swaps an insert or a QR card by hand, how he marks a test active on the phone, and how to read cohort counts versus scans. State that the Brain does not print and does not change the 15% on direct15.

Exit when: the runbook says the Brain does not print; phase 13 is Done.
Do not: edit print files; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 14 - Indexes + plan close

```text
Do KK brain/34-cta-ab-rotation phase 14. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-13 are Done, including gated 10, 11, and 12. Set Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README; Done (date) on docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Leave Auto-run-gated off.

Exit when: those four statuses say Done (date); phase 14 is Done.
Do not: mark Done if print files or the 15% offer changed; start another plan's code; pass -Chain.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 14 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
