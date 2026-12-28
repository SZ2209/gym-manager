begin;

set local search_path = public, extensions;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'training_group_members' and column_name = 'attended'
  ) then
    raise exception 'Prvo primijenite migraciju 009 za dolaske na grupne treninge.';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'training_sessions' and column_name = 'attended'
  ) then
    raise exception 'Prvo primijenite migraciju 010 za dolaske na individualne treninge.';
  end if;
end;
$$;

alter table public.training_templates
  add column valid_from date not null default '-infinity',
  add column valid_until date not null default 'infinity',
  add column series_id uuid references public.training_templates(id),
  add column archived_from date,
  add constraint training_templates_validity check (valid_from <= valid_until),
  drop constraint training_templates_kind_check,
  add constraint training_templates_kind_check
    check (kind in ('male-group', 'female-group', 'mixed-group', 'individual')),
  add constraint training_templates_individual_capacity check (kind <> 'individual' or capacity = 1);

drop index public.training_templates_active_slot;
alter table public.training_templates
  add constraint training_templates_active_slot exclude using gist (
    weekday with =, kind with =, start_time with =,
    daterange(valid_from, valid_until, '[)') with &&
  ) where (is_active);

alter table public.training_sessions
  drop constraint training_sessions_origin,
  add constraint training_sessions_origin check (
    (kind = 'individual' and capacity = 1)
    or (template_id is not null and kind in ('male-group', 'female-group', 'mixed-group'))
  );

create or replace function public.check_training_session_origin()
returns trigger
language plpgsql security invoker
set search_path = ''
as $$
declare
  series_key uuid;
begin
  if tg_op = 'UPDATE' then
    if new.template_id is distinct from old.template_id
      or new.kind is distinct from old.kind
      or (new.template_id is not null and new.session_date is distinct from old.session_date) then
      raise exception 'Training session origin cannot change' using errcode = '23514';
    end if;
    if old.is_cancelled and not new.is_cancelled and exists (
      select 1 from public.training_templates
      where id = new.template_id and archived_from <= new.session_date
    ) then
      raise exception 'Training series is archived for this date' using errcode = '23514';
    end if;
  elsif new.template_id is not null then
    select coalesce(series_id, id) into series_key from public.training_templates
    where id = new.template_id and is_active and kind = new.kind
      and weekday = extract(isodow from new.session_date)
      and valid_from <= new.session_date and new.session_date < valid_until
    for share;
    if not found then
      raise exception 'Template is unavailable for this date' using errcode = '23514';
    end if;
    if exists (
      select 1 from public.training_sessions as s
      join public.training_templates as t on t.id = s.template_id
      where s.session_date = new.session_date and t.id <> new.template_id
        and coalesce(t.series_id, t.id) = series_key
    ) then
      raise exception 'A dated occurrence already exists for this series' using errcode = '23505';
    end if;
  end if;
  return new;
end;
$$;

create function public.require_training_staff(admin_only boolean default false)
returns void
language plpgsql security invoker
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.trainer_profiles
    where id = (select auth.uid()) and is_active
      and (role = 'admin' or (role = 'trainer' and not admin_only))
  ) then
    raise exception 'Training staff permission required' using errcode = '42501';
  end if;
end;
$$;

create function public.materialize_training_occurrence(
  target_template uuid, target_date date, individual boolean
)
returns uuid
language plpgsql security invoker
set search_path = ''
as $$
declare
  slot public.training_templates%rowtype;
  session_key uuid;
begin
  select * into slot from public.training_templates
  where id = target_template and is_active and weekday = extract(isodow from target_date)
    and valid_from <= target_date and target_date < valid_until
    and (kind = 'individual') = individual
  for share;
  if not found then
    raise exception 'Template is unavailable for this date' using errcode = '23514';
  end if;

  insert into public.training_sessions (template_id, session_date, kind, start_time, duration_minutes, capacity)
  values (slot.id, target_date, slot.kind, slot.start_time, slot.duration_minutes, slot.capacity)
  on conflict (template_id, session_date) do nothing
  returning id into session_key;

  if session_key is null then
    select id into session_key from public.training_sessions
    where template_id = target_template and session_date = target_date;
  end if;
  return session_key;
end;
$$;

create or replace function public.add_group_training_member(
  target_session uuid, target_template uuid, target_date date, target_client uuid
)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.require_training_staff();
  if target_session is null then
    target_session := public.materialize_training_occurrence(target_template, target_date, false);
  end if;

  perform 1 from public.training_sessions
  where id = target_session and template_id = target_template and session_date = target_date
    and kind <> 'individual' and not is_cancelled
  for share;
  if not found then
    raise exception 'Group session is unavailable' using errcode = '23514';
  end if;

  insert into public.training_group_members (session_id, client_id)
  values (target_session, target_client);
end;
$$;

-- Keep direct inserts subject to the same rules, including for administrators.
create or replace function public.check_group_training_member()
returns trigger
language plpgsql security invoker
set search_path = ''
as $$
declare
  session_kind text;
  client_gender text;
begin
  select kind into session_kind from public.training_sessions
  where id = new.session_id and template_id is not null and kind <> 'individual' and not is_cancelled
  for share;
  if not found then
    raise exception 'Group session is unavailable' using errcode = '23514';
  end if;

  select gender into client_gender from public.clients where id = new.client_id and is_active;
  if not found then
    raise exception 'Client is unavailable' using errcode = '23514';
  end if;
  if session_kind = 'male-group' and client_gender is distinct from 'male' then
    raise exception 'Male group requires a male client' using errcode = '23514';
  end if;
  if session_kind = 'female-group' and client_gender is distinct from 'female' then
    raise exception 'Female group requires a female client' using errcode = '23514';
  end if;
  return new;
