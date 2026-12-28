begin;

create table public.training_weekly_members (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.training_templates(id),
  client_id uuid not null references public.clients(id) on delete cascade,
  starts_on date not null,
  ends_on date,
  check (ends_on is null or ends_on > starts_on)
);

create unique index training_weekly_members_open_slot
  on public.training_weekly_members (series_id, client_id) where ends_on is null;

create index training_weekly_members_series_dates on public.training_weekly_members (series_id, starts_on);

alter table public.training_weekly_members enable row level security;
revoke all on public.training_weekly_members from public, anon, authenticated;
grant select on public.training_weekly_members to authenticated;

create policy "Active staff can read weekly training members"
on public.training_weekly_members for select to authenticated
using (exists (
  select 1 from public.trainer_profiles
  where id = (select auth.uid()) and is_active and role in ('admin', 'trainer')
));

-- A processed rule remains recorded when its member is removed from just this date.
alter table public.training_sessions
  add column applied_weekly_members uuid[] not null default array[]::uuid[],
  add column weekly_member_id uuid;

alter table public.training_group_members add column weekly_member_id uuid;

create function public.clear_individual_weekly_member_source()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.weekly_member_id is not distinct from old.weekly_member_id then
    new.weekly_member_id := null;
  end if;
  return new;
end;
$$;

create trigger clear_individual_weekly_member_source
before update of client_id on public.training_sessions
for each row when (old.client_id is distinct from new.client_id)
execute function public.clear_individual_weekly_member_source();

create function public.prepare_weekly_training_members(target_monday date)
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
    where t.is_active and t.valid_from <= target_monday + (t.weekday - 1)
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

create function public.set_weekly_training_member(
  target_template uuid, target_date date, target_client uuid, enabled boolean
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  slot public.training_templates%rowtype;
  series_key uuid;
  gender_value text;
  stopped_rule uuid;
begin
  perform public.require_training_staff(true);
  if target_date is null or not isfinite(target_date) or target_date < (now() at time zone 'Europe/Zagreb')::date
    or enabled is null then
    raise exception 'Invalid weekly enrollment date' using errcode = '22023';
  end if;
  select * into slot from public.training_templates where id = target_template and is_active
    and weekday = extract(isodow from target_date) and valid_from <= target_date and target_date < valid_until;
  if not found then
    raise exception 'Template is unavailable for this date' using errcode = '23514';
  end if;

  series_key := coalesce(slot.series_id, slot.id);
  perform 1 from public.training_templates where id = series_key for update;
  perform 1 from public.training_templates where id = slot.id and target_date < valid_until for share;
  if not found then
    raise exception 'Template is unavailable for this date' using errcode = '23514';
  end if;

  if not enabled then
    update public.training_weekly_members set ends_on = target_date + 1
    where series_id = series_key and client_id = target_client and ends_on is null and starts_on <= target_date
    returning id into stopped_rule;

    if stopped_rule is not null then
      update public.training_sessions set client_id = null, weekly_member_id = null
      where weekly_member_id = stopped_rule and session_date > target_date and attended;

      delete from public.training_group_members as m
      using public.training_sessions as s
      where m.session_id = s.id and m.weekly_member_id = stopped_rule
        and s.session_date > target_date and m.attended;
    end if;
    return;
  end if;

  select gender into gender_value from public.clients where id = target_client and is_active;
  if not found then
    raise exception 'Client is unavailable' using errcode = '23514';
  end if;
  if (slot.kind = 'male-group' and gender_value is distinct from 'male')
    or (slot.kind = 'female-group' and gender_value is distinct from 'female') then
    raise exception 'Client is ineligible for this group' using errcode = '23514';
  end if;
  if slot.kind = 'individual' and (
    exists (
      select 1 from public.training_weekly_members
      where series_id = series_key and client_id <> target_client and (ends_on is null or ends_on > target_date)
    ) or exists (
      select 1 from public.training_sessions as s
      join public.training_templates as t on t.id = s.template_id
      where coalesce(t.series_id, t.id) = series_key and s.session_date = target_date
        and s.client_id <> target_client and not s.is_cancelled
    )
  ) then
    raise exception 'Individual series is already booked' using errcode = '23514';
  end if;

  if exists (
    select 1 from public.training_weekly_members
    where series_id = series_key and client_id = target_client and ends_on > target_date
  ) then
    raise exception 'Weekly enrollment already covers this date' using errcode = '23514';
  end if;

  insert into public.training_weekly_members (series_id, client_id, starts_on)
  values (series_key, target_client, target_date)
  on conflict (series_id, client_id) where ends_on is null
  do update set starts_on = least(training_weekly_members.starts_on, excluded.starts_on);
end;
$$;

create function public.archive_training_template_with_weekly_members(
  target_template uuid, effective_date date, confirmed boolean
)
returns jsonb
language plpgsql security invoker
set search_path = ''
as $$
declare
  series_key uuid;
  weekly_count integer;
  booking_count integer;
begin
  perform public.require_training_staff(true);
  select coalesce(series_id, id) into series_key
  from public.training_templates where id = target_template and is_active and valid_until = 'infinity';
  perform 1 from public.training_templates where id = series_key for update;

  select count(*) into weekly_count
  from public.training_weekly_members
  where series_id = series_key and (ends_on is null or ends_on > effective_date);
  if weekly_count > 0 and confirmed is distinct from true then
    return jsonb_build_object('weekly', weekly_count, 'bookings', 0);
  end if;

  booking_count := public.change_training_template(
    target_template, effective_date, null, null, null, null, null, confirmed
  );
  return jsonb_build_object('weekly', 0, 'bookings', booking_count);
end;
$$;

revoke all on function public.prepare_weekly_training_members(date),
  public.archive_training_template_with_weekly_members(uuid,date,boolean),
  public.set_weekly_training_member(uuid,date,uuid,boolean) from public, anon, authenticated;
grant execute on function public.prepare_weekly_training_members(date),
  public.archive_training_template_with_weekly_members(uuid,date,boolean),
  public.set_weekly_training_member(uuid,date,uuid,boolean) to authenticated;

commit;
