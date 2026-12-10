# KK Brain image pipeline — prompts

**Every** PHASES row has a block. Smojo start: `"complete plan 29-image-pipeline"`. Chat slug: `Do KK brain/image-pipeline phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/29-image-pipeline-pN-selftest.mjs`.

Fail closed unless `ebay_do_not_list === false`. `loadEbayDoNotListProductIds` empty-on-error is not clearance. Never auto-end a listing. Experiment lever is `canonicalLever('images'|'image') = 'image'`. Days only from `windowFor('image')`.

---

## Phase 1 — Promote + findings (solo)

```text
Do KK brain/image-pipeline phase 1. SOLO.

Read: this README + PHASES phase 1; ENDGAME plan 29; plan 14 README status; plan 07 README (`canonicalLever`, `windowFor`); plan 09 README status; ebay-manage-listing `update_item`, `get_item`, `update_item_group`; ebayListingPublishUtils.ts `buildImageUrlsFromProduct`; ebayDoNotList.ts; 20261104 storage hardening; 20261117_brain_act_log.sql; brainPulseUtils.ts theme union; brainLogCore.ts THEME_LEVERS; supabase/config.toml.

Do: If plan 14, 07, or 09 Status does not start with Done, or `_shared/brainLog.ts` / brain_experiments / brain_settings are missing, stop and leave Not started. Otherwise mark brain/29-image-pipeline Active on this README, both indexes, and the roadmap; set **Auto-chain:** on and leave **Auto-run-gated:** off. Write Phase 1 findings: image columns actually found, the 24-URL slice, bucket names, whether a shot-role column exists, that a failed `get_item` must abort before PUT, that `update_item_group` wipes a partial body, that `loadEbayDoNotListProductIds` returns empty on error, whether brainImageGap.ts and pages/admin/brain.html exist, `[functions.*]` count, and that prefix 20270216 is free (28 owns 20270215, 30 owns 20270217). Also require plan 27 Done and _shared/brainPolicy.ts exporting checkBrainPolicy; else leave Not started.

Exit when: findings are in the README; indexes are Active only because 14+07+09 are Done; phase 1 is Done.
Do not: change code; call eBay or an image API; invent a column; promote if a dep is missing; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 2 — Tool shortlist and budget

```text
Do KK brain/image-pipeline phase 2.

Read: README decisions + Phase 1 findings; PHASES phase 2; USAGE.md; plan 22 README (Higgsfield is video).

Do: Write IMAGE-TOOLS.md in this folder. Three classes: manual upload at $0, Super-pool generator marked heavy and off, separate-budget still tool that stays unnamed until Justin writes a name and a max cents. State that this plan does not call a generator under the shrug default. Do not look up or invent a price.

Exit when: the file lists those three classes and no dollar price except $0 for manual; phase 2 is Done.
Do not: call a vendor; spend; turn a generator on; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 — Image-gap view

```text
Do KK brain/image-pipeline phase 3.

Read: README Phase 1 findings; PHASES phase 3.

Do: Add supabase/migrations/20270216_v_brain_image_gaps.sql. View v_brain_image_gaps selects only columns phase 1 confirmed: missing primary, catalog, hover, variant preview, active gallery count, ebay_do_not_list, ebay_status. security_invoker = true. Revoke PUBLIC and anon. Grant authenticated SELECT. No new table. No role column.

Exit when: the file exists and a search shows only confirmed columns; phase 3 is Done.
Do not: apply it; call eBay; take prefix 20270215 or 20270217; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 — Staging tables and bucket SQL

```text
Do KK brain/image-pipeline phase 4.

Read: README decisions; PHASES phase 4; supabase/migrations/20261117_brain_act_log.sql; an existing storage.buckets insert (20260109_create_social_storage_bucket.sql) for shape only.

Do: Add supabase/migrations/20270216b_brain_image_staging.sql. Tables brain_image_originals (product_id, sku, url, source, stored_at; unique on product_id + url) and brain_image_jobs (product_id, sku, role check lifestyle/scale/variant/other, status check proposed/approved/applied/reverted/rejected, before_urls jsonb, after_urls jsonb, tool text, cost_cents int, decision_id, act_log_id). RLS on, admin SELECT via COALESCE(public.is_admin(), false), service role all, revoke anon/public, grant authenticated SELECT only. No authenticated UPDATE or DELETE on originals. Idempotent insert of bucket product-image-staging with public false and an admin read policy. No public policy.

Exit when: the file matches that RLS shape and the bucket is private; phase 4 is Done.
Do not: apply it; upload a file; make a bucket public; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 — Truth-rules module

