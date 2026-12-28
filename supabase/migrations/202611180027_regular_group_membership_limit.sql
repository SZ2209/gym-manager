begin;

create or replace function public.save_regular_client_with_groups(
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
  member_plan text;
  weekly_limit integer;
  seen_weekdays integer[] := array[]::integer[];
begin
  saved_id := public.save_regular_client_with_membership(
    target_client, new_client_id, given_name, family_name, mobile, client_notes,
    active, client_gender, membership_plan, true
  );
  if saved_id is null then
    return null;
  end if;

  member_plan := public.client_membership_type(saved_id) ->> 'plan';
  if member_plan is null then
    raise exception 'Membership required for regular groups' using errcode = '23514';
  end if;

  weekly_limit := case member_plan when 'weekly_2' then 2 when 'weekly_3' then 3 when 'weekly_4' then 4 end;
  if cardinality(group_templates) > 0 and weekly_limit is null then
    raise exception 'Weekly group membership required' using errcode = '23514';
  end if;

  for group_slot in
    select picked.id, t.weekday, t.valid_from, coalesce(t.series_id, t.id) as series_key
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
    if group_slot.weekday = any(seen_weekdays) or exists (
      select 1 from public.training_weekly_members as w
      join public.training_templates as t on coalesce(t.series_id, t.id) = w.series_id
      where w.client_id = saved_id and w.series_id <> group_slot.series_key
        and (w.ends_on is null or w.ends_on > first_class)
        and t.is_active and t.valid_until = 'infinity'
        and t.kind <> 'individual' and t.weekday = group_slot.weekday
    ) then
      raise exception 'Only one regular group per weekday' using errcode = '23514';
    end if;
    if not exists (
      select 1 from public.training_weekly_members
      where client_id = saved_id and series_id = group_slot.series_key and ends_on is null
    ) and (
      select count(distinct w.series_id)
      from public.training_weekly_members as w
      join public.training_templates as t on coalesce(t.series_id, t.id) = w.series_id
      where w.client_id = saved_id
        and (w.ends_on is null or w.ends_on > (now() at time zone 'Europe/Zagreb')::date)
        and t.is_active and t.valid_until = 'infinity' and t.kind <> 'individual'
    ) >= weekly_limit then
      raise exception 'Regular group membership limit reached' using errcode = '23514';
    end if;
    seen_weekdays := array_append(seen_weekdays, group_slot.weekday);
    perform public.set_weekly_training_member(group_slot.id, first_class, saved_id, true);
  end loop;
  return saved_id;
end;
$$;

commit;
