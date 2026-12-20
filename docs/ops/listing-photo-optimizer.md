# Listing photo optimizer (plans 51, 62)

## Summary

Nightly job that improves eBay listing photos one change at a time using only the listing's own real item photos. Each run makes one reorder, crop, brighten or thin-gallery append on at most 3 listings (lowest click-through first), stores new files as JPEG in the public `products` bucket, judges each change on settled profit (plan 45), keeps winners as champions, restores losers and copies the eBay set onto the KK site product. Plans: `docs/plans/brain/51-listing-photo-optimizer/README.md`, photo impact / hero-first `docs/plans/brain/62-photo-impact-hero-first/README.md`.

## Current Status

- [x] [DONE] Code: `brain-safe-act` mode `image_auto` and `brain-ebay-pulse` mode `listing_photo_optimize` (phase 4).
- [x] [DONE] Cron files written, not run: `supabase/SETUP_LISTING_PHOTO_OPTIMIZE_CRON.sql`, `scripts/supabase/schedule-listing-photo-optimize-cron.mjs`.
- [ ] [TODO] Phase 5: apply migration `20270236`, deploy both functions, `is_test` smoke with restore, dry run, arm `image_optimize_ebay`, schedule the cron.
- [ ] [TODO] Phase 6: scoped push and close.

## Scope

- eBay single-SKU listings only. Site-only and Amazon photo optimization stay off (`image_optimize_site`, `image_optimize_amazon` false).
- Site copy of an applied, restored or undone eBay set when the product is active on the site.

## Out of Scope

- Generating, redrawing, inpainting, recoloring or replacing backgrounds. No image generator is ever called and nothing is spent.
- Title, price, ads or quantity changes (quantity is only read from `get_item` and sent back unchanged).
- Frozen adult coins `KK-0025`, `KK-0034`, `KK-0034B`, `KK-0054`, `ebay_do_not_list` SKUs, backorder and hack-order SKUs, variation groups.

## Flow

1. Cron `brain-listing-photo-optimize-daily` (`30 8,9 * * *` UTC, `x-cron-secret`, timeout 120000) posts `{"mode":"listing_photo_optimize"}` to `brain-ebay-pulse`. Only the run that is 4 AM ET (4:30) proceeds; the other returns `skipped: "not_eastern_run_hour"`.
2. **Settle:** `image_auto` `{ action: "settle" }` reads closed image experiments. `keep` crowns the set as champion and rests it for the rest of the image window plus 14 days; `inconclusive` rests (plan 62: a brighten-only trial gets no 14-day rest on keep or inconclusive and is challengable once its window ends); `revert` or early harm restores the before set (or the champion for a losing challenger) only if the live URLs still equal `after_urls`, restores the site fields, and records the lost fingerprint. Restores need only the kill switch.
3. **Pick:** `image_auto` `{ action: "pick" }` (read only): flag on, `ebay_status` active, `ebay_sku` present, `ebay_do_not_list` false, not backorder or hack-order, no `ebay_item_group_key`, sellable stock above 0, no open real experiment, not a frozen coin, champion not resting. Rank (plan 62): lowest CTR (views / impressions, 30d `brain_ebay_listing_traffic`) among rows with at least 100 impressions, then fewest live photos, then plan 61 photo cause (`low_image_count`), then lowest eBay score, then SKU. Rows under the floor or with no traffic are unmeasured and sort after measured rows (still eligible). At most 3.
4. **Write:** `image_auto` `{ action: "write", product_id }` per pick: gate, guards, `get_item` (live set and quantity), choose one untried edit in order: reorder (promote photo 2 to hero), safe border crop on main, brighten main, then (live set under 4 photos) append one unused real photo from the product pool / `brain_image_originals`, build the candidate from that real photo, JPEG upload to `products/brain-photo-optimizer/<product_id>/<trial_id>.webp`, provenance and truth check, ONE `update_item` (`imageUrls` + live quantity), read back, before/after `brain_act_log`, one image-lever experiment (`windowFor('image')`), site copy.
5. **Health:** a failed run writes one health decision and bell, dedupe `listing-photo-optimize-fail:<eastern_date>`.

## Candidate rules

| Rule | Detail |
|---|---|
| Source | One real photo of the same item: the live eBay set, `brain_image_originals` or the product gallery. |
| Allowed edits | `reorder`, `crop` (keeps at least 60% per side), `append` (one unused real photo from the pool, not already live), `brighten` (factor 0.85 to 1.35), `resize` (max 1600 px), `jpeg_encode`. |
| Rejected | Generated or edited content, missing provenance, color, count, size or appearance change, logo, watermark or text, repeat of a live photo or set, not JPEG, brighten that blows out more than 5% of pixels, output under 500 px. |
| One change | One primary edit per listing per run; append is its own change, never combined with reorder, crop or brighten; lost fingerprints are never retried. |

