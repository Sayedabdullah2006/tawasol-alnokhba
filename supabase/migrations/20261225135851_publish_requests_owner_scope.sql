-- Requests are readable by their owner and admins only; customers may only answer an open quote.
drop policy if exists "Full access for authenticated users" on public.publish_requests;

drop policy if exists requests_owner_quote_response on public.publish_requests;
create policy requests_owner_quote_response on public.publish_requests
  for update to authenticated
  using (user_id = (select auth.uid()) and status = 'quoted')
  with check (user_id = (select auth.uid()) and status in ('quoted','negotiation','client_rejected'));
