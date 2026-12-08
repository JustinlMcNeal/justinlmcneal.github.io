# KK Brain image pipeline — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/image-pipeline phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/29-image-pipeline-pN-selftest.mjs`.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/image-pipeline phase 1. SOLO.

Read: this plan README + PHASES phase 1; docs/plans/brain/ENDGAME.md (plan 29); docs/plans/brain/14-listing-acts/README.md; supabase/functions/ebay-manage-listing/index.ts (update_item and update_item_group); supabase/functions/_shared/ebayListingPublishUtils.ts (buildImageUrlsFromProduct); supabase/migrations/20261104_security_phase4_policy_function_storage_hardening.sql (bucket names); supabase/migrations/20261117_brain_act_log.sql; supabase/config.toml ([functions.*] count).

Do: If plan 14 or plan 07 is not Done, stop and leave this plan Not started. Otherwise mark this plan, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active. Under "Phase 1 findings", record image columns you actually found (primary, catalog, hover, variant preview, gallery), the 24-URL slice, bucket names, whether a shot-role column exists, whether brainImageGap.ts, brain_settings, brain_experiments, and pages/admin/brain.html exist, and the function count. Read only.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: change code; call eBay or an image API; invent a column; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 - Tool shortlist and budget

```text
Do KK brain/image-pipeline phase 2.

Read: README decisions + Phase 1 findings; PHASES phase 2; docs/plans/brain/01-foundation/USAGE.md; docs/plans/brain/22-social-creative-pod/README.md (Higgsfield is video, do not copy it here).

Do: Write IMAGE-TOOLS.md in this folder. Three classes: manual upload at $0, Super-pool generator marked heavy and off, separate-budget still tool that stays unnamed until Justin writes a name and a max cents. State that this plan does not call a generator under the shrug default. Do not look up or invent a price.

Exit when: the file lists those three classes and no dollar price except $0 for manual; phase 2 is Done.
Do not: call a vendor; spend; turn a generator on; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Image-gap view

```text
Do KK brain/image-pipeline phase 3.

Read: README Phase 1 findings; PHASES phase 3; an existing admin view's grant style named in those findings.

Do: Add one migration with the next free date prefix creating v_brain_image_gaps. Select only columns phase 1 confirmed: missing primary, catalog, hover, variant preview, active gallery count, ebay_do_not_list, ebay_status. Revoke anon and public. Grant authenticated SELECT. Use security_invoker only if findings say that is the local pattern. No new table. No role column.

Exit when: the file exists and a search shows only confirmed columns; phase 3 is Done.
Do not: apply it; call eBay; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Staging tables and bucket SQL

```text
Do KK brain/image-pipeline phase 4.

Read: README decisions; PHASES phase 4; supabase/migrations/20261117_brain_act_log.sql.

Do: Add one migration creating brain_image_originals (product_id, sku, url, source, stored_at; unique on product_id + url) and brain_image_jobs (product_id, sku, role check lifestyle/scale/variant/other, status check proposed/approved/applied/reverted/rejected, before_urls jsonb, after_urls jsonb, tool text, cost_cents int, decision_id, act_log_id). RLS on, admin SELECT via COALESCE(public.is_admin(), false), service role all, revoke anon/public, grant authenticated SELECT only. No authenticated UPDATE or DELETE on originals. Comment a private bucket product-image-staging. Do not create the bucket here.

Exit when: the file matches that RLS shape; phase 4 is Done.
Do not: apply it; upload a file; make a bucket public; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Truth-rules module

```text
Do KK brain/image-pipeline phase 5.

Read: README + IMAGE-TOOLS.md + PHASES phase 5.

Do: Add supabase/functions/_shared/brainImageRules.ts. Refuse a set longer than 24, an empty after set, a note that asks to change color or size, and brand or logo wording in the note. Require each original URL to appear in before_urls. Export a pure function. No fetch.

Exit when: `node scripts/brain/29-image-pipeline-p5-selftest.mjs` exits 0 for the helper; phase 5 is Done.
Do not: edit brain-safe-act; call a model or eBay; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 6 - Gap detector module

```text
Do KK brain/image-pipeline phase 6.

Read: README Phase 1 findings; PHASES phase 6; brainImageGap.ts if it already exists.

Do: Add or extend supabase/functions/_shared/brainImageGap.ts. From a gap-view row, return which confirmed field is missing and leave requested role null. If the file already exists, keep its exports. Never return imageUrls meant for eBay.

Exit when: `node scripts/brain/29-image-pipeline-p6-selftest.mjs` exits 0; phase 6 is Done.
Do not: generate an image; edit brain-ebay-pulse; invent a column; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 7 - Pulse gap scan

```text
Do KK brain/image-pipeline phase 7. SOLO.

Read: README + PHASES phase 7; supabase/functions/brain-ebay-pulse/index.ts (cron auth); brainImageGap.ts; brain_notifications columns in 20261116_brain_notifications.sql.

Do: Add mode image_gap_scan, authorized like the existing cron or admin path. Light. For each gap row that is not ebay_do_not_list, insert one brain_notifications row theme image_gap, propose_only, deduped per SKU per day. If _shared/brainLog.ts exists, write a decision lever image status proposed. If it does not, stop and mark this phase Blocked on plan 05. Do not add a function folder.

Exit when: `node scripts/brain/29-image-pipeline-p7-selftest.mjs` exits 0; phase 7 is Done.
Do not: deploy; call eBay; send push; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 - Experiment window helper

