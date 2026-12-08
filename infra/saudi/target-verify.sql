-- Execute ONLY against the isolated restored target; all statements are read-only.
BEGIN READ ONLY;
SELECT version(), pg_size_pretty(pg_database_size(current_database()));
SELECT count(*) AS auth_users FROM auth.users;
SELECT provider, count(*) FROM auth.identities GROUP BY provider;
SELECT b.id, b.public, count(o.id) AS objects FROM storage.buckets b
LEFT JOIN storage.objects o ON o.bucket_id=b.id GROUP BY b.id,b.public ORDER BY b.id;
SELECT schemaname, count(*) AS policies FROM pg_policies GROUP BY schemaname;
SELECT extname,extversion FROM pg_extension ORDER BY extname;
SELECT current_setting('cron.launch_active_jobs') AS cron_launch_active_jobs;
SELECT jobid,schedule,active FROM cron.job ORDER BY jobid;
SELECT schemaname,tablename FROM pg_publication_tables WHERE pubname='supabase_realtime';
SELECT n.nspname,c.relname,c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE c.relkind='r' AND n.nspname IN ('public','workforce_private') AND NOT c.relrowsecurity;
ROLLBACK;
