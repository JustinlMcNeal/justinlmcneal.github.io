-- 20270236b_listing_photo_optimizer_jpeg.sql
-- Plan 51 JPEG fix (2026-12-14): ImageScript cannot encode WebP, so candidates are stored as JPEG.
-- Source photos may be WebP (site storage) and are decoded before the crop / brighten / resize.
-- Replaces the WebP-only checks from 20270236. Real item photos only; reorder, crop, brighten, resize.

ALTER TABLE public.brain_listing_photo_trials DROP CONSTRAINT IF EXISTS brain_listing_photo_trials_format_check;
ALTER TABLE public.brain_listing_photo_trials ADD CONSTRAINT brain_listing_photo_trials_format_check
  CHECK (output_format IS NULL OR output_format = 'jpeg');

ALTER TABLE public.brain_listing_photo_trials DROP CONSTRAINT IF EXISTS brain_listing_photo_trials_edit_ops_check;
-- The two refused phase 5 test trials (never written to eBay) recorded webp_encode; relabel them so the new check holds.
UPDATE public.brain_listing_photo_trials
   SET edit_list = replace(edit_list::text, '"webp_encode"', '"jpeg_encode"')::jsonb
 WHERE status = 'refused' AND edit_list::text LIKE '%"webp_encode"%';

ALTER TABLE public.brain_listing_photo_trials ADD CONSTRAINT brain_listing_photo_trials_edit_ops_check
  CHECK (NOT jsonb_path_exists(edit_list,
    '$[*] ? (!(@.op == "reorder" || @.op == "crop" || @.op == "brighten" || @.op == "resize" || @.op == "jpeg_encode"))'));

ALTER TABLE public.brain_listing_photo_trials DROP CONSTRAINT IF EXISTS brain_listing_photo_trials_forward_provenance_check;
ALTER TABLE public.brain_listing_photo_trials ADD CONSTRAINT brain_listing_photo_trials_forward_provenance_check
  CHECK (kind <> 'forward' OR status IN ('drafted', 'refused', 'skipped', 'failed')
         OR (edit_type IS NOT NULL
             AND NULLIF(btrim(COALESCE(source_url, '')), '') IS NOT NULL
             AND jsonb_array_length(edit_list) >= 1
             AND output_format = 'jpeg'));