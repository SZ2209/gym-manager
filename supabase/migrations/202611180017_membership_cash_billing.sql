begin;

create table public.membership_prices (
  revision bigint generated always as identity,
  plan text not null check (plan in ('weekly_2','weekly_3','weekly_4','individual','pair','trio','drop_in')),
  effective_on date not null check (isfinite(effective_on)),
  amount_cents integer not null check (amount_cents >= 0),
  billing_unit text check (billing_unit in ('person','group')),
  recorded_by uuid references public.trainer_profiles(id),
  recorded_at timestamptz not null default now(),
  check (billing_unit is null or plan in ('pair','trio')),
  primary key (plan, effective_on, revision)
);

insert into public.membership_prices (plan, effective_on, amount_cents) values
  ('weekly_2','2026-05-01',7000), ('weekly_3','2026-05-01',8500), ('weekly_4','2026-05-01',10000),
  ('individual','2026-05-01',3000), ('pair','2026-05-01',2000), ('trio','2026-05-01',1500), ('drop_in','2026-05-01',1000);

create table public.client_memberships (
  id uuid primary key default gen_random_uuid(),
  revision bigint generated always as identity,
  client_id uuid not null references public.clients(id),
  plan text not null check (plan in ('weekly_2','weekly_3','weekly_4','individual','pair','trio','drop_in','none')),
  effective_on date not null check (isfinite(effective_on)),
  custom_cents integer check (custom_cents >= 0),
  is_free boolean not null default false,
  note text,
  recorded_by uuid not null references public.trainer_profiles(id),
  recorded_at timestamptz not null default now(),
  check (not is_free or custom_cents is null),
  check (plan <> 'none' or (custom_cents is null and not is_free))
);

create index client_memberships_effective_idx on public.client_memberships (client_id, effective_on desc, revision desc);

create table public.membership_charges (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id),
  membership_id uuid not null references public.client_memberships(id),
  billing_month date not null check (isfinite(billing_month) and extract(day from billing_month) = 1),
  due_on date not null,
  plan text not null,
  amount_cents integer not null check (amount_cents >= 0),
  confirmed_by uuid not null references public.trainer_profiles(id),
  confirmed_at timestamptz not null default now(),
  unique (client_id, billing_month)
);

create table public.membership_cash_payments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id),
  billing_month date not null check (isfinite(billing_month) and extract(day from billing_month) = 1),
  amount_cents integer not null check (amount_cents > 0),
  paid_on date not null check (isfinite(paid_on)),
  recorded_by uuid not null references public.trainer_profiles(id),
  note text,
  recorded_at timestamptz not null default now()
);

create index membership_cash_payments_month_idx on public.membership_cash_payments (client_id, billing_month);
create index membership_charges_month_idx on public.membership_charges (billing_month);

create table public.membership_payment_voids (
  payment_id uuid primary key references public.membership_cash_payments(id),
  voided_by uuid not null references public.trainer_profiles(id),
  reason text not null check (btrim(reason) <> ''),
  voided_at timestamptz not null default now()
);

do $$
declare
  relation text;
begin
  foreach relation in array array[
    'membership_prices', 'client_memberships', 'membership_charges',
    'membership_cash_payments', 'membership_payment_voids'
  ] loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('revoke all on public.%I from public, anon, authenticated', relation);
    execute format('grant select on public.%I to authenticated', relation);
    execute format(
      'create policy "Administrators read billing" on public.%I for select to authenticated
       using (exists (select 1 from public.trainer_profiles where id = (select auth.uid()) and is_active and role = ''admin''))',
      relation
    );
  end loop;
end;
$$;

create view public.membership_charge_balances with (security_invoker = true) as
select c.*, p.paid_cents,
  greatest(c.amount_cents - p.paid_cents, 0) as balance_cents,
  greatest(p.paid_cents - c.amount_cents, 0) as credit_cents
from public.membership_charges as c
cross join lateral (
  select coalesce(sum(p.amount_cents), 0) as paid_cents
  from public.membership_cash_payments as p
  where p.client_id = c.client_id and p.billing_month = c.billing_month and not exists (
    select 1 from public.membership_payment_voids where payment_id = p.id
  )
) as p;

revoke all on public.membership_charge_balances from public, anon, authenticated;
grant select on public.membership_charge_balances to authenticated;

