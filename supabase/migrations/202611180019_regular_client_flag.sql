begin;

alter table public.clients add column is_regular boolean not null default false;

create function public.save_regular_client_with_membership(
  target_client uuid, new_client_id uuid, given_name text, family_name text,
  mobile text, client_notes text, active boolean, client_gender text, membership_plan text, regular boolean
)
returns uuid
language plpgsql security invoker
set search_path = ''
as $$
declare
  saved_id uuid;
begin
  saved_id := public.save_client_with_membership(
    target_client, new_client_id, given_name, family_name, mobile,
    client_notes, active, client_gender, membership_plan
  );
  if saved_id is not null then
    update public.clients set is_regular = regular where id = saved_id;
  end if;
  return saved_id;
end;
$$;

revoke all on function public.save_regular_client_with_membership(uuid,uuid,text,text,text,text,boolean,text,text,boolean)
from public, anon, authenticated;
grant execute on function public.save_regular_client_with_membership(uuid,uuid,text,text,text,text,boolean,text,text,boolean)
to authenticated;

commit;
