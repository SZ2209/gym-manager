begin;

create extension if not exists btree_gist with schema extensions;
set local search_path = public, extensions;

create table public.trainer_shifts (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.trainer_profiles(id),
  shift_date date not null,
  start_time time without time zone not null,
  end_time time without time zone not null,
  created_at timestamptz not null default now(),
  constraint trainer_shifts_valid_time check (end_time > start_time),
  constraint trainer_shifts_no_overlap exclude using gist (
    trainer_id with =,
    tsrange(shift_date + start_time, shift_date + end_time, '[)') with &&
  )
);

create index trainer_shifts_date_idx on public.trainer_shifts (shift_date);

alter table public.trainer_shifts enable row level security;
revoke all on public.trainer_shifts from public, anon, authenticated;
grant select, insert, update, delete on public.trainer_shifts to authenticated;

create policy "Active staff can read shifts"
on public.trainer_shifts for select to authenticated
using (exists (
  select 1 from public.trainer_profiles
  where id = (select auth.uid()) and is_active and role in ('admin', 'trainer')
));

create policy "Active administrators can manage shifts"
on public.trainer_shifts for all to authenticated
using (exists (
  select 1 from public.trainer_profiles
  where id = (select auth.uid()) and is_active and role = 'admin'
))
with check (exists (
  select 1 from public.trainer_profiles
  where id = (select auth.uid()) and is_active and role = 'admin'
));

-- The schedule only exposes names and IDs, even if profile RLS allows only self reads.
create function public.schedule_trainers()
returns table (id uuid, full_name text)
language sql stable security definer
set search_path = ''
as $$
  select profile.id, profile.full_name::text
  from public.trainer_profiles as profile
  where profile.role in ('admin', 'trainer')
    and exists (
      select 1 from public.trainer_profiles as viewer
      where viewer.id = (select auth.uid())
        and viewer.is_active and viewer.role in ('admin', 'trainer')
    )
  order by profile.full_name, profile.id;
$$;

revoke all on function public.schedule_trainers() from public, anon, authenticated;
grant execute on function public.schedule_trainers() to authenticated;

-- One INSERT keeps copying atomic, with the same RLS and exclusion constraint as CRUD.
create function public.copy_previous_trainer_week(target_monday date)
returns integer
language plpgsql security invoker
set search_path = ''
as $$
declare
  copied integer;
begin
  if not exists (
    select 1 from public.trainer_profiles
    where id = (select auth.uid()) and is_active and role = 'admin'
  ) then
    raise exception 'Administrator required' using errcode = '42501';
  end if;

  if target_monday is null or extract(isodow from target_monday) <> 1 then
    raise exception 'Expected a Monday' using errcode = '22023';
  end if;

  insert into public.trainer_shifts (trainer_id, shift_date, start_time, end_time)
  select trainer_id, shift_date + 7, start_time, end_time
  from public.trainer_shifts
  where shift_date >= target_monday - 7 and shift_date < target_monday;

  get diagnostics copied = row_count;
  return copied;
end;
$$;

revoke all on function public.copy_previous_trainer_week(date) from public, anon, authenticated;
grant execute on function public.copy_previous_trainer_week(date) to authenticated;

commit;
