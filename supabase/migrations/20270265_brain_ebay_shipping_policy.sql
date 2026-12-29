-- Standard Envelope label estimate: cached eBay fulfillment policy per listing.
-- Seeded 2026-12-29 from a read-only eBay Inventory/Account API read: only KK-1055 and KK-1056
-- use fulfillment policy 282992347012 "eBay Standard Envelope (Free)" (US_eBayStandardEnvelope).
create table if not exists public.brain_ebay_shipping_policy (
  ebay_listing_id text primary key,
  sku text,
  ebay_sku text,
  fulfillment_policy_id text,
  shipping_service text,
  standard_envelope boolean not null default false,
  source text,
  synced_at timestamptz not null default now()
);
alter table public.brain_ebay_shipping_policy enable row level security;
revoke all on public.brain_ebay_shipping_policy from public, anon, authenticated;
grant select on public.brain_ebay_shipping_policy to authenticated;
grant all on public.brain_ebay_shipping_policy to service_role;
drop policy if exists brain_ebay_shipping_policy_service_role_all on public.brain_ebay_shipping_policy;
create policy brain_ebay_shipping_policy_service_role_all on public.brain_ebay_shipping_policy
  for all to service_role using (true) with check (true);
insert into public.brain_ebay_shipping_policy (ebay_listing_id, sku, ebay_sku, fulfillment_policy_id, shipping_service, standard_envelope, source)
values
  ('377759757856', 'KK-1056', 'KK-1056', '282992347012', 'US_eBayStandardEnvelope', true, 'manual_seed_ebay_api_read_2026-12-29'),
  ('377759779778', 'KK-1055', 'KK-1055', '282992347012', 'US_eBayStandardEnvelope', true, 'manual_seed_ebay_api_read_2026-12-29')
on conflict (ebay_listing_id) do nothing;
