# KK Brain — image pipeline

**Goal:** Take a listing from its vendor baseline photos to an approved improved set, with a phone before/after, an undo that restores the prior URLs, and no spend until a tool and a budget are named.

**Done when:** `v_brain_image_gaps` and `brain_image_jobs` exist with admin-only read; originals are append-only; `ebay_image_set` stays off in `brain_settings` unless the one-SKU smoke passed and Justin then turns it on; that smoke applied one URL set through `ebay-manage-listing` `update_item` and the undo restored the prior set; `EVIDENCE.md` records both act ids; no generator was called unless `IMAGE-TOOLS.md` names a tool and a max cents.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 13, 14

Gated phases apply SQL, deploy, push the admin page, or write one listing's images. Workers write files only. Auto runs 13 and 14 with Justin's go.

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
| Experiment | One lever `image`, window 7-10 days, through plan 07 when `brain_experiments` exists. No second open experiment on that SKU. |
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

## How to execute

1. Leave Auto-chain off until Justin promotes the plan.
2. `Do KK brain/image-pipeline phase N` — one phase per chat, from [`PROMPTS.md`](PROMPTS.md).
3. Mark a PHASES row Done only when its Exit is true.
4. Phases 13 and 14 wait for Justin's go and are run by Auto.
5. Phase 1 writes a "Phase 1 findings" section in this README. Later phases use those names and stop if a named table or column is missing. Do not invent it.
6. The close phase sets Status Done (date) here, in `docs/plans/README.md`, in `docs/plans/brain/README.md`, and on the roadmap row.

## Phase 1 findings

Filled by phase 1. Empty until then.
