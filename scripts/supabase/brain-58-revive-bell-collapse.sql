-- KK Brain plan 58 phase 2: collapse open revive bell duplicates to the newest row per SKU.
-- Older open rows get dismissed_at = now() and a payload marker (logged); the kept row is renamed
-- to the undated per-SKU key ('revive-<SKU>', or 'revive-more') so future passes update it.
-- Run: node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-58-revive-bell-collapse.sql
with open_rows as (
  select id, dedupe_key, sku, created_at,
         case when nullif(btrim(sku), '') is not null then 'revive-' || btrim(sku)
              else regexp_replace(dedupe_key, '^\d{4}-\d{2}-\d{2}:', '') end as g
  from public.brain_notifications
  where theme = 'revive' and dismissed_at is null and dedupe_key not like 'smoke-%'
), ranked as (
  select *, row_number() over (partition by g order by created_at desc, id desc) as rn from open_rows
), dismissed as (
  update public.brain_notifications n
     set dismissed_at = now(),
         payload = n.payload || jsonb_build_object('collapsed_by', 'brain/58 phase 2', 'collapsed_at', now(), 'collapsed_into', r.g)
    from ranked r
   where n.id = r.id and r.rn > 1
  returning n.id
), renamed as (
  update public.brain_notifications n
     set dedupe_key = r.g
    from ranked r
   where n.id = r.id and r.rn = 1 and n.dedupe_key <> r.g
     and not exists (select 1 from public.brain_notifications x where x.dedupe_key = r.g)
  returning n.id
)
select (select count(*) from dismissed) as dismissed,
       (select count(*) from renamed) as renamed,
       (select count(*) from ranked where rn = 1) as kept_skus;
