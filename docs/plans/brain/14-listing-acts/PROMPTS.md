# KK Brain listing acts — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/listing-acts phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/14-listing-acts-pN-selftest.mjs`.

## Phase 1 — Promote + findings

```text
Do KK brain/listing-acts phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md; supabase/functions/ebay-manage-listing/index.ts (actions update_item, get_item, update_item_group, withdraw, delete_item only); supabase/migrations/20261117_brain_act_log.sql; supabase/functions/_shared/ebayDoNotList.ts; supabase/config.toml; docs/plans/brain/01-foundation/DO-NOT-LIST.md.

Do: Mark brain/14-listing-acts Active on the plan README, both indexes, and the roadmap. Write "Phase 1 findings": update_item has no preview flag and PUTs after an optional GET; which product or cache fields hold title, description, aspects, and images (do not invent a column); variation-group caution; whether brainLog.ts, brain_experiments, and brain_settings exist; the [functions.*] count.

Exit when: findings are in the README; indexes Active; phase 1 Done.
Do not: call eBay; edit ebay-manage-listing; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/14-listing-acts -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 — Function-cap decision

```text
Do KK brain/listing-acts phase 2.

Read: README findings + PHASES phase 2; docs/plans/brain/01-foundation/USAGE.md.

Do: Record: extend brain-safe-act, do not add a function, verify_jwt stays false, act path is light, model-written copy is heavy and is not part of this plan.

Exit when: that note is in the README; phase 2 Done.
Do not: edit config.toml; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/14-listing-acts -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 — Act-log text columns

```text
Do KK brain/listing-acts phase 3.

Read: README + PHASES phase 3; supabase/migrations/20261117_brain_act_log.sql.

Do: One migration. ALTER brain_act_log ADD COLUMN IF NOT EXISTS before_text text, after_text text, lever text. Do not change the status check, RLS, or grants. Comment that listing acts store the previous words here.

Exit when: the file exists and does not touch other tables; phase 3 Done.
Do not: apply it.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/14-listing-acts -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 — Listing guard module

```text
Do KK brain/listing-acts phase 4.

Read: README + PHASES phase 4; supabase/functions/_shared/ebayDoNotList.ts; docs/plans/brain/01-foundation/DO-NOT-LIST.md.

Do: Add supabase/functions/_shared/brainListingGuard.ts. Export a function that refuses when do-not-list is true or the lookup errors, when the draft contains a deny-list phrase from DO-NOT-LIST.md, when the lever is not exactly one of ebay_title, ebay_description, ebay_aspects, or when the eBay action would be withdraw, delete_item, delete_offer, or delete_item_group. No network.

Exit when: `node scripts/brain/14-listing-acts-p4-selftest.mjs` exits 0; phase 4 Done.
Do not: call eBay; edit brain-safe-act.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/14-listing-acts -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 5 — Text draft module

```text
Do KK brain/listing-acts phase 5.

Read: README findings (real column names) + PHASES phase 5.

Do: Add supabase/functions/_shared/brainListingDraft.ts. Input is the product row plus one lever. Output is { lever, before, after, reason }. before comes from the field phase 1 named, or null if the live title is only on eBay. after is a template edit Justin can read (no model). Do not include image URLs.

Exit when: `node scripts/brain/14-listing-acts-p5-selftest.mjs` exits 0; phase 5 Done.
Do not: call a model or eBay; edit brain-safe-act.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/14-listing-acts -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 6 — Image-gap proposal module

```text
Do KK brain/listing-acts phase 6.

Read: README findings + PHASES phase 6.

Do: Add supabase/functions/_shared/brainImageGap.ts. If phase 1 named a DB image column and it is empty, return a propose-only gap. If no column was confirmed, return a note that the eBay gallery was not read. Never return a URL to upload.

Exit when: `node scripts/brain/14-listing-acts-p6-selftest.mjs` exits 0; phase 6 Done.
Do not: call eBay or an image API; edit brain-safe-act.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/14-listing-acts -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 7 — Preview and confirm modes

