-- Run after the client seeds and migrations 034 and 035.
begin;

create temporary table checkbox_demo_context on commit drop as
select a.id as admin_id, clock.local_now,
  date_trunc('month', clock.local_now)::date as billing_month
from public.trainer_profiles as a
cross join (select now() at time zone 'Europe/Zagreb' as local_now) as clock
where a.role = 'admin' and a.is_active
order by (lower(split_part(trim(a.full_name), ' ', 1)) = 'domagoj') desc, a.id
limit 1;

-- The IDs and notes identify clients from the two recent demo batches.
create temporary table checkbox_demo_members on commit drop as
with fixture_ids as (
  select md5('fit-studio-dv-extra-demo-20-v1:' || n)::uuid as id, 'TEST – dodatni član.' as note
  from generate_series(1, 20) as n
  union all
  select md5('fit-studio-dv-sep-oct-demo-50-v1:' || n)::uuid, 'TEST – upis rujan ili listopad 2026.'
  from generate_series(1, 50) as n
)
select c.id, concat_ws(' ', c.first_name, c.last_name) as name, c.enrolled_on,
  m.id as membership_id, m.plan, m.is_free, m.custom_cents, p.amount_cents as standard_cents,
  x.admin_id, x.billing_month, x.local_now
from fixture_ids as f
join public.clients as c on c.id = f.id and c.notes = f.note
cross join checkbox_demo_context as x
join lateral (
  select id, plan, is_free, custom_cents
  from public.client_memberships
  where client_id = c.id and effective_on <= x.local_now::date
  order by effective_on desc, revision desc limit 1
) as m on true
left join lateral (
  select amount_cents from public.membership_prices
  where plan = m.plan and effective_on <= x.local_now::date
  order by effective_on desc, revision desc limit 1
) as p on true
where c.is_active and (c.enrolled_on is null or c.enrolled_on <= x.local_now::date);

do $$
begin
  if not exists (select 1 from checkbox_demo_members) then
    raise exception 'Nema aktivnih klijenata iz testnih unosa od 20 ili 50 članova s dodijeljenom članarinom.';
  end if;
end;
$$;

-- Keep the first example unpaid, add half a payment to the second and the full amount to the third.
create temporary table checkbox_demo_fixed on commit drop as
select m.*, coalesce(b.amount_cents, m.custom_cents, m.standard_cents) as amount,
  row_number() over (order by m.name, m.id) as position
from checkbox_demo_members as m
left join public.membership_charges as b on b.client_id = m.id and b.billing_month = m.billing_month
where m.plan in ('weekly_2', 'weekly_3', 'weekly_4') and not m.is_free
  and (m.enrolled_on is null or m.enrolled_on < m.billing_month + 14)
  and coalesce(b.amount_cents, m.custom_cents, m.standard_cents) > 1
order by m.name, m.id
limit 3;

insert into public.membership_cash_payments (id, client_id, billing_month, amount_cents, paid_on, recorded_by, note)
select md5('checkbox-demo-payment:' || m.billing_month || ':' || m.id)::uuid,
  m.id, m.billing_month, case when m.position = 2 then m.amount / 2 else m.amount end,
  m.local_now::date, m.admin_id, 'TEST – provjera kvačice članarine.'
from checkbox_demo_fixed as m
where m.position in (2, 3) and not exists (
  select 1 from public.membership_cash_payments as p
  where p.client_id = m.id and p.billing_month = m.billing_month
)
on conflict (id) do nothing;

-- Use one past, free slot per example. The group template applies to just that date.
create temporary table checkbox_demo_visits on commit drop as
with candidates as (
  select distinct on (category) m.*, category
  from checkbox_demo_members as m
  cross join lateral (
    select case when m.plan in ('weekly_2', 'weekly_3', 'weekly_4') and m.enrolled_on >= m.billing_month + 14
      then 'late' when m.plan in ('individual', 'drop_in') then m.plan end as category
  ) as c
  where c.category is not null and not m.is_free
    and not exists (
      select 1 from public.membership_charges as b
      where b.client_id = m.id and b.billing_month = m.billing_month
    )
  order by category, m.enrolled_on, m.name, m.id
)
select m.*, d.day, d.starts,
  md5('checkbox-demo-session:' || m.billing_month || ':' || m.category)::uuid as session_id,
  md5('checkbox-demo-template:' || m.billing_month || ':' || m.category)::uuid as template_id