```text
Do KK brain/image-pipeline phase 8.

Read: README + PHASES phase 8; docs/plans/brain/07-learning-loop/README.md (`windowFor`).

Do: Add supabase/functions/_shared/brainImageExperiment.ts. Build a payload lever image, days only from `windowFor('image')`, one open experiment per SKU. If the caller says brain_experiments is missing, return blocked_no_experiments and do not create the table.

Exit when: `node scripts/brain/29-image-pipeline-p8-selftest.mjs` exits 0; phase 8 is Done.
Do not: deploy; open two experiments; call eBay; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 9 - Phone approval page

```text
Do KK brain/image-pipeline phase 9.

Read: README phone decision; PHASES phase 9; one existing pages/admin/*.html for the page shell.

Do: Add pages/admin/image-approvals.html and js/admin/brainImageApprovals.js. List jobs. Stack before/after under 720px and place them side by side at 720px or wider. Approve and Reject buttons call mode image_decide and must not call eBay. Large tap targets. If pages/admin/brain.html exists, mount the same script there.

Exit when: node --check passes on the script; both buttons are in the page; phase 9 is Done.
Do not: edit adminNav.js; push to main; call eBay; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Bell deep link

```text
Do KK brain/image-pipeline phase 10. SOLO.

Read: README; PHASES phase 10; js/shared/adminNav.js (stock_sync confirm).

Do: Add theme image_draft as a link to /pages/admin/image-approvals.html. Do not change the stock_sync confirm path. The link must not call brain-safe-act.

Exit when: the theme handler exists and stock_sync is unchanged; phase 10 is Done.
Do not: push to main; send push; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Apply and undo modes

```text
Do KK brain/image-pipeline phase 11. SOLO.

Read: README + PHASES phase 11; brain-safe-act/index.ts; brainImageRules.ts; brainImageExperiment.ts; brainLog.ts if it exists.

Do: Add modes image_decide, image_preview, image_confirm, and image_undo. Preview is DB-only and stores before_urls. Confirm refuses when settings are unreadable, acts_enabled is false, ebay_image_set is not true, rules fail, ebay_do_not_list is true, or another image experiment is open. Confirm calls ebay-manage-listing update_item with imageUrls only (update_item_group only when the listing is a group). Copy originals first. Undo sends before_urls. If the decision write fails, do not apply. List every refusal code in the README. Do not send title, price, or quantity changes.

Exit when: `node scripts/brain/29-image-pipeline-p11-selftest.mjs` exits 0; refusal codes are listed; phase 11 is Done.
Do not: deploy; invoke the function; turn the flag on; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 12 - Rule fixtures

```text
Do KK brain/image-pipeline phase 12.

Read: brainImageRules.ts; brainImageExperiment.ts; PHASES phase 12.

Do: Add a node self-test that refuses a 25th URL, refuses a recolor note, skips do-not-list, and treats missing settings as fail closed. Run that test only.

Exit when: node self-test for that file passes; phase 12 is Done.
Do not: call eBay; deploy; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Proof: `node scripts/brain/29-image-pipeline-p12-selftest.mjs` exits 0. Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno; a source-scan self-test is enough for that file.
```

## Phase 13 - Apply, deploy, and push (gated)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Do KK brain/image-pipeline phase 13. SOLO.
Auto runs this with Justin's go.

Read: README + PHASES phase 13 + the two migration files.

Do: Confirm this plan adds no edge function. Apply both migrations. Create private bucket product-image-staging. Deploy brain-safe-act and brain-ebay-pulse. Push only pages/admin/image-approvals.html, js/admin/brainImageApprovals.js, and the adminNav.js image_draft link. Record an unauthenticated 401 and that the function count did not rise. Leave ebay_image_set off.

Exit when: SQL is applied, both functions are deployed, the page is pushed, the flag is off, and phase 13 is Done.
Do not: call eBay; run a generator; turn the flag on; push unrelated files.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 13 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 14 - One-SKU image smoke (gated)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Do KK brain/image-pipeline phase 14. SOLO.
Auto runs this with Justin's go.

Read: README + PHONE path in the approval page + IMAGE-TOOLS.md + PHASES phase 14.

Do: Justin names one single-SKU listing that is not do-not-list. With ebay_image_set off, image_confirm refuses. Turn the flag on. Round-trip the current imageUrls through update_item, read them back, undo, read them back. Apply an approved staged set only if he gives a second go, then undo that too. Write EVIDENCE.md with both act ids and URL counts. Turn the flag off. Call a generator only if IMAGE-TOOLS.md names a tool and a max cents, and then one image only. Do not call send-push-notification.

Exit when: evidence shows refuse-when-off, apply, and undo; the flag is off; phase 14 is Done.
Do not: touch a second listing; change title or price; leave the flag on.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 14 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 15 - Ops runbook

```text
Do KK brain/image-pipeline phase 15.

Read: README, EVIDENCE.md, IMAGE-TOOLS.md, PHASES phase 15.

Do: Write RUNBOOK.md: stage, approve on a phone, flag off by default, undo restores before_urls, originals are append-only, generators stay off until the tool file names one. Link EVIDENCE.md.

Exit when: the runbook exists and links the evidence; phase 15 is Done.
Do not: deploy; change live images; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 15 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 16 - Indexes + plan close (solo)

```text
Do KK brain/image-pipeline phase 16. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-15 are Done, including gated 13 and 14. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four statuses say Done (date); phase 16 is Done.
Do not: mark Done with a gated phase still open; start another plan's code.
Stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/29-image-pipeline -Phase 16 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
