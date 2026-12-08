# KK Brain CTA and insert experiments — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/cta-ab-rotation phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/34-cta-ab-rotation-pN-selftest.mjs`.

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/cta-ab-rotation phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/roadmap.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/brain/17-site-pod/README.md; docs/plans/brain/07-learning-loop/README.md; docs/plans/brain/01-foundation/MARKETING-CONTEXT.md; js/admin/lineItemsOrders/labelPrint.js; supabase/migrations/20260517_b_cta_label_links_scans.sql; supabase/migrations/20251221_create_promotions.sql.

Do: If plan 17 or plan 07 is not Done, stop and leave this plan Not started. Record Phase 1 findings: the label_type check, the hardcoded direct15 URL, coupon_code_used, no scan-to-order foreign key, whether repo SQL seeds code direct15, and the function count. Mark indexes Active.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: edit labelPrint.js; create a promotion; call an API.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 - Attribution contract

```text
Do KK brain/cta-ab-rotation phase 2.

Read: README findings + PHASES phase 2; MARKETING-CONTEXT.md.

Do: Write ATTRIBUTION.md. Scans are counts by label_type and week. Purchases are coupon_code_used in that window. A token is not a purchase. channel_cta means direct15 until a test row names another code. promotions.usage_count is an aggregate.

Exit when: ATTRIBUTION.md exists and forbids a fake join; phase 2 is Done.
Do not: invent a foreign key; change print files.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Weekly funnel view

```text
Do KK brain/cta-ab-rotation phase 3.

Read: README + ATTRIBUTION.md + PHASES phase 3; supabase/migrations/20260517_cta_label_prints.sql; supabase/migrations/20260517_b_cta_label_links_scans.sql.

Do: Add one migration creating v_brain_cta_weekly. Count prints, links, and scans by week and label_type. Do not add a label type or store IP. Revoke anon. Grant select to authenticated and service_role.

Exit when: the view file exists and the check constraint is untouched; phase 3 is Done.
Do not: apply it; alter label_type.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Purchase cohort view

```text
Do KK brain/cta-ab-rotation phase 4.

Read: README + ATTRIBUTION.md + PHASES phase 4.

Do: Add one migration creating v_brain_cta_purchases. Count orders by coupon_code_used and week. Comment that this is a cohort, not a per-scan identity. Revoke anon.

Exit when: the view file exists with that comment; phase 4 is Done.
Do not: apply it; join scans to orders by guessing; write orders.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - CTA test table

```text
Do KK brain/cta-ab-rotation phase 5.

Read: README + ATTRIBUTION.md + PHASES phase 5; supabase/migrations/20261117_brain_act_log.sql.

Do: Add one migration creating brain_cta_tests. One open row where status is proposed or active. Lever check: offer, insert_copy, qr_placement. window_days default 28. RLS matches the act log (admin select only, service role all, revoke anon).

Exit when: the file exists with the partial unique index; phase 5 is Done.
Do not: apply it; insert into brain_experiments; invent a product SKU.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Proposal module

```text
Do KK brain/cta-ab-rotation phase 6.

Read: README decisions + ATTRIBUTION.md + PHASES phase 6.

Do: Add supabase/functions/_shared/brainCtaProposal.ts. Pure functions. Refuse a second lever while one test is open. Refuse a payload that names labelPrint.js or a promotion insert. Default lever offer, control direct15, window 28. node self-test, and a node self-test that the second lever is refused.

Exit when: node self-test and the refusal test pass; phase 6 is Done.
Do not: import the browser print file; call a network; edit the pulse index.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Proof: `node scripts/brain/34-cta-ab-rotation-p6-selftest.mjs` exits 0. Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno; a source-scan self-test is enough for that file.
```

## Phase 7 - Propose and close modes