```text
Do KK brain/listing-acts phase 7. SOLO.

Read: README + PHASES phase 7; supabase/functions/brain-safe-act/index.ts; the phase 3 migration; brainListingGuard.ts; brainListingDraft.ts; brainImageGap.ts. Use brain_settings, brain_experiments, and brainLog.ts only if those files exist.

Do: Modes listing_preview and listing_confirm. Preview does not call eBay. It stores a previewed brain_act_log row and a brain_notifications row with theme listing_draft. Confirm re-reads do-not-list, refuses unless brain_settings.acts_enabled is true and the act-type flag is on (names from the plan 09 migration; fail closed if unreadable), refuses a second open experiment on that SKU, checks the daily cap from settings, then calls ebay-manage-listing update_item with only the one changed text field. Log before_text, after_text, lever, a decision row, and an experiment (canonicalLever title, `windowFor('title')` only). Image-gap mode writes a proposal only. If settings or brainLog.ts is missing, mark Blocked on plan 09 or 05. Do not create those files. Do not send imageUrls. Do not call withdraw or delete.

Exit when: `node scripts/brain/14-listing-acts-p7-selftest.mjs` exits 0; every refusal has a reason; phase 7 Done or Blocked with the missing path.
Do not: deploy; invoke the function; end a listing.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/14-listing-acts -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 — Undo mode

```text
Do KK brain/listing-acts phase 8. SOLO.

Read: README + PHASES phase 8; supabase/functions/brain-safe-act/index.ts.

Do: Mode listing_undo for an applied text act under 7 days. Read the live item only inside this mode's code path (workers must not invoke it). Refuse if live text differs from after_text, the SKU is do-not-list, or settings/cap fail closed. PUT before_text via update_item. Insert a new act row with undo_of and mark the original undone.

Exit when: `node scripts/brain/14-listing-acts-p8-selftest.mjs` exits 0; phase 8 Done.
Do not: deploy; invoke the function; undo by ending the listing.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/14-listing-acts -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 9 — Bell diff and confirm

```text
Do KK brain/listing-acts phase 9. SOLO.

Read: README + PHASES phase 9; js/shared/adminNav.js (wireBell); brain-safe-act request shapes.

Do: Theme listing_draft gets a before/after diff and Confirm change, calling listing_preview then listing_confirm. Applied text acts get Undo. Image-gap items show the proposal and no Apply. Leave the stock_sync Confirm path in place. Escape all text.

Exit when: node syntax check passes; phase 9 Done.
Do not: call eBay from the browser; edit pulse files.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/14-listing-acts -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 — Runbook

```text
Do KK brain/listing-acts phase 10.

Read: README + PHASES phase 10.

Do: Write RUNBOOK.md in this folder. One lever, confirm, undo, images parked, fail-closed settings. Link it from the README.

Exit when: RUNBOOK.md is linked; phase 10 Done.
Do not: deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/14-listing-acts -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 — Apply and deploy (GATED: Auto, with Justin's go)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Auto runs this with Justin's go: re-check the function count, apply the text-column migration, deploy brain-safe-act only, confirm an unauthenticated call fails closed. Do not call update_item. Do not add a function.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/14-listing-acts -Phase 11 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/14-listing-acts -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 12 — Live smoke on one listing (GATED: Justin picks it)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Justin picks one SKU and one lever (title, description, or aspects). Auto runs preview, confirm, a live read-back, undo, and a second read-back. Write EVIDENCE.md with both act ids. Do not touch a second listing, images, price, or ads.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/14-listing-acts -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/14-listing-acts -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 13 — Indexes + plan close

```text
Do KK brain/listing-acts phase 13. SOLO.

Read: README + PHASES + EVIDENCE.md + both plan indexes + docs/plans/roadmap.md.

Do: Confirm phases 1-12 are Done. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four say Done (date); phase 13 Done.
Do not: mark Done without the smoke; start another plan.
Stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/14-listing-acts -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
