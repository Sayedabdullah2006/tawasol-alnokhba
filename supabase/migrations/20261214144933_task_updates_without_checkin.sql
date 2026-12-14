-- Only operations on existing tasks are exempt. Keep delegation, ownership,
-- review, version and idempotency checks inside each command.
do $migration$
declare
  f regprocedure;
  original text;
  patched text;
  guard constant text := 'perform workforce_private.assert_task_management_action(p_actor);';
  actor_check constant text := 'perform workforce_private.assert_task_actor(p_actor);';
begin
  foreach f in array array[
    'public.wf_task_command(uuid,uuid,integer,text,jsonb,uuid)'::regprocedure,
    'public.wf_evaluated_task_command(uuid,uuid,integer,text,jsonb,uuid,uuid)'::regprocedure,
    'public.wf_checklist_command(uuid,uuid,integer,text,jsonb,uuid)'::regprocedure,
    'public.wf_comments_command(uuid,uuid,integer,text,jsonb,uuid)'::regprocedure,
    'public.wf_attachment_command(uuid,uuid,uuid,text,jsonb)'::regprocedure,
    'public.wf_performance_command(uuid,uuid,integer,text,jsonb,uuid)'::regprocedure
  ] loop
    select prosrc into original from pg_proc where oid=f;
    if f='public.wf_task_command(uuid,uuid,integer,text,jsonb,uuid)'::regprocedure then
      patched:=replace(original,guard,
        $sql$if p_command in ('edit','move','block','submit','review') then $sql$ || actor_check ||
        ' else ' || guard || ' end if;');
    elsif f='public.wf_performance_command(uuid,uuid,integer,text,jsonb,uuid)'::regprocedure then
      patched:=replace(original,guard,
        $sql$if p_command='contribute' then $sql$ || actor_check || ' else ' || guard || ' end if;');
    else
      patched:=replace(original,guard,actor_check);
    end if;
    if patched=original then raise exception 'Review task attendance guard in %',f; end if;
    execute replace(pg_get_functiondef(f),original,patched);
  end loop;
end $migration$;
