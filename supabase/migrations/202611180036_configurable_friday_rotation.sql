begin;

alter table public.trainer_shift_rotation
  add column friday_rotation_start date check (
    isfinite(friday_rotation_start) and extract(isodow from friday_rotation_start) = 5
  ),
  add column friday_first_morning text not null default 'domagoj'
    check (friday_first_morning in ('domagoj', 'luka'));

create or replace function public.effective_trainer_shifts(first_day date, last_day date)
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
        when day.value >= config.friday_rotation_start then
          case when (mod((day.value - config.friday_rotation_start) / 7, 2) = 0) =
            ((rule.slot = 'morning') = (config.friday_first_morning = 'domagoj'))
            then config.domagoj_id else config.luka_id end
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
      or (rule.person = 'rotation' and day.value >= config.friday_rotation_start)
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

notify pgrst, 'reload schema';

commit;
