do $migration$
declare
  target oid;
  definition text;
  old_fragment text;
  new_fragment text;
begin
  target := 'public.wf_generate_daily_notification_digest(timestamptz)'::regprocedure;
  definition := pg_get_functiondef(target);
  old_fragment := $anchor$ if not exists(select 1 from public.wf_notification_delivery_settings where id and enabled)$anchor$;
  new_fragment := $replacement$ if not exists (select 1 from public.wf_employees where status = 'active')
 or not exists(select 1 from public.wf_notification_delivery_settings where id and enabled)$replacement$;
  if (length(definition) - length(replace(definition, old_fragment, ''))) <> length(old_fragment) then
    raise exception 'Expected one daily digest generation guard';
  end if;
  execute replace(definition, old_fragment, new_fragment);

  target := 'public.wf_claim_notification_deliveries(integer)'::regprocedure;
  definition := pg_get_functiondef(target);
  old_fragment := $anchor$ with picked as(select id from public.wf_notification_deliveries where status='pending'$anchor$;
  new_fragment := $replacement$ if not exists (select 1 from public.wf_employees where status = 'active') then
  update public.wf_notification_deliveries d
  set status = 'cancelled', last_error = 'لا يوجد موظفون فعّالون'
  from public.wf_notifications n
  where n.id = d.notification_id and d.status = 'pending' and n.kind = 'daily_digest';
 end if;
 with picked as(select id from public.wf_notification_deliveries where status='pending'$replacement$;
  if (length(definition) - length(replace(definition, old_fragment, ''))) <> length(old_fragment) then
    raise exception 'Expected one notification delivery claim';
  end if;
  execute replace(definition, old_fragment, new_fragment);
end
$migration$;