end;
$$;

create function public.change_individual_training_member(
  target_session uuid, target_template uuid, target_date date, target_client uuid, operation text
)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.require_training_staff();

  if operation = 'add' then
    perform 1 from public.clients where id = target_client and is_active for share;
    if not found then
      raise exception 'Client is unavailable' using errcode = '23514';
    end if;
    if target_session is null then
      target_session := public.materialize_training_occurrence(target_template, target_date, true);
    end if;
    update public.training_sessions
    set client_id = target_client
    where id = target_session and kind = 'individual' and client_id is null and not is_cancelled
      and template_id is not distinct from target_template and session_date = target_date;
  elsif operation = 'remove' then
    update public.training_sessions set client_id = null
    where id = target_session and kind = 'individual' and client_id = target_client
      and template_id is not distinct from target_template and session_date = target_date;
  else
    raise exception 'Invalid member operation' using errcode = '22023';
  end if;
  return found;
end;
$$;

create function public.set_individual_training_attendance(
  target_session uuid, target_client uuid, present boolean
)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.require_training_staff();
  if present is null then
    raise exception 'Invalid attendance' using errcode = '22023';
  end if;
  update public.training_sessions set attended = present
  where id = target_session and kind = 'individual' and client_id = target_client;
  return found;
end;
$$;

grant delete, update (attended) on public.training_group_members to authenticated;

drop policy if exists "Active administrators can remove group members" on public.training_group_members;
create policy "Active staff can remove group members"
on public.training_group_members for delete to authenticated
using (exists (
  select 1 from public.trainer_profiles
  where id = (select auth.uid()) and is_active and role in ('admin', 'trainer')
));

drop policy if exists "Active administrators can update group attendance" on public.training_group_members;
create policy "Active staff can update group attendance"
on public.training_group_members for update to authenticated
using (exists (
  select 1 from public.trainer_profiles
  where id = (select auth.uid()) and is_active and role in ('admin', 'trainer')
));

create function public.change_training_template(
  target_template uuid, effective_date date, new_weekday smallint, new_kind text,
  new_start time, new_duration smallint, new_capacity smallint, confirm_bookings boolean
)
returns integer
language plpgsql security invoker
set search_path = ''
as $$
declare
  previous public.training_templates%rowtype;
  series_key uuid;
  bookings integer;
begin
  perform public.require_training_staff(true);
  if effective_date is null or not isfinite(effective_date)
    or effective_date < (now() at time zone 'Europe/Zagreb')::date then
    raise exception 'Invalid effective date' using errcode = '22023';
  end if;

  if target_template is not null then
    select * into previous from public.training_templates
    where id = target_template and is_active and valid_until = 'infinity'
    for update;
    if not found then
      raise exception 'Template is no longer active' using errcode = '23514';
    end if;

    series_key := coalesce(previous.series_id, previous.id);
    if new_kind is not null and effective_date < previous.valid_from then
      raise exception 'Invalid effective date' using errcode = '22023';
    end if;

    if new_kind is null then
      perform 1 from public.training_templates
      where id = series_key or series_id = series_key
      order by id for update;

      -- Lock dated occurrences before counting, so concurrent reservations cannot pass the warning.
      perform 1 from public.training_sessions as s
      join public.training_templates as t on t.id = s.template_id
      where (t.id = series_key or t.series_id = series_key) and s.session_date >= effective_date
      order by s.id for update of s;
      select count(*) into bookings
      from public.training_sessions as s
      join public.training_templates as t on t.id = s.template_id
      left join public.training_group_members as m on m.session_id = s.id
      where (t.id = series_key or t.series_id = series_key) and s.session_date >= effective_date
        and not s.is_cancelled and (s.client_id is not null or m.client_id is not null);
      if bookings > 0 and confirm_bookings is distinct from true then
        return bookings;
      end if;
      update public.training_sessions as s set is_cancelled = true
      from public.training_templates as t
      where s.template_id = t.id and (t.id = series_key or t.series_id = series_key)
        and s.session_date >= effective_date and not s.is_cancelled;
      update public.training_templates
      set valid_until = least(valid_until, greatest(valid_from, effective_date)), archived_from = effective_date
      where id = series_key or series_id = series_key;
    else
      update public.training_templates set valid_until = effective_date where id = target_template;
    end if;
  end if;

  if new_kind is not null then
    insert into public.training_templates (weekday, kind, start_time, duration_minutes, capacity, valid_from, series_id)
    values (new_weekday, new_kind, new_start, new_duration, new_capacity, effective_date, series_key);
  end if;
  return 0;
end;
$$;

revoke all on function public.require_training_staff(boolean),
  public.materialize_training_occurrence(uuid,date,boolean),
  public.change_individual_training_member(uuid,uuid,date,uuid,text),
  public.set_individual_training_attendance(uuid,uuid,boolean),
  public.change_training_template(uuid,date,smallint,text,time,smallint,smallint,boolean)
from public, anon, authenticated;

grant execute on function public.require_training_staff(boolean),
  public.change_individual_training_member(uuid,uuid,date,uuid,text),
  public.set_individual_training_attendance(uuid,uuid,boolean),
  public.change_training_template(uuid,date,smallint,text,time,smallint,smallint,boolean)
to authenticated;

commit;
