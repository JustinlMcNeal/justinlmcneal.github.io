# KK Brain — listing photo coverage

**Goal:** Make sure every active eBay listing has the photo shots it should have for its product type, tell Justin exactly which shot is missing with a ready prompt and the reference photos to use, and add the photo he uploads to the live listing as a direct fix, not an experiment.

**Done when:** Every live eBay photo on an active listing (singles and variation-group galleries) carries a shot-type label; each product type has a required and optional shot list with per-listing "not applicable" overrides; a nightly coverage check stores a coverage score per listing from the live eBay set and keeps at most 5 open "Needs image" items, each with an item-specific prompt and reference photos; an uploaded photo is labeled, stored, and added to the live eBay set at its shot position (then copied to the KK site) when the listing has no open experiment, or queued until it does not; used and open-box listings refuse a generated main or condition photo; undo restores the before set; the generic `img-prompt-*` rule files are removed; live proofs are in `EVIDENCE.md`; every PHASES row is Done.

**Status:** Not started

**Interview status:** Locked (2026-12-20).

**Auto-chain:** off

**Gated phases:** 12, 15, 17

**Auto-run-gated:** off

**Depends:** Plans 51, 62, 63 Done. Plan 67 phase 8 Done before phase 7 (plan 67 removes unused-real append from the experiment edit order; this plan reuses its write helper). Phases 1–6 may run before that.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · photos [`../51-listing-photo-optimizer/`](../51-listing-photo-optimizer/) · hero-first [`../62-photo-impact-hero-first/`](../62-photo-impact-hero-first/) · activity choices [`../63-activity-choices/`](../63-activity-choices/) · data stops [`../67-data-based-experiment-stops/`](../67-data-based-experiment-stops/) · diagnosis [`../66-listing-diagnosis-agent/`](../66-listing-diagnosis-agent/) · ops [`../../../ops/listing-photo-optimizer.md`](../../../ops/listing-photo-optimizer.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why

The nightly photo optimizer (plans 51, 62) brightens, crops, and reorders photos and judges each change as an experiment. At current traffic those small changes cannot be measured, and plan 67 retires brighten, secondary reorder, and unused-real append as experiments. The change that matters more is coverage: whether a listing shows the shots a buyer expects (angles, back, details, scale, everything included, condition). Plan 62 found 0 unused real photos in the pool for all 21 eligible listings, so nothing can be added today without new photos from Justin.

This plan finds the missing shots, writes the prompt for each one, and puts the photo Justin makes on the listing without spending an experiment slot.

## Not this plan

- Calling an image generator or any paid vision API. Justin makes or shoots the photo outside the system.
- Main-image swap and crop experiments. Plans 51, 62, and 67 keep those.
- Per-variant photos on variation listings (eBay variation picture sets). Only the shared group gallery is covered.
- Amazon, Walmart, TikTok, or site-only products.
- Title, price, ads, category, or item-specifics writes.
- Plan 66's diagnosis. Plan 66 may later read this plan's coverage as a cause.

## Locked decisions (owner 2026-12-20)

| Topic | Decision | Date |
|---|---|---|
| Fix, not experiment | Adding a photo for a missing shot is a direct fix. No experiment row, no window, no automatic revert. Before and after sets go to `brain_act_log`, and undo restores the before set. | 2026-12-20 |
| Open experiments | A coverage add waits while the listing has any open experiment (any lever), so it does not spoil that experiment. Queued photos apply on the first nightly run after the experiment closes. A coverage add counts as a write for plan 67's "unchanged" comparison rule. | 2026-12-20 |
| Generated photos | Allowed for every shot type, uploaded by Justin. Each upload records its origin (`real` or `generated`). The upload is the approval: nothing reaches eBay that Justin did not upload. The optimizer itself still never generates. | 2026-12-20 |
| Used items | For listings whose eBay condition is not New, the main shot and the condition shot must be `real`. A generated upload for those shots is refused. | 2026-12-20 |
| Shot lists | A base list for every listing (main, second angle, back, detail close-up, all included items) plus additions per product type. Product types come from eBay category ids mapped in code (about 4–6 types; phase 1 drafts them from the live catalog and Justin confirms in phase 2). Lists live as constants in the pure core. | 2026-12-20 |
| Overrides | Justin can mark any shot "not applicable" on one listing. The override is stored and never asked again. | 2026-12-20 |
| Coverage score | Required shots present ÷ required shots that apply. Free slots out of eBay's limit (expected 24; phase 1 confirms) are shown for information only. | 2026-12-20 |
| Live set | Coverage reads the live eBay picture set (`get_item` / `get_item_group`), not DB photo counts. | 2026-12-20 |
| Labels | Every live photo gets one shot-type label. Uploads are labeled by the shot they were made for. Existing photos are labeled once by an agent in an implementation chat (no API spend), with a confidence; labels under 0.8 confidence are unconfirmed until Justin confirms them on the Brain page. Photos that appear later without a label show as "unlabeled" and can be labeled in the same panel. | 2026-12-20 |
| Label key | Labels key on the live URL and a perceptual hash, so a photo rehosted by eBay keeps its label. Phase 1 confirms how live eBay URLs map to stored URLs. | 2026-12-20 |
| Needs image items | One `brain_decisions` item per listing (dedupe `photo-coverage:<product_id>`), listing every missing required shot. At most 5 open at a time, ranked by 30-day impressions, then largest gap. Plan 63 deny / snooze applies. The item closes when coverage is complete or every missing shot is marked not applicable. | 2026-12-20 |
| Prompts | Built by a pure template module from the shot type and product facts (title, category, item specifics, included items, dimensions). The style text from the six `.cursor/rules/img-prompt-*.mdc` files is folded into the shot templates; those rule files are then removed. Each shot names its reference photos by label (for example, a back view uses the main shot and one angle). No LLM call. | 2026-12-20 |
| Placement | A new photo goes at its shot-list position. The main photo never moves. | 2026-12-20 |
| Upload checks | Shortest side at least 500 px, re-encoded to JPEG with longest side at most 1600 px, stored under `products/brain-photo-coverage/<product_id>/<id>.jpg`, recorded in `brain_image_originals` with source `coverage_upload`. | 2026-12-20 |
| Site copy | When the product is active on the KK site, the added photo is also added as a site gallery row, and the existing plan 51 site copy runs. Undo removes the gallery row. | 2026-12-20 |
| Flags and caps | `act_type_enabled.photo_coverage_ebay` seeded false and armed in phase 15. `daily_caps.photo_coverage` 10 per ET day. Kill switch `acts_enabled` stops adds; undo needs only the kill switch. Do-not-list, frozen coins (KK-0067, KK-0069, KK-0067-0069B, and the 2026-12-16 freeze KK-0025, KK-0034, KK-0034B, KK-0054), and backorder listings are never written. | 2026-12-20 |
| Schedule | No new cron. The coverage check and queued adds run inside the existing 4:30 AM ET `listing_photo_optimize` pulse run, before the pick. | 2026-12-20 |
| Edge | No new Edge function. Check is a `brain-ebay-pulse` mode; upload, add, and undo are `brain-safe-act` `image_auto` actions. | 2026-12-20 |
| Plan 66 | Coverage adds are owner-triggered fixes and are exempt from plan 66's "missing diagnosis holds photo writes" rule. Plan 66 may name `photo_coverage` as a cause from this plan's coverage rows. Phase 16 writes both as a plan 66 amendment. | 2026-12-20 |
| Plan 51 rule | Plan 51's "real photos only" hard rule is amended: the optimizer still never generates, but owner-uploaded generated photos may be added through this plan's path. Phase 16 records the amendment. | 2026-12-20 |
| Migration | Expected prefix `20270254` (after plan 64 `20270252` and plan 67 `20270253`). Phase 1 confirms it is free and not claimed by plan 66. | 2026-12-20 |
| Parallel | Up to 3 chats when PHASES Parallel allows. Edits to `brain-ebay-pulse`, `brain-safe-act`, `listingPhotoOptimize.ts`, and `listingPhotoOptimizeCore.ts` are `solo`. | 2026-12-20 |

## Parallel chats

```text
OK:   same Parallel letter, Depends met, different primary files, up to 3 chats
NOT:  solo beside anything; two chats editing pulse / safe-act / the photo optimizer files
```

See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## Constraints

- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. No `node:*` imports under `supabase/functions`. Never print secrets or buyer names. Back up before editing uncommitted files; never delete them.
- Do not touch plan 20 files, `products.html`, or `listingDraft.js`.
- eBay reads in phase 1 are read-only (`get_item`, `get_item_group`). The first eBay write is the gated phase 15 smoke.

## How to execute

1. Leave Status Not started until Justin promotes it. Phase 1 flips indexes to Active and records findings.
2. One phase per chat: `Do KK brain/listing-photo-coverage phase N`.
3. Gated phases 12, 15, 17 wait for Justin's go in that chat.
4. Close marks this README, both indexes, and the roadmap Done.
