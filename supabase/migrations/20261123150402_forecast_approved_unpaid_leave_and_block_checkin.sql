-- Forecast the complete approved unpaid leave within the payroll month.
DO $migration$
DECLARE
 definition text;
 original text;
 replacement text;
BEGIN
 definition := pg_get_functiondef('workforce_private.attendance_payroll_before_remote(uuid,date)'::regprocedure);
 original := 'leave_data:=workforce_private.unpaid_leave_payroll(p_employee,p_month,(result->>''through'')::date);';
 replacement := 'leave_data:=workforce_private.unpaid_leave_payroll(p_employee,p_month,least((p_month+interval ''1 month - 1 day'')::date,workforce_private.employment_end(p_employee)));';
 IF strpos(definition,original)=0 THEN RAISE EXCEPTION 'Unpaid leave monthly seam changed'; END IF;
 EXECUTE replace(definition,original,replacement);

 -- Daily earned wages retain only leave through the attendance cutoff.
 definition := pg_get_functiondef('workforce_private.daily_payroll_accrual_before_unpaid(public.wf_monthly_payroll)'::regprocedure);
 original := 'settlement:=(detail->>''calculated_amount'')::numeric;';
 replacement := 'settlement:=greatest(0,(detail->>''calculated_amount'')::numeric-coalesce((detail->''unpaid_leave''->>''amount'')::numeric,0)+coalesce((workforce_private.unpaid_leave_payroll(p.employee_id,p.month,(detail->>''through'')::date)->>''amount'')::numeric,0));';
 IF strpos(definition,original)=0 THEN RAISE EXCEPTION 'Daily accrual settlement seam changed'; END IF;
 EXECUTE replace(definition,original,replacement);

 definition := pg_get_functiondef('workforce_private.daily_payroll_accrual_before_remote(public.wf_monthly_payroll)'::regprocedure);
 original := 'coalesce((detail->''unpaid_leave''->>''amount'')::numeric,0)';
 replacement := 'coalesce((workforce_private.unpaid_leave_payroll(p.employee_id,p.month,(detail->>''through'')::date)->>''amount'')::numeric,0)';
 IF strpos(definition,original)=0 THEN RAISE EXCEPTION 'Daily leave delta seam changed'; END IF;
 EXECUTE replace(definition,original,replacement);
END
$migration$;

-- Enforce the approved leave restriction for every attendance insertion path.
CREATE FUNCTION workforce_private.guard_unpaid_leave_attendance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $guard$
BEGIN
 IF workforce_private.is_unpaid_leave(NEW.employee_id,(NEW.checked_in AT TIME ZONE 'Asia/Riyadh')::date) THEN
  RAISE SQLSTATE 'PT409' USING MESSAGE='لديك إجازة غير مدفوعة معتمدة في هذا اليوم؛ تسجيل الحضور غير متاح';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION workforce_private.guard_unpaid_leave_attendance() FROM public,anon,authenticated;
CREATE TRIGGER wf_guard_unpaid_leave_attendance
BEFORE INSERT OR UPDATE OF employee_id,checked_in ON public.wf_attendance_sessions
FOR EACH ROW EXECUTE FUNCTION workforce_private.guard_unpaid_leave_attendance();
