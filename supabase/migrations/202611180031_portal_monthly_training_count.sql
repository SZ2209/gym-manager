begin;

create function public.member_portal_monthly_training_count()
returns integer
language sql stable security definer set search_path = ''
as $$
  with member as (
    select public.portal_client_id() as id, now() at time zone 'Europe/Zagreb' as local_now
  )
  select case when member.id is not null then (
    select count(*)::integer
    from public.training_sessions as s
    where s.session_date between date_trunc('month', member.local_now)::date and member.local_now::date
      and s.session_date + s.start_time + make_interval(mins => s.duration_minutes) <= member.local_now
      and not s.is_cancelled
      and (
        (s.kind = 'individual' and s.client_id = member.id and s.attended)
        or (s.kind <> 'individual' and exists (
          select 1
          from public.training_group_members as g
          where g.session_id = s.id and g.client_id = member.id and g.attended
        ))
      )
  ) end
  from member;
$$;

revoke all on function public.member_portal_monthly_training_count() from public, anon, authenticated;
grant execute on function public.member_portal_monthly_training_count() to authenticated;

commit;
