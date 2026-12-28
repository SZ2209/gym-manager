begin;

-- This seed only assigns the regular members from the 100-client demo.
create temporary table demo_regular_assignments (client_id uuid, series_id uuid) on commit drop;

do $$
declare
  run_date date := (now() at time zone 'Europe/Zagreb')::date;
  member record;
  slot record;
  inserted_id uuid;
  taken integer;
begin
  for member in
    select c.id, c.gender,
      case m.plan when 'weekly_2' then 2 when 'weekly_3' then 3 when 'weekly_4' then 4 end as weekly_limit
    from generate_series(1, 100) as seed(n)
    join public.clients as c on c.id = md5('fit-studio-dv-test-100-v1:' || seed.n)::uuid
    join lateral (
      select cm.plan from public.client_memberships as cm
      where cm.client_id = c.id and cm.effective_on <= run_date
      order by cm.effective_on desc, cm.revision desc limit 1
    ) as m on m.plan in ('weekly_2', 'weekly_3', 'weekly_4')
    where c.is_active and c.is_regular and c.notes = 'TEST – izmišljeni klijent.'
      and c.phone = '0000010' || lpad(seed.n::text, 3, '0')
    order by seed.n
  loop
    select count(*) into taken
    from public.training_weekly_members as w
    where w.client_id = member.id and (w.ends_on is null or w.ends_on > run_date)
      and exists (
        select 1 from public.training_templates as t
        where coalesce(t.series_id, t.id) = w.series_id and t.is_active
          and t.valid_until = 'infinity' and t.kind <> 'individual'
      );

    while taken < member.weekly_limit loop
      select candidate.* into slot
      from (
        select t.*, coalesce(t.series_id, t.id) as series_key,
          first.day + mod(t.weekday - extract(isodow from first.day)::integer + 7, 7) as occurrence
        from public.training_templates as t
        cross join lateral (select greatest(run_date, t.valid_from) as day) as first
        where t.is_active and t.valid_until = 'infinity'
          and (t.kind = 'mixed-group' or (t.kind = 'male-group' and member.gender = 'male')
            or (t.kind = 'female-group' and member.gender = 'female'))
      ) as candidate
      cross join lateral (
        select count(*) as booked from public.training_weekly_members as w
        join public.clients as c on c.id = w.client_id and c.is_active
        where w.series_id = candidate.series_key and (w.ends_on is null or w.ends_on > candidate.occurrence)
      ) as use_count
      where use_count.booked < candidate.capacity
        and not exists (
          select 1 from public.training_weekly_members as w
          join public.training_templates as t on coalesce(t.series_id, t.id) = w.series_id
          where w.client_id = member.id and (w.ends_on is null or w.ends_on > run_date)
            and t.is_active and t.valid_until = 'infinity' and t.kind <> 'individual'
            and (w.series_id = candidate.series_key or t.weekday = candidate.weekday)
        )
      order by use_count.booked, md5(member.id::text || candidate.id::text)
      limit 1;
      exit when not found;

      while public.croatian_public_holiday(slot.occurrence) is not null loop
        slot.occurrence := slot.occurrence + 7;
      end loop;

      insert into public.training_weekly_members (series_id, client_id, starts_on)
      values (slot.series_key, member.id, slot.occurrence)
      on conflict (series_id, client_id) where ends_on is null do nothing
      returning id into inserted_id;
      exit when inserted_id is null;

      insert into demo_regular_assignments values (member.id, slot.series_key);
      taken := taken + 1;
    end loop;
  end loop;
end;
$$;

select count(distinct client_id) as povezano_stalnih_clanova,
  count(*) as dodano_tjednih_upisa
from demo_regular_assignments;

commit;
