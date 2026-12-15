# KK Brain listing photo optimizer — evidence

## Phase 5 — Apply, deploy, smoke, arm (2026-12-14)

| Check | Result |
|---|---|
| First attempt | Blocked: ImageScript 1.3.0 cannot decode or encode WebP. KK-0013 smoke refused `encode_failed` twice (module load, then "Unsupported image type"). Nothing written. |
| JPEG fix | Output is JPEG (`.jpg`, `image/jpeg`). WebP sources (site storage) are decoded with the libwebp wasm decoder `@jsquash/webp@1.5.0` (wasm fetched and compiled at runtime), then cropped / brightened / resized by ImageScript and encoded as JPEG. ImageScript import fix (literal URL) kept. |
| Migration | `20270236` was already applied, so follow-up `20270236b_listing_photo_optimizer_jpeg.sql` replaced the format, edit-ops and forward-provenance checks with `jpeg` / `jpeg_encode`. The two refused test trials were relabelled `jpeg_encode`. |
| Retry rule | A candidate refused by the truth check is not retried, so the next edit is tried. Infrastructure refusals stay retryable. |
| SQL selftest | PASS `brain_listing_photo_optimizer_selftest_passed` (rolled back). RLS audit passed on both photo tables. |
| JS selftest | `scripts/brain/51-listing-photo-optimizer-selftest.mjs`: 78 passed, 0 failed. |
| Deploy | brain-safe-act v35 -> v36, brain-ebay-pulse v35 -> v36. Unauthenticated calls 401. Function count 98. |
| Smoke write (is_test) | KK-0013 (listing 377245723509, one live photo, site WebP source). Brighten 1.12 refused `appearance_changed` (blow-out guard, nothing written). Crop 5% applied as JPEG: written true, read_back true, trial 6c07131a, experiment 117fb15c. Site copy wrote the JPEG to catalog and primary. Visual check: same real cherry keychain, tighter crop; the top of the key ring is slightly cut by the 5% crop. |
| Restore | restored true, read_back true. Live eBay set back to the original WebP URL (preview before_urls). Site catalog and primary back to the originals. Experiment cancelled. |
| Nightly dry run (armed) | ok true, flag_ebay true, considered 30, eligible 2 (KK-0013 crop, KK_0064-PURPLE brighten), written 0, failures none. Skipped: open_experiment 9, no_ebay_sku 12, variation_group 3, frozen_coin 3, no_stock 1. |
| Armed | `image_optimize_ebay` true; site and Amazon false; site copy from eBay true. Cron 121 `brain-listing-photo-optimize-daily` `30 8,9 * * *` active, x-cron-secret header present. |

Live eBay photo writes: one test crop on KK-0013, restored the same run.