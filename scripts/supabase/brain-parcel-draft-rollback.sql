-- Plan 73 rollback. Drops only objects / columns this plan added.
-- Does not drop brain_restock_cover v1, parcel_plan_items, or plan 31 views.

DROP FUNCTION IF EXISTS public.brain_restock_cover_v2(integer);

ALTER TABLE IF EXISTS public.parcel_plan_items
  DROP CONSTRAINT IF EXISTS parcel_plan_items_incoming_parcel_fk;

DROP TABLE IF EXISTS public.brain_product_quotes;
DROP TABLE IF EXISTS public.brain_incoming_parcels;
DROP TABLE IF EXISTS public.brain_parcel_draft_config;

DROP INDEX IF EXISTS public.parcel_plan_items_source_status_idx;
DROP INDEX IF EXISTS public.parcel_plan_items_incoming_idx;

ALTER TABLE IF EXISTS public.parcel_plan_items
  DROP CONSTRAINT IF EXISTS parcel_plan_items_source_check,
  DROP CONSTRAINT IF EXISTS parcel_plan_items_line_kind_check,
  DROP CONSTRAINT IF EXISTS parcel_plan_items_price_source_check,
  DROP CONSTRAINT IF EXISTS parcel_plan_items_weight_source_check,
  DROP CONSTRAINT IF EXISTS parcel_plan_items_brain_reason_check,
  DROP CONSTRAINT IF EXISTS parcel_plan_items_provisional_landed_check,
  DROP CONSTRAINT IF EXISTS parcel_plan_items_actual_landed_check;

ALTER TABLE IF EXISTS public.parcel_plan_items
  DROP COLUMN IF EXISTS source,
  DROP COLUMN IF EXISTS owner_edited,
  DROP COLUMN IF EXISTS dismissed_until,
  DROP COLUMN IF EXISTS line_kind,
  DROP COLUMN IF EXISTS price_source,
  DROP COLUMN IF EXISTS weight_source,
  DROP COLUMN IF EXISTS brain_reason,
  DROP COLUMN IF EXISTS incoming_parcel_id,
  DROP COLUMN IF EXISTS ordered_at,
  DROP COLUMN IF EXISTS provisional_landed_usd,
  DROP COLUMN IF EXISTS actual_landed_usd;
