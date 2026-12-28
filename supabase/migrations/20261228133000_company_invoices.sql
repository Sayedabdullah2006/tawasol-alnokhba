-- Work that is already done is billed with an invoice instead of a quote. Both live in company_quotes and follow the
-- same rule: nothing enters the requests or the revenue before payment.
alter table public.company_quotes add column kind text not null default 'quote' check (kind in ('quote', 'invoice'));

-- Invoices continue the site's own invoice series, so one number is never used twice.
alter table public.company_quotes alter column number drop default;
create function public.company_quote_number() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.number is null then
    new.number := case new.kind
      when 'invoice' then 'INV-' || to_char(timezone('Asia/Riyadh', now()), 'YYYY') || '-' || lpad(nextval('public.service_invoice_number_seq')::text, 6, '0')
      else 'NKB-QT-' || lpad(nextval('public.company_quote_number_seq')::text, 6, '0')
    end;
  end if;
  return new;
end $$;
revoke all on function public.company_quote_number() from public, anon, authenticated;
create trigger company_quote_number before insert on public.company_quotes
  for each row execute function public.company_quote_number();

-- As before, except that a paid invoice becomes a completed request: its work was done before it was issued.
create or replace function public.company_quote_to_request() returns trigger
language plpgsql set search_path = '' as $$
declare
  invoice boolean := new.kind = 'invoice';
  opening text := case when new.kind = 'invoice' then 'completed' else 'in_progress' end;
begin
  if new.status = 'paid' then
    insert into public.publish_requests as r (
      id, is_external, client_type, category, scope, images, request_type, title, content,
      client_name, client_phone, client_email, org_name, org_representative, admin_notes,
      num_posts, base_price, extras_total, vat_amount, total_amount, admin_quoted_price, final_total,
      status, payment_status, payment_method, moyasar_payment_id, quoted_at, approved_at, paid_at, last_status_change
    ) values (
      new.id, true, 'business', case when invoice then 'فاتورة شركة' else 'عرض سعر شركة' end, 'single', 'one', 'single', new.title,
      (select string_agg(concat(item ->> 'description', ' × ', item ->> 'quantity', nullif(E'\n' || (item ->> 'detail'), E'\n')), E'\n' order by position)
         from jsonb_array_elements(new.items) with ordinality as list(item, position)),
      -- As with other external requests, the client has no account: '-' keeps automatic account emails from going out.
      new.buyer ->> 'company', coalesce(nullif(new.buyer ->> 'phone', ''), '-'), '-', new.buyer ->> 'company', nullif(new.buyer ->> 'contact', ''),
      concat_ws(E'\n', case when invoice then 'من الفاتورة ' else 'من عرض السعر ' end || new.number, 'البريد: ' || (new.buyer ->> 'email')),
      1, new.total, 0, 0, new.total, new.total, new.total,
      opening, 'paid', new.payment_method, new.moyasar_payment_id, new.issued_at, new.accepted_at, new.paid_at, now()
    )
    on conflict (id) do update set
      status = excluded.status, payment_status = 'paid', payment_method = excluded.payment_method,
      moyasar_payment_id = excluded.moyasar_payment_id, title = excluded.title, content = excluded.content,
      base_price = excluded.base_price, total_amount = excluded.total_amount, admin_quoted_price = excluded.admin_quoted_price,
      final_total = excluded.final_total, paid_at = excluded.paid_at, updated_at = now()
      where r.status = 'cancelled';
  else
    -- A payment recorded by mistake: the request leaves the list, unless work on it has moved on.
    update public.publish_requests set status = 'cancelled', payment_status = 'pending', paid_at = null, updated_at = now()
      where id = new.id and status = opening;
    if not found and exists (select 1 from public.publish_requests where id = new.id and status <> 'cancelled') then
      raise exception 'company_quote_request_started';
    end if;
  end if;
  return new;
end $$;
