begin;

create table public.trainer_shift_rotation (
  singleton boolean primary key default true check (singleton),
  first_friday date not null check (isfinite(first_friday) and extract(isodow from first_friday) = 5),
  domagoj_id uuid not null references public.trainer_profiles(id) on delete restrict,
  filip_id uuid not null references public.trainer_profiles(id) on delete restrict,
  luka_id uuid not null references public.trainer_profiles(id) on delete restrict,
  check (domagoj_id <> filip_id and domagoj_id <> luka_id and filip_id <> luka_id)
);

create table public.trainer_shift_exceptions (
  shift_date date not null check (isfinite(shift_date)),
  slot text not null check (slot in ('morning', 'afternoon')),
  replacement_id uuid unique references public.trainer_shifts(id) on delete set null,
  primary key (shift_date, slot)
);

alter table public.trainer_shift_rotation enable row level security;
alter table public.trainer_shift_exceptions enable row level security;
revoke all on public.trainer_shift_rotation, public.trainer_shift_exceptions from public, anon, authenticated;
grant select on public.trainer_shift_rotation, public.trainer_shift_exceptions to authenticated;
grant insert, update on public.trainer_shift_rotation to authenticated;
grant insert on public.trainer_shift_exceptions to authenticated;

create policy "Staff read trainer rotation" on public.trainer_shift_rotation for select to authenticated
using (exists (select 1 from public.trainer_profiles where id = (select auth.uid()) and is_active and role in ('admin', 'trainer')));
create policy "Staff read shift exceptions" on public.trainer_shift_exceptions for select to authenticated
using (exists (select 1 from public.trainer_profiles where id = (select auth.uid()) and is_active and role in ('admin', 'trainer')));
create policy "Admins manage trainer rotation" on public.trainer_shift_rotation for all to authenticated
using (exists (select 1 from public.trainer_profiles where id = (select auth.uid()) and is_active and role = 'admin'))
with check (exists (select 1 from public.trainer_profiles where id = (select auth.uid()) and is_active and role = 'admin'));
create policy "Admins create shift exceptions" on public.trainer_shift_exceptions for insert to authenticated
with check (exists (select 1 from public.trainer_profiles where id = (select auth.uid()) and is_active and role = 'admin'));

-- Enable automatically when each named trainer resolves uniquely.
with people as (
  select lower(split_part(trim(full_name), ' ', 1)) as name, min(id::text)::uuid as id
  from public.trainer_profiles
  where is_active and role in ('admin', 'trainer')
  group by 1 having count(*) = 1
), first_week as (
  select date_trunc('week', now() at time zone 'Europe/Zagreb')::date + 4 as friday
)
insert into public.trainer_shift_rotation (first_friday, domagoj_id, filip_id, luka_id)
select friday, d.id, f.id, l.id
from first_week cross join people as d cross join people as f cross join people as l
where d.name = 'domagoj' and f.name = 'filip' and l.name = 'luka';

create function public.effective_trainer_shifts(first_day date, last_day date)
returns table (id uuid, trainer_id uuid, shift_date date, start_time time, end_time time, recurring_slot text)
language sql stable security invoker
set search_path = ''
as $$
  with generated as (
    select day.value as shift_date, rule.slot,
      case when rule.slot = 'morning' then time '07:00' else time '15:30' end as start_time,
      case when rule.slot = 'morning' then time '13:00' else time '21:30' end as end_time,
      case
        when rule.person = 'domagoj' then config.domagoj_id
        when rule.person = 'filip' then config.filip_id
        when rule.person = 'luka' then config.luka_id
        when (mod((day.value - config.first_friday) / 7, 2) = 0) = (rule.slot = 'morning') then config.domagoj_id
        else config.luka_id
      end as trainer_id
    from public.trainer_shift_rotation as config
    cross join lateral (
      select first_day + n as value from generate_series(0, least(last_day - first_day, 6)) as n
    ) as day
    join (values
      (1, 'morning', 'domagoj'), (1, 'afternoon', 'luka'),
      (2, 'morning', 'filip'),   (2, 'afternoon', 'luka'),
      (3, 'morning', 'luka'),    (3, 'afternoon', 'filip'),
      (4, 'morning', 'luka'),    (4, 'afternoon', 'filip'),
      (5, 'morning', 'rotation'), (5, 'afternoon', 'rotation'),
      (6, 'morning', 'domagoj')
    ) as rule(weekday, slot, person) on rule.weekday = extract(isodow from day.value)
    where day.value >= config.first_friday - 4
  )
  select s.id, s.trainer_id, s.shift_date, s.start_time, s.end_time, null::text
  from public.trainer_shifts as s where s.shift_date between first_day and last_day
  union all
  select md5('trainer-rotation:' || g.shift_date || ':' || g.slot)::uuid,
    g.trainer_id, g.shift_date, g.start_time, g.end_time, g.slot
  from generated as g
  where not exists (
    select 1 from public.trainer_shift_exceptions as e where e.shift_date = g.shift_date and e.slot = g.slot
  ) and not exists (
    select 1 from public.trainer_shifts as s where s.shift_date = g.shift_date and (
      (s.trainer_id = g.trainer_id and s.start_time < g.end_time and g.start_time < s.end_time)
      or (s.start_time = g.start_time and s.end_time = g.end_time)
    )
  );
$$;

create function public.replace_recurring_trainer_shift(
  original_day date, original_slot text, new_trainer uuid, new_day date, new_start time, new_end time
)
returns void
language plpgsql security invoker
set search_path = ''
as $$
declare
  replacement uuid;
begin
  perform public.require_training_staff(true);
  perform pg_advisory_xact_lock(hashtextextended(original_day::text || ':' || original_slot, 0));
  if not exists (
    select 1 from public.effective_trainer_shifts(original_day, original_day)
    where recurring_slot = original_slot
  ) then
    raise exception 'Recurring shift is no longer available' using errcode = '22023';
  end if;
  if new_trainer is not null then
    if not exists (select 1 from public.schedule_trainers() where id = new_trainer) then
      raise exception 'Trainer is unavailable' using errcode = '23503';
    end if;
    if exists (
      select 1 from public.effective_trainer_shifts(new_day, new_day) as s
      where s.trainer_id = new_trainer and s.start_time < new_end and new_start < s.end_time
        and (s.shift_date, s.recurring_slot) is distinct from (original_day, original_slot)
    ) then
      raise exception 'Trainer has an overlapping shift' using errcode = '23P01';
    end if;
    insert into public.trainer_shifts (trainer_id, shift_date, start_time, end_time)
    values (new_trainer, new_day, new_start, new_end) returning id into replacement;
  end if;
  insert into public.trainer_shift_exceptions (shift_date, slot, replacement_id)
  values (original_day, original_slot, replacement);
end;
$$;

revoke all on function public.effective_trainer_shifts(date,date),
  public.replace_recurring_trainer_shift(date,text,uuid,date,time,time) from public, anon, authenticated;
grant execute on function public.effective_trainer_shifts(date,date),
  public.replace_recurring_trainer_shift(date,text,uuid,date,time,time) to authenticated;

commit;
