-- ================================================================
-- KK Brain policy guard - category and channel seed (brain/27-policy-guard phase 4)
-- Adds rows to public.brain_policy_rules (table from 20270214_brain_policy_rules.sql).
-- No second table. pattern = case-insensitive regex on listing/draft text.
--   liquids      : block on ebay and amazon, warn on site
--   electronics  : warn only (not a blanket block)
--   amazon/tiktok: disabled hook rows (enabled = false); no live Amazon or TikTok calls.
--                  Sentinel patterns never match real text, even if enabled by mistake.
-- Channel source: docs/plans/brain/01-foundation/CHANNELS.md
-- NOT APPLIED: phase 11 applies this to live (owner go).
-- ================================================================

INSERT INTO public.brain_policy_rules (channel, kind, severity, pattern, source_url, enabled, note)
VALUES
  -- Liquids: block on marketplaces, warn on the KK site.
  ('ebay',   'category_liquids', 'block', '\m(liquids?|e-?liquids?|e-?juice|vape\s+juice|perfumes?|colognes?|nail\s+polish|aerosols?|fl\.?\s*oz)\M', 'docs/plans/brain/01-foundation/CHANNELS.md', true, 'Liquids: block on eBay (shipping/policy risk). Refuses that SKU only.'),
  ('amazon', 'category_liquids', 'block', '\m(liquids?|e-?liquids?|e-?juice|vape\s+juice|perfumes?|colognes?|nail\s+polish|aerosols?|fl\.?\s*oz)\M', 'docs/plans/brain/01-foundation/CHANNELS.md', true, 'Liquids: block on Amazon (hazmat/policy risk). Refuses that SKU only.'),
  ('site',   'category_liquids', 'warn',  '\m(liquids?|e-?liquids?|e-?juice|vape\s+juice|perfumes?|colognes?|nail\s+polish|aerosols?|fl\.?\s*oz)\M', 'docs/plans/brain/01-foundation/CHANNELS.md', true, 'Liquids on KK site: warn only (check packing/shipping).'),

  -- Electronics: warn only, every channel.
  ('any',    'category_electronics', 'warn', '\m(batter(y|ies)|lithium|li-?ion|rechargeable|power\s*banks?|chargers?|bluetooth|usb)\M', 'docs/plans/brain/01-foundation/CHANNELS.md', true, 'Electronics/batteries: warn, not a blanket block (battery shipping, compliance).'),

  -- Disabled channel-pack hooks (data only; no live calls). Enable when that pack exists.
  ('amazon', 'channel_pack_hook', 'warn', '^__kk_hook_amazon_pack__$', 'docs/plans/brain/01-foundation/CHANNELS.md', false, 'Amazon policy pack hook. Disabled until Amazon API is live; no Amazon calls.'),
  ('tiktok', 'channel_pack_hook', 'warn', '^__kk_hook_tiktok_pack__$', 'docs/plans/brain/01-foundation/CHANNELS.md', false, 'TikTok Shop policy pack hook. Disabled (TikTok is later per CHANNELS.md); no TikTok calls.')
ON CONFLICT (channel, kind, pattern) DO NOTHING;
