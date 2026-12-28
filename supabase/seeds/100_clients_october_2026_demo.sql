-- Run in the Supabase SQL Editor. This seed only writes tagged demo records.
begin;

do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.training_sessions'::regclass
      and conname = 'training_sessions_kind_check'
      and position('mixed-group' in pg_get_constraintdef(oid)) = 0
  ) then
    raise exception 'Tablica treninga ne dopušta mješovite grupe. Primijenite migraciju 028 prije testnog unosa.';
  end if;
end;
$$;

create temporary table october_demo_admin on commit drop as
select id from public.trainer_profiles where is_active and role = 'admin'
order by (lower(split_part(trim(full_name), ' ', 1)) = 'domagoj') desc, id limit 1;

do $$
begin
  if not exists (select 1 from october_demo_admin) then
    raise exception 'Za testne obračune potreban je aktivan administrator.';
  end if;
end;
$$;

create temporary table october_demo_clients on commit drop as
select n, md5('fit-studio-dv-test-100-v1:' || n)::uuid as id,
  (array['Ana','Ema','Iva','Lucija','Petra','Ivan','Luka','Marko','Matej','Niko'])[(n - 1) / 10 + 1] as first_name,
  (array['Babić','Božić','Grgić','Horvat','Jelić','Knežević','Novak','Pavlović','Tomić','Zorić'])[(n - 1) % 10 + 1] as last_name,
  case when n <= 50 then 'female' else 'male' end as gender,
  date '2026-10-01' + case when n % 8 = 0 then 14 + n % 7 else n % 14 end as enrolled_on,
  (array['weekly_2','weekly_3','weekly_4'])[(n - 1) % 3 + 1] as plan,
  n % 20 = 0 as is_free
from generate_series(1, 100) as n;

insert into public.clients as c (id, first_name, last_name, gender, phone, notes, is_active, is_regular, enrolled_on)
select id, first_name, last_name, gender, '0000010' || lpad(n::text, 3, '0'),
  'TEST – izmišljeni klijent.', true, n % 3 = 0, enrolled_on
from october_demo_clients
on conflict (id) do update set enrolled_on = excluded.enrolled_on, is_regular = excluded.is_regular
where c.notes = 'TEST – izmišljeni klijent.' and c.phone = excluded.phone;

-- Guard against deterministic IDs being reused for unrelated data.
do $$
begin
  if exists (
    select 1 from october_demo_clients as d
    join public.clients as c on c.id = d.id
    where c.notes is distinct from 'TEST – izmišljeni klijent.'
      or c.phone is distinct from '0000010' || lpad(d.n::text, 3, '0')
  ) then raise exception 'Testni ID pripada drugom klijentu. Unos je zaustavljen.'; end if;
end;
$$;

insert into public.client_memberships (id, client_id, plan, effective_on, custom_cents, is_free, note, recorded_by)
select md5('october-2026-membership:' || d.id)::uuid, d.id, d.plan, d.enrolled_on,
  case when d.n % 9 = 0 and not d.is_free then 6000 end, d.is_free,
  'TEST – listopad 2026.', a.id
from october_demo_clients as d cross join october_demo_admin as a
on conflict (id) do nothing;

with days as (
  select date '2026-10-01' + n as day from generate_series(0,30) as n
), slots as (
  select d.day, rule.part, case rule.person
    when 'domagoj' then c.domagoj_id when 'filip' then c.filip_id when 'luka' then c.luka_id
    else case when (mod((d.day - c.first_friday) / 7, 2) = 0) = (rule.part = 'morning')
      then c.domagoj_id else c.luka_id end
  end as trainer_id
  from days as d cross join public.trainer_shift_rotation as c
  join (values
    (1,'morning','domagoj'), (1,'afternoon','luka'),
    (2,'morning','filip'), (2,'afternoon','luka'),
    (3,'morning','luka'), (3,'afternoon','filip'),
    (4,'morning','luka'), (4,'afternoon','filip'),
    (5,'morning','rotation'), (5,'afternoon','rotation'),
    (6,'morning','domagoj')
  ) as rule(weekday,part,person) on rule.weekday = extract(isodow from d.day)
  where public.croatian_public_holiday(d.day) is null
    and not exists (select 1 from public.effective_trainer_shifts(d.day,d.day))
)
insert into public.trainer_shifts (id, trainer_id, shift_date, start_time, end_time)
select md5('october-2026-shift:' || day || ':' || part)::uuid, trainer_id, day,
  case when part = 'morning' then time '07:00' else time '15:30' end,
  case when part = 'morning' then time '13:00' else time '21:30' end
from slots on conflict (id) do nothing;

create temporary table october_demo_templates on commit drop as
select md5('october-2026-template:' || weekday || ':' || position)::uuid as id, weekday, position, kind, starts
from generate_series(1,6) as weekday
cross join (values
  (1,'male-group',time '07:05'), (2,'female-group',time '08:05'),
  (3,'female-group',time '09:05'), (4,'mixed-group',time '10:05'),
  (5,'female-group',time '15:35'), (6,'male-group',time '16:35'),
  (7,'mixed-group',time '17:35'), (8,'female-group',time '18:35'),
  (9,'male-group',time '19:35'), (10,'mixed-group',time '20:35'),
  (11,'individual',time '18:15')
) as slots(position,kind,starts)
where (weekday < 6 and position <= 10) or (weekday = 6 and position in (2,4,7))
  or (weekday in (2,4) and position = 11);

insert into public.training_templates (id, weekday, kind, start_time, duration_minutes, capacity, valid_from, valid_until)
select id, weekday, kind, starts, 60, case when kind = 'individual' then 1 else 6 end,
  date '2026-10-01', date '2026-11-01'
