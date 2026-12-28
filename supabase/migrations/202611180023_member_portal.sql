begin;

create table public.client_portal_accounts (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  client_id uuid not null unique references public.clients(id) on delete cascade,
  email text not null,
  must_change_password boolean not null default true,
  created_by uuid not null references public.trainer_profiles(id),
  created_at timestamptz not null default now()
);

alter table public.client_portal_accounts enable row level security;
revoke all on public.client_portal_accounts from public, anon, authenticated;
grant select, insert, update on public.client_portal_accounts to service_role;

create function public.member_portal_access()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('mustChangePassword', a.must_change_password)
  from public.client_portal_accounts as a
  join public.clients as c on c.id = a.client_id
  where a.auth_user_id = auth.uid() and c.is_active;
$$;

create function public.portal_client_id()
returns uuid language sql stable security definer set search_path = ''
as $$
  select c.id from public.client_portal_accounts as a
  join public.clients as c on c.id = a.client_id
  where a.auth_user_id = auth.uid() and c.is_active and not a.must_change_password;
$$;

create function public.portal_slots(member_id uuid, target_week date)
returns table (
  session_id uuid, template_id uuid, slot_date date, kind text, start_time time,
  duration_minutes smallint, capacity smallint, booked integer, mine boolean,
  eligible boolean, weekly_limit integer
)
language sql stable security invoker set search_path = ''
as $$
  with templates as (
    select t.*, target_week + (t.weekday - 1) as slot_date
    from public.training_templates as t where t.is_active
  ), dated as (
    select s.*, coalesce(t.series_id, t.id) as series_key
    from public.training_sessions as s
    left join public.training_templates as t on t.id = s.template_id
    where s.session_date between target_week and target_week + 6
      and (t.archived_from is null or s.session_date < t.archived_from)
  ), slots as (
    select s.id as session_id, s.template_id, s.session_date as slot_date, s.kind, s.start_time,
      s.duration_minutes, s.capacity, s.client_id, s.applied_weekly_members, s.series_key
    from dated as s where not s.is_cancelled
    union all
    select null, t.id, t.slot_date, t.kind, t.start_time, t.duration_minutes, t.capacity,
      null, array[]::uuid[], coalesce(t.series_id, t.id)
    from templates as t where t.slot_date >= t.valid_from and t.slot_date < t.valid_until
      and not exists (
        select 1 from dated as s where s.series_key = coalesce(t.series_id, t.id) and s.session_date = t.slot_date
      )
  )
  select s.session_id, s.template_id, s.slot_date, s.kind, s.start_time, s.duration_minutes, s.capacity,
    case when s.kind = 'individual' then least(1, (s.client_id is not null)::integer + pending.total)
      else booked_group.total + pending.total end,
    coalesce(s.client_id = member_id, false) or booked_group.mine
      or (pending.mine and (s.kind <> 'individual' or s.client_id is null)),
    coalesce(
      case
        when s.kind = 'individual' then m.plan = 'individual'
        else m.plan in ('weekly_2','weekly_3','weekly_4','drop_in')
          and (s.kind <> 'male-group' or c.gender = 'male')
          and (s.kind <> 'female-group' or c.gender = 'female')
      end, false
    ) and (c.enrolled_on is null or s.slot_date >= c.enrolled_on),
    case m.plan when 'weekly_2' then 2 when 'weekly_3' then 3 when 'weekly_4' then 4 end
  from slots as s
  join public.clients as c on c.id = member_id and c.is_active
  left join lateral (
    select plan from public.client_memberships
    where client_id = member_id and effective_on <= s.slot_date
    order by effective_on desc, revision desc limit 1
  ) as m on true
  cross join lateral (
    select count(*)::integer as total, coalesce(bool_or(g.client_id = member_id), false) as mine
    from public.training_group_members as g where g.session_id = s.session_id
  ) as booked_group
  cross join lateral (
    select count(distinct w.client_id)::integer as total, coalesce(bool_or(w.client_id = member_id), false) as mine
    from (
      select w.client_id from public.training_weekly_members as w
      join public.clients as wc on wc.id = w.client_id and wc.is_active
      where w.series_id = s.series_key and w.starts_on <= s.slot_date
        and (w.ends_on is null or w.ends_on > s.slot_date) and not (w.id = any(s.applied_weekly_members))
        and (s.kind <> 'male-group' or wc.gender = 'male')
        and (s.kind <> 'female-group' or wc.gender = 'female')
        and not exists (
          select 1 from public.training_group_members as g
          where g.session_id = s.session_id and g.client_id = w.client_id
        )
      order by w.starts_on, w.id
      limit case when s.kind = 'individual' then 1 end
    ) as w
  ) as pending;
