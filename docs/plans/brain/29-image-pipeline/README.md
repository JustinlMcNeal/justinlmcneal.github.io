# KK Brain — image pipeline

**Goal:** Take a listing from its vendor baseline photos to an approved improved set, with a phone before/after, an undo that restores the prior URLs, and no spend until a tool and a budget are named.

**Done when:** `v_brain_image_gaps` and `brain_image_jobs` exist with admin-only read; originals are append-only; `ebay_image_set` stays off in `brain_settings` unless the one-SKU smoke passed and Justin then turns it on; that smoke applied one URL set through `ebay-manage-listing` `update_item` and the undo restored the prior set; `EVIDENCE.md` records both act ids; no generator was called unless `IMAGE-TOOLS.md` names a tool and a max cents.

**Status:** Done (2026-12-13)

**Auto-chain:** off

**Gated phases:** 13, 14

**Auto-run-gated:** off

Phase 13 applies SQL, deploys, and pushes admin files to main. Phase 14 writes `imageUrls` on one live listing. Standing go does not cover those writes, so Auto-run-gated stays off.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`EVIDENCE.md`](EVIDENCE.md) · [`RUNBOOK.md`](RUNBOOK.md) · [`IMAGE-TOOLS.md`](IMAGE-TOOLS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../14-listing-acts/`](../14-listing-acts/) · [`../07-learning-loop/`](../07-learning-loop/) · [`../09-trust-and-seatbelts/`](../09-trust-and-seatbelts/) · [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why

Plan 14 may propose an image gap and must not send `imageUrls`. `buildImageUrlsFromProduct` in `supabase/functions/_shared/ebayListingPublishUtils.ts` already builds the vendor set (catalog, primary, hover, then active gallery) and slices to 24. `update_item` in `ebay-manage-listing` GETs the inventory item and replaces `imageUrls` only when the body sends a non-empty list. This plan is the approve-then-apply path for that field, on a phone, with the old set kept.

## What the 2026-12-09 audit fixed

| Gap | Fix |
|---|---|
| Depends named 14 and 07, and phase 7 blocked only if `brainLog` was missing. | Hard-stop unless **14 + 07 + 09** are `Done` and `brainLog` / `brain_experiments` / `brain_settings` exist. |
| `THEME_LEVERS` was locked on `brainPulseUtils.ts`. Bells split `image_gap` and `image_draft`. | One theme `image_draft` on `PulseItem` **and** `brainLogCore` `THEME_LEVERS` → `image`. |
| Shared files omitted utils and log core. Execution locks listed `brainPulseSensors.ts` and `amazonAuthUtils.ts`, which this plan does not edit. | Solo locks are pulse, `brain-safe-act`, `brainPulseUtils.ts`, `brainLogCore.ts`, and `adminNav.js`. |
| Gated prompts said "Auto runs…" and pasted Pulse and Cron CLI this smoke does not schedule. Close used `-Chain`. | Owner-go CLI for the two `20270216` files, both deploys, 401, and the named push. Smoke is the image round-trip. Close Done without `-Chain`. |
| Experiment days sat next to a bare lever `image`, so `images` could miss the alias. | `canonicalLever('images'\|'image') = 'image'`. Days only from `windowFor('image')`. |
| "Skip do-not-list" and the helper's empty-on-error looked like clearance. | Refuse unless `ebay_do_not_list === false`. Lookup error refuses. Never auto-end. |
| Smojo slug was `complete plan brain/image-pipeline`. | `"complete plan 29-image-pipeline"`. |

## Audit 2026-12-10

Checked against the repo, plans 14, 25, 38, and 39, and the DO-NOT-LIST, ORG, USAGE, and CHANNELS locks.

| Change | Why |
|---|---|
| Depends adds plan 27 | Shared solo files with 27 (`brain-safe-act`, `brain-ebay-pulse`, `brainPulseUtils.ts`, `brainLogCore.ts`) mean the two cannot run together (Parallel check 2026-12-10). 29 starts after 27 Done. |
| `brainImageGap.ts` exists | Plan 14 shipped it; phase 6 now extends, never creates. |
| Policy guard | Preview and confirm call `checkBrainPolicy` from 27. |
| Away mode | Decided: no away gate on image acts; undo always works. |
| Profit | Scan ranks by sell-through, max 3 bells per day; outcome read from `v_order_summary_plus.profit_cents`. |
| Plan 39 | Preflight required for `ebay_image_set` once 39 is Done. |
| Checked, unchanged | Prefixes `20270216` and `20270216b` free; 14, 07, 09 Done; no new function (101 folders under `supabase/functions` today); live image write stays gated (phase 14). |

## Not this plan

- Title, description, or aspects (plan 14). Price, ads, or ending a listing.
- Amazon image patches (`amazon-patch-listing`) or TikTok.
- Higgsfield or any UGC video. That is plan 22 and waits on the $200 creative gate.
- A new edge function. Modes go on `brain-safe-act` and `brain-ebay-pulse`.
- Editing `ebay-manage-listing`. Call `update_item`. Grouped listings stay out of v1 (`update_item_group` wipes a partial body).
- Detecting "lifestyle" or "scale" from pixels. No role column exists on gallery rows until phase 1 finds one.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans **14**, **07**, and **09** Done. Decision log from plan 05 (already Done). Phase 1 stops otherwise. | Plan **27** Done (`checkBrainPolicy`; shared solo files). Run after 27, never beside it.
| Truth | Never change color, count, or size. No brand logos. Keep every original URL. |
| Originals | `brain_image_originals` is insert-only. Apply copies current URLs first. Undo reads `brain_image_jobs.before_urls`. |
| Roles | `lifestyle`, `scale`, `variant`, `other` are requested job labels a person sets. The gap view reports missing primary, catalog, hover, variant preview, and active gallery count. It does not invent a shot type. |
| Apply | Act type `ebay_image_set`. One listing per confirm. `update_item` sends `imageUrls` and the quantity from a successful `get_item`. Abort if that GET fails (a failed internal GET can PUT `imageUrls: []` and quantity 0). Refuse any SKU with `ebay_item_group_key` set. |
| Flag | Seed `act_type_enabled.ebay_image_set` false. Unreadable `brain_settings` refuses. Smoke may turn it on for one act, then back off. |
| Experiment | Lever `image` via `canonicalLever` (`images` and `image` both map to `image`). Days come only from plan 07 `windowFor('image')`. No second open experiment on that SKU. Do not hardcode 7 or 10. |
| Usage | A generator on the Super pool is heavy and stays off. A separate-budget tool needs a name and a max cents in `IMAGE-TOOLS.md`. Manual upload is the path until then. |
| Decision log | Stage, approve, apply, undo, and reject write a decision (lever `image`). A failed log write does not apply. |
| Do-not-list | Fail closed unless `products.ebay_do_not_list === false`. `loadEbayDoNotListProductIds` returns an empty set on lookup error. That empty set is not clearance. On error or null, refuse. Never auto-end. |
| Phone | Before/after stacks on a narrow screen and sits side by side at 720px or wider. Approve and Reject are large buttons. The only bell theme is `image_draft`. |
| Push | Do not call `send-push-notification` from this plan. Plan 09 found no in-code auth. The phone path is the bell plus the approval page. |
| RLS | New tables copy `20261117_brain_act_log.sql`: RLS on, admin select via `COALESCE(public.is_admin(), false)`, service role all, revoke anon/public, grant authenticated SELECT only. The gap view is `security_invoker = true`. |
| Bucket | Private `product-image-staging` (`public` false) in the phase 4 migration. Admin read. Do not write improved bytes over the `products` bucket originals. |
| Function cap | No new function. The 2026-12-05 402 still stands. |
| Policy | Preview and confirm call `checkBrainPolicy` (plan 27) before the do-not-list check. A block refuses that SKU. |
| Away mode | No away gate: an image set is listing-class like plan 14, not a price or ads act. `image_undo` is never refused. Away mode only pauses a generator (already off). |
| Priority | Gap scan ranks SKUs by sell-through (plan 06 score, then 30-day units; phase 1 names the columns) and inserts at most 3 `image_draft` bells per day. Keep or revert is judged on `v_order_summary_plus.profit_cents` (plan 25), not revenue. |
| Plan 39 | When plan 39 is Done, turning `ebay_image_set` on also needs its preflight. Until then the one-SKU smoke is the proof. |

## Constraints

- Depends are hard: plans **14**, **07**, and **09** Status must start with `Done`. Require live `_shared/brainLog.ts`, `brain_experiments`, and `brain_settings`. Do not recreate them.
- `brain_act_log` has qty columns only. Image URL lists live on `brain_image_jobs`, with `act_log_id` pointing at the act row.
- The approval page is `pages/admin/image-approvals.html`. Do not edit `pages/admin/brain.html` (plan 10).
- Plan 14's `_shared/brainImageGap.ts` exists (confirmed 2026-12-10). Phase 6 extends it and keeps its exports. It still must not return URLs to upload to eBay.
- Storage buckets already in `20261104_security_phase4_policy_function_storage_hardening.sql`: `banners`, `looks`, `products`, `social-media`. None of those is the staging bucket.
- Theme wiring: add `image_draft` to `PulseItem["theme"]` in `brainPulseUtils.ts` **and** `THEME_LEVERS.image_draft = "image"` in `brainLogCore.ts`. Phase 10 adds `BELL_THEME_PAGES.image_draft` in `adminNav.js`. Gap scan mode `image_gap_scan` inserts that same theme.
- Do-not-list: fail closed unless `ebay_do_not_list === false`. On lookup error, refuse. Never treat `loadEbayDoNotListProductIds` empty-on-error as clear. Never auto-end a listing.
- Admin JS goes live on push to main. Only phase 13 pushes, and only the approval page, its script, and the `image_draft` bell link.
- Evidence records act ids and URL counts, never tokens.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Which still-image tool, and which budget? | None. Justin uploads the improved file. Cost $0. No Super-pool generator. Higgsfield stays plan 22. |
| Leave `ebay_image_set` on after the one-SKU undo proof? | No. Turn it off again. Justin enables it later for a second SKU. |
| How many URLs may a set contain? | The 24-URL slice already in `buildImageUrlsFromProduct`. Refuse a longer set. |
| May the smoke change pixels? | No. Round-trip the current URL list, then undo. Apply a staged replacement only if a job is already `approved` and he gives a second go. |

## Shared files

Touches `supabase/functions/brain-ebay-pulse/index.ts` (phase 7, mode `image_gap_scan` before `runAllSensors`), `brainPulseUtils.ts` (`PulseItem` theme, same phase), `brainLogCore.ts` (`THEME_LEVERS.image_draft`, same phase), `supabase/functions/brain-safe-act/index.ts` (phase 11, solo), and `js/shared/adminNav.js` (phase 10 — `BELL_THEME_PAGES.image_draft` only). Calls `ebay-manage-listing` and does not edit it. Does not edit `brainPulseSensors.ts`, `amazonAuthUtils.ts`, `ebay-manage-ads`, or `pages/admin/brain.html`. Do not run beside another Active editor of pulse, `brain-safe-act`, utils, log core, or `adminNav.js`.

## Parallel chats

```text
OK:   phases 3 and 4 (both D, different SQL files) after phase 1; phases 5 and 6 (both F, different modules) once their Depends are Done
NOT:  solo beside anything; two phases editing brain-safe-act, brain-ebay-pulse, brainPulseUtils.ts, brainLogCore.ts, or adminNav.js
```

Up to 3 chats. Do not run beside another plan that is editing those files.

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated:** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/29-image-pipeline-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`.
- Theme `image_draft`: add to `PulseItem["theme"]` in `brainPulseUtils.ts` and `THEME_LEVERS.image_draft = "image"` in `brainLogCore.ts` (plan 07 `canonicalLever`). Phase 10 adds `BELL_THEME_PAGES.image_draft`.
- Mode `image_gap_scan` branches before `runAllSensors`. Keep modes `preview`, `send`, and `store`.
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing. Never treat `loadEbayDoNotListProductIds` empty-on-error as clearance.
- Solo locks for this plan: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseUtils.ts`, `brainLogCore.ts`, `js/shared/adminNav.js`. Do not edit those beside another Active plan that touches them. Do **not** edit `brainPulseSensors.ts` or `amazonAuthUtils.ts`.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270216`. Files: `20270216_v_brain_image_gaps.sql`, `20270216b_brain_image_staging.sql`. Checked 2026-12-09: no `supabase/migrations/20270216*` file. Plan 28 owns `20270215`. Plan 30 owns `20270217`. Do not take either.
- Experiment lever is `canonicalLever('images'|'image') = 'image'`. Days come only from `windowFor('image')`. Do not hardcode 7 or 10. Missing `brain_experiments` returns `blocked_no_experiments` and does not create the table.
- No generator call unless `IMAGE-TOOLS.md` names a tool and a max cents, and the owner go for phase 14 repeats that cap. Otherwise spend is zero.
- `ebay_image_set` stays false after the smoke. Confirm sends image URLs and the GET's current quantity. It does not change title, price, or ads.

## How to execute

1. Wait until plans **14**, **07**, and **09** are `Done`. Leave **Auto-chain:** off until promote. Also plan **27** `Done`; this plan never runs beside 27.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 29-image-pipeline"`. Smojo verifies 14+07+09 are `Done` and no conflicting pulse / `brain-safe-act` / `adminNav.js` plan is `Active`, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/image-pipeline phase N` (one phase per chat; parallel prep chats update `PHASES.md` via `mark-phase.ps1`).
4. **Auto-run-gated:** off. Smojo stops at gated phases 13–14 for Justin's go in that chat (standing go does not cover push to main or a live image write). After go, run the local CLI in the PROMPTS block — never `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated. Close marks Done **without** `-Chain`.

## Phase 1 findings

Recorded 2026-12-10 (phase 1). Read-only: no code, SQL apply, eBay, or image API call.

| Check | Finding |
|---|---|
| Depends | 14 Done (2026-12-08), 07 Done (2026-12-07), 09 Done (2026-12-07), 27 Done (2026-12-10). `_shared/brainLog.ts` exists. `brain_experiments` (20261220) and `brain_settings` (20261222) exist. `_shared/brainPolicy.ts` exports `checkBrainPolicy`. |
| Indexes | Active on this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. Auto-chain on, Auto-run-gated off. Only other Active plan is 20, which edits none of this plan's solo files. |
| Product image columns (live DB) | `products.catalog_image_url`, `primary_image_url`, `catalog_hover_url`, plus `ebay_do_not_list`, `ebay_status`, `ebay_item_group_key`. |
| Gallery columns | `product_gallery_images`: `id, product_id, variant_id, url, position, is_active, created_at, updated_at`. |
| Variant preview | `product_variants.preview_image_url` (also `sku`, `is_active`). |
| Shot-role column | None. No role/shot column on products, variants, or gallery. Roles stay job labels on `brain_image_jobs`. |
| 24 cap | `buildImageUrlsFromProduct` adds catalog, primary, hover, then active gallery `url` (dedupe), then `slice(0, 24)`. |
| `get_item` | GET `inventory_item/{sku}`; on failure returns `success:false` with status and `transient`. |
| `update_item` GET-fail wipe | `update_item` does its own GET and on failure silently uses `{}`. Then `imageUrls` falls back to `[]` and quantity to `product.quantity ?? 0`. Confirm must call `get_item` first, abort on failure, and send both `imageUrls` and that GET's quantity. |
| `update_item_group` | Builds a full body (`title`, `description`, `imageUrls` default `""`/`[]`). A partial body wipes fields. Out of v1; refuse `ebay_item_group_key`. |
| Do-not-list helper | `loadEbayDoNotListProductIds` logs and returns an empty Set on lookup error; `isEbayDoNotListProductCode` returns false on error. Neither is clearance. Read `ebay_do_not_list` directly and require `=== false`. |
| Buckets | 20261104 policies: `banners`, `looks`, `products`, `social-media` (admin listing). Live `storage.buckets`: those four public, plus `labels` private. No `product-image-staging` yet. |
| `brain_act_log` | Qty, text, price, and ad-pct before/after columns plus `decision_id`, `lever`, `undo_of`. No URL columns, so URL lists live on `brain_image_jobs`. |
| Theme wiring | `PulseItem["theme"]` union in `brainPulseUtils.ts` (line ~7) and `THEME_LEVERS` in `brainLogCore.ts` have no `image_draft` yet. |
| Sell-through columns | Plan 06 score is `v_brain_sku_scores_heat.ebay_score` / `overall_score` (from `brain_sku_scores.score`). 30-day units is `v_ebay_listing_workspace.sold_qty_30d`. |
| Existing files | `_shared/brainImageGap.ts` exists (plan 14; phase 6 extends). `pages/admin/brain.html` exists (do not edit). |
| Functions | `[functions.*]` blocks in `supabase/config.toml`: 18. Function folders under `supabase/functions` (excluding `_shared`): 101. No new function. |
| Migration prefix | No `supabase/migrations/20270216*` file. Latest are `20270214*`. Plan 28 owns `20270215`; plan 30 owns `20270217`. |

## Image act refusal codes

Added 2026-12-10 (phase 11). Modes `image_decide`, `image_preview`, `image_confirm`, and `image_undo` on `brain-safe-act` (rules in `_shared/brainImageAct.ts`). Every refusal returns `{ ok:false, error, reason }` and writes nothing to eBay. `policy_blocked` comes from `checkBrainPolicy` (run before preview and confirm). `image_undo` has no away gate and no flag gate; it restores `before_urls` (the set `get_item` read just before the apply). `brain_settings.daily_caps.ebay_image_set` must exist for the seatbelt gate (`gate_refused` otherwise).

| Code | Meaning |
|---|---|
| `invalid_mode` | mode must be image_decide, image_preview, image_confirm, or image_undo. |
| `invalid_job_id` | job_id must be a brain_image_jobs uuid. |
| `invalid_act_log_id` | act_log_id must be a brain_act_log uuid. |
| `invalid_decision` | decision must be approved or rejected. |
| `job_lookup_failed` | Could not read the image job, so nothing changed. |
| `job_not_found` | That image job does not exist. |
| `job_not_proposed` | Only a proposed job can be approved or rejected. |
| `job_not_previewable` | Only a proposed or approved job can be previewed. |
| `job_not_approved` | Only an approved job can be applied. |
| `job_update_failed` | Could not save the image job, so nothing was sent to eBay. |
| `product_lookup_failed` | Could not read the product, so nothing changed. |
| `product_not_found` | No product for this job. |
| `no_ebay_sku` | This product has no eBay SKU, so there is no listing to change. |
| `sku_mismatch` | The job SKU does not match the product eBay SKU. |
| `variation_group_not_supported` | Grouped (variation) listings are out of v1; update_item_group is never called. |
| `do_not_list_true` | This SKU is flagged ebay_do_not_list; no eBay image acts. |
| `do_not_list_unknown` | ebay_do_not_list is not exactly false; refusing (fail closed). |
| `do_not_list_lookup_error` | Could not read ebay_do_not_list; refusing (fail closed). |
| `policy_blocked` | Policy guard (checkBrainPolicy) refused this SKU. |
| `settings_unreadable` | brain_settings could not be read; refusing (fail closed). |
| `acts_disabled` | acts_enabled is not true in brain_settings. |
| `image_set_disabled` | act_type_enabled.ebay_image_set is not true (missing flag fails closed). |
| `gate_refused` | The seatbelt gate (daily cap / kill switch) refused this act. |
| `after_urls_empty` | The new image set is empty. |
| `after_urls_invalid` | Every new image URL must be a non-blank string. |
| `after_urls_over_24` | The new image set has more than 24 URLs. |
| `before_urls_missing_original` | before_urls must keep every original URL (preview stores it). |
| `note_recolor_or_resize` | The job note asks to change color or size; truth rules refuse it. |
| `note_brand_or_logo` | The job note mentions a brand, logo, trademark, or watermark. |
| `blocked_no_experiments` | brain_experiments is missing; refusing (the table is never created here). |
| `open_image_experiment_exists` | Another image experiment is open for this SKU. |
| `open_lookup_failed` | Could not check for an open image experiment; refusing. |
| `window_unavailable` | windowFor('image') returned no window; refusing. |
| `lever_not_image` | Experiment lever is not image. |
| `sku_missing` | No SKU for the experiment check. |
| `decision_missing` | The job has no decision; approve it first (image_decide). |
| `decision_lookup_failed` | Could not read the decision, so nothing changed. |
| `decision_not_approved` | The decision is not approved. |
| `decision_log_failed` | The decision log write failed, so nothing was applied. |
| `get_item_failed` | get_item failed, so update_item was not sent (a blind PUT could wipe images and quantity). |
| `live_item_unreadable` | get_item returned no product, so nothing was written. |
| `quantity_unreadable` | Could not read the live eBay quantity, so nothing was written. |
| `no_change` | The live image set already equals the new set. |
| `unsafe_update_body` | The update_item body was not exactly imageUrls plus quantity, so it was not sent. |
| `ebay_action_forbidden` | That eBay action is never allowed from an image mode. |
| `originals_copy_failed` | Could not copy the original URLs, so nothing was sent to eBay. |
| `update_failed` | eBay did not accept the image change; the old set should still be live. |
| `act_lookup_failed` | Could not read the act row, so nothing changed. |
| `act_not_found` | That act row does not exist. |
| `act_not_image` | That act row is not an ebay_image_set act. |
| `act_not_applied` | Only an applied image act can be undone. |
| `act_is_undo` | That row is itself an undo. |
| `already_undone` | That image act was already undone. |
| `undo_lookup_failed` | Could not check for an earlier undo, so nothing changed. |
| `before_urls_empty` | The job has no before_urls to restore. |
| `undo_failed` | eBay did not accept the undo; the Brain image set should still be live. |

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#29-image-pipeline`](../INSPIRATION.md#29-image-pipeline). Sources: [`../inspiration/`](../inspiration/).
