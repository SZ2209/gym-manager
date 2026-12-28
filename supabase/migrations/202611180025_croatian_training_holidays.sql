begin;

-- Croatian national holidays under Article 1, NN 110/2019.
create function public.croatian_public_holiday(day date)
returns text language plpgsql immutable strict set search_path = ''
as $$
declare
  y integer;
  century integer;
  year_in_century integer;
  moon integer;
  week_day integer;
  correction integer;
  easter_code integer;
  easter date;
begin
  if not isfinite(day) or day < date '2020-01-01' then return null; end if;

  case extract(month from day)::integer * 100 + extract(day from day)::integer
    when 101 then return 'Nova godina';
    when 106 then return 'Sveta tri kralja';
    when 501 then return 'Praznik rada';
    when 530 then return 'Dan državnosti';
    when 622 then return 'Dan antifašističke borbe';
    when 805 then return 'Dan pobjede i domovinske zahvalnosti';
    when 815 then return 'Velika Gospa';
    when 1101 then return 'Svi sveti';
    when 1118 then return 'Dan sjećanja na žrtve Domovinskog rata';
    when 1225 then return 'Božić';
    when 1226 then return 'Sveti Stjepan';
    else null;
  end case;

  -- Gregorian computus, with Easter Monday and Corpus Christi offsets.
  y := extract(year from day)::integer;
  century := y / 100;
  year_in_century := y % 100;
  moon := (19 * (y % 19) + century - century / 4 - (century - (century + 8) / 25 + 1) / 3 + 15) % 30;
  week_day := (32 + 2 * (century % 4) + 2 * (year_in_century / 4) - moon - (year_in_century % 4)) % 7;
  correction := ((y % 19) + 11 * moon + 22 * week_day) / 451;
  easter_code := moon + week_day - 7 * correction + 114;
  easter := make_date(y, easter_code / 31, easter_code % 31 + 1);
  if day = easter then return 'Uskrs'; end if;
  if day = easter + 1 then return 'Uskrsni ponedjeljak'; end if;
  if day = easter + 60 then return 'Tijelovo'; end if;
  return null;
end;
$$;

create function public.croatian_public_holidays(first_day date, last_day date)
returns table (holiday_date date, name text)
language plpgsql immutable set search_path = ''
as $$
begin
  if first_day is null or last_day is null or not isfinite(first_day) or not isfinite(last_day) then
    return;
  end if;
  if last_day - first_day not between 0 and 370 then
    raise exception 'Invalid holiday calendar range' using errcode = '22023';
  end if;
  return query
  select first_day + offset_day, public.croatian_public_holiday(first_day + offset_day)
  from generate_series(0, last_day - first_day) as offset_day
  where public.croatian_public_holiday(first_day + offset_day) is not null;
end;
$$;

create function public.block_holiday_training()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.session_date is not distinct from old.session_date
    and (new.client_id is null or new.client_id is not distinct from old.client_id) then return new; end if;
  if public.croatian_public_holiday(new.session_date) is not null then
    raise exception 'Training is unavailable on a public holiday' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger block_holiday_training
before insert or update of session_date, client_id on public.training_sessions
for each row execute function public.block_holiday_training();

create function public.block_holiday_group_booking()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from public.training_sessions
    where id = new.session_id and public.croatian_public_holiday(session_date) is not null
  ) then
    raise exception 'Training is unavailable on a public holiday' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger block_holiday_group_booking
before insert on public.training_group_members
for each row execute function public.block_holiday_group_booking();

revoke all on function public.croatian_public_holiday(date), public.croatian_public_holidays(date,date),
  public.block_holiday_training(), public.block_holiday_group_booking() from public, anon, authenticated;
grant execute on function public.croatian_public_holiday(date), public.croatian_public_holidays(date,date) to authenticated;

create or replace function public.prepare_weekly_training_members(target_monday date)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  occurrence record;
  enrollment record;
  session_key uuid;
  session_row public.training_sessions%rowtype;
begin
  perform public.require_training_staff();
  if target_monday is null or not isfinite(target_monday) or extract(isodow from target_monday) <> 1 then
    raise exception 'Expected a Monday' using errcode = '22023';
  end if;

  perform 1 from public.training_templates as root
  where exists (
    select 1 from public.training_weekly_members as w
    where w.series_id = root.id and w.starts_on <= target_monday + 6
      and (w.ends_on is null or w.ends_on > target_monday)
  )
  order by root.id for share of root;

  for occurrence in
    select t.*, target_monday + (t.weekday - 1) as occurrence_date
    from public.training_templates as t
    where t.is_active and public.croatian_public_holiday(target_monday + (t.weekday - 1)) is null
      and t.valid_from <= target_monday + (t.weekday - 1)
      and t.valid_until > target_monday + (t.weekday - 1)
      and exists (
        select 1 from public.training_weekly_members as w
        where w.series_id = coalesce(t.series_id, t.id)
          and w.starts_on <= target_monday + (t.weekday - 1)
          and (w.ends_on is null or w.ends_on > target_monday + (t.weekday - 1))
      )
    order by t.id for share of t
  loop
    select s.* into session_row
    from public.training_sessions as s
    join public.training_templates as t on t.id = s.template_id
    where coalesce(t.series_id, t.id) = coalesce(occurrence.series_id, occurrence.id)
      and s.session_date = occurrence.occurrence_date
    order by (s.template_id = occurrence.id) desc, s.id
    limit 1 for update of s;

    if not found then
      session_key := public.materialize_training_occurrence(
        occurrence.id, occurrence.occurrence_date, occurrence.kind = 'individual'
      );
      select * into strict session_row from public.training_sessions where id = session_key for update;
    end if;
    if session_row.is_cancelled then
      continue;
    end if;

    for enrollment in
      select w.id, w.client_id
      from public.training_weekly_members as w
      join public.clients as c on c.id = w.client_id
      where w.series_id = coalesce(occurrence.series_id, occurrence.id)
        and w.starts_on <= occurrence.occurrence_date and (w.ends_on is null or w.ends_on > occurrence.occurrence_date)
        and not (w.id = any(session_row.applied_weekly_members))
        and c.is_active
        and (session_row.kind <> 'male-group' or c.gender = 'male')
        and (session_row.kind <> 'female-group' or c.gender = 'female')
      order by w.starts_on, w.id
    loop
      if session_row.kind = 'individual' then
        update public.training_sessions
        set client_id = enrollment.client_id, weekly_member_id = enrollment.id
        where id = session_row.id and client_id is null;
      else
        insert into public.training_group_members (session_id, client_id, weekly_member_id)
        values (session_row.id, enrollment.client_id, enrollment.id) on conflict do nothing;
      end if;
      update public.training_sessions
      set applied_weekly_members = array_append(applied_weekly_members, enrollment.id)
      where id = session_row.id;
    end loop;
  end loop;
end;
$$;

create or replace function public.portal_slots(member_id uuid, target_week date)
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
  ) as pending
  where public.croatian_public_holiday(s.slot_date) is null;
$$;

commit;