from october_demo_templates on conflict (id) do nothing;

create temporary table october_demo_slots on commit drop as
select md5('october-2026-session:' || t.id || ':' || d.day)::uuid as id,
  t.id as template_id, t.kind, t.starts, t.position, d.day
from october_demo_templates as t
cross join lateral (select date '2026-10-01' + n as day from generate_series(0,30) as n) as d
where t.weekday = extract(isodow from d.day) and public.croatian_public_holiday(d.day) is null;

insert into public.training_sessions (id, template_id, session_date, kind, start_time, duration_minutes, capacity, is_cancelled)
select id, template_id, day, kind, starts, 60, case when kind = 'individual' then 1 else 6 end,
  (extract(day from day)::integer + position) % 29 = 0
from october_demo_slots on conflict (id) do nothing;

with eligible as (
  select s.id as session_id, s.day, s.position, members.id as client_id, members.n, members.plan,
    row_number() over (
      partition by members.id, date_trunc('week', s.day)
      order by md5(members.id::text || s.id::text), s.id
    ) as weekly_position
  from october_demo_slots as s
  join public.training_sessions as stored on stored.id = s.id and not stored.is_cancelled
  cross join lateral (
    select d.id, d.n, d.plan from october_demo_clients as d
    where d.enrolled_on <= s.day and (
      s.kind = 'mixed-group' or (s.kind = 'male-group' and d.gender = 'male')
      or (s.kind = 'female-group' and d.gender = 'female')
    )
    order by md5(d.id::text || s.id::text)
    limit 10
  ) as members
  where s.kind <> 'individual'
), within_capacity as (
  select *, row_number() over (partition by session_id order by md5(client_id::text || session_id::text), client_id) as seat
  from eligible
  where weekly_position <= case plan when 'weekly_2' then 2 when 'weekly_3' then 3 else 4 end
)
insert into public.training_group_members (session_id, client_id, attended)
select session_id, client_id, (n + extract(day from day)::integer + position) % 11 <> 0
from within_capacity where seat <= 6
on conflict (session_id, client_id) do nothing;

update public.training_sessions as s set client_id = chosen.id
from october_demo_slots as d
cross join lateral (
  select c.id from october_demo_clients as c where c.enrolled_on <= d.day
  order by md5(c.id::text || d.id::text) limit 1
) as chosen
where d.id = s.id and d.kind = 'individual' and not s.is_cancelled and s.client_id is null;

update public.training_sessions as s set attendance_confirmed_at = (s.session_date + s.start_time + interval '1 hour') at time zone 'Europe/Zagreb'
from october_demo_slots as d where d.id = s.id and d.kind <> 'individual' and not s.is_cancelled and s.attendance_confirmed_at is null;

insert into public.membership_charges (id, client_id, membership_id, billing_month, due_on, plan, amount_cents, confirmed_by, billed_trainings)
select md5('october-2026-charge:' || d.id)::uuid, d.id, m.id, date '2026-10-01', date '2026-10-31', d.plan,
  case when d.is_free then 0 when d.enrolled_on >= date '2026-10-15' then visits.total * 1000
    else coalesce(m.custom_cents, case d.plan when 'weekly_2' then 7000 when 'weekly_3' then 8500 else 10000 end) end,
  a.id, case when not d.is_free and d.enrolled_on >= date '2026-10-15' then visits.total end
from october_demo_clients as d
join public.client_memberships as m on m.id = md5('october-2026-membership:' || d.id)::uuid
cross join october_demo_admin as a
cross join lateral (
  select count(*)::integer as total from public.training_group_members as g
  join october_demo_slots as s on s.id = g.session_id
  where g.client_id = d.id and g.attended
) as visits
on conflict (client_id, billing_month) do nothing;

insert into public.membership_cash_payments (id, client_id, billing_month, amount_cents, paid_on, recorded_by, note)
select md5('october-2026-payment:' || c.id || ':' || payment.sequence)::uuid,
  c.client_id, c.billing_month, payment.amount, date '2026-10-31', a.id, 'TEST – listopad 2026.'
from public.membership_charges as c
join october_demo_clients as d on c.id = md5('october-2026-charge:' || d.id)::uuid
cross join october_demo_admin as a
cross join lateral (values
  (1, case d.n % 4 when 0 then 0 when 1 then c.amount_cents / 2 when 2 then c.amount_cents else c.amount_cents / 2 end),
  (2, case when d.n % 4 = 3 then c.amount_cents - c.amount_cents / 2 else 0 end),
  (3, case when c.amount_cents > 0 and d.n % 17 = 0 then 500 else 0 end)
) as payment(sequence,amount)
where payment.amount > 0
on conflict (id) do nothing;

insert into public.membership_payment_voids (payment_id, voided_by, reason)
select p.id, a.id, 'TEST – pogrešno evidentirana gotovinska uplata.'
from public.membership_charges as c
join october_demo_clients as d on c.id = md5('october-2026-charge:' || d.id)::uuid
join public.membership_cash_payments as p on p.id = md5('october-2026-payment:' || c.id || ':3')::uuid
cross join october_demo_admin as a
on conflict (payment_id) do nothing;

select
  (select id from october_demo_admin) as administrator_uuid,
  (select count(*) from october_demo_clients) as testni_klijenti,
  (select count(*) from october_demo_slots) as testni_termini,
  (select count(*) from public.training_group_members as g join october_demo_slots as s on s.id = g.session_id) as testne_prijave;

commit;
