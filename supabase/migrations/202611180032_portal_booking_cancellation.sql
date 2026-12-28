begin;

create or replace function public.cancel_member_portal_slot(target_session uuid, target_template uuid, target_date date)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  member_id uuid := public.portal_client_id();
  target_week date;
  slot record;
  session_key uuid;
begin
  if member_id is null then
    raise exception 'Member access required' using errcode = '42501';
  end if;
  if target_date is null or not isfinite(target_date) then
    raise exception 'Slot is unavailable' using errcode = '23514';
  end if;

  target_week := date_trunc('week', target_date)::date;
  perform pg_advisory_xact_lock(hashtextextended('portal-booking:' || member_id::text, 0));

  select * into slot from public.portal_slots(member_id, target_week) as s
  where s.slot_date = target_date and (
    (target_session is not null and s.session_id = target_session)
    or (target_session is null and s.template_id = target_template)
  );
  if not found or not slot.mine then
    raise exception 'Slot is unavailable' using errcode = '23514';
  end if;
  if (slot.slot_date + slot.start_time) at time zone 'Europe/Zagreb' < clock_timestamp() + interval '24 hours' then
    raise exception 'Cancellation deadline passed' using errcode = '23514';
  end if;

  session_key := coalesce(slot.session_id, public.materialize_training_occurrence(
    slot.template_id, target_date, slot.kind = 'individual'
  ));
  perform 1 from public.training_sessions where id = session_key for update;
  select * into slot from public.portal_slots(member_id, target_week) as s
  where s.session_id = session_key and s.slot_date = target_date;
  if not found or not slot.mine then
    raise exception 'Slot is unavailable' using errcode = '23514';
  end if;
  if (slot.slot_date + slot.start_time) at time zone 'Europe/Zagreb' < clock_timestamp() + interval '24 hours' then
    raise exception 'Cancellation deadline passed' using errcode = '23514';
  end if;

  -- Mark this occurrence as handled so weekly enrollment does not restore it.
  update public.training_sessions as s
  set applied_weekly_members = s.applied_weekly_members || array(
    select w.id
    from public.training_templates as t
    join public.training_weekly_members as w on w.series_id = coalesce(t.series_id, t.id)
    where t.id = s.template_id and w.client_id = member_id
      and w.starts_on <= s.session_date and (w.ends_on is null or w.ends_on > s.session_date)
      and not (w.id = any(s.applied_weekly_members))
  )
  where s.id = session_key;

  if slot.kind = 'individual' then
    update public.training_sessions set client_id = null, weekly_member_id = null
    where id = session_key and client_id = member_id;
  else
    delete from public.training_group_members where session_id = session_key and client_id = member_id;
  end if;
end;
$$;

revoke all on function public.cancel_member_portal_slot(uuid,uuid,date) from public, anon, authenticated;
grant execute on function public.cancel_member_portal_slot(uuid,uuid,date) to authenticated;

notify pgrst, 'reload schema';

commit;
