# KK Brain — listing photo optimizer

**Goal:** Improve eBay listing photos one change at a time using only the listing's own real item photos (reorder, crop, brighten), store new files as WebP, copy a kept or applied eBay set onto the same product's KK site images, and leave site-only products alone while site photo optimization is off.

**Done when:** Channel flags exist (eBay off until armed, site off, Amazon off, site copy from eBay on); an eligible eBay listing gets one reorder, crop or brighten of a real photo; any candidate that is not derived from a real item photo, or fails the truth check, is discarded; the live set is judged on settled profit with plan 45 rules and restored when profit falls; champions, challengers and lost fingerprints follow the locked rules; site copy and its restore work; frozen coins, DO-NOT-LIST and backorder SKUs are never touched; live proofs are in `EVIDENCE.md`; every PHASES row is Done.

**Status:** Done (2026-12-14)

**Auto-chain:** off

**Gated phases:** 5, 6

**Auto-run-gated:** on

**Owner approval:** Justin, 2026-12-14 (t183u): next batch of 5 brain plans, done the same way as 42/45/31/50/39; auto-approve everything, ask nothing, use as little usage as possible. It does not lift DO-NOT-LIST, site-only backorder, the frozen coin listings, real-photo-only, no customer email or push, or no spend.

**Hard rule (2026-12-14):** eBay photos must be real item photos only. Plan 51 may reorder, crop or brighten them. It never redraws, edits content, or generates an item or background, and it never calls an image generator or spends. It never touches the frozen coins KK-0067, KK-0069 or the Lucky Set KK-0067-0069B.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · image pipeline [`../29-image-pipeline/README.md`](../29-image-pipeline/README.md) · experiment review [`../45-experiment-review/README.md`](../45-experiment-review/README.md) · text optimizer [`../49-listing-text-optimizer/README.md`](../49-listing-text-optimizer/README.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Audit 2026-12-14 (what changed and why)

Phases went from **20 to 6**.

| Finding | Change |
|---|---|
| 20 phases with separate schema, SQL checks, rules, candidate, apply, site copy, restore, nightly, champion, catalog, runbook and offline proof jobs. | Merged into 6: promote and findings; schema and SQL checks; pure photo rules; candidate, apply, site copy, restore, nightly, champion, catalog and runbook; apply, deploy, smoke and arm; push and close. Offline proofs are folded into each phase's exit. |
| The 2026-12-10 plan allowed a generator once `IMAGE-TOOLS.md` named a tool. | Superseded by the hard rule: no generation at all. Candidates are edits of the listing's own real photos only. `IMAGE-TOOLS.md` stays manual. |
| Purpose-add photos would need new images. | An added photo must be an existing real photo of the same item (for example an unused real photo from `brain_image_originals` or the product's own gallery). Otherwise skip. |
| Private `product-image-staging` URLs are not fetchable by eBay. | New WebP files are copied to the public `products` bucket under a new path; originals are kept. |
| Coins were not named. | Frozen coins are excluded by listing id and SKU, fail closed. |

## Locked decisions (audited 2026-12-14)

| Topic | Decision |
|---|---|
| Depends | Plans 29, 07, 09 Done; plan 45 Done before the live smoke (it is Done). |
| Real photos | Every output pixel comes from one real photo of that item. Allowed edits: reorder the set, crop, brightness/exposure adjustment, resize, WebP encode. Forbidden: generation, inpainting, background replacement, recolor, adding or removing objects, text, logos or watermarks. A candidate records its source URL and edit list; missing provenance is rejected. |
| Candidate check | Reject if color, count, size or item appearance changes, a logo, watermark or brand mark appears, it repeats a live photo, it is not WebP, or provenance is not a real item photo. |
| Channel flags | `image_optimize_ebay` (seed false, armed in phase 5), `image_optimize_site` false, `image_optimize_amazon` false, `image_sync_site_from_ebay` true. Missing flag fails closed. |
| eBay pick | Flag on, `ebay_status` active, `ebay_sku` present, `ebay_do_not_list === false`, not backorder or hack-order, no `ebay_item_group_key`, sellable qty above 0, no open real experiment, not a frozen coin. |
| One change | One reorder, one crop or one brighten per listing per run. No title, price, ads or quantity change in the same write except the quantity read from `get_item`. |
| Site copy | After an eBay apply, restore or undo, copy the set to the product's site fields using the 2026-12-10 field map when the product is active on the site; restore writes stored fields back. |
| Judge and restore | Plan 45 settled-profit rules, `windowFor('image')`. Restore `before_urls` on revert or early harm only if live URLs still equal `after_urls`. |
| Champion | Keep stores champion and sets rest of image window plus 14 days; a losing challenger restores the champion and records a lost fingerprint; lost fingerprints are not retried. |
| Cap | At most 3 listings per night, lowest eBay score first, then lowest trailing settled profit per unit. |
| Cron | `brain-listing-photo-optimize-daily`, 4:30 AM ET (`30 8,9 * * *` with ET hour guard), body `{"mode":"listing_photo_optimize"}`, `x-cron-secret` header, timeout 120000. |
| Host | Mode `listing_photo_optimize` on `brain-ebay-pulse` calling `image_auto` on `brain-safe-act` (cron secret). No new Edge function. |
| Health | Failed nightly run writes one health note, dedupe `listing-photo-optimize-fail:<eastern_date>`. |
| Migration | Prefix `20270236` (free on 2026-12-14). |

## Constraints

- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. No `node:*` under `supabase/functions`. Never print secrets or buyer names. Back up before editing uncommitted files; never delete them.
- Do not touch plan 20 files, `products.html` or `listingDraft.js`. Keep the plan 29 preview, approve, confirm and undo path.

## How to execute

Auto-chain and auto-run-gated are on. Slug `Do KK brain/listing-photo-optimizer phase N`, one phase per job. Phase 6 pushes only named files from a temp worktree off `origin/main`, no force, then closes the plan.

## Phase 1 findings

Run 2026-12-14 (phase 1, read-only): plans 29, 07, 09 and 45 Done. `brainImageAct.ts` and `brainImageRules.ts` exist; plan 29 modes `image_preview` / `image_confirm` / `image_undo` exist on `brain-safe-act`. Migration prefix `20270236` free. 30 active eBay listings, 15 of them non-group and not DO-NOT-LIST; 15 are variation groups (skipped). Buckets: `products` public, `product-image-staging` private. No image optimize flags or photo cron exist yet. Only plan 20 is Active elsewhere and it does not edit these files. Untracked plan docs backed up to `%TEMP%\kk-backup-plan51-*` before rewrite.

## Amendments

| Date | Plan | Amendment |
|---|---|---|
| 2026-12-20 | `brain/68-listing-photo-coverage` | Owner-uploaded generated photos are allowed through Plan 68's `coverage_upload` -> `coverage_add` path (refused for `main` and `defect_closeup` on non-NEW items); the nightly photo optimizer itself still never generates images. |
