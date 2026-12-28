begin;

create or replace function public.member_portal_week(target_week date)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  member_id uuid := public.portal_client_id();
begin
  if member_id is null then raise exception 'Member access required' using errcode = '42501'; end if;
  if target_week is null or not isfinite(target_week) or extract(isodow from target_week) <> 1 then
    raise exception 'Expected a Monday' using errcode = '22023';
  end if;
  return (
    with coverage as (
      select shift.trainer_id, shift.shift_date,
        range_agg(tsrange(shift.shift_date + shift.start_time, shift.shift_date + shift.end_time, '[)')) as hours
      from public.effective_trainer_shifts(target_week, target_week + 6) as shift
      group by shift.trainer_id, shift.shift_date
    )
    select jsonb_build_object(
      'profile', jsonb_build_object('name', concat_ws(' ', c.first_name, c.last_name), 'enrolledOn', c.enrolled_on,
        'plan', (select nullif(plan, 'none') from public.client_memberships
          where client_id = member_id and effective_on <= (now() at time zone 'Europe/Zagreb')::date
          order by effective_on desc, revision desc limit 1)),
      'sessions', (
        select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object('trainer_names', names.items)
          order by s.slot_date, s.start_time, s.kind), '[]'::jsonb)
        from public.portal_slots(member_id, target_week) as s
        left join public.training_sessions as saved on saved.id = s.session_id
        cross join lateral (
          select coalesce(jsonb_agg(p.full_name order by p.full_name, p.id), '[]'::jsonb) as items
          from public.trainer_profiles as p
          where (saved.trainer_id is not null and p.id = saved.trainer_id)
            or (saved.trainer_id is null and exists (
              select 1 from coverage as c
              where c.trainer_id = p.id and c.shift_date = s.slot_date
                and c.hours @> tsrange(s.slot_date + s.start_time,
                  s.slot_date + s.start_time + make_interval(mins => s.duration_minutes), '[)')
            ))
        ) as names
        where s.eligible or s.mine
      ),
      'payments', (
        select coalesce(jsonb_agg(jsonb_build_object('month', p.billing_month, 'date', p.paid_on,
          'amount', p.amount_cents, 'id', p.id) order by p.paid_on desc, p.id), '[]'::jsonb)
        from public.membership_cash_payments as p where p.client_id = member_id
          and not exists (select 1 from public.membership_payment_voids where payment_id = p.id)
      ),
      'charges', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'month', b.billing_month, 'amount', b.amount_cents, 'paid', b.paid_cents,
          'balance', b.balance_cents) order by b.billing_month desc), '[]'::jsonb)
        from public.membership_charge_balances as b where b.client_id = member_id
      )
    ) from public.clients as c where c.id = member_id
  );
end;
$$;

commit;
