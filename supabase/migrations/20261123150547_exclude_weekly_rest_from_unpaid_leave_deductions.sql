CREATE OR REPLACE FUNCTION workforce_private.unpaid_leave_day_amount(p_employee uuid,p_day date)
RETURNS numeric LANGUAGE sql STABLE SET search_path='' AS $function$
 SELECT CASE
  WHEN extract(dow FROM p_day)::integer = ANY(
   coalesce((SELECT s.workdays FROM public.wf_attendance_settings s WHERE s.employee_id=p_employee),ARRAY[0,1,2,3,4,6]))
  THEN (c.basic_salary+coalesce((SELECT sum((a->>'amount')::numeric) FROM jsonb_array_elements(c.allowances) a),0))/30
  ELSE 0::numeric
 END
 FROM public.wf_compensation_versions c
 WHERE c.employee_id=p_employee AND c.effective_from<=p_day
 ORDER BY c.effective_from DESC,c.revision DESC LIMIT 1
$function$;

DO $migration$
DECLARE definition text; original text; replacement text;
BEGIN
 definition:=pg_get_functiondef('workforce_private.unpaid_leave_payroll(uuid,date,date)'::regprocedure);
 original:='total:=total+wage;days:=days||jsonb_build_array';
 replacement:='if wage=0 then continue;end if; total:=total+wage;days:=days||jsonb_build_array';
 IF strpos(definition,replacement)>0 THEN RETURN;END IF;
 IF strpos(definition,original)=0 THEN RAISE EXCEPTION 'Review unpaid leave aggregation before changing';END IF;
 EXECUTE replace(definition,original,replacement);
END
$migration$;
