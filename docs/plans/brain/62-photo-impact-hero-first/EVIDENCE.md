# KK Brain photo impact / hero-first — evidence

## Phase 5 — Deploy + smoke (2026-12-15)

Owner go: Justin, 2026-12-15 2:29 PM ET ("Go plan 62").

| Check | Result |
|---|---|
| Selftests | `62-photo-impact-hero-first-selftest.mjs` 30 passed, 0 failed; `51-listing-photo-optimizer-selftest.mjs` 84 passed, 0 failed. |
| Migration | None (`20270249*` not created, per phase 3 findings). |
| First deploy | brain-safe-act v49, brain-ebay-pulse v57 failed to boot (503 BOOT_ERROR). Cause: plan 62 `listingPhotoOptimize.ts` imports `gateOpenExperimentForWrite` from `_shared/brainExperiment.ts`, which exists only as an uncommitted local edit. |
| Fix deploy | Added that local `brainExperiment.ts` (+18 lines, additive export) to the deploy. brain-safe-act v50, brain-ebay-pulse v58. Deploy also kept the deployed-only local edits to `brainPulseUtils.ts` and `brainSiteSensors.ts`. Unauthenticated calls: 401 / 401. Function count 98. |
| Dry pick | `image_auto` pick dry_run: rank `plan62_ctr_thin_cause_score`, considered 47, eligible 7. Top picks: KK-0008 (CTR 0.49%, 204 impr), KK_0064-PURPLE (1.08%, 558 impr), KK-1013 (unmeasured, 3 live photos). Skipped: no_ebay_sku 19, open_experiment 14, variation_group 3, frozen_coin 3, no_stock 1. |
| Dry writes | KK-0008 reorder [1,0,...]; KK_0064-PURPLE refused `open_experiment` (active_experiment_open); KK-1013 reorder [1,0]. |
| Smoke write (is_test) | KK-0008, eBay listing 377134702047. Hero reorder (photo 2 -> 1): written true, read_back true, trial 6c86edc6, experiment 5f5232fb (is_test). eBay read confirmed new first image `1767898367827-zxmoyo.webp`. Site copy applied (site trial 46add729). |
| Restore | restore trial 591bc352: restored true, read_back true; site restored true. eBay read after restore: original order `1774973213663-4bz03a`, `1767898367827-zxmoyo`, `1768163194419-qonec`, then gallery. Site catalog/primary/hover equal stored `site_before`. Forward and site trials status `restored`; experiment `cancelled`. |

Live eBay photo writes: one is_test hero reorder on KK-0008, restored and confirmed the same run.