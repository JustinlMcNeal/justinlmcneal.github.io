-- ================================================================
-- KK Brain crew bots and mobile - away mode column
-- (brain/38-crew-bots-and-mobile phase 6)
--
-- Adds public.brain_settings.away_mode (boolean NOT NULL DEFAULT false).
-- While on: heavy work pauses (Advisor, chat model, image gen), money acts
-- (price, ads) refuse, light confirms (ebay_qty_lower, only when its own flag
-- is already on) still work. Enforcement lands in brain-safe-act and
-- _shared/brainGovernor.ts (phase 11).
--
-- The toggle goes through brain-safe-act settings_update (decision before
-- write, service role). No authenticated UPDATE grant here; admins keep
-- read-only access via the existing brain_settings policies.
--
-- NOT APPLIED: Smojo applies this in gated phase 12 via
-- node scripts/supabase/brain-exec-sql.mjs --file ... (never supabase db push).
-- Idempotent: ADD COLUMN IF NOT EXISTS.
-- Rollback: ALTER TABLE public.brain_settings DROP COLUMN IF EXISTS away_mode;
-- ================================================================

ALTER TABLE public.brain_settings
  ADD COLUMN IF NOT EXISTS away_mode boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.brain_settings.away_mode IS
  'Away mode (plan 38). Default off. While on: heavy work pauses, price/ads acts refuse, light confirms still allowed. Toggle only via brain-safe-act settings_update.';