from candidates as m
cross join lateral (
  select m.billing_month + offset_days as day,
    case m.category when 'late' then time '06:00' when 'drop_in' then time '22:00' else time '23:00' end as starts
  from generate_series(0, m.local_now::date - m.billing_month) as offset_days
) as d
where d.day >= coalesce(m.enrolled_on, m.billing_month)
  and d.day + d.starts + interval '60 minutes' <= m.local_now
  and extract(isodow from d.day) < 7
  and public.croatian_public_holiday(d.day) is null
  and not exists (
    select 1 from public.training_sessions as s
    where s.session_date = d.day
      and tsrange(d.day + s.start_time, d.day + s.start_time + make_interval(mins => s.duration_minutes)) &&
          tsrange(d.day + d.starts, d.day + d.starts + interval '60 minutes')
  )
  and not exists (
    select 1 from public.training_templates as t
    where t.weekday = extract(isodow from d.day) and t.is_active
      and d.day >= t.valid_from and d.day < t.valid_until
      and tsrange(d.day + t.start_time, d.day + t.start_time + make_interval(mins => t.duration_minutes)) &&
          tsrange(d.day + d.starts, d.day + d.starts + interval '60 minutes')
  )
  and not exists (
    select 1 from public.training_sessions as s
    where s.id = md5('checkbox-demo-session:' || m.billing_month || ':' || m.category)::uuid
  );

-- Pick the earliest suitable date for each example.
delete from checkbox_demo_visits as later
using checkbox_demo_visits as earlier
where later.category = earlier.category and later.day > earlier.day;

insert into public.training_templates (id, weekday, kind, start_time, duration_minutes, capacity, valid_from, valid_until)
select template_id, extract(isodow from day)::smallint, 'mixed-group', starts, 60, 1, day, day + 1
from checkbox_demo_visits where category <> 'individual';

insert into public.training_sessions (id, template_id, session_date, kind, start_time, duration_minutes, capacity, client_id)
select session_id, case when category <> 'individual' then template_id end, day,
  case when category = 'individual' then 'individual' else 'mixed-group' end, starts, 60, 1,
  case when category = 'individual' then id end
from checkbox_demo_visits;

insert into public.training_group_members (session_id, client_id, attended)
select session_id, id, true from checkbox_demo_visits where category <> 'individual';

update public.training_sessions as s set attendance_confirmed_at = now()
from checkbox_demo_visits as m where s.id = m.session_id and m.category <> 'individual';

-- The late-registration example is calculated directly from its confirmed attendance.
-- For the per-visit demo plans, snapshot the one completed visit at the agreed or standard price.
insert into public.membership_charges (client_id, membership_id, billing_month, due_on, plan, amount_cents, confirmed_by, billed_trainings)
select id, membership_id, billing_month, (billing_month + interval '1 month - 1 day')::date,
  plan, coalesce(custom_cents, standard_cents), admin_id, 1
from checkbox_demo_visits
where category in ('individual', 'drop_in') and coalesce(custom_cents, standard_cents) is not null
on conflict (client_id, billing_month) do nothing;

select name as klijent,
  case position when 1 then 'Puna članarina' when 2 then 'Primjer djelomične uplate' else 'Primjer pune uplate' end as primjer
from checkbox_demo_fixed
union all
select name, case category when 'late' then 'Potvrđeni grupni dolazak nakon upisa od 15.'
  when 'individual' then 'Obračun individualnog treninga' else 'Obračun Drop-in treninga' end
from checkbox_demo_visits;

commit;