$$;

create function public.member_portal_week(target_week date)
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
    select jsonb_build_object(
      'profile', jsonb_build_object('name', concat_ws(' ', c.first_name, c.last_name), 'enrolledOn', c.enrolled_on,
        'plan', (select nullif(plan, 'none') from public.client_memberships
          where client_id = member_id and effective_on <= (now() at time zone 'Europe/Zagreb')::date
          order by effective_on desc, revision desc limit 1)),
      'sessions', (
        select coalesce(jsonb_agg(to_jsonb(s) order by s.slot_date, s.start_time, s.kind), '[]'::jsonb)
        from public.portal_slots(member_id, target_week) as s where s.eligible or s.mine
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

create function public.book_member_portal_slot(target_session uuid, target_template uuid, target_date date)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  member_id uuid := public.portal_client_id();
  target_week date;
  slot record;
  session_key uuid;
begin
  if member_id is null then raise exception 'Member access required' using errcode = '42501'; end if;
  if target_date is null or not isfinite(target_date) then
    raise exception 'Slot is unavailable' using errcode = '23514';
  end if;
  target_week := date_trunc('week', target_date)::date;

  perform pg_advisory_xact_lock(hashtextextended('portal-booking:' || member_id::text, 0));

  select * into slot from public.portal_slots(member_id, target_week) as s
  where s.slot_date = target_date and (
    (target_session is not null and s.session_id = target_session)
    or (target_session is null and target_template is not null and s.template_id = target_template)
  );
  if not found or not slot.eligible or slot.mine or slot.slot_date + slot.start_time <= (now() at time zone 'Europe/Zagreb') then
    raise exception 'Slot is unavailable' using errcode = '23514';
  end if;

  session_key := coalesce(slot.session_id, public.materialize_training_occurrence(
    slot.template_id, target_date, slot.kind = 'individual'
  ));
  perform 1 from public.training_sessions where id = session_key for update;
  if not found then raise exception 'Slot is unavailable' using errcode = '23514'; end if;

  select * into slot from public.portal_slots(member_id, target_week) as s where s.session_id = session_key;
  if not found or not slot.eligible or slot.mine or slot.slot_date + slot.start_time <= (now() at time zone 'Europe/Zagreb') then
    raise exception 'Slot is unavailable' using errcode = '23514';
  end if;
  if slot.booked >= slot.capacity then raise exception 'Slot is full' using errcode = '23514'; end if;
  if slot.weekly_limit is not null and (
    select count(*) from public.portal_slots(member_id, target_week) as s where s.mine and s.kind <> 'individual'
  ) >= slot.weekly_limit then
    raise exception 'Weekly membership limit reached' using errcode = '23514';
  end if;

  if slot.kind = 'individual' then
    update public.training_sessions set client_id = member_id where id = session_key and client_id is null;
  else
    insert into public.training_group_members (session_id, client_id) values (session_key, member_id);
  end if;
end;
$$;

revoke all on function public.member_portal_access(), public.portal_client_id(),
  public.portal_slots(uuid,date), public.member_portal_week(date),
  public.book_member_portal_slot(uuid,uuid,date) from public, anon, authenticated;
grant execute on function public.member_portal_access(), public.member_portal_week(date),
  public.book_member_portal_slot(uuid,uuid,date) to authenticated;

commit;