Rules: `supabase/functions/_shared/listingPhotoOptimizeCore.ts`. I/O: `supabase/functions/_shared/listingPhotoOptimize.ts`.

## Flags and caps

| Setting | Meaning |
|---|---|
| `brain_settings.acts_enabled` | Kill switch. Off stops writes and restores. |
| `act_type_enabled.image_optimize_ebay` | Seeded false; armed after the phase 5 smoke. Missing = off. |
| `act_type_enabled.image_sync_site_from_ebay` | Seeded true; copies eBay sets to site fields. |
| `act_type_enabled.image_optimize_site` / `image_optimize_amazon` | Seeded false. |
| `daily_caps.image_auto` | 3 per ET day. |

## Site copy field map

| eBay set | Site field |
|---|---|
| Photo 1 | `catalog_image_url`, `primary_image_url` |
| Photo 2 | `catalog_hover_url` (kept when the set has one photo) |

Gallery rows are not touched. The fields before the copy are stored on the `site_copy` trial (`validation.site_before`) and written back on restore only if the site still shows our copy.

## Manual calls (service key or cron secret only)

- [ ] [VERIFY] Dry run: `brain-ebay-pulse` `{"mode":"listing_photo_optimize","dry_run":true}` writes nothing.
- [ ] [VERIFY] Smoke: `brain-safe-act` `{"mode":"image_auto","action":"write","product_id":"<uuid>","is_test":true}`, then `{"mode":"image_auto","action":"restore","trial_id":"<uuid>"}`.

## Verification Steps

1. `node scripts/brain/51-listing-photo-optimizer-selftest.mjs` and `node scripts/brain/62-photo-impact-hero-first-selftest.mjs` exit 0.
2. Unauthenticated `image_auto` returns 401.
3. After the smoke, eBay and site photo fields match the before set.

## Risks / Concerns

- [ ] [RISK] JPEG encode uses ImageScript (lazy import in the Edge function); the phase 5 smoke must confirm it loads in the Edge runtime.
- [ ] [RISK] eBay must accept the public `products` bucket JPEG URL; a failed `update_item` leaves the old set live.

## JPEG fix (2026-12-14)

Output files are JPEG. WebP source photos from site storage are decoded with the libwebp wasm decoder before crop / brighten / resize. Follow-up migration 20270236b_listing_photo_optimizer_jpeg.sql. A truth-check refusal is not retried; the next edit is tried.

## Crop guard (2026-12-14)

A crop only trims near-uniform border or background. The content bounding box is detected from the border colour, a 3% safety margin is kept around it, and the crop never cuts inside it. If the subject touches an edge, the background is not uniform, or there is no real border to trim, the crop is skipped and the next edit is planned. The encoder re-checks the crop before cutting. Brighten stays behind the blow-out guard.

## Photo impact / hero-first (plan 62, 2026-12-15)

CTR and gallery coverage move search clicks more than exposure polish, so the nightly job now favors click impact. Code: `listingPhotoOptimizeCore.ts` (`IMPRESSION_FLOOR` 100, `THIN_BAR` 4, `rankAndCap`, `chooseEdit`) and `listingPhotoOptimize.ts`. No new Edge function, no new table.

| Change | Detail |
|---|---|
| Pick rank | Lowest CTR with impressions at or above 100 in 30d traffic, then fewest live photos, then plan 61 photo cause, then lowest eBay score, then SKU. Missing traffic is unmeasured, not zero CTR. Cap stays 3 a night. |
| Edit order | Reorder (photo 2 to hero) then crop then brighten last. |
| Thin append | When the live set has fewer than 4 photos, one unused real photo from the same product pool is appended as that run's only change. Provenance must be in the real pool and not already live. |
| Brighten rest | Brighten-only keep or inconclusive does not rest the champion 14 days. Revert or early harm still records the lost fingerprint. Reorder, crop and append keep the normal image window (`windowFor('image')`) plus 14-day rest. |
| Unchanged | Real photos only, no generator or spend; frozen coins, do-not-list, backorder / hack-order and variation groups excluded; plan 45 settled-profit judge. |

## Data-based experiment stops (plan 67)

Brighten-only, secondary-photo reorder, and unused-real append are retired as experiments; main-image swap and crop stay. The append helper stays for plan 68 coverage fixes. Photo experiments close on 40 clicks. See [experiment-data-stops.md](experiment-data-stops.md).

## Plan 67 & Plan 68 updates (2026-12-20)
- **Variation galleries supported:** variation group galleries are read and written via `get_item_group` / `update_item_group`.
- **Retired edits (Plan 67):** `brighten`, secondary-slot `reorder`, and `append` are retired from the optimizer experiment loop (only main-slot hero tests remain as experiments).
- **Coverage fixes (Plan 68):** missing required shots and owner uploads are handled as non-experiment fixes under `docs/ops/listing-photo-coverage.md` (runs first inside the 4:30 AM ET `listing_photo_optimize` job).
