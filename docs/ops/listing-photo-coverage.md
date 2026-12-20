# Listing Photo Coverage — Ops Runbook

Owner: Justin (Karry Kraze)  
Plan: `docs/plans/brain/68-listing-photo-coverage/`  
Shot sheet (source of truth): `docs/plans/brain/68-listing-photo-coverage/SHOTS.md`

## What it does
Tracks required listing photo coverage directly against the **live eBay picture set** (singles via `get_item`, variation groups via `get_item_group`) and surfaces at most **5 open Needs image** items in Brain Activity with item-specific prompts and reference photos.

Adding a missing shot is a **coverage fix, not an experiment**: it never opens a `brain_experiments` row, waits for any open experiment on that SKU to finish, and applies automatically when eligible.

## Vocabulary & product types
- **13 shot keys** (defined in `SHOTS.md` and `supabase/functions/_shared/photoCoverageCore.ts`): `main`, `angle_3_4`, `side_angle`, `back`, `top_down`, `detail_primary`, `detail_hardware`, `scale`, `included_items`, `lifestyle`, `infographic`, `defect_closeup`, `packaging`.
- **7 product types**: `charms_keychains`, `headwear`, `belts`, `bags_purses`, `jewelry`, `coins_pins`, and `general` fallback, mapped from `products.ebay_category_id`.
- **Per-listing overrides:** `brain_photo_shot_overrides` (`not_applicable = true`) excludes a shot from a specific listing's denominator.

## Labels & backfill
- Table: `public.brain_photo_labels` (`product_id`, `live_url`, `shot_type`, `origin` = `real|generated`, `label_source` = `agent|owner|upload`, `confidence`, `confirmed_at`, `queued_for_add`, `added_at`, `added_act_log_id`).
- Confidence `< 0.8` leaves `confirmed_at = NULL` so it appears in the Brain Performance **Photo Labels** review panel (`js/admin/brain/photoLabels.js`). Owner edits write `label_source = 'owner'` and set `confirmed_at`.
- CLI export/import scripts: `scripts/brain/68-photo-labels-export.mjs` and `scripts/brain/68-photo-labels-import.mjs` (dry run by default; `--apply` writes via `brain-exec-sql.mjs`).

## Nightly coverage check & Needs image flow
- Hosted on `brain-ebay-pulse` mode `photo_coverage_check` (and executed first inside the 4:30 AM ET `listing_photo_optimize` cron run).
- Prefetches inventory items via read-only `list_items` (limit 100) + reads variation groups via `get_item_group`, upserts `brain_photo_coverage` (`product_id, checked_on`), and maintains at most **5** open `brain_decisions` (`lever = 'photo_coverage'`, `status = 'proposed'`) ranked by 30d impressions then largest shot gap.
- Prompt builder: `supabase/functions/_shared/photoCoveragePromptCore.ts` (pure template engine; replaces the retired `.cursor/rules/img-prompt-*.mdc` files).
- Closes a Needs image item automatically when all required shots are present or marked `not_applicable`.

## Upload, used-item rule, immediate vs queued add
- Hosted on `brain-safe-act` `mode: "image_auto"` with actions `coverage_upload`, `coverage_add`, `coverage_undo` (`supabase/functions/_shared/photoCoverageAct.ts`).
- **Validation:** shortest side `>= 500 px`; SKU must not be `ebay_do_not_list`, `site_only_backorder`, or frozen (`KK-0067`, `KK-0069`, `KK-0067-0069B`, `KK-0067B`, `KK-0025`, `KK-0034`, `KK-0034B`, `KK-0054`).
- **Used-item real-only rule:** when eBay condition is not `NEW`, `main` and `defect_closeup` must have `origin = 'real'` (generated uploads refused).
- **Provenance:** every upload is stored in Supabase Storage `products/brain-photo-coverage/<product_id>/<uuid>.jpg` and logged append-only in `brain_image_originals` with `source = 'coverage_upload'`.
- **Immediate vs queued:** if the SKU has no open `brain_experiments` row and flags/caps allow, `coverage_upload` immediately calls `coverage_add` (inserts at shot-list position via `update_item` / `update_item_group`, reads back live URLs, logs `brain_act_log`, copies to `product_gallery_images` at `max(position) + 1`). If an experiment is open, the photo is marked `queued_for_add = true` and applied automatically by `runPhotoCoverageQueuedAdds` in the 4:30 AM ET run once the experiment closes.

## Undo
- `brain-safe-act` `{ mode: "image_auto", action: "coverage_undo", act_log_id }` needs only `brain_settings.acts_enabled = true` (kill switch).
- Verifies live eBay URLs still equal `after_urls`, restores exact `before_urls` via `update_item` / `update_item_group`, reads back live URLs, marks the original `brain_act_log` row `undone`, logs an undo `brain_act_log` row with `undo_of`, and removes the added `product_gallery_images` row.

## Flags & caps
| Setting | Value / Meaning |
|---|---|
| `brain_settings.acts_enabled` | Global kill switch. Off stops adds and undos. |
| `act_type_enabled.photo_coverage_ebay` | Armed `true` after Phase 15 smoke test on `KK_0066`. Off queues uploads without eBay writes. |
| `daily_caps.photo_coverage` | `10` adds per ET day. |

## Rollback
1. Set `act_type_enabled.photo_coverage_ebay = false` in `brain_settings` (stops all live coverage eBay writes immediately while keeping read-only checks and uploads).
2. Schema rollback script: `scripts/supabase/brain-photo-coverage-rollback.sql` (only if removing tables completely).
