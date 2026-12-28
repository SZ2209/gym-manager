begin;

alter table public.clients add column enrolled_on date check (isfinite(enrolled_on));
alter table public.clients alter column enrolled_on set default ((now() at time zone 'Europe/Zagreb')::date);

alter table public.training_sessions add column attendance_confirmed_at timestamptz;
alter table public.membership_charges
  add column billed_trainings integer check (billed_trainings >= 0);

create or replace view public.membership_charge_balances with (security_invoker = true) as
select c.id, c.client_id, c.membership_id, c.billing_month, c.due_on, c.plan, c.amount_cents,
  c.confirmed_by, c.confirmed_at, p.paid_cents,
  greatest(c.amount_cents - p.paid_cents, 0) as balance_cents,
  greatest(p.paid_cents - c.amount_cents, 0) as credit_cents, c.billed_trainings
from public.membership_charges as c
cross join lateral (
  select coalesce(sum(p.amount_cents), 0) as paid_cents
  from public.membership_cash_payments as p
  where p.client_id = c.client_id and p.billing_month = c.billing_month and not exists (
    select 1 from public.membership_payment_voids where payment_id = p.id
  )
) as p;

create function public.save_client_with_enrollment(
  target_client uuid, new_client_id uuid, given_name text, family_name text,
  mobile text, client_notes text, active boolean, client_gender text, membership_plan text,
  regular boolean, group_templates uuid[], enrollment_date date
)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare
  saved_id uuid;
  current_date_local date := (now() at time zone 'Europe/Zagreb')::date;
begin
  if target_client is null and enrollment_date is null then
    raise exception 'Enrollment date required' using errcode = '22023';
  end if;
  saved_id := public.save_client_with_membership(
    target_client, new_client_id, given_name, family_name, mobile,
    client_notes, active, client_gender, null
  );
  if saved_id is null then return null; end if;

  update public.clients set enrolled_on = enrollment_date, is_regular = coalesce(regular, is_regular)
  where id = saved_id;
  if membership_plan is not null then
    perform public.set_client_membership(saved_id, membership_plan,
      case when not exists (select 1 from public.client_memberships where client_id = saved_id)
        then coalesce(enrollment_date, current_date_local) else current_date_local end,
      null, false, null);
  end if;
  if cardinality(group_templates) > 0 then
    perform public.save_regular_client_with_groups(saved_id, null, given_name, family_name, mobile,
      client_notes, active, client_gender, null, group_templates);
  end if;
  return saved_id;
end;
$$;

create function public.clear_group_attendance_confirmation()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.training_sessions set attendance_confirmed_at = null
  where id = case when tg_op = 'DELETE' then old.session_id else new.session_id end
    and attendance_confirmed_at is not null;
  return null;
end;
$$;

create trigger clear_group_attendance_confirmation
after insert or delete or update of attended on public.training_group_members
for each row execute function public.clear_group_attendance_confirmation();

