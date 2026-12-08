-- Keep ended employee records available in individual historical views.
DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.wf_admin_dashboard(date,date,uuid,text)'::regprocedure);
  old_filter constant text := $filter$and (e.status='active' or e.id=p_employee or exists(select 1 from tasks t where t.assignee_id=e.id or e.id=any(t.co_assignee_ids)))$filter$;
  new_filter constant text := $filter$and (e.id=p_employee or (e.status<>'ended' and (e.status='active' or exists(select 1 from tasks t where t.assignee_id=e.id or e.id=any(t.co_assignee_ids)))))$filter$;
BEGIN
  IF strpos(definition, new_filter) > 0 THEN
    RETURN;
  END IF;
  IF (length(definition) - length(replace(definition, old_filter, ''))) <> length(old_filter) THEN
    RAISE EXCEPTION 'Expected one staff filter in wf_admin_dashboard';
  END IF;
  EXECUTE replace(definition, old_filter, new_filter);
END;
$migration$;
