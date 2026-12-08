-- Keep meeting reminders in the site inbox, but never queue their emails.
-- Patch the current function so unrelated notification rules remain intact.
do $migration$
declare
  definition text := pg_get_functiondef('workforce_private.queue_notification_email()'::regprocedure);
  previous_guard text := 'if new.kind=''due_2h'' then return new;end if;';
  disabled_guard text := 'if new.kind in (''due_2h'',''meeting_reminder'') then return new;end if;';
begin
  if strpos(definition, disabled_guard) = 0 then
    if strpos(definition, previous_guard) = 0 then
      raise exception 'Notification queue guard changed; review before disabling meeting reminder emails';
    end if;
    execute replace(definition, previous_guard, disabled_guard);
  end if;
end
$migration$;

-- Cancel queued reminders, including retries, without deleting delivery history.
update public.wf_notification_deliveries d
set status = 'cancelled',
    last_error = 'Meeting reminder emails disabled',
    lease_token = null,
    lease_until = null
from public.wf_notifications n
where n.id = d.notification_id
  and n.kind = 'meeting_reminder'
  and d.status in ('pending', 'processing');
