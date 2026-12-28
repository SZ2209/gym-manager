begin;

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
  where id = new.session_id and template_id is not null and not is_cancelled
  for share;
  if not found then
    raise exception 'Group session is unavailable' using errcode = '23514';
  end if;

  select gender into client_gender from public.clients
  where id = new.client_id and is_active;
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

commit;
