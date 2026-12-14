-- PostgREST runs STABLE RPCs in read-only transactions (SQLSTATE 25006).
-- The existing actor check uses SELECT FOR SHARE. Retain its locks and grants.
ALTER FUNCTION public.wf_incentive_facts(uuid, uuid, date) VOLATILE;
NOTIFY pgrst, 'reload schema';
