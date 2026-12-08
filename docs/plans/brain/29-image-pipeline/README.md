# KK Brain — image pipeline

**Goal:** Take a listing from its vendor baseline photos to an approved improved set, with a phone before/after, an undo that restores the prior URLs, and no spend until a tool and a budget are named.

**Done when:** `v_brain_image_gaps` and `brain_image_jobs` exist with admin-only read; originals are append-only; `ebay_image_set` stays off in `brain_settings` unless the one-SKU smoke passed and Justin then turns it on; that smoke applied one URL set through `ebay-manage-listing` `update_item` and the undo restored the prior set; `EVIDENCE.md` records both act ids; no generator was called unless `IMAGE-TOOLS.md` names a tool and a max cents.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 13, 14
**Auto-run-gated:** off

Phase 13 pushes admin files to main, and phase 14 writes imageUrls on one live listing.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../14-listing-acts/`](../14-listing-acts/) · [`../07-learning-loop/`](../07-learning-loop/) · [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md)

## Why

Plan 14 may propose an image gap and must not send `imageUrls`. `buildImageUrlsFromProduct` in `supabase/functions/_shared/ebayListingPublishUtils.ts` already builds the vendor set (catalog, primary, hover, then active gallery) and slices to 24. `update_item` in `ebay-manage-listing` GETs the inventory item and replaces `imageUrls` only when the body sends a non-empty list. This plan is the approve-then-apply path for that field, on a phone, with the old set kept.

## Not this plan

- Title, description, or aspects (plan 14). Price, ads, or ending a listing.
- Amazon image patches (`amazon-patch-listing`) or TikTok.
- Higgsfield or any UGC video. That is plan 22 and waits on the $200 creative gate.
- A new edge function. Modes go on `brain-safe-act` and `brain-ebay-pulse`.
- Editing `ebay-manage-listing`. Call `update_item` or, for a group, `update_item_group`.
- Detecting "lifestyle" or "scale" from pixels. No role column exists on gallery rows until phase 1 finds one.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 14 and 07 Done. Phase 1 stops if either is not Done. |
| Truth | Never change color, count, or size. No brand logos. Keep every original URL. |
| Originals | `brain_image_originals` is insert-only. Apply copies current URLs first. Undo reads `brain_image_jobs.before_urls`. |
| Roles | `lifestyle`, `scale`, `variant`, `other` are requested job labels a person sets. The gap view reports missing primary, catalog, hover, variant preview, and active gallery count. It does not invent a shot type. |
| Apply | Act type `ebay_image_set`. One listing per confirm. `update_item` with `imageUrls` only. Variation groups use `update_item_group` and are out of the smoke unless Justin names one. |
| Flag | Seed `act_type_enabled.ebay_image_set` false. Unreadable `brain_settings` refuses. Smoke may turn it on for one act, then back off. |
| Experiment | One lever `image`. Days come only from plan 07 `windowFor('image')` when `brain_experiments` exists. No second open experiment on that SKU. |
| Usage | A generator on the Super pool is heavy and stays off. A separate-budget tool needs a name and a max cents in `IMAGE-TOOLS.md`. Manual upload is the path until then. |
| Decision log | Stage, approve, apply, undo, and reject write a decision (`lever` `image`). A failed log write does not apply. |
| Do-not-list | `products.ebay_do_not_list = true` never gets a draft or an apply. |
| Phone | Before/after stacks on a narrow screen and sits side by side at 720px or wider. Approve and Reject are large buttons. The bell theme is `image_draft`, not `stock_sync`. |
| Push | Do not call `send-push-notification` from this plan. Plan 09 found no in-code auth. The phone path is the bell plus the approval page. |
| RLS | New tables copy `20261117_brain_act_log.sql`: RLS on, admin select via `COALESCE(public.is_admin(), false)`, service role all, revoke anon/public, grant authenticated SELECT only. |
| Bucket | Private `product-image-staging`. Admin read. Do not write improved bytes over the `products` bucket originals. |
| Function cap | No new function. The 2026-12-05 402 still stands. |

## Constraints

- `brain_act_log` has qty columns only. Image URL lists live on `brain_image_jobs`, with `act_log_id` pointing at the act row.
- `pages/admin/brain.html` is not in the repo yet (plan 10). The approval page is `pages/admin/image-approvals.html`. If `brain.html` exists when phase 9 runs, add a mount there too.
- Plan 14's `brainImageGap.ts` may or may not exist. Phase 6 extends it if present and creates it if absent. It still must not return URLs to upload to eBay.
- Storage buckets already in `20261104_security_phase4_policy_function_storage_hardening.sql`: `banners`, `looks`, `products`, `social-media`. None of those is the staging bucket.
- Admin JS goes live on push to main. Only phase 13 pushes, and only the approval page and the `image_draft` bell link.
- Evidence records act ids and URL counts, never tokens.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Which still-image tool, and which budget? | None. Justin uploads the improved file. Cost $0. No Super-pool generator. Higgsfield stays plan 22. |
| Leave `ebay_image_set` on after the one-SKU undo proof? | No. Turn it off again. Justin enables it later for a second SKU. |
| How many URLs may a set contain? | The 24-URL slice already in `buildImageUrlsFromProduct`. Refuse a longer set. |
| May the smoke change pixels? | No. Round-trip the current URL list, then undo. Apply a staged replacement only if a job is already `approved`. |

## Shared files

Edits `supabase/functions/brain-safe-act/index.ts` (phase 11, solo), `supabase/functions/brain-ebay-pulse/index.ts` (phase 7, solo), and `js/shared/adminNav.js` (phase 10, solo). Does not edit `brainPulseSensors.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   phases 3 and 4 (both D, different SQL files) after phase 1; phases 5 and 6 (both F, different modules) once their Depends are Done
NOT:  solo beside anything; two phases editing brain-safe-act, brain-ebay-pulse, or adminNav.js
```

Up to 3 chats. Do not run beside another plan that is editing those three files.

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/29-image-pipeline-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270216`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- Experiment lever `image` uses `windowFor('image')` only. Do not hardcode 7 or 10. Missing `brain_experiments` returns `blocked_no_experiments`.
- No generator call unless `IMAGE-TOOLS.md` names a tool and a max cents, and the owner go for phase 14 repeats that cap. Otherwise spend is zero.
- Theme `image_gap` goes on `PulseItem["theme"]` and `THEME_LEVERS`. Gap scan skips unless `ebay_do_not_list === false`. Confirm sends `imageUrls` only, never title, price, or ads.
- `ebay_image_set` stays false after the smoke. Reserved migration prefix `20270214`.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/image-pipeline`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## Phase 1 findings

Filled by phase 1. Empty until then.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#29-image-pipeline`](../INSPIRATION.md#29-image-pipeline). Sources: [`../inspiration/`](../inspiration/).
