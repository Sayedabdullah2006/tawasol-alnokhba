-- Price quotes the administration sends straight to a company from the requests page.
-- Written and read only by the site's server; nothing here is reachable with a visitor's key.
create sequence public.company_quote_number_seq;
create table public.company_quotes (
  id uuid primary key,
  number text not null unique default ('NKB-QT-' || lpad(nextval('public.company_quote_number_seq')::text, 6, '0')),
  token text not null unique check (token ~ '^[0-9a-f]{32}$'),
  buyer jsonb not null check (jsonb_typeof(buyer) = 'object'),
  title text not null,
  message text not null default '',
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0),
  notes text not null default '',
  total numeric(12, 2) not null check (total > 0),
  issued_at timestamptz not null default now(),
  valid_until date not null,
  -- draft: saved but the email has not gone out yet.
  -- paid: an administrator recorded the transfer, or Moyasar confirmed an online payment. Approval alone never sets it.
  status text not null default 'draft'
    check (status in ('draft', 'sent', 'negotiating', 'accepted', 'paid', 'rejected', 'cancelled')),
  status_changed_at timestamptz not null default now(),
  events jsonb not null default '[]' check (jsonb_typeof(events) = 'array'),
  -- Goes up with each edit, so a company can only accept the version it is looking at.
  revision integer not null default 1,
  send_count integer not null default 0,
  sent_at timestamptz,
  accepted_at timestamptz,
  paid_at timestamptz,
  moyasar_payment_id text unique,
  payment_method text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index company_quotes_created_at on public.company_quotes (created_at desc);
alter table public.company_quotes enable row level security;
revoke all on public.company_quotes from public, anon, authenticated;
revoke all on sequence public.company_quote_number_seq from public, anon, authenticated;
grant select, insert, update on public.company_quotes to service_role;
grant usage on sequence public.company_quote_number_seq to service_role;

-- A paid quote becomes a request in the same transaction, under the same id, so the work and the
-- revenue appear with every other request. Nothing is added before payment.
create function public.company_quote_to_request() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'paid' then
    insert into public.publish_requests as r (
      id, is_external, client_type, category, scope, images, request_type, title, content,
      client_name, client_phone, client_email, org_name, org_representative, admin_notes,
      num_posts, base_price, extras_total, vat_amount, total_amount, admin_quoted_price, final_total,
      status, payment_status, payment_method, moyasar_payment_id, quoted_at, approved_at, paid_at, last_status_change
    ) values (
      new.id, true, 'business', 'عرض سعر شركة', 'single', 'one', 'single', new.title,
      (select string_agg(concat(item ->> 'description', ' × ', item ->> 'quantity', nullif(E'\n' || (item ->> 'detail'), E'\n')), E'\n' order by position)
         from jsonb_array_elements(new.items) with ordinality as list(item, position)),
      -- As with other external requests, the client has no account: '-' keeps automatic account emails from going out.
      new.buyer ->> 'company', coalesce(nullif(new.buyer ->> 'phone', ''), '-'), '-', new.buyer ->> 'company', nullif(new.buyer ->> 'contact', ''),
      concat_ws(E'\n', 'من عرض السعر ' || new.number, 'البريد: ' || (new.buyer ->> 'email')),
      1, new.total, 0, 0, new.total, new.total, new.total,
      'in_progress', 'paid', new.payment_method, new.moyasar_payment_id, new.issued_at, new.accepted_at, new.paid_at, now()
    )
    on conflict (id) do update set
      status = 'in_progress', payment_status = 'paid', payment_method = excluded.payment_method,
      moyasar_payment_id = excluded.moyasar_payment_id, title = excluded.title, content = excluded.content,
      base_price = excluded.base_price, total_amount = excluded.total_amount, admin_quoted_price = excluded.admin_quoted_price,
      final_total = excluded.final_total, paid_at = excluded.paid_at, updated_at = now()
      where r.status = 'cancelled';
  else
    -- A payment recorded by mistake: the request leaves the list, unless work on it has moved on.
    update public.publish_requests set status = 'cancelled', payment_status = 'pending', paid_at = null, updated_at = now()
      where id = new.id and status = 'in_progress';
    if not found and exists (select 1 from public.publish_requests where id = new.id and status <> 'cancelled') then
      raise exception 'company_quote_request_started';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.company_quote_to_request() from public, anon, authenticated;
create trigger company_quote_to_request after update of status on public.company_quotes
  for each row when (old.status is distinct from new.status and 'paid' in (old.status, new.status))
  execute function public.company_quote_to_request();

-- Images the server draws into documents but that must stay out of the public repository, such as the company stamp.
create table public.private_document_assets (
  name text primary key,
  png_base64 text not null
);
alter table public.private_document_assets enable row level security;
revoke all on public.private_document_assets from public, anon, authenticated;
grant select on public.private_document_assets to service_role;
