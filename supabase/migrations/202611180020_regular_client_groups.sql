begin;

create or replace function public.save_client_with_membership(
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

  if saved_id is not null and membership_plan is not null then
    perform public.set_client_membership(
      saved_id, membership_plan, (now() at time zone 'Europe/Zagreb')::date, null, false, null
    );
  end if;
  return saved_id;
end;
$$;

create function public.save_regular_client_with_groups(
  target_client uuid, new_client_id uuid, given_name text, family_name text,
  mobile text, client_notes text, active boolean, client_gender text, membership_plan text,
  group_templates uuid[]
)
returns uuid
language plpgsql security invoker
set search_path = ''
as $$
declare
  saved_id uuid;
  group_slot record;
  start_date date;
  first_class date;
begin
  saved_id := public.save_regular_client_with_membership(
    target_client, new_client_id, given_name, family_name, mobile, client_notes,
    active, client_gender, membership_plan, true
  );
  if saved_id is null then
    return null;
  end if;

  for group_slot in
    select picked.id, t.weekday, t.valid_from
    from (select distinct id from unnest(group_templates) as id) as picked
    left join public.training_templates as t on t.id = picked.id
      and t.is_active and t.valid_until = 'infinity' and t.kind <> 'individual'
    order by picked.id
  loop
    if group_slot.weekday is null then
      raise exception 'Weekly group is no longer available' using errcode = '23514';
    end if;
    start_date := greatest((now() at time zone 'Europe/Zagreb')::date, group_slot.valid_from);
    first_class := start_date + mod(group_slot.weekday - extract(isodow from start_date)::integer + 7, 7);
    perform public.set_weekly_training_member(group_slot.id, first_class, saved_id, true);
  end loop;
  return saved_id;
end;
$$;

revoke all on function public.save_regular_client_with_groups(uuid,uuid,text,text,text,text,boolean,text,text,uuid[])
from public, anon, authenticated;
grant execute on function public.save_regular_client_with_groups(uuid,uuid,text,text,text,text,boolean,text,text,uuid[])
to authenticated;

commit;