create function public.set_client_membership(
  target_client uuid, membership_plan text, starts_on date, custom_amount integer, free_membership boolean, admin_note text
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform public.require_training_staff(true);
  insert into public.client_memberships (client_id, plan, effective_on, custom_cents, is_free, note, recorded_by)
  values (target_client, membership_plan, starts_on, custom_amount, free_membership, nullif(btrim(admin_note), ''), auth.uid());
end;
$$;

create function public.add_membership_price(
  price_plan text, starts_on date, amount integer, unit text
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform public.require_training_staff(true);
  insert into public.membership_prices (plan, effective_on, amount_cents, billing_unit, recorded_by)
  values (price_plan, starts_on, amount, unit, auth.uid());
end;
$$;

create function public.client_membership_type(target_client uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  current_membership jsonb;
begin
  perform public.require_training_staff();
  select case when plan <> 'none' then jsonb_build_object('plan', plan, 'isFree', is_free) end
  into current_membership from public.client_memberships
  where client_id = target_client and effective_on <= (now() at time zone 'Europe/Zagreb')::date
  order by effective_on desc, revision desc limit 1;
  return current_membership;
end;
$$;

create function public.confirm_membership_month(target_month date)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  period_end date;
  created_count integer;
  attendance_count integer;
  missing_price_count integer;
begin
  perform public.require_training_staff(true);
  if target_month is null or not isfinite(target_month) or extract(day from target_month) <> 1 then
    raise exception 'Invalid billing month' using errcode = '22023';
  end if;
  period_end := (target_month + interval '1 month - 1 day')::date;
  if period_end > (now() at time zone 'Europe/Zagreb')::date then
    raise exception 'Billing month has not ended' using errcode = '22023';
  end if;

  with pending as materialized (
    select m.*, p.amount_cents as standard_cents
    from (
      select distinct on (client_id) *
      from public.client_memberships where effective_on <= period_end
      order by client_id, effective_on desc, revision desc
    ) as m
    left join lateral (
      select amount_cents from public.membership_prices
      where plan = m.plan and effective_on <= period_end
      order by effective_on desc, revision desc limit 1
    ) as p on true
    where m.plan <> 'none' and not exists (
      select 1 from public.membership_charges as c
      where c.client_id = m.client_id and c.billing_month = target_month
    )
  ), inserted as (
    insert into public.membership_charges (client_id, membership_id, billing_month, due_on, plan, amount_cents, confirmed_by)
    select client_id, id, target_month, period_end, plan,
      case when is_free then 0 else coalesce(custom_cents, standard_cents) end, auth.uid()
    from pending
    where is_free or (plan in ('weekly_2','weekly_3','weekly_4') and coalesce(custom_cents, standard_cents) is not null)
    on conflict (client_id, billing_month) do nothing
    returning id
  )
  select (select count(*) from inserted),
    count(*) filter (where not is_free and plan in ('individual','pair','trio','drop_in')),
    count(*) filter (where not is_free and plan in ('weekly_2','weekly_3','weekly_4') and custom_cents is null and standard_cents is null)
  into created_count, attendance_count, missing_price_count from pending;

  return jsonb_build_object('created', created_count, 'attendance', attendance_count, 'missingPrice', missing_price_count);
end;
$$;

create function public.record_membership_cash_payment(
  target_client uuid, target_month date, payment_amount integer, payment_date date, payment_note text, request_id uuid
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform public.require_training_staff(true);
  insert into public.membership_cash_payments (id, client_id, billing_month, amount_cents, paid_on, recorded_by, note)
  values (request_id, target_client, target_month, payment_amount, payment_date, auth.uid(), nullif(btrim(payment_note), ''))
  on conflict (id) do nothing;
  if not found and not exists (
    select 1 from public.membership_cash_payments
    where id = request_id and client_id = target_client and billing_month = target_month and amount_cents = payment_amount
      and paid_on = payment_date and recorded_by = auth.uid()
      and note is not distinct from nullif(btrim(payment_note), '')
  ) then
    raise exception 'Payment request conflicts with recorded payment' using errcode = '23505';
  end if;
end;
$$;

create function public.void_membership_cash_payment(target_payment uuid, void_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform public.require_training_staff(true);
  insert into public.membership_payment_voids (payment_id, voided_by, reason)
  values (target_payment, auth.uid(), btrim(void_reason))
  on conflict (payment_id) do nothing;
end;
$$;

revoke all on function
  public.set_client_membership(uuid,text,date,integer,boolean,text),
  public.add_membership_price(text,date,integer,text),
  public.client_membership_type(uuid), public.confirm_membership_month(date),
  public.record_membership_cash_payment(uuid,date,integer,date,text,uuid),
  public.void_membership_cash_payment(uuid,text) from public, anon, authenticated;
grant execute on function
  public.set_client_membership(uuid,text,date,integer,boolean,text),
  public.add_membership_price(text,date,integer,text),
  public.client_membership_type(uuid), public.confirm_membership_month(date),
  public.record_membership_cash_payment(uuid,date,integer,date,text,uuid),
  public.void_membership_cash_payment(uuid,text) to authenticated;

commit;
