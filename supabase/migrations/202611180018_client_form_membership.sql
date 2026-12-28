begin;

create function public.save_client_with_membership(
  target_client uuid, new_client_id uuid, given_name text, family_name text,
  mobile text, client_notes text, active boolean, client_gender text, membership_plan text
)
returns uuid
language plpgsql security invoker
set search_path = ''
as $$
declare
  saved_id uuid;
begin
  perform public.require_training_staff(true);

  if target_client is null then
    insert into public.clients (id, first_name, last_name, phone, notes, is_active, gender)
    values (new_client_id, given_name, family_name, mobile, client_notes, active, client_gender)
    returning id into saved_id;
  else
    update public.clients set first_name = given_name, last_name = family_name,
      phone = mobile, notes = client_notes, is_active = active, gender = coalesce(client_gender, gender)
    where id = target_client returning id into saved_id;
  end if;

  if saved_id is not null then
    perform public.set_client_membership(
      saved_id, membership_plan, (now() at time zone 'Europe/Zagreb')::date, null, false, null
    );
  end if;
  return saved_id;
end;
$$;

revoke all on function public.save_client_with_membership(uuid,uuid,text,text,text,text,boolean,text,text)
from public, anon, authenticated;
grant execute on function public.save_client_with_membership(uuid,uuid,text,text,text,text,boolean,text,text)
to authenticated;

commit;
