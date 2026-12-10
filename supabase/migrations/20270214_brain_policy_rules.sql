-- ================================================================
-- KK Brain policy guard — rules table (brain/27-policy-guard phase 3)
-- One row per policy rule the Brain checks before any write or draft.
-- Read by _shared/brainPolicy.ts (service role, phase 5); admin reads
-- in the bell. A block refuses that SKU only; a warn writes
-- policy_flags + one policy_warning bell. Never flips acts_enabled.
-- pattern is a case-insensitive regular expression matched against
-- listing/draft text (title, description, message body).
-- VeRO brand names are NOT seeded; Justin pastes them (policy_paste).
-- NOT APPLIED: phase 11 applies this to live (owner go).
-- ================================================================

CREATE TABLE IF NOT EXISTS public.brain_policy_rules (
  id           uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  channel      text          NOT NULL DEFAULT 'any',
  kind         text          NOT NULL,
  severity     text          NOT NULL,
  pattern      text          NOT NULL,
  source_url   text,
  enabled      boolean       NOT NULL DEFAULT true,
  note         text,
  created_at   timestamptz   NOT NULL DEFAULT now(),
  updated_at   timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT brain_policy_rules_severity_check
    CHECK (severity IN ('block', 'warn')),
  CONSTRAINT brain_policy_rules_channel_check
    CHECK (channel IN ('any', 'ebay', 'amazon', 'site', 'tiktok')),
  CONSTRAINT brain_policy_rules_unique
    UNIQUE (channel, kind, pattern)
);

COMMENT ON TABLE public.brain_policy_rules IS
  'KK Brain policy guard rules (plan 27). severity block = refuse that SKU only; warn = policy_flags + one policy_warning bell. Never sets acts_enabled. pattern = case-insensitive regex. Service role writes; admin reads. No VeRO seed.';

CREATE INDEX IF NOT EXISTS brain_policy_rules_enabled_channel_idx
  ON public.brain_policy_rules (enabled, channel);

ALTER TABLE public.brain_policy_rules ENABLE ROW LEVEL SECURITY;

-- No public access; authenticated gets read only (RLS limits it to admins).
REVOKE ALL ON TABLE public.brain_policy_rules FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_policy_rules FROM authenticated;
GRANT SELECT ON TABLE public.brain_policy_rules TO authenticated;
GRANT ALL ON TABLE public.brain_policy_rules TO service_role;

-- Admin-only read.
DROP POLICY IF EXISTS brain_policy_rules_admin_select ON public.brain_policy_rules;
CREATE POLICY brain_policy_rules_admin_select
  ON public.brain_policy_rules
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

-- Service role writes (brain-safe-act policy_paste, seeds).
DROP POLICY IF EXISTS brain_policy_rules_service_role_all ON public.brain_policy_rules;
CREATE POLICY brain_policy_rules_service_role_all
  ON public.brain_policy_rules
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- Seed: off-platform contact and prohibited-claim patterns (enabled).
-- Justin can disable a noisy row (enabled = false). No VeRO brand names.
INSERT INTO public.brain_policy_rules (channel, kind, severity, pattern, source_url, enabled, note)
VALUES
  ('any', 'off_platform', 'block', '\m(call|text)\s+(me|us)\M|\d{3}[\s.\-)]*\d{3}[\s.\-]*\d{4}', 'https://www.ebay.com/help/policies/member-behaviour-policies/offering-buy-sell-outside-ebay-policy?id=4269', true, 'Phone number or call/text me — off-platform contact.'),
  ('any', 'off_platform', 'block', '\memail\s+(me|us)\M|[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}', 'https://www.ebay.com/help/policies/member-behaviour-policies/offering-buy-sell-outside-ebay-policy?id=4269', true, 'Email me / email address — off-platform contact.'),
  ('any', 'off_platform', 'block', '\m(whats\s?app|telegram|venmo|cash\s?app|zelle)\M', 'https://www.ebay.com/help/policies/member-behaviour-policies/offering-buy-sell-outside-ebay-policy?id=4269', true, 'WhatsApp or other off-platform contact/payment app.'),
  ('any', 'prohibited_claim', 'block', '\m(cures?|heals?|treats?)\M', 'https://www.ebay.com/help/policies/prohibited-restricted-items/medical-devices-policy?id=4316', true, 'Medical cure/heal/treat claim.'),
  ('any', 'prohibited_claim', 'warn', '\mguaranteed\s+authentic\M|\m100%\s+authentic\M', 'https://www.ebay.com/help/policies/prohibited-restricted-items/replica-counterfeit-items-policy?id=4276', true, 'Authenticity guarantee claim — needs proof; review before write.')
ON CONFLICT (channel, kind, pattern) DO NOTHING;
