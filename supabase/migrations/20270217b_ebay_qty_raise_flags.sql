-- ================================================================
-- KK Brain restock raise acts - act-flag seed
-- (brain/30-restock-raise-acts phase 3)
--
-- Updates the public.brain_settings singleton (id = 1, plan 09):
--   act_type_enabled.ebay_qty_raise = false  (raise confirm/undo off)
--   act_type_enabled.ebay_relist    = false  (relist stays a proposal)
--   daily_caps.ebay_qty_raise       = existing daily_caps.ebay_qty_lower
--     (live lower cap at phase 1 was 10000; Justin can tighten later
--      via brain-safe-act settings_update on daily_caps.ebay_qty_raise)
--
-- Does NOT touch acts_enabled (kill switch stays as-is).
-- Does NOT add a settings column: scan/gap knobs live as named exports
-- (QTY_RAISE_SCAN_DAILY_BELL_CAP, PARCEL_RECEIVE_GAP_DAYS).
-- Never sets either new flag true.
--
-- Idempotent: flags are always written false; an existing
-- daily_caps.ebay_qty_raise is kept (COALESCE). If ebay_qty_lower has no
-- cap, no raise cap is seeded and the gate refuses with
-- daily_cap_unconfigured (fail closed).
-- No row (id = 1) -> no-op; brain-safe-act refuses (settings_unavailable).
--
-- NOT APPLIED: Smojo applies this in gated phase 12 via
-- node scripts/supabase/brain-exec-sql.mjs --file ... (never supabase db push).
-- Rollback:
--   UPDATE public.brain_settings
--      SET act_type_enabled = act_type_enabled - 'ebay_qty_raise' - 'ebay_relist',
--          daily_caps       = daily_caps - 'ebay_qty_raise',
--          updated_at       = now()
--    WHERE id = 1;
-- ================================================================

UPDATE public.brain_settings
   SET act_type_enabled = COALESCE(act_type_enabled, '{}'::jsonb)
                          || jsonb_build_object(
                               'ebay_qty_raise', false,
                               'ebay_relist',    false
                             ),
       daily_caps = CASE
         WHEN COALESCE(daily_caps, '{}'::jsonb) ? 'ebay_qty_raise'
           THEN daily_caps
         WHEN COALESCE(daily_caps, '{}'::jsonb) ? 'ebay_qty_lower'
           THEN daily_caps || jsonb_build_object(
                  'ebay_qty_raise', daily_caps -> 'ebay_qty_lower'
                )
         ELSE COALESCE(daily_caps, '{}'::jsonb)
       END,
       updated_at = now()
 WHERE id = 1;