create function public.confirm_group_attendance(target_session uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  perform public.require_training_staff();
  update public.training_sessions as s set attendance_confirmed_at = now()
  where s.id = target_session and s.kind <> 'individual' and not s.is_cancelled
    and s.session_date + s.start_time + make_interval(mins => s.duration_minutes) <= (now() at time zone 'Europe/Zagreb')
    and exists (select 1 from public.training_group_members where session_id = s.id);
  return found;
end;
$$;

create or replace function public.confirm_membership_month(target_month date)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  period_end date;
  week_start date;
  created_count integer;
  attendance_count integer;
  late_pending_count integer;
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

  if exists (
    select 1 from public.clients as c
    join lateral (
      select plan, is_free from public.client_memberships
      where client_id = c.id and effective_on <= period_end
      order by effective_on desc, revision desc limit 1
    ) as m on true
    where c.enrolled_on between target_month + 14 and period_end
      and m.plan in ('weekly_2','weekly_3','weekly_4') and not m.is_free
      and not exists (select 1 from public.membership_charges where client_id = c.id and billing_month = target_month)
  ) then
    week_start := date_trunc('week', target_month + 14)::date;
    while week_start <= period_end loop
      perform public.prepare_weekly_training_members(week_start);
      week_start := week_start + 7;
    end loop;
  end if;

  with pending as materialized (
    select m.*, c.enrolled_on, coalesce(c.enrolled_on >= target_month + 14, false) as late,
      p.amount_cents as standard_cents,
      (select amount_cents from public.membership_prices
       where plan = 'drop_in' and effective_on <= period_end
       order by effective_on desc, revision desc limit 1) as visit_cents
    from (
      select distinct on (client_id) *
      from public.client_memberships where effective_on <= period_end
      order by client_id, effective_on desc, revision desc
    ) as m
    join public.clients as c on c.id = m.client_id
    left join lateral (
      select amount_cents from public.membership_prices
      where plan = m.plan and effective_on <= period_end
      order by effective_on desc, revision desc limit 1
    ) as p on true
    where m.plan <> 'none' and (c.enrolled_on is null or c.enrolled_on <= period_end)
      and not exists (
        select 1 from public.membership_charges as c
        where c.client_id = m.client_id and c.billing_month = target_month
      )
  ), calculated as materialized (
    select p.*, visits.present, visits.pending, visits.total
    from pending as p
    left join lateral (
      select count(*) filter (where g.attended and s.attendance_confirmed_at is not null)::integer as present,
        count(*) filter (where s.attendance_confirmed_at is null)::integer as pending,
        count(*)::integer as total
      from public.training_group_members as g
      join public.training_sessions as s on s.id = g.session_id
      where p.late and not p.is_free and p.plan in ('weekly_2','weekly_3','weekly_4')
        and g.client_id = p.client_id and not s.is_cancelled and s.kind <> 'individual'
        and s.session_date between p.enrolled_on and period_end
    ) as visits on true
  ), inserted as (
    insert into public.membership_charges (client_id, membership_id, billing_month, due_on, plan, amount_cents, confirmed_by, billed_trainings)
    select client_id, id, target_month, period_end, plan,
      case when is_free then 0 when late then present * coalesce(visit_cents, 0)
        else coalesce(custom_cents, standard_cents) end,
      auth.uid(), case when late and not is_free then present end
    from calculated
    where is_free or (plan in ('weekly_2','weekly_3','weekly_4') and (
      (late and total > 0 and pending = 0 and (present = 0 or visit_cents is not null))
      or (not late and coalesce(custom_cents, standard_cents) is not null)
    ))
    on conflict (client_id, billing_month) do nothing
    returning id
  )
  select (select count(*) from inserted),
    count(*) filter (where not is_free and plan in ('individual','pair','trio','drop_in')),
    count(*) filter (where not is_free and plan in ('weekly_2','weekly_3','weekly_4') and late and (total = 0 or pending > 0)),
    count(*) filter (where not is_free and plan in ('weekly_2','weekly_3','weekly_4') and (
      (not late and custom_cents is null and standard_cents is null)
      or (late and pending = 0 and present > 0 and visit_cents is null)
    ))
  into created_count, attendance_count, late_pending_count, missing_price_count from calculated;

  return jsonb_build_object('created', created_count, 'attendance', attendance_count,
    'latePending', late_pending_count, 'missingPrice', missing_price_count);
end;
$$;

revoke all on function public.save_client_with_enrollment(uuid,uuid,text,text,text,text,boolean,text,text,boolean,uuid[],date),
  public.clear_group_attendance_confirmation(), public.confirm_group_attendance(uuid) from public, anon, authenticated;
grant execute on function public.save_client_with_enrollment(uuid,uuid,text,text,text,text,boolean,text,text,boolean,uuid[],date),
  public.confirm_group_attendance(uuid) to authenticated;

commit;