```text
Do KK brain/cta-ab-rotation phase 7. SOLO.

Read: README + ATTRIBUTION.md + PHASES phase 7; brain-ebay-pulse/index.ts; _shared/brainLog.ts; _shared/brainCtaProposal.ts.

Do: Add mode cta_propose and mode cta_close. Admin JWT. Propose writes one decision, lever cta_offer, sku shop, platform site, usage_class light. Close sets keep, revert, or inconclusive from the views and does not change print files. node self-test.

Exit when: `node scripts/brain/34-cta-ab-rotation-p7-selftest.mjs` exits 0 and the README says revert is a note for the next hand print; phase 7 is Done.
Do not: deploy; create a promotion; edit labelPrint.js; send SMS.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 - Phone results screen

```text
Do KK brain/cta-ab-rotation phase 8.

Read: README + ATTRIBUTION.md + PHASES phase 8.

Do: Add js/admin/brain/cta.js only. Show weekly prints, scans, and coupon counts, plus the open test. One propose button per lever, disabled when a test is open. 16px inputs, 44px targets. Empty state if the views are not applied. node --check.

Exit when: node --check passes; phase 8 is Done.
Do not: edit brain.html; push; print a label; write promotions.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Mount the tab

```text
Do KK brain/cta-ab-rotation phase 9. SOLO.

Read: README + PHASES phase 9; pages/admin/brain.html.

Do: If brain.html is missing, mark this phase Blocked on plan 10 and stop. Otherwise add one script tag and one tab button for cta.js in the phone layout.

Exit when: the tag and button exist; phase 9 is Done.
Do not: edit labelPrint.js or other tab modules; push.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Apply, deploy, push

```text
Do KK brain/cta-ab-rotation phase 10. SOLO.
This phase is gated. Auto runs it with Justin's go. Workers do not run it.

Read: README + ATTRIBUTION.md + PHASES phase 10.

Do: Apply the three migrations. Deploy brain-ebay-pulse. Confirm the function count did not grow. Push only this plan's files and the brain.html mount. Record RLS and an unauthenticated 401.

Exit when: the views and table are live and the function is deployed; phase 10 is Done.
Do not: create a promotion; change a print asset; call eBay.
Stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Live count evidence

```text
Do KK brain/cta-ab-rotation phase 11. SOLO.
This phase is gated. Auto runs it with Justin's go. Workers do not run it.

Read: README + ATTRIBUTION.md + PHASES phase 11.

Do: Read-only query of both views for the last 30 days. Write the counts to EVIDENCE.md. Zero is valid. Record that labelPrint.js on main still contains direct15.

Exit when: EVIDENCE.md has the counts and the direct15 line; phase 11 is Done.
Do not: print a label; insert a promotion; send a message.
Stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Preview does not print

```text
Do KK brain/cta-ab-rotation phase 12. SOLO.
This phase is gated. Auto runs it with Justin's go. Workers do not run it.

Read: README + PHASES phase 12.

Do: Call cta_propose once. Confirm one brain_cta_tests row and one decision row. Confirm no new promotions row. Confirm labelPrint.js and imgs/packing-label.png are unchanged. Append that to EVIDENCE.md.

Exit when: evidence shows one proposed test and unchanged print files; phase 12 is Done.
Do not: mark the test active; change insert art; start a second lever.
Stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 13 - Runbook

```text
Do KK brain/cta-ab-rotation phase 13.

Read: README + ATTRIBUTION.md + EVIDENCE.md + PHASES phase 13.

Do: Write RUNBOOK.md. How Justin swaps an insert or a QR card by hand, how he marks a test active on the phone, and how to read cohort counts versus scans.

Exit when: the runbook says the Brain does not print; phase 13 is Done.
Do not: edit print files; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 14 - Indexes + plan close

```text
Do KK brain/cta-ab-rotation phase 14. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-13 are Done, including gated 10, 11, and 12. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four statuses say Done (date); phase 14 is Done.
Do not: mark Done if print files changed; start another plan's code.
Stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/34-cta-ab-rotation -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
