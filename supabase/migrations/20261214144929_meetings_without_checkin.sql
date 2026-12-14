-- Keep the organizer, visibility, participant and time-window checks in the
-- deployed functions, including provider and recurrence changes.
do $migration$
declare
  f regprocedure;
  original text;
  patched text;
  lookup constant text := 'select * into s from public.wf_attendance_sessions where employee_id=employee and checked_out is null for update;';
begin
  foreach f in array array[
    'public.wf_meeting_command(uuid,uuid,integer,text,jsonb)'::regprocedure,
    'public.wf_meeting_series(uuid,uuid,jsonb,text,integer)'::regprocedure
  ] loop
    select prosrc into original from pg_proc where oid=f;
    patched:=replace(original,'perform workforce_private.assert_work_action(p_actor);','');
    if patched=original or position('workforce_private.meeting_manager(p_actor)' in patched)=0 then
      raise exception 'Review organizer guard in %',f;
    end if;
    execute replace(pg_get_functiondef(f),original,patched);
  end loop;

  -- Lock the employee's session once, after verifying the invitation. Use the
  -- meeting-only path when there is no shift. Never start or extend a shift here.
  f:='public.wf_meeting_presence(uuid,uuid,text,text)'::regprocedure;
  select prosrc into original from pg_proc where oid=f;
  patched:=replace(original,lookup,'');
  if patched=original or position('if employee is null then' in patched)=0 then
    raise exception 'Review meeting presence session lookup';
  end if;
  patched:=replace(patched,'if employee is null then',
    lookup || E'\n if s.id is null or workforce_private.work_expiry(s,tick) is not null then');
  patched:=replace(patched,'if s.id is null or s.policy_version<>1','if s.policy_version<>1');
  patched:=replace(patched,$old$if workforce_private.work_expiry(s,tick) is not null then raise sqlstate 'PT409' using message='انتهت جلسة الدوام؛ سجّلي الحضور مجددًا';end if;$old$,'');
  execute replace(pg_get_functiondef(f),original,patched);
end $migration$;