```text
Do KK brain/image-pipeline phase 5.

Read: README + IMAGE-TOOLS.md + PHASES phase 5.

Do: Add supabase/functions/_shared/brainImageRules.ts. Refuse a set longer than 24, an empty after set, a note that asks to change color or size, and brand or logo wording in the note. Require each original URL to appear in before_urls. Refuse unless ebay_do_not_list === false. On lookup error, refuse. Export a pure function. No fetch.

Exit when: `node scripts/brain/29-image-pipeline-p5-selftest.mjs` exits 0; phase 5 is Done.
Do not: edit brain-safe-act; call a model or eBay; treat an empty do-not-list set as clear; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 6 — Gap detector module

```text
Do KK brain/image-pipeline phase 6.

Read: README Phase 1 findings; PHASES phase 6; brainImageGap.ts if it already exists.

Do: Add or extend supabase/functions/_shared/brainImageGap.ts. From a gap-view row, return which confirmed field is missing and leave requested role null. If the file already exists, keep its exports. Never return imageUrls meant for eBay. brainImageGap.ts already exists from plan 14 (confirmed 2026-12-10): extend it and keep every export.

Exit when: `node scripts/brain/29-image-pipeline-p6-selftest.mjs` exits 0; phase 6 is Done.
Do not: generate an image; edit brain-ebay-pulse; invent a column; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 7 — Pulse gap scan

```text
Do KK brain/image-pipeline phase 7. SOLO.

Read: README + PHASES phase 7; brain-ebay-pulse/index.ts; brainImageGap.ts; brainPulseUtils.ts; brainLogCore.ts; brainLog.ts; 20261116_brain_notifications.sql.

Do: Add mode image_gap_scan, branched before runAllSensors. Keep preview, send, and store. Light. For each gap row, refuse unless ebay_do_not_list === false (lookup error refuses). Insert one brain_notifications row theme image_draft, propose_only, decision_id set, deduped per SKU per day. Add image_draft to PulseItem["theme"] and THEME_LEVERS.image_draft = "image" in brainLogCore.ts. Write a decision lever image status proposed through brainLog.ts. Do not add a function folder. Do not use theme image_gap. Rank gap rows by sell-through (plan 06 score, then 30-day units; findings name the columns) and insert at most 3 image_draft bells per day. Call checkBrainPolicy before the do-not-list check.

Exit when: `node scripts/brain/29-image-pipeline-p7-selftest.mjs` exits 0; phase 7 is Done.
Do not: deploy; call eBay; send push; edit brainPulseSensors.ts; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 — Experiment window helper

```text
Do KK brain/image-pipeline phase 8.

Read: README + PHASES phase 8; brainExperimentCore.ts `canonicalLever` and `windowFor`.

Do: Add supabase/functions/_shared/brainImageExperiment.ts. Lever is canonicalLever of images or image, which is image. Days only from windowFor('image'). One open experiment per SKU. If the caller says brain_experiments is missing, return blocked_no_experiments and do not create the table. Do not hardcode 7 or 10.

Exit when: `node scripts/brain/29-image-pipeline-p8-selftest.mjs` exits 0; phase 8 is Done.
Do not: deploy; open two experiments; call eBay; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 9 — Phone approval page

```text
Do KK brain/image-pipeline phase 9.

Read: README phone decision; PHASES phase 9; one existing pages/admin/*.html for the page shell.

Do: Add pages/admin/image-approvals.html and js/admin/brainImageApprovals.js. List jobs. Stack before/after under 720px and place them side by side at 720px or wider. Approve and Reject buttons call mode image_decide and must not call eBay. Large tap targets. Do not edit pages/admin/brain.html.

Exit when: node --check passes on the script; both buttons are in the page; phase 9 is Done.
Do not: edit adminNav.js; push to main; call eBay; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 — Bell deep link

```text
Do KK brain/image-pipeline phase 10. SOLO.

Read: README; PHASES phase 10; js/shared/adminNav.js (stock_sync confirm and BELL_THEME_PAGES).

Do: Add BELL_THEME_PAGES.image_draft as a link to /pages/admin/image-approvals.html. Do not change the stock_sync confirm path. The link must not call brain-safe-act.

Exit when: the theme handler exists and stock_sync is unchanged; phase 10 is Done.
Do not: push to main; send push; add theme image_gap; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 — Apply and undo modes

