-- Partial current-day eBay traffic for the admin Traffic tab only.
-- Kept separate so Brain scoring, experiments and automations continue to use completed days.
create table if not exists public.brain_ebay_traffic_today (
  metric_date date primary key,
  rows jsonb not null default '[]'::jsonb,
  fetched_at timestamptz,
  ebay_updated_at timestamptz,
  attempted_at timestamptz,
  lock_token uuid,
  locked_until timestamptz,
  status text not null default 'pending' check (status in ('pending','ok','error')),
  last_error text
);

alter table public.brain_ebay_traffic_today enable row level security;
revoke all on public.brain_ebay_traffic_today from public, anon, authenticated;
grant select on public.brain_ebay_traffic_today to authenticated;
grant all on public.brain_ebay_traffic_today to service_role;

drop policy if exists brain_ebay_traffic_today_admin_select on public.brain_ebay_traffic_today;
create policy brain_ebay_traffic_today_admin_select on public.brain_ebay_traffic_today
  for select to authenticated using ((select coalesce(public.is_admin(), false)));

drop policy if exists brain_ebay_traffic_today_service_role_all on public.brain_ebay_traffic_today;
create policy brain_ebay_traffic_today_service_role_all on public.brain_ebay_traffic_today
  for all to service_role using (true) with check (true);

-- Atomic throttle: 15 minutes after success, 2 minutes after a failure or abandoned run.
create or replace function public.brain_claim_ebay_traffic_today(p_day date)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  token uuid := gen_random_uuid();
  claimed uuid;
begin
  insert into public.brain_ebay_traffic_today (metric_date) values (p_day)
  on conflict (metric_date) do nothing;

  update public.brain_ebay_traffic_today
     set lock_token = token,
         locked_until = now() + interval '2 minutes',
         attempted_at = now(),
         status = 'pending'
   where metric_date = p_day
     and (locked_until is null or locked_until <= now())
     and (
       attempted_at is null
       or (status = 'ok' and fetched_at <= now() - interval '15 minutes')
       or (status <> 'ok' and attempted_at <= now() - interval '2 minutes')
     )
  returning lock_token into claimed;

  delete from public.brain_ebay_traffic_today where metric_date < p_day - 7;
  return claimed;
end;
$$;

revoke all on function public.brain_claim_ebay_traffic_today(date) from public, anon, authenticated;
grant execute on function public.brain_claim_ebay_traffic_today(date) to service_role;
notify pgrst, 'reload schema';
