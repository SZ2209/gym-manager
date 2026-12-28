begin;

lock table public.training_templates in share row exclusive mode;

do $$
declare
  slot record;
  first_monday date := date_trunc('week', now() at time zone 'Europe/Zagreb')::date;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'training_templates' and column_name = 'valid_until'
  ) then
    raise exception 'Prvo uspješno primijenite migraciju 011 za stalni raspored.';
  end if;

  for slot in
    select day.weekday, schedule.start_time::time, schedule.kind
    from (values (1), (3), (5)) as day(weekday)
    cross join (values
      ('07:00', 'male-group'), ('08:00', 'female-group'), ('09:00', 'female-group'),
      ('10:00', 'mixed-group'), ('15:30', 'female-group'), ('16:30', 'female-group'),
      ('17:30', 'female-group'), ('18:30', 'male-group'), ('19:30', 'female-group'),
      ('20:30', 'male-group')
    ) as schedule(start_time, kind)
    union all
    select day.weekday, schedule.start_time::time, schedule.kind
    from (values (2), (4)) as day(weekday)
    cross join (values
      ('07:00', 'mixed-group'), ('08:00', 'female-group'), ('09:00', 'female-group'),
      ('10:00', 'mixed-group'), ('15:30', 'female-group'), ('16:30', 'female-group'),
      ('17:30', 'male-group'), ('18:30', 'individual'), ('19:30', 'female-group'),
      ('20:30', 'male-group')
    ) as schedule(start_time, kind)
    union all
    select 6, start_time::time, kind
    from (values ('08:00', 'mixed-group'), ('09:00', 'female-group')) as schedule(start_time, kind)
  loop
    if exists (
      select 1 from public.training_templates
      where weekday = slot.weekday and is_active
        and valid_until > first_monday and valid_from < valid_until
        and (start_time, kind) <> (slot.start_time, slot.kind)
        and extract(epoch from start_time) < extract(epoch from slot.start_time) + 3600
        and extract(epoch from slot.start_time) < extract(epoch from start_time) + duration_minutes * 60
    ) then
      raise warning 'Sukob stalnog rasporeda: ISO dan %, vrijeme %, željena vrsta %. Postojeći predlošci su sačuvani.',
        slot.weekday, slot.start_time, slot.kind;
      continue;
    end if;

    -- Reuse an identical template, including previously retired matches on a rerun.
    if exists (
      select 1 from public.training_templates
      where weekday = slot.weekday and start_time = slot.start_time and kind = slot.kind and is_active
    ) then
      continue;
    end if;

    insert into public.training_templates (id, weekday, kind, start_time, duration_minutes, capacity, valid_from)
    values (
      md5('fit-studio-dv-fixed-v1:' || slot.weekday || ':' || slot.start_time)::uuid,
      slot.weekday, slot.kind, slot.start_time, 60,
      case when slot.kind = 'individual' then 1 else 6 end, first_monday
    )
    on conflict (id) do nothing;
  end loop;
end;
$$;

commit;
