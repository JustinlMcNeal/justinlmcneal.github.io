-- ================================================================
-- KK Brain listing acts — act-log text columns (brain/14-listing-acts phase 3)
-- Listing acts (listing_preview / listing_confirm / listing_undo in
-- brain-safe-act) store the previous words in before_text and the new
-- words in after_text, so undo can put the old text back. lever is the
-- one field changed: ebay_title | ebay_description | ebay_aspects.
-- Additive, nullable, brain_act_log only. Status check, RLS, and grants
-- stay exactly as in 20261117_brain_act_log.sql.
-- NOT APPLIED: phase 11 applies this via brain-exec-sql.mjs (owner go).
-- ================================================================

ALTER TABLE public.brain_act_log
  ADD COLUMN IF NOT EXISTS before_text text,
  ADD COLUMN IF NOT EXISTS after_text  text,
  ADD COLUMN IF NOT EXISTS lever       text;

COMMENT ON COLUMN public.brain_act_log.before_text IS
  'Listing acts: the previous listing text (live eBay value captured by get_item at confirm). Undo writes this back.';
COMMENT ON COLUMN public.brain_act_log.after_text IS
  'Listing acts: the new listing text sent by update_item. Undo runs only if the live text still equals this.';
COMMENT ON COLUMN public.brain_act_log.lever IS
  'Listing acts: the one lever changed (ebay_title | ebay_description | ebay_aspects). Null for qty acts.';
