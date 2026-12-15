-- KK Brain plan 58 phase 5 (applied in phase 6): campaign tag on the one promo store.
-- promotions stays the single source of truth; Brain fire sales are tagged so the manual page can show
-- them read-only and plan 59 campaigns can group rows. Additive and nullable: no row is deleted or rewritten
-- except the tag backfill on existing Brain FIRE- rows.
ALTER TABLE public.promotions
  ADD COLUMN IF NOT EXISTS campaign_tag text,
  ADD COLUMN IF NOT EXISTS campaign_id uuid;

COMMENT ON COLUMN public.promotions.campaign_tag IS 'Writer / campaign tag. brain_fire_sale = Brain plan 17/58 automatic fire sale (read-only on promotions.html). NULL = manual / coupon.';
COMMENT ON COLUMN public.promotions.campaign_id IS 'Nullable campaign id for plan 59 marketing campaigns.';

CREATE INDEX IF NOT EXISTS promotions_campaign_tag_idx ON public.promotions (campaign_tag) WHERE campaign_tag IS NOT NULL;

UPDATE public.promotions SET campaign_tag = 'brain_fire_sale'
 WHERE campaign_tag IS NULL AND upper(coalesce(code, '')) LIKE 'FIRE-%';