```text
Do KK brain/image-pipeline phase 11. SOLO.

Read: README + PHASES phase 11; brain-safe-act/index.ts; brainImageRules.ts; brainImageExperiment.ts; brainLog.ts.

Do: Add modes image_decide, image_preview, image_confirm, and image_undo. Preview is DB-only and stores before_urls. Confirm refuses when settings are unreadable, acts_enabled is not true, ebay_image_set is not true, rules fail, ebay_do_not_list is not exactly false, the do-not-list lookup errors, or another image experiment is open. Confirm calls get_item first and aborts unless it succeeds, then update_item with the new imageUrls and the quantity from that GET. Refuse ebay_item_group_key. Do not call update_item_group. Copy originals first. Undo sends before_urls. If the decision write fails, do not apply. Experiment days only from windowFor('image'). List every refusal code in the README. Do not send title, price, or ads. Do not end a listing. Call checkBrainPolicy before preview and confirm; a block refuses that SKU. No away gate on image acts (listing-class like plan 14) and image_undo is never refused. Keep or revert reads profit from v_order_summary_plus.profit_cents, not revenue.

Exit when: `node scripts/brain/29-image-pipeline-p11-selftest.mjs` exits 0; refusal codes are listed; phase 11 is Done.
Do not: deploy; invoke the function; turn the flag on; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 12 — Rule fixtures

```text
Do KK brain/image-pipeline phase 12.

Read: brainImageRules.ts; brainImageExperiment.ts; PHASES phase 12.

Do: Add a node self-test that refuses a 25th URL, refuses a recolor note, refuses do-not-list null and a lookup error, checks undo uses before_urls, treats missing settings as fail closed, and checks canonicalLever('images') is image with days from windowFor only. Run that test only.

Exit when: `node scripts/brain/29-image-pipeline-p12-selftest.mjs` exits 0; phase 12 is Done.
Do not: call eBay; deploy; hardcode 7 or 10; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Proof: `node scripts/brain/29-image-pipeline-p12-selftest.mjs` exits 0. Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno; a source-scan self-test is enough for that file.
```

## Phase 13 — Apply, deploy, and push (GATED)

```text
Do KK brain/image-pipeline phase 13. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover push to main.

Read: PHASES phase 13; supabase/migrations/20270216_v_brain_image_gaps.sql; supabase/migrations/20270216b_brain_image_staging.sql; supabase/config.toml.

Do:
1. Re-check `[functions.*]` count (must not add a function).
2. `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270216_v_brain_image_gaps.sql`
3. `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270216b_brain_image_staging.sql`
4. `node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_image_originals` and `--audit-rls brain_image_jobs` — require `RLS_AUDIT_PASSED`.
5. `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`
6. `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`
7. Unauthenticated POST to both functions → 401. Record in EVIDENCE.md. Function count unchanged.
8. Commit and push only pages/admin/image-approvals.html, js/admin/brainImageApprovals.js, and the adminNav.js image_draft link. Leave ebay_image_set false.
Do not: call update_item; run a generator; turn the flag on; `supabase db push`; `functions download`; schedule cron; push unrelated files.

Exit when: both migrations applied; both functions deployed; 401s recorded; named files pushed; flag still false; phase 13 Done.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 13 -Status "Blocked (<reason>)"` without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 14 — One-SKU image smoke (GATED)

```text
Do KK brain/image-pipeline phase 14. SOLO.
**Auto-run-gated:** off — wait for Justin's explicit go (standing go does NOT cover a live image write).

Read: README + PHASES phase 14; IMAGE-TOOLS.md; brain-safe-act image_preview / image_confirm / image_undo.

Do: Justin names one single-SKU listing with ebay_do_not_list === false. A lookup error refuses; do not treat an empty do-not-list set as clear. With ebay_image_set false, image_confirm refuses. Turn the flag on for this SKU. get_item must succeed. Round-trip the current imageUrls (keep that GET's quantity), read them back, undo, read them back. Apply an approved staged set only if he gives a second go in this chat, then undo that too. Write EVIDENCE.md with both act ids and URL counts. payload.is_test true on synthetic rows. Do not DELETE brain_decisions. Turn ebay_image_set false. No generator unless IMAGE-TOOLS.md names a tool and a max cents and this go repeats that cap; then one image only.
Do not: a second listing; title, price, ads, or end; update_item_group; leave the flag on; send-push-notification.

Exit when: evidence shows refuse-when-off, apply, and undo; the flag is off; phase 14 Done.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 14 -Status "Blocked (<reason>)"` without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 15 — Ops runbook

```text
Do KK brain/image-pipeline phase 15.

Read: README, EVIDENCE.md, IMAGE-TOOLS.md, PHASES phase 15.

Do: Write RUNBOOK.md: stage, approve on a phone, flag off by default, undo restores before_urls, originals are append-only, canonicalLever images to image, days from windowFor('image') only, do-not-list fail closed, generators stay off until the tool file names one. Link EVIDENCE.md from the README.

Exit when: the runbook exists and links the evidence; phase 15 is Done.
Do not: deploy; change live images; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 15 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 16 — Indexes + plan close (solo)

```text
Do KK brain/image-pipeline phase 16. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-15 are Done, including gated 13 and 14. Set Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README. Set Done (date) on docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Leave Auto-run-gated unchanged.

Exit when: those four statuses say Done (date); phase 16 is Done.
Do not: mark Done with a gated phase still open; start another plan's code.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 16 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
