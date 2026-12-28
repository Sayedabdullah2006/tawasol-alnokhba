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
  -- draft: saved but the email has not gone out yet. paid is only ever set by an administrator.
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
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index company_quotes_created_at on public.company_quotes (created_at desc);
alter table public.company_quotes enable row level security;
revoke all on public.company_quotes from public, anon, authenticated;
revoke all on sequence public.company_quote_number_seq from public, anon, authenticated;
grant select, insert, update on public.company_quotes to service_role;
grant usage on sequence public.company_quote_number_seq to service_role;
