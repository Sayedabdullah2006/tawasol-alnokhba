-- Archived pre-plan suggestions are historical, not active reservations.
-- Actual published/completed stories still participate in the 30-day duplicate rule.
begin;
create or replace function public.editorial_reserve_sources(p_item uuid,p_token uuid,p_sources uuid[]) returns boolean language plpgsql security invoker set search_path='' as $$
declare i public.editorial_items; begin
 perform pg_catalog.pg_advisory_xact_lock(9109,2);
 select * into i from public.editorial_items where id=p_item and generation_token=p_token and status='generating' for update;
 if not found or cardinality(p_sources)=0 then return false;end if;
 if exists(select 1 from unnest(p_sources) s(id) left join public.editorial_sources n on n.id=s.id where n.id is null or n.status='excluded') then return false;end if;
 if i.post_type<>'quote' then
  if exists(select 1 from public.editorial_items other join public.editorial_plans p on p.id=other.plan_id where other.id<>i.id and other.source_ids&&p_sources and other.post_type<>'quote' and abs(other.day-i.day)<30 and (other.status='published' or (p.status in ('active','paused') and other.status in ('generating','draft','approved')))) then return false;end if;
  if exists(select 1 from public.editorial_sources s cross join public.postpulse_posts legacy where s.id=any(p_sources)
   and (lower(coalesce(legacy.status,'')) in ('published','completed') or
    (lower(coalesce(legacy.status,'')) not in ('failed','cancelled','canceled','draft','media_import_failed')
     and not exists(select 1 from public.editorial_archive_entries archived where archived.origin_table='postpulse_posts' and archived.origin_id=legacy.id::text)))
   and abs(((coalesce(legacy.scheduled_for,legacy.created_at) at time zone 'Asia/Riyadh')::date)-i.day)<30
   and (strpos(coalesce(legacy.content,''),regexp_replace(s.url,'^https?://(www\.)?first1saudi\.net',''))>0
     or exists(select 1 from public.social_schedule old where old.wp_post_id=s.wp_post_id and old.design_image_url=legacy.design_url))) then return false;end if;
 end if;
 update public.editorial_items set source_ids=p_sources,updated_at=now() where id=i.id;return true;
end $$;
commit;
