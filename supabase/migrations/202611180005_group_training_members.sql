begin;

create table public.training_group_members (
  session_id uuid not null references public.training_sessions(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  primary key (session_id, client_id)
);

create index training_group_members_client_idx on public.training_group_members (client_id);

alter table public.training_group_members enable row level security;
revoke all on public.training_group_members from public, anon, authenticated;
grant select, insert on public.training_group_members to authenticated;

create policy "Active staff can read group members"
on public.training_group_members for select to authenticated
using (exists (
  select 1 from public.trainer_profiles
  where id = (select auth.uid()) and is_active and role in ('admin', 'trainer')
));

create policy "Active administrators can add group members"
on public.training_group_members for insert to authenticated
with check (exists (
  select 1 from public.trainer_profiles
  where id = (select auth.uid()) and is_active and role = 'admin'
));

create function public.check_group_training_member()
returns trigger
language plpgsql security invoker
set search_path = ''
as $$
begin
  perform 1 from public.training_sessions
  where id = new.session_id and template_id is not null and not is_cancelled
  for share;
  if not found then
    raise exception 'Group session is unavailable' using errcode = '23514';
  end if;

  perform 1 from public.clients where id = new.client_id and is_active;
  if not found then
    raise exception 'Client is unavailable' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.check_group_training_member() from public, anon, authenticated;

create trigger training_group_member_check
before insert on public.training_group_members
for each row execute function public.check_group_training_member();

-- Persist a generated occurrence and its first member in the same transaction.
create function public.add_group_training_member(
  target_session uuid, target_template uuid, target_date date, target_client uuid
)
returns void
language plpgsql security invoker
set search_path = ''
as $$
declare
  session_key uuid := target_session;
begin
  if not exists (
    select 1 from public.trainer_profiles
    where id = (select auth.uid()) and is_active and role = 'admin'
  ) then
    raise exception 'Administrator required' using errcode = '42501';
  end if;

  if session_key is null then
    select id into session_key from public.training_sessions
    where template_id = target_template and session_date = target_date;

    if session_key is null then
      insert into public.training_sessions (template_id, session_date, kind, start_time, duration_minutes, capacity)
      select id, target_date, kind, start_time, duration_minutes, capacity
      from public.training_templates
      where id = target_template and is_active and weekday = extract(isodow from target_date)
      on conflict (template_id, session_date) do nothing
      returning id into session_key;

      if session_key is null then
        select id into session_key from public.training_sessions
        where template_id = target_template and session_date = target_date;
      end if;
    end if;
  end if;

  if session_key is null then
    raise exception 'Group session is unavailable' using errcode = '23514';
  end if;

  insert into public.training_group_members (session_id, client_id)
  values (session_key, target_client);
end;
$$;

revoke all on function public.add_group_training_member(uuid, uuid, date, uuid) from public, anon, authenticated;
grant execute on function public.add_group_training_member(uuid, uuid, date, uuid) to authenticated;

commit;
