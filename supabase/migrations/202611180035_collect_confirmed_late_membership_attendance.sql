begin;

create function public.current_late_membership_amounts(target_client uuid default null)
returns table (client_id uuid, amount_cents bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  local_now timestamp := now() at time zone 'Europe/Zagreb';
  month_start date := date_trunc('month', local_now)::date;
begin
  perform public.require_training_staff(true);
  return query
  select c.id, count(*) * price.amount_cents
  from public.clients as c
  join public.training_group_members as g on g.client_id = c.id and g.attended
  join public.training_sessions as s on s.id = g.session_id
    and s.attendance_confirmed_at is not null and not s.is_cancelled and s.kind <> 'individual'
    and s.session_date between c.enrolled_on and local_now::date
    and s.session_date + s.start_time + make_interval(mins => s.duration_minutes) <= local_now
  cross join lateral (
    select p.amount_cents
    from public.membership_prices as p
    where p.plan = 'drop_in' and p.effective_on <= local_now::date
    order by p.effective_on desc, p.revision desc
    limit 1
  ) as price
  where (target_client is null or c.id = target_client)
    and c.enrolled_on between month_start + 14 and local_now::date
  group by c.id, price.amount_cents;
end;
$$;

revoke all on function public.current_late_membership_amounts(uuid) from public, anon, authenticated;
grant execute on function public.current_late_membership_amounts(uuid) to authenticated;

create or replace function public.mark_current_membership_paid(target_client uuid, target_month date, expected_remaining integer)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  local_date date := (now() at time zone 'Europe/Zagreb')::date;
  amount_due bigint;
  remaining bigint;
begin
  perform public.require_training_staff(true);
  if target_month is distinct from date_trunc('month', local_date)::date then
    raise exception 'Billing month changed' using errcode = '22023';
  end if;

  -- Serialize the balance check with cash entries, reversals and charge confirmation.
  lock table public.membership_charges in share mode;
  lock table public.membership_cash_payments, public.membership_payment_voids in share row exclusive mode;

  select coalesce(b.amount_cents, case
    when m.is_free then 0
    when m.plan in ('weekly_2', 'weekly_3', 'weekly_4')
      and (c.enrolled_on is null or c.enrolled_on < target_month + 14)
      then coalesce(m.custom_cents, p.amount_cents)
    when m.plan in ('weekly_2', 'weekly_3', 'weekly_4')
      then (select a.amount_cents from public.current_late_membership_amounts(c.id) as a)
  end)
  into amount_due
  from public.clients as c
  left join public.membership_charges as b on b.client_id = c.id and b.billing_month = target_month
  left join lateral (
    select plan, is_free, custom_cents from public.client_memberships
    where client_id = c.id and effective_on <= local_date
    order by effective_on desc, revision desc limit 1
  ) as m on true
  left join lateral (
    select amount_cents from public.membership_prices
    where plan = m.plan and effective_on <= local_date
    order by effective_on desc, revision desc limit 1
  ) as p on true
  where c.id = target_client and (b.id is not null or (
    (c.is_active or exists (
      select 1 from public.membership_cash_payments
      where client_id = c.id and billing_month = target_month
    )) and (c.enrolled_on is null or c.enrolled_on <= local_date)
  ));

  if amount_due is null then
    raise exception 'Payment amount unavailable' using errcode = '23514';
  end if;

  select greatest(amount_due - coalesce(sum(p.amount_cents), 0), 0)
  into remaining
  from public.membership_cash_payments as p
  where p.client_id = target_client and p.billing_month = target_month
    and not exists (select 1 from public.membership_payment_voids where payment_id = p.id);

  if remaining = 0 then return; end if;
  if remaining is distinct from expected_remaining::bigint then
    raise exception 'Payment balance changed' using errcode = '23514';
  end if;

  insert into public.membership_cash_payments (client_id, billing_month, amount_cents, paid_on, recorded_by)
  values (target_client, target_month, remaining::integer, local_date, auth.uid());
end;
$$;

revoke all on function public.mark_current_membership_paid(uuid,date,integer) from public, anon, authenticated;
grant execute on function public.mark_current_membership_paid(uuid,date,integer) to authenticated;

notify pgrst, 'reload schema';

commit;
