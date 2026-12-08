begin;
-- UTC 15:00 and 15:15 are Riyadh 18:00 and 18:15.
select cron.schedule('first1saudi-plan-source-sync','0 15 * * *',$job$select public.editorial_call_scheduler('sync');$job$);
select cron.schedule('first1saudi-plan-daily-drafts','15 15 * * *',$job$select public.editorial_call_scheduler('generate');$job$);
-- Riyadh 00:05: move finished plans to their complete, read-only archive groups.
select cron.schedule('first1saudi-plan-archive-rollover','5 21 * * *',$job$select public.editorial_call_scheduler('rollover');$job$);
commit;
