-- Customer writes go through the site's own API (service role); admins keep requests_update.
drop policy if exists requests_insert on public.publish_requests;
drop policy if exists requests_owner_quote_response on public.publish_requests;

-- Drafts stay private; the admin panel reads them with the service role.
drop policy if exists newsletters_public_read on public.newsletters;
create policy newsletters_public_read on public.newsletters for select using (status = 'published');

-- This job marked requests as paid without checking the payment provider. Paused, not removed.
select cron.alter_job(job_id := jobid, active := false) from cron.job where jobname = 'fix-stuck-approved-requests';
