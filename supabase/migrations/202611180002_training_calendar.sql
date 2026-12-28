begin;

create table public.training_templates (
  id uuid primary key default gen_random_uuid(),
  weekday smallint not null check (weekday between 1 and 7),
  kind text not null check (kind in ('male-group', 'female-group')),
  start_time time without time zone not null,
  duration_minutes smallint not null check (duration_minutes between 1 and 1440),
  capacity smallint not null default 6 check (capacity > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint training_templates_same_day check (
    extract(second from start_time) = 0
    and extract(epoch from start_time) + duration_minutes * 60 <= 86400
  )
);

create unique index training_templates_active_slot
  on public.training_templates (weekday, kind, start_time) where is_active;

-- A standalone individual training or a dated snapshot of a group occurrence.
-- A cancelled group snapshot suppresses the virtual occurrence for that date.
create table public.training_sessions (
  id uuid primary key default gen_random_uuid(),
  template_id uuid references public.training_templates(id) on delete restrict,
  session_date date not null check (isfinite(session_date)),
  kind text not null check (kind in ('male-group', 'female-group', 'individual')),
  start_time time without time zone not null,
  duration_minutes smallint not null check (duration_minutes between 1 and 1440),
  capacity smallint not null check (capacity > 0),
  trainer_id uuid references public.trainer_profiles(id),
  is_cancelled boolean not null default false,
  created_at timestamptz not null default now(),
  constraint training_sessions_origin check (
    (template_id is null and kind = 'individual' and capacity = 1)
    or (template_id is not null and kind in ('male-group', 'female-group'))
  ),
  constraint training_sessions_same_day check (
    extract(second from start_time) = 0
    and extract(epoch from start_time) + duration_minutes * 60 <= 86400
  ),
  unique (template_id, session_date)
);

create index training_sessions_date_idx on public.training_sessions (session_date);

create function public.check_training_session_origin()
returns trigger
language plpgsql security invoker
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.template_id is distinct from old.template_id
      or new.kind is distinct from old.kind
      or (new.template_id is not null and new.session_date is distinct from old.session_date) then
      raise exception 'Training session origin cannot change' using errcode = '23514';
    end if;
  elsif new.template_id is not null then
    perform 1 from public.training_templates
    where id = new.template_id and is_active and kind = new.kind
      and weekday = extract(isodow from new.session_date)
    for share;
    if not found then
      raise exception 'Group template is unavailable for this date' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.check_training_session_origin() from public, anon, authenticated;

create trigger training_session_origin
before insert or update on public.training_sessions
for each row execute function public.check_training_session_origin();

alter table public.training_templates enable row level security;
alter table public.training_sessions enable row level security;

revoke all on public.training_templates, public.training_sessions from public, anon, authenticated;
grant select, insert, update on public.training_templates to authenticated;
grant select, insert, update, delete on public.training_sessions to authenticated;

create policy "Active staff can read training templates"
on public.training_templates for select to authenticated
using (exists (
  select 1 from public.trainer_profiles
  where id = (select auth.uid()) and is_active and role in ('admin', 'trainer')
));

create policy "Active administrators can manage training templates"
on public.training_templates for all to authenticated
using (exists (
  select 1 from public.trainer_profiles
  where id = (select auth.uid()) and is_active and role = 'admin'
))
with check (exists (
  select 1 from public.trainer_profiles
  where id = (select auth.uid()) and is_active and role = 'admin'
));

create policy "Active staff can read training sessions"
on public.training_sessions for select to authenticated
using (exists (
  select 1 from public.trainer_profiles
  where id = (select auth.uid()) and is_active and role in ('admin', 'trainer')
));

create policy "Active administrators can manage training sessions"
on public.training_sessions for all to authenticated
using (exists (
  select 1 from public.trainer_profiles
  where id = (select auth.uid()) and is_active and role = 'admin'
))
with check (exists (
  select 1 from public.trainer_profiles
  where id = (select auth.uid()) and is_active and role = 'admin'
));

commit;
