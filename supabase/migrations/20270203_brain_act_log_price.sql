-- ================================================================
-- KK Brain pricing and ads acts -- numeric snapshot columns
-- (brain/16-pricing-ads-acts phase 3)
-- Pricing acts (ebay_price, ebay_ads, best_offer) store numeric
-- before/after snapshots here, NOT in before_text / after_text (plan 14
-- owns those text columns for listing edits). A price is never parsed
-- out of a title.
--   before_price_cents / after_price_cents : offer price in cents
--   before_ad_pct / after_ad_pct           : promoted listing bid percent
--                                            (NULL = no ad / ad removed)
-- Additive only: RLS, grants, the status check, and brain_settings are
-- left unchanged.
-- NOT APPLIED: applied in phase 11 (owner go) via
--   node scripts/supabase/brain-exec-sql.mjs --file <this file>
-- ================================================================

ALTER TABLE public.brain_act_log
  ADD COLUMN IF NOT EXISTS before_price_cents integer,
  ADD COLUMN IF NOT EXISTS after_price_cents  integer,
  ADD COLUMN IF NOT EXISTS before_ad_pct      numeric,
  ADD COLUMN IF NOT EXISTS after_ad_pct       numeric;

COMMENT ON COLUMN public.brain_act_log.before_price_cents IS
  'Pricing acts (plan 16): offer price in cents before the act. Numeric snapshot; not stored in before_text.';
COMMENT ON COLUMN public.brain_act_log.after_price_cents IS
  'Pricing acts (plan 16): offer price in cents after the act. Undo refuses if live price no longer matches.';
COMMENT ON COLUMN public.brain_act_log.before_ad_pct IS
  'Pricing acts (plan 16): promoted listing bid percent before the act; NULL means no ad (undo uses remove_listing_ad).';
COMMENT ON COLUMN public.brain_act_log.after_ad_pct IS
  'Pricing acts (plan 16): promoted listing bid percent after the act; NULL means the ad was removed (0% = remove, never a 0 bid).';
